import test from 'node:test';
import assert from 'node:assert/strict';
import {bodyHit,bumperHit,carBox,dimensions} from '../collision.js';
import {standProp,propBody,pushProp,propWaiting,parkProp,propPose} from '../loose-props.js';
import {advanceProp,travel} from '../street-physics.js';
import {roads,offset,dist} from '../map.js';

function prop(kind,point,yaw=0){
  const o={...point,kind};
  standProp(o,yaw);
  return o;
}

test('a deep substep clears both the bumper and the plate before moving a loose prop',()=>{
  for(const type of ['van','sedan','tuner'])for(const dir of [-1,1])for(const kind of ['bin','cone']){
    const car={type,x:0,z:0,yaw:0,speed:dir*17,active:true},a=carBox(car);
    const o=prop(kind,{x:0,z:0});
    o.z=dir*(dimensions(type).L+propBody(o).L-.075);
    assert.ok(bodyHit(a,propBody(o))&&bumperHit(a,propBody(o)));
    assert.equal(pushProp(a,car,o,[car],[o],()=>{}),undefined);
    assert.ok(!o.crushed&&!bodyHit(a,propBody(o))&&!bumperHit(a,propBody(o)));
  }
});

test('a blocked plate correction never projects a bin through its neighbour',()=>{
  const car={type:'van',x:0,z:0,yaw:0,speed:.4,active:true},a=carBox(car);
  const bin=prop('bin',{x:0,z:a.L+.165});
  const cone=prop('cone',{x:0,z:bin.z+.57});
  const before=[bin.z,cone.z];
  // There is room to clear the chassis but not the projecting front plate.
  assert.ok(pushProp(a,car,bin,[car],[bin,cone],()=>{}));
  assert.deepEqual([bin.z,cone.z],before);
  assert.ok(!bodyHit(propBody(bin),propBody(cone))&&!bin.crushed);
});

test('a side swipe into a cluster settles clear of the next car without resting jitter',()=>{
  const e=roads[2539],yaw=e.yaw,origin=offset(e.a,yaw,e.len*.51,-3.1);
  const at=(z,x)=>offset(origin,yaw,z,x);
  for(const hz of [12,30,60,120]){
    const c={...at(-7,-.16),type:'van',speed:24,yaw:yaw+.05,active:true};
    const other={...at(3.3,.42),type:'sedan',speed:0,yaw,active:true};
    const cars=[c,other],items=[prop('bin',at(-1.71,-.46),yaw+.2),
      prop('cone',at(-1.68,.32),yaw-.76),prop('bin',at(-.694,.29),yaw+.7),
      prop('cone',at(-.72,-.99),yaw+.18)];
    let touches=0,rest;
    for(let i=0;i<5*hz;i++){
      for(const car of cars){
        if(i>=hz)car.speed=car.slip=car.spin=0;
        travel(car,1/hz,0,cars,items,()=>touches++);
      }
      for(const o of items)advanceProp(o,1/hz,cars,items);
      for(const o of items)if(!o.crushed){
        const shape=propBody(o);
        for(const car of cars)assert.ok(!bodyHit(carBox(car),shape)&&!bumperHit(carBox(car),shape));
        for(const q of items)if(o!==q&&!q.crushed)assert.ok(!bodyHit(shape,propBody(q)));
      }
      if(i===4*hz)rest=items.map(o=>({...o}));
    }
    assert.ok(touches>=2);
    assert.ok(items.some(o=>!o.crushed&&o.tilt>0));
    items.forEach((o,i)=>assert.ok(dist(o,rest[i])<1e-6&&o.tilt===rest[i].tilt));
  }
});

test('missing curb clutter backs off between searches and resumes on a district jump',()=>{
  const p={x:517.99,z:-542.93},o=prop('cone',p);
  o.model={visible:true};
  assert.ok(!propWaiting(o,p,1));
  parkProp(o,p,1,0);
  assert.equal(o.model.visible,false);
  assert.ok(o.absent&&propWaiting(o,p,1.1));
  assert.ok(!propWaiting(o,{...p,x:540},1.1));
  assert.ok(!propWaiting(o,p,1.9));
  const set=()=>{};
  o.model={rotation:{set},position:{set(x,y,z){Object.assign(this,{x,y,z});}},scale:{set}};
  for(const y of [.014,.027,.069,.138]){
    propPose(o,y);
    assert.equal(o.model.position.y,y);
  }
});
