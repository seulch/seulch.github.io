import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {refineHead,followHair} from '../actors/portrait.js';

// Two adjacent triangles share the same surface positions on separate UV
// islands. Joint order reverses at the texture seam, as on the real neck.
function face(){
  const geo=new T.BufferGeometry(),ids=[0,1,2,2,1,3];
  const x=[-.01,.01,-.01,.01],y=[1.614,1.614,1.635,1.635];
  const set=(key,width,fn)=>geo.setAttribute(key,new T.Float32BufferAttribute(ids.flatMap(fn),width));
  set('position',3,i=>[x[i],y[i],.08]);
  set('normal',3,i=>[x[i]*14,0,.99]);
  set('uv',2,(i,k)=>[k<3?0:1,.5]);
  set('lipEdge',1,()=>[0]);
  geo.setAttribute('skinIndex',new T.Uint8BufferAttribute(ids.flatMap(i=>i%2?[4,3,0,0]:[3,4,0,0]),4));
  geo.setAttribute('skinWeight',new T.Uint8BufferAttribute(ids.flatMap(()=>[195,60,0,0]),4,true));
  geo.setIndex([0,1,2,3,4,5]);
  return geo;
}
test('near portraits smooth across UV seams without splitting skin weights or changing the far rig',()=>{
  const source=face(),head=refineHead(source,'joon',T);
  assert.equal(source.index.count,6);
  assert.equal(source.attributes.position.count,6);
  assert.equal(head.index.count,24);
  assert.equal(refineHead(source,'elder',T),source);
  const {position:p,skinIndex,skinWeight,uv}=head.attributes;
  for(let i=0;i<p.count;i++){
    let sum=0;
    for(let j=0;j<4;j++)sum+=skinWeight.getComponent(i,j);
    assert.ok(Math.abs(sum-1)<1e-6);
  }
  const midpoint=[7,9];
  for(const i of midpoint){
    assert.ok(p.getZ(i)>.08);
    assert.equal(skinIndex.getX(i),3);
    assert.equal(skinIndex.getY(i),4);
    assert.ok(Math.abs(skinWeight.getX(i)-.5)<.002);
  }
  assert.deepEqual([uv.getX(7),uv.getX(9)],[0,1]);
  assert.deepEqual([p.getX(7),p.getY(7),p.getZ(7)],[p.getX(9),p.getY(9),p.getZ(9)]);
});
test('lip seams are left intact for the speaking morph',()=>{
  const g=face();
  for(let i=0;i<6;i++)g.attributes.lipEdge.setX(i,i%2?1:-1);
  const q=refineHead(g,'mina',T);
  assert.deepEqual(q.index.array,g.index.array);
  assert.deepEqual(q.attributes.lipEdge.array,g.attributes.lipEdge.array);
});
test('shoulder hair lags a step, settles and resets in a seat or distant LOD',()=>{
  const rig={pose:'walk',speed:4.8,heading:.43,accel:.5,cycle:.37};
  for(const hz of [30,60,120]){
    const flow={x:0,y:0};
    followHair(flow,rig,1/hz,false);
    assert.ok(flow.x>0&&flow.x<.004);
    const still={...rig,speed:0,heading:0,accel:0};
    for(let i=0;i<hz;i++)followHair(flow,still,1/hz,false);
    assert.ok(Math.hypot(flow.x,flow.y)<1e-6);
    for(const mode of ['sit','down','far']){
      followHair(flow,rig,1/hz,false);
      followHair(flow,{...rig,pose:mode==='far'?'walk':mode},1/hz,mode==='far');
      assert.deepEqual(flow,{x:0,y:0});
    }
  }
});
