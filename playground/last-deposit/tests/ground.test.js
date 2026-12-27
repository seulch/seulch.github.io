import test from 'node:test';
import assert from 'node:assert/strict';
import {wheelGround,support,footHeight} from '../vehicles/ground.js';
import terrain from '../terrain.json' with {type:'json'};

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' != '+b);
const ground=wheelGround({
  sidewalks:[[[0,-10,0,10,2,10,2,-10],[0,1,2,2,3,0]]],
  parks:[[[2,-10,4,10,2,10],[0,1,2]]]
});
ground.curb({a:{x:0,z:0},yaw:0},0,.116,.098,3,.13,.13);

test('boots follow grass, pavement, curb and road without inheriting tire reach',()=>{
  const shoe=(x,yaw=0)=>footHeight(ground,{x,z:0,yaw});
  close(shoe(2.6),.025);
  close(shoe(.8),.067);
  close(shoe(.1),.136);
  close(shoe(-.13,Math.PI/2),.012);
  close(shoe(-.06),.012);
  assert.ok(shoe(-.06,Math.PI/2)>.012);
});

test('each axle clears a curb independently, in both travel directions',()=>{
  // A round tire rolls up the curb before the hub crosses its edge.
  close(ground.height(-.6,0),.012);
  const near=ground.height(-.13,0),high=ground.height(.1,0);
  assert.ok(near>.012&&near<high);
  close(high,.136);
  close(ground.height(.8,0),.067);
  close(ground.height(2.6,0),.025);
  const a=support(ground,{x:0,z:0},Math.PI/2,.81,1.3,.34,{});
  const b=support(ground,{x:0,z:0},-Math.PI/2,.81,1.3,.34,{});
  close(a.y,.0395);close(b.y,a.y);
  close(a.pitch,-.055/2.6);close(b.pitch,-a.pitch);
  close(a.lean,0);close(a.twist,0);
});

test('the support plane and diagonal travel reproduce all four wheel contacts',()=>{
  const halfTrack=.84,axle=1.4;
  for(const yaw of [0,-.36,.69,1.91]){
    const position={x:-.5,z:2.5},s=Math.sin(yaw),c=Math.cos(yaw);
    const p=support(ground,position,yaw,halfTrack,axle,.344,{});
    for(const side of [-1,1])for(const end of [-1,1]){
      const x=side*halfTrack,z=end*axle;
      const h=ground.height(position.x+x*c+z*s,position.z-x*s+z*c,.344,s,c);
      close(p.y+p.lean*x-p.pitch*z+p.twist*side*end,h);
    }
  }
});

test('parallel parking leaves the tires on the asphalt until the shoulder reaches the stone',()=>{
  for(const gap of [.33,.2,.16,.13,.12]){
    const p=support(ground,{x:-.836-gap,z:0},0,.836,1.406,.344,{});
    close(p.y,.012);close(p.pitch,0);close(p.lean,0);
  }
  const climb=ground.height(-.13,0,.344,1,0);
  assert.ok(climb>.08);
  const parallel=ground.height(-.13,0,.344,0,1);
  close(parallel,.012);
  assert.ok(ground.height(-.08,0,.344,0,1)>parallel);
});

test('the tire sampler agrees with the rendered Gangnam sidewalk triangles',()=>{
  const district=wheelGround(terrain);
  for(const [v,indices] of terrain.sidewalks){
    const [a,b,c]=indices.map(i=>i*2);
    const x=(v[a]+v[b]+v[c])/3,z=(v[a+1]+v[b+1]+v[c+1])/3;
    close(district.height(x,z),.067);
  }
});
