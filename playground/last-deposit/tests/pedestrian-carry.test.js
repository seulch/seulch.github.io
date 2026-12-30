import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {register} from 'node:module';
import * as T from '../vendor/three.module.min.js';
import {pedestrianLook} from '../actors/pedestrians.js';

const three=new URL('../vendor/three.module.min.js',import.meta.url);
register('data:text/javascript,'+encodeURIComponent(`
  export function resolve(id,ctx,next){
    return next(id==='three'?${JSON.stringify(three.href)}:id,ctx);
  }
`));
const {wearStreet,carryParcel,streetActivity}=await import('../actors/streetwear.js');
const looks=Array.from({length:48},(_,i)=>pedestrianLook(i,0,0));

// Exercise the actual bind offsets for each commuter, without a WebGL context.
function passer(look){
  const model=['elder','student','mina','tae','student','elder','mina','joon'][look.id%8];
  const data=readFileSync(new URL('../actors/'+model+'.glb',import.meta.url));
  const {nodes}=JSON.parse(data.toString('utf8',20,20+data.readUInt32LE(12)));
  const group=new T.Group(),bones={};
  function add(i,parent){
    const n=nodes[i],q=bones[n.name]=new T.Bone();
    q.name=n.name;q.position.fromArray(n.translation);parent.add(q);
    for(const j of n.children||[])add(j,q);
  }
  add(nodes.findIndex(n=>n.name==='Pelvis'),group);
  group.updateMatrixWorld();
  const sides=['L','R'].map((s,i)=>({sign:i?-1:1,arm:bones['Arm'+s],hand:bones['Hand'+s],
    elbow:bones['Forearm'+s],armRest:Array.from({length:3},()=>new T.Quaternion())}));
  const body={parent:group,skeleton:new T.Skeleton(Object.values(bones)),bindMatrix:new T.Matrix4()};
  return {look,model,bones,sides,pose:'walk',body,speed:1.36,accel:0,cycle:.1,time:0};
}

test('carried items follow the free hand in the existing skinned batch, then clear on fall or LOD',()=>{
  const carriers=looks.filter(look=>look.parcel);
  assert.deepEqual(new Set(carriers.map(p=>p.parcel)),new Set(['case','canvas','paper']));
  for(const look of carriers){
    assert.doesNotMatch(look.code,/[BP]/);
    const r=passer(look);
    for(const rainSide of [1,-1]){
      const wear=(streetDistance,mode='walk')=>wearStreet(r,{streetDistance,rainSide},mode,()=>null);
      wear(4);
      assert.equal(r.carryHand,rainSide>0?1:0);
      const geo=r.streetMesh.geometry,{skinIndex,position}=geo.attributes;
      const joint=r.body.skeleton.bones.indexOf(r.sides[r.carryHand].hand);
      let gripVertices=0;
      for(let i=0;i<skinIndex.count;i++)if(skinIndex.getX(i)===joint){
        gripVertices++;
        assert.ok(position.getY(i)>.22);
      }
      assert.ok(gripVertices>100);
      assert.ok(position.array.every(Number.isFinite));
      wear(25);
      assert.equal(r.streetMesh.geometry,geo);
      assert.equal(r.body.parent.children.filter(c=>c.isSkinnedMesh).length,1);
      wear(35);
      assert.equal(r.streetMesh.visible,false);
      assert.equal(r.carryHand,-1);
      wear(2,'down');
      assert.notEqual(r.streetMesh.geometry,geo);
      assert.equal(r.carryHand,-1);
    }
  }
});

test('the carried load stays upright as the shoulders turn, lags gait and settles when stopped',()=>{
  const peaks=[];
  for(const hz of [30,60,120]){
    const r=passer(looks[0]);
    r.carryHand=1;
    let peak=0;
    for(let i=0;i<3*hz;i++){
      r.cycle=i/hz;
      if(i>=2*hz)r.speed=0;
      r.bones.Chest.rotation.set(.13,.36,.07);
      carryParcel(r,1/hz,side=>{
        side.arm.rotation.set(.45,-.08,.16);
        side.elbow.rotation.set(-.9,0,0);
      });
      const hand=r.sides[1].hand;
      assert.ok(hand.getWorldDirection(new T.Vector3()).z>.96);
      peak=Math.max(peak,Math.abs(r.sway));
    }
    assert.ok(Math.abs(r.sway)<.001);
    assert.ok(peak>.1&&peak<.24);
    peaks.push(peak);
  }
  assert.ok(Math.max(...peaks)-Math.min(...peaks)<.01);
});

test('a backpack strap is released before using the umbrella or sprinting',()=>{
  const r=passer(looks[1]);
  r.time=Math.PI/.64/2-r.look.gesture;
  const move=data=>streetActivity(r,data,1/60,side=>{side.arm.rotation.x=.5;});
  move({});
  assert.ok(r.strap>.99);
  r.speed=4;
  for(let i=0;i<20;i++)move({});
  assert.ok(r.strap<.01);
  move({umbrella:true});
  assert.equal(r.strap,0);
});
