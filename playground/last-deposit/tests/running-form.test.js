import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {register} from 'node:module';
import {Bone,Group,Vector3} from '../vendor/three.module.min.js';
import {updatePresence} from '../actors/presence.js';

// Resolve the same bare import as the game. Avoid loading textures or WebGL.
// Node 22.12 supports register(), but not the newer synchronous hooks.
const three=new URL('../vendor/three.module.min.js',import.meta.url);
register('data:text/javascript,'+encodeURIComponent(`
  export function resolve(id,ctx,next){
    return next(id==='three'?${JSON.stringify(three.href)}:id,ctx);
  }
`));
const {measureLeg,moveBody}=await import('../actors/locomotion.js');

function runner(model,hz){
  // Read the real joint offsets, including each model's shoulder width,
  // heel offset and forearm length, directly from the glTF JSON chunk.
  const data=readFileSync(new URL('../actors/'+model+'.glb',import.meta.url));
  const {nodes}=JSON.parse(data.toString('utf8',20,20+data.readUInt32LE(12)));
  const group=new Group(),bones={};
  function add(i,parent){
    const n=nodes[i],bone=bones[n.name]=new Bone();
    bone.position.fromArray(n.translation);
    parent.add(bone);
    for(const child of n.children||[])add(child,bone);
  }
  add(nodes.findIndex(n=>n.name==='Pelvis'),group);
  const scale=model==='mina'?.944:model==='tae'?1.014:1;
  group.scale.setScalar(scale);
  const sides=['L','R'].map((s,i)=>{
    const leg={sign:i?-1:1,arm:bones['Arm'+s],elbow:bones['Forearm'+s],hand:bones['Hand'+s],
      thigh:bones['Thigh'+s],calf:bones['Calf'+s],foot:bones['Foot'+s]};
    measureLeg(leg,model,bones.Pelvis);
    return leg;
  });
  const {y,z}=bones.Pelvis.position;
  const r={model,bones,sides,scale,width:scale,y,z,cycle:0,time:0,speed:0,
    playable:true,face:{seed:.4},role:model==='joon'?'player':model};
  const dt=1/hz;
  function step(speed,pose='walk',time=dt){
    group.position.z+=speed*time;
    r.pose=pose;r.time+=time;
    updatePresence(r,group.userData,time,Math.abs(speed),0);
    moveBody(group,r,time,Math.abs(speed),pose,null);
    group.updateMatrixWorld();
  }
  step(0,'walk',0);
  return {r,group,step};
}
const point=bone=>new Vector3().setFromMatrixPosition(bone.matrixWorld);
const cast=['joon','mina','tae'];

test('crew run from the hips, carry the arms through and recover the heels without moving a planted shoe',()=>{
  for(const model of cast)for(const hz of [30,60,120]){
    const {r,step}=runner(model,hz);
    for(let i=0;i<hz;i++)step(6.65);
    const {Pelvis,Head,ArmL,ArmR}=r.bones;
    let heel=0,hand=0,planted=0;
    for(let i=0;i<hz;i++){
      step(6.65);
      const shoulders=point(ArmL).lerp(point(ArmR),.5).sub(point(Pelvis));
      const lean=Math.atan2(shoulders.z,shoulders.y);
      assert.ok(lean>.19&&lean<.32,model+' lean '+lean);
      assert.ok(Math.abs(Head.getWorldDirection(new Vector3()).y)<.24);
      for(const leg of r.sides){
        const foot=point(leg.foot);
        heel=Math.max(heel,foot.y/r.scale);
        hand=Math.max(hand,point(leg.hand).y/r.scale);
        assert.ok(foot.y>.071*r.scale);
        const flat=leg.support&&leg.lift<.001;
        if(flat&&leg.last){
          assert.ok(leg.last.distanceTo(foot)<.002,model+' sliding shoe');
          planted++;
        }
        leg.last=flat?foot:null;
      }
    }
    assert.ok(planted>=2&&heel>.56&&heel<.73&&hand>1.29,JSON.stringify({model,hz,planted,heel,hand}));
  }
});

test('the braking step settles, releases before a reversal and never overrides aim, seat or crouch',()=>{
  for(const model of cast)for(const hz of [30,60,120]){
    const {r,group,step}=runner(model,hz);
    for(let i=0;i<hz;i++)step(6.65);
    for(let i=1;i<=hz*.3;i++)step(Math.max(0,6.65-i*28/hz));
    assert.ok(r.presence.brake>.20&&r.presence.brake<.75);
    for(let i=0;i<hz;i++)step(0);
    assert.ok(r.drive===0&&r.presence.brake<.004);
    for(let i=0;i<hz;i++)step(-3.31);
    assert.ok(r.drive<.001);
    for(let i=0;i<hz;i++)step(3.31,'aim');
    assert.ok(r.drive===0&&r.presence.brake===0);
    group.userData.crouching=true;
    for(let i=0;i<hz;i++)step(3.31);
    assert.ok(r.drive===0&&r.presence.brake===0);
    step(0,'sit');
    assert.equal(r.presence,null);
    assert.equal(r.drive,0);
  }
});
