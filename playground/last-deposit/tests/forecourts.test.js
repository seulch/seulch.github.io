import test from 'node:test';
import assert from 'node:assert/strict';
import * as map from '../map.js';
import {streetPlan} from '../street-obstacles.js';
import {drawForecourt} from '../forecourts.js';
import {footHit,walk,travel,fits,settle} from '../street-physics.js';
import {collider,bodyHit,carBox} from '../collision.js';

const plan=streetPlan(map);
const props=[...plan.sectors.values()].flatMap(q=>q.courts??[]);
const bodies=new Set(plan.obstacles);
const at=(q,v,u=0)=>map.offset(q,q.yaw,v,u);

test('forecourt geometry and solid footprints agree, leaving entrances and curbside walks clear',()=>{
  assert.deepEqual(new Set(props.map(p=>p.kind)),new Set(['planter','directory','kiosk']));
  const foliage={origin(){},face(){}};
  for(const q of props){
    assert.ok(bodies.has(q));
    assert.ok(Object.values(map.places).every(p=>map.dist(p,q)>19&&map.dist(p.parking,q)>13.5));
    for(const u of [-q.w/2,0,q.w/2])for(const v of [-q.l/2,0,q.l/2]){
      const p=at(q,v,u),r=map.snapRoad(p);
      assert.ok(r.distance>=r.width/2+3.37);
      assert.ok(!map.inside(p.x,p.z,.32));
    }
    // Measure the opaque geometry in a local frame. Ignore the flush
    // paving insert and soft greenery, which do not block movement.
    let X=0,Z=0,H=0;
    const extent=(x,y,z,w,h,l)=>{
      X=Math.max(X,Math.abs(x)+w*.5);Z=Math.max(Z,Math.abs(z)+l*.5);H=Math.max(H,y+h);
    };
    drawForecourt({
      origin(p,yaw){assert.equal(p,q);assert.equal(yaw,q.yaw);},
      box:extent,
      flat(x,z,y,w,l){if(y>.08)extent(x,y,z,w,0,l);},
      face(x,z,y,w,h,dx,dz){extent(x,y,z,Math.abs(dx*w),h,Math.abs(dz*w));}
    },foliage,q);
    assert.ok(Math.abs(X-q.w*.5)<.003&&Math.abs(Z-q.l*.5)<.003&&Math.abs(H-q.h)<.003,q.kind);
  }
});

test('forecourts stop a walker and a car in both gears on the first approach',()=>{
  for(const kind of ['planter','directory','kiosk']){
    const q=props.find(q=>q.kind===kind);
    const p=at(q,q.l*.5+1),dx=q.x-p.x,dz=q.z-p.z;
    assert.ok(walk(p,dx,dz,.32));
    assert.ok(!footHit(p.x,p.z,.32));
    assert.ok(Math.abs(map.dist(q,p)-q.l*.5-.32)<.001);
    for(const sign of [1,-1]){
      const car={...at(q,q.l*.5+3.75),type:'hero',yaw:q.yaw+(sign>0?Math.PI:0),speed:sign*27};
      assert.ok(fits(car));
      const hit=travel(car,.115,0).event;
      assert.equal(hit?.material,kind);
      assert.ok(!bodyHit(carBox(car),collider(q)));
    }
  }
});

test('old saves resolve locally on foot and with the widest van mirrors deployed',()=>{
  for(const q of props){
    const p={x:q.x,z:q.z};
    walk(p,0,0,.32);assert.ok(!footHit(p.x,p.z,.32));
    for(const angle of [0,.37,Math.PI/2]){
      const car={x:q.x,z:q.z,yaw:q.yaw+angle,type:'van'};
      settle(car);
      assert.ok(fits(car),q.kind+' at '+q.x+', '+q.z);
      assert.ok(map.dist(car,q)<8);
      assert.equal(car.yaw,q.yaw+angle);
    }
  }
});
