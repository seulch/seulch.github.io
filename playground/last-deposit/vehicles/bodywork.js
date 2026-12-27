import {endPress,bumperProfile,parts,tornMount} from './crumple.js';
import {lostPlates} from './scatter.js';
import {lampPower} from './damage.js';

const {abs,min,max,sign,sin}=Math;
function smooth(x){
  return x<=0?0:x>=1?1:x*x*(3-2*x);
}

// Each hinged panel uses a range of the closed shell's index. Recreate those
// views once for the struck instance. Factory buffers remain shared and intact.
function isolate(mesh){
  const clean=mesh.geometry,Geometry=clean.constructor,crushed=new Geometry(),views=[];
  // Only the position and normal streams are mutable. The other attributes,
  // rest positions and element index stay on the shared factory buffers.
  for(const [name,attr] of Object.entries(clean.attributes)){
    crushed.setAttribute(name,name==='position'||name==='normal'?attr.clone():attr);
  }
  crushed.setIndex(clean.index);
  crushed.boundingSphere=clean.boundingSphere;
  function view(source){
    const g=new Geometry();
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

// Three removes each attached attribute's GPU buffer on dispose. Remove
// borrowed attributes first so servicing one car cannot invalidate a second
// car of the same model (or trigger a large reupload on the next draw).
function restorePanel({mesh,clean,crushed,views}){
  mesh.geometry=clean;
  for(const g of views){
    g.setIndex(null);
    for(const k of Object.keys(g.attributes))g.deleteAttribute(k);
    g.dispose();
  }
  crushed.setIndex(null);
  for(const [k,a] of Object.entries(clean.attributes)){
    if(crushed.attributes[k]===a)crushed.deleteAttribute(k);
  }
  crushed.dispose();
}

// The same displacement field is sampled by the metal, trim, lens caps and
// glazing. Rebuild from rest on new hits only, so saves reproduce the shape
// exactly and overlapping impacts can't fold a car inside out.
function press({clean,crushed,moved},marks,spec,missing){
  const {W,axle}=spec;
  const pos=crushed.attributes.position,src=clean.attributes.position.array,dst=pos.array;
  dst.set(src);
  for(const d of marks){
    if(abs(d.x)!==W){
      endPress(d,spec,src,dst,clean.attributes.panelKind.array);
      continue;
    }
    const dir=sign(d.x),reach=.38,depth=d.depth*.63,width=d.span*1.19;
    const buckling=smooth((d.depth-.078)/.26)*(1-.65*d.slide);
    const plateau=.14+.22*buckling*smooth((d.span-.63)/.56);
    for(let i=0;i<src.length;i+=3){
      const x=src[i],y=src[i+1],z=src[i+2];
      const inward=W-x*dir;
      if(inward>reach||y>1.26)continue;
      const u=z-d.z;
      if(abs(u)>=width)continue;
      const patch=1-smooth((abs(u)/width-plateau)/(1-plateau));
      const sheet=1-smooth((y-.84)/.27);
      const force=depth*sheet*patch;
      const arch=smooth((abs(x)-W+.47)/.29)*(1-smooth((abs(abs(z)-axle)-.28)/.33))*
        (1-smooth((y-.51)/.26));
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
    }
  }
  for(let i=0;i<dst.length;i+=3){
    dst[i]=max(src[i]-.245,min(src[i]+.245,dst[i]));
    if(abs(src[i])<=W)dst[i]=max(-W,min(W,dst[i]));
    dst[i+1]=max(src[i+1]-.101,min(src[i+1]+.316,dst[i+1]));
    dst[i+2]=max(src[i+2]-.457,min(src[i+2]+.457,dst[i+2]));
    // Collapse the detached plate and its fasteners behind the support
    // beam, removing them from both the render and the measured profile.
    if(missing&&clean.attributes.panelKind.array[i/3]===parts.plate&&(missing&(src[i+2]>0?1:2))){
      dst[i]=0;dst[i+1]=.4;dst[i+2]=sign(src[i+2])*(spec.L-.59);
    }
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

// Run both deformation paths and the triangle/bumper projection while
// loading. The temporary shell is never attached to a car or sent to WebGL.
export function prepareImpact({spec,body}){
  const front={x:.08,z:spec.L,depth:.32,span:1.09,slide:.06};
  const flank={x:spec.W,z:-.12,depth:.13,span:.78,slide:.65};
  const panel=isolate({geometry:body});
  press(panel,[front,flank],spec,0);
  bumperProfile({},spec,panel.crushed.attributes.position.array,body.index.array);
  restorePanel(panel);
}

// The poles of the middle projector straddle its optical centre. This
// follows the deformed lamp carrier and does no work on ordinary frames.
export function measureHeadlamps({skin,spec,headlamps}){
  const positions=skin.geometry.attributes.position;
  for(let i=0;i<2;i++){
    const [a,b]=spec.emitters[i];
    headlamps[i].set((positions.getX(a)+positions.getX(b))*.5,
      (positions.getY(a)+positions.getY(b))*.5,(positions.getZ(a)+positions.getZ(b))*.5);
  }
}

export function setBodywork(state,marks){
  const {uniforms,spec,bumper}=state;
  bumper.active=marks.length>0;
  bumper.missing=lostPlates(marks,spec.L);
  uniforms.hitCount.value=marks.length;
  for(const [i,d] of marks.entries()){
    uniforms.hits.value[i].set(d.x,d.z,d.depth*(1-.33*d.slide)/.42,d.span);
    uniforms.abrasion.value.setComponent(i,d.slide);
  }
  lampPower(marks,spec.W,spec.L,uniforms.bulbs.value);
  tornMount(marks,spec.L,uniforms.rupture.value);
  if(!marks.length){
    if(state.panels)for(const panel of state.panels)restorePanel(panel);
    state.panels=null;
    measureHeadlamps(state);
    return;
  }
  state.panels??=[state.skin,state.panes,state.distant].map(isolate);
  for(const part of state.panels)press(part,marks,spec,bumper.missing);
  measureHeadlamps(state);
  // Measure the repaired or crushed shell only when its vertices change.
  // Do not pull a surviving corner inward to match a narrow pole dent.
  const shell=state.panels[0].crushed,lenses=state.panels[1].crushed;
  const p=shell.attributes.position.array;
  bumperProfile(bumper,spec,p,shell.index.array);
  bumperProfile(bumper,spec,lenses.attributes.position.array,lenses.index.array,false);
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
