import test from 'node:test';
import assert from 'node:assert/strict';
import {DoubleSide,MaxEquation,CustomBlending} from '../vendor/three.module.min.js';
import * as map from '../map.js';
import {streetPlan} from '../street-obstacles.js';
import {roadLanes,signalFor} from '../traffic.js';
import {wheelPaths,makeCarriageway,coverage,roadWear,snapPath} from '../carriageway.js';
import {approachMarks,busOnly,roadWord,paintStencils,roadPlate} from '../markings.js';

const {roads,dist,offset}=map;
const layouts=[...streetPlan(map).sectors.values()].flatMap(block=>block.roads);
const near=(a,b,eps=.00025)=>assert.ok(Math.abs(a-b)<eps,`${a} differs from ${b}`);
const range=q=>[q.begin+(q.startCross?5.26:0),q.piece.len-q.finish-(q.endCross?5.26:0)];
function marks(q,dir){
  const r=q.piece,src=roads[r.id],faces=[];
  approachMarks({quad:(...args)=>faces.push(args)},q,roadLanes(r),dir,...range(q),dist(src.a,r.a),src.len);
  return faces;
}

test('every road strip follows the traffic lanes, with a separate bus strip and directional braking',()=>{
  const {points,data,indices}=wheelPaths(roads);
  let i=0,index=0,buses=0,reverseStops=0;
  for(const r of roads){
    if(r.width<3.6||r.len<.25)continue;
    const p=roadLanes(r);
    for(const dir of r.oneway?[1]:[1,-1]){
      const stop=signalFor(r,dir);
      if(dir<0&&stop)reverseStops++;
      for(let lane=0;lane<p.count+Number(p.bus);lane++){
        const bus=lane===p.count;
        if(bus)buses++;
        for(const z of [0,...p.cuts,r.len]){
          const a=p.lane(lane,z),b=bus?p.left(z):p.lane(lane+1,z);
          const along=dir>0?z:r.len-z;
          assert.ok(b-a>=2.6&&b-a<=5.1);
          if(bus){assert.equal(r.name,'강남대로');near(b-a,3.53);}
          for(const side of [-1,1]){
            const v=offset(r.a,r.yaw,z,dir*(side<0?a:b));
            near(points[i*3],v.x);near(points[i*3+1],v.z);
            near(points[i*3+2],side*(b-a)/2);near(data[i*5],(b-a)/2);
            near(data[i*5+1],along);near(data[i*5+2],r.len-along);
            near(data[i*5+3],stop?r.len-along-stop.line:-500);
            near(data[i*5+4],bus?1:r.width>=12?.95:r.width>=8?.8:.53);
            i++;
          }
          if(z>0)for(const j of [-4,-3,-2,-3,-1,-2])assert.equal(indices[index++],i+j);
        }
      }
    }
  }
  assert.equal(i*3,points.length);assert.equal(i*5,data.length);
  assert.equal(index,indices.length);
  assert.ok(i>65536&&buses>40&&reverseStops>80);
});

test('sector cuts preserve the median and the actual lane edges through Gangnam bus-lane tapers',()=>{
  let pieces=0,busPieces=0;
  for(const {piece:r} of layouts){
    const src=roads[r.id];
    if(src===r)continue;
    pieces++;
    const a=roadLanes(src),b=roadLanes(r),phase=dist(src.a,r.a);
    assert.equal(a.count,b.count);assert.equal(a.bus,b.bus);
    if(a.bus)busPieces++;
    for(const z of [0,r.len*.5,r.len]){
      near(a.left(phase+z),b.left(z),1e-7);
      for(let k=0;k<=b.count;k++)near(a.lane(k,phase+z),b.lane(k,z),1e-7);
    }
  }
  assert.ok(pieces>1500&&busPieces>10);
  const r=roads[3966],p=roadLanes(r);
  assert.equal(p.bus,true);
  assert.ok(p.left(r.len/2)>Math.max(p.left(0),p.left(r.len))+.7);
});

test('words and diamonds clear stop bars, zebras, arrows, opposing lanes and the bus strip',()=>{
  let forward=0,reverse=0,diamonds=0,buses=0;
  for(const q of layouts){
    const r=q.piece,p=roadLanes(r),[lo,hi]=range(q);
    if(r.width<6.8)continue;
    for(const dir of r.oneway?[1]:[1,-1]){
      const crossing=dir>0?q.endCross:q.startCross;
      const arrow=crossing?(dir>0?hi-6.3:lo+6.3):(lo+hi)*.5;
      const hasArrow=p.count>1&&(crossing?hi-lo>=15:dir>0&&hi-lo>=49);
      const quads=marks(q,dir);
      if(hi-lo<25)assert.equal(quads.length,0);
      for(const [a,b,c,d,,uv] of quads){
        const x=(a[0]+b[0]+c[0]+d[0])/4,z=(a[2]+b[2]+c[2]+d[2])/4;
        const k=Math.floor((dir*x-p.outer)/(p.lane(1,z)-p.outer));
        assert.ok(k>=0&&k<p.count);
        for(const [u,y,t] of [a,b,c,d]){
          assert.equal(y,.029);assert.ok(t>=lo&&t<=hi);
          assert.ok(dir*u>=p.lane(k,t)+.25&&dir*u<=p.lane(k+1,t)-.25);
          if(hasArrow)assert.ok(Math.abs(t-arrow)>2.1);
        }
        if(!uv){diamonds++;continue;}
        // UV bottom left to bottom right, then top right in driver space.
        assert.ok((a[0]-b[0])*dir>0&&(c[2]-b[2])*dir>0);
        near(x,dir*p.lane(k+.5,z));
        if(dir>0)forward++;else reverse++;
      }
    }
    if(!p.bus||hi-lo<=19)continue;
    const z=q.endCross?hi-9:(lo+hi)/2,words=[];
    busOnly({quad:(...args)=>words.push(args)},p.left(z)-p.busWidth/2,z);
    assert.equal(words.length,2);buses++;
    assert.ok(words[0][0][2]>words[1][2][2]);
    for(const word of words)for(const [x,,t] of word.slice(0,4)){
      assert.ok(t>lo&&t<hi);
      assert.ok(x>p.lane(p.count,t)+.1&&x<p.left(t)-.1);
    }
  }
  assert.ok(forward>2000&&reverse>1000&&diamonds>=4&&buses>50);
});

test('a midpoint on a streaming cut belongs to exactly the downstream piece despite coordinate rounding',()=>{
  let count=0;
  for(const q of layouts){
    const r=q.piece,source=roads[r.id],[lo,hi]=range(q);
    if(r===source||q.endCross||hi-lo<48||r.id%5===1||roadLanes(r).count<2)continue;
    if(!['primary','secondary','trunk'].includes(r.kind))continue;
    if(Math.abs(dist(r.a,source.a)-source.len/2)>1e-7)continue;
    const faces=marks(q,1);
    assert.equal(faces.length,roadLanes(r).count,`missing midpoint stencil on ${r.name} #${r.id}`);
    const prior=layouts.find(o=>o.piece.id===r.id&&dist(o.piece.b,r.a)<1e-7);
    assert.equal(marks(prior,1).length,0);
    count++;
  }
  assert.ok(count>50);
});

test('stencil UVs sample the intended cell, including the reading order of the two Korean bus words',()=>{
  const stack=[],labels=[];
  let x=0,y=0;
  paintStencils({
    save(){stack.push([x,y]);},restore(){[x,y]=stack.pop();},
    translate(a,b){x+=a;y+=b;},scale(){},
    measureText(){return {width:260,actualBoundingBoxAscent:100,actualBoundingBoxDescent:100};},
    fillRect(){},strokeRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},
    fillText(text,dx=0,dy=0){labels.push({x:x+dx,y:y+dy,text});}
  });
  assert.equal(stack.length,0);
  const read=(a,b,c,d,color,[u,v,w,h])=>{
    // City batches offset the street atlas by 2048 design pixels.
    assert.ok(u>=2048&&u+w<=4096&&v>=0&&v+h<=2048);
    return labels.find(g=>g.x===u-2048+w/2&&g.y===v+h/2)?.text;
  };
  const text=[],batch={quad(...args){text.push(read(...args));}};
  for(const i of [0,1,2])roadWord(batch,i,0,0,2,4,-1);
  busOnly(batch,0,0);
  assert.deepEqual(text,['50','30','천천히','버스','전용']);
  const [u,v,w,h]=roadPlate('테헤란로');
  assert.ok(u>=3752&&u+w<=4096&&v>=1792&&v+h<=2048);
  assert.deepEqual(labels.filter(g=>Math.abs(g.x-(u-2048+w/2))<1&&g.y>v&&g.y<v+h).map(g=>g.text),
    ['테헤란로','Teheran-ro']);
  assert.equal(roadPlate(''),null);
});

test('the atlas follows the player in whole texels, restores the caller target and preserves overlapping wear',()=>{
  const prior={},calls=[];
  let target=prior;
  const field=makeCarriageway({
    getRenderTarget:()=>target,setRenderTarget(v){target=v;},
    render(scene){
      const mesh=scene.children[0],m=mesh.material;
      assert.equal(m.blending,CustomBlending);assert.equal(m.blendEquation,MaxEquation);
      assert.equal(m.side,DoubleSide);assert.ok(!m.depthWrite&&!m.depthTest);
      assert.ok(mesh.geometry.index.array instanceof Uint32Array);
      assert.equal(m.uniforms.pathOrigin.value,field.pathOrigin);
      assert.equal(target.texture,field.wheelField);
      assert.equal(target.width,target.height);
      calls.push(target.width);
    }
  },roads);
  for(const [preset,size] of [768,1152,1536].entries()){
    const n=calls.length;
    field.update({x:0,z:0},preset);
    assert.equal(target,prior);assert.equal(calls[n],size);
    field.update({x:-29.99,z:29.99},preset);
    assert.equal(calls.length,n+1);
    field.update({x:-30,z:30},preset);
    assert.equal(calls.length,n+2);assert.equal(target,prior);
    assert.deepEqual(field.pathOrigin.toArray(),[-24,24]);
    for(const p of [-2349.2,-46.49,-.08,35.7,1281.6,2578.9]){
      const q=snapPath(p);
      assert.ok(Math.abs(q-p)<=12);
      assert.ok(Number.isInteger(q*size/coverage));
    }
  }
  // Read the actual shader radii. An edge fade starting at .31 used to
  // erase the whole field at x=66 just before the camera moved past x=30.
  const radii={};
  for(const [,near,far,axis] of roadWear.replaceAll(/\s+/g,'').matchAll(/smoothstep\(([.0-9]+),([.0-9]+),(d|cutoff)\)/g)){
    radii[axis]=[Number(near),Number(far)];
  }
  const {d:[,far],cutoff:[start,end]}=radii;
  assert.ok(coverage*start>=30+far);
  assert.ok(start<end&&end<=.5);
});
