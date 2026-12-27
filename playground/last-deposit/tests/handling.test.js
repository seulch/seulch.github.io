import test from 'node:test';
import assert from 'node:assert/strict';
import {driveIntent,recoverTraffic} from '../vehicles/handling.js';
import {travel,resetDynamics} from '../street-physics.js';
import {impact} from '../collision.js';
import {roads,offset,dist,delta} from '../map.js';

const {abs,hypot}=Math;
const avenue=roads[2539],yaw=avenue.yaw,start=offset(avenue.a,yaw,14,-3.1);
function driver(speed=0,type='hero'){
  const c={...start,yaw,speed,steer:0,type,task:'driver',active:true};
  resetDynamics(c);
  return c;
}
function frame(c,hz,wet,pedal=0,turn=0,hand=false,parking=false,engine=0){
  const dt=1/hz;
  const rate=driveIntent(c,dt,pedal,turn,hand,parking,wet,engine);
  const {event}=travel(c,dt,rate,[c]);
  assert.ok(!event,'unobstructed maneuver');
  return c;
}

test('braking from 90 km/h depends on grip and pauses before selecting reverse',()=>{
  for(const wet of [0,1]){
    const distances=[];
    for(const hz of [30,60,120]){
      const c=driver(25);
      for(let i=0;i<hz*4&&c.speed>0;i++)frame(c,hz,wet,-1);
      assert.equal(c.speed,0);
      const d=dist(start,c);
      assert.ok(wet?d>34&&d<39:d>27&&d<32);
      distances.push(d);
      for(let i=0;i<hz*.1;i++)assert.equal(frame(c,hz,wet,-1).speed,0);
      for(let i=0;i<hz*.7;i++)frame(c,hz,wet,-1);
      assert.ok(c.speed<-1.5&&c.speed>-4);
    }
    assert.ok(Math.max(...distances)-Math.min(...distances)<.8);
  }
});

test('launch, overrun, engine upgrades and automatic parking preserve control',()=>{
  for(const type of ['hero','tuner','sedan','van','taxi','police']){
    const stock=driver(0,type),tuned=driver(0,type);
    for(let i=0;i<120;i++){
      frame(stock,60,0,1);
      frame(tuned,60,0,1,0,false,false,2);
    }
    assert.ok(tuned.speed>stock.speed&&stock.speed>6);
    const before=stock.speed;
    for(let i=0;i<30;i++)frame(stock,60,0);
    assert.ok(stock.speed<before&&stock.speed>before-1.4);
    for(let i=0;i<180;i++)frame(stock,60,1,1,0,false,true);
    assert.equal(stock.speed,0);
    assert.equal(stock.slip,0);
  }
  const struck=driver(-16);
  frame(struck,60,1,1);
  assert.ok(struck.speed<-15.7,'a throttle press must not clip crash recoil to the reverse governor');
});

test('full steering at speed stays inside a traction envelope and remains analog',()=>{
  for(const wet of [0,1]){
    const full=driver(25),partial=driver(25),back=driver(-6);
    let peak=0;
    for(let i=0;i<24;i++){
      frame(full,60,wet,0,1);frame(partial,60,wet,0,.4);frame(back,60,wet,0,1);
      peak=Math.max(peak,full.speed*full.turnRate);
    }
    const angle=delta(yaw,full.yaw);
    assert.ok(peak>7&&peak<(wet?9.5:11.5));
    assert.ok(abs(delta(yaw,partial.yaw)/angle-.4)<.03);
    assert.ok(delta(yaw,back.yaw)<0&&back.steerAngle>0);
    for(let i=0;i<45;i++)frame(full,60,wet);
    assert.ok(abs(full.turnRate)<.003);
  }
});

test('rear lock slides and releasing it restores grip without yawing a stationary car',()=>{
  for(const hz of [30,60,120]){
    const slips=[];
    for(const wet of [0,1]){
      const c=driver(17);
      for(let i=0;i<hz*.5;i++)frame(c,hz,wet,0,1,true);
      assert.ok(c.handbrake>.99&&c.slip<-4&&delta(yaw,c.yaw)>.4);
      slips.push(abs(c.slip));
      for(let i=0;i<hz;i++)frame(c,hz,wet,1);
      assert.ok(abs(c.slip)<.01&&abs(c.turnRate)<.05&&c.speed>13);
      const parked=driver();
      for(let i=0;i<hz;i++)frame(parked,hz,wet,1,1,true);
      assert.equal(parked.yaw,yaw);assert.equal(dist(start,parked),0);
    }
    assert.ok(slips[1]>slips[0]+.5);
  }
});

test('a corner rotating into a post participates in the collision and releases steering torque',()=>{
  const c=driver(6);
  Object.assign(c,{x:0,z:0,yaw:0,turnRate:1.5});
  const h={x:.94,z:2,nx:-1,nz:0};
  const event=impact(c,null,h,'post');
  assert.equal(event.approach,3);
  assert.equal(c.turnRate,0);
  assert.ok(c.slip+2*c.spin<1e-8);
  resetDynamics(c);
  assert.ok(!c.spin&&!c.slip&&!c.handbrake&&!c.braking);
});

test('sliding traffic waits for traction, then releases smoothly to its lane',()=>{
  const c={...driver(-2),task:'traffic',recover:.04,spin:1.2,slip:-4,roadWet:1};
  const initial=hypot(c.speed,c.slip);
  for(let i=0;i<120&&c.recover>0;i++){
    recoverTraffic(c,1/60);
    if(c.recover>0)travel(c,1/60,0,[c]);
  }
  assert.ok(c.rejoin>0&&!c.recover);
  assert.ok(hypot(c.speed,c.slip)<initial*.15&&abs(c.spin)<.16);
});

test('parking turns roll about the rear axle without adding speed or dragging the tires sideways',()=>{
  for(const dir of [1,-1])for(const type of ['hero','sedan','van']){
    const c=driver(5*dir,type);
    const axle=type==='van'?1.535:type==='hero'?1.406:1.38;
    for(let i=0;i<50;i++){
      const before=hypot(c.speed,c.slip);
      frame(c,60,0,0,1);
      assert.ok(hypot(c.speed,c.slip)<before+1e-9);
      if(i>15)assert.ok(abs(c.slip-c.turnRate*axle)<.015);
    }
    assert.ok(delta(yaw,c.yaw)*dir>.36);
  }
});
