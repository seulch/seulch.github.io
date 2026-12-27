// Speeds in m/s, yaw in rad/s. Only the driver uses this rack and pedal
// model. Rigid-body contacts and the resulting free spin stay in travel().
const {abs,atan,exp,hypot,max,min,sign,tan}=Math;
const approach=(from,to,rate,dt)=>to+(from-to)*exp(-rate*dt);
const unit=x=>min(1,max(0,x));

// Rendering exposes the physical axle offsets. Keep the same dimensions
// for a headless simulation or a car whose model has not loaded yet.
export const halfWheelbase=c=>c.model?.userData?.tread?.axle??
  (c.type==='van'?1.535:c.type==='hero'||c.type==='tuner'?1.406:1.38);
export const rollingSide=c=>(c.turnRate||0)*halfWheelbase(c)*(1-(c.handbrake||0));

export function resetHandling(c){
  c.turnRate=c.handbrake=c.braking=c.motor=c.shiftTime=0;
  c.lateralGrip=c.steerAngle=undefined;
  c.roadWet=c.rejoin=c.softWheels=c.soil=0;
  c.recover=0;c.disabled=c.realign=c.stranded=false;
}

// Pedals are digital on both control schemes. Blend their pressure instead
// of changing speed directly on a key edge. Braking through zero selects
// the opposite gear only after a short pause with the brakes still applied.
export function driveIntent(c,dt,pedal,turn,hand,parking,rain,engine){
  const van=c.type==='van',tuner=c.type==='tuner';
  const sport=c.type==='hero'||tuner;
  const scale=van?.72:tuner?1.19:1,top=(31+3*engine)*scale;
  const speed=abs(c.speed),slip=(c.slip||0)-rollingSide(c);
  const drift=abs(slip)/max(4,hypot(c.speed,slip));
  c.roadWet=rain;
  c.shiftTime=max(0,(c.shiftTime||0)-dt);
  const stop=pedal*c.speed<0;
  if(!pedal||parking||hand)c.shiftTime=0;
  const service=parking||stop||c.shiftTime>0;
  c.handbrake=approach(c.handbrake||0,hand?1:0,hand?19:12,dt);
  c.braking=approach(c.braking||0,service?1:0,service?26:15,dt);
  if(c.handbrake<.001)c.handbrake=0;
  if(c.braking<.001)c.braking=0;
  c.brake=!!(hand||service||c.handbrake>.15||c.braking>.22);
  const power=pedal&&!hand&&!service;
  c.motor=approach(c.motor||0,power?1:0,power?12:27,dt);

  const bits=c.softWheels||0;
  const fraction=((bits&1)+(bits>>1&1)+(bits>>2&1)+(bits>>3&1))*.25;
  const soil=c.soil=approach(c.soil||0,fraction,15,dt);
  // Loaded tires push earth ahead of them. Wet grass gives up lateral
  // grip earlier than dry turf and takes longer to stop on under braking.
  const dry=(van?.9:sport?1:.965)*(1-soil*(.316+.141*rain));
  const stopping=(10.75-2.13*rain)*dry;
  const lock=(9.04-1.98*rain)*dry;
  const before=c.speed;
  if(!power){
    const drag=max(1.18+speed*speed*.00188+soil*(.93+speed*.078),c.braking*stopping,c.handbrake*lock);
    c.speed=sign(before)*max(0,speed-drag*dt);
    if(!c.speed&&stop&&!parking&&!hand&&c.braking>.25)c.shiftTime=.135;
  }else{
    const limit=(pedal<0?10:top)*(1-soil*(.31+.06*rain));
    const torque=pedal<0?4.6*scale:(6.95+engine*.95)*scale*(sport?1:.89);
    // Reduce power on a sliding axle. The governor limits the engine,
    // never a faster motion imparted by another vehicle.
    const thrust=min(torque*(1-.38*(speed/limit)**1.45),stopping*.91);
    const drive=thrust*c.motor*(1-rain*.095)*(1-soil*.228)*(1-.75*drift)*(1-c.handbrake);
    if(speed<limit)c.speed=pedal*min(limit,speed+max(0,drive)*dt);
    else c.speed=sign(before)*max(limit,speed-2.8*dt);
  }

  // The front tires share their traction between braking and cornering.
  // Locking the rear axle reduces lateral hold and permits oversteer.
  const longitudinal=abs(c.speed-before)/max(dt,.0001);
  const loading=min(.94,longitudinal/stopping);
  const grip=(11.25-2.05*rain)*dry;
  c.lateralGrip=grip*Math.sqrt(1-.65*loading*loading)*(1-.39*c.handbrake);
  const v=abs(c.speed),wheelbase=2*halfWheelbase(c);
  const fast=unit(v/28);
  c.steer=approach(c.steer||0,turn,turn?14-4*fast:17,dt);
  if(abs(c.steer)<.0001)c.steer=0;
  // Bicycle geometry at maneuvering speed, progressively less lock as the
  // tires approach the lateral acceleration limit. Preserve analog range.
  const lockRate=v*tan(van?.50:.535)/wheelbase;
  const cornerRate=c.lateralGrip/max(v,.1);
  const rate=lockRate/Math.sqrt(1+(lockRate/cornerRate)**2);
  const rear=c.handbrake*unit((v-2.5)/5)*(1.52+.18*rain);
  const direction=sign(c.speed);
  const steer=c.steer*direction;
  // Reserve enough lateral force to catch a sliding rear even if the
  // driver keeps turning. Countersteering stays available at large angles.
  const winding=c.steer*slip<0;
  const authority=1-unit((drift-.055)/.69)*(winding?.93:.38);
  const align=direction*slip/max(v,6)*(1-c.handbrake)*(1-abs(c.steer)*.84);
  const correction=max(-.68,min(.68,align*1.6))*unit(v/4);
  const target=steer*(rate+rear)*authority+correction;
  const yawLimit=v*.275;
  c.turnRate=max(-yawLimit,min(yawLimit,approach(c.turnRate||0,target,hand?18:13,dt)));
  if(abs(c.turnRate)<.0001)c.turnRate=0;
  c.steerAngle=atan(wheelbase*c.steer*(rate+rear*.62)/max(v,.1));
  if(v<1)c.steerAngle+=(1-v)*((van?.50:.535)*c.steer-c.steerAngle);
  return c.turnRate;
}

// The closing speed of a scrape can be enormous while the actual impulse
// is tiny. Use each vehicle's normal change of velocity in m/s instead.
// Brakes act through the tyre solver, never by discarding the collision's
// outgoing momentum. Only ordinary traffic can become a disabled wreck.
export function trafficImpact(c,loss){
  if(loss<=3||(c.task!=='traffic'&&c.task!=='patrol'))return;
  c.brake=true;
  c.recover=max(c.recover||0,min(c.task==='patrol'?1.1:3.3,.34+loss*.129));
  if(c.task!=='traffic'||c.story||c.owned)return;
  c.rejoin=0;c.realign=true;
  if(loss>=17.5)c.disabled=true;
}

// Resume lane following only after the car has traction. Wait out a slide
// or reverse recoil even if the initial impact reaction timer has expired.
export function recoverTraffic(c,dt){
  c.recover=max(0,c.recover-dt);
  if(c.recover)return;
  if(abs(c.spin||0)>.16||abs(c.slip||0)>.55||c.speed<-.35)c.recover=.12;
  else if(c.task==='traffic')c.rejoin=1.4;
}
