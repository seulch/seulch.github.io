// Fall motion lives in world space, independently of animation LOD and camera.
// Contact points are in metres. +Z points toward the front of a vehicle.
import {carBox,diskHit} from '../collision.js';
import {clamp,delta,inWater,limits,offset} from '../map.js';
import {footHit,walk} from '../street-physics.js';

const {sin,cos,abs,exp,min,max,hypot,PI}=Math;
const ease=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};

export function bodyImpact(w,car,limit=0,life,contact){
  if(!car||(contact?contact.closing:hypot(car.speed,car.slip||0))<=limit)return;
  const box=carBox(car);
  if(!contact&&!diskHit(w.x,w.z,.25,box))return;
  const dx=w.x-box.x,dz=w.z-box.z;
  const x=dx*box.c-dz*box.s,z=dx*box.s+dz*box.c;
  const slip=car.slip||0,speed=car.speed;
  const dir=speed<0?-1:1;
  const side=Math.sign(x)||Math.sign(cos(w.yaw-car.yaw))||1;
  const lateral=contact?abs(contact.nx*box.s+contact.nz*box.c)<.5:abs(slip)>abs(speed)||dir*z<box.L-1.25;
  const glancing=clamp((abs(x)-box.W*.45)/(.64*box.W),0,1);
  const approach=contact?contact.closing:lateral?max(.18*abs(speed),slip*side):abs(speed);
  const yaw=contact?Math.atan2(contact.nx,contact.nz):car.yaw+(lateral?side*PI/2:dir<0?PI:0);
  let out=lateral?-side*dir:side*dir;
  // Look one shoulder ahead as well. The very first slice can be just
  // millimetres deep even when the next one will close the entire pocket.
  const wall=life&&contact&&footHit(w.x+contact.nx*.38,w.z+contact.nz*.38,.3,life.cars,life.props,car);
  if(life&&(contact?.pinned||wall)){
    // There is no room for a forward fall. Turn along the less obstructed
    // side of the wall rather than launching the torso into the glass.
    const axis=wall?Math.atan2(-wall.nx,-wall.nz):yaw;
    const room=s=>{
      for(let i=1;i<=6;i++){
        const q=offset(w,axis,0,s*i*.32);
        if(footHit(q.x,q.z,.29,life.cars,life.props,car))return i;
      }
      return 7;
    };
    if(room(-out)>room(out))out=-out;
    return {yaw:axis+out*PI/2,side:out,speed:min(6,approach*.32),edge:1,pinned:true};
  }
  if(life&&!lateral){
    // At a narrow parking gap the free side of the bumper matters more
    // than a few centimetres of initial lateral offset.
    const passage=s=>{
      for(let i=1;i<=12;i++){
        const q=offset(w,yaw,i*.39,s*i*.205);
        if(footHit(q.x,q.z,.53,life.cars,life.props,car))return i;
      }
      return 13;
    };
    const open=passage(out);
    if(open<11&&passage(-out)>open+1)out=-out;
  }
  return {yaw,side:out,speed:approach,edge:lateral?1:glancing};
}

export function beginFall(w,hit){
  const {yaw=w.yaw+PI,side=sin(w.x*33+w.z)<0?-1:1,speed=0,edge=0,pinned=false}=hit||{};
  const energy=clamp(speed/17,0,1),angle=pinned?yaw:yaw+side*(.145+.36*edge);
  const style=.5+.5*sin(w.x*4.17+w.z*7.34+w.yaw);
  const forward=cos(w.yaw-angle)>.065?1:-1;
  const turn=delta(w.yaw,angle+(forward<0?PI:0));
  const push=speed?min(17,speed*(.7-.2*edge)):.79;
  // A glancing strike gives more lateral spin and less lift than a direct hit.
  const sweep=speed&&!pinned?side*(1.67+1.23*energy+.84*edge):0;
  const lift=min(2.8,speed*.139)*(1-.46*edge);
  const air=(lift+Math.sqrt(lift*lift+2*9.81*.725))/9.81;
  const stride=(w.speed||0)*.25;
  const f=w.fall={
    time:0,origin:w.yaw,forward,side,energy,style,lift,
    pinned,turn:pinned?turn:turn*.71+side*(.13+.27*style+energy*(.35+edge*.39)),
    duration:air+(speed?0:.155),spread:0,
    vx:sin(angle)*push+cos(angle)*sweep+stride*sin(w.yaw),
    vz:cos(angle)*push-sin(angle)*sweep+stride*cos(w.yaw)
  };
  // Release the grip at the actual hand transform. Do not parent the
  // trajectory to the tumbling body, even though they share a draw group.
  const cover=w.model?.getObjectByName('Rain umbrella');
  if(cover?.visible){
    const p=cover.position;
    const tangent=Math.sign(p.x)||side;
    f.cover={...offset(w,w.yaw,p.z,p.x),vy:.38+lift*.45,
      vx:f.vx*.39+cos(w.yaw)*tangent*2.72,vz:f.vz*.39-sin(w.yaw)*tangent*2.72,
      yaw:w.yaw};
  }
  w.speed=0;w.aim=false;
  return f;
}

// Each end of the body has its own contact. Project the torso along with
// the limb, rather than stretching a leg through a bumper or a wall.
function constrain(p,shape,dx,dz,r,cars,props){
  const hit=footHit(p.x+dx,p.z+dz,r,cars,props);
  if(!hit)return false;
  p.x+=hit.nx*(hit.depth+.001);p.z+=hit.nz*(hit.depth+.001);
  const vn=shape.vx*hit.nx+shape.vz*hit.nz;
  if(vn<0){shape.vx-=hit.nx*vn;shape.vz-=hit.nz*vn;}
  return true;
}
function slide(p,f,dt,drag,friction){
  const speed=hypot(f.vx,f.vz);
  if(speed<.003){f.vx=f.vz=0;return;}
  const loss=max(0,exp(-drag*dt)-friction*dt/speed);
  p.x+=f.vx*dt*(1+loss)*.5;p.z+=f.vz*dt*(1+loss)*.5;
  f.vx*=loss;f.vz*=loss;
}
// A later car may reach someone already down. A moving bumper deflects
// along its face rather than carrying a motionless contact indefinitely.
function deflect(p,f,cars,props){
  for(const c of cars){
    if(!c.active||abs(c.x-p.x)>3.7||abs(c.z-p.z)>3.7||abs(c.speed)<.48)continue;
    const box=carBox(c),x=p.x-box.x,z=p.z-box.z;
    const along=x*box.s+z*box.c,across=x*box.c-z*box.s;
    if(along*Math.sign(c.speed)<box.L-.42||abs(along)>box.L+1.12||abs(across)>box.W+.7)continue;
    // Match the forward component while the head or feet are pressed
    // against the plate. Otherwise its raised lip can trap a sliding limb.
    if(f.spread>.5&&abs(across)<box.W+.15){
      const sign=Math.sign(c.speed),nose=sign>0?box.nose:box.tail;
      const depth=f.spread*cos(p.yaw-c.yaw)*f.forward*sign;
      const edge=max(.33,.27+.745*depth,.27-.63*depth)+nose;
      const overlap=max(0,box.L+edge-abs(along));
      p.x+=sign*overlap*box.s;p.z+=sign*overlap*box.c;
    }
    const slide=f.vx*box.c-f.vz*box.s;
    if(abs(slide)>1.54||abs(f.vx*box.s+f.vz*box.c)>abs(c.speed)*.8)continue;
    let side=abs(slide)>.44?Math.sign(slide):Math.sign(across)||1;
    const aim=offset(p,c.yaw,.38*Math.sign(c.speed),side*.78);
    if(footHit(aim.x,aim.z,.41,cars,props,c))side=-side;
    const push=side*min(2.57,abs(c.speed)*.56)-slide;
    f.vx+=box.c*push;f.vz-=box.s*push;
  }
}
function move(w,f,dt,cars,props){
  const t=f.time+=dt,k=clamp(t/f.duration,0,1),ground=t>=f.duration;
  // Turn the shoulders along the wall before the legs extend. Applying
  // open-road tumbling here could push both ends through the same pane.
  w.yaw=f.origin+f.turn*(f.pinned?ease(k*2.6):ease(k)*.84+.16*(1-exp(-3.6*t)));
  const s=sin(w.yaw),c=cos(w.yaw);
  const u=f.spread=f.pinned?ease((k-.24)/.71):ease((k-.085)/.87);
  const x=w.x,z=w.z;
  if(t>.22)deflect(w,f,cars,props);
  slide(w,f,dt,ground?2.53:.79,ground?5.4:0);
  // Include the shoulder and toe sweep while the torso goes horizontal.
  for(let i=0;i<4;i++){
    let hit=constrain(w,f,0,0,f.pinned?.3:.33,cars,props);
    const end=f.forward*u;
    for(const d of [.63*end,-.745*end]){
      if(abs(d)<.1)continue;
      if(constrain(w,f,s*d,c*d,.27,cars,props))hit=true;
    }
    if(!hit)break;
  }
  // In a very tight pocket a bumper can leave less than a body's width.
  // Prefer sliding out along the solid edge to crossing it.
  if(w.x<limits.x1+.26||w.x>limits.x2-.26||w.z<limits.z1+.26||w.z>limits.z2-.26||
    inWater(w.x,w.z)||footHit(w.x,w.z,.24,cars,props)){
    const dx=w.x-x,dz=w.z-z;w.x=x;w.z=z;
    walk(w,dx,dz,.26,cars,props);
  }
  const b=f.cover;
  if(b){
    deflect(b,b,cars,props);
    slide(b,b,dt,t<.55?1.19:3.8,t<.55?0:4.9);
    for(let i=0;i<3;i++)if(!constrain(b,b,0,0,.29+.34*ease(t/.45),cars,props))break;
  }
}
export function advanceFall(w,dt,{cars,props}){
  const f=w.fall||beginFall(w);
  if(f.time>1.85&&!f.vx&&!f.vz&&!cars.some(c=>c.active&&
    (abs(c.x-w.x)<4.2&&abs(c.z-w.z)<4.2||f.cover&&abs(c.x-f.cover.x)<4&&abs(c.z-f.cover.z)<4)))return;
  const n=max(1,Math.ceil(dt*max(80,hypot(f.vx,f.vz)*8)));
  for(let i=0;i<n;i++)move(w,f,dt/n,cars,props);
}
