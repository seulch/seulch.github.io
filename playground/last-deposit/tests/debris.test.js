import test from 'node:test';
import assert from 'node:assert/strict';
import {dimensions,collider,diskHit} from '../collision.js';
import {recordDamage} from '../vehicles/damage.js';
import {lostPlates,scatterPoint,sweepTire} from '../vehicles/scatter.js';
import {contact,trace} from '../vehicles/scrub.js';

test('a centered rail impact can release both screws, with the same result across a reload',()=>{
  for(const type of ['hero','taxi','van','tuner','police','sedan']){
    const {W,L}=dimensions(type),car={type,x:0,z:0,yaw:0,damage:[]};
    const hit=(x,z,loss,slide=0)=>recordDamage(car,{x,z,loss,slide,nx:0,nz:-1,material:'wall'});
    hit(.82*W,L,24);
    assert.equal(lostPlates(car.damage,L),0);
    hit(0,-L,10);
    assert.equal(lostPlates(car.damage,L),0);
    hit(0,L,25);
    assert.equal(lostPlates(car.damage,L),1);
    hit(0,-L,26);
    assert.equal(lostPlates(JSON.parse(JSON.stringify(car.damage)),L),3);
    assert.equal(lostPlates([],L),0);
  }
});

const plate=()=>({plate:true,x:0,y:.51,z:.04,yaw:0,vx:3,vy:.73,vz:.32,
  tilt:1.4,spin:4,tumble:-3,radius:.216,thickness:.009,half:.062,bounces:0});

test('plate tumbles, bounces off a narrow post and settles above the paving at 12–120 Hz',()=>{
  const pole=collider({x:1.15,z:0,r:.18});
  for(const hz of [12,30,60,120]){
    const p=plate();
    for(let n=0;n<hz*4;n++){
      scatterPoint(p,1/hz,()=>.067,(x,z,r)=>diskHit(x,z,r,pole));
      assert.ok(p.y>=.076-1e-8&&p.x<1.15);
      assert.equal(diskHit(p.x,p.z,p.radius,pole),undefined);
    }
    assert.ok(p.rest&&p.bounces>0);
    assert.equal(p.tilt,0);
    assert.ok(Math.abs(p.y-.076)<1e-8);
  }
});

test('an intervening wheel pass kicks a settled part, a nearby miss leaves it alone',()=>{
  const p={...plate(),x:.6,z:1.32,rest:true},tire={s:0,c:1,x:0,z:0,length:1.6,width:.118,speed:22};
  assert.ok(!sweepTire(p,tire));
  assert.ok(p.rest);
  assert.ok(sweepTire(p,{...tire,x:.52}));
  assert.ok(!p.rest&&p.vy>0&&p.vx>0&&p.vz>0);
});

test('the outside tire spins faster, the handbrake locks only the rear, lateral slip scrubs rubber',()=>{
  const wheel=(c,x,z,speed=13)=>contact(c,speed,x,z,0,{});
  const corner={turnRate:.5};
  assert.ok(wheel(corner,-.8,1.4).roll>wheel(corner,.8,1.4).roll);
  assert.equal(wheel(corner,-.8,1.4).scrub,0);
  const locked={handbrake:1};
  assert.equal(wheel(locked,.8,1.4).roll,13);
  assert.equal(wheel(locked,.8,-1.4).roll,0);
  assert.equal(wheel(locked,.8,-1.4).scrub,1);
  assert.equal(wheel({slip:10},.8,1.4,0).scrub,1);
  assert.equal(wheel({},.8,1.4,-8).roll,-8);
});

test('sideways skid strips keep their width, and stop at a teleport or a gap in rendering',()=>{
  const o={};
  const push=(x,t,i)=>trace(o,x,.025,0,t,i,.8,.12);
  push(1,0,0);push(1.25,1/60,1);
  assert.ok(o.write);
  assert.ok(Math.abs(o.dz0)===.12&&Math.abs(o.dz1)===.12);
  push(200,2/60,2);assert.equal(o.write,false);
  push(200.1,4/60,4);assert.equal(o.write,false);
  push(200.2,5/60,5);assert.ok(o.write);
});
