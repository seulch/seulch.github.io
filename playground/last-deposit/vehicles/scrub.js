// Local +Z points down the car, +X is the driver's side. Clockwise yaw
// gives the outside wheels a longer path, even when the chassis coasts.
const {sin,cos,min,max,abs,hypot}=Math;
const ramp=(lo,hi,x)=>{
  const t=max(0,min(1,(x-lo)/(hi-lo)));
  return t*t*(3-2*t);
};

export function contact(c,speed,across,along,turn,out){
  const spin=c?.spin||0;
  const yaw=(c?.turnRate||0)+spin;
  const f=speed-yaw*across,s=(c?.slip||0)+yaw*along;
  const cs=cos(turn),sn=sin(turn);
  const roll=cs*f+sn*s,lateral=cs*s-sn*f;
  // Locked parking brakes resist a push, service brakes release in pulses
  // before a complete lock. The handbrake acts only on the rear axle.
  const hold=c?.task==='parked'?1:along<0?c?.handbrake||0:0;
  const brake=c?.braking||0;
  const lock=max(hold,brake*(along>0?.16:.09));
  out.roll=roll*(1-lock);
  const slip=hypot(lateral,lock*roll);
  const speedAtTire=hypot(f,s);
  out.scrub=ramp(1.55,5.4,slip)*ramp(1.85,6.2,speedAtTire);
  out.slip=slip;
  out.speed=speedAtTire;
  out.turn=turn;
  return out;
}

// Write one connected ribbon down a wheel path. Momentum can carry a car
// sideways or backwards. A strip aligned to the axle would disappear then.
export function trace(o,x,y,z,t,frame,pressure,width){
  o.write=false;
  const dt=t-o.t,dx=x-o.x,dz=z-o.z;
  const len=hypot(dx,dz);
  if(o.frame===frame-1&&dt>0&&dt<.16&&len<.44+dt*56&&len>.001){
    let nx=dz/len,nz=-dx/len;
    const align=nx*o.nx+nz*o.nz;
    if(align<0){nx=-nx;nz=-nz;}
    const fresh=!o.stripe||abs(align)<.5;
    if(!fresh){
      nx+=o.nx*.48;nz+=o.nz*.48;
      const unit=1/hypot(nx,nz);nx*=unit;nz*=unit;
    }
    const load=pressure>0?min(pressure,o.load+dt*13):max(0,o.load-dt*7);
    if(load+o.load>.014){
      o.x0=o.x;o.y0=o.y;o.z0=o.z;
      o.dx0=(fresh?nx:o.nx)*width;o.dz0=(fresh?nz:o.nz)*width;
      o.dx1=nx*width;o.dz1=nz*width;
      o.p0=o.load;o.p1=load;o.write=true;
    }
    o.load=load;o.nx=nx;o.nz=nz;o.length+=len;
    o.stripe=o.write;
  }else{
    o.length=0;o.stripe=false;o.load=0;
  }
  o.x=x;o.y=y;o.z=z;o.frame=frame;o.t=t;
}
