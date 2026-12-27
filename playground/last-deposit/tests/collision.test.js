import assert from 'node:assert/strict';
import test from 'node:test';
import * as map from '../map.js';
import {carBox,bodyHit,collider,diskHit,dimensions,overlaps,impact,markImpact} from '../collision.js';
import {travel,near,walk,settle,footHit,fits,tickDebris} from '../street-physics.js';
import {streetPlan} from '../street-obstacles.js';

const {abs,cos,sin,PI}=Math;
const {roads,places,offset,dist}=map;
const arterial=roads[1443];
const sample=map.streetSamples.filter(r=>r.edge===arterial)[1];
const lamp={...offset(sample,sample.yaw,0,-7),yaw:sample.yaw-PI/2};
const center=offset(arterial.a,arterial.yaw,51,-1.72);
const car=(pt,yaw,speed=0,type='hero')=>({...pt,type,yaw,speed,active:true});
const at=(pt,yaw,z,x=0)=>offset(pt,yaw,z,x);

test('all mapped roads and all 19 mission entrances remain clear of street furniture',()=>{
  const {obstacles}=streetPlan(map);
  assert.ok(obstacles.length>34000);
  const kinds=new Set();
  for(const q of obstacles){
    kinds.add(q.kind);
    assert.ok(Number.isFinite(q.x)&&Number.isFinite(q.z));
    assert.ok(q.r>0||q.w>0&&q.l>0&&Number.isFinite(q.yaw),q.kind);
  }
  for(const kind of ['streetlamp','utility pole','signal','tree','bench','delivery scooter','shelter post','payphone','bollard','air conditioner'])assert.ok(kinds.has(kind),kind);
  for(const r of roads){
    for(let i=0;i<=Math.ceil(r.len/.65);i++){
      const p=at(r.a,r.yaw,Math.min(i*.65,r.len));
      for(const q of near(p.x,p.z))if(diskHit(p.x,p.z,1.04,q))assert.fail(q.kind+' blocks road '+r.id);
    }
  }
  for(const site of Object.values(places)){
    assert.ok(!footHit(site.x,site.z,.33),site.id);
    assert.ok(fits({...site.parking,type:'van'}),site.id);
  }
});

test('thin streetlamp catches every bumper, including reverse and long frame intervals',()=>{
  for(const type of ['van','hero','tuner','sedan','police','taxi']){
    for(const dir of [-1,1])for(const hz of [12,30,60,144]){
      const yaw=lamp.yaw+(dir<0?PI:0);
      const c=car(at(lamp,lamp.yaw,-7),yaw,dir<0?-10:47,type);
      let event;
      for(let i=0;i<hz&&!event;i++)({event}=travel(c,1/hz,0));
      assert.equal(event?.material,'streetlamp');
      assert.ok(abs(dist(c,lamp)-dimensions(type).L-.19-(dir>0?.069:.074))<.38);
      assert.ok(c.speed*dir<=0&&abs(c.speed)<5.1);
      const hit=markImpact(c,event);
      assert.ok(dir*hit.forward>.93&&abs(hit.side)<.01);
      assert.ok(fits(c));
      c.speed=-dir*5;
      const start=dist(c,lamp);
      for(let i=0;i<10;i++)travel(c,1/60,0);
      assert.ok(dist(c,lamp)>start+.8,'able to back out');
    }
  }
});

test('walking stops at posts, benches, scooters and parked vehicles without blocking a near miss',()=>{
  const park=places.park,garage=places.garage.lot;
  for(const target of [lamp,{...at(park,park.yaw,-1.25,3.77),yaw:park.yaw+PI},
    {...at(garage,garage.yaw,garage.l/2+.842,-5.7),yaw:garage.yaw+PI}]){
    const p=at(target,target.yaw,-2);
    assert.equal(walk(p,sin(target.yaw)*3,cos(target.yaw)*3,.32),true);
    assert.ok(dist(target,p)>.41);
    assert.ok(!footHit(p.x,p.z,.32));
  }
  const a=car(center,arterial.yaw),p=at(a,a.yaw,-4);
  walk(p,sin(a.yaw)*5,cos(a.yaw)*5,.32,[a]);
  assert.ok(abs(dist(a,p)-(2.35+.074+.32))<.001);
  const clear=at(a,a.yaw,-4,1.47);
  assert.equal(walk(clear,sin(a.yaw)*6,cos(a.yaw)*6,.32,[a]),false);
});

test('off-center and reverse broadside strikes exchange momentum without crossing the other car',()=>{
  for(const angle of [PI/2,.74,-.74])for(const dir of [-1,1])for(const side of [-1,1]){
    const yaw=arterial.yaw;
    const a=car(at(center,yaw,-6),yaw+(dir<0?PI:0),dir*19);
    const b=car(at(center,yaw,0,2.04*side),yaw+angle,0,'sedan');
    let struck=false;
    for(let i=0;i<50;i++){
      const {event}=travel(a,1/60,0,[a,b]);
      if(event?.other===b)struck=true;
      travel(b,1/60,0,[a,b]);
      assert.equal(overlaps(a,b),false);
    }
    assert.ok(struck);
    assert.ok(dist(b,at(center,yaw,0,2.04*side))>.14);
  }
  const a=car(at(center,arterial.yaw,-6),arterial.yaw,31);
  const b=car(at(center,arterial.yaw,0,3.85),arterial.yaw+PI/2,0,'sedan');
  for(let i=0;i<20;i++)assert.ok(!travel(a,1/60,0,[a,b]).event);
  assert.equal(a.speed,31);
});

test('wall scrapes preserve tangential momentum and parking speed does not bounce',()=>{
  const wall=collider({x:0,z:4,yaw:0,w:80,l:3,kind:'wall'});
  const glancing=car({x:0,z:1.13},1.36,20);
  const h=bodyHit(carBox(glancing),wall);
  const event=impact(glancing,null,h,'wall');
  assert.ok(event.slide>19&&event.loss<5);
  assert.ok(glancing.speed>17);
  const slow=car({x:0,z:.17},0,.85);
  const touch=bodyHit(carBox(slow),wall);
  impact(slow,null,touch,'wall');assert.equal(slow.speed,0);
  assert.ok(!impact(slow,null,touch,'wall'),'no repeat damage while stationary');
});

test('a pre-update save inside a lamp is separated locally without losing its heading',()=>{
  const c=car(lamp,lamp.yaw,0,'van');
  assert.ok(!fits(c));settle(c);
  assert.ok(fits(c));assert.ok(dist(c,lamp)<1.3);assert.equal(c.yaw,lamp.yaw);
  const once={...c};settle(c);assert.deepEqual(c,once);
});

test('a scooter yields once at speed, with all three components sharing one fall',()=>{
  // Use the shop's clear side. The garage scooter is pinned from this
  // direction and must stop the car on the first substep, tested below.
  const q=streetPlan(map).clutter.filter(e=>e.scooter)[1].frame;
  const yaw=q.yaw+5*PI/18,c=car(at(q,yaw,-6),yaw,13);
  let hits=0;
  for(let i=0;i<28&&!hits;i++)travel(c,1/60,0,[],[],()=>hits++);
  assert.equal(q.motion.hit?.pinned,false);
  assert.equal(hits,1);assert.ok(q.motion.hit);
  assert.ok(c.speed<13&&c.speed>10);
  const {dx,dz,sign,twist}=q.motion.hit;
  const pivot={x:q.x+dx,z:q.z+dz};
  for(const u of [-q.motion.halfWidth,0,q.motion.halfWidth]){
    const tip=at(pivot,q.yaw+twist,q.motion.height*sign,u);
    assert.ok(!map.inside(tip.x,tip.z,.05),'fallen scooter must stay outside the garage');
  }
  tickDebris(c,15,[c]);assert.ok(q.motion.hit,'stays down while visible');
  tickDebris(places.coex,1,[]);assert.equal(q.motion.hit,null);
});

test('a scooter pinned against the garage tips after reversing and stays solid on a second approach',()=>{
  const q=streetPlan(map).clutter.find(e=>e.scooter).frame;
  const yaw=places.garage.yaw+PI,c=car(at(q,yaw,-6),yaw,13);
  let hits=0;
  function step(n){
    for(let i=0;i<n;i++){
      travel(c,1/60,0,[],[],()=>hits++);
      tickDebris(c,1/60,[c]);
    }
  }
  try{
    step(15);
    assert.ok(c.speed<=0&&fits(c),'stops on the first contact frame');
    step(7);
    const impact=q.motion.hit;
    assert.ok(impact.pinned&&impact.t===0);
    assert.ok(c.speed<=0&&hits===1);
    assert.ok(footHit(q.x,q.z,.18));
    c.speed=-4;step(54);
    assert.ok(!impact.pinned&&impact.t>.5);
    const {body}=impact;
    assert.ok(footHit(body.x,body.z,.18));
    assert.ok(!bodyHit(carBox(c),body));
    c.speed=5;
    for(let i=0;i<70;i++){
      step(1);assert.ok(!bodyHit(carBox(c),body));
    }
    assert.equal(hits,1);
    assert.ok(c.speed<1);
    assert.ok(dist(c,q)>2.2);
  }finally{tickDebris(places.coex,15,[]);}
});

test('a shop crash keeps the menu board, bins and neighboring fixtures separate',()=>{
  const motions=new Set(streetPlan(map).obstacles.map(o=>o.motion).filter(Boolean));
  const bin=[...motions].filter(o=>o.kind==='recycling bin').sort((a,b)=>dist(a,places.shop)-dist(b,places.shop))[0];
  for(const speed of [15,25])for(const angle of [10,11]){
    const yaw=bin.yaw+angle*PI/18;
    const c=car(at(bin,yaw,-6.5,-.68),yaw,speed);
    try{
      for(let i=0;i<24&&!bin.hit;i++)travel(c,1/30,0);
      assert.ok(bin.hit);
      const {body}=bin.hit;
      for(const o of near(body.x,body.z)){
        if(o.motion===bin)continue;
        assert.ok(!bodyHit(body,o.motion?.hit?.body||o),'overlap with '+o.kind);
      }
    }finally{tickDebris(places.coex,15,[]);}
  }
});

test('lamp at the garage folds only the struck mirror without kicking the chassis',()=>{
  const c=car({x:-1144.877,z:725.455},PI/8);
  assert.equal(fits(c),false);
  const {event}=travel(c,1/60,0);
  assert.equal(event,undefined);
  assert.equal(c.folded,1);
  assert.equal(fits(c),true);
  // Check walking clearance away from the lamp itself.
  Object.assign(c,center,{yaw:arterial.yaw});
  const point=at(c,c.yaw,.84,1.37);
  assert.equal(footHit(point.x,point.z,.32,[c]),undefined);
  c.folded=0;
  assert.ok(footHit(point.x,point.z,.32,[c]));
});

test('all street trees leave space around signal posts across streaming boundaries',()=>{
  for(const p of streetPlan(map).obstacles)if(p.kind==='tree'){
    for(const q of near(p.x,p.z))if(q.kind==='signal')assert.ok(dist(p,q)>=1.42);
  }
});

test('light objects cannot stop the car as if they were a concrete wall',()=>{
  for(const [x,z,yaw,first] of [[-1473.87884,392.42034,2.27716,'menu board'],[81.71637,291.87777,4.02468,'refuse']]){
    const c=car({x,z},yaw,25),hits=[];
    try{
      for(let i=0;i<18;i++){
        const {event}=travel(c,1/60,0,[c],[],o=>hits.push(o.kind));
        tickDebris(c,1/60,[c]);
        if(event){
          assert.ok(!['cardboard','refuse','menu board','recycling bin'].includes(event.material),event.material);
          break;
        }
        assert.ok(c.speed>17);
      }
      assert.equal(hits[0],first);
    }finally{tickDebris({x:1e4,z:1e4},20,[]);}
  }
});

test('cones and bins stay solid to people and a second car throughout a fall',async()=>{
  const {standProp,propBody}=await import('../loose-props.js');
  const {advanceProp}=await import('../street-physics.js');
  for(const hz of [12,30,60,120])for(const kind of ['cone','bin']){
    const yaw=arterial.yaw,o={...center,kind,r:kind==='cone'?.235:.325};
    standProp(o,yaw);
    for(const speed of [10,6]){
      const c=car(at(o,yaw,-4.1),yaw,speed),start={...o};
      let touched=0;
      for(let i=0;i<hz*.44;i++){
        travel(c,1/hz,0,[c],[o],()=>touched++);
        advanceProp(o,1/hz,[c],[o]);
        assert.ok(!bodyHit(carBox(c),propBody(o)),kind+' under the car at '+hz+' Hz');
        assert.ok(footHit(o.x,o.z,.25,[],[o]));
      }
      assert.ok(touched);
      assert.ok(dist(start,o)>1.09);
      for(let i=0;i<2*hz;i++)advanceProp(o,1/hz,[],[o]);
      assert.ok(o.sleep&&o.tilt===PI/2);
    }
  }
});

test('folded wings still sweep parked mirrors, and plate brackets cannot pass through each other',()=>{
  const yaw=arterial.yaw;
  for(const folded of [2,3]){
    const c=car(at(center,yaw,-4),yaw,4),b=car(at(center,yaw,0,1.957),yaw,0,'sedan');
    c.folded=folded;
    for(let i=0;i<65;i++)travel(c,1/60,0,[c,b]);
    assert.equal(b.folded,2);
    assert.ok(c.speed>=3.99);
  }
  const a=car(center,yaw),b=car(at(center,yaw,4.685),yaw,0,'sedan');
  assert.equal(fits(a,[b]),false);
  Object.assign(b,at(center,yaw,4.818));
  assert.equal(fits(a,[b]),true);
});

test('a shortened crumple zone leaves axle position, mirrors and vehicle origin stable',async()=>{
  const {mirrorBox,bumperBox}=await import('../collision.js');
  const c=car(center,arterial.yaw);
  const original=carBox(c),mirror=mirrorBox(original,1);
  c.model={userData:{bumper:{active:true,front:2.11,rear:2.35,nose:.012,tail:.074}}};
  const crushed=carBox(c);
  assert.ok(dist(mirrorBox(crushed,1),mirror)<1e-8);
  assert.ok(dist(bumperBox(crushed,-1),bumperBox(original,-1))<1e-8);
  assert.ok(abs(original.L-crushed.L-.12)<1e-8);
  for(let i=0;i<120;i++)travel(c,1/60,0);
  assert.ok(dist(c,center)<1e-8);
  c.speed=6;
  for(let i=0;i<60;i++)travel(c,1/60,0);
  assert.ok(abs(dist(c,center)-6)<1e-8);
});
