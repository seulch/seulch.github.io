import assert from 'node:assert/strict';
import test from 'node:test';
import {roads,offset,dist} from '../map.js';
import {approachRisk,prepareWalker,rainGear,resetWalker,separateWalkers,sidewalkIntent} from '../actors/sidewalk.js';

const edge=roads[1443],yaw=edge.yaw,centre=offset(edge.a,yaw,51,-1.72);
function person(i,a=0,b=0){
  const w={...offset(centre,yaw,a,b),yaw,model:{userData:{}},hp:100,speed:1.4,cruise:1.4,flee:0,bearing:yaw};
  prepareWalker(w,i);resetWalker(w);return w;
}
const street=w=>({p:person(7,17),walkers:[w],crew:[],cars:[],props:[]});

test('approaching cars are predicted in both gears and after a slide',()=>{
  const c={x:0,z:0,yaw:0,speed:12,type:'hero'};
  const w={x:.4,z:13,yaw:0,speed:0};
  const danger=approachRisk(w,c);
  assert.ok(danger.closing&&danger.eta>.8&&danger.eta<.9&&danger.away>0);
  c.speed=-12;
  assert.equal(approachRisk(w,c),undefined);
  w.z=-13;
  assert.equal(approachRisk(w,c).eta,danger.eta);
  c.speed=0;
  assert.equal(approachRisk(w,c),undefined);
  w.x=4;c.speed=-12;
  assert.equal(approachRisk(w,c),undefined);
  c.slip=4.4;
  assert.equal(approachRisk(w,c).closing,true);
});

test('a walker already in a live lane steps out of it, then keeps moving',()=>{
  const w=person(2,0,-.32),life=street(w);
  const car={...offset(centre,yaw,-9),yaw,speed:11,type:'van',active:true};
  life.cars.push(car);
  sidewalkIntent(w,life,1/60,1);
  assert.ok(w.dodge!==null&&Math.sin(w.dodge-yaw)<-.99&&w.flee>0);
  car.speed=-11;
  const pace=sidewalkIntent(w,life,1/60,1);
  assert.ok(w.dodge===null&&pace>3);
});

test('blocked pedestrians double back without abandoning a safe wait for traffic',()=>{
  for(const hz of [30,60,144]){
    const w=person(1),life=street(w);
    life.p=person(5,.69);w.speed=.07;
    for(let i=0;i<hz*2;i++)sidewalkIntent(w,life,1/hz,0);
    assert.equal(w.turnAway,true);
    resetWalker(w);
    life.cars=[{...offset(centre,yaw,-7,-1.8),yaw,speed:9,type:'taxi',active:true}];
    w.yaw=yaw-Math.PI/2;
    for(let i=0;i<hz*3;i++)sidewalkIntent(w,life,1/hz,0);
    assert.equal(w.pace,0);assert.equal(w.turnAway,false);
  }
});

test('personal space accounts for umbrellas and never shifts player or crew',()=>{
  for(const rain of [false,true]){
    const w=person(0),o=person(1),life=street(w);
    life.walkers.push(o);
    w.sheltered=o.sheltered=rain;
    separateWalkers(life);
    assert.ok(Math.abs(dist(w,o)-(rain?1.075:.681))<1e-6);
    const friend=person(3);friend.active=true;
    life.crew=[friend];life.walkers=[w];life.p=person(4,2);
    separateWalkers(life);
    assert.ok(dist(w,friend)>.68);
    assert.equal(dist(friend,centre),0);
    assert.equal(dist(life.p,person(4,2)),0);
  }
});

test('a single impact triggers staggered flinches and flight, recycling clears reactions',()=>{
  const delays=new Set();
  for(let i=0;i<8;i++){
    const w=person(i),life=street(w);
    life.p=person(7,5);life.impact=.67;
    sidewalkIntent(w,life,1/60,1);delays.add(w.delay);
    assert.ok(w.delay>0&&w.flinch>0&&!w.flee);
    life.impact=0;
    for(let j=0;j<21;j++)sidewalkIntent(w,life,1/60,1);
    assert.ok(w.flee>0&&w.turnAway&&w.model.userData.rainPanic>0);
    resetWalker(w);
    assert.equal(w.model.userData.rainPanic,0);assert.equal(w.alarm,0);
  }
  assert.equal(delays.size,8);
});

test('light fluctuations do not repeatedly open and close an umbrella',()=>{
  const covers=new Set();
  for(let i=0;i<36;i++){
    const w=person(i),threshold=.45+.14*w.temper;
    const gear=amount=>{rainGear(w,amount);return w.model.userData.umbrella};
    assert.equal(gear(threshold-.02),0);
    assert.equal(gear(threshold+.02),w.cover);
    assert.equal(gear(threshold-.06),w.cover);
    if(w.cover)covers.add(w.cover);
    assert.equal(gear(threshold-.11),0);
  }
  assert.equal(covers.size,12);
});
