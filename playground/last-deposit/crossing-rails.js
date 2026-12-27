import {bodyHit,collider,streetIndex} from './collision.js';

// A small number of short pedestrian guardrails alongside wide streets.
// Local +Z follows the pavement. Both the frame and its curb-side posts
// fit the collision volume, with openings before each dropped crossing.
const span=1.96,post=.134,top=1.041;
export function crossingRails(world,plan){
  const {offset,dist,places,inside,road,inWater,limits}=world;
  const destinations=Object.values(places);
  const fixed=streetIndex(plan.obstacles);
  const installed=[];
  const within=p=>p.x>=limits.x1+.5&&p.x<=limits.x2-.5&&p.z>=limits.z1+.5&&p.z<=limits.z2-.5;
  function fits(q){
    if(destinations.some(t=>dist(t,q)<21||dist(t.parking,q)<14))return false;
    const bound=collider({...q,...offset(q,q.yaw,0,q.side*.33),w:q.w+2.47,l:q.l+2.32});
    for(const b of installed)if(Math.abs(q.x-b.x)<12&&Math.abs(q.z-b.z)<12&&bodyHit(bound,b))return false;
    // Check the unobstructed through path behind the whole fence, not
    // just the anchor points. Never place a run between two motor lanes.
    for(let step=-5;step<=5;step++){
      const along=step*(q.l+1.74)*.1;
      const a=offset(q,q.yaw,along),b=offset(q,q.yaw,along,q.side*1.11);
      if(!within(a)||!within(b)||road(a)||road(b)||inWater(a.x,a.z)||inside(b.x,b.z,1.14))return false;
      for(const o of fixed(a.x,a.z))if(bodyHit(bound,o))return false;
    }
    return true;
  }
  for(const tile of plan.sectors.values())for(const layout of tile.roads){
    const r=layout.piece;
    if(r.width<9.7||!r.name||!['primary','secondary'].includes(r.kind))continue;
    const clear=r.len-layout.begin-layout.finish;
    if(clear<23.8)continue;
    for(const dir of [1,-1]){
      const atStart=dir>0;
      if(!(atStart?layout.startCross:layout.endCross))continue;
      const anchor=atStart?layout.begin:r.len-layout.finish;
      const side=r.oneway?-1:dir;
      // Try shorter spans on narrow verges. Keep at least 1.3 metres
      // between any end post and an opening onto a zebra crossing.
      let placed=false;
      for(const n of [3,2])for(const shift of [6.9,9.6,12.4,15.25]){
        if(placed||shift+span*n>clear-6.9)continue;
        const t=anchor+dir*(shift+span*n*.5);
        const pt=offset(r.a,r.yaw,t,side*(r.width*.5+.493));
        const q={...pt,yaw:r.yaw,side,n,w:post,l:n*span+post,h:top,kind:'rail'};
        if(!fits(q))continue;
        (tile.rails??=[]).push(q);plan.obstacles.push(q);
        installed.push(collider(q));placed=true;
      }
    }
  }
}

export function drawRail(b,q){
  const graphite='#38414a',stainless='#95a1a6',rubber='#21282b',paint='#6b777e';
  b.origin(q,q.yaw);
  const length=q.l-post;
  // Brushed steel cap, shaded return and a lighter line along the rolled lip.
  // Subdivide at each half panel. Skip the concealed end faces between
  // sections so the cap can crease without detached seams or extra draws.
  for(let k=0;k<q.n*2;k++){
    const w=span*.5,z=(k+.5)*w-length*.5;
    for(const s of [-1,1]){
      b.face(.054*s,z,.926,w,.072,0,-s,graphite);
      b.face(.0305*s,z,.316,w,.052,0,-s,'#414c51');
      b.face(.0545*s,z,.98,w,.009,0,-s,'#9ba2a3');
      b.face(.0545*s,z,.938,w,.012,0,-s,'#131c1e');
    }
    b.quad([-.054,.998,z+w/2],[.054,.998,z+w/2],[.054,.998,z-w/2],[-.054,.998,z-w/2],stainless);
    b.quad([-.0305,.368,z+w/2],[.0305,.368,z+w/2],[.0305,.368,z-w/2],[-.0305,.368,z-w/2],paint);
  }
  for(let k=0;k<=q.n;k++){
    const z=k*span-length*.5;
    b.box(0,.061,z,post,.104,post,rubber,paint);
    b.box(0,.165,z,.1,.84,.106,graphite,paint);
    b.box(0,1.002,z,.12,top-1.002,.117,'#616e74',stainless);
    // Reflective yellow cuff and lower black retaining ring.
    b.box(0,.768,z,.106,.09,.112,'#e6ab34','#a27729');
    b.box(0,.743,z,.107,.02,.113,rubber);
    if(!k)continue;
    const center=z-span*.5;
    for(let i=-3;i<=3;i++)b.box(0,.368,center+.231*i,.032,.56,.025,paint);
    for(const s of [-1,1]){
      b.face(.052*s,z,.19,.061,.51,0,1,'#556266');
      b.face(.056*s,z,.782,.057,.064,0,1,'#ffdc71');
      // A central dark enamel insert with a folded stainless chevron.
      b.face(.021*s,center,.468,.346,.248,0,1,graphite);
      for(const a of [-1,1]){
        const x=.023*s;
        b.quad([x,.63,center],[x,.57,center+a*.11],[x,.542,center+a*.11],[x,.6,center],'#aab8b7');
      }
    }
  }
}

// Fixed shoes carry the collision load. The thin panels between them buckle
// and spring back around a permanent crease. Keep damage local to a session,
// even if the street mesh streams out and is rebuilt on the way home.
export function railDamage(){
  const bound=new Map(),damage=new Map(),moving=new Set();
  const {abs,min,max,sin,cos,exp,floor}=Math;
  function shape(q,d,spring){
    const b=bound.get(q);
    if(!b)return;
    const {start,end,position,color}=b;
    b.rest??=position.array.slice(start,end);
    b.finish??=color.array.slice(start,end);
    const c=cos(q.yaw),s=sin(q.yaw);
    for(let i=start,j=0;i<end;i+=3,j+=3){
      const x=b.rest[j],y=b.rest[j+1],z=b.rest[j+2];
      if(y<=.165)continue;
      const u=max(0,min(q.n*2,((x-q.x)*s+(z-q.z)*c)/(.5*span)+q.n));
      const k=min(q.n*2-1,floor(u)),t=u-k;
      const dent=(1-t)*d.depth[k]+t*d.depth[k+1];
      const flex=(1-t)*d.impulse[k]+t*d.impulse[k+1];
      const up=(y-.165)/.88;
      const shift=up*(dent*.046+flex*spring*.051);
      position.array[i]=x+c*shift;position.array[i+2]=z-s*shift;
      position.array[i+1]=y-up*(abs(dent)*.31+.092*abs(flex)*spring);
      if(!d.repaint)continue;
      const wear=abs(dent)*min(1,up*1.42);
      for(let h=0;h<3;h++)color.array[i+h]=b.finish[j+h]*(1-.79*wear)+(y>.83?.027:.13)*wear;
    }
    position.addUpdateRange(start,end-start);position.needsUpdate=true;
    if(d.repaint){color.addUpdateRange(start,end-start);color.needsUpdate=true;d.repaint=false;}
  }
  function hit(e){
    const load=min(e.loss,e.approach);
    if(load<2.3)return;
    for(const q of bound.keys()){
      const x=e.x-q.x,z=e.z-q.z,c=cos(q.yaw),s=sin(q.yaw);
      const along=x*s+z*c;
      if(abs(x*c-z*s)>.31||abs(along)>q.l*.5+.19)continue;
      const count=q.n*2+1;
      const d=damage.get(q)||{depth:new Float32Array(count),impulse:new Float32Array(count)};
      if(d.age<.26&&load<=d.load)return;
      const sign=e.nx*c-e.nz*s>0?-1:1;
      const force=sign*min(1,(load-2.3)/12),crush=sign*max(0,min(1,(load-5)/14));
      for(let k=0;k<count;k++){
        const delta=((k-q.n)*.5*span-along)/1.11,w=exp(-delta*delta);
        d.impulse[k]=force*w;
        if(abs(crush*w)>abs(d.depth[k]))d.depth[k]=crush*w;
      }
      d.load=load;d.age=0;d.start=null;d.repaint=true;
      damage.set(q,d);moving.add(q);
      return;
    }
  }
  return {hit,bind({rail,start,end},{position,color}){
    bound.set(rail,{position,color,start,end});
    const d=damage.get(rail);
    if(d){d.repaint=true;shape(rail,d,0);}
  },release(rails){
    for(const q of rails)bound.delete(q);
  },update(time){
    for(const q of moving){
      const d=damage.get(q);
      d.start??=time;
      const t=d.age=max(0,time-d.start);
      shape(q,d,t<.89?exp(-6.9*t)*sin(32*t):0);
      if(t>=.89)moving.delete(q);
    }
  }};
}
