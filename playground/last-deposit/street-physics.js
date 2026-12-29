import {propBody,pushProp,stepProp} from './loose-props.js';
import * as map from './map.js';
import {resetHandling,rollingSide} from './vehicles/handling.js';
import {streetObstacles,loosePose} from './street-obstacles.js';
import {streetIndex,carBox,bodyHit,diskHit,collider,impact,dimensions,overlaps,vehicleHit,mirrorBox,bumperHit,bumperBox,contactVelocity} from './collision.js';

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
function carFootHit(x,z,r,c,sweep=false){
  const a=carBox(c);
  const h=diskHit(x,z,r,a);
  if(h&&!sweep)return h;
  const plate=diskHit(x,z,r,bumperBox(a,1))||diskHit(x,z,r,bumperBox(a,-1));
  if(h||plate)return plate&&(!h||plate.depth>h.depth)?plate:h;
  for(const side of [-1,1]){
    if(c.folded&(side>0?1:2))continue;
    const wing=diskHit(x,z,r,mirrorBox(a,side));
    if(wing){wing.mirror=true;return wing;}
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
// Keep both the main shell and its central plate solid to loose scenery.
// Return the separating normal on the object being displaced, not the car.
function vehicleContact(body,cars,skip){
  for(const c of cars){
    if(c===skip||c.active===false||abs(c.x-body.x)>body.dx+2.8||abs(c.z-body.z)>body.dz+2.8)continue;
    const a=carBox(c),h=bodyHit(a,body)||bumperHit(a,body);
    if(h){h.nx*=-1;h.nz*=-1;return h;}
  }
}

// A shove during the fall changes the pivot and the future landing site.
// Keep the visual transform and both footprints in the same frame.
function shiftDebris(hit,x,z){
  hit.slideX+=x;hit.slideZ+=z;
  // The bumper can move the base several times in the same physics
  // tick. Subtract that travel from the planned throw before it begins.
  if(!hit.t){hit.dx-=x;hit.dz-=z;}
  else{hit.body.x+=x;hit.body.z+=z;}
}
function fall(m,dt,cars){
  const hit=m.hit;
  // Keep the individual wheel, frame and handlebar contacts until both
  // the initial tipping envelope and the landing site are clear.
  if(hit.pinned&&(vehicleContact(hit.body,cars)||vehicleContact(hit.current,cars)))return;
  // The final pose alone cannot tell whether a board sweeps through a
  // corner or a neighbouring bin on the way down. Sample the rapid part
  // of the tip at short intervals, including on low frame-rate devices.
  const duration=min(dt,1.8-hit.t);
  const steps=hit.t<1/hit.rate?max(1,ceil(duration*90)):1;
  for(let i=0;i<steps;i++){
    const t=hit.t;
    hit.t=min(1.8,t+duration/steps);
    const next=movingBody(m),x=next.x,z=next.z;
    let clear=false;
    for(let j=0;j<6;j++){
      const h=obstruction(next,m,cars);
      if(!h){clear=true;break;}
      next.x+=h.nx*(h.depth+.001);next.z+=h.nz*(h.depth+.001);
      if(hypot(next.x-x,next.z-z)>.32)break;
    }
    if(!clear){
      // Two bins can lean against one another after the bumper retreats.
      // Allow an already dislodged neighbour to slide under the falling rim.
      next.x=x;next.z=z;
      if(m.kg<=60&&!cars.some(c=>c.active!==false&&hypot(c.x-x,c.z-z)<4.5)&&
        shoveRow(m,null,null,cars,null,next))continue;
    }
    if(!clear||inWater(next.x,next.z)){hit.t=t;break;}
    hit.pinned=false;
    shiftDebris(hit,next.x-x,next.z-z);
    hit.current=next;
  }
}
export function tickDebris(p,dt,cars){
  for(const q of fallen){
    const hit=q.hit;
    hit.age+=dt;
    if(hit.crushed)hit.flatten=min(1,hit.flatten+dt*16);
    else if(hit.t<1.8)fall(q,dt,cars);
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
function obstruction(body,m,cars,skip){
  let deepest=border(body);
  const check=q=>{
    const h=bodyHit(body,q);
    if(h&&(!deepest||h.depth>deepest.depth))deepest=h;
  };
  for(const q of near(body.x,body.z)){
    if(q.motion!==m&&(!q.motion?.hit||q.motion.hit.pinned))check(q);
  }
  for(const o of fallen)if(o!==m){
    // Before the first shove, reserve a distinct resting place for every
    // item in a pile. During motion only the actual pose blocks a path.
    if(!cars)check(o.hit.body);
    else if(!o.hit.crushed&&!o.hit.pinned)check(o.hit.current);
  }
  return deepest||(cars&&vehicleContact(body,cars,skip));
}
const tipSpeed=m=>.32+m.kg*.027;
function displace(c,m,h,onProp,impulse){
  const {x:vx,z:vz}=contactVelocity(c,h);
  const speed=impulse??-(vx*h.nx+vz*h.nz);
  if(speed<tipSpeed(m))return false;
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
// When the first shove runs into another light object, move the contact
// through the row. Work on temporary footprints so a trapped last bin
// cannot leave the earlier ones inside either a wall or the bumper.
function shoveRow(first,car,a,cars,onProp,falling){
  const row=[],members=new Set();
  function add(m,source=m.hit?.current||movingBody(m)){
    members.add(m);
    row.push({m,source,q:{...source}});
  }
  add(first,falling);
  const impulse=car?hypot(car.speed,car.slip||0)*.54:0;
  // Each substep of vehicle travel is at most 16 cm. Limit both the size
  // of the row and the movement of any one item in that substep.
  for(let pass=0;pass<12;pass++){
    let clear=true;
    for(let i=0;i<row.length;i++){
      const {q,source}=row[i];
      const move=(h,sign=1)=>{
        if(!h)return;
        q.x+=h.nx*(h.depth+.001)*sign;q.z+=h.nz*(h.depth+.001)*sign;
        clear=false;
      };
      if(a)move(bodyHit(a,q)||bumperHit(a,q),-1);
      for(let j=0;j<i;j++)move(bodyHit(q,row[j].q));
      const check=(b,other)=>{
        if(other&&members.has(other))return;
        const h=bodyHit(q,b);
        if(!h)return;
        if(other&&other.kg<=60&&!other.hit?.pinned&&row.length<7&&
          (other.hit||impulse>=tipSpeed(other))){
          add(other);clear=false;
        }else move(h);
      };
      for(const b of near(q.x,q.z))if(!b.motion?.hit||b.motion.hit.pinned)check(b,b.motion);
      for(const other of fallen)if(!other.hit.crushed&&!other.hit.pinned)check(other.hit.current,other);
      move(vehicleContact(q,cars,car));
      move(border(q));
      if(hypot(q.x-source.x,q.z-source.z)>.32||inWater(q.x,q.z))return false;
    }
    if(!clear)continue;
    if(row.length<2)return false;
    let load=0;
    for(const {m,q,source} of row){
      const x=q.x-source.x,z=q.z-source.z,d=hypot(x,z);
      if(!m.hit){
        if(d<.00001)continue;
        const contact={x:q.x,z:q.z,nx:-x/d,nz:-z/d};
        displace(car,m,contact,onProp,impulse);
      }
      m.hit.current=q;
      shiftDebris(m.hit,x,z);
      load+=m.kg*d;
    }
    if(car){
      const drag=exp(-.00096*load);
      car.speed*=drag;car.slip=(car.slip||0)*drag;
    }
    return true;
  }
  return false;
}

// A displaced object stays solid. Move both its current footprint and the
// reserved landing point by the same distance on subsequent bumper nudges.
function pushDebris(m,h,car,a,cars,onProp){
  const hit=m.hit,{current}=hit;
  const ox=current.x,oz=current.z;
  // Clear the bumper, then slide along a wall or adjacent fixture. Check the
  // actual tipping body here. A reserved landing area isn't a solid object.
  for(let i=0;i<5;i++){
    current.x-=h.nx*(h.depth+.001);current.z-=h.nz*(h.depth+.001);
    const block=obstruction(current,m,cars,car);
    if(block){
      current.x+=block.nx*(block.depth+.001);current.z+=block.nz*(block.depth+.001);
    }
    h=bodyHit(a,current)||bumperHit(a,current);
    const x=current.x-ox,z=current.z-oz,d=hypot(x,z);
    if(d>.32||inWater(current.x,current.z))break;
    if(!h){
      if(block&&obstruction(current,m,cars,car))break;
      shiftDebris(hit,x,z);
      const drag=exp(-.00096*m.kg*d);
      car.speed*=drag;car.slip=(car.slip||0)*drag;
      return true;
    }
  }
  current.x=ox;current.z=oz;
  if(m.kg<=60&&shoveRow(m,car,a,cars,onProp))return true;
  // Light items caught between metal and masonry buckle under the wheels.
  // A delivery scooter, on the other hand, can physically pin the vehicle.
  if(m.kg>60||hypot(car.speed,car.slip||0)<.5+m.kg*.135)return false;
  hit.crushed=true;hit.flatten=0;
  const factor=1/(1+2.4*m.kg/(dimensions(car.type).mass*1000));
  car.speed*=factor;car.slip=(car.slip||0)*factor;
  return true;
}
function fixedContact(a,car,onProp,cars){
  const b=border(a);
  if(b)return b;
  let best;
  for(const q of near(a.x,a.z)){
    const hit=q.motion?.hit;
    if(hit&&!hit.pinned)continue;
    const h=bodyHit(a,q)||(a.kind==='vehicle'&&bumperHit(a,q));
    if(h&&!hit&&q.motion&&car&&displace(car,q.motion,h,onProp))continue;
    if(h&&(!best||h.depth>best.depth)){
      best=h;h.kind=q.kind;if(q.r)h.post=true;
      // A grazing hit on a cylindrical fixture can rotate its normal by
      // 90 degrees in one slice. Flat walls are already solved analytically.
      if(car&&q.r&&!q.motion)h.surface=q;
    }
  }
  if(best)return best;
  for(const m of fallen){
    if(m.hit.pinned||m.hit.crushed)continue;
    const h=bodyHit(a,m.hit.current)||(a.kind==='vehicle'&&bumperHit(a,m.hit.current));
    if(!h||car&&pushDebris(m,h,car,a,cars,onProp))continue;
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
// Guard both dispatch and recycling against people already on the road.
// On a moving car build the short list once, before its bounded substeps.
function nearbyPeople(life,c,r,includeDown=false){
  let list;
  function consider(w){
    if(w.active!==false&&(includeDown||w.hp>0)&&abs(w.x-c.x)<r&&abs(w.z-c.z)<r)
      (list??=[]).push(w);
  }
  for(const w of life.walkers||none)consider(w);
  for(const w of life.guards||none)if(w.active)consider(w);
  if(!life.p.car&&!life.boarding)for(const w of life.crew||none)if(w.active)consider(w);
  for(const car of life.cops||none)if(car.active&&car.foot&&car.officer)consider(car.officer);
  return list;
}
export function spawnFits(c,life,except){
  if(!fits(c,life.cars,except))return false;
  const people=nearbyPeople(life,c,3.8,true);
  if(people)for(const w of people)if(carFootHit(w.x,w.z,.48,c))return false;
  for(const o of life.props||none){
    if(o.absent||o.crushed||abs(o.x-c.x)>3.8||abs(o.z-c.z)>3.8)continue;
    const a=carBox(c),b=propBody(o);
    if(bodyHit(a,b)||bumperHit(a,b))return false;
  }
  return true;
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
  const locked=c.task==='parked'||c.disabled||c.stranded||c.recover>0&&c.task!=='driver';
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
function pedestrianContact(p,c,cars,props,dx,dz,turn,dt,bystander=false,driver){
  const hit=carFootHit(p.x,p.z,.32,c,!!driver);
  if(!hit)return true;
  const {nx,nz}=hit;
  // Include the sweep of a corner on a turning car, but never generate
  // an injury from a parked vehicle, a save correction or tangential slip.
  const vx=dx+turn*(hit.z-c.z),vz=dz-turn*(hit.x-c.x);
  const closing=min((vx*nx+vz*nz)/dt,hypot(c.speed,c.slip||0)+abs(turn/dt)*2.8);
  if(driver&&!hit.mirror&&(p.hp<=0||closing>4)){
    // A second car can reach someone already down. Let the existing fall
    // solver handle free motion, but never advance into a gap too narrow
    // for a torso. Test the complete plate depth before committing a slice.
    const x=p.x+nx*(hit.depth+.002),z=p.z+nz*(hit.depth+.002);
    const pinned=!!footHit(x,z,.315,cars,props,c)||inWater(x,z);
    if(p.hp<=0||driver.hitWalker(p,c,{nx,nz,closing,pinned}))return !pinned;
  }
  if(!driver&&closing>.04){
    c.brake=true;c.recover=max(c.recover||0,min(1.8,.42+closing*.09));
  }
  if(bystander){
    // Give a standing person room to sidestep a rolling bumper. Never let
    // this response assign player damage or wanted level for an AI shove.
    walk(p,0,0,.32,cars,props);
    if(carFootHit(p.x,p.z,.32,c))return false;
    if(closing>1.65){
      const side=Math.sign((p.x-c.x)*nz-(p.z-c.z)*nx)||1;
      const step=side*min(hit.depth*.8,5.2*dt);
      walk(p,nz*step,-nx*step,.32,cars,props);
      if(Number.isInteger(p.slot)){p.brace=max(p.brace||0,.84);p.flee=max(p.flee||0,1.25);}
    }
    return true;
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

// The normal at the far end of a 16 cm sweep can be a full quarter
// turn away from the first one on a thin post. Refine only a *confirmed*
// impact. Testing just the original pair keeps the search side-effect free
// (no double shoves, damage, or repeated street index queries).
function firstTouch(c,oldYaw,dx,dz,surface,vehicle){
  const pose={type:c.type,model:c.model},box={};
  function contact(t){
    pose.x=c.x+t*dx;pose.z=c.z+t*dz;
    pose.yaw=oldYaw+t*(c.yaw-oldYaw);
    carBox(pose,box);
    return vehicle?vehicleHit(box,surface):bodyHit(box,surface)||bumperHit(box,surface);
  }
  if(contact(0))return;
  let lo=0,hi=1;
  // Keep the final error below 0.08 mm, also on bent bumper profiles.
  for(let i=0;i<11;i++){
    const middle=(lo+hi)*.5;
    if(contact(middle))hi=middle;else lo=middle;
  }
  return hi;
}

// Integrate the whole rotating body in bounded increments. At 170 km/h
// this still tests each 16 cm of travel, including the outer bumper arc.
// Positional projection removes overlap separately from the velocity
// impulse, so holding the throttle into a wall cannot repeatedly bounce.
export function travel(c,dt,yawRate,cars=none,props=none,onProp,onCrash,pedestrian,street){
  const driving=c.task==='driver'&&c.lateralGrip>0;
  const angular=yawRate+(c.spin||0);
  const speed=hypot(c.speed,c.slip||0);
  const steps=max(1,ceil((speed+abs(angular)*2.72)*dt/.16));
  const interval=dt/steps,a={},otherBox={};
  let slice,remaining=0,refinements=0;
  const driver=street?.p.car===c?street:null;
  const nearby=street&&nearbyPeople(street,c,3.55+speed*dt,!!driver);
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
    if(!remaining)refinements=0;
    slice=remaining||interval;remaining=0;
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
      let hit=fixedContact(a,c,onProp,cars),target;
      if(!hit)for(const other of cars){
        if(other===c||!other.active||abs(a.x-other.x)>5.5||abs(a.z-other.z)>5.5)continue;
        hit=vehicleHit(a,carBox(other,otherBox));
        if(!hit)continue;
        hit.kind='vehicle';target=other;break;
      }
      if(hit){
        const surface=target?otherBox:hit.surface;
        // Only the unprojected path describes actual motion. Once another
        // constraint has shifted the pose, resolve the remaining pile-up
        // in place. Cap splits so resting contact cannot stall a tick.
        if(j===0&&surface&&refinements<2&&(abs(dx)+abs(dz)+abs(spin)*2.72)>.012){
          const t=firstTouch(c,oldYaw,dx,dz,surface,!!target);
          if(t<1){
            remaining=slice*(1-t);slice*=t;refinements++;
            c.x=ox+t*dx;c.z=oz+t*dz;c.yaw=oldYaw+t*(c.yaw-oldYaw);
            if(spin){
              const back=spin*(t-1),f=c.speed,l=c.slip||0;
              c.speed=f*cos(back)+l*sin(back);c.slip=l*cos(back)-f*sin(back);
            }
            carBox(c,a);
            const first=target?vehicleHit(a,surface):bodyHit(a,surface)||bumperHit(a,surface);
            first.kind=hit.kind;first.post=hit.post;
            hit=first;
          }
        }
        resolve(hit,target);continue;
      }
      for(const o of props){
        const h=pushProp(a,c,o,cars,props,propObstruction,onProp);
        if(h){resolve(h);hit=true;break;}
      }
      if(!hit){clear=true;break;}
    }
    if(!clear||wet(a)){
      c.x=ox;c.z=oz;c.yaw=oldYaw;
      if(clear&&hypot(dx,dz)>0){
        const len=hypot(dx,dz);
        resolve({x:ox+dx/len*a.L,z:oz+dz/len*a.L,nx:-dx/len,nz:-dz/len,depth:0,kind:'water'});
      }
      c.spin=0;break;
    }
    c.x=a.x-a.s*a.shift;c.z=a.z-a.c*a.shift;
    let pinned;
    if(pedestrian&&slice>0&&abs(c.x-pedestrian.x)<3.5&&abs(c.z-pedestrian.z)<3.5&&
       !pedestrianContact(pedestrian,c,cars,props,c.x-ox,c.z-oz,c.yaw-oldYaw,slice))pinned=pedestrian;
    if(!pinned&&nearby&&slice>0)for(const w of nearby){
      if(!pedestrianContact(w,c,cars,props,c.x-ox,c.z-oz,c.yaw-oldYaw,slice,true,driver)){
        pinned=w;break;
      }
    }
    if(pinned){
      c.x=ox;c.z=oz;c.yaw=oldYaw;c.speed=c.slip=c.spin=0;c.brake=true;
      blocked=pinned;break;
    }
    c.folded|=wings(a,c,cars,c,true);
    tireGrip(c,slice,pedestrian?.struck?.car===c);
    // Spend the remainder of this same interval with the post-impact
    // velocity. No time is lost when the first touch is near the start.
    if(remaining)i--;
  }
  return {event:strongest,blocked};
}
