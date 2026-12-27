import test from 'node:test';
import assert from 'node:assert/strict';
import {dist,delta,offset,roads} from '../map.js';
import {fits,travel,resetDynamics} from '../street-physics.js';
import {impact,overlaps} from '../collision.js';
import {driveIntent,recoverTraffic,trafficImpact} from '../vehicles/handling.js';
import {roadLanes,driveTraffic,TrafficFlow,steerCar} from '../traffic.js';

const r=roads[1478],yaw=r.yaw,z=r.len*.45;
const lane=(track,at=z)=>offset(r.a,yaw,at,roadLanes(r).lane(track+.5,at));
const {abs,hypot,PI}=Math;
function sedan(track=2){
  return {...lane(track),type:'sedan',task:'traffic',active:true,speed:12,yaw,spin:0,slip:0,brake:false,
    edge:r,track,dir:1,bearing:yaw,end:r.b,serial:5,cruise:12,steer:0,changed:0,stuck:0,cool:0,model:{}};
}
function scene(cars){
  return {cars,p:{...lane(1,8),yaw,car:cars[0]},flow:new TrafficFlow(),time:3,crew:[],walkers:[],s:{free:true},
    contacts:0,moveCar(c,dt,rate){
      return travel(c,dt,rate,cars,[],null,(_,hit)=>{if(hit.other)this.contacts++;});
    },repair(c){c.hp=100;}};
}
function tick(life,c,dt){
  life.flow.frame++;life.time+=dt;
  if(c.recover>0)recoverTraffic(c,dt);
  if(c.recover>0||c.disabled||c.stranded){
    if(c.speed||c.slip||c.spin)life.moveCar(c,dt,0);
  }else driveTraffic(c,life,dt,steerCar);
}
test('a real Teheran-ro offset head-on leaves a sliding wreck, never a second AI charge',()=>{
  let reference;
  // The game splits slow frames into steps of at most 1/60 s.
  for(const hz of [60,75,90,120,144]){
    const dt=1/hz,b=sedan(),origin=lane(2);
    const a={...offset(origin,yaw,10,1),task:'driver',speed:37,type:'hero',yaw:yaw+PI,active:true,steer:0};
    const life=scene([a,b]);b.roadWet=.8;
    assert.ok(fits(a)&&fits(b));
    let stopped;
    for(let i=0;i<10*hz;i++){
      const rate=driveIntent(a,dt,0,0,false,i>hz*.26,.8,0);
      life.moveCar(a,dt,rate);
      Object.assign(life.p,{x:a.x,z:a.z,speed:a.speed});
      tick(life,b,dt);
      assert.ok(!overlaps(a,b));
      if(i===Math.floor(hz*.6)){
        assert.ok(b.disabled&&b.brake);
        assert.ok(hypot(b.speed,b.slip)>8&&b.spin>0);
      }
      if(i===3*hz){
        assert.ok(dist(origin,b)>11&&dist(origin,b)<19);
        // Depending on the frame the player or the sedan reaches the
        // plate first. A bumper strike should have the same turning sense
        // and a comparable lever arm in both orders.
        assert.ok(delta(yaw,b.yaw)>.15&&delta(yaw,b.yaw)<.53);
        reference??={x:b.x,z:b.z,yaw:b.yaw};
        assert.ok(abs(delta(reference.yaw,b.yaw))<.13);
        assert.ok(dist(reference,b)<.9);
        stopped={x:b.x,z:b.z};
      }
      if(stopped)assert.ok(dist(stopped,b)<.001);
    }
    assert.equal(life.contacts,1);
  }
});

test('disabled cars retain mass and can still be shoved by a secondary impact',()=>{
  const b=sedan(),a={...offset(b,yaw,-4.66),type:'hero',task:'driver',yaw,speed:13,active:true};
  const origin={x:b.x,z:b.z};b.speed=0;
  trafficImpact(b,21);b.recover=0;
  const point=offset(b,yaw,-2.3);
  const hit=impact(a,b,{...point,nx:-Math.sin(yaw),nz:-Math.cos(yaw)},'vehicle');
  assert.ok(hit.loss>4&&b.speed>5&&b.disabled);
  for(let i=0;i<140;i++)travel(b,1/60,0,[b]);
  assert.ok(dist(origin,b)>1.6&&b.speed===0&&b.disabled);
});

test('a moderate side impact reacquires the actual lane without warping or a throttle surge',()=>{
  const c=sedan(0),life=scene([c]);
  Object.assign(c,lane(2),{yaw:yaw+.17,speed:0});
  trafficImpact(c,7);
  const origin={x:c.x,z:c.z};
  for(let n=0;n<60*6;n++){
    const before=c.speed;
    tick(life,c,1/60);
    assert.ok(c.speed<=before+3.35/60);
    if(n===80){
      assert.equal(c.track,2);assert.ok(dist(origin,c)<.01);
    }
  }
  assert.ok(!c.disabled&&!c.stranded&&c.speed>7);
  assert.ok(dist(origin,c)>12);
  assert.ok(abs(delta(yaw,c.yaw))<.04);
});

test('a wrong-way spin stays stopped, and takeover or repair clears the transient hold',()=>{
  const c=sedan(),life=scene([c]);c.speed=0;c.yaw+=PI;
  trafficImpact(c,8);const origin={x:c.x,z:c.z};
  for(let i=0;i<360;i++)tick(life,c,1/60);
  assert.ok(c.stranded&&!c.disabled&&c.brake);
  assert.equal(dist(c,origin),0);
  resetDynamics(c);
  assert.ok(!c.stranded&&!c.realign&&!c.recover);
  for(const role of [{task:'driver'},{task:'patrol'},{task:'parked'},{task:'traffic',story:true}]){
    const q={...sedan(),...role};trafficImpact(q,30);
    assert.ok(!q.disabled&&!q.realign);
    if(q.task==='patrol')assert.ok(q.recover>0&&q.recover<=1.1);
  }
});

test('a stopped wreck remains solid through a quality change and returns cleanly to its traffic pool',()=>{
  const c=sedan(),life=scene([c]),flow=life.flow;
  c.serial=30;c.speed=0;flow.pool=[c];flow.last={...life.p};
  trafficImpact(c,24);flow.allocate(life,0);flow.refresh(life);
  assert.ok(c.disabled&&c.active&&!fits({...c},[c]));
  Object.assign(life.p,offset(life.p,yaw,-67));flow.refresh(life);
  assert.ok(!c.active&&c.pending);
  flow.allocate(life,1);Object.assign(life.p,lane(1,35));flow.refresh(life,true);
  assert.ok(c.active&&!c.pending&&!c.disabled&&!c.stranded&&!c.realign);
  assert.ok(fits(c));
});

test('following traffic changes lanes around a wreck and stops if its flank blocks the passing lane',()=>{
  for(const angle of [0,PI,PI/2]){
    const c=sedan(1),wreck={...sedan(1),...lane(1,z+28),speed:0,disabled:true,yaw:yaw+angle};
    const life=scene([c,wreck]);life.p.car={};
    for(let i=0;i<450;i++){
      tick(life,c,1/60);
      assert.ok(!overlaps(c,wreck));
    }
    assert.equal(life.contacts,0);
    if(angle===PI/2)assert.ok(c.brake&&c.speed===0);
    else assert.ok(c.track!==1&&dist(c,lane(1))>50);
  }
});
