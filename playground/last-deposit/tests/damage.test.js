import assert from 'node:assert/strict';
import test from 'node:test';
import {dimensions} from '../collision.js';
import {recordDamage,lampPower,validDamage,zones} from '../vehicles/damage.js';
import {fresh,types,restore,validate} from '../session.js';

const vehicle=(type='hero',yaw=0)=>({type,x:152,z:-409,yaw,damage:[]});
function strike(car,x,z,loss,slide=0,material='wall',side=false){
  const c=Math.cos(car.yaw),s=Math.sin(car.yaw);
  return recordDamage(car,{x:car.x+c*x+s*z,z:car.z-s*x+c*z,
    nx:side?c:s,nz:side?-s:c,loss,slide,material});
}
function lights(car){
  const {W,L}=dimensions(car.type),levels=[];
  lampPower(car.damage,W,L,{setComponent:(i,n)=>levels[i]=n});
  return levels;
}

test('parking taps and plastic props leave no dent, while sliding contact abrades the side',()=>{
  const car=vehicle();
  assert.equal(strike(car,0,2.35,2.8),false);
  assert.equal(strike(car,0,2.35,27,0,'cone'),false);
  assert.deepEqual(car.damage,[]);
  assert.equal(strike(car,.95,.44,2.1,12,'rail',true),true);
  assert.equal(car.damage[0].slide,1);
  assert.ok(car.damage[0].depth<.012);
  assert.deepEqual(lights(car),[1,1,1,1]);
});

test('local damage follows each car body and its yaw, including corner and rear strikes',()=>{
  for(const type of types)for(const yaw of [0,-2.8,.204,Math.PI/2]){
    const car=vehicle(type,yaw),{W,L}=dimensions(type);
    strike(car,W,L,18,15,'wall',true);
    assert.equal(car.damage[0].x,W);
    assert.ok(car.damage[0].z<L);
    const front=lights(car)[0];
    assert.ok(front>0&&front<1);
    assert.deepEqual(lights(car),[front,1,1,1]);
    strike(car,-.615,-L,26,0,'streetlamp');
    assert.equal(car.damage[1].z,-L);
    assert.ok(Math.abs(car.damage[1].x+.615)<1e-10);
    assert.ok(validDamage(car));
    assert.deepEqual(lights(car),[front,1,1,0]);
  }
});

test('damage is bounded, merges locally and cannot lose a severe dent to parking scrapes',()=>{
  const car=vehicle(),{W,L}=dimensions(car.type);
  for(let i=0;i<20;i++)strike(car,.015*i,L,21);
  assert.equal(car.damage.length,1);assert.equal(car.damage[0].depth,.48);
  strike(car,.1,-L,16);strike(car,W,0,19);strike(car,-W,0,12);
  assert.equal(car.damage.length,zones);
  const before=structuredClone(car.damage);
  assert.equal(strike(car,W,1.7,2,12,'rail',true),false);
  assert.deepEqual(car.damage,before);
  assert.equal(strike(car,W,1.7,25,2,'vehicle',true),true);
  assert.equal(car.damage.length,zones);
  assert.equal(car.damage[0].depth,.48);
  assert.ok(validDamage(car));
});

test('both the active and mission vehicle round-trip without breaking legacy checkpoints',async()=>{
  const legacy=fresh(true);
  assert.deepEqual(validate(structuredClone(legacy)),legacy);
  const saved=structuredClone(legacy),car=vehicle(saved.car.type);
  strike(car,.64,2.35,23);
  saved.car.damage=car.damage;
  saved.required={...saved.car,type:'van',damage:[{x:.985,z:.22,depth:.19,span:.7,slide:.12}]};
  assert.deepEqual(await restore(new Blob([JSON.stringify(saved)])),saved);
  for(const invalid of [null,'x',{},[null],[...Array(5).fill(car.damage[0])],
    ...[{span:3},{depth:Infinity},{slide:-.1},{z:1.6},{x:5}].map(change=>[{...car.damage[0],...change}])]){
    for(const key of ['car','required']){
      const bad={...saved,[key]:{...saved.car,damage:invalid}};
      assert.throws(()=>validate(bad),/checkpoint/);
    }
  }
});

test('a severe centered vehicle hit loads both front rails while a pole stays local',()=>{
  for(const type of types){
    const {W,L}=dimensions(type);
    const broad=vehicle(type,.9),narrow=vehicle(type,.9),corner=vehicle(type,.9);
    strike(broad,0,L,14.6,0,'vehicle');
    strike(narrow,0,L,14.6,0,'streetlamp');
    strike(corner,.8*W,L,14.6,0,'vehicle');
    const dent=broad.damage[0];
    assert.ok(dent.depth>.30&&dent.depth<.35);
    assert.ok(dent.span>1.1&&narrow.damage[0].span<.6);
    const [left,right,...tail]=lights(broad);
    assert.ok(left<.05&&right<.05);
    assert.deepEqual(tail,[1,1]);
    assert.deepEqual(lights(narrow),[1,1,1,1]);
    assert.deepEqual(lights(corner),[0,1,1,1]);
    for(const car of [broad,narrow,corner])assert.ok(validDamage(car));
  }
});

test('a shallow scrape cannot restore a failed lamp or shrink the prior glass fracture',()=>{
  const car=vehicle(),{L}=dimensions(car.type);
  strike(car,0,L,15,0,'vehicle');
  const pressure=car.damage[0].depth;
  assert.deepEqual(lights(car),[0,0,1,1]);
  strike(car,.24,L,1.9,14,'rail');
  assert.equal(car.damage.length,1);
  const d=car.damage[0];
  assert.ok(d.depth*(1-.33*d.slide)>=pressure-1e-8);
  assert.equal(d.x,0);
  assert.deepEqual(lights(car),[0,0,1,1]);
  assert.ok(validDamage(car));
});

test('low-speed and sliding contacts remain milder than a direct hard impact',()=>{
  const a=vehicle(),b=vehicle(),c=vehicle(),{L}=dimensions('hero');
  strike(a,0,-L,7,0,'vehicle');strike(b,0,-L,14,20,'vehicle');strike(c,0,-L,14,0,'vehicle');
  assert.ok(a.damage[0].depth<.07);
  assert.ok(b.damage[0].depth<c.damage[0].depth*.72);
  assert.equal(b.damage[0].slide,1);
  assert.deepEqual(lights(a),[1,1,1,1]);
  assert.ok(lights(c)[2]<.1&&lights(c)[3]<.1);
  assert.ok(validDamage(c));
});
