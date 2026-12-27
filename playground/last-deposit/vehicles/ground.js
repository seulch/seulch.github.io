// Wheel support from the actual triangulated paving and each rendered granite
// cap. Query only the current spatial cell. No render reads or scene raycasts.
const {floor,sin,cos,min,max,sqrt,abs}=Math;
const cell=v=>floor(v/12);
const key=(i,j)=>i*4096+j;
const empty=[];

export function wheelGround(surfaces){
  const pavement=new Map(),curbs=new Map();
  function add(map,data,x0,z0,x1,z1){
    for(let i=cell(x0);i<=cell(x1);i++)for(let j=cell(z0);j<=cell(z1);j++){
      const id=key(i,j);
      let entries=map.get(id);
      if(!entries)map.set(id,entries=[]);
      entries.push(data);
    }
  }
  for(const [kind,y] of [['sidewalks',.067],['parks',.025]]){
    for(const [verts,index] of surfaces[kind]){
      for(let i=0;i<index.length;i+=3){
        const a=index[i]*2,b=index[i+1]*2,c=index[i+2]*2;
        const x=verts[a],z=verts[a+1],u=verts[b],v=verts[b+1],s=verts[c],t=verts[c+1];
        const det=(u-x)*(t-z)-(s-x)*(v-z);
        if(abs(det)<1e-9)continue;
        add(pavement,{x,z,y,ux:(t-z)/det,uz:(x-s)/det,vx:(z-v)/det,vz:(u-x)/det},
          min(x,u,s),min(z,v,t),max(x,u,s),max(z,v,t));
      }
    }
  }
  // Registered once per sector when its street mesh is first generated.
  function curb(r,center,across,width,length,from,to){
    const c=cos(r.yaw),s=sin(r.yaw);
    const x=r.a.x+center*s+across*c,z=r.a.z+center*c-across*s;
    const dx=abs(c)*width+abs(s)*length+.34,dz=abs(s)*width+abs(c)*length+.34;
    add(curbs,{x,z,c,s,width,length,mid:(from+to)*.5,slope:(to-from)/(2*length)},
      x-dx,z-dz,x+dx,z+dz);
  }
  function deckAt(x,z){
    const id=key(cell(x),cell(z));
    let y=.012;
    for(const tri of pavement.get(id)||empty){
      const dx=x-tri.x,dz=z-tri.z;
      const u=dx*tri.ux+dz*tri.uz,v=dx*tri.vx+dz*tri.vz;
      if(u>=-1e-8&&v>=-1e-8&&u+v<=1.00000001){y=tri.y;break;}
    }
    return y;
  }
  function height(x,z,radius=.34,fx=1,fz=0,tread=.118){
    const id=key(cell(x),cell(z));
    let y=deckAt(x,z);
    for(const q of curbs.get(id)||empty){
      const dx=x-q.x,dz=z-q.z;
      const u=dx*q.c-dz*q.s,v=dx*q.s+dz*q.c;
      if(abs(u)>q.width+radius||abs(v)>q.length+radius)continue;
      const a=fx*q.c-fz*q.s,b=fx*q.s+fz*q.c,ac=abs(a),bc=abs(b);
      // Project the cap onto the wheel's rolling and lateral axes. Only
      // the tread width can reach a curb parallel to the direction of travel.
      const across=abs(u*b-v*a)-bc*q.width-ac*q.length;
      if(across>=tread)continue;
      const half=max(.77*tread,across);
      const travel=max(0,abs(u*a+v*b)-ac*q.width-bc*q.length,
        (abs(u)-q.width-bc*half)/max(ac,1e-7),
        (abs(v)-q.length-ac*half)/max(bc,1e-7));
      // The outer shoulder curves away more sharply than the tread.
      const shoulder=max(0,(across/tread-.77)/.23);
      const rolling=radius-.124*shoulder**3;
      if(travel>=rolling)continue;
      const h=q.mid+min(q.length,max(-q.length,v))*q.slope;
      y=max(y,h+.006+sqrt(rolling*rolling-travel*travel)-radius);
    }
    return y;
  }
  return {height,curb,onSoil:(x,z)=>deckAt(x,z)===.025};
}

// Bit order matches the suspension and visual tread contacts. Entering
// a park with one tire should not take grip away from all four at once.
export function tireSurface(ground,car,axle,track){
  if(!ground?.onSoil)return 0;
  const {x,z,yaw}=car,s=sin(yaw),c=cos(yaw);
  let bits=0;
  for(let i=0;i<4;i++){
    const a=i<2?axle:-axle,b=i%2?-track:track;
    if(ground.onSoil(x+s*a+c*b,z+c*a-s*b))bits|=1<<i;
  }
  return bits;
}

// A boot can reach the curb with its toe but does not roll up it like a wheel.
// Use the same deck triangles with a narrower contact patch under the foot.
export function footHeight(terrain,p,u=sin(p.yaw??0),v=cos(p.yaw??0)){
  return terrain.height(p.x,p.z,.104,u,v,.053);
}

// Wheel order is front left/right, then rear left/right. Fit a support
// plane to the contact patches. The residual is diagonal suspension travel.
export function support(ground,position,yaw,track,axle,radius,out,turn=0,tread=.118){
  const c=cos(yaw),s=sin(yaw),x=position.x,z=position.z;
  const fx=sin(yaw+turn),fz=cos(yaw+turn);
  const a=ground.height(x+track*c+axle*s,z-track*s+axle*c,radius,fx,fz,tread);
  const b=ground.height(x-track*c+axle*s,z+track*s+axle*c,radius,fx,fz,tread);
  const d=ground.height(x+track*c-axle*s,z-track*s-axle*c,radius,s,c,tread);
  const e=ground.height(x-track*c-axle*s,z+track*s-axle*c,radius,s,c,tread);
  out.y=(a+b+d+e)*.25;
  out.pitch=(d+e-a-b)/(4*axle);
  out.lean=(a+d-b-e)/(4*track);
  out.twist=(a-b-d+e)*.25;
  return out;
}
