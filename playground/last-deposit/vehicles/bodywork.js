import {BufferGeometry} from 'three';
import {lampPower} from './damage.js';

const {abs,min,max,sign,sin}=Math;
function smooth(x){
  return x<=0?0:x>=1?1:x*x*(3-2*x);
}

// Each hinged panel uses a range of the closed shell's index. Recreate those
// views once for the struck instance. Factory buffers remain shared and intact.
function isolate(mesh){
  const clean=mesh.geometry,crushed=clean.clone(),views=[];
  function view(source){
    const g=new BufferGeometry();
    for(const [k,a] of Object.entries(crushed.attributes))g.setAttribute(k,a);
    g.setIndex(crushed.index);
    g.setDrawRange(source.drawRange.start,source.drawRange.count);
    g.boundingSphere=crushed.boundingSphere;
    views.push(g);
    return g;
  }
  if(clean.doors){
    crushed.doors={both:view(clean.doors.both)};
    for(const side of [-2,-1,1,2]){
      const d=clean.doors[side];
      if(d)crushed.doors[side]={fixed:view(d.fixed),moving:view(d.moving)};
    }
  }
  mesh.geometry=crushed;
  return {mesh,clean,crushed,views,moved:new Uint8Array(clean.attributes.position.count)};
}

// The same displacement field is sampled by the metal, trim, lens caps and
// glazing. Rebuild from rest on new hits only, so saves reproduce the shape
// exactly and overlapping impacts can't fold a car inside out.
function press({clean,crushed,moved},marks,{W,L,axle,van}){
  const pos=crushed.attributes.position,src=clean.attributes.position.array,dst=pos.array;
  dst.set(src);
  for(const d of marks){
    const side=abs(d.x)===W,dir=sign(side?d.x:d.z);
    const reach=side?.38:van?.74:1.13;
    const depth=d.depth*(side?.63:1),width=d.span*(side?1.19:1.13);
    const buckling=smooth((d.depth-.078)/.26)*(1-.65*d.slide);
    const plateau=.14+.22*buckling*smooth((d.span-.63)/.56);
    for(let i=0;i<src.length;i+=3){
      const x=src[i],y=src[i+1],z=src[i+2];
      const inward=side?W-x*dir:L-z*dir;
      if(inward>reach||y>1.26)continue;
      const u=side?z-d.z:x-d.x;
      if(abs(u)>=width)continue;
      const patch=1-smooth((abs(u)/width-plateau)/(1-plateau));
      const sheet=1-smooth((y-(van?.94:.84))/(van?.32:.27));
      const force=depth*sheet*patch;
      const arch=smooth((abs(x)-W+.47)/.29)*(1-smooth((abs(abs(z)-axle)-.28)/.33))*
        (1-smooth((y-.51)/.26));
      if(side){
        // Crush the outer skin toward the intrusion bar, leaving the sills,
        // door frame, wheel arches and seat structure largely intact.
        const height=smooth((y-.135)/.245)*(1-smooth((y-.62)/.342));
        const crease=y-.525-.097*u+.022*sin(u*7+dir);
        const crown=1-smooth(abs(crease)/.145);
        const edge=1-smooth(abs(crease+.147)/.094);
        const fold=.65+.35*crown-.39*edge+.057*sin(10*u-11*y);
        const amount=force*height*fold*(1-smooth(max(0,inward)/reach))*(1-.95*arch);
        // Door cards are broad, unsplit quads. Keep the deformed sheet
        // outside their padded backing even under overlapping impacts.
        const clearance=max(0,abs(x)-W*.822-.052);
        const stop=clearance*(1-.12*edge);
        const push=amount*stop/(.0001+max(stop,amount)+.23*min(stop,amount));
        const room=max(0,dir*dst[i]-W*.822-.052);
        dst[i]-=dir*min(room,push);
        dst[i+1]+=push*(.096*sin(9*u+7*y)+.14*buckling*(edge-crown));
        dst[i+2]+=.11*push*sin(15*y+3*u)*buckling;
      }else{
        // Progressive compression to the chassis rail, with an asymmetric
        // upward fold between the grille and the rear edge of the hood.
        const crush=force*(1-smooth(max(0,inward)/reach))*(1-.91*arch);
        // Two connected folds meet on the shoulder of the bonnet. Their
        // valley changes side with the hit, keeping a corner strike local.
        const bend=inward-.341-.103*u-.046*sin(6*u+dir);
        const pleat=1-smooth(abs(bend)/.288);
        const valley=1-smooth(abs(bend-.166+.083*u)/.122);
        const crest=1-smooth(abs(bend+.019+.092*u)/.114);
        const top=smooth((y-(van?.645:.515))/.26);
        const kink=sin(19*u+7*y+dir)*.019+sin(19*y+6*u)*.014;
        const nose=.89+kink+.08*sin(8*y+2*u);
        const rail=buckling*(.045*sin(10*y-3*u)+.075*top*crest);
        dst[i+2]-=dir*crush*(nose+rail);
        dst[i]+=crush*(.106*u+.046*sin(8*y-2*u)+.043*buckling*top*sin(7*u+dir));
        const folds=.043*sin(17*u+11*inward+dir)+.025*sin(25*inward-16*u);
        const hinge=buckling*(.142*crest-.089*valley+.097*pleat);
        dst[i+1]+=crush*(top*(.154+(.37+.079*sin(u*12))*pleat+folds+hinge)
          +kink-.062+.054*sin(6*u+dir));
      }
    }
  }
  for(let i=0;i<dst.length;i+=3){
    dst[i]=max(src[i]-.245,min(src[i]+.245,dst[i]));
    dst[i+1]=max(src[i+1]-.101,min(src[i+1]+.316,dst[i+1]));
    dst[i+2]=max(src[i+2]-.457,min(src[i+2]+.457,dst[i+2]));
    moved[i/3]=src[i]!==dst[i]||src[i+1]!==dst[i+1]||src[i+2]!==dst[i+2];
  }
  pos.needsUpdate=true;
  normals(clean,crushed,moved,dst);
}

// Area-weighted face normals, restricted to the crumple zone. This avoids
// rebuilding the entire cabin and keeps the hand-smoothed joins elsewhere.
function normals(clean,crushed,moved,p){
  const original=clean.attributes.normal.array,n=crushed.attributes.normal.array;
  const indices=crushed.index.array;
  n.fill(0);
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i],b=indices[i+1],c=indices[i+2];
    if(!(moved[a]|moved[b]|moved[c]))continue;
    const j=3*a,k=3*b,l=3*c;
    const x=p[k]-p[j],y=p[k+1]-p[j+1],z=p[k+2]-p[j+2];
    const u=p[l]-p[j],v=p[l+1]-p[j+1],w=p[l+2]-p[j+2];
    const nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u;
    n[j]+=nx;n[j+1]+=ny;n[j+2]+=nz;
    n[k]+=nx;n[k+1]+=ny;n[k+2]+=nz;
    n[l]+=nx;n[l+1]+=ny;n[l+2]+=nz;
  }
  for(let i=0;i<moved.length;i++){
    const j=i*3;
    const len=moved[i]?Math.sqrt(n[j]**2+n[j+1]**2+n[j+2]**2):0;
    if(len>1e-12){
      n[j]/=len;n[j+1]/=len;n[j+2]/=len;
    }else{
      n[j]=original[j];n[j+1]=original[j+1];n[j+2]=original[j+2];
    }
  }
  crushed.attributes.normal.needsUpdate=true;
}

export function setBodywork(state,marks){
  const {uniforms,spec,bumper}=state;
  bumper.active=marks.length>0;
  uniforms.hitCount.value=marks.length;
  for(const [i,d] of marks.entries()){
    uniforms.hits.value[i].set(d.x,d.z,d.depth*(1-.33*d.slide)/.42,d.span);
    uniforms.abrasion.value.setComponent(i,d.slide);
  }
  lampPower(marks,spec.W,spec.L,uniforms.bulbs.value);
  if(!marks.length){
    if(state.panels)for(const {mesh,clean,crushed,views} of state.panels){
      mesh.geometry=clean;
      for(const g of views)g.dispose();
      crushed.dispose();
    }
    state.panels=null;
    return;
  }
  state.panels??=[state.skin,state.panes,state.distant].map(isolate);
  for(const part of state.panels)press(part,marks,spec);
  // Measure the repaired or crushed shell only when its vertices change.
  // Do not pull a surviving corner inward to match a narrow pole dent.
  const p=state.panels[0].crushed.attributes.position.array;
  let front=0,rear=0,nose=0,tail=0;
  for(let i=0;i<p.length;i+=3){
    const z=p[i+2];
    if(abs(z)<spec.L-.55)continue;
    if(abs(p[i])>.31){front=max(front,z);rear=max(rear,-z);}
    else{nose=max(nose,z);tail=max(tail,-z);}
  }
  bumper.front=min(spec.L,max(spec.L-.45,front,nose-.069));
  bumper.rear=min(spec.L,max(spec.L-.45,rear,tail-.074));
  bumper.nose=min(.069,max(0,nose-bumper.front));
  bumper.tail=min(.074,max(0,tail-bumper.rear));
}
