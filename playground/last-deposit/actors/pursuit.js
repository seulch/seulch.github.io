import {dist,heading,inside,limits,offset} from '../map.js';
import {footHit} from '../street-physics.js';

// Check the actual mirrors and both cars when a patrol stops in traffic.
// If the entire perimeter is occupied, wait inside for a clear landing.
export function patrolExit(car,life){
  const {cars,props,p,crew,walkers,cops}=life;
  for(const [along,side] of [[-.22,1.55],[-.22,-1.55],[-.56,1.5],[-.56,-1.5]]){
    const q=offset(car,car.yaw,along,side);
    if(q.x<limits.x1+.35||q.x>limits.x2-.35||q.z<limits.z1+.35||q.z>limits.z2-.35||
      inside(q.x,q.z,.35)||footHit(q.x,q.z,.35,cars,props)||dist(q,p)<.79)continue;
    const nearby=w=>w.hp>0&&dist(w,q)<.77;
    if(crew.some(w=>w.active&&nearby(w))||walkers.some(nearby)||
      cops.some(c=>c.active&&c.foot&&nearby(c.officer))||life.guards?.some(w=>w.active&&nearby(w)))continue;
    return q;
  }
}

// A stopped van, its neighbor and a planter can be a single obstruction.
// Search for a route only when the way ahead is blocked. Leave 3.6 m
// to back out of a gap and look up to 9.9 m ahead to get past a row.
// Collapse the shortest grid paths into a few visible corners.
function localPath(a,b,blocked,clear){
  const dir=heading(a,b),step=.45,width=27,behind=8,half=13,origin=behind*width+half;
  const queue=[{x:a.x,z:a.z,index:origin,cost:0}],seen=new Uint8Array(width*31);
  seen[origin]=1;
  let best=queue[0],score=Infinity;
  for(let i=0;i<queue.length;i++){
    const p=queue[i],d=dist(p,b),cost=d+p.cost;
    if(cost<score){best=p;score=cost;}
    if(d<.34)break;
    for(const j of [p.index+width,p.index+1,p.index-1,p.index-width]){
      if(j<0||j>=seen.length||seen[j]||Math.abs(j%width-p.index%width)>1)continue;
      seen[j]=1;
      const q=offset(a,dir,(Math.floor(j/width)-behind)*step,(j%width-half)*step);
      if(blocked(q.x,q.z))continue;
      queue.push({...q,index:j,cost:p.cost+step*.29,from:p});
    }
  }
  const path=[];
  while(best.from){
    path.push({x:best.x,z:best.z});
    let prev=best.from;
    while(prev.from&&clear(best,prev.from))prev=prev.from;
    best=prev;
  }
  return path;
}

export function pursuitTarget(w,to,{cars,props,time}){
  const blocked=(x,z)=>footHit(x,z,.333,cars,props)||inside(x,z,.333);
  const clear=(a,b,max=Infinity)=>{
    const len=dist(a,b),n=Math.ceil(Math.min(max,len)/.22);
    for(let i=1;i<=n;i++){
      const t=Math.min(1,max/len)*i/n;
      if(blocked(a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t))return false;
    }
    return true;
  };
  let end=to;
  if(to.car){
    const c=to.car;
    const side=(w.x-c.x)*Math.cos(c.yaw)-(w.z-c.z)*Math.sin(c.yaw)>0?1:-1;
    for(const s of [side,-side]){
      const q=offset(c,c.yaw,-.18,s*1.56);
      if(!blocked(q.x,q.z)){end=q;break;}
    }
  }
  const path=w.detour;
  if(path&&time<w.until&&dist(w.destination,end)<2.5){
    while(path.length&&dist(w,path.at(-1))<.25)path.pop();
    if(path.length&&!blocked(path.at(-1).x,path.at(-1).z))return path.at(-1);
  }
  w.detour=null;
  if(time<w.probeAt)return end;
  w.probeAt=time+.13;
  if(clear(w,end,4.4))return end;
  w.detour=localPath(w,end,blocked,clear);
  w.destination={x:end.x,z:end.z};
  w.until=time+3.5;
  return w.detour.at(-1)||end;
}
