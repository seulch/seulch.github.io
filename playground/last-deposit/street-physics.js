import {propBody,pushProp,stepProp} from './loose-props.js';
import * as map from './map.js';
import {resetHandling,rollingSide} from './vehicles/handling.js';
import {streetObstacles,loosePose} from './street-obstacles.js';
import {streetIndex,carBox,bodyHit,diskHit,collider,impact,dimensions,overlaps,vehicleHit,mirrorBox,bumperHit,bumperBox} from './collision.js';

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
function carFootHit(x,z,r,c){
  const a=carBox(c);
  const h=diskHit(x,z,r,a)||diskHit(x,z,r,bumperBox(a,1))||diskHit(x,z,r,bumperBox(a,-1));
  if(h)return h;
  for(const side of [-1,1]){
    if(c.folded&(side>0?1:2))continue;
    const wing=diskHit(x,z,r,mirrorBox(a,side));
    if(wing)return wing;
  }
}

export function footHit(x,z,r,cars=none,props=none,except=null){
  for(const q of near(x,z)){
    if(q.motion?.hit&&!q.motion.hit.pinned)continue;
    const h=diskHit(x,z,r,q);
    if(h)return h;
  }
  for(const m of fallen){
    if(m.hit.pinned||m.hit.crushed)continue;
    const h=diskHit(x,z,r,m.hit.current);
    if(h)return h;
  }
  for(const c of cars){
    if(!c.active||c===except||abs(c.x-x)>3.5||abs(c.z-z)>3.5)continue;
    const hit=carFootHit(x,z,r,c);
    if(hit)return hit;
  }
  for(const o of props)if(!o.absent&&!o.crushed&&abs(o.x-x)<1.5&&abs(o.z-z)<1.5){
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
    if(hit.crushed)hit.flatten=min(1,hit.flatten+dt*16);
    else if(!hit.pinned&&hit.t<1.8){
      const t=hit.t;
      hit.t+=dt;
      const shape=movingBody(q);
      // If a vehicle follows the tipping object, hold the fall at contact
      // until the body can move again. Never swing the top through a hood.
      if(cars.some(c=>c.active!==false&&abs(c.x-shape.x)<4.5&&abs(c.z-shape.z)<4.5&&bodyHit(carBox(c),shape))){
        hit.t=t;
      }else hit.current=shape;
    }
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
// The horizontal footprint changes continuously as an object tips. Share
// position, tilt and yaw with the visible mesh, including the rebound.
function movingBody(m){
  const {x,z,tilt,yaw}=loosePose(m);
  const center=map.offset({x,z},yaw,sin(tilt)*m.height*.5);
  const w=m.halfWidth*2+.028,l=m.depth*2*abs(cos(tilt))+m.height*abs(sin(tilt));
  return collider({...center,yaw,w,l:max(l,abs(sin(tilt))*(m.height+.04)),kind:m.kind});
}
function obstruction(body,m){
  let deepest;
  const check=q=>{
    const h=bodyHit(body,q);
    if(h&&(!deepest||h.depth>deepest.depth))deepest=h;
  };
  for(const q of near(body.x,body.z)){
    if(q.motion!==m&&(!q.motion?.hit||q.motion.hit.pinned))check(q);
  }
  for(const o of fallen)if(o!==m&&!o.hit.crushed)check(o.hit.current);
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
  const pinned=m.kg>60&&!!bodyHit(carBox(c),body);
  m.hit={t:0,age:0,pinned,pressed:pinned?preferred:0,dx,dz,sign,twist,body,slideX:0,slideZ:0,
    lift:pinned?0:min(2.1,throwDist*1.6),
    rate:clamp(speed*.25+2.65-m.kg*.009,2.2,7.4)};
  m.hit.current=movingBody(m);
  fallen.add(m);
  const factor=1/(1+m.kg/(dimensions(c.type).mass*1000));
  c.speed*=factor;c.slip=(c.slip||0)*factor;
  if(onProp)onProp(m,c,h,speed);
  return !pinned;
}
// A displaced object stays solid. Move both its current footprint and the
// reserved landing point by the same distance on subsequent bumper nudges.
function pushDebris(m,h,car,a){
  const hit=m.hit,{body,current}=hit;
  const ox=current.x,oz=current.z;
  // Clear the bumper, then slide along a wall or adjacent fixture. Check the
  // actual tipping body here. A reserved landing area isn't a solid object.
  for(let i=0;i<5;i++){
    current.x-=h.nx*(h.depth+.001);current.z-=h.nz*(h.depth+.001);
    const block=obstruction(current,m);
    if(block){
      current.x+=block.nx*(block.depth+.001);current.z+=block.nz*(block.depth+.001);
    }
    h=bodyHit(a,current);
    const x=current.x-ox,z=current.z-oz,d=hypot(x,z);
    if(d>.32||inWater(current.x,current.z))break;
    if(!h){
      if(block&&obstruction(current,m))break;
      body.x+=x;body.z+=z;hit.slideX+=x;hit.slideZ+=z;
      const drag=exp(-.00096*m.kg*d);
      car.speed*=drag;car.slip=(car.slip||0)*drag;
      return true;
    }
  }
  current.x=ox;current.z=oz;
  // Light items caught between metal and masonry buckle under the wheels.
  // A delivery scooter, on the other hand, can physically pin the vehicle.
  if(m.kg>60||hypot(car.speed,car.slip||0)<.5+m.kg*.135)return false;
  hit.crushed=true;hit.flatten=0;
  const factor=1/(1+2.4*m.kg/(dimensions(car.type).mass*1000));
  car.speed*=factor;car.slip=(car.slip||0)*factor;
  return true;
}
function fixedContact(a,car,onProp){
  const b=border(a);
  if(b)return b;
  let best;
  for(const q of near(a.x,a.z)){
    const hit=q.motion?.hit;
    if(hit&&!hit.pinned)continue;
    const h=bodyHit(a,q)||(!q.motion&&a.kind==='vehicle'&&bumperHit(a,q));
    if(h&&!hit&&q.motion&&car&&displace(car,q,h,onProp))continue;
    if(h&&(!best||h.depth>best.depth)){
      best=h;h.kind=q.kind;if(q.r)h.post=true;
    }
  }
  if(best)return best;
  for(const m of fallen){
    if(m.hit.pinned||m.hit.crushed)continue;
    const h=bodyHit(a,m.hit.current)||(m.hit.t>.43&&bodyHit(a,m.hit.body));
    if(!h||car&&pushDebris(m,h,car,a))continue;
    h.kind=m.kind;return h;
  }
}
// A side-swipe folds the struck pod against its own door. Body panels
// continue along the obstruction until a rigid part actually touches it.
function wings(a,car,cars,skip=car,fold=false,contact=false){
  let mask=0;
  const left=car.folded&1?null:mirrorBox(a,1),right=car.folded&2?null:mirrorBox(a,-1);
  if(left||right)for(const q of near(a.x,a.z)){
    if(q.height<(left||right).bottom||q.motion?.hit&&!q.motion.hit.pinned)continue;
    const l=left&&bodyHit(left,q),r=right&&bodyHit(right,q);
    if(contact&&(l||r))return l||r;
    if(l)mask|=1;
    if(r)mask|=2;
  }
  // The other car can be stationary, or already missing its mirrors.
  // Check both participants even if only one of them is moving.
  for(const o of cars){
    if(o===skip||o===car||!o.active||abs(a.x-o.x)>4.9||abs(a.z-o.z)>4.9)continue;
    const vehicle=carBox(o);
    if(left&&bodyHit(left,vehicle))mask|=1;
    if(right&&bodyHit(right,vehicle))mask|=2;
    if(o.folded===3)continue;
    for(const dir of [-1,1]){
      const bit=dir>0?1:2;
      if(o.folded&bit)continue;
      const pod=mirrorBox(vehicle,dir);
      const hitLeft=left&&bodyHit(left,pod),hitRight=right&&bodyHit(right,pod);
      if(hitLeft)mask|=1;
      if(hitRight)mask|=2;
      if(hitLeft||hitRight||bodyHit(a,pod)||bumperHit(a,pod)){
        if(!fold)return 1;
        o.folded|=bit;
      }
    }
  }
  return mask;
}
export function fits(car,cars=none,except=car){
  const a=carBox(car);
  return !fixedContact(a)&&!wet(a)&&!wings(a,car,cars,except)&&!cars.some(c=>c!==except&&c.active&&overlaps(car,c));
}
// An older checkpoint can be inside a street object that used to have no
// shape. Prefer a short separating move over relocation to another street.
export function settle(car){
  const at=carBox(car);
  const contact=()=>fixedContact(at)||wings(at,car,none,car,false,true);
  if(!contact()&&!wet(at))return;
  const origin={x:car.x,z:car.z};
  for(let i=0;i<10;i++){
    const h=contact();
    if(!h&&!wet(at)){car.x=at.x-at.s*at.shift;car.z=at.z-at.c*at.shift;return;}
    if(!h)break;
    at.x+=h.nx*(h.depth+.012);at.z+=h.nz*(h.depth+.012);
  }
  for(let r=.5;r<15;r+=.5)for(let i=0;i<16;i++){
    const q={...map.offset(origin,car.yaw+i*Math.PI/8,r),type:car.type,yaw:car.yaw,model:car.model,folded:car.folded};
    if(fits(q)){car.x=q.x;car.z=q.z;return;}
  }
}
export function resetDynamics(car){
  car.spin=car.slip=0;car.collision=null;resetHandling(car);
}
function propObstruction(a){
  if(inWater(a.x,a.z))return {nx:0,nz:0,depth:1};
  return fixedContact(a);
}
export function advanceProp(o,dt,cars,props){
  stepProp(o,dt,cars,props,propObstruction);
}
// Tire contact limits braking, lateral slip and yaw together. Exponential
// drag alone can stop a broadside skid in a fraction of a second. Use the
// speed at the axle to share grip between sliding and rotating instead.
function tireGrip(c,dt,emergency){
  // The center moves sideways during a clean turn about the rear axle.
  // Scrub only the excess over that motion, so a parking turn does not
  // drag the rear tires sideways across the ground.
  const path=c.task==='driver'?rollingSide(c):0;
  const side=c.slip||0,sideways=side-path,yaw=c.spin||0;
  const locked=c.task==='parked'||c.recover>0&&c.task!=='driver';
  if(!sideways&&!yaw&&!locked){c.slip=path;c.spin=0;return;}
  const roll=locked?c.speed:0;
  const axle=c.type==='van'?1.55:1.38;
  const demand=hypot(roll,sideways,yaw*axle);
  if(!demand)return;
  // Continue emergency braking after contact. Returning to a passive
  // parking brake here used to carry a person along the hood for metres.
  const grip=emergency?11.6-2.1*(c.roadWet||0):
    c.task==='driver'&&c.lateralGrip?c.lateralGrip:7.6-1.18*(c.roadWet||0);
  const brake=max(0,1-grip*dt/demand);
  if(locked)c.speed*=brake;
  c.slip=path+sideways*brake;
  // Turning the velocity vector can't add kinetic energy.
  if(path&&abs(c.slip)>abs(side)){
    const speed2=c.speed*c.speed+side*side;
    c.slip=clamp(c.slip,-Math.sqrt(speed2),Math.sqrt(speed2));
    c.speed=Math.sign(c.speed)*Math.sqrt(max(0,speed2-c.slip*c.slip));
  }
  // Tread scrub and cornering forces still resist a spin during a slide.
  c.spin=Math.sign(yaw)*max(0,abs(yaw)*brake-dt*1.55*(1-abs(yaw)*axle/demand));
}

function reach(a,nx,nz){
  const along=a.s*nx+a.c*nz,across=abs(a.c*nx-a.s*nz);
  return a.shift*along+a.L*abs(along)+max(a.W*across,
    (along>0?a.nose:a.tail)*abs(along)+.31*across);
}
// The shell contracts in the impact callback. Advance through only the
// newly vacated space, keeping the axle and the shape's shifted origin in
// sync. A narrow post, other car or prop can still stop that short stroke.
function compress(c,a,other,b,h,budget,cars,props){
  const {nx,nz}=h;
  const before=reach(a,-nx,-nz)+(other?reach(b,nx,nz):0);
  const x=a.x-a.s*a.shift,z=a.z-a.c*a.shift;
  carBox(c,a);
  a.x=x+a.s*a.shift;a.z=z+a.c*a.shift;
  const after=reach(a,-nx,-nz)+(other?reach(carBox(other,b),nx,nz):0);
  // A post or oblique wall may fit into a fold without changing the
  // global box. Let the measured strip contact stop the approach.
  const stroke=(h.post||h.kind==='wall')&&a.profile?budget:min(budget,before-after);
  if(stroke<.001)return;
  const count=ceil(stroke/.025),dx=nx*stroke/count,dz=nz*stroke/count;
  for(let i=0;i<count;i++){
    a.x-=dx;a.z-=dz;
    if(fixedContact(a)||wet(a)||cars.some(q=>q!==c&&q.active&&abs(a.x-q.x)<5.5&&abs(a.z-q.z)<5.5&&vehicleHit(a,carBox(q)))||
      props.some(q=>!q.absent&&!q.crushed&&abs(a.x-q.x)<3.6&&abs(a.z-q.z)<3.6&&bodyHit(a,propBody(q)))){
      a.x+=dx;a.z+=dz;break;
    }
  }
}
// Resolve people during the same bounded sweep as walls and vehicles.
// A car may push someone into free space. If the next step would pin them,
// roll back that slice instead of projecting them through the other object.
function pedestrianContact(p,c,cars,props,dx,dz,turn,dt){
  const hit=carFootHit(p.x,p.z,.32,c);
  if(!hit)return true;
  const {nx,nz}=hit;
  // Include the sweep of a corner on a turning car, but never generate
  // an injury from a parked vehicle, a save correction or tangential slip.
  const vx=dx+turn*(hit.z-c.z),vz=dz-turn*(hit.x-c.x);
  const closing=min((vx*nx+vz*nz)/dt,hypot(c.speed,c.slip||0)+abs(turn/dt)*2.8);
  if(closing>.04){
    c.brake=true;c.recover=max(c.recover||0,min(1.8,.42+closing*.09));
  }
  if(closing>1.65&&(!p.struck||p.struck.car!==c&&p.struck.age>.53)){
    const strength=clamp((closing-1.4)/12,.09,1);
    // Carry the runner's cross-lane momentum. On a direct bumper strike
    // the first unblocked shoulder is the direction of the recovery step.
    const cross=p.speed>.1?(p.walkX||0)*nz-(p.walkZ||0)*nx:0;
    const off=clamp((p.x-c.x)*nz-(p.z-c.z)*nx,-1,1);
    const front=abs(nx*sin(c.yaw)+nz*cos(c.yaw));
    let dir=Math.sign(off+.2*cross)||Math.sign(cos(p.yaw-c.yaw))||1;
    const free=side=>{
      for(let i=1;i<=4;i++){
        const x=p.x+i*(nx*.51+nz*.39*side),z=p.z+i*(nz*.51-nx*.39*side);
        if(inWater(x,z)||footHit(x,z,.41,cars,props,c))return i;
      }
      return 5;
    };
    const room=free(dir);
    if(room<5&&free(-dir)>room)dir=-dir;
    const push=min(11.6,closing*.78);
    const sweep=dir*min(5.98,closing*.748)*front*front*(1.-.55*abs(off))+.36*cross;
    const vx=nx*push+nz*sweep,vz=nz*push-nx*sweep;
    const length=hypot(vx,vz);
    const side=(vx*cos(p.yaw)-vz*sin(p.yaw))/length,forward=(vx*sin(p.yaw)+vz*cos(p.yaw))/length;
    p.struck={age:0,car:c,strength,side,forward,vx,vz,
      injury:min(90,max(0,closing-2.4)**2*.32)};
    p.speed=0;p.aim=p.hide=false;
    const transfer=1/(1+.076/dimensions(c.type).mass);
    c.speed*=transfer;c.slip=(c.slip||0)*transfer;
  }
  walk(p,0,0,.32,cars,props);
  return !carFootHit(p.x,p.z,.32,c);
}

export function advanceStrike(p,dt,cars,props){
  const h=p.struck;
  if(!h)return;
  // Integrate drag over the actual time step. Routing the short recoil
  // through walk also stops it at bollards, curbsides and other traffic.
  const decay=exp(-3.65*dt),interval=(1-decay)/3.65;
  walk(p,h.vx*interval,h.vz*interval,.32,cars,props);
  h.vx*=decay;h.vz*=decay;h.age+=dt;
  if(h.age>=1.35)p.struck=null;
}

// Integrate the whole rotating body in bounded increments. At 170 km/h
// this still tests each 16 cm of travel, including the outer bumper arc.
// Positional projection removes overlap separately from the velocity
// impulse, so holding the throttle into a wall cannot repeatedly bounce.
export function travel(c,dt,yawRate,cars=none,props=none,onProp,onCrash,pedestrian){
  const driving=c.task==='driver'&&c.lateralGrip>0;
  const angular=yawRate+(c.spin||0);
  const steps=max(1,ceil((hypot(c.speed,c.slip||0)+abs(angular)*2.72)*dt/.16));
  const slice=dt/steps,a={},otherBox={};
  let strongest,blocked;
  function resolve(h,other){
    const closing=-c.speed*(a.s*h.nx+a.c*h.nz)-(c.slip||0)*(a.c*h.nx-a.s*h.nz);
    const event=impact(c,other,h,h.kind);
    if(event&&driving)yawRate=0;
    if(event&&(!strongest||strongest.loss<event.loss))strongest=event;
    if(other)blocked=other;
    a.x+=h.nx*(h.depth+.0003);a.z+=h.nz*(h.depth+.0003);
    if(event&&event.loss>=1.25&&onCrash){
      onCrash(c,event);
      compress(c,a,other,otherBox,h,min(.5,closing*.026),cars,props);
    }
  }
  for(let i=0;i<steps;i++){
    const ox=c.x,oz=c.z,oldYaw=c.yaw;
    // Rotate the chassis under its momentum. The driver's front wheels
    // must earn a change of direction from tire grip, including on release
    // of the handbrake. Traffic otherwise follows its lane directly.
    const spin=((c.spin||0)+(driving?yawRate:0))*slice;
    c.yaw+=((c.spin||0)+yawRate)*slice;
    if(spin){
      const f=c.speed,l=c.slip||0;
      c.speed=f*cos(spin)+l*sin(spin);c.slip=l*cos(spin)-f*sin(spin);
    }
    carBox(c,a);
    const dx=(a.s*c.speed+a.c*(c.slip||0))*slice,dz=(a.c*c.speed-a.s*(c.slip||0))*slice;
    a.x+=dx;a.z+=dz;
    let clear=false;
    for(let j=0;j<6;j++){
      const h=fixedContact(a,c,onProp);
      if(h){resolve(h);continue;}
      let hit=false;
      for(const other of cars){
        if(other===c||!other.active||abs(a.x-other.x)>5.5||abs(a.z-other.z)>5.5)continue;
        const q=vehicleHit(a,carBox(other,otherBox));
        if(!q)continue;
        q.kind='vehicle';resolve(q,other);hit=true;break;
      }
      if(hit)continue;
      for(const o of props){
        const h=pushProp(a,c,o,cars,props,propObstruction,onProp);
        if(h){resolve(h);hit=true;break;}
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
    c.x=a.x-a.s*a.shift;c.z=a.z-a.c*a.shift;
    if(pedestrian&&slice>0&&abs(c.x-pedestrian.x)<3.5&&abs(c.z-pedestrian.z)<3.5&&
       !pedestrianContact(pedestrian,c,cars,props,c.x-ox,c.z-oz,c.yaw-oldYaw,slice)){
      c.x=ox;c.z=oz;c.yaw=oldYaw;c.speed=c.slip=c.spin=0;c.brake=true;
      blocked=pedestrian;break;
    }
    c.folded|=wings(a,c,cars,c,true);
    tireGrip(c,slice,pedestrian?.struck?.car===c);
  }
  return {event:strongest,blocked};
}
