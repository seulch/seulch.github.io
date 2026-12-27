import {carBox,dimensions} from './collision.js';

// Intersect a shoulder-to-lens segment with the same finite street volumes
// used by drivers. Slab parameters are fractions of the entire boom.
const {abs,min,max,sqrt,exp}=Math;
function obstruction(q,x,z,dx,dz){
  if(q.r){
    const r=q.r+.13,d=dx*dx+dz*dz;
    const t=-(x*dx+z*dz)/d;
    const u=x+t*dx,v=z+t*dz;
    const h=r*r-u*u-v*v;
    if(h<0)return 1;
    const offset=sqrt(h/d);
    return t+offset>0?max(0,t-offset):1;
  }
  let start=0,end=1;
  for(let i=0;i<2;i++){
    const a=i?q.s:q.c,b=i?q.c:-q.s;
    const c=x*a+z*b,v=dx*a+dz*b,r=(i?q.L:q.W)+.135;
    if(abs(v)<.00001){if(abs(c)>r)return 1;continue;}
    const u=(-r-c)/v,w=(r-c)/v;
    start=max(start,min(u,w));end=min(end,max(u,w));
    if(end<start)return 1;
  }
  return start;
}

// Clip a foot camera's boom against the lower body, cabin and roof lights.
// Include the height interval in the slab test. A descending view can enter
// through the roof even when it crosses the side glass well above the car.
function clipCar(u,v,du,dv,y,dy,w,back,front,top,limit){
  let start=0,end=limit;
  for(let i=0;i<3;i++){
    const at=i===0?u:i===1?v:y,step=i===0?du:i===1?dv:dy;
    const low=(i===0?-w:i===1?back:0)-.15,high=(i===0?w:i===1?front:top)+.15;
    if(abs(step)<.00001){
      if(at<low||at>high)return limit;
    }else{
      const a=(low-at)/step,b=(high-at)/step;
      start=max(start,min(a,b));end=min(end,max(a,b));
      if(start>end)return limit;
    }
  }
  return min(limit,max(.012,start-.015));
}
export function carClearance(cars,x,z,y,dx,dz,dy,limit=1){
  const bounds={};
  for(const car of cars){
    if(!car.active||abs(x-car.x)>abs(dx)+3.3||abs(z-car.z)>abs(dz)+3.3)continue;
    const b=carBox(car,bounds),van=car.type==='van';
    const base=y-(car.model?.position?.y||0);
    const u=(x-car.x)*b.c-(z-car.z)*b.s,v=(x-car.x)*b.s+(z-car.z)*b.c;
    const du=dx*b.c-dz*b.s,dv=dx*b.s+dz*b.c;
    limit=clipCar(u,v,du,dv,base,dy,b.W,b.shift-b.L-b.tail,b.shift+b.L+b.nose,van?1.08:1,limit);
    const roof=car.model?.userData?.roof??dimensions(car.type).roof;
    limit=clipCar(u,v,du,dv,base,dy,b.W*.96,van?-2.52:-1.85,van?2.07:1.25,roof+.06,limit);
    if(car.type==='taxi'||car.type==='police')
      limit=clipCar(u,v,du,dv,base,dy,.59,-.4,-.035,roof+.2,limit);
  }
  return limit;
}

export class ChaseClearance{
  constructor(query){
    this.query=query;
    this.posts=new Set();
    this.offset=0;
  }
  resolve(x,z,s,c,length,lift,shoulder,ride,dt,snap,speed=0,reduced=false){
    const posts=this.posts;
    posts.clear();
    // Two index samples cover a nine metre boom and either shoulder.
    for(const t of [.24,.8]){
      for(const q of this.query(x-s*length*t,z-c*length*t)){
        if(q.kind==='wall'||q.height<.66||q.motion?.hit&&!q.motion.hit.pinned)continue;
        if(abs(q.x-x)<=length+q.dx+2&&abs(q.z-z)<=length+q.dz+2)posts.add(q);
      }
    }
    const previous=snap?0:this.offset;
    let bias=0;
    if(ride>.001){
      // Prefer staying on the same side of a narrow post. Choose the
      // opposite shoulder only if it gives a substantially clearer shot.
      let left=0,right=0,blocked=false;
      for(const q of posts){
        const dx=q.x-x,dz=q.z-z,d=-s*dx-c*dz;
        if(d<1.43||d>length+1.4)continue;
        const u=min(1,d/length);
        if(q.height<1.08+(lift-1.08)*u-.14)continue;
        const width=q.r||abs(c*q.c+s*q.s)*q.W+abs(c*q.s-s*q.c)*q.L;
        if(width>.77||!q.r&&max(q.W,q.L)>1.25)continue;
        const across=c*dx-s*dz;
        const margin=width+.254+(1.08+1.23*max(0,1.24-u))*(1-u);
        if(abs(across)>margin+1.86*u)continue;
        const reach=min(1,(length+1.4-d)/1.4);
        const low=(across-margin)/u,high=(across+margin)/u;
        if(abs(across)<margin)blocked=true;
        if(low<right&&high>0)right=max(right,high*reach);
        if(high>left&&low<0)left=min(left,low*reach);
      }
      if(blocked){
        const a=abs(left)+.41*abs(left-previous),b=right+.41*abs(right-previous);
        const cap=reduced?2.28:min(3.89,max(.95,5.18-speed*.291));
        bias=max(-cap,min(cap,a<b?left:right))*ride;
      }
    }
    const response=reduced?5.4:bias?8.55:4.7;
    this.offset=snap?bias:previous+(bias-previous)*(1-exp(-response*dt));
    if(!bias&&abs(this.offset)<.001)this.offset=0;
    const slide=this.offset-shoulder;
    const behind=sqrt(max(.6*length*length,length*length-this.offset*this.offset));
    this.x=-s*behind+c*slide;this.z=-c*behind-s*slide;
    let limit=1;
    for(const q of posts){
      const t=obstruction(q,x-q.x,z-q.z,this.x,this.z);
      if(t>=limit||q.height<1.22+(lift-1.22)*t-.16)continue;
      // On a crossing pan keep the lens out of the post without snapping
      // the boom into the trunk in the few frames before it slides clear.
      if(ride>.5&&bias&&t<.77&&(q.r||max(q.L,q.W)<.78))continue;
      limit=max(.04,t-.017);
    }
    return limit;
  }
}
