import test from 'node:test';
import assert from 'node:assert/strict';
import {dist,offset,places,roads} from '../map.js';
import {travel,footHit,walk,fits} from '../street-physics.js';
import {bodyImpact,beginFall,advanceFall} from '../actors/fall.js';

const {abs,cos,sin,PI}=Math;
const bank=places.bank.lot,road=roads[1478],crosswalk=offset(road.a,road.yaw,85,-1.61);
const entry=offset(bank,bank.yaw,bank.l/2);
function scene(speed,{wall=false,side=0,crossing=0,role='civilian',space=3.48}={}){
  const y=wall?bank.yaw:road.yaw+PI,origin=wall?offset(entry,y,.335):crosswalk;
  const c={...offset(origin,y,space),yaw:y+(speed<0?0:PI),speed,type:'hero',task:'driver',active:true};
  const w={...offset(origin,y,0,side),yaw:y+PI/2,hp:100,active:true,speed:crossing,role};
  const life={p:{car:c},cars:[c],props:[],walkers:[],guards:[],cops:[],hits:0,hitWalker(o,car,contact){
    const impact=bodyImpact(o,car,role==='civilian'?7.5:role==='police'?6:4,this,contact);
    if(!impact)return false;
    this.hits++;this.impact=impact;o.hp=0;beginFall(o,impact);
    if(o.role==='civilian')c.speed*=.75;
    return true;
  }};
  if(role==='civilian'){w.slot=0;life.walkers.push(w);}
  else if(role==='police')life.cops.push({active:true,foot:true,officer:w});
  else life.guards.push(w);
  return {c,w,life};
}
function tick({c,w,life},dt){
  const {blocked}=travel(c,dt,0,[c],[],null,null,null,life);
  if(w.hp>0)walk(w,sin(w.yaw)*w.speed*dt,cos(w.yaw)*w.speed*dt,.318,[c],[]);
  else advanceFall(w,dt,life);
  return blocked;
}

test('the driver reaches a crossing walker once, at the actual bumper, in both gears',()=>{
  for(const hz of [60,75,90,120,144,165])for(const speed of [8.7,-8.7,10,-10,24,33]){
    const run=scene(speed,{crossing:1.3,side:-.18}),{w,c,life}=run;
    let frame=0;
    while(!life.hits&&frame<hz){tick(run,1/hz);frame++;}
    assert.equal(life.hits,1);
    const expected=(3.48-2.35-(speed<0?.074:.069)-.32)/abs(speed);
    assert.ok(abs(frame/hz-expected)<=1/hz+.0002);
    assert.ok(abs(c.speed-speed*.75)<1e-7);
    assert.ok(abs(life.impact.speed-abs(speed))<.001);
    const fall=w.fall;
    for(let i=0;i<hz*.38;i++)tick(run,1/hz);
    assert.equal(w.fall,fall);assert.equal(life.hits,1);
  }
});

test('slow contact cannot carry an upright walker through a glass wall or issue a strike',()=>{
  for(const hz of [60,90,144])for(const speed of [6.4,-6.4]){
    const run=scene(speed,{wall:true}),{c,w,life}=run;
    let stopped=false;
    for(let i=0;i<hz;i++){
      if(tick(run,1/hz)===w)stopped=true;
      assert.ok(fits(c)&&!footHit(w.x,w.z,.315,[c]));
    }
    assert.ok(stopped&&c.brake&&c.speed===0);
    assert.ok(dist(c,entry)>3);
    assert.equal(life.hits,0);
  }
});

test('a fast wall contact leaves room for the fall, even under renewed throttle',()=>{
  for(const hz of [60,90,120,165])for(const speed of [9,12,19,33,-9]){
    const run=scene(speed,{wall:true}),{c,w,life}=run;
    let peak=0;
    for(let i=0;i<hz*.85;i++){
      const x=w.x,z=w.z;
      if(!c.speed&&i>hz*.35)c.speed=Math.sign(speed)*.03;
      tick(run,1/hz);
      peak=Math.max(peak,Math.hypot(x-w.x,z-w.z));
      assert.ok(!footHit(w.x,w.z,.26,[c]));
      if(w.fall)for(const end of [-.72,.67]){
        const q=offset(w,w.yaw,end*w.fall.spread*w.fall.forward);
        assert.ok(!footHit(q.x,q.z,.12,[c]),'the wall or car crossed a limb');
      }
    }
    assert.ok(peak<.2);
    assert.equal(life.hits,1);
    assert.ok(dist(c,entry)>2.88);
  }
});

test('a mirror graze is harmless and role-specific thresholds use closing speed',()=>{
  const near=scene(24,{side:1.37});
  for(let i=0;i<45;i++)tick(near,1/60);
  assert.equal(near.life.hits,0);
  for(const [role,limit] of [['civilian',7.5],['police',6],['guard',4]]){
    for(const gap of [-.2,.2]){
      const run=scene(limit+gap,{role});
      for(let i=0;i<30;i++)tick(run,1/60);
      assert.equal(run.life.hits,gap>0?1:0);
    }
  }
});


test('reversing back toward a person already down cannot apply the strike a second time',()=>{
  const run=scene(12),{c,w,life}=run;
  for(let i=0;i<70;i++)tick(run,1/60);
  assert.equal(life.hits,1);
  const fall=w.fall;
  // Same pedestrian, now across a rear bumper in a second approach.
  Object.assign(c,offset(w,c.yaw,3.6),{speed:-8});
  assert.ok(fits(c));
  for(let i=0;i<24;i++)tick(run,1/60);
  assert.equal(life.hits,1);
  assert.equal(w.fall,fall);
  assert.equal(c.speed,-8);
});
