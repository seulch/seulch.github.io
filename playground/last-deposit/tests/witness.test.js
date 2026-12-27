import test from 'node:test';
import assert from 'node:assert/strict';
import {roads,offset} from '../map.js';
import {prepareWalker,resetWalker,sidewalkIntent} from '../actors/sidewalk.js';
import {witnessPose} from '../actors/pedestrians.js';

const e=roads[1443],yaw=e.yaw;
const point=(z,x=0)=>offset(e.a,yaw,z+51,x-e.width/2-1.23);
function encounter(i=2){
  const w={...point(0),yaw,bearing:yaw,speed:1.2,cruise:1.2,hp:100,flee:0,model:{userData:{}}};
  prepareWalker(w,i);resetWalker(w);
  const p={...point(4),yaw:yaw+Math.PI,aim:true};
  return {w,life:{p,s:{gun:1},walkers:[w],cars:[],crew:[],props:[]}};
}
function tick(w,life,hz=60,t=1){
  for(let i=0;i<Math.round(hz*t);i++)sidewalkIntent(w,life,1/hz,0);
}

test('a directed, visible firearm gets a defensive response before a shot, then a turn away',()=>{
  for(const hz of [24,60,120]){
    const {w,life}=encounter();
    tick(w,life,hz,.07);
    assert.ok(!w.alarm);
    tick(w,life,hz,.38);
    assert.equal(w.model.userData.witness.kind,'aim');
    assert.equal(w.pace,0);
    assert.equal(w.flee,0);
    tick(w,life,hz,.85);
    assert.ok(w.flee>0&&w.turnAway);
    assert.equal(w.hp,100);
    resetWalker(w);
    assert.equal(w.model.userData.witness,null);
    assert.equal(w.turnRate,0);
  }
});

test('ordinary camera rotation, unarmed players, facing away and distant pedestrians do not raise the alarm',()=>{
  for(const adjust of [
    ({p})=>p.aim=false,({s})=>s.gun=0,({s})=>s.gun=6,
    ({p})=>p.yaw=yaw,({p})=>Object.assign(p,point(-3)),({p})=>Object.assign(p,point(13))
  ]){
    const {w,life}=encounter();adjust(life);tick(w,life);
    assert.ok(!w.alarm&&!w.model.userData.witness);
  }
});

test('a crash between two other cars directs attention toward the impact, not the player',()=>{
  const {w,life}=encounter();
  life.p={...point(-24),yaw,aim:false};
  const hit={...point(2,3.8),age:0,severity:.446};
  life.cars=[{...point(-1,4),active:true,yaw,type:'sedan',speed:0,collision:hit},
    {...point(4,4),active:true,yaw,type:'sedan',speed:0,collision:{...hit,severity:.27}}];
  sidewalkIntent(w,life,1/60,0);
  const event=w.model.userData.witness;
  assert.equal(event.kind,'crash');assert.equal(event.side,1);
  assert.equal(w.sourceX,hit.x);assert.equal(w.sourceZ,hit.z);
  assert.ok(w.look>0&&w.flinch>0);
  // A second collision on the next frame must not keep restarting the pose.
  tick(w,life,60,.45);
  assert.equal(w.model.userData.witness,event);
  assert.ok(event.age>.43&&w.flee>0&&w.turnAway);
  for(const car of life.cars)car.collision=null;
  tick(w,life,60,3);
  assert.equal(w.model.userData.witness,null);
});

test('bumper taps, old contacts, parked pool cars and distant impacts do not start a panic',()=>{
  for(const change of [{severity:.03},{age:.8},{active:false},point(-56)]){
    const {w,life}=encounter();life.p.aim=false;
    const hit={...point(1,4),severity:.85,age:0,...change};
    life.cars=[{...point(-2,4),type:'sedan',speed:0,yaw,active:hit.active??true,collision:hit}];
    tick(w,life);
    assert.ok(!w.alarm&&!w.flee&&!w.model.userData.witness);
  }
});

test('people further along the sidewalk turn to run without copying the nearest witness',()=>{
  const {w,life}=encounter();Object.assign(life.p,point(7));
  tick(w,life,60,.32);
  const event=w.model.userData.witness;
  assert.equal(event.kind,'sight');assert.equal(witnessPose(event).palms,false);
  tick(w,life,60,.33);
  assert.ok(w.flee>0);
});

test('the defensive pose builds, holds, recovers and mirrors without depending on render frequency',()=>{
  for(const kind of ['aim','crash','sight','horn','dodge'])for(const temper of [.03,.51,.99]){
    const event={kind,level:.91,side:1,temper,age:0};
    const result=witnessPose(event);
    assert.equal(result.shield,0);assert.equal(result.gasp,0);
    for(const hz of [24,60,120]){
      let high=0;
      for(let i=1;i<=hz*1.5;i++){
        event.age=i/hz;
        const prev=result.shield;
        assert.equal(witnessPose(event,result),result);
        const other=witnessPose({...event,side:-1});
        assert.equal(result.recoil,-other.recoil);
        // A smoothstep's maximum slope is 1.5 divided by its duration.
        // The fastest startle has a 178 ms lift from rest.
        assert.ok(result.shield>=0&&result.shield<=1&&Math.abs(prev-result.shield)<8.5/hz);
        high=Math.max(high,result.shield);
      }
      assert.ok(high>(kind==='horn'?.1:.6));
      assert.ok(!result.shield&&!result.recoil&&!result.duck&&!result.gasp);
    }
  }
});
