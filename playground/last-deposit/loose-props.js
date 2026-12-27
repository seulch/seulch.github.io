// A prop's position is the centre of its footprint, even when it is lying
// on its side. The mesh has a bottom pivot. Project the same tilt into the
// collision plane and the render transform, including the height of the lid.
import {bodyHit,carBox,collider,bumperHit,dimensions} from './collision.js';
const {abs,sin,cos,min,max,exp,hypot,ceil,PI}=Math;
const bin={w:.59,d:.48,h:.95,kg:26},cone={w:.47,d:.47,h:.68,kg:3.5};
const size=o=>o.kind==='bin'?bin:cone;
const contact=(a,b)=>bodyHit(a,b)||bumperHit(a,b);
export function propBody(o,angle=o.tilt||0,x=o.x,z=o.z){
  const {w,d,h}=size(o);
  return collider({x,z,yaw:o.yaw,w,l:d*cos(angle)+h*sin(angle),kind:o.kind});
}
export function standProp(o,yaw){
  o.crushed=false;o.squeeze=0;o.yaw=yaw;o.tip=1;o.tilt=o.spin=o.vx=o.vz=o.lift=o.air=o.life=0;
  o.sleep=true;
}
// A failed search deep inside a park is still a failed search on the
// next tick. Stagger retries, but wake the prop immediately on a warp.
export function propWaiting(o,p,time){
  return o.absent&&time<o.retryAt&&abs(p.x-o.retryX)+abs(p.z-o.retryZ)<14;
}
export function parkProp(o,p,time,slot){
  o.absent=true;o.model.visible=false;
  o.retryAt=time+.48+(slot%11)*.039;
  o.retryX=p.x;o.retryZ=p.z;
}
export function propPose(o,base=.069){
  const s=sin(o.tilt),{h,d}=size(o),r=h*s*.5*o.tip;
  // Only crush trapped props. An open-road impact leaves an intact object
  // that another bumper can still knock in a different direction.
  const compression=1-o.squeeze*(1-.084/(d*s+h*cos(o.tilt)));
  o.model.scale.set(1+.06*o.squeeze,1+(compression-1)*cos(o.tilt),1+(compression-1)*s);
  o.model.rotation.set(o.tilt*o.tip,o.yaw,0,'YXZ');
  o.model.position.set(o.x-r*sin(o.yaw),base+o.air+d*.5*s*compression,o.z-r*cos(o.yaw));
}
export function kick(o,vx,vz,speed){
  const heavy=o.kind==='bin';
  const strength=min(heavy?13:19,speed*(heavy?.83:1.08));
  o.life=15;o.sleep=false;
  // Reverse the tilt direction for a rear hit without flipping the front
  // decal around as the object falls. Once down it can slide either way.
  if(!o.tilt){
    const dir=vx*sin(o.yaw)+vz*cos(o.yaw);
    o.tip=dir<0?-1:1;
  }
  o.spin=max(o.spin,min(11,2.2+speed*.48));
  o.vx=strength*vx;o.vz=strength*vz;
  o.lift=min(heavy?1.33:2.9,max(0,speed-2)*.17);
}
function blocked(body,o,cars,props,solid,skip){
  const h=solid(body);
  if(h)return h;
  for(const c of cars)if(c!==skip&&c.active&&abs(c.x-body.x)<3.7&&abs(c.z-body.z)<3.7){
    const hit=contact(carBox(c),body);
    if(hit){hit.nx*=-1;hit.nz*=-1;}
    if(hit)return hit;
  }
  for(const p of props)if(o!==p&&!p.absent&&!p.crushed&&abs(p.x-body.x)<1.4&&abs(p.z-body.z)<1.4){
    const hit=bodyHit(body,propBody(p));
    if(hit)return hit;
  }
}
// Slide off obstacles without projecting through the pushing bumper. A bin
// wedged against a wall transfers the remaining impulse back to the car.
export function pushProp(a,c,o,cars,props,solid,onProp){
  if(o.absent||o.crushed||abs(o.x-a.x)>3.4||abs(o.z-a.z)>3.4)return;
  const body=propBody(o),h=contact(a,body);
  if(!h)return;
  const vx=c.speed*a.s+(c.slip||0)*a.c,vz=c.speed*a.c-(c.slip||0)*a.s;
  const closing=-(vx*h.nx+vz*h.nz),force=closing+o.vx*h.nx+o.vz*h.nz;
  if(force>(o.kind==='bin'?2.1:.62)&&closing>0){
    const speed=hypot(vx,vz)||1;
    const x=.35*vx/speed-.65*h.nx,z=.35*vz/speed-.65*h.nz;
    const len=hypot(x,z);
    if(o.sleep||o.life<14.65){
      kick(o,x/len,z/len,closing);
      onProp?.(o,c,h,closing);
      const factor=1/(1+size(o).kg/(dimensions(c.type).mass*1000));
      c.speed*=factor;c.slip=(c.slip||0)*factor;
    }
  }
  for(let i=0;i<4;i++){
    const shove=contact(a,body);
    if(shove){body.x-=shove.nx*(shove.depth+.001);body.z-=shove.nz*(shove.depth+.001);}
    const wall=blocked(body,o,cars,props,solid,c);
    if(!wall){
      // A deep step can touch both the body and the projecting plate.
      // Clear the second shape too, then recheck every neighbour before
      // accepting the prop's new footprint.
      if(shove&&contact(a,body))continue;
      o.x=body.x;o.z=body.z;
      const drag=exp(-h.depth*size(o).kg*.0012);
      c.speed*=drag;c.slip=(c.slip||0)*drag;return;
    }
    body.x+=wall.nx*(wall.depth+.001);body.z+=wall.nz*(wall.depth+.001);
  }
  if(closing>(o.kind==='bin'?3.8:.68)){
    o.crushed=true;o.life=15;o.air=o.lift=o.vx=o.vz=0;
    const factor=1/(1+size(o).kg*.002/dimensions(c.type).mass);
    c.speed*=factor;c.slip=(c.slip||0)*factor;
    return;
  }
  h.kind=o.kind;return h;
}
export function stepProp(o,dt,cars,props,solid){
  if(o.crushed){o.squeeze=min(1,o.squeeze+dt*18);return;}
  if(o.sleep)return;
  const count=max(1,ceil(max(hypot(o.vx,o.vz)*dt/.11,dt*60))),t=dt/count;
  for(let i=0;i<count;i++){
    const angle=min(PI*.5,o.tilt+t*o.spin),height=size(o).h*.5;
    const advance=o.tip*height*(sin(angle)-sin(o.tilt));
    const dx=o.vx*t+sin(o.yaw)*advance,dz=o.vz*t+cos(o.yaw)*advance;
    const body=propBody(o,angle,o.x+dx,o.z+dz);
    let moved=false;
    for(let j=0;j<4;j++){
      const h=blocked(body,o,cars,props,solid);
      if(!h){moved=true;break;}
      body.x+=h.nx*(h.depth+.001);body.z+=h.nz*(h.depth+.001);
      const normal=min(0,o.vx*h.nx+o.vz*h.nz)*1.19;
      o.vx-=normal*h.nx;o.vz-=normal*h.nz;
    }
    if(moved){o.x=body.x;o.z=body.z;o.tilt=angle;}
    else o.vx=o.vz=0;
    o.air+=o.lift*t-4.905*t*t;o.lift-=9.81*t;
    if(o.air<0){o.air=0;o.lift=o.lift<-.68?-o.lift*.23:0;}
    const drag=exp(-t*(o.air>0?.46:o.kind==='bin'?3.68:4.88));
    o.vx*=drag;o.vz*=drag;
    if(o.tilt===PI*.5&&o.air===0&&!o.lift&&hypot(o.vx,o.vz)<.03){
      o.sleep=true;o.vx=o.vz=o.spin=0;break;
    }
  }
}
