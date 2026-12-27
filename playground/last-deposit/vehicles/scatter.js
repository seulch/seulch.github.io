// Short-lived dynamics for pieces below chassis height. Contact with a
// tire can kick a settled chip away. Only fixed street objects constrain
// flight, so lightweight fragments can slide underneath a bumper.
const {abs,max,min,hypot,sin,cos,exp,PI}=Math;

export function lostPlates(marks,L){
  let mask=0;
  for(const m of marks){
    if(abs(m.z)!==L)continue;
    // Both fixings must pull through. An off-centre blow can leave the
    // plate cranked around its surviving screw.
    const spread=(abs(m.x)+.185)/(m.span*1.1);
    const load=m.depth*(1-m.slide*.65)*max(0,1-spread*spread);
    if(load>.313)mask|=m.z>0?1:2;
  }
  return mask;
}

export function scatterPoint(p,dt,ground,strike){
  if(p.rest)return;
  const steps=max(1,Math.ceil(dt*max(60,hypot(p.vx,p.vz)*19)));
  const step=dt/steps;
  for(let i=0;i<steps;i++){
    p.x+=p.vx*step;p.z+=p.vz*step;
    p.vy-=9.81*step;p.y+=p.vy*step;
    p.yaw+=p.spin*step;p.tilt+=p.tumble*step;
    const r=p.radius;
    const hit=strike(p.x,p.z,r);
    if(hit){
      p.x+=hit.nx*(hit.depth+.0001);p.z+=hit.nz*(hit.depth+.0001);
      const v=p.vx*hit.nx+p.vz*hit.nz;
      if(v<0){p.vx-=1.27*v*hit.nx;p.vz-=1.27*v*hit.nz;p.spin*=-.52;}
    }
    p.floor=ground(p.x,p.z,.018,1,0,.009);
    const bottom=max(.022,p.floor)+p.thickness;
    const h=bottom+abs(sin(p.tilt))*p.half;
    if(p.y>h)continue;
    const bounce=p.vy<-.83;
    const speed=hypot(p.vx,p.vz);
    if(bounce){
      p.bounces++;
      p.vy=-p.vy*(p.plate?.22:.32);
      p.tumble*=-.39;p.spin*=.77;
      p.tilt=Math.atan2(sin(p.tilt),cos(p.tilt))*.57;
    }else{
      p.vy=0;p.tumble=0;
      p.tilt=Math.atan2(sin(p.tilt),cos(p.tilt))*exp(-step*24);
      p.spin*=exp(-step*7.2);
    }
    p.y=bottom+abs(sin(p.tilt))*p.half;
    const drag=bounce?.77:max(0,1-(p.plate?4.1:5.8)*step/max(.001,speed));
    p.vx*=drag;p.vz*=drag;
    if(!bounce&&speed<.052&&abs(p.tilt)<.032&&abs(p.spin)<.16){
      p.vx=p.vy=p.vz=p.tilt=p.spin=0;p.y=bottom;p.rest=true;
      break;
    }
  }
}

// Trigger once per wheel pass, not once per frame below a tire.
export function sweepTire(p,wheel){
  const dx=p.x-wheel.x,dz=p.z-wheel.z;
  const q=dx*wheel.s+dz*wheel.c,v=dx*wheel.c-dz*wheel.s;
  const margin=p.plate?.10:.018;
  if(q<-.13-margin||q>wheel.length+.13+margin||abs(v)>wheel.width+margin)return;
  const impulse=min(1,wheel.speed/20)*(p.plate?.55:1);
  const lateral=(v<0?-1:1)*(.85+1.56*impulse);
  const forward=.61+impulse*1.94;
  p.vx=wheel.c*lateral+wheel.s*forward;
  p.vz=wheel.c*forward-wheel.s*lateral;
  p.vy=.33+impulse*1.13;p.spin=(v<0?-1:1)*(2+impulse*9);
  p.tumble=(v<0?-1:1)*PI*(.8+impulse*2.1);
  p.rest=false;
  return true;
}
