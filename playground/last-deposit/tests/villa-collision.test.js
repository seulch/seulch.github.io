import test from 'node:test';
import assert from 'node:assert/strict';
import * as map from '../map.js';
import {bayHardware,streetPlan,villaPlinth} from '../street-obstacles.js';
import {dimensions} from '../collision.js';
import {footHit,walk,travel,fits,settle} from '../street-physics.js';

const home=map.places.home.lot,garage=map.places.garage.lot;
const at=(q,u,v)=>map.offset(q,q.yaw,q.l/2+v,u);
const depth=(q,p)=>(p.x-q.x)*Math.sin(q.yaw)+(p.z-q.z)*Math.cos(q.yaw)-q.l/2;
const close=(a,b)=>assert.ok(Math.abs(a-b)<.0015,a+' ≠ '+b);

test('Hanbit Villa stops both bumpers at the kitchen sill and recovers older saves',()=>{
  // A reversing van used to park with the sill inside the rear doors.
  for(const type of ['van','hero'])for(const gear of [-1,1]){
    const c={...at(home,4.04,4.25),yaw:home.yaw+(gear>0?Math.PI:0),type};
    assert.ok(fits(c));
    let event;
    for(let i=0;i<60&&!event;i++){
      c.speed=gear*3;
      ({event}=travel(c,1/60,0));
    }
    assert.equal(event?.material,'stone plinth');
    const bumper=dimensions(type).L+(gear>0?.069:.074);
    close(depth(home,c)-bumper,villaPlinth);
    assert.ok(fits(c));
    Object.assign(c,at(home,4.04,bumper+.001));
    assert.ok(!fits(c));
    settle(c);
    assert.ok(fits(c));
    close(depth(home,c)-bumper,villaPlinth+.012);
  }
});

test('the villa plinth protects both meters and the window without blocking the entrances',()=>{
  const wing=(home.w-5.6)/2,mid=(5.6+wing)/2;
  // The left meter sits behind the recycling bins. Probe the actual
  // edge of the stone there and walk to the unobstructed right wing.
  const edge=at(home,-mid+.97,villaPlinth-.005),outside=at(home,-mid+.97,villaPlinth+.005);
  assert.ok(footHit(edge.x,edge.z,.002));
  assert.ok(!footHit(outside.x,outside.z,.002));
  for(const u of [mid-.064-Math.min(2.68,wing*.571)/2-.391,4.04]){
    const p=at(home,u,.83),end=at(home,u,.12);
    assert.ok(walk(p,end.x-p.x,end.z-p.z,.32));
    close(depth(home,p),.32+villaPlinth);
    assert.ok(!footHit(p.x,p.z,.32));
  }
  for(const q of [home,garage]){
    const p=at(q,-1.4,.34),end=at(q,1.4,.34);
    assert.equal(walk(p,end.x-p.x,end.z-p.z,.32),false);
    assert.ok(map.dist(p,end)<.001);
    assert.ok(!footHit(map.places[q.id].x,map.places[q.id].z,.32));
  }
});

test('the service bay has two narrow jambs and a downpipe, not a solid strip',()=>{
  const wing=(garage.w-7.26)/2,center=-(7.26+wing)/2+.094*wing;
  const plan=streetPlan(map);
  const seen=[];
  bayHardware(center,wing*.57,4.22,(u,z,y,w,d,h,kind)=>{
    const p=at(garage,u,z),body=plan.obstacles.find(o=>o.kind===kind&&map.dist(o,p)<.0001);
    assert.ok(body);
    close(body.w,w);close(body.l,d);close(body.h,y+h);
    const edge=at(garage,u,z+d/2-.004),outside=at(garage,u,z+d/2+.01);
    assert.ok(footHit(edge.x,edge.z,.003));
    assert.ok(!footHit(outside.x,outside.z,.003));
    seen.push(kind);
  });
  assert.deepEqual(seen,['garage jamb','garage jamb','downpipe']);
  const p=at(garage,center,.11);
  assert.ok(!footHit(p.x,p.z,.01));
});
