import test from 'node:test';
import assert from 'node:assert/strict';
import {FootMotion, heightAfterLanding, recenter} from '../movement.js';
import {advance, approach, passengerRoute, crossesVehicle, walkAround} from '../transfer.js';
import {delta, dist, offset, places} from '../map.js';

const car={...places.garage.parking,type:'hero'};
test('starts, stops and direction changes conserve momentum without drifting',()=>{
  const distance=[];
  for(const hz of [30,60,120,144]){
    const m=new FootMotion(),dt=1/hz;
    let z=0;
    for(let i=0;i<1.5*hz;i++){
      m.intent(dt,0,Number(i<hz),0,true,false,false,false,false);
      if(!i)assert.ok(m.vz>0&&m.vz<1);
      if(i===hz)assert.ok(m.vz>4);
      z+=m.dz;
    }
    assert.equal(m.vz,0);
    distance.push(z);
    for(let i=0;i<hz;i++)m.intent(dt,0,1,1,false,false,false,false,false);
    assert.ok(Math.abs(Math.hypot(m.vx,m.vz)-3.31)<.001);
    m.intent(dt,0,-1,-1,false,false,false,false,false);
    assert.ok(m.vx>0&&m.vz>0);
    m.resolved(dt,0,m.dz,true);
    assert.ok(!m.vx&&m.vz>0);
  }
  assert.ok(Math.max(...distance)-Math.min(...distance)<.05);
});

test('free look takes the shortest path around north and landing settles',()=>{
  const start=Math.PI-.09,end=-Math.PI+.09;
  for(const hz of [30,60,120]){
    let yaw=start;
    for(let i=0;i<hz;i++){
      const prev=yaw;
      yaw=recenter(yaw,end,11,1/hz);
      assert.ok(yaw>=prev&&yaw-prev<.06);
    }
    assert.ok(Math.abs(delta(yaw,end))<.00001);
  }
  assert.equal(heightAfterLanding(0),0);
  assert.ok(heightAfterLanding(.08)>0);
  assert.equal(heightAfterLanding(.25),0);
});

test('both sides of each vehicle are reachable without crossing the bodywork',()=>{
  for(const type of ['hero','van','taxi','sedan','police','tuner']){
    for(const side of [-1,1])for(const end of [-1,1])for(const hz of [30,60,120]){
      const start={...offset(car,car.yaw,end*3.7,side*.28),yaw:car.yaw};
      const t=approach({...car,type},start,true);
      assert.equal(t.side,side);
      for(let i=0;i<3*hz;i++){
        advance(t,1/hz);
        const dx=t.actor.x-car.x,dz=t.actor.z-car.z;
        const lat=dx*Math.cos(car.yaw)-dz*Math.sin(car.yaw);
        const long=dx*Math.sin(car.yaw)+dz*Math.cos(car.yaw);
        assert.ok(Math.abs(lat)>1.16||Math.abs(long)>2.45,type);
        assert.ok(Number.isFinite(t.actor.yaw));
      }
      assert.ok(dist(t.actor,t.foot)<.0001);
      assert.equal(t.progress,1);
    }
  }
});

test('a blocked door reroutes safely, and quick entry still completes',()=>{
  const start={...offset(car,car.yaw,-3.68),yaw:car.yaw};
  const near=approach(car,start,true);
  const far=approach(car,start,true,p=>dist(p,near.foot)<.5);
  assert.equal(far.side,-near.side);
  assert.equal(approach(car,start,true,()=>true),null);
  for(let i=0;i<100;i++){advance(near,1/60);advance(far,1/60,true);}
  assert.equal(far.progress,1);
  assert.ok(near.progress<1);
  const exit=approach(car,far.foot,false);
  assert.equal(exit.walk,0);
  advance(exit,1);
  assert.equal(exit.progress,1);
});

test('crew share a vehicle without sharing a door position',()=>{
  for(const type of ['hero','tuner','van']){
    const start={...offset(car,car.yaw,-3.68),yaw:car.yaw};
    for(const enter of [true,false]){
      const driver=approach({...car,type},start,enter);
      const crew=[0,1].map(i=>passengerRoute(driver,{...offset(start,car.yaw,-1.6,i?1.8:-1.79),yaw:car.yaw},i));
      assert.ok(dist(crew[0].foot,crew[1].foot)>.8);
      for(const route of crew){
        assert.equal(route.side,-driver.side);
        assert.ok(dist(driver.foot,route.foot)>2.8);
        assert.ok(Math.abs(route.walk+route.duration-driver.walk-driver.duration)<.01);
      }
      assert.equal(passengerRoute(driver,start,0,()=>true),null);
    }
  }
});

test('a crew member leaving the opposite door can round the car on foot',()=>{
  const passenger=offset(car,car.yaw,-.2,-1.45),driver=offset(car,car.yaw,-.2,1.45);
  let pos=passenger;
  for(let i=0;i<3&&crossesVehicle(pos,driver,car);i++){
    const next=walkAround(pos,driver,car);
    assert.ok(dist(next,pos)>.1);
    assert.equal(crossesVehicle(pos,next,car),false);
    pos=next;
  }
  assert.equal(crossesVehicle(pos,driver,car),false);
});
