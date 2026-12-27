// Human locomotion in metres. The two legs share one distance clock. A foot
// travels at exactly the inverse ground velocity for its contact interval.
// Fit hip height to both chains before solving either knee, through all three stages
// of the stride (heel strike, full support and toe-off).
import { Vector3, Quaternion, Euler, MathUtils } from 'three';
import {braceBody} from './impact-pose.js';
import {supportShoe,settleTorso,relaxHands,runningForm,driveTorso} from './presence.js';
import {streetPosture} from './pedestrians.js';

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

const wrap=a=>atan2(sin(a),cos(a));
const ease=t=>t*t*(3-2*t);
const worldX=(r,x,z)=>r.x+r.cosYaw*x*r.width+r.sinYaw*z*r.scale;
const worldZ=(r,x,z)=>r.zWorld-r.sinYaw*x*r.width+r.cosYaw*z*r.scale;

// Cache the neutral ankle in world space. This leaves only the actual shoe
// roll in the local frame, even while the actor changes speed or heading.
function locate(leg,r,x,z,yaw) {
  leg.x=worldX(r,x,z);
  leg.z=worldZ(r,x,z);
  leg.yaw=yaw;
}
function grounded(leg,r,roll,angle,height) {
  const {floor}=leg;
  leg.ground=0;
  if(r.surface&&r.deck!=null){
    leg.shoeY=null;
    supportShoe(leg,r,angle,height,roll);
    if(leg.shoeY!=null){height=leg.shoeY;roll=leg.shoeRoll;angle=leg.shoePitch;}
  }
  const dx=leg.x-r.x,dz=leg.z-r.zWorld;
  const yaw=wrap(leg.yaw-r.yaw);
  floor.set((r.cosYaw*dx-r.sinYaw*dz)/r.width+sin(yaw)*roll,height,
    (r.sinYaw*dx+r.cosYaw*dz)/r.scale+cos(yaw)*roll);
  leg.rotation.setFromEuler(euler.set(angle,yaw,0,'YXZ'));
  deltaQ.setFromEuler(euler.set(0,-leg.sign*leg.profile[2]*leg.straighten,0,'XYZ'));
  leg.rotation.multiply(deltaQ);
  return hipLimit(leg,r.bones.Pelvis);
}
function hipLimit(leg,hips){
  const {floor}=leg;
  offset.copy(leg.thigh.position).applyQuaternion(hips.quaternion);
  const ox=floor.x-offset.x-hips.position.x;
  const oz=floor.z-offset.z-hips.position.z;
  const length=leg.upper+leg.lower-.0022;
  return floor.y-offset.y+sqrt(max(.06,length*length-ox*ox-oz*oz));
}

// A stationary turn starts at the eyes, then the chest. The pelvis follows
// only as the outside foot takes a step. Its partner carries the full weight.
function balance(r,step) {
  let candidate,score=0;
  let twist=0;
  for(const leg of r.sides) {
    const {ankle,sign}=leg;
    const neutralX=ankle.x+sign*(.034*r.crouch+.01*r.aim);
    const neutralZ=ankle.z+sign*(.021+.048*r.aim);
    if(r.resetFeet||leg.x===undefined) {
      locate(leg,r,neutralX,neutralZ,r.yaw);
      leg.straighten=0;leg.lift=0;
    }
    const dx=worldX(r,neutralX,neutralZ)-leg.x,dz=worldZ(r,neutralX,neutralZ)-leg.z;
    const error=wrap(r.yaw-leg.yaw);
    twist-=clamp(error,-.58,.58)*.5;
    const delta=hypot(dx,dz),lift=leg.lift||0;
    // Finish the airborne foot first on braking. Avoid fidgeting between
    // small camera corrections or when aiming from a stable, wide stance.
    const merit=lift*19+delta*3+abs(error)*.29;
    if(merit>score&&(lift>.012||delta>.071||abs(error)>.275||leg.straighten>.57)) {
      score=merit;candidate=leg;
    }
  }
  if(!r.pivot&&candidate) {
    const leg=candidate,angle=clamp(r.turn*.146,-.46,.46);
    const yaw=r.yaw+angle,x=leg.ankle.x+leg.sign*(.034*r.crouch+.01*r.aim);
    const z=leg.ankle.z+leg.sign*(.021+.048*r.aim);
    const landingX=r.x+cos(yaw)*x*r.width+sin(yaw)*z*r.scale;
    const landingZ=r.zWorld-sin(yaw)*x*r.width+cos(yaw)*z*r.scale;
    const distance=hypot(landingX-leg.x,landingZ-leg.z);
    r.pivot={leg,x:leg.x,z:leg.z,yaw:leg.yaw,straight:leg.straighten,
      lift:max(0,leg.lift||0),dx:landingX-leg.x,dz:landingZ-leg.z,
      dyaw:wrap(yaw-leg.yaw),duration:clamp(.13+distance*.4,.145,.235),
      clearance:min(.069,.027+distance*.106),elapsed:0};
  }
  r.transfer=0;
  if(r.pivot) {
    const p=r.pivot,leg=p.leg;
    p.elapsed+=step;
    const t=min(1,p.elapsed/p.duration),u=ease(t),arc=sin(PI*u);
    leg.x=p.x+u*p.dx;leg.z=p.z+u*p.dz;
    leg.yaw=p.yaw+u*p.dyaw;
    // Let the toe clear the floor before the main horizontal motion.
    leg.lift=p.lift*(1-u)+p.clearance*sin(PI*t);
    leg.straighten=p.straight*(1-u);
    r.transfer=-leg.sign*arc;
    if(t>=1)r.pivot=null;
  }
  for(const leg of r.sides) {
    if(leg!==r.pivot?.leg)leg.lift=max(0,(leg.lift||0)-step*1.68);
    leg.support=leg.lift<.013;
  }
  return clamp(twist,-.49,.49);
}

function placeFoot(leg,phase,r,weight,jog,stance,reach,crouch,air,landing) {
  const {sign,ankle,profile}=leg;
  if(r.stationary)return grounded(leg,r,0,0,ankle.y+leg.lift-.002);
  const [heel,toeLength]=profile;
  const support=phase<stance;
  const t=support?phase/stance:(phase-stance)/(1-stance);
  const arc=support?0:sin(PI*t);
  const stride=weight*(1-.65*crouch);
  const heelAngle=(.164-.08*jog)*stride;
  const release=(.44+.30*jog)*stride;
  const angle=support?release*smoothstep(t,.66,1)-heelAngle*(1-smoothstep(t,0,.20)):
    release*(1-smoothstep(t,.12,.84))-heelAngle*smoothstep(t,.72,.98)+.45*arc*jog*(1-t);
  // Fold the shin back as the foot leaves the ground. Taper to zero
  // at both contacts so the recovery never moves a planted shoe.
  const fold=r.drive*arc*(1-t);
  const along=reach*(support?1-2*t:-cos(PI*t)-(1-stance)/(PI*stance)*sin(TAU*t)*exp(-4*arc))
    -(.041+.123*jog)*stride*arc*(1.3-t)-.154*fold;
  const lead=sign===r.jumpLead;
  const pitch=angle*(1-air)+air*(lead?.095:.59);
  const pivot=pitch>0?toeLength:-heel;
  const height=ankle.y*cos(pitch)+pivot*sin(pitch);
  const roll=pivot*(1-cos(pitch))+ankle.y*sin(pitch);
  const raise=arc*weight*(.068+jog*.164+r.sprint*.068-.006*crouch)*(1.30-.76*t)+.196*fold;
  const width=lerp(abs(ankle.x),.077-.033*jog,weight)+.034*crouch;
  const lateral=sign*(width-.009*arc*weight);
  const forward=ankle.z+lerp(along,lead?.217:-.252,air)+landing*(lead?.017:-.024);
  const sy=sin(r.heading),cy=cos(r.heading);
  const x=cy*lateral+sy*forward,z=cy*forward-sy*lateral;
  const desiredYaw=r.yaw+r.heading;
  const straight=weight*(.77+.19*jog);
  const planted=support&&!r.airborne;
  const oldX=leg.x,oldZ=leg.z,oldYaw=leg.yaw;
  if(planted&&leg.support===false&&r.striking){
    r.strike=true;r.strikeSide=leg.sign;
  }
  if(planted&&leg.support&&!r.freeFoot&&!r.resetFeet) {
    // Keep the plant through steering. Release only the excess if collision
    // response, a reversal or a last-moment sprint would overextend the knee.
    const dx=worldX(r,x,z)-leg.x,dz=worldZ(r,x,z)-leg.z;
    const error=hypot(dx,dz);
    const yieldToMotion=max(0,1-.147/max(error,.001));
    leg.x+=dx*yieldToMotion;leg.z+=dz*yieldToMotion;
    const turn=wrap(desiredYaw-leg.yaw);
    leg.yaw+=turn-clamp(turn,-.48,.48);
    leg.releaseX=leg.x-worldX(r,x,z);leg.releaseZ=leg.z-worldZ(r,x,z);
    leg.releaseYaw=wrap(leg.yaw-desiredYaw);
  } else {
    locate(leg,r,x,z,desiredYaw);
    leg.straighten=straight;
    if(!support&&!r.airborne&&!r.resetFeet) {
      const residue=1-smoothstep(r.reverse?1-t:t,0,.67);
      leg.x+=(leg.releaseX||0)*residue;leg.z+=(leg.releaseZ||0)*residue;
      leg.yaw+=(leg.releaseYaw||0)*residue;
    } else {
      leg.releaseX=leg.releaseZ=leg.releaseYaw=0;
    }
  }
  if(r.playable&&!r.resetFeet&&!r.airborne){
    // On a quick change of direction the inferred stride can reverse
    // halfway through a swing. Continue from the actual ankle position.
    const dx=leg.x-oldX,dz=leg.z-oldZ;
    const limit=r.frame*(4.2+1.19*r.speed),d=hypot(dx,dz);
    if(d>limit){leg.x=oldX+dx*limit/d;leg.z=oldZ+dz*limit/d;}
    leg.yaw=oldYaw+clamp(wrap(leg.yaw-oldYaw),-10*r.frame,10*r.frame);
  }
  leg.support=planted;
  leg.lift=max(0,height-ankle.y+raise*(1-air)+(lead?.244:.077)*air);
  return grounded(leg,r,roll,pitch,ankle.y+leg.lift-.002);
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
  r.x=x;r.zWorld=z;r.yaw=yaw;r.cosYaw=cos(yaw);r.sinYaw=sin(yaw);
  r.resetFeet=r.resetFeet||!step||travelled>1.15;
  r.freeFoot=travelled<.000001&&target>.04;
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
  const oldHeading=r.heading||0;
  r.frame=step;
  const desired=lerp(oldHeading,turn*amount,step?1-exp(-step*17):1);
  // Sliding past a bumper can reverse the measured lateral velocity in
  // one tick. Keep the hips turning through the intervening angles.
  const turnLimit=step*(r.role==='player'?8.8:4.8);
  r.heading=step&&r.playable?
    oldHeading+clamp(desired-oldHeading,-turnLimit,turnLimit):desired;
  const dyaw=yaw-(r.lastYaw??yaw);
  r.lastYaw=yaw;
  const turnRate=step?clamp(atan2(sin(dyaw),cos(dyaw))/step,-3.3,3.3):0;
  r.turn=lerp(r.turn||0,r.resetFeet?0:turnRate,step?1-exp(-step*13):1);
}

export function moveBody(group,r,step,target,pose,impact) {
  const {Pelvis:hips,Spine:spine,Chest:chest,Neck:neck,Head:head}=r.bones;
  const controls=group.userData,look=controls.pedestrian;
  const seated=pose==='sit';
  const ready=!impact&&(pose==='aim'||pose==='punch');
  if(impact){
    r.resetFeet=true;r.intent=r.aim=r.bend=r.speed=0;
  }
  const chasing=target>r.speed,oldSpeed=r.speed;
  const age=r.model==='elder'?1:0;
  const time=r.time;
  const damp=k=>step?1-exp(-step*k):1;
  const wasMoving=!r.stationary&&r.speed>.04;
  r.speed=lerp(r.speed,target,damp(chasing?30:25));
  r.accel=lerp(r.accel||0,step?clamp((r.speed-oldSpeed)/(step*18),-1,1):0,damp(11));
  const amount=smoothstep(r.speed,.02,.95);
  const jog=smoothstep(r.speed,1.6,3.5);
  const sprint=r.sprint=smoothstep(r.speed,3.4,6.64);
  const strideSpeed=r.speed/r.scale;
  const hz=lerp(.765+.205*min(strideSpeed,2.2),1.296+.087*min(strideSpeed,7),jog)
    *(look?lerp(look.cadence,1,jog):r.role==='civilian'?.962+.074*r.style:1);
  const stance=min(.61-.242*jog,.651*hz/max(.3,strideSpeed));
  const reach=min(.335,strideSpeed*stance/(2*hz))*amount;
  // Velocity ramps begin and end at rest. The smaller follow-through of
  // the wrists is handled separately from the larger torso movement.
  const aimRate=ready?(pose==='punch'?12:6.65):-5.1;
  r.intent=step?clamp((r.intent||0)+step*aimRate,0,1):Number(ready);
  r.aim=ease(r.intent);
  r.pitch=lerp(r.pitch||0,clamp(controls.aimPitch||0,-.56,.6)*r.aim,damp(18));
  const lowering=!!controls.crouching&&!seated&&!impact;
  r.bend=step?clamp((r.bend||0)+step*(lowering?4.53:-4.08),0,1):Number(lowering);
  r.crouch=ease(r.bend);
  const airborne=r.airborne=(controls.jumpHeight||0)>.005;
  const touchdown=r.wasAirborne&&!airborne;
  if (touchdown)r.landed=0;
  if (airborne&&!r.wasAirborne)r.jumpLead=sin((r.cycle-.25)*TAU)<0?1:-1;
  r.landed=(r.landed??3)+step;
  r.wasAirborne=airborne;
  const air=smoothstep(controls.jumpHeight||0,.001,.49);
  const airborneSpeed=clamp((controls.jumpVelocity||0)/5.6,-1,1)*air;
  const landing=r.landed<.31?sin(PI*r.landed/.31)*(1-r.landed/.39):0;
  const crouch=r.crouch,k=r.aim;
  facing(group,r,step,target,amount);
  const drive=r.drive=runningForm(r,step,jog,air);
  if(r.resetFeet)r.pivot=null;
  const previousDeck=r.deck;
  r.deck=r.surface&&!airborne&&!impact&&!seated?group.position.y:null;
  if(r.deck!=null&&previousDeck!=null&&!r.resetFeet&&r.hipY!=null)
    r.hipY+=(previousDeck-r.deck)/r.scale;
  const stop=!airborne&&target<.055;
  if(stop&&!r.stationary&&!r.resetFeet) {
    // A collision can end a run mid-stride. Keep the supporting toe on
    // the ground when releasing its roll, then recover the free foot.
    for(const leg of r.sides)if(leg.support)leg.lift=0;
  }
  r.stationary=stop;
  let twist=0;
  if(r.stationary) {
    twist=balance(r,step);
  } else {
    r.transfer=0;
    r.pivot=null;
    if(!wasMoving&&target>.055&&!airborne) {
      const lead=r.sides[0].lift>r.sides[1].lift;
      r.cycle=stance*.5+(lead?.5:0);
    }
    r.cycle=(r.cycle+(r.reverse?-1:1)*step*hz*min(1,strideSpeed*2.3)*(1-air)+1)%1;
    if(airborne&&airborneSpeed<0) {
      const goal=(r.jumpLead===1?0:.5)+(r.reverse?stance-.07:.07);
      const error=wrap((goal-r.cycle)*TAU)/TAU;
      r.cycle=(r.cycle+error*damp(8)*(1-air)+1)%1;
    }
  }
  r.strike=touchdown;r.strikeSide=0;
  r.striking=step>0&&target>.39&&wasMoving&&r.landed>.13&&!r.resetFeet;
  const phase=(r.cycle-stance*.5)*TAU;
  const weightShift=cos(phase)*amount,lead=-sin(phase)*amount;
  const breath=.83*sin(time*2.13+.315*sin(.81*time))+.17*sin(time*4.26-.5);
  const still=1-amount;
  const lean=r.turn*(.008+.014*jog);
  // Weight shifts onto the planted foot. Compress into a stop, absorb
  // landing and counter-rotate the shoulders before solving the legs.
  const sway=(.033-.018*jog)*weightShift+still*(.012*sin(time*.92)+.026*r.transfer);
  const bob=lerp(-.031-.021*cos(2*phase+PI),-.029-.047*cos(2*phase),jog)*amount;
  const dip=.019*abs(r.accel)+.123*landing+.011*abs(r.transfer);
  const height=r.y-.014+lerp(bob,.003*breath,still)-.243*crouch-dip-.046*air;
  const sy=sin(r.heading),cy=cos(r.heading);
  const hipYaw=-(.111+.048*jog)*lead;
  const easeWeight=r.presence?.weight||0;
  hips.position.set(sway*cy+.048*easeWeight,r.y,r.z-sway*sy-.091*crouch-.012*abs(easeWeight));
  hips.rotation.set(.029*jog+.096*drive,r.heading+hipYaw+twist*.74,-.052*weightShift-lean-.023*r.transfer,'YXZ');
  const h1=placeFoot(r.sides[0],r.cycle,r,amount,jog,stance,reach,crouch,air,landing);
  const h2=placeFoot(r.sides[1],(r.cycle+.5)%1,r,amount,jog,stance,reach,crouch,air,landing);
  if(r.strike&&!seated) {
    if(time-(r.lastStrike??-10)>.142) {
      controls.footstrike=(controls.footstrike||0)+1;
      controls.strikeSide=touchdown?0:r.strikeSide;
      controls.strikeSpeed=touchdown?6.2:r.speed;
      r.lastStrike=time;
    }
  }
  const limit=min(h1,h2),soft=.047;
  const floor=(r.sides[0].ground+r.sides[1].ground)*.5;
  const raised=height+floor-.008*abs(easeWeight)+.004*(r.presence?.breath||0);
  const desired=min(raised,limit)-max(0,soft-abs(raised-limit))**2/(4*soft);
  const restore=r.resetFeet||r.hipY===undefined;
  r.hipY=restore?desired:min(limit,lerp(r.hipY,desired,damp(47)));
  hips.position.y=r.hipY;
  r.resetFeet=seated;
  const bow=.044+.13*jog+.05*sprint+.009*breath+.29*crouch+.107*landing
    +.075*age+.074*airborneSpeed+.117*r.accel+.044*drive;
  const armWave=lead*(1-k*.9);
  const windup=hipYaw*(1-k);
  const counter=(.42+.56*k)*r.heading;
  spine.rotation.set(bow-k*.34*r.pitch,-.68*windup-.43*counter-.28*twist,
    .049*weightShift-lean*.69,'YXZ');
  chest.rotation.set(-.031+.012*breath-.66*r.pitch,.159*armWave-.57*counter-k*hipYaw-.36*twist,
    -.023*weightShift,'YXZ');
  const glance=smoothstep(sin(.74*time+.38*sin(1.52*time)),.33,.93);
  const glanceYaw=(1-k)*((r.presence?.24:1)*still*(.045*sin(time*.75)+.22*glance*cos(time*.37))+.088*r.turn)-.10*twist;
  neck.rotation.set(-.62*bow+.007*breath-.096*drive,-.069*armWave+glanceYaw*.31-.21*(r.heading-counter),lean*.52);
  head.rotation.set(.016+.013*sin(time*1.56)-.29*bow,-.036*armWave+glanceYaw*.69-.20*(r.heading-counter),
    .013*sin(time*1.33)+.02*weightShift+lean*.4);
  if((r.role==='mina'||r.role==='tae')&&!seated&&!r.presence){
    // Eyes find the subject first. The neck follows, then the shoulders.
    const target=(controls.attention||0)*(1-k);
    r.focus=lerp(r.focus||0,target,damp(9));
    r.shoulder=lerp(r.shoulder||0,r.focus,damp(5));
    chest.rotation.y+=r.shoulder*.16;
    neck.rotation.y+=r.focus*.27;
    head.rotation.y+=r.focus*.47;
    head.rotation.z-=r.focus*.038;
  }
  if(r.role==='civilian'&&!seated){
    // Follow the source of a horn or impact, then recoil at the shoulders.
    const turn=controls.glance||0,brace=controls.flinch||0;
    spine.rotation.x+=.109*brace;
    chest.rotation.y+=turn*.13;
    neck.rotation.y+=turn*.32;head.rotation.y+=turn*.55;
    neck.rotation.x+=.145*brace;
    head.rotation.x+=.072*brace;
    head.rotation.z-=turn*.047;
  }
  if(seated) {
    hips.position.set(0,.493,r.z);hips.rotation.set(-.075,0,0);
    spine.rotation.set(.131,0,0);chest.rotation.set(-.082,0,0);
    neck.rotation.set(-.02,0,0);head.rotation.set(.014*sin(time*1.3),.016*sin(time*.74),0);
  }
  inverse.copy(hips.quaternion).invert();
  for(const leg of r.sides) {
    const {arm,elbow,hand,thigh,calf,foot,sign:d}=leg;
    hand.scale.y=1;
    const swing=d*(.373+.27*jog+.112*sprint)*(-sin(phase-.12))*amount*(1-.23*age-.24*crouch);
    const settle=still*(.023*sin(time*1.63+d)+.013*breath)+.056*d*r.turn;
    const pump=lerp(swing*(look?lerp(look.swing,1,jog):1),d*(.51+.29*airborneSpeed),air);
    arm.rotation.set(.083+.308*jog+pump+settle-.11*crouch-.073*r.accel,
      -d*(.096+.206*jog+.113*k),d*((r.model==='patrol'?-.105:.032)+
        .047*amount+.076*jog+.06*landing+.302*air),'XYZ');
    elbow.rotation.set(-.166-.231*amount-.809*jog+.273*pump-.12*air-.24*crouch,
      -d*(.046+.18*jog),-d*(.028+.053*jog));
    hand.rotation.set(.096+.087*amount+.043*cos(phase-.35)*d*amount,d*.104,d*.044);
    if(controls.flinch&&!seated){
      arm.rotation.z+=d*.251*controls.flinch;
      elbow.rotation.x-=.65*controls.flinch;
    }
    if(seated) {
      thigh.rotation.set(-1.46,-d*.047,d*.08);
      calf.rotation.set(1.32,0,0);foot.rotation.set(.202,0,0);
      arm.rotation.set(-.855,-d*.13,d*.033,'YXZ');
      elbow.rotation.set(-.806,0,-d*.094);hand.rotation.x=.23;
    } else if(!impact) {
      bendKnee(leg,hips);
    }
  }
  if(r.presence){settleTorso(r,step);relaxHands(r);driveTorso(r,phase,drive);}
  if(look&&!seated&&!impact)streetPosture(r,look,controls);
  if(impact){
    braceBody(r,impact);
    hips.position.y=min(hips.position.y,hipLimit(r.sides[0],hips),hipLimit(r.sides[1],hips));
    inverse.copy(hips.quaternion).invert();
    for(const leg of r.sides)bendKnee(leg,hips);
  }
}

// Reversible motion shared by entering and leaving a vehicle. The vehicle
// controller owns the root path. The inside leg clears the sill first, while
// the outside leg supports the hips until the seat takes the rider's weight.
export function boardBody(r,t,side) {
  const {Pelvis:hips,Spine:spine,Chest:chest,Neck:neck,Head:head}=r.bones;
  const sit=smoothstep(t,.18,.78),close=smoothstep(t,.58,1);
  const latch=smoothstep(t,0,.12)*(1-smoothstep(t,.29,.42));
  const bend=sin(PI*smoothstep(t,.025,.94)),duck=sin(PI*smoothstep(t,.15,.9));
  const pivot=side*sin(PI*smoothstep(t,.12,.95));
  const breath=sin(r.time*2.32);
  hips.position.set(side*.04*bend,lerp(r.y-.017,.493,sit)-.011*duck-.073*latch,r.z-.039*bend);
  hips.rotation.set(-.075*sit,-.168*pivot,-.064*pivot,'YXZ');
  spine.rotation.set(.044+.087*sit+.345*duck+.18*latch,.201*pivot,.118*pivot,'YXZ');
  chest.rotation.set(-.031-.051*sit+.129*bend,.201*pivot,.046*pivot,'YXZ');
  neck.rotation.set(-.025-.105*duck,-.063*pivot,-.05*pivot);
  head.rotation.set(.014*sin(r.time*1.3)+.119*duck,-.265*pivot+.016*sin(r.time*.74),-.054*pivot);
  inverse.copy(hips.quaternion).invert();
  for(const leg of r.sides) {
    const {sign:d,ankle,arm,elbow,hand,thigh,calf,foot}=leg;
    const inside=d!==side;
    const enter=inside?smoothstep(t,.18,.69):smoothstep(t,.54,.97);
    const lift=sin(PI*enter),brace=inside?.76:bend;
    leg.floor.set(ankle.x+d*(.026*bend+.07*lift),ankle.y-.002+.151*lift,ankle.z+.227*lift+.1*sit);
    leg.rotation.setFromEuler(euler.set(.103*lift,-d*.13*bend,0));
    bendKnee(leg,hips);
    thigh.quaternion.slerp(deltaQ.setFromEuler(euler.set(-1.46,-d*.047,d*.08)),enter);
    calf.quaternion.slerp(deltaQ.setFromEuler(euler.set(1.32,0,0)),enter);
    foot.quaternion.slerp(deltaQ.setFromEuler(euler.set(.202,0,0)),enter);
    arm.rotation.set(lerp(.083+.01*breath,-.855,close)-.37*bend*brace,
      -d*(.096+.034*close),d*(.033+.137*bend),'YXZ');
    elbow.rotation.set(-.147-.659*close-.54*bend,0,-d*(.028+.066*close));
    hand.scale.y=1;
    hand.rotation.set(.096+.134*close,d*.104,d*.044);
  }
}
