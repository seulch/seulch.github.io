import assert from 'node:assert/strict';
import test from 'node:test';
import * as map from '../map.js';
import * as T from '../vendor/three.module.min.js';
import {streetPlan} from '../street-obstacles.js';
import {scatter,displace,tumble,streetLeaves} from '../street-leaves.js';

const plan=streetPlan(map);
const site=[...plan.sectors.values()].flatMap(q=>q.lights).find(q=>q.planting&&q.p===map.streetSamples[4189]);
const ground={height:()=>.012};
const car={x:0,z:0,s:0,c:1,speed:21};
const fresh=()=>({x:1.1,z:0,y:.014,vx:0,vy:0,vz:0,angle:0,h:0,tilt:0,rest:0,seed:.5,size:.063});

test('street trees reload the same litter off the trunk and clear of solid buildings',()=>{
  const first=scatter(site,ground);
  assert.deepEqual(first,scatter(site,ground));assert.ok(first.length>7);
  assert.equal(scatter(site,{height:()=>.12}).length,0);
  for(const leaf of first){
    assert.ok(map.dist(leaf,site.planting)>.48);
    assert.ok(!map.inside(leaf.x,leaf.z,.08));
  }
});

test('the wake sends litter away from both sides, water damps it, and boots only reach nearby leaves',()=>{
  const right=fresh(),left=fresh(),wet=fresh(),foot=fresh(),far=fresh();
  left.x=-right.x;
  displace(right,car,0);displace(left,car,0);displace(wet,car,1);
  assert.ok(left.vx<0&&right.vx>0&&left.vz>0&&right.vz>0);
  assert.ok(wet.vy<right.vy*.18&&wet.vz<right.vz*.2);
  displace(far,{...car,boot:true},0);assert.equal(far.rest,0);
  foot.x=.16;
  displace(foot,{...car,boot:true,speed:3},0);assert.ok(foot.vy>0);
  for(const hz of [30,60,144]){
    const q={...right,x:site.p.x,z:site.p.z};
    let peak=0;
    for(let i=0;i<2*hz;i++){tumble(q,ground,1/hz,0);peak=Math.max(peak,q.h);}
    assert.ok(peak>.16&&q.x>site.p.x);
    assert.equal(q.h,0);assert.equal(Math.abs(q.tilt),0);assert.equal(q.rest,0);
  }
});

test('a low leaf cannot slide through a raised curb and the mobile preset omits the batch',()=>{
  const q={...fresh(),x:site.p.x,z:site.p.z};
  displace(q,{...car,x:q.x-.1,z:q.z,boot:true,speed:2},1);
  tumble(q,{height:()=>.151},1/30,1);assert.equal(q.x,site.p.x);
  const root=new T.Group(),show=streetLeaves(T,root,plan,ground,{},'');
  show(site.p,[],0,0,2);
  const [mesh]=root.children;
  assert.ok(mesh.visible&&mesh.geometry.instanceCount>0&&mesh.geometry.instanceCount<=384);
  show(site.p,[],0,.02,0);assert.equal(mesh.visible,false);
});

test('a passing car cannot leave a leaf suspended when the wake cooldown expires',()=>{
  const tree=[...plan.sectors.values()].flatMap(q=>q.lights)
    .find(q=>q.p===map.streetSamples[9635]&&q.side===-1);
  const root=new T.Group(),point=scatter(tree,ground).find(q=>q.seed>.99);
  const show=streetLeaves(T,root,plan,ground,{},'');
  const state=root.children[0].geometry.attributes.state;
  const player={x:point.x,z:point.z};
  const cars=[{...player,speed:23,active:true,yaw:0}];
  show(player,cars,0,0,2);
  show(player,cars,0,.05,2);
  const index=Array.from({length:root.children[0].geometry.instanceCount},(_,i)=>i)
    .find(i=>Math.abs(state.getW(i)-point.seed)<1e-6);
  assert.ok(state.getZ(index)>.05);
  for(let i=2;i<=48;i++)show(player,[],0,i/20,2);
  assert.equal(state.getZ(index),0);
});
