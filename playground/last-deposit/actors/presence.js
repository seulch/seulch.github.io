// A gaze leads the turn, followed by the neck, chest and free hand. Each
// response has its own time constant, independent of the stride clock.
const {min,max,sin,cos,exp,abs,atan2}=Math;
const clamp=(x,a,b)=>min(b,max(a,x));
function ease(t,a,b){
  const x=clamp((t-a)/(b-a),0,1);
  return x*x*(3-2*x);
}
function hold(t,a,b,c,d){return ease(t,a,b)*(1-ease(t,c,d));}
const follow=(old,target,rate,dt)=>old==null||!dt?target:target+(old-target)*exp(-dt*rate);
const angle=a=>atan2(sin(a),cos(a));

export function updatePresence(r,controls,dt,speed,yaw,impact){
  if(!r.playable)return;
  if(r.pose==='sit'||r.pose==='down'||impact||controls.performance){
    r.presence=null;return;
  }
  const live=r.presence??={idle:0,effort:0,beat:r.face.seed*6.28};
  const turn=dt&&!r.resetFeet&&r.lastYaw!=null?clamp(angle(yaw-r.lastYaw)/dt,-4,4):0;
  const free=r.pose==='walk'&&!controls.crouching&&!controls.jumpHeight;
  const moving=speed>.12||abs(turn)>.3;
  live.idle=free&&!moving?live.idle+dt:0;
  live.effort=follow(live.effort,ease(speed,1.6,6.5),speed>3?2.7:.52,dt);
  live.beat+=dt*(1.41+.25*r.face.seed+2.21*live.effort+.10*sin(r.time*.89));
  live.breath=(sin(live.beat)+.14*sin(live.beat*2-.52))*(1+1.45*live.effort);
  const t=live.idle%17.93,player=r.role==='player';
  // A short check of the cuff during a long stop. The eyes go down before
  // the wrist comes up, and return to the street before the arm drops.
  const cuff=player?hold(t,4.16,4.85,5.69,6.36):0;
  const glance=player?hold(t,4.02,4.61,5.52,6.02):0;
  const waiting=hold(t,.47,1.18,6.4,7.7)-hold(t,8.46,9.79,14.1,15.4);
  const street=.53*hold(t,1.21,1.46,2.11,2.48)-.64*hold(t,7.37,7.73,8.86,9.18)
    +.32*hold(t,12.1,12.39,13.27,13.62);
  const interest=player?street+.112*glance:controls.attention||0;
  const signal=free?clamp(interest+turn*.094,-.86,.86):0;
  const down=free?.61*glance+.087*live.effort-.082*street:0;
  live.weight=follow(live.weight,waiting*(r.role==='mina'?-.78:1),moving?12:5,dt);
  live.cuff=follow(live.cuff,cuff,cuff?15:20,dt);
  live.look=follow(live.look,signal,10,dt);
  live.nod=follow(live.nod,down,8.6,dt);
  live.twist=follow(live.twist,live.look,4.65,dt);
  live.gaze=clamp((signal-live.look*.7)*2.4,-1,1);
  live.tilt=clamp((live.nod*.58-down)*1.87,-.8,.45);
  live.blink=player?max(hold(t,1.18,1.253,1.29,1.406),hold(t,5.49,5.55,5.584,5.704)):0;
  live.turn=follow(live.turn,turn,13,dt);
}

export function settleTorso(r,dt){
  const p=r.presence;
  if(!p)return;
  const {Pelvis,Spine,Chest,Neck,Head}=r.bones;
  const self=1-r.aim;
  const weight=p.weight*self,breath=p.breath*self;
  Spine.rotation.z+=.038*weight;
  Spine.rotation.x+=.073*p.cuff+.009*breath;
  Chest.rotation.x-=.016*breath;
  Chest.rotation.y+=p.twist*.17+.061*weight;
  Chest.rotation.z-=.054*weight;
  Neck.rotation.x+=p.nod*.42;
  Neck.rotation.y+=p.look*.28;
  Head.rotation.x+=p.nod*.58-.009*breath;
  Head.rotation.y+=p.look*.48;
  Head.rotation.z-=.061*p.look+.019*weight;
  // In a tight reversal the feet can change stance and direction in the
  // same tick. Hold the previous world bearing briefly, then catch up.
  const yaw=r.yaw+Pelvis.rotation.y+Spine.rotation.y+Chest.rotation.y+Neck.rotation.y+Head.rotation.y;
  const error=angle((p.lastYaw??yaw)-yaw);
  const lag=!dt||r.resetFeet||abs(error)>1.13?0:
    clamp(error*exp(-dt*20),-.328,.328)*self;
  p.lastYaw=yaw+lag;
  Head.rotation.y+=lag*.63;Neck.rotation.y+=lag*.37;
}

export function relaxHands(r){
  const p=r.presence;
  if(!p)return;
  const still=1-ease(r.speed,.15,2.1);
  for(const s of r.sides){
    const d=s.sign,weight=d*p.weight;
    s.arm.rotation.x+=still*(.068*weight+.029*p.breath);
    s.arm.rotation.z+=d*still*(.052+.025*weight);
    s.elbow.rotation.x-=still*(.112+.128*max(0,weight)+.042*sin(r.time*1.08+d));
    s.hand.rotation.z+=still*(.075*p.weight-.056*d);
  }
}

// A forward run hinges from the hips while the eyes stay on the road.
// Release that lean through a braking step, rather than flipping it in
// one frame when a stick crosses the reverse threshold.
export function runningForm(r,dt,jog,air){
  if(!r.presence)return 0;
  const p=r.presence;
  const forward=r.reverse?0:ease(cos(r.heading),.14,.87);
  p.drive=follow(p.drive,forward,15,dt);
  const free=(1-r.aim)*(1-r.crouch)*(1-air);
  const style=r.role==='mina'?.91:r.role==='tae'?1.045:1;
  const effort=jog*p.drive*(.48+.52*r.sprint)*style;
  // The final plant brakes the hips first. Carry the chest and arms
  // through that step, even once the stride clock has stopped.
  p.coast=follow(p.coast,effort,effort>p.coast?17:5.6,dt);
  p.brake=free*max(0,p.coast-effort);
  return free*effort;
}

// The elbow closes on the forward stroke and trails the shoulder coming
// back. Varying the bend and pronation keeps the hands off the coat seam.
export function driveTorso(r,phase,drive){
  const brake=r.presence.brake;
  if(!drive&&!brake)return;
  const {Spine,Chest,Neck,Head}=r.bones;
  const twist=.079*drive*sin(phase-.095);
  Chest.rotation.y-=twist;
  Neck.rotation.y+=.52*twist;
  Head.rotation.y+=.36*twist;
  Spine.rotation.x+=.204*brake;
  Neck.rotation.x-=.139*brake;
  const timing=r.role==='mina'?.19:r.role==='tae'?.31:.255;
  const advance=sin(phase-timing),lag=cos(phase-timing);
  for(const {arm,elbow,hand,sign:d} of r.sides){
    const through=d*advance,returning=-d*lag;
    arm.rotation.x-=drive*(.391+.081*through)+.105*brake;
    arm.rotation.y+=drive*d*(.067-.041*through);
    arm.rotation.z+=d*(drive*(.067+.067*returning-.049*through)+.321*brake);
    elbow.rotation.x-=drive*(.166+.093*through+.105*returning)+.702*brake;
    hand.rotation.x+=drive*(-.124+.073*returning);
    hand.rotation.y+=drive*d*(.092+.125*through);
    hand.rotation.z-=d*(drive*(.11+.074*returning)+.18*brake);
  }
}

// The sample points are in the sole's yaw frame. Measure across the full
// shoe to fit an edge, then constrain the arch so a narrow cap cannot cut
// through between the heel and toe. The parent still owns root elevation.
export function supportShoe(leg,r,angle,height,roll){
  const {scale,surface}=r;
  const [heel,toe]=leg.profile;
  const splay=leg.sign*leg.profile[2]*(1-leg.straighten);
  const u=sin(leg.yaw+splay),v=cos(leg.yaw+splay);
  const sample=z=>surface(leg.x+z*scale*u,leg.z+z*scale*v,u,v);
  const a=sample(-heel);
  if(a===undefined)return;
  const b=sample(toe),mid=sample(.043),base=r.deck;
  if(a===base&&b===base&&mid===base)return;
  const pivot=angle>0?toe:-heel;
  const lift=height-leg.ankle.y*cos(angle)-pivot*sin(angle);
  const flat=ease(mid-min(a,b),.02,.103);
  const tilt=Math.asin(clamp((a-b)/(scale*(heel+toe)),-.48,.48));
  const pitch=angle+tilt*(1-ease(abs(angle),.19,.59))*(1-.9*flat);
  const sp=sin(pitch),cp=cos(pitch);
  let contact;
  if(a===b&&a===mid){
    contact=(a-base)/scale+pivot*sp;
  }else{
    // Reproject the load-bearing pads after pitching the shoe around
    // its planted edge. A raised toe shortens the footprint considerably.
    const cy=cos(leg.yaw),sy=sin(leg.yaw),cs=cos(splay);
    const reach=k=>{
      const dz=(pivot-k*cs)*(1-cp);
      const x=leg.x+(k*u+dz*sy)*scale,z=leg.z+(k*v+dz*cy)*scale;
      return (surface(x,z,sy,cy)-base)/scale+k*cs*sp;
    };
    contact=max(reach(-heel*.73),reach(.04),reach(.111)-.007,reach(toe*.847));
  }
  leg.ground=(.34*a+.34*b+.32*mid-base)/scale;
  leg.shoeY=leg.ankle.y*cp+contact+lift;
  leg.shoeRoll=roll+pivot*(cos(angle)-cp)+leg.ankle.y*(sp-sin(angle));
  leg.shoePitch=pitch;
}

// The outside latch and the inner pull are different grips. During the hip
// pivot, the inside handle can be behind the opposite shoulder in chest
// coordinates. Let the hand clear the trailing edge instead of reaching
// through the jacket to chase the moving handle. Reversible for exits.
export function doorReach(point,side,t){
  const change=hold(t,.245,.377,.575,.735);
  const inside=ease(t,.39,.69);
  const across=clamp(side*point.x+.018,.054,.58);
  point.x=side*(across*(1-change)+(.141+.087*inside)*change);
  point.y=point.y*(1-change)+(.015-.074*inside)*change+.012;
  point.z=clamp(point.z-.038,.19,.54)*(1-change)+.346*change;
  return change;
}

export function doorLook(t,side){
  const latch=hold(t,0,.107,.256,.479);
  const seat=hold(t,.238,.429,.583,.846);
  const release=hold(t,.592,.697,.748,.941);
  return {latch,seat,release,
    pitch:.342*latch+.123*seat+.039*release,
    yaw:side*(.09*latch-.287*seat+.126*release)};
}
