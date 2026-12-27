// One persistent fixture per physical foot, with transient references to
// streamed geometry. Only an impacted fixture needs a copy of its vertices.
const {min,max,sin,cos,exp,hypot}=Math;
const clamp=x=>min(1,max(0,x));
const hinge=2.18;
function upload(a,start,count){
  a.addUpdateRange(start,count);
  a.needsUpdate=true;
}

// Keep the entire body of a person or van inside the collision envelope at
// the foot. The top section rotates above it. A softer sleeve below the knee
// creases locally, while the boom can droop even on a wired concrete mast.
export function bendPoint(out,l,x,y,z,arm){
  const d=l.hit,foot=l.foot;
  let u=x-foot.x,v=z-foot.z;
  if(arm){
    const armY=l.signal?5.975:6.64;
    const reach=u*l.ax+v*l.az;
    const delta=reach*(d.ca-1)+(y-armY)*d.sa;
    y=armY+(y-armY)*d.ca-reach*d.sa;
    u+=l.ax*delta;v+=l.az*delta;
  }
  if(y>hinge){
    const reach=u*d.dx+v*d.dz;
    const delta=reach*(d.cb-1)+(y-hinge)*d.sb;
    y=hinge+(y-hinge)*d.cb-reach*d.sb;
    u+=d.dx*delta;v+=d.dz*delta;
  }else if(y>.66&&!l.power){
    const crush=clamp(1-Math.abs(y-.905)*2.85)*d.dent;
    const delta=crush*(.026-.198*(u*d.dx+v*d.dz));
    u+=d.dx*delta;v+=d.dz*delta;
  }
  out.x=foot.x+u;out.y=y;out.z=foot.z+v;
  return out;
}

function geometry(l){
  const b=l.mesh;
  if(!b)return;
  const {position,color}=b.attributes,{start,arm,bulb,end}=b;
  if(!b.rest){
    b.rest=position.array.slice(start,end);
    b.paint=color.array.slice(start,end);
  }
  const q={},d=l.hit;
  const repaint=b.output!==l.output||b.dent!==d.dent;
  for(let i=start,j=0;i<end;i+=3,j+=3){
    const x=b.rest[j],y=b.rest[j+1],z=b.rest[j+2];
    if(y<=.66)continue;
    bendPoint(q,l,x,y,z,i>=arm);
    position.array[i]=q.x;position.array[i+1]=q.y;position.array[i+2]=q.z;
    if(!repaint)continue;
    if(i>=bulb){
      // Smoked diffuser remains visible in daylight when the LED tray fails.
      for(let k=0;k<3;k++)color.array[i+k]=.052*(1-l.output)+b.paint[j+k]*l.output;
    }else if(y<1.23){
      const near=clamp(1-Math.abs(y-.88)*3.2);
      const facing=clamp(.68-4.5*((x-l.foot.x)*d.dx+(z-l.foot.z)*d.dz));
      const wear=near*facing*d.dent;
      for(let k=0;k<3;k++)color.array[i+k]=b.paint[j+k]*(1-.84*wear)+(y>.91?.116:.008)*wear;
    }
  }
  upload(position,start,end-start);
  if(repaint){
    upload(color,start,end-start);b.output=l.output;b.dent=d.dent;
  }
}

function glow(l){
  if(!l.halos)return;
  const {center,tint,first}=l.halos;
  center.setXYZ(first,l.x,l.y+.01,l.z);center.setXYZ(first+1,l.x,.03,l.z);
  tint.setW(first,l.output*.205);tint.setW(first+1,l.output*.069);
  upload(center,first*3,6);upload(tint,first*4,8);
}
function wire(l){
  if(!l.drop)return;
  const {position,start,rest}=l.drop,q=l.foot;
  const tip=bendPoint({},l,q.x,6.83,q.z,false);
  for(let j=0;j<16;j++){
    const k=j*3,t=Math.floor((j+1)/2)/8;
    position.array[start+k]=rest[k]+(tip.x-q.x)*t;
    position.array[start+k+1]=rest[k+1]+(tip.y-6.83)*t;
    position.array[start+k+2]=rest[k+2]+(tip.z-q.z)*t;
  }
  upload(position,start,48);
}
function tilt(d,bend,sag){
  d.sb=sin(bend);d.cb=cos(bend);d.sa=sin(sag);d.ca=cos(sag);
}
// Test the swept path of the high mast and its extending bracket against
// neighbouring facades. A tight alley can arrest the lean before it peaks.
function clearance(l,d,inside){
  const f=l.foot;
  for(let i=1;i<=12;i++){
    tilt(d,i*.038,0);
    for(const s of l.signal?[0,1.2,2.5,3.6,4.8,5.6,6.34]:[0,1.2,2.35,2.91]){
      const tip=bendPoint({},l,f.x+l.ax*s,7.1,f.z+l.az*s,s>0);
      if(inside(tip.x,tip.z,s>2?.25:.145))return (i-1)*.038;
    }
  }
  return .456;
}

export function lampDamage(plan,inside){
  const lights=[],lookup=new Map(),moving=new Set(),failed=[];
  for(const tile of plan.sectors.values())for(const site of tile.lights){
    const {p,side,foot}=site;
    const ax=-side*cos(p.yaw),az=side*sin(p.yaw);
    const l={foot,ax,az,x:foot.x+ax*2.4,z:foot.z+az*2.4,y:6.88,
      wide:p.width>=10,power:foot.kind==='utility pole',output:1};
    lights.push(l);lookup.set(site,l);
  }
  // Signal heads keep their traffic phase and have no street-light halo
  // or baked illumination. Only the steelwork shares a damage solver.
  const signals=new Map();
  for(const tile of plan.sectors.values())for(const road of tile.roads||[]){
    const a=road.piece.yaw;
    for(const side of [1,-1]){
      const foot=side===1?road.startFoot:road.endFoot;
      if(!foot)continue;
      const fixture={foot,signal:true,ax:-side*cos(a),az:side*sin(a),output:1};
      signals.set(foot,fixture);
    }
  }
  let topology=false;
  function hit(event){
    if(event.loss<2.6)return;
    const load=min(event.approach,event.loss)*(1-.32*clamp(event.slide/(event.approach+1)));
    if(load<2.6)return;
    // Contact coordinates are on the surface, not necessarily the axis.
    // This infrequent lookup keeps the hot collision solver unchanged.
    let l,nearest=.28;
    for(const fixture of event.material==='signal'?signals.values():lights){
      const f=fixture.foot;
      if(f.kind!==event.material||Math.abs(event.x-f.x)>nearest||Math.abs(event.z-f.z)>nearest)continue;
      const r=hypot(event.x-f.x,event.z-f.z);
      if(r<nearest){nearest=r;l=fixture;}
    }
    if(!l)return;
    const old=l.hit;
    if(old&&old.age<.34&&old.load>=load*.9)return;
    const force=clamp((load-2.6)/20);
    const dent=clamp((load-5.1)/14);
    const d=l.hit={age:0,load,force,dx:-event.nx,dz:-event.nz,
      dent:max(dent,old?.dent||0),broken:!!old?.broken||load>(l.power?12.8:10.4),
      from:old?.angle||0,drop:old?.sag||0};
    // Preserve a prior plastic deformation under small secondary hits.
    if(old&&old.dent>dent){d.dx=old.dx;d.dz=old.dz;}
    d.limit=l.power?0:clearance(l,d,inside);
    if(l.signal)d.limit=min(d.limit,.148);
    d.target=min(d.limit,.318*d.dent*d.dent);
    d.rest=(l.power?.442:.292)*d.dent*d.dent;
    if(l.signal){
      // When the pole tips away from the road, the weight of the head
      // still draws the long bracket down on its slipped mounting collar.
      d.along=d.dx*l.ax+d.dz*l.az;
      d.rest=.126*d.dent*d.dent-min(0,d.along*d.target)*.82;
    }
    moving.add(l);
    return l;
  }
  function update(time){
    if(!moving.size)return false;
    for(const l of moving){
      const d=l.hit;
      d.start??=time;
      const t=d.age=max(0,time-d.start),stop=t>=1.92;
      const sway=stop?0:exp(-3.9*t)*(cos(12.9*t)+.302*sin(12.9*t));
      const wobble=stop?0:exp(-4.6*t)*sin(14*t)*d.force;
      d.angle=d.limit?min(d.limit,d.target+(d.from-d.target)*sway+.075*wobble):0;
      d.sag=d.rest+(d.drop-d.rest)*sway+.108*wobble;
      // Even at maximum deflection a high-roof van can clear the boom.
      if(l.signal)d.sag=min(.268,.194-d.along*d.angle,d.sag);
      tilt(d,d.angle,d.sag);
      if(l.signal){
        geometry(l);
        if(stop)moving.delete(l);
        continue;
      }
      const off=l.output===0;
      // A severed feed goes out once. Lesser shocks briefly dim the lamp.
      l.output=off||d.broken&&t>.058?0:1-.66*d.force*clamp(1-t/.23);
      if(!off&&!l.output){
        topology=true;
        // Irradiance was baked at the original position, before deformation.
        failed.push({x:l.foot.x+l.ax*2.4,z:l.foot.z+l.az*2.4,wide:l.wide});
      }
      const f=l.foot;
      bendPoint(l,l,f.x+l.ax*2.4,6.88,f.z+l.az*2.4,true);
      geometry(l);glow(l);wire(l);
      if(stop)moving.delete(l);
    }
    const changed=topology;topology=false;
    return changed;
  }
  function bind(site,attributes,range){
    const l=lookup.get(site)||signals.get(site);
    l.mesh={attributes,...range};
    if(l.hit)geometry(l);
  }
  function release(tile){
    for(const site of tile.lights)lookup.get(site).mesh=null;
    for(const r of tile.roads||[]){
      if(r.startFoot)signals.get(r.startFoot).mesh=null;
      if(r.endFoot)signals.get(r.endFoot).mesh=null;
    }
  }
  function outages(p,uniforms){
    if(!failed.length)return 0;
    for(const f of failed)f.dist=(p.x-f.x)**2+(p.z-f.z)**2;
    failed.sort((a,b)=>a.dist-b.dist);
    let n=0;
    for(const f of failed){
      if(n===uniforms.length||f.dist>10000)break;
      uniforms[n++].set(f.x,f.z,f.wide?-1:1,clamp((100-Math.sqrt(f.dist))/30));
    }
    return n;
  }
  return {lights,lookup,signals,hit,update,bind,release,outages};
}
