// All distances in metres. Local +Z is the nose, +X the driver's side.
// Half-extents are shared with the mesh generator. Mass is in tonnes.
const saloon={W:.913,L:2.315,mass:1.57},sport={W:.954,L:2.35,mass:1.62};
export function dimensions(type){
  if(type==='van')return van;
  return type==='hero'||type==='tuner'?sport:saloon;
}
const van={W:.985,L:2.52,mass:2.32};
const {sin,cos,abs,min,max,hypot,floor}=Math;
const clamp=(x,l,h)=>max(l,min(x,h));
function box(p,W,L,kind,out){
  const c=cos(p.yaw||0),s=sin(p.yaw||0);
  out.x=p.x;out.z=p.z;out.c=c;out.s=s;out.W=W;out.L=L;out.kind=kind;
  out.dx=abs(c)*W+abs(s)*L;out.dz=abs(s)*W+abs(c)*L;
  return out;
}
export function carBox(p,out={}){
  const {W,L}=dimensions(p.type);
  const ends=p.model?.userData?.bumper;
  if(ends?.active){
    box(p,W,(ends.front+ends.rear)*.5,'vehicle',out);
    out.shift=(ends.front-ends.rear)*.5;
    out.x+=out.s*out.shift;out.z+=out.c*out.shift;
    out.nose=ends.nose;out.tail=ends.tail;
  }else{
    box(p,W,L,'vehicle',out);
    out.shift=0;out.nose=.069;out.tail=.074;
  }
  return out;
}
export function collider(p){
  if(p.r)return {x:p.x,z:p.z,r:p.r,dx:p.r,dz:p.r,kind:p.kind,height:p.h};
  return box(p,p.w*.5,p.l*.5,p.kind||(p.concourse==='garden'?'planter':'wall'),{motion:p.motion,height:p.h});
}
// One lookup per moving body. Pad each cell by the largest car's half
// diagonal, so a bumper crossing into another cell never misses a post.
export function streetIndex(shapes){
  const cells=new Map(),none=[],size=12,pad=2.8;
  for(const p of shapes){
    const q=collider(p);
    for(let i=floor((q.x-q.dx-pad)/size);i<=floor((q.x+q.dx+pad)/size);i++)
      for(let j=floor((q.z-q.dz-pad)/size);j<=floor((q.z+q.dz+pad)/size);j++){
        const k=i*4096+j;
        let list=cells.get(k);
        if(!list)cells.set(k,list=[]);
        list.push(q);
      }
  }
  return (x,z)=>cells.get(floor(x/size)*4096+floor(z/size))||none;
}
// Normal points from the obstacle toward the circle. Return the closest
// point on the obstacle as well as the minimum separating displacement.
export function diskHit(x,z,r,q){
  const dx=x-q.x,dz=z-q.z;
  if(abs(dx)>=q.dx+r||abs(dz)>=q.dz+r)return;
  if(q.r){
    const len=hypot(dx,dz);
    if(len>=r+q.r)return;
    const nx=len?dx/len:1,nz=len?dz/len:0;
    return {nx,nz,depth:r+q.r-len,x:q.x+nx*q.r,z:q.z+nz*q.r};
  }
  const u=dx*q.c-dz*q.s,v=dx*q.s+dz*q.c;
  const a=u-clamp(u,-q.W,q.W),b=v-clamp(v,-q.L,q.L);
  const d2=a*a+b*b;
  if(d2>=r*r)return;
  let nx,nz,depth;
  if(d2>1e-14){
    const len=Math.sqrt(d2);
    nx=(a*q.c+b*q.s)/len;nz=(b*q.c-a*q.s)/len;depth=r-len;
  }else if(q.W-abs(u)<q.L-abs(v)){
    nx=u<0?-q.c:q.c;nz=u<0?q.s:-q.s;depth=r+q.W-abs(u);
  }else{
    nx=v<0?-q.s:q.s;nz=v<0?-q.c:q.c;depth=r+q.L-abs(v);
  }
  return {nx,nz,depth,x:x+(depth-r)*nx,z:z+(depth-r)*nz};
}
function radius(a,x,z){
  return abs(x*a.c-z*a.s)*a.W+abs(x*a.s+z*a.c)*a.L;
}
// A clipped bumper contact gives an edge strike a moment arm, while a
// centered impact on a broad wall exerts no artificial turning force.
function face(a,nx,nz){
  const side=nx*a.c-nz*a.s,end=nx*a.s+nz*a.c;
  const mid=(abs(side)<.0001?0:Math.sign(side)*end*a.W)-
    (abs(end)<.0001?0:Math.sign(end)*side*a.L);
  const span=(abs(side)<.0001?a.W:0)+(abs(end)<.0001?a.L:0);
  return [mid,span];
}
export function bodyHit(a,b){
  const dx=a.x-b.x,dz=a.z-b.z;
  if(abs(dx)>=a.dx+b.dx||abs(dz)>=a.dz+b.dz)return;
  if(b.r){
    const hit=diskHit(b.x,b.z,b.r,a);
    if(hit){hit.nx*=-1;hit.nz*=-1;}
    return hit;
  }
  // Project both oriented rectangles onto each pair of face normals.
  const c=abs(a.c*b.c+a.s*b.s),s=abs(a.c*b.s-a.s*b.c);
  const u=dx*a.c-dz*a.s,v=dx*a.s+dz*a.c;
  const d0=a.W+b.W*c+b.L*s-abs(u),d1=a.L+b.L*c+b.W*s-abs(v);
  if(d0<=0||d1<=0)return;
  const f=dx*b.c-dz*b.s,g=dx*b.s+dz*b.c;
  const d2=b.W+a.W*c+a.L*s-abs(f),d3=b.L+a.L*c+a.W*s-abs(g);
  const depth=min(d0,d1,d2,d3);
  if(depth<=0)return;
  let nx,nz;
  if(depth===d0){nx=u<0?-a.c:a.c;nz=u<0?a.s:-a.s;}
  else if(depth===d1){nx=v<0?-a.s:a.s;nz=v<0?-a.c:a.c;}
  else if(depth===d2){nx=f<0?-b.c:b.c;nz=f<0?b.s:-b.s;}
  else {nx=g<0?-b.s:b.s;nz=g<0?-b.c:b.c;}
  const [ma,ha]=face(a,nx,nz),[mb,hb]=face(b,nx,nz);
  const base=mb-dx*nz+dz*nx;
  const along=(max(-ma-ha,base-hb)+min(-ma+ha,base+hb))*.5;
  const reach=radius(a,nx,nz)-depth*.5;
  return {nx,nz,depth,x:a.x-nx*reach+nz*along,z:a.z-nz*reach-nx*along};
}
// Foldable wing mirrors have their own footprint. Expanding the whole car
// to their width would stop the rear quarter in gaps it really fits through.
export function mirrorBox(a,side){
  const van=a.W===dimensions('van').W,d=side*(a.W+.091),f=(van?1.486:.840)-a.shift;
  return {x:a.x+d*a.c+f*a.s,z:a.z-d*a.s+f*a.c,s:a.s,c:a.c,W:.091,L:.091,
    dx:.091*(abs(a.c)+abs(a.s)),dz:.091*(abs(a.c)+abs(a.s)),bottom:van?1.033:.921};
}
// The central plate and mounting bracket project ahead of the curved
// corners. Their depth belongs only to the middle of each bumper.
export function bumperBox(a,dir){
  const length=dir>0?a.nose:a.tail,reach=dir*(a.L-.025);
  return {x:a.x+reach*a.s,z:a.z+reach*a.c,s:a.s,c:a.c,W:.31,L:.025+length,
    dx:.31*abs(a.c)+.099*abs(a.s),dz:.31*abs(a.s)+.099*abs(a.c)};
}
export function bumperHit(a,q){
  if(abs(q.x-a.x)>q.dx+a.dx+.075||abs(q.z-a.z)>q.dz+a.dz+.075)return;
  return bodyHit(bumperBox(a,1),q)||bodyHit(bumperBox(a,-1),q);
}
export function vehicleHit(a,b){
  if(abs(b.x-a.x)>=a.dx+b.dx+.15||abs(b.z-a.z)>=a.dz+b.dz+.15)return;
  const main=bodyHit(a,b);
  if(main)return main;
  const frontA=bumperBox(a,1),rearA=bumperBox(a,-1);
  const frontB=bumperBox(b,1),rearB=bumperBox(b,-1);
  return bodyHit(frontA,frontB)||bodyHit(frontA,rearB)||bodyHit(rearA,frontB)||bodyHit(rearA,rearB)||
    bodyHit(frontA,b)||bodyHit(rearA,b)||bodyHit(a,frontB)||bodyHit(a,rearB);
}
export function overlaps(a,b){
  return abs(a.x-b.x)<5.5&&abs(a.z-b.z)<5.5&&!!vehicleHit(carBox(a),carBox(b));
}

function velocity(car){
  const s=sin(car.yaw),c=cos(car.yaw),side=car.slip||0;
  return {x:car.speed*s+side*c,z:car.speed*c-side*s};
}
function applyImpulse(car,x,z,spin){
  const s=sin(car.yaw),c=cos(car.yaw);
  car.speed+=x*s+z*c;
  car.slip=(car.slip||0)+x*c-z*s;
  car.spin=clamp((car.spin||0)+spin,-2.45,2.45);
}
const arm=(car,h)=>(h.z-car.z)*h.nx-(h.x-car.x)*h.nz;
const inertia=d=>d.mass*(d.L*d.L+d.W*d.W)/3;

// Resolve only closing velocity. Restitution dies at parking speeds. Static
// objects absorb momentum, other vehicles receive the opposing impulse.
export function impact(car,other,h,kind){
  const a=dimensions(car.type),b=other&&dimensions(other.type);
  const va=velocity(car),vb=other?velocity(other):{x:0,z:0};
  const rx=va.x-vb.x,rz=va.z-vb.z;
  const la=arm(car,h),lb=other?arm(other,h):0;
  const approach=-(rx*h.nx+rz*h.nz+la*(car.spin||0)-lb*(other?.spin||0));
  if(approach<=0)return;
  const slide=rx*h.nz-rz*h.nx;
  const bounce=clamp((approach-2)*.013,0,other?.16:.105);
  const inv=1/a.mass+(b?1/b.mass:0);
  // Lateral tire loading resists a free spin, especially while creeping.
  const yawResistance=clamp((approach-1)*.057,0,.38);
  const ia=yawResistance/inertia(a),ib=b?yawResistance/inertia(b):0;
  const j=(1+bounce)*approach/(inv+la*la*ia+lb*lb*ib);
  const jt=clamp(-slide/inv,-j*.2,j*.2);
  const x=j*h.nx+jt*h.nz,z=j*h.nz-jt*h.nx;
  applyImpulse(car,x/a.mass,z/a.mass,j*la*ia);
  if(other){
    applyImpulse(other,-x/b.mass,-z/b.mass,-j*lb*ib);
    other.cool=max(other.cool||0,.22+min(.9,approach*.04));
  }
  const loss=j/a.mass;
  return {approach,loss,slide:abs(slide),material:kind,x:h.x,z:h.z,nx:h.nx,nz:h.nz,other};
}
export function markImpact(car,event){
  const s=sin(car.yaw),c=cos(car.yaw),{W,L}=dimensions(car.type);
  const dx=event.x-car.x,dz=event.z-car.z;
  const severity=clamp(event.loss/23,0,1);
  // Contact location drives body roll. The direction of the impulse drives
  // the occupants, including a side impact near the end of a long vehicle.
  const sign=dx*event.nx+dz*event.nz<0?-1:1;
  const across=sign*(event.nx*c-event.nz*s),along=sign*(event.nx*s+event.nz*c);
  car.collision={severity,across,along,material:event.material,x:event.x,z:event.z,age:0,slide:event.slide,
    forward:clamp((dx*s+dz*c)/L,-1,1),side:clamp((dx*c-dz*s)/W,-1,1)};
  return car.collision;
}
