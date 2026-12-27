import {clamp,delta,blend} from './map.js';
const {min,max,hypot,sin,cos,abs}=Math;

// Velocity is in metres per second, with bounded traction. Integrate the
// average velocity over each physics step so the stop point is frame-rate independent.
export class FootMotion {
  constructor(){this.reset();}
  reset(){this.vx=this.vz=this.turnRate=0;this.landing=1;this.crouch=0;this.stride=0;}
  turn(input,dt){
    this.turnRate=blend(this.turnRate,input*2.64, input?18:29,dt);
    if(abs(this.turnRate)<.002)this.turnRate=0;
    return this.turnRate*dt;
  }
  intent(dt,yaw,forward,side,sprint,crouch,aim,inside,air){
    const magnitude=hypot(forward,side);
    const pace=crouch?1.28:aim?2.28:forward<0?2.43:sprint?6.65:3.31;
    const speed=(inside?min(4.32,pace*.79):pace)/max(1,magnitude);
    const targetX=(sin(yaw)*forward+cos(yaw)*side)*speed;
    const targetZ=(cos(yaw)*forward-sin(yaw)*side)*speed;
    const prior=hypot(this.vx,this.vz);
    const braking=!magnitude||this.vx*targetX+this.vz*targetZ<0;
    const traction=air?(magnitude?5.35:2.8):braking?max(25,prior*6.55):sprint?26:20.7;
    const amount=min(1,dt*traction/max(.0001,hypot(targetX-this.vx,targetZ-this.vz)));
    const dx=(targetX-this.vx)*amount,dz=(targetZ-this.vz)*amount;
    this.dx=(this.vx+.5*dx)*dt;this.dz=(this.vz+.5*dz)*dt;
    this.vx+=dx;this.vz+=dz;
    this.crouch=blend(this.crouch,crouch?1:0,15,dt);
    this.landing+=dt;
  }
  resolved(dt,dx,dz,grounded){
    // Cancel the blocked component on impact. Preserve velocity along the wall.
    if(Math.abs(this.dx)>.0001&&Math.abs(dx)<Math.abs(this.dx)*.2)this.vx=0;
    if(Math.abs(this.dz)>.0001&&Math.abs(dz)<Math.abs(this.dz)*.2)this.vz=0;
    const distance=hypot(dx,dz);
    const v=min(7.2,distance/dt);
    if(grounded)this.stride+=distance*clamp(3.47-v*.267,1.72,3.24);
    return v;
  }
}

// The view yaw remains independent from the body's yaw while looking around.
// The shortest angular path also covers a full turn across the ±π seam.
export function recenter(current,desired,rate,dt){
  const gap=delta(current,desired);
  return current+gap*(1-Math.exp(-rate*dt));
}
export function heightAfterLanding(time){
  return time<.245?Math.sin(Math.PI*time/.245)*(1-time/.245):0;
}
