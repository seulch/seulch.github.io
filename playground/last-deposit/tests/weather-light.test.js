import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3,Vector4} from '../vendor/three.module.min.js';
import {skyState,skyAtlas,cloudWind,rainMotion} from '../sky-state.js';
import {reflectors} from '../window-cast.js';
import {roads,offset,solids} from '../map.js';

test('the cloud front precedes street rain and mutes direct light without changing the sun path',()=>{
  const clear=skyState(12,0),start=skyState(12,.45),storm=skyState(12,.84);
  assert.equal(clear.cloud,0);
  assert.ok(start.cloud>.2&&start.cloud<.65);
  assert.equal(storm.cloud,1);
  assert.ok(storm.beam<.2&&clear.beam===1&&storm.haze===1);
  assert.equal(skyState(1,1).haze,0);
  for(const axis of ['x','y','z'])assert.equal(storm[axis],clear[axis]);
  for(let i=0;i<1000;i++){
    const a=skyState(7,i/1000),b=skyState(7,(i+1)/1000);
    assert.ok(b.cloud>=a.cloud&&b.cloud-a.cloud<.003);
    assert.ok(b.beam<=a.beam&&b.beam>.15);
  }
});

test('fair and storm panoramas occupy disjoint hemispheres of the existing 2K sampler',()=>{
  const fair={width:2048,height:1024},wet={width:4096,height:2048},draw=[];
  const out=skyAtlas(fair,wet,{getContext:()=>({drawImage:(...p)=>draw.push(p)})});
  assert.equal(out.width,2048);assert.equal(out.height,1024);
  assert.deepEqual(draw,[[fair,0,0,2048,512,0,0,2048,512],[wet,0,0,4096,1024,0,512,2048,512]]);
  const wind=cloudWind(123,new Vector3());
  assert.ok(wind.distanceTo(cloudWind(123.016,new Vector3()))<.0001);
});

test('a steady drive gives the same rain streaks at all rates and camera cuts reset the shutter',()=>{
  for(const hz of [12,24,30,60,120]){
    const sample=rainMotion(),v=new Vector3();
    for(let i=0;i<=hz;i++)sample(i/hz,{x:i*23/hz,y:2,z:-4*i/hz},v);
    assert.ok(v.distanceTo(new Vector3(23,0,-4))<.0001);
    sample(1,{x:4,y:0,z:0},v);
    assert.ok(v.x>22.99);
    sample(1+1/hz,{x:0,y:1,z:180},v);
    assert.equal(v.length(),0);
    sample(0,{x:0,y:0,z:0},v);
    assert.equal(v.length(),0);
  }
});

test('reflection volumes retain actual parcel extents and yaw across multiple camera positions',()=>{
  const pool=reflectors(solids,Vector4);
  const known=new Map(solids.map(q=>[[q.x,q.z].join(),q]));
  for(const id of [1443,2849,3970,4427,2613]){
    const r=roads[id],p=offset(r.a,r.yaw,34,-3);
    for(const [quality,cap] of [0,10,18,20].entries()){
      const count=pool.update(p,quality);
      assert.ok(count<=cap&&(cap===0?count===0:count>3));
      for(let i=0;i<count;i++){
        const b=pool.bounds[i],a=pool.axes[i],lot=known.get([b.x,b.y].join());
        assert.equal(b.z,lot.w/2);assert.equal(b.w,lot.l/2);
        assert.equal(a.z,lot.h);assert.equal(a.x,lot.c);assert.equal(a.y,-lot.sn);
        assert.ok(a.w>0&&a.w<=1);
      }
      const first=pool.bounds[0];
      assert.equal(pool.update(p,quality),count);
      assert.equal(pool.bounds[0],first);
    }
  }
  assert.equal(pool.update({x:1e5,z:-1e5},3),0);
});

test('a wide building can reflect near its edge even if its centre is outside the search radius',()=>{
  const lot={x:190,z:0,w:210,l:18,c:1,sn:0,h:42};
  const pool=reflectors([lot,{...lot,x:-190,concourse:'garden'}],Vector4);
  assert.equal(pool.update({x:0,z:0},2),1);
  assert.equal(pool.bounds[0].x,190);
  assert.equal(pool.update({x:-77,z:0},2),0);
});
