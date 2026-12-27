import test from 'node:test';
import assert from 'node:assert/strict';
import * as map from '../map.js';
import {streetPlan,loosePose} from '../street-obstacles.js';
import {bodyHit,bumperHit,carBox,collider,vehicleHit} from '../collision.js';
import {travel,tickDebris,near,fits} from '../street-physics.js';
import {standProp,propBody,pushProp} from '../loose-props.js';
import {driveIntent,resetHandling} from '../vehicles/handling.js';

const plan=streetPlan(map);
const {offset,roads}=map;
const {abs,PI}=Math;

test('refuse bags start clear of adjacent sacks, utility cabinets and air conditioners',()=>{
  for(const o of plan.obstacles)if(o.kind==='refuse'){
    const shape=collider(o);
    for(const q of near(o.x,o.z)){
      if(q.motion!==o.motion)assert.ok(!bodyHit(shape,q),o.kind+' inside '+q.kind);
    }
  }
});

test('the front corner or a reversing tail can tip a cone by rotation alone',()=>{
  for(const dir of [-1,1])for(const toward of [true,false]){
    const c={x:0,z:0,type:'hero',speed:dir*3,slip:0,yaw:0,turnRate:dir*(toward?.82:-.82)};
    const o={x:1.175,z:dir*2.03,kind:'cone'};
    standProp(o,0);
    const a=carBox(c);
    assert.ok(bodyHit(a,propBody(o)));
    let speed=0;
    pushProp(a,c,o,[c],[o],()=>{},(o,c,h,v)=>{speed=v;});
    assert.ok(!bodyHit(a,propBody(o)));
    assert.equal(o.sleep,!toward);
    if(toward)assert.ok(speed>1.5&&o.vx>0);
    else assert.equal(speed,0);
  }
});

test('real shopfront impacts keep each tipping prop clear of both bumpers, walls and its neighbours',()=>{
  // Reversing at the shop used to take the board through a wall. The café
  // board tipped through a scooter. At the print shop the stand released
  // into a vanishingly small gap before the car had actually backed away.
  for(const [site,x,z,yaw,speed,hz] of [
    ['shop',-1470.752,389.492,.0073+16*PI/12,-22,12],
    ['cafe',-875.585,700.090,-.55764+4*PI/12,22,30],
    // Shoving the whole row changes arrival speed at the stand. At 30 Hz
    // the scooter stays pinned until recoil. At 60 Hz it can tip directly.
    ['print',76.347884,287.726966,2.90028+15*PI/12,22,30],
    ['print',76.347884,287.726966,2.90028+15*PI/12,22,60]
  ]){
    const car={...offset({x,z},yaw,-6.7),yaw:yaw+(speed<0?PI:0),speed,
      task:'driver',type:speed<0?'van':'hero',active:true};
    assert.ok(fits(car),site);
    const touched=new Set();
    let pinned=false,released=false;
    try{
      for(let tick=0;tick<2*hz;tick++){
        travel(car,1/hz,0,[car],[],q=>touched.add(q));
        tickDebris(car,1/hz,[car]);
        const a=carBox(car);
        for(const q of touched){
          const hit=q.hit;
          if(hit.pinned){pinned=true;continue;}
          if(pinned&&q.kind==='delivery scooter'&&hit.t>.1)released=true;
          if(hit.crushed)continue;
          const b=hit.current;
          assert.ok(!bodyHit(a,b)&&!bumperHit(a,b),site+' '+q.kind+' inside car');
          for(const o of near(b.x,b.z)){
            if(o.motion===q||o.motion?.hit&&!o.motion.hit.pinned)continue;
            assert.ok(!bodyHit(b,o),site+' '+q.kind+' inside '+o.kind);
          }
          for(const other of touched){
            if(q===other||other.hit.crushed||other.hit.pinned)continue;
            assert.ok(!bodyHit(b,other.hit.current),site+' moving '+q.kind+' inside '+other.kind);
          }
        }
      }
      assert.ok([...touched].some(o=>o.kind==='delivery scooter'),site);
      if(site==='print'&&hz===30)assert.ok(pinned&&released);
    }finally{
      tickDebris({x:1e4,z:1e4},20,[]);
    }
  }
});

test('a wedged prop falls back to the pavement while its tilt is constrained',()=>{
  const motion=plan.obstacles.find(q=>q.kind==='menu board').motion;
  const hit={age:.1,t:.1,rate:3,sign:1,lift:1.85,slideX:0,slideZ:0,dx:0,dz:0,twist:0};
  const rising=loosePose({...motion,hit});
  const held=loosePose({...motion,hit:{...hit,age:1.1}});
  assert.equal(rising.tilt,held.tilt);
  assert.ok(rising.lift-held.lift>.12);
});

test('sustained steering into a parked sedan stays separated in either gear',()=>{
  const road=roads[2539],yaw=road.yaw,center=offset(road.a,yaw,road.len*.51,-3.1);
  for(const hz of [12,30,60])for(const dir of [-1,1]){
    const dt=1/hz;
    const a={...offset(center,yaw,-7,-1.72),type:'hero',speed:dir*5,active:true,
      task:'driver',yaw:yaw+(dir<0?PI:0)};
    resetHandling(a);
    const b={...center,type:'sedan',yaw:yaw-.12,active:true,task:'parked',speed:0};
    const cars=[a,b];
    assert.ok(fits(a,cars)&&fits(b,cars));
    let contacts=0;
    for(let i=0;i<2*hz;i++){
      const rate=driveIntent(a,dt,dir,.32*dir,false,false,0,1);
      for(const car of cars){
        const {event}=travel(car,dt,car===a?rate:0,cars);
        if(event?.other)contacts++;
        assert.ok(!vehicleHit(carBox(a),carBox(b)));
      }
    }
    assert.ok(contacts>0&&map.dist(b,center)>.1);
  }
});

test('the print-shop row transmits a shove before either bin can be crushed',()=>{
  const yaw=2.90028+15*PI/12;
  const row={x:76.347884,z:287.726966};
  for(const hz of [12,24,30,60,120]){
    const car={...offset(row,yaw,-6.7),yaw,speed:12,task:'driver',active:true,type:'hero'};
    const touched=new Map(),release=Math.round(hz*.6);
    try{
      for(let i=0;i<2*hz;i++){
        if(i===release)car.speed=-4;
        travel(car,1/hz,0,[car],[],o=>{
          assert.ok(!touched.has(o),'one impact callback per item');
          touched.set(o,i);
        });
        tickDebris(car,1/hz,[car]);
        const bins=[...touched.keys()].filter(o=>o.kind==='recycling bin');
        if(i>=release){
          assert.equal(bins.length,2);
          assert.ok(Math.max(...bins.map(o=>touched.get(o)))-Math.min(...touched.values())<=1);
        }
        for(const o of bins){
          assert.ok(!o.hit.crushed);
          const b=o.hit.current,a=carBox(car);
          assert.ok(!bodyHit(a,b)&&!bumperHit(a,b));
          for(const other of touched.keys())if(other!==o&&!other.hit.crushed)
            assert.ok(!bodyHit(b,other.hit.current));
          if(i===release)assert.ok(map.dist(o,b)>2,'both bins slide along the frontage');
          if(i===2*hz-1)assert.ok(o.hit.t*o.hit.rate>1,'unobstructed bin finishes tipping');
        }
      }
    }finally{
      tickDebris({x:1e4,z:1e4},20,[]);
    }
  }
});
