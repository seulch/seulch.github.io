import * as map from './map.js';
import {streetObstacles} from './street-obstacles.js';
import {streetIndex,carBox,bodyHit,diskHit,collider,impact,dimensions,overlaps} from './collision.js';

const {abs,sin,cos,min,max,hypot,ceil,exp}=Math;
const {limits,clamp,inWater}=map;
const none=[];
let query;
// Keep street placement out of the menu, the offline lighting bake and
// routing. The renderer and physics draw on exactly the same street plan.
export function near(x,z){
  if(!query)query=streetIndex(map.solids.concat(streetObstacles(map)));
  return query(x,z);
}
function propBody(p){
  return {x:p.x,z:p.z,kind:p.kind,r:p.r,dx:p.r,dz:p.r};
}
export function footHit(x,z,r,cars=none,props=none,except=null){
  for(const q of near(x,z)){
    if(q.motion?.hit&&!q.motion.hit.pinned)continue;
    const h=diskHit(x,z,r,q);
    if(h)return h;
  }
  for(const m of fallen){
    if(m.hit.pinned||m.hit.t<.24||m.kg<10)continue;
    const h=diskHit(x,z,r,m.hit.body);
    if(h)return h;
  }
  for(const c of cars){
    if(!c.active||c===except||abs(c.x-x)>3.5||abs(c.z-z)>3.5)continue;
    const h=diskHit(x,z,r,carBox(c));
    if(h)return h;
  }
  for(const o of props)if(o.life<=0&&abs(o.x-x)<1&&abs(o.z-z)<1){
    const h=diskHit(x,z,r,propBody(o));
    if(h)return h;
  }
}
export function walk(p,dx,dz,r,cars,props){
  const steps=max(1,ceil(hypot(dx,dz)/.16));
  let touched=false;
  for(let i=0;i<steps;i++){
    let x=p.x+dx/steps,z=p.z+dz/steps;
    for(let j=0;j<5;j++){
      const h=footHit(x,z,r,cars,props);
      if(!h)break;
      touched=true;
      x+=h.nx*(h.depth+.0001);z+=h.nz*(h.depth+.0001);
    }
    x=clamp(x,limits.x1+r,limits.x2-r);z=clamp(z,limits.z1+r,limits.z2-r);
    if(inWater(x,z)||footHit(x,z,r,cars,props)){touched=true;break;}
    p.x=x;p.z=z;
  }
  return touched;
}
function border(a){
  const sx=clamp(a.x,limits.x1+a.dx,limits.x2-a.dx)-a.x;
  const sz=clamp(a.z,limits.z1+a.dz,limits.z2-a.dz)-a.z;
  if(sx||sz){
    const depth=hypot(sx,sz);
    return {nx:sx/depth,nz:sz/depth,depth,x:a.x-Math.sign(sx)*a.dx,z:a.z-Math.sign(sz)*a.dz,kind:'boundary'};
  }
}
function wet(a){
  return inWater(a.x,a.z)||inWater(a.x+a.s*a.L,a.z+a.c*a.L)||inWater(a.x-a.s*a.L,a.z-a.c*a.L);
}
// Light scenery yields under a tire or bumper. A scooter has considerably
// more inertia than a folded carton. The hit belongs to the underlying
// object, not one of its individual wheel, body or handlebar colliders.
const fallen=new Set();
export function tickDebris(p,dt,cars){
  for(const q of fallen){
    const hit=q.hit;
    hit.age+=dt;
    // A scooter trapped against a facade cannot topple back through the
    // hood. Keep its original colliders until the car backs out of the way.
    if(hit.pinned)hit.pinned=cars.some(c=>c.active!==false&&
      abs(c.x-q.x)<7&&abs(c.z-q.z)<7&&bodyHit(carBox(c),hit.body));
    if(!hit.pinned)hit.t+=dt;
    if(hit.age>12&&hypot(p.x-q.x,p.z-q.z)>110&&
      !cars.some(c=>c.active&&abs(c.x-q.x)<4&&abs(c.z-q.z)<4)){
      q.hit=null;fallen.delete(q);
    }
  }
}
// Reserve the landing area as soon as an object tips. A second object
// struck by the same bumper can then slide past the first one. The long
// axis of the resting footprint is the object's former vertical axis.
function landing(m,yaw,sign,x,z){
  const center=map.offset({x:m.x+x,z:m.z+z},yaw,sign*m.height*.5);
  return collider({...center,yaw,w:m.halfWidth*2+.028,l:m.height+.04,kind:m.kind});
}
function obstruction(body,m){
  let deepest;
  const check=q=>{
    const h=bodyHit(body,q);
    if(h&&(!deepest||h.depth>deepest.depth))deepest=h;
  };
  for(const q of near(body.x,body.z)){
    if(q.motion!==m&&!q.motion?.hit)check(q);
  }
  for(const o of fallen)if(o!==m)check(o.hit.body);
  return deepest;
}
function displace(c,q,h,onProp){
  const m=q.motion,s=sin(c.yaw),f=cos(c.yaw);
  const vx=c.speed*s+(c.slip||0)*f,vz=c.speed*f-(c.slip||0)*s;
  const speed=-(vx*h.nx+vz*h.nz);
  if(speed<.32+m.kg*.027)return false;
  const side=cos(m.yaw)*h.nx-sin(m.yaw)*h.nz;
  const dir=h.nx*sin(m.yaw)+h.nz*cos(m.yaw);
  const preferred=dir>0?-1:1;
  const throwDist=min(2.1,speed*.147)/(1+m.kg*.015);
  // Test the swept upper edge as well as the base. In a narrow setback
  // the top must fall back toward the pavement, away from the wall.
  const safe=(sign,dx,dz,twist)=>{
    for(const t of [.25,.5,.75,1]){
      const yaw=m.yaw+twist*t,reach=sign*m.height*sin(t*1.57);
      const origin={x:m.x+dx*t,z:m.z+dz*t};
      for(const u of [-m.halfWidth,0,m.halfWidth])for(const v of [0,reach*.5,reach]){
        const p=map.offset(origin,yaw,v,u);
        if(map.inside(p.x,p.z,m.depth*cos(t*1.57)+.055))return false;
      }
    }
    return true;
  };
  let sign=preferred,twist=0,dx=0,dz=0,best=Infinity;
  // When squeezed between two objects, the normal points alternately
  // into each of them. Sample oblique rebounds only for these tight gaps.
  choose:for(const deflection of [0,.5,-.5,1,-1,1.5,-1.5]){
    if(best<=.56+abs(deflection)*.25)break;
    for(const direction of [preferred,-preferred]){
      for(const f of [1,.72,.45,.2,0]){
        const angle=side*min(.86,speed*.05)*f;
        const uTurn=sin(deflection),vTurn=cos(deflection);
        const x=-(h.nx*vTurn+h.nz*uTurn)*throwDist*f,z=-(h.nz*vTurn-h.nx*uTurn)*throwDist*f;
        const body=landing(m,m.yaw+angle,direction,x,z);
        let u=x,v=z;
        for(let step=0;step<5;step++){
          const hit=obstruction(body,m);
          const cost=(hit?.depth||0)*40+hypot(u-x,v-z)+.28*(1-f)+
            (direction!==preferred?.22:0)+(deflection?.56+abs(deflection)*.25:0);
          if(cost<best&&safe(direction,u,v,angle)){
            sign=direction;twist=angle;dx=u;dz=v;best=cost;
            if(!cost)break choose;
          }
          if(!hit)break;
          const a=hit.nx*(hit.depth+.012),b=hit.nz*(hit.depth+.012);
          u+=a;v+=b;
          if(hypot(u,v)>throwDist+.46||hypot(u-x,v-z)>.95)break;
          body.x+=a;body.z+=b;
        }
      }
    }
  }
  const body=landing(m,m.yaw+twist,sign,dx,dz);
  const pinned=m.kind==='delivery scooter'&&!!bodyHit(carBox(c),body);
  m.hit={t:0,age:0,pinned,pressed:pinned?preferred:0,dx,dz,sign,twist,body,
    lift:pinned?0:min(2.1,throwDist*1.6),
    rate:clamp(speed*.25+2.65-m.kg*.009,2.2,7.4)};
  fallen.add(m);
  const factor=1/(1+m.kg/(dimensions(c.type).mass*1000));
  c.speed*=factor;c.slip=(c.slip||0)*factor;
  if(onProp)onProp(m,c,h,speed);
  return true;
}
// On a second impact, slide a fallen scooter until the pavement is
// blocked. Leave the original position untouched for streaming and reset.
function pushScooter(m,h,car){
  const {body}=m.hit;
  const x=-h.nx*(h.depth+.001),z=-h.nz*(h.depth+.001);
  if(h.depth>.21)return false;
  body.x+=x;body.z+=z;
  const shiftX=m.hit.dx+x,shiftZ=m.hit.dz+z;
  if(hypot(shiftX,shiftZ)>10||inWater(body.x,body.z)||obstruction(body,m)){
    body.x-=x;body.z-=z;return false;
  }
  m.hit.dx=shiftX;m.hit.dz=shiftZ;
  // Dissipate rolling momentum by distance, independently of frame rate.
  const drag=exp(-.11*h.depth);
  car.speed*=drag;car.slip=(car.slip||0)*drag;
  return true;
}
function fixedContact(a,car,onProp){
  const b=border(a);
  if(b)return b;
  let best;
  for(const q of near(a.x,a.z)){
    const hit=q.motion?.hit;
    if(hit&&(!hit.pinned||!hit.age))continue;
    const h=bodyHit(a,q);
    if(h&&!hit&&q.motion&&car&&displace(car,q,h,onProp))continue;
    if(h&&(!best||h.depth>best.depth)){
      best=h;h.kind=q.kind;
    }
  }
  if(best)return best;
  for(const m of fallen){
    if(m.kind!=='delivery scooter'||m.hit.pinned||!m.hit.age)continue;
    const h=bodyHit(a,m.hit.body);
    if(!h||car&&m.hit.t>.38&&pushScooter(m,h,car))continue;
    h.kind=m.kind;return h;
  }
}
export function fits(car,cars=none,except=car){
  const a=carBox(car);
  return !fixedContact(a)&&!wet(a)&&!cars.some(c=>c!==except&&c.active&&overlaps(car,c));
}
// An older checkpoint can be inside a street object that used to have no
// shape. Prefer a short separating move over relocation to another street.
export function settle(car){
  const at=carBox(car);
  if(!fixedContact(at)&&!wet(at))return;
  const origin={x:car.x,z:car.z};
  for(let i=0;i<10;i++){
    const h=fixedContact(at);
    if(!h&&!wet(at)){car.x=at.x;car.z=at.z;return;}
    if(!h)break;
    at.x+=h.nx*(h.depth+.012);at.z+=h.nz*(h.depth+.012);
  }
  for(let r=.5;r<15;r+=.5)for(let i=0;i<16;i++){
    const q={...map.offset(origin,car.yaw+i*Math.PI/8,r),type:car.type,yaw:car.yaw};
    if(fits(q)){car.x=q.x;car.z=q.z;return;}
  }
}
export function resetDynamics(car){
  car.spin=car.slip=0;car.collision=null;
}
// Props have their own mass. A cone folds well before a bin moves. A slow
// bumper can nudge either, while a pedestrian cannot simply walk through it.
function pushProp(a,c,o,props,onProp){
  if(o.life>0||abs(o.x-a.x)>3.2||abs(o.z-a.z)>3.2)return;
  const h=bodyHit(a,propBody(o));
  if(!h)return;
  const speed=hypot(c.speed,c.slip||0);
  const force=o.kind==='bin'?2.1:.62;
  if(speed>force){
    if(onProp)onProp(o,c,h,speed);
    c.speed*=o.kind==='bin'?.955:.994;
    return;
  }
  const x=o.x-h.nx*(h.depth+.002),z=o.z-h.nz*(h.depth+.002);
  if(!footHit(x,z,o.r)&&!inWater(x,z)&&!props.some(p=>p!==o&&p.life<=0&&hypot(p.x-x,p.z-z)<o.r+p.r)){
    o.x=x;o.z=z;
  }else{
    a.x+=h.nx*(h.depth+.001);a.z+=h.nz*(h.depth+.001);
    impact(c,null,h,o.kind);
  }
}
// Integrate the whole rotating body in bounded increments. At 170 km/h
// this still tests each 16 cm of travel, including the outer bumper arc.
// Positional projection removes overlap separately from the velocity
// impulse, so holding the throttle into a wall cannot repeatedly bounce.
export function travel(c,dt,yawRate,cars=none,props=none,onProp){
  const angular=yawRate+(c.spin||0);
  const steps=max(1,ceil((hypot(c.speed,c.slip||0)+abs(angular)*2.72)*dt/.16));
  const slice=dt/steps,a={},otherBox={};
  let strongest,blocked;
  function resolve(h,other){
    const event=impact(c,other,h,h.kind);
    if(event&&(!strongest||strongest.loss<event.loss))strongest=event;
    if(other)blocked=other;
    a.x+=h.nx*(h.depth+.0003);a.z+=h.nz*(h.depth+.0003);
  }
  for(let i=0;i<steps;i++){
    const ox=c.x,oz=c.z,oldYaw=c.yaw;
    c.yaw+=(yawRate+(c.spin||0))*slice;
    carBox(c,a);
    const dx=(a.s*c.speed+a.c*(c.slip||0))*slice,dz=(a.c*c.speed-a.s*(c.slip||0))*slice;
    a.x+=dx;a.z+=dz;
    for(const o of props)pushProp(a,c,o,props,onProp);
    let clear=false;
    for(let j=0;j<6;j++){
      const h=fixedContact(a,c,onProp);
      if(h){resolve(h);continue;}
      let hit=false;
      for(const other of cars){
        if(other===c||!other.active||abs(a.x-other.x)>5.5||abs(a.z-other.z)>5.5)continue;
        const q=bodyHit(a,carBox(other,otherBox));
        if(!q)continue;
        q.kind='vehicle';resolve(q,other);hit=true;break;
      }
      if(!hit){clear=true;break;}
    }
    if(!clear||wet(a)){
      c.yaw=oldYaw;
      if(clear&&hypot(dx,dz)>0){
        const len=hypot(dx,dz);
        resolve({x:ox+dx/len*a.L,z:oz+dz/len*a.L,nx:-dx/len,nz:-dz/len,depth:0,kind:'water'});
      }
      c.spin=0;break;
    }
    c.x=a.x;c.z=a.z;
    c.slip=(c.slip||0)*exp(-slice*4.7);
    c.spin=(c.spin||0)*exp(-slice*5.5);
  }
  return {event:strongest,blocked};
}
