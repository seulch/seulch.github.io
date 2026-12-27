import test from 'node:test';
import assert from 'node:assert/strict';
import {Bone,Vector3,Quaternion} from '../vendor/three.module.min.js';
import {impactMotion,braceBody} from '../actors/impact-pose.js';

function pose(age,strength,side=1,forward=0){
  const motion=impactMotion({age,side,forward,strength});
  const bones={Pelvis:new Bone(),Chest:new Bone(),Spine:new Bone(),Neck:new Bone(),Head:new Bone()};
  bones.Pelvis.position.set(0,.868,-.035);
  const sides=[1,-1].map(sign=>{
    const ankle=new Vector3(sign*.119,.098,-.06);
    const floor=ankle.clone();
    floor.y-=.002;
    return {arm:new Bone(),elbow:new Bone(),hand:new Bone(),sign,ankle,floor,
      rotation:new Quaternion(),profile:[.061,.221,.326]};
  });
  braceBody({bones,sides},motion);
  return {motion,bones,sides};
}

test('a brush flinches, a harder strike buckles, and both release before input resumes',()=>{
  const light=pose(.45,.12),hard=pose(.45,1);
  assert.ok(light.motion.drop<.062&&hard.motion.drop>.34);
  assert.ok(pose(.075,.8).motion.blink>.8);
  assert.equal(pose(.39,.8).motion.blink,0);
  for(const t of [0,1.32,1.35]){
    const {bones,sides}=pose(t,1);
    assert.equal(bones.Pelvis.position.y,.868);
    for(const b of Object.values(bones))assert.ok(b.quaternion.w>.999999);
    for(const s of sides){
      assert.ok(s.floor.distanceTo(s.ankle)<.00201);
      for(const b of [s.arm,s.elbow,s.hand])assert.ok(b.quaternion.w>.999999);
    }
  }
});

test('a side impact mirrors the brace and the load, and a rear impact pitches the torso forward',()=>{
  const l=pose(.26,.89,1),r=pose(.26,.89,-1);
  assert.ok(l.bones.Pelvis.position.x>.05);
  assert.equal(l.bones.Pelvis.position.x,-r.bones.Pelvis.position.x);
  assert.equal(l.bones.Chest.rotation.y,-r.bones.Chest.rotation.y);
  assert.equal(l.sides[0].arm.rotation.z,-r.sides[1].arm.rotation.z);
  assert.ok(l.sides[0].arm.rotation.z>Math.abs(l.sides[1].arm.rotation.z));
  const back=pose(.45,.97,0,1),front=pose(.45,.97,0,-1);
  assert.ok(back.bones.Spine.rotation.x>front.bones.Spine.rotation.x);
  assert.ok(back.bones.Pelvis.position.z>front.bones.Pelvis.position.z);
});

test('successive steps support the weight through the full brace and recovery at variable frame rates',()=>{
  for(const hz of [24,60,120])for(const force of [.17,.6,1]){
    let last=0,high=0,turns=0;
    for(let i=0;i<=hz*1.35;i++){
      const {sides,motion}=pose(i/hz,force,-.6,.8);
      assert.ok(Math.abs(motion.drop-last)<3.3/hz);
      last=motion.drop;
      const lift=sides.map(s=>{
        const toe=new Vector3(0,-s.ankle.y,s.profile[1]).applyQuaternion(s.rotation);
        return toe.y+s.floor.y;
      });
      assert.ok(Math.min(...lift)>=-.002001);
      assert.ok(Math.min(...lift)<.009);
      const up=lift.findIndex(v=>v>.02)+1;
      if(up&&up!==high)turns++;
      high=up;
    }
    assert.ok(turns>=(force===1?5:3));
  }
});
