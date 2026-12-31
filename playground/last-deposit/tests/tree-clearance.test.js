import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {register} from 'node:module';
import test from 'node:test';
import * as T from '../vendor/three.module.min.js';
import {MeshoptDecoder} from '../vendor/meshopt_decoder.mjs';
import * as map from '../map.js';
import {streetPlan} from '../street-obstacles.js';
import {fits,footHit,travel,walk} from '../street-physics.js';
import {dimensions} from '../collision.js';

const three=new URL('../vendor/three.module.min.js',import.meta.url).href;
const addons=new URL('../vendor/addons/',import.meta.url).href;
register('data:text/javascript,'+encodeURIComponent(`
  export function resolve(id,ctx,next){
    return next(id==='three'?${JSON.stringify(three)}:id.replace(/^three\\/addons\\//,${JSON.stringify(addons)}),ctx);
  }
`));
const {streetWood}=await import('../avenue.js');
const trees=streetPlan(map).obstacles.filter(q=>q.kind==='tree');
const forks=[[-1103.48,718.66],[1358.47,-481.25],[1493.31,-887.16]];

// Use the same GLB, node transform and quantized position buffers as the
// gallery asset. No image loaders or WebGL context are required.
test('the actual trunk and low branches clear a van roof outside the physical stem',async()=>{
  const raw=readFileSync(new URL('../props/jacaranda_tree.glb',import.meta.url));
  const end=20+raw.readUInt32LE(12),doc=JSON.parse(raw.toString('utf8',20,end)),bin=raw.subarray(end+8);
  const node=doc.nodes[0],matrix=new T.Matrix4().makeScale(...node.scale).setPosition(...node.translation);
  await MeshoptDecoder.ready;
  const shortest=trees.reduce((a,b)=>a.h<b.h?a:b);
  const lowStreet=trees.filter(q=>!q.bed).reduce((a,b)=>a.h<b.h?a:b);
  const tallest=trees.reduce((a,b)=>a.h>b.h?a:b);
  const v=new T.Vector3();
  for(const part of doc.meshes[node.mesh].primitives){
    const a=doc.accessors[part.attributes.POSITION],view=doc.bufferViews[a.bufferView];
    const pack=view.extensions.EXT_meshopt_compression,bytes=new Uint8Array(view.byteLength);
    const off=pack.byteOffset??0;
    MeshoptDecoder.decodeGltfBuffer(bytes,pack.count,pack.byteStride,
      bin.subarray(off,off+pack.byteLength),pack.mode,pack.filter);
    assert.equal(a.componentType,5122);
    const pos=new T.InterleavedBufferAttribute(new T.InterleavedBuffer(new Int16Array(bytes.buffer),
      pack.byteStride/2),3,(a.byteOffset||0)/2,a.normalized);
    const source=new T.BufferGeometry().setAttribute('position',pos);
    const wood=streetWood(source,matrix).attributes.position;
    assert.equal(wood.count,pos.count);
    for(const {h,r,bed=0} of [shortest,lowStreet,tallest]){
      const scale=h/19.25;
      let maxRadius=0;
      for(let i=0;i<wood.count;i++){
        v.fromBufferAttribute(wood,i);
        const y=v.y*scale*1.01+.009+bed;
        assert.ok(Number.isFinite(y));
        if(y>bed+.19&&y<dimensions('van').roof+.14)
          maxRadius=Math.max(maxRadius,Math.hypot(v.x,v.z)*scale*.695);
      }
      assert.ok(maxRadius<r+.041,`height ${h} m, solid ${r} m, mesh ${maxRadius} m`);
    }
  }
});

test('garage, COEX plaza and loading retain physical trunks and a clear curbside approach both ways',()=>{
  for(const [x,z] of forks){
    const tree=trees.find(q=>map.dist(q,{x,z})<1);
    const yaw=Math.atan2(x-tree.x,z-tree.z);
    const p=map.offset(tree,yaw,1.2);
    assert.ok(!footHit(p.x,p.z,.32));
    assert.ok(walk(p,tree.x-p.x,tree.z-p.z,.32,[],[]));
    assert.ok(Math.abs(map.dist(tree,p)-tree.r-.32)<.001);
    const axis=map.snapRoad(tree).yaw;
    for(const sign of [-1,1])for(const side of [-1,1]){
      const start=map.offset(tree,axis,-6,side*(tree.r+dimensions('van').W+.225));
      const car={...start,yaw:axis+(sign<0?Math.PI:0),type:'van',active:true,speed:15*sign};
      assert.ok(fits(car));
      for(let i=0;i<18;i++)assert.ok(!travel(car,.05,0,[car]).event);
      assert.ok(map.dist(start,car)>12);
      assert.ok(fits(car));
    }
  }
});

test('the same three trunks stop the Dusk GT and van from the road side, nose or tail first',()=>{
  for(const [x,z] of forks){
    const tree=trees.find(q=>map.dist(q,{x,z})<1);
    const axis=map.heading(map.snapRoad(tree),tree);
    for(const type of ['hero','van'])for(const dir of [-1,1])for(const hz of [12,30,60,144]){
      const start=map.offset(tree,axis,-4.3);
      const car={...start,yaw:axis+(dir<0?Math.PI:0),type,active:true,speed:dir<0?-11:42};
      assert.ok(fits(car));
      let event;
      for(let i=0;i<hz&&!event;i++)({event}=travel(car,1/hz,0,[car]));
      assert.equal(event?.material,'tree');
      assert.ok(car.speed*dir<=0&&Math.abs(car.speed)<3);
      const gap=map.dist(car,tree)-dimensions(type).L-tree.r;
      // Includes the small bumper margin and any rebound in this frame.
      assert.ok(gap>=0&&gap<.22);
      assert.ok(fits(car));
    }
  }
});
