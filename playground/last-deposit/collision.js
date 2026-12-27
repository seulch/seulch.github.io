import {trafficImpact} from './vehicles/handling.js';
// All distances in metres. Local +Z is the nose, +X the driver's side.
// Half-extents are shared with the mesh generator. Mass is in tonnes.
const saloon={W:.913,L:2.315,mass:1.57,roof:1.475},sport={W:.954,L:2.35,mass:1.62,roof:1.399};
export function dimensions(type){
  if(type==='van')return van;
  return type==='hero'||type==='tuner'?sport:saloon;
}
const van={W:.985,L:2.52,mass:2.32,roof:1.942};
const {sin,cos,abs,min,max,hypot,floor}=Math;
const spinLimit=3.2;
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
  out.profile=ends?.active&&ends.frontProfile&&ends.rearProfile?ends:null;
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
  // Use the part of the face lying within the first handbreadth of
  // compression. A nearly square strike loads the width of the bumper.
  // Replacing that patch with its leading vertex can spin an entire car
  // just because its heading differs from the wall by a fraction of a degree.
  const w=min(a.W,.064/max(.000001,abs(side)));
  const l=min(a.L,.064/max(.000001,abs(end)));
  const mid=Math.sign(side)*end*(a.W-w)-Math.sign(end)*side*(a.L-l);
  return [mid,abs(end)*w+abs(side)*l];
}
// Against a narrow post the two intact corners can pass either side of a
// dent. Use the measured, conservative shell strips, including the plate.
// Distances are relative to the axle midpoint, not the shorter box center.
function postHit(a,b){
  const dx=b.x-a.x,dz=b.z-a.z;
  const u=dx*a.c-dz*a.s,v=dx*a.s+dz*a.c+a.shift;
  const dir=v>0?1:-1;
  const end=v>0?a.profile.frontProfile:a.profile.rearProfile;
  const w=2*a.W/end.length;
  const first=max(0,Math.floor((u-b.r+a.W)/w)),last=min(end.length-1,Math.floor((u+b.r+a.W)/w));
  let best=b.r*b.r,ax=0,az=0;
  for(let i=first;i<=last;i++){
    const left=i*w-a.W;
    const x=u-clamp(u,left,left+w),z=max(0,abs(v)-end[i]);
    const d=x*x+z*z;
    if(d>=best)continue;
    if(d<1e-14){
      // A thin post's center can be inside the raised plate even when
      // it has not touched the main box. Resolve to the nearest edge.
      const side=a.W-abs(u),nose=end[i]-abs(v),inset=min(side,nose);
      const flank=u<0?-1:1;
      const nx=side<nose?-flank*a.c:-dir*a.s;
      const nz=side<nose?flank*a.s:-dir*a.c;
      return {nx,nz,depth:b.r+inset,x:b.x-inset*nx,z:b.z-inset*nz};
    }
    best=d;ax=x;az=z*dir;
  }
  if(best===b.r*b.r)return;
  const d=Math.sqrt(best),nx=-(ax*a.c+az*a.s)/d,nz=(ax*a.s-az*a.c)/d;
  return {nx,nz,depth:b.r-d,x:b.x+d*nx,z:b.z+d*nz};
}
export function bodyHit(a,b){
  const dx=a.x-b.x,dz=a.z-b.z;
  if(b.r&&a.profile){
    if(abs(dx)<a.dx+b.r+.08&&abs(dz)<a.dz+b.r+.08)return postHit(a,b);
    return;
  }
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
  let depth=min(d0,d1,d2,d3);
  if(depth<=0)return;
  let nx,nz;
  if(depth===d0){nx=u<0?-a.c:a.c;nz=u<0?a.s:-a.s;}
  else if(depth===d1){nx=v<0?-a.s:a.s;nz=v<0?-a.c:a.c;}
  else if(depth===d2){nx=f<0?-b.c:b.c;nz=f<0?b.s:-b.s;}
  else {nx=g<0?-b.s:b.s;nz=g<0?-b.c:b.c;}
  let support=radius(a,nx,nz);
  // A wall at an angle first meets a corner. Project the pressed shell
  // onto that face instead of stopping at the old rectangular corner.
  // Keep the separate central plate test for a square-on strike.
  if(a.profile&&b.kind==='wall'&&(depth===d2||depth===d3)){
    const across=-nx*a.c+nz*a.s,along=-nx*a.s-nz*a.c;
    if(abs(across)>.1&&abs(along)>.1){
      const edge=along>0?a.profile.frontProfile:a.profile.rearProfile;
      const step=2*a.W/edge.length;
      let measured=0;
      for(let i=0;i<edge.length;i++){
        const x=(across>0?i+1:i)*step-a.W;
        measured=max(measured,x*across+edge[i]*abs(along)-a.shift*along);
      }
      depth-=max(0,support-measured);
      if(depth<=0)return;
      support=min(support,measured);
    }
  }
  const [ma,ha]=face(a,nx,nz),[mb,hb]=face(b,nx,nz);
  const base=mb-dx*nz+dz*nx;
  const along=(max(-ma-ha,base-hb)+min(-ma+ha,base+hb))*.5;
  const reach=support-depth*.5;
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
  if(q.r&&a.profile)return;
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
// On contact, carry steering yaw into the free rotation of the chassis.
// Otherwise a rotating front corner can strike a post with no closing
// velocity, or the old commanded turn can continue after a hard stop.
const yawVelocity=car=>(car.spin||0)+(car.turnRate||0);
// A reversing rear corner can sweep sideways even when the axle is not
// sliding. Evaluate the bumper velocity at the actual point of contact.
export function contactVelocity(car,h){
  const v=velocity(car),w=yawVelocity(car);
  v.x+=(h.z-car.z)*w;v.z-=(h.x-car.x)*w;
  return v;
}
function applyImpulse(car,x,z,spin){
  const s=sin(car.yaw),c=cos(car.yaw);
  car.speed+=x*s+z*c;
  car.slip=(car.slip||0)+x*c-z*s;
  car.spin=clamp(yawVelocity(car)+spin,-spinLimit,spinLimit);
  car.turnRate=0;
}
const arm=(car,h)=>(h.z-car.z)*h.nx-(h.x-car.x)*h.nz;
const tangentArm=(car,h)=>(h.z-car.z)*h.nz+(h.x-car.x)*h.nx;
const inertia=d=>d.mass*(d.L*d.L+d.W*d.W)/3;

// At speed, the licence plate touching first does not carry the entire
// impact. Spread the load across the two overlapping bumper faces. Without
// this, the order of the two cars' substeps could move the lever arm from
// one plate to the other and reverse the spin of a nearly square impact.
function bumperPatch(car,other,a,b,h,closing){
  const {nx,nz}=h,sa=sin(car.yaw),ca=cos(car.yaw),sb=sin(other.yaw),cb=cos(other.yaw);
  const fa=sa*nx+ca*nz,fb=sb*nx+cb*nz;
  const square=min(abs(fa),abs(fb));
  if(square<.98)return;
  const u=(car.x-h.x)*nz-(car.z-h.z)*nx-Math.sign(fa)*a.L*(sa*nz-ca*nx);
  const v=(other.x-h.x)*nz-(other.z-h.z)*nx+Math.sign(fb)*b.L*(sb*nz-cb*nx);
  const left=max(u-a.W*abs(fa),v-b.W*abs(fb)),right=min(u+a.W*abs(fa),v+b.W*abs(fb));
  if(right<=left)return;
  const load=min(1,(square-.98)/.018,(closing-3)/8,(right-left)/.24);
  const d=.5*(left+right)*load;
  h.x+=nz*d;h.z-=nx*d;
}

// Resolve only closing velocity. Restitution dies at parking speeds. Static
// objects absorb momentum, other vehicles receive the opposing impulse.
export function impact(car,other,h,kind){
  const a=dimensions(car.type),b=other&&dimensions(other.type);
  const va=velocity(car),vb=other?velocity(other):{x:0,z:0};
  const rx=va.x-vb.x,rz=va.z-vb.z;
  const closing=-(rx*h.nx+rz*h.nz);
  if(other&&closing>3)bumperPatch(car,other,a,b,h,closing);
  const la=arm(car,h),lb=other?arm(other,h):0;
  const wa=yawVelocity(car),wb=other?yawVelocity(other):0;
  const approach=closing-la*wa+lb*wb;
  if(approach<=0)return;
  const ta=tangentArm(car,h),tb=other?tangentArm(other,h):0;
  const slide=rx*h.nz-rz*h.nx+ta*wa-tb*wb;
  // A collapsing nose absorbs a larger fraction of the closing velocity
  // than a springy, low-speed bumper. Avoid a second bounce while parking.
  const bounce=min(max(0,(approach-1.7)*.035),(other?.175:.134)/(1+approach*.031));
  const inv=1/a.mass+(b?1/b.mass:0);
  const loading=clamp((approach-.65)*.074,0,.55);
  // A spinning chassis has already broken traction. Its full rotational
  // inertia must participate or a second collision can create energy.
  let ia=(abs(wa)>.00001?1:loading)/inertia(a);
  let ib=b?(abs(wb)>.00001?1:loading)/inertia(b):0;
  let da=0,db=0,j,jt;
  // Couple friction to the normal impulse. When a spin reaches the handling
  // limit, solve again with that angular change fixed so the two surfaces
  // still separate. Each vehicle can saturate only once.
  for(let pass=0;pass<3;pass++){
    const kn=inv+la*la*ia+lb*lb*ib,kt=inv+ta*ta*ia+tb*tb*ib;
    const cross=ta*la*ia+tb*lb*ib;
    const change=(1+bounce)*approach-la*da+lb*db;
    const slip=slide+ta*da-tb*db;
    jt=(-slip*kn-change*cross)/(kn*kt-cross*cross);
    j=(change-jt*cross)/kn;
    if(abs(jt)>.24*j){
      const ratio=Math.sign(jt)*.24;
      j=change/(kn+ratio*cross);jt=ratio*j;
    }
    const sa=wa+(j*la+jt*ta)*ia,sb=wb-(j*lb+jt*tb)*ib;
    if(ia&&abs(sa)>spinLimit){da=Math.sign(sa)*spinLimit-wa;ia=0;continue;}
    if(ib&&abs(sb)>spinLimit){db=Math.sign(sb)*spinLimit-wb;ib=0;continue;}
    break;
  }
  const x=j*h.nx+jt*h.nz,z=j*h.nz-jt*h.nx;
  applyImpulse(car,x/a.mass,z/a.mass,da+(j*la+jt*ta)*ia);
  if(other){
    applyImpulse(other,-x/b.mass,-z/b.mass,db-(j*lb+jt*tb)*ib);
    other.cool=max(other.cool||0,.22+min(.9,approach*.04));
  }
  const loss=j/a.mass;
  trafficImpact(car,loss);
  if(other)trafficImpact(other,j/b.mass);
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
