import test from 'node:test';
import assert from 'node:assert/strict';
import {updatePresence,supportShoe,settleTorso} from '../actors/presence.js';
import {followHair} from '../actors/portrait.js';
import {wheelGround,footHeight} from '../vehicles/ground.js';
import terrain from '../terrain.json' with {type:'json'};
import {roads,offset} from '../map.js';

const player=()=>({role:'player',pose:'walk',time:0,playable:true,face:{seed:.48},
  lastYaw:0,aim:0,yaw:0,bones:{}});
function play(r,hz,sec,speed=0,data={}){
  for(let i=0;i<Math.round(sec*hz);i++){
    r.time+=1/hz;
    updatePresence(r,data,1/hz,speed,0,null);
  }
  return r.presence;
}

test('the gaze precedes the hand, and movement or a new pose releases the idle gesture',()=>{
  for(const hz of [24,60,120]){
    const r=player();
    const p=play(r,hz,4.31);
    assert.ok(p.tilt<-.2&&p.cuff<.1);
    play(r,hz,.87);
    assert.ok(p.nod>.58&&p.cuff>.99&&p.weight>.95);
    play(r,hz,.33,4.4);
    assert.ok(p.cuff<.01&&p.idle===0&&p.weight<.04);
    play(r,hz,1,6.6);
    assert.ok(p.effort>.9);
    play(r,hz,.7);
    assert.ok(p.effort>.45&&p.effort<.8);
    for(const pose of ['sit','down']){
      r.pose=pose;
      assert.equal(play(r,hz,.1),null);
    }
    r.pose='walk';
    assert.equal(play(r,hz,.1,0,{performance:{}}),null);
    play(r,hz,.1);
    updatePresence(r,{},1/hz,0,0,{blink:1});
    assert.equal(r.presence,null);
  }
  const crowd={...player(),playable:false};
  assert.equal(play(crowd,60,5.1),undefined);
});

test('a companion tracks attention without inheriting the player gesture or snapping across north',()=>{
  const r={...player(),role:'mina'};
  const p=play(r,60,5.17,0,{attention:.47});
  assert.ok(p.look>.43&&p.cuff===0);
  const flow={x:0,y:0};
  followHair(flow,{...r,cycle:0,speed:0},1/60,false);
  assert.ok(flow.x<0&&flow.x>-.002);
  r.yaw=-Math.PI+.001;r.lastYaw=Math.PI-.001;
  updatePresence(r,{attention:.47},1/60,0,r.yaw,null);
  assert.ok(Math.abs(p.turn)<.05&&p.idle>5);
  const names=['Head','Neck','Chest','Spine','Pelvis'];
  r.bones=Object.fromEntries(names.map(key=>[key,{rotation:{x:0,y:0,z:0}}]));
  settleTorso(r,1/60);
  assert.ok(r.bones.Head.rotation.y>r.bones.Neck.rotation.y);
  assert.ok(r.bones.Neck.rotation.y>r.bones.Chest.rotation.y);
  assert.ok(Number.isFinite(p.lastYaw));
});

// Original Teheran-ro case, in the same metre coordinates and orientation
// as the rendered .196 m granite cap at 53 m along the eastbound road.
const road=roads[1443],yaw=road.yaw-Math.PI*.5;
const ground=wheelGround(terrain),u=Math.sin(yaw),v=Math.cos(yaw);
ground.curb(road,53,-road.width*.5-.116,.098,2,.13,.13);
const at=d=>offset(road.a,road.yaw,53,-road.width*.5-d);
const surface=(x,z,a,b)=>ground.height(x,z,.104,a,b,.053);
function sole(d,root=d,sign=1,straighten=0){
  const leg={...at(d),sign,yaw,straighten,ankle:{y:.098},profile:[.061,.221,.326]};
  const deck=footHeight(ground,at(root),u,v);
  supportShoe(leg,{deck,scale:1,surface},0,.096,0);
  const a=leg.shoePitch||0,y=leg.shoeY??.096,s=sign*.326*(1-straighten);
  const roll=leg.shoeRoll||0;
  return [-.04,.04,.185].map(k=>{
    const f=k*Math.cos(s)*Math.cos(a)+roll-.098*Math.sin(a),l=k*Math.sin(s);
    const x=leg.x+u*f+v*l,z=leg.z+v*f-u*l;
    return deck+y-.098*Math.cos(a)-k*Math.cos(s)*Math.sin(a)-surface(x,z,u,v);
  });
}
test('each planted foot follows the Teheran-ro curb independently including a stop on top',()=>{
  assert.equal(footHeight(ground,at(.1),u,v),.136);
  for(const d of [-.32,-.23,-.1,-.03,.015,.1,.15,.18,.31,.48]){
    for(const sign of [-1,1])for(const straight of [0,.77]){
      const clear=sole(d,d+.21*sign,sign,straight);
      const low=Math.min(...clear);
      assert.ok(low>=-.009&&low<.021,`at ${d}, clearance ${low}`);
    }
  }
  for(const sign of [-1,1]){
    const stopped=sole(.48+.021*sign,.48,sign);
    assert.ok(stopped.every(y=>Math.abs(y+.002)<.00001));
  }
});
test('a level route retains the original two-millimetre contact bias with no extra roll',()=>{
  for(let d=-4.2;d<-1.4;d+=1.4/60){
    for(const q of sole(d))assert.ok(Math.abs(q+.002)<1e-7);
  }
});
