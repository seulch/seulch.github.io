import test from 'node:test';
import assert from 'node:assert/strict';
import {dist,offset,roads,places} from '../map.js';
import {advanceStrike,footHit,travel,fits} from '../street-physics.js';

const {a,yaw}=roads[1443],origin=offset(a,yaw,51,-2.8);
function scene(speed,side=0,space=4.25){
  const c={...offset(origin,yaw,-Math.sign(speed)*space,side),type:'sedan',yaw,
    active:true,speed,task:'traffic',slip:0,spin:0};
  const p={...origin,yaw:yaw+Math.PI,speed:0};
  return {p,c};
}
function update(p,c,dt){
  const {blocked}=travel(c,dt,0,[c],[],null,null,p);
  advanceStrike(p,dt,[c],[]);
  assert.ok(!footHit(p.x,p.z,.32,[c],[]));
  return blocked;
}

test('front and rear impacts deflect the on-foot player once, brake, then release control',()=>{
  for(const hz of [12,30,60,144])for(const sign of [1,-1]){
    const {c,p}=scene(sign*10);
    let first;
    for(let i=0;i<2*hz;i++){
      update(p,c,1/hz);
      if(!p.struck)continue;
      if(!first)first=p.struck;
      assert.equal(first,p.struck);
      assert.ok(c.brake&&c.recover>0);
    }
    assert.ok(first.injury>16&&first.injury<21);
    assert.ok(sign*first.forward<-.6);
    assert.ok(Math.abs(first.side)>.35);
    assert.ok(Math.abs(Math.hypot(first.side,first.forward)-1)<1e-6);
    assert.equal(p.struck,null);
    assert.equal(Math.abs(c.speed),0);
    assert.ok(dist(origin,p)>1.6&&dist(origin,p)<4.6);
  }
});

test('a close pass, a parking nudge and a stationary grille cause no injury',()=>{
  for(const args of [[15,1.83],[1.2,0,2.8],[0,0]]){
    const {c,p}=scene(...args);
    if(!c.speed)Object.assign(c,offset(origin,yaw,-2.8));
    for(let i=0;i<90;i++){
      update(p,c,1/60);
      assert.ok(!p.struck);
    }
    assert.ok(dist(origin,p)<.2);
  }
});

test('a driver cannot pin the on-foot player through a building or pass through their body',()=>{
  const wall=places.bank.lot,base=offset(wall,wall.yaw,wall.l/2);
  const p={...offset(base,wall.yaw,.33),yaw:wall.yaw,speed:0};
  const c={...offset(p,wall.yaw,3.6),type:'hero',yaw:wall.yaw+Math.PI,speed:9,task:'traffic',active:true};
  assert.ok(fits(c));
  assert.ok(!footHit(p.x,p.z,.32,[c]));
  let stopped=false;
  for(let i=0;i<40;i++){
    if(update(p,c,1/60)===p)stopped=true;
    assert.ok((p.x-base.x)*wall.sn+(p.z-base.z)*wall.c>=.319);
    assert.ok(fits(c));
  }
  assert.ok(stopped);
  assert.ok(p.struck?.injury>0);
  assert.equal(Math.abs(c.speed),0);
});
