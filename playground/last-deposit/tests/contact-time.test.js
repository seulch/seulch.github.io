import test from 'node:test';
import assert from 'node:assert/strict';
import {offset,roads,streetSamples} from '../map.js';
import {travel,fits} from '../street-physics.js';
import {dimensions,overlaps} from '../collision.js';

const street=roads[1443],sample=streetSamples.filter(s=>s.edge===street)[1];
const lamp={...offset(sample,sample.yaw,0,-7),yaw:sample.yaw-Math.PI/2,r:.19,kind:'streetlamp'};
// A trunk beside a bend on road 6939. Approach obliquely across the curb.
const tree={x:128.6818897454068,z:1358.6252209658269,yaw:-.22339237574642934,r:.32,kind:'tree'};
const rates=[30,60,75,90,120,144,240];
const {abs,PI}=Math;

function graze(post,side,speed,hz,type,angle=0){
  const yaw=post.yaw+angle;
  const c={...offset(post,yaw,-7,side),yaw:yaw+(speed<0?PI:0),speed,active:true,type,task:'driver'};
  assert.ok(fits(c));
  let first;
  for(let i=0;i<hz*.56&&!first;i++){
    travel(c,1/hz,0,[c],[],null,(_,event)=>{first??=event;});
  }
  assert.equal(first?.material,post.kind);
  assert.ok(fits(c));
  // At first contact the corner, trunk center and point on the trunk
  // are collinear. The normal must not come from the buried wheel arch.
  const tangent=(Math.abs(side)-dimensions(type).W)/post.r;
  const expected=abs(speed)*Math.sqrt(1-tangent*tangent);
  assert.ok(abs(first.approach-expected)<.05,hz+' Hz: '+first.approach+' vs '+expected);
  return first.loss;
}

test('the same bumper cheek hits the Gangnam lamp at the same speed across refresh rates',()=>{
  for(const side of [1.05,1.09,1.135,-1.05,-1.09])for(const speed of [36,-10]){
    const losses=rates.map(hz=>graze(lamp,side,speed,hz,'hero'));
    assert.ok(Math.max(...losses)-Math.min(...losses)<.055);
  }
});

test('an angled impact with a real trunk resolves at the outside of the surviving bumper',()=>{
  for(const type of ['hero','van','sedan']){
    const side=dimensions(type).W+tree.r*.64;
    for(const hz of rates)graze(tree,side,37,hz,type);
  }
});

test('an oblique T-bone transfers the same momentum whichever frame reaches the corner',()=>{
  const road=roads[2539],yaw=road.yaw,center=offset(road.a,yaw,road.len*.51,-3.1);
  const losses=[];
  for(const hz of rates){
    const a={...offset(center,yaw,-9,1.77),yaw,speed:31,type:'hero',task:'driver',active:true};
    const b={...center,yaw:yaw+1.08,speed:0,type:'sedan',task:'parked',active:true};
    let first;
    for(let i=0;i<hz&&!first;i++){
      travel(a,1/hz,0,[a,b],[],null,(_,event)=>{first??=event;});
      assert.ok(!overlaps(a,b));
    }
    assert.equal(first?.other,b);
    losses.push(first.loss);
  }
  assert.ok(Math.max(...losses)-Math.min(...losses)<.01);
});
