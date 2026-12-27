// The moving contact footprint is handled by fall.js. Here each chain
// starts in the actual pose at contact, including the current stride.
import {MathUtils,Vector3,Quaternion} from 'three';
const {max,min,PI,sin,exp}=Math;
const {clamp,smoothstep}=MathUtils;
const point=new Vector3(),axis=new Vector3(),base=new Vector3(),turn=new Quaternion(),parent=new Quaternion();
const samples=new WeakMap();

export function captureFall(r){
  return {time:0,hips:r.bones.Pelvis.position.clone(),
    start:r.body.skeleton.bones.map(b=>b.quaternion.clone())};
}

// Find the supporting surfaces of the dressed mesh. Sampling a small fixed
// subset of the skinned vertices accounts for different shoes, shoulders
// and faces without allocating a collision mesh per actor.
function supports(r,ground){
  const mesh=r.body,geo=mesh.geometry;
  let groups=samples.get(geo);
  if(!groups){
    const {skinIndex:idx,skinWeight:wt}=geo.attributes;
    const part=mesh.skeleton.bones.map(b=>{
      const side=b.name.endsWith('L')?0:1;
      if(/Arm|Hand|Forearm/.test(b.name))return 1+side;
      if(/Calf|Foot|Thigh/.test(b.name))return 3+side;
      return 0;
    });
    groups=Array.from({length:5},()=>[]);
    for(let i=0;i<idx.count;i+=17){
      let best=0;
      for(let j=1;j<4;j++)if(wt.getComponent(i,j)>wt.getComponent(i,best))best=j;
      groups[part[idx.getComponent(i,best)]].push(i);
    }
    samples.set(geo,groups);
  }
  r.bones.Pelvis.updateWorldMatrix(true,true);
  mesh.updateMatrixWorld(true);
  const low=r.fall.low??=new Float32Array(5);

  for(let j=0;j<5;j++){
    let base=10;
    for(const i of groups[j]){
      mesh.getVertexPosition(i,point).applyMatrix4(mesh.matrixWorld);
      base=min(base,point.y-ground);
    }
    low[j]=base/r.scale;
  }
  return low;
}

// Rotate the chain in the vertical plane containing its support point.
// Solving in world space also handles an arm that reached past the head.
function lower(bone,end,target,amount){
  base.setFromMatrixPosition(bone.matrixWorld);
  const x=end.x-base.x,z=end.z-base.z,h=end.y-base.y;
  const len=Math.hypot(x,z,h);
  if(len<.08)return;
  axis.set(-z,0,x).normalize();
  const tilt=Math.asin(clamp((target-base.y)/len,-.97,.97))-Math.asin(clamp(h/len,-1,1));
  bone.parent.getWorldQuaternion(parent);
  axis.applyQuaternion(parent.invert());
  bone.quaternion.premultiply(turn.setFromAxisAngle(axis,amount*clamp(tilt,-.92,.92)));
}

export function animateFall(group,r,dt){
  const f=r.fall,data=group.userData,impact=data.fallPose;
  const {duration=.54,energy=0,side=1,style=.5,forward=-1,lift=0}=impact||{};
  const age=f.time=impact?.time??f.time+dt;
  const t=clamp(age/duration,0,1),after=max(0,age-duration);
  const stretch=sin(PI*t),late=sin(PI*t*t);
  const weight=smoothstep(t,.01,1),bend=sin(PI*weight);
  const {Pelvis,Spine,Chest,Head,Neck}=r.bones;
  const joints=r.body.skeleton.bones;
  const bounce=sin(after*23)*exp(-after*8.9);
  const kick=(1+.39*energy)*bend+.23*bounce;
  // Hips are caught by the leading edge first. The shoulders trail and
  // rotate past them. An asymmetric brace protects the face on a front fall.
  Pelvis.rotation.set(forward*PI*.5,side*(.085*late+.025*bounce),
    side*(.19*bend+.033*style+.095*bounce),'YXZ');
  Spine.rotation.set(-forward*.018+.25*bend,side*.095*bend,.058*side*late);
  Chest.rotation.set(-.04*forward+.076*kick,side*(.22*kick+.07*style),side*.051*late);
  Neck.rotation.set(.034+.19*stretch,side*.21*weight,-side*.058*bend);
  Head.rotation.set(-.063+.12*late+.093*bounce,side*(forward>0?.97:.4+.41*style),-.026*side);
  for(const l of r.sides){
    const d=l.sign,near=side===d;
    const flex=near?.17+.45*style:.055+.065*style;
    const prone=forward>0;
    const thigh=prone?.075:-.49*flex;
    const knee=prone?.064:flex;
    l.thigh.rotation.set(thigh-(near?.59:.29)*kick,.09*d,d*((near?.22:.08)+.14*kick));
    l.calf.rotation.set(knee+(near?1.09:.6)*kick+.26*late,0,0);
    l.foot.rotation.set((prone?.73:.21)+.19*late,d*(.19+.34*style),d*.07);
    const spread=prone?(near?1.78:.81):(near?.42+.36*style:.27+.18*style);
    l.arm.rotation.set((prone?-.16:.23)-.37*kick,d*(prone?-.18:.035),d*(spread+.5*kick),'XYZ');
    l.elbow.rotation.set((prone?-.27:-.035)-.79*kick,-d*.15*late,d*(prone&&near?1.23:.19));
    l.hand.rotation.set(-.084-.27*late,d*(prone?1.15:.32),d*.045);
  }
  for(let i=0;i<joints.length;i++){
    const b=joints[i];
    const k=b===Pelvis?weight:b===Head||b===Chest?smoothstep(t,.19,.99):smoothstep(t,0,.79);
    b.quaternion.slerp(f.start[i],1-k);
  }
  // Free fall of the pelvis ends in a short damped rebound. The extremities
  // continue to settle after the torso instead of freezing on contact.
  const floor=.146,drop=f.hips.y-floor;
  const rise=lift*duration*t*(1-t);
  Pelvis.position.set(f.hips.x*(1-weight)+.035*side*stretch,
    floor+drop*(1-t*t)+rise-.076*bend+.042*max(0,bounce),f.hips.z*(1-weight)-.033*stretch);
  const settle=smoothstep(t,.74,1);
  let low=supports(r,group.position.y);
  if(settle){
    const floorY=group.position.y+low[0]*r.scale;
    for(const l of r.sides){
      // Let the elbow reach the floor before the wrist. Retain a small
      // bend in the leading leg instead of locking both knees straight.
      lower(l.arm,point.setFromMatrixPosition(l.elbow.matrixWorld),floorY+.079,settle);
    }
    for(const l of r.sides){
      l.hand.updateWorldMatrix(true,false);
      lower(l.elbow,point.setFromMatrixPosition(l.hand.matrixWorld),floorY+.068,settle);
      const footHeight=forward>0?.145:.09;
      lower(l.thigh,point.setFromMatrixPosition(l.foot.matrixWorld),floorY+footHeight,settle);
    }
    low=supports(r,group.position.y);
  }
  const gap=min(...low);
  Pelvis.position.y+=max(.003-gap,(.003-gap)*settle)+.024*max(0,bounce);
  data.fallen=t>.69;
  f.done=after>.77;
}
