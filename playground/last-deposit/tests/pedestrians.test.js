import test from 'node:test';
import assert from 'node:assert/strict';
import {pedestrianLook,streetPosture} from '../actors/pedestrians.js';
import {prepareWalker,resetWalker} from '../actors/sidewalk.js';

const cast=(x,z)=>Array.from({length:36},(_,i)=>pedestrianLook(i,x,z));

test('a local crowd has separate identities, silhouettes and strides with no per-frame rerolls',()=>{
  for(const [x,z] of [[-1138,725],[-1557,564],[1317,-407],[0,0]]){
    const line=cast(x,z);
    for(const [n,look] of line.entries()){
      assert.equal(look,pedestrianLook(n,x,z));
      assert.equal(look.id%8,n%8);
      assert.ok(look.tempo>.75&&look.tempo<1.12);
      assert.ok(look.height>.87&&look.height<1.06);
      assert.ok(look.width>.89&&look.width<1.1);
    }
    assert.equal(new Set(line.map(q=>q.id)).size,line.length);
    assert.equal(new Set(line.map(q=>q.height)).size,line.length);
    assert.equal(new Set(line.map(q=>q.cadence)).size,line.length);
    assert.ok(new Set(line.map(q=>q.cut)).size>=7);
    assert.ok(new Set(line.map(q=>q.jacket)).size>=11);
    assert.ok(new Set(line.map(q=>q.code)).size>=26);
  }
});
test('recycling changes the local wardrobe and restores pace without touching a non-walker',()=>{
  const w={x:-1557,z:564,model:{userData:{}}};
  prepareWalker(w,2);resetWalker(w);
  const old=w.model.userData.pedestrian;
  w.x=1317;w.z=-407;resetWalker(w);
  const current=w.model.userData.pedestrian;
  assert.notEqual(old.code,current.code);
  assert.equal(w.tempo,current.tempo);
  const actor={model:{userData:{}}};resetWalker(actor);
  assert.equal(actor.model.userData.pedestrian,undefined);
});

test('casual gestures yield to danger, sprinting and avoidance',()=>{
  const bone=()=>({rotation:{x:0,y:0,z:0}});
  const rig={time:8.6,speed:1.45,bones:{Spine:bone(),Neck:bone(),Head:bone(),Chest:bone()},
    sides:[1,-1].map(sign=>({sign,arm:bone(),elbow:bone()}))};
  const rest=structuredClone(rig),look=pedestrianLook(3,0,0);
  for(const context of [{flinch:1},{rainPanic:1},{glance:-1.01}]){
    streetPosture(rig,look,context);assert.deepEqual(rig,rest);
  }
  rig.speed=4.3;streetPosture(rig,look,{});rig.speed=rest.speed;assert.deepEqual(rig,rest);
  streetPosture(rig,look,{});assert.notDeepEqual(rig,rest);
});
