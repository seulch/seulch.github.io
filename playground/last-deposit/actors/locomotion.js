// Human locomotion in metres. The two legs share one distance clock. A foot
// travels at exactly the inverse ground velocity for its contact interval.
// Fit hip height to both chains before solving either knee, through all three stages
// of the stride (heel strike, full support and toe-off).
import { Vector3, Quaternion, Euler, MathUtils } from 'three';

const {max,min,sin,cos,abs,exp,hypot,sqrt,atan2,PI}=Math;
const {clamp,lerp,smoothstep}=MathUtils;
const TAU=PI*2;
const footProfiles={
  // heel from ankle, metatarsal length, outward yaw in the source mesh
  joon:[.061,.221,.326],mina:[.06,.218,.061],tae:[.052,.214,.234],
  patrol:[.055,.22,.194],elder:[.054,.229,.266],student:[.061,.197,.275]
};
const inverse=new Quaternion(), shinQ=new Quaternion(), deltaQ=new Quaternion();
const euler=new Euler(), axis=new Vector3(), knee=new Vector3(), tip=new Vector3();
const offset=new Vector3();

export function measureLeg(leg,model,pelvis) {
  const a=leg.calf.position,b=leg.foot.position;
  leg.upper=a.length();
  leg.lower=b.length();
  leg.upperDir=a.clone().normalize();
  leg.lowerDir=b.clone().normalize();
  leg.ankle=leg.thigh.position.clone().add(a).add(b).add(pelvis.position);
  leg.floor=new Vector3();
  leg.rotation=new Quaternion();
  leg.profile=footProfiles[model];
  leg.armRest=[new Quaternion(),new Quaternion(),new Quaternion()];
}

// The toe/heel pivots move the ankle along a circle. This also fixes the
// tangential displacement that otherwise looks like shoe slip at toe-off.
function placeFoot(leg,phase,r,weight,jog,stance,reach,crouch,air,landing) {
  const {sign,ankle,floor,profile}=leg;
  const [heel,toeLength,splay]=profile;
  const support=phase<stance;
  const t=support?phase/stance:(phase-stance)/(1-stance);
  const arc=support?0:sin(PI*t);
  const stride=weight*(1-.65*crouch);
  const heelAngle=(.164-.08*jog)*stride;
  const release=(.44+.30*jog)*stride;
  const angle=support?release*smoothstep(t,.66,1)-heelAngle*(1-smoothstep(t,0,.20)):
    release*(1-smoothstep(t,.12,.84))-heelAngle*smoothstep(t,.72,.98)+.45*arc*jog*(1-t);
  const pivot=angle>0?toeLength:-heel;
  // Match angular velocity at the ends. Trail the knee in the recovery arc.
  const along=reach*(support?1-2*t:-cos(PI*t)-(1-stance)/(PI*stance)*sin(TAU*t)*exp(-4*arc))
    -(.041+.123*jog)*stride*arc*(1.3-t);
  const pitch=angle+air*(sign===1?.08:.52);
  const fall=landing*(sign===1?.02:-.04);
  const height=ankle.y*cos(pitch)+pivot*sin(pitch);
  const roll=pivot*(1-cos(pitch))+ankle.y*sin(pitch);
  const raise=arc*weight*(.068+jog*.192-.032*crouch)*(1.35-.83*t);
  const heelLift=sign===1?.23:.07;
  const front=sign===1?.225:-.276;
  const width=lerp(abs(ankle.x),.079-.036*jog,weight)+.038*crouch;
  const lateral=sign*(width-.009*arc*weight);
  const forward=ankle.z+lerp(along,front,air)+roll+fall;
  const sy=sin(r.heading),cy=cos(r.heading);
  floor.set(cy*lateral+sy*forward, height+raise*(1-air)+heelLift*air-.002,
    cy*forward-sy*lateral);
  leg.rotation.setFromEuler(euler.set(pitch,r.heading,0,'YXZ'));
  // A little outward rotation remains at rest and during a walk. Correct
  // each shoe independently because the six source poses have different yaw.
  const straighten=weight*(.77+.19*jog);
  deltaQ.setFromEuler(euler.set(0,-sign*splay*straighten,0,'XYZ'));
  leg.rotation.multiply(deltaQ);
  offset.copy(leg.thigh.position).applyQuaternion(r.bones.Pelvis.quaternion);
  const dx=floor.x-offset.x-r.bones.Pelvis.position.x;
  const dz=floor.z-offset.z-r.bones.Pelvis.position.z;
  const length=leg.upper+leg.lower-.0019;
  return floor.y-offset.y+sqrt(max(.06,length*length-dx*dx-dz*dz));
}

function bendKnee(leg,pelvis) {
  const {upper:a,lower:b,upperDir,lowerDir,thigh,calf,foot}=leg;
  axis.copy(leg.floor).sub(pelvis.position).applyQuaternion(inverse).sub(thigh.position);
  const len=clamp(axis.length(),abs(a-b)+.001,a+b-.0003);
  axis.normalize();
  const axial=(len*len+a*a-b*b)/(2*len);
  knee.set(.09*leg.sign,0,1);
  knee.addScaledVector(axis,-knee.dot(axis)).normalize();
  knee.multiplyScalar(sqrt(max(0,a*a-axial*axial))).addScaledVector(axis,axial);
  tip.copy(axis).multiplyScalar(len).sub(knee).normalize();
  thigh.quaternion.setFromUnitVectors(upperDir,knee.normalize());
  shinQ.setFromUnitVectors(lowerDir,tip);
  calf.quaternion.copy(thigh.quaternion).invert().multiply(shinQ);
  foot.quaternion.copy(shinQ).invert().multiply(inverse).multiply(leg.rotation);
}

function facing(group,r,step,target,amount) {
  const x=group.position.x,z=group.position.z,yaw=group.rotation.y;
  const dx=x-(r.lastX??x),dz=z-(r.lastZ??z);
  r.lastX=x;r.lastZ=z;
  const travelled=hypot(dx,dz);
  let turn=r.heading??0;
  if (target>.03&&travelled>.0001&&travelled<1.15) {
    const u=(dx*cos(yaw)-dz*sin(yaw))/travelled;
    const v=(dx*sin(yaw)+dz*cos(yaw))/travelled;
    // Walk backwards when reversing. At the lateral boundary, hysteresis
    // prevents a tiny change of camera yaw from swapping both supporting legs.
    r.reverse=v<-.12?true:v>.12?false:r.reverse;
    turn=atan2(r.reverse?-u:u,abs(v));
    turn=clamp(turn,-PI*.5,PI*.5);
  } else if (target<.04||!step) {
    turn=0;
    r.reverse=false;
  }
  r.heading=lerp(r.heading||0,turn*amount,step?1-exp(-step*17):1);
  const dyaw=yaw-(r.lastYaw??yaw);
  r.lastYaw=yaw;
  const turnRate=step?clamp(atan2(sin(dyaw),cos(dyaw))/step,-3.3,3.3):0;
  r.turn=lerp(r.turn||0,turnRate,1-exp(-step*10));
}

export function moveBody(group,r,step,target,pose) {
  const {Pelvis:hips,Spine:spine,Chest:chest,Neck:neck,Head:head}=r.bones;
  const controls=group.userData;
  const seated=pose==='sit',down=pose==='down';
  const ready=pose==='aim'||pose==='punch';
  const chasing=target>r.speed;
  const damp=k=>step?1-exp(-step*k):1;
  const wasMoving=r.speed>.04;
  r.speed=lerp(r.speed,target,damp(chasing?18:13));
  const amount=smoothstep(r.speed,.02,.95);
  const jog=smoothstep(r.speed,1.6,3.5);
  const sprint=smoothstep(r.speed,3.4,6.64);
  const strideSpeed=r.speed/r.scale;
  const hz=lerp(.765+.205*min(strideSpeed,2.2),1.295+.085*min(strideSpeed,7),jog);
  const stance=min(.61-.242*jog,.651*hz/max(.3,strideSpeed));
  const reach=min(.335,strideSpeed*stance/(2*hz))*amount;
  r.aim=lerp(r.aim||0,ready?1:0,damp(ready?23:16));
  r.pitch=lerp(r.pitch||0,clamp(controls.aimPitch||0,-.56,.6)*r.aim,damp(18));
  r.crouch=lerp(r.crouch||0,controls.crouching&&!seated&&!down?1:0,damp(14));
  const airborne=(controls.jumpHeight||0)>.005;
  if (r.wasAirborne&&!airborne)r.landed=0;
  r.landed=(r.landed??3)+step;
  r.wasAirborne=airborne;
  const air=smoothstep(controls.jumpHeight||0,.001,.49);
  const airborneSpeed=clamp((controls.jumpVelocity||0)/5.6,-1,1)*air;
  const landing=r.landed<.27?sin(PI*r.landed/.27)*(1-r.landed/.31):0;
  const crouch=r.crouch,k=r.aim,time=r.time;
  facing(group,r,step,target,amount);
  if(!wasMoving&&target>.3)r.cycle=r.cycle>.5?.53:.03;
  r.cycle=(r.cycle+(r.reverse?-1:1)*step*hz*min(1,strideSpeed*2.3)*(1-air)+1)%1;
  const phase=(r.cycle-stance*.5)*TAU;
  const weightShift=cos(phase)*amount,lead=-sin(phase)*amount;
  const breath=sin(time*2.33+.19*sin(.81*time));
  const still=1-amount;
  const lean=r.turn*(.008+.014*jog);
  // Weight shifts onto the planted foot. Compress into a stop, absorb
  // landing and counter-rotate the shoulders before solving the legs.
  const sway=(.031-.016*jog)*weightShift+.011*still*sin(time*1.13);
  const bob=lerp(-.031-.021*cos(2*phase+PI),-.029-.047*cos(2*phase),jog)*amount;
  const dip=max(0,r.speed-target)*.004+.119*landing;
  const height=r.y-.014+lerp(bob,.003*breath,still)-.243*crouch-dip-.046*air;
  const sy=sin(r.heading),cy=cos(r.heading);
  const hipYaw=-(.111+.048*jog)*lead;
  hips.position.set(sway*cy,r.y,r.z-sway*sy-.091*crouch);
  hips.rotation.set(.029*jog,r.heading+hipYaw,-.052*weightShift-lean,'YXZ');
  const h1=placeFoot(r.sides[0],r.cycle,r,amount,jog,stance,reach,crouch,air,landing);
  const h2=placeFoot(r.sides[1],(r.cycle+.5)%1,r,amount,jog,stance,reach,crouch,air,landing);
  const limit=min(h1,h2),soft=.038;
  hips.position.y=min(height,limit)-max(0,soft-abs(height-limit))**2/(4*soft);
  const age=r.model==='elder'?1:0;
  const bow=.044+.13*jog+.05*sprint+.008*breath+.30*crouch+.087*landing+.075*age+.074*airborneSpeed;
  const armWave=lead*(1-k*.9);
  const windup=hipYaw*(1-k);
  const counter=(.42+.56*k)*r.heading;
  spine.rotation.set(bow-k*.34*r.pitch,-.68*windup-.43*counter,
    .049*weightShift-lean*.69,'YXZ');
  chest.rotation.set(-.031+.012*breath-.66*r.pitch,.159*armWave-.57*counter-k*hipYaw,
    -.023*weightShift,'YXZ');
  const look=still*(1-k)*(.19*sin(time*.91)+.076*sin(time*1.67+.8));
  neck.rotation.set(-.62*bow+.007*breath,-.069*armWave+look*.31-.21*(r.heading-counter),lean*.52);
  head.rotation.set(.016+.013*sin(time*1.56)-.29*bow,-.036*armWave+look*.69-.20*(r.heading-counter),
    .013*sin(time*1.33)+.02*weightShift+lean*.4);
  if(seated) {
    hips.position.set(0,.493,r.z);hips.rotation.set(-.075,0,0);
    spine.rotation.set(.131,0,0);chest.rotation.set(-.082,0,0);
    neck.rotation.set(-.02,0,0);head.rotation.set(.014*sin(time*1.3),.016*sin(time*.74),0);
  } else if(down) {
    hips.position.set(0,.171,-.01);
    hips.rotation.set(-PI*.5,.04,.015);
    spine.rotation.set(.035,0,.047);chest.rotation.set(.035,0,0);
    neck.rotation.set(0,.15,0);head.rotation.set(-.045,.5,0);
  }
  inverse.copy(hips.quaternion).invert();
  for(const leg of r.sides) {
    const {arm,elbow,hand,thigh,calf,foot,sign:d}=leg;
    hand.scale.y=1;
    const swing=d*(.37+.38*jog+.076*sprint)*(-sin(phase-.17))*amount;
    const settle=still*(.024*sin(time*1.76+d)+.01*breath);
    const pump=lerp(swing,d*(.51+.29*airborneSpeed),air);
    arm.rotation.set(.073+.357*jog+pump+settle-.11*crouch,
      -d*(.096+.206*jog+.113*k),d*((r.model==='patrol'?-.105:.032)+
        .047*amount+.076*jog+.06*landing+.302*air),'XYZ');
    elbow.rotation.set(-.147-.22*amount-.889*jog-.19*pump-.083*air-.19*crouch,
      -d*(.046+.18*jog),-d*(.028+.053*jog));
    hand.rotation.set(.096+.087*amount+.043*cos(phase-.35)*d*amount,d*.104,d*.044);
    if(seated) {
      thigh.rotation.set(-1.46,-d*.047,d*.08);
      calf.rotation.set(1.32,0,0);foot.rotation.set(.202,0,0);
      arm.rotation.set(-.855,-d*.13,d*.033,'YXZ');
      elbow.rotation.set(-.806,0,-d*.094);hand.rotation.x=.23;
    } else if(down) {
      thigh.rotation.set(-.055+d*.041,.04,d*.12);
      calf.rotation.set(.08,0,0);foot.rotation.set(.28,d*.36,0);
      arm.rotation.set(-.018,0,d*(d===1?.54:.87),'XYZ');
      elbow.rotation.set(-.135,0,d*.12);hand.rotation.set(.07,.12,0);
    } else {
      bendKnee(leg,hips);
    }
  }
}
