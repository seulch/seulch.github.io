import test from 'node:test';
import assert from 'node:assert/strict';
import {dist,offset,roads} from '../map.js';
import {carBox} from '../collision.js';
import {footHit,travel} from '../street-physics.js';
import {advanceFall,beginFall,bodyImpact} from '../actors/fall.js';
import {resetWalker} from '../actors/sidewalk.js';

// Teheran-ro, on a straight section with space for two adjacent cars.
const {a,yaw}=roads[1443],origin=offset(a,yaw,51,-2.8);
const car=(speed,type='hero')=>({...origin,yaw,type,speed,active:true,spin:0,slip:0});
const actor=(c,side=0,angle=0,hz=60)=>{
  const reach=carBox(c).L+.23-.6*Math.abs(c.speed)/hz;
  return {...offset(c,yaw,Math.sign(c.speed)*reach,side),yaw:yaw+angle,speed:1.24};
};
test('only physical contact above the role threshold starts a fall',()=>{
  const c=car(6.5),w=actor(c);
  assert.equal(bodyImpact(w,c,7.5),undefined);
  assert.ok(bodyImpact(w,c,6));
  assert.equal(bodyImpact(actor(c,1.38),c,4),undefined);
  assert.equal(bodyImpact(w,null,4),undefined);
  const launch=(speed,side,angle)=>{
    const c=car(speed),w=actor(c,side,angle);
    return beginFall(w,bodyImpact(w,c));
  };
  const front=launch(15,0,0),back=launch(-9,0,0),graze=launch(15,1,Math.PI);
  assert.equal(front.forward,1);
  assert.equal(back.forward,-1);
  assert.ok(front.lift>back.lift&&front.lift>graze.lift);
  assert.ok(front.duration>graze.duration);
});

function trajectory(type,speed,side,angle,hz,park){
  const c=car(speed,type),w=actor(c,side,angle,hz),start={...w};
  const life={cars:[c],props:[]};
  if(park)life.cars.push({...car(0,'van'),...offset(c,yaw,5.5*Math.sign(speed),park*2.36),yaw:yaw+.07*park});
  const hit=bodyImpact(w,c,7.5,life);
  assert.ok(hit);
  const f=beginFall(w,hit);
  c.speed*=.75;
  for(let i=0;i<2.5*hz;i++){
    if(i)travel(c,1/hz,0,life.cars);
    advanceFall(w,1/hz,life);
    assert.ok(!footHit(w.x,w.z,.205,life.cars),'torso passed through obstacle');
    for(const d of [.67,-.72]){
      const p=offset(w,w.yaw,d*f.spread*f.forward);
      assert.ok(!footHit(p.x,p.z,.12,life.cars),'limb passed through obstacle');
    }
  }
  return dist(start,w);
}

test('direct, oblique and reverse falls clear moving bumpers and neighbouring vans',()=>{
  for(const hz of [30,60,120])for(const park of [-1,0,1])for(const sign of [-1,1]){
    for(const [type,speed,side,angle] of [
      ['hero',8,0,0],['hero',25,1.04,1.5],['van',39,.4,Math.PI],['taxi',-9,.98,-.5]
    ]){
      const d=trajectory(type,speed,side*sign,angle,hz,park);
      assert.ok(d>.35&&d<18);
      if(speed<0)assert.ok(d<11,'the reversing car caught a limb on the plate and carried it indefinitely');
    }
  }
});

test('a standing collapse settles, a dropped umbrella separates, and recycling clears both',()=>{
  const w={...origin,yaw,speed:0,model:{userData:{},getObjectByName:()=>({visible:true,position:{x:.26,y:1,z:.19}})}};
  const life={cars:[],props:[]},f=w.model.userData.fallPose=beginFall(w);
  for(let i=0;i<120;i++)advanceFall(w,1/60,life);
  assert.equal(f.lift,0);
  assert.equal(f.spread,1);
  assert.ok(dist(origin,w)<.65);
  assert.ok(dist(w,f.cover)>.8);
  const rest={...w};
  advanceFall(w,.1,life);
  assert.equal(dist(w,rest),0);
  resetWalker(w);
  assert.equal(w.model.userData.fallPose,null);
  assert.equal(w.fall,null);
});
