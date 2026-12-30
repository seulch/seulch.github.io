// Low-frequency lane simulation beyond the active physics pool. A driver
// approaching the playable traffic radius can transfer their pose, speed
// and lane to a full car. No distant shape participates in local impacts.
import {roads,rng,dist,offset} from './map.js';
import {overlaps} from './collision.js';
import {install,through,roadLanes,signalFor,signalState,vehicleRange} from './traffic.js';
import {fits,spawnFits,resetDynamics} from './street-physics.js';
const {sin,cos,abs,floor,min,max,sqrt,PI}=Math;
const interval=.114;
function likeness(q,c){
  if(q.source===c)return 18;
  if(q.type!==c.type)return 0;
  const a=q.source.model?.userData?.finish?.paint,b=c.model?.userData?.finish?.paint;
  return 7+(a&&b?5/(1+6*(abs(a.r-b.r)+abs(a.g-b.g)+abs(a.b-b.b))):0);
}
const ranges=[238,336,416],limits=[52,108,156];
function reserved(life,q){
  const r=life.flow.reserved,l=q.path;
  if(!r||l.r!==r.edge||l.dir!==r.dir)return false;
  return (r.x-q.x)*l.s+(r.z-q.z)*l.c>0;
}
const size=100,hash=(x,z)=>floor(x/size)*4096+floor(z/size);
let sectors;
const lanes=new WeakMap();
const eligible=r=>r.width>=8.9&&r.kind!=='service'&&r.len>=4;

function corridor(r,dir,k){
  let table=lanes.get(r);
  if(!table)lanes.set(r,table=new Map());
  const key=(k+1)*dir;
  if(table.has(key))return table.get(key);
  const shape=roadLanes(r),yaw=r.yaw+(dir<0?PI:0),a=dir>0?r.a:r.b;
  const lane={r,dir,k,yaw,a,s:sin(yaw),c:cos(yaw),shape,light:signalFor(r,dir)};
  table.set(key,lane);
  return lane;
}

function onward(l){
  if(l.next!==undefined)return l.next;
  const node=l.dir>0?l.r.b:l.r.a;
  let best=.907,next=null;
  for(const r of node.links){
    if(r===l.r||!eligible(r))continue;
    const dir=r.a===node?1:-1;
    if(dir<0&&r.oneway)continue;
    const score=cos(r.yaw-l.yaw)*dir+(l.r.name&&r.name===l.r.name?.055:0);
    if(score<=best)continue;
    const k=min(l.k,roadLanes(r).count-1);
    best=score;next=corridor(r,dir,k);
  }
  return l.next=next;
}

function center(l,t){
  return l.shape.lane(l.k+.5,l.dir>0?t:l.r.len-t);
}
function point(q,l,t){
  const u=center(l,t),dx=q.bendX||0,dz=q.bendZ||0;
  const blend=max(0,1-t/min(l.r.len,23));
  q.x=l.a.x+t*l.s+u*l.c+dx*blend*blend;
  q.z=l.a.z+t*l.c-u*l.s+dz*blend*blend;
  q.yaw=l.yaw;
}
function sectorIndex(){
  if(sectors)return sectors;
  sectors=new Map();
  // Index the actual split OSM carriageways, including both halves of
  // roads whose centerline falls outside the current 100 metre tile.
  for(const r of roads){
    if(!eligible(r))continue;
    const n=Math.ceil(r.len/65);
    for(let i=0;i<n;i++){
      const q=offset(r.a,r.yaw,r.len*(i+.5)/n);
      const id=hash(q.x,q.z);
      if(!sectors.has(id))sectors.set(id,new Set());
      sectors.get(id).add(r);
    }
  }
  return sectors;
}
const cell=(x,z)=>floor(x/19)*4096+floor(z/19);
class Neighbours{
  cells=new Map();
  insert(q){
    const k=cell(q.x,q.z);
    let list=this.cells.get(k);
    if(!list)this.cells.set(k,list=[]);
    list.push(q);
  }
  // Forward extent includes the braking distance of a car running at
  // 14 m/s. Crossing traffic is restricted to the junction itself.
  clearance(q){
    const s=sin(q.yaw),c=cos(q.yaw);
    const k=cell(q.x+s*12,q.z+c*12);
    let speed=Infinity;
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      const list=this.cells.get(k+4096*i+j);
      if(!list)continue;
      for(const o of list){
        if(o===q)continue;
        const dx=o.x-q.x,dz=o.z-q.z;
        const along=dx*s+dz*c,side=abs(dx*c-dz*s);
        if(along< -6||along>30||side>3.65)continue;
        const alignment=cos(o.yaw-q.yaw);
        if(side>(abs(alignment)>.89?2.36:3.65))continue;
        if(abs(along)<5.94)return -1;
        if(along<0||alignment<.65&&along>10)continue;
        const front=max(0,o.speed*alignment);
        const gap=max(0,along-6.45);
        speed=min(speed,sqrt(front*front+gap*6.86),front+gap*1.5);
      }
    }
    return speed;
  }
}
function signalPace(q,time){
  const l=q.path,light=l.light;
  if(!light)return Infinity;
  const gap=l.r.len-q.t-light.line-3.15;
  if(gap<-.06||q.commit)return Infinity;
  const signal=signalState(time,light.phase);
  if(signal===3)return Infinity;
  if(signal===1&&q.speed*q.speed>7*gap&&q.speed>2){q.commit=true;return Infinity;}
  return min(max(0,gap)*1.83,sqrt(6.7*max(0,gap)));
}

export class DistantTraffic{
  cars=[];
  random=rng(769154);
  age=0;
  clock=0;
  promoted=0;
  tick(life,dt){
    const {p,flow}=life,tier=flow.quality;
    const teleport=!this.anchor||dist(this.anchor,p)>82||this.tier!==tier;
    if(teleport){
      this.tier=tier;this.cars.length=0;this.anchor={x:p.x,z:p.z};
      this.radius=ranges[tier];this.inner=vehicleRange[tier];
      this.age=this.clock=0;
    }
    if(!flow.pool.length){this.cars.length=0;return;}
    this.clock+=dt;
    if(!teleport&&this.clock<interval)return;
    // Preserve fractional time at 30, 60 and variable render rates.
    const step=teleport?0:interval;
    this.clock=teleport?0:min(interval,this.clock-step);
    this.age+=step;
    const neighbours=new Neighbours();
    for(const v of life.cars)if(v.active)neighbours.insert(v);
    for(const q of this.cars)neighbours.insert(q);
    for(let i=this.cars.length-1;i>=0;i--){
      const q=this.cars[i];
      const d=dist(p,q);
      if(d>this.radius+11||d<this.inner-26||!this.advance(q,life.time,step,neighbours)){
        this.cars.splice(i,1);continue;
      }
      q.distance=d;
    }
    // When the player catches a queue, free a distant slot in time to
    // keep the car visible all the way into the full collision simulation.
    if(!teleport)this.exchange(life);
    if(teleport||this.age>1.46||dist(this.anchor,p)>23){
      this.age=0;
      this.seed(life,neighbours,teleport);
      this.anchor.x=p.x;this.anchor.z=p.z;
    }
  }
  seed(life,neighbours,initial){
    const {p,flow}=life,range=this.radius;
    const index=sectorIndex(),local=new Set(),origin=hash(p.x,p.z);
    const extent=Math.ceil((range+44)/size);
    for(let i=-extent;i<=extent;i++)for(let j=-extent;j<=extent;j++){
      const list=index.get(origin+i*4096+j);
      if(list)for(const r of list)local.add(r);
    }
    const random=this.random,spots=[],limit=limits[this.tier];
    if(this.cars.length>=limit)return;
    for(const r of local){
      const count=roadLanes(r).count;
      for(let dir=1;dir>=-1;dir-=2){
        if(dir<0&&r.oneway)break;
        for(let k=0;k<count;k++){
          const path=corridor(r,dir,k);
          if(!through(r,dir)||!onward(path)&&r.len<68)continue;
          for(let t=6+random()*38;t<r.len-5;t+=32+random()*26){
            const u=center(path,t),dx=path.a.x+path.s*t+path.c*u-p.x,dz=path.a.z+path.c*t-path.s*u-p.z;
            const d2=dx*dx+dz*dz;
            if(d2<(this.inner+13)**2||d2>range*range)continue;
            if(!initial&&d2<min(range-54,this.inner+66)**2)continue;
            const weight=(r.name?1:.57)*(.34+.66*random())*(1-.36*d2/(range*range));
            spots.push({path,t,weight});
          }
        }
      }
    }
    spots.sort((a,b)=>b.weight-a.weight);
    for(const {path,t} of spots){
      if(this.cars.length>=limit)break;
      const source=flow.pool[floor(random()*flow.limit)];
      if(!source)continue;
      const cruise=10.45+3.81*random();
      const q={path,t,source,type:source.type,cruise,speed:cruise,age:initial?1:0};
      point(q,path,t);
      const pace=neighbours.clearance(q);
      if(pace<0||!fits(q)||reserved(life,q))continue;
      q.speed=min(pace,cruise,signalPace(q,life.time));
      q.brake=q.speed<1.5;q.distance=dist(q,p);
      q.oldX=q.x;q.oldZ=q.z;
      neighbours.insert(q);
      this.cars.push(q);
    }
  }
  advance(q,time,dt,neighbours){
    q.age+=dt;
    const pace=min(signalPace(q,time),neighbours.clearance(q));
    if(pace<0)return false;
    const old=q.speed;
    q.speed=min(pace,q.cruise,old+2.51*dt);
    q.brake=q.speed<1.7||q.speed<old-.052;
    q.oldX=q.x;q.oldZ=q.z;
    if(!q.speed)return true;
    let path=q.path,step=q.speed*dt;
    if(step+q.t>=path.r.len){
      const next=onward(path);
      if(!next)return false;
      // The lane width may change across a junction. Join the two ends
      // in world space and ease back onto the new lane over the next bay.
      point(q,path,path.r.len);
      step-=path.r.len-q.t;
      const x=q.x,z=q.z;
      q.bendX=q.bendZ=q.t=0;
      q.path=path=next;q.commit=false;
      point(q,path,0);q.bendX=x-q.x;q.bendZ=z-q.z;
      if(q.bendX*q.bendX+q.bendZ*q.bendZ>18)return false;
    }
    q.t+=step;
    point(q,path,q.t);
    return fits(q);
  }
  get blend(){return min(1,this.clock/interval);}
  pose(q,type){
    const t=this.blend;
    return {x:q.oldX+(q.x-q.oldX)*t,z:q.oldZ+(q.z-q.oldZ)*t,yaw:q.yaw,type};
  }
  occupied(place){
    for(const q of this.cars){
      if(abs(q.x-place.x)>8||abs(q.z-place.z)>8)continue;
      if(overlaps(place,q)||overlaps(place,this.pose(q,q.type)))return true;
    }
    return false;
  }
  canTransfer(life,c,q){
    // Sweep the displayed and predicted positions. A downstream stopped car,
    // a running civilian or an object between samples must not be skipped.
    const pose=this.pose(q,c.type);
    if(!spawnFits(pose,life,c))return false;
    const n=Math.ceil(dist(pose,q)/.4),x=pose.x,z=pose.z;
    for(let i=1;i<=n;i++){
      pose.x=x+(q.x-x)*i/n;pose.z=z+(q.z-z)*i/n;
      if(!spawnFits(pose,life,c))return false;
    }
    return true;
  }
  exchange(life){
    const {p,flow}=life,inner=this.inner,s=sin(p.yaw),c=cos(p.yaw);
    let best=0,target;
    for(const q of this.cars){
      if(q.distance>inner+4||q.distance<inner-21||q.age<.61||q.t<3||q.t>q.path.r.len-6)continue;
      const x=q.x-p.x,z=q.z-p.z,face=x*s+z*c,cross=abs(x*c-z*s);
      if(face<0||cross>face*.49+8||reserved(life,q))continue;
      const closing=(p.speed||0)*face-q.speed*(x*q.path.s+z*q.path.c);
      if(closing<.22*inner||!through(q.path.r,q.path.dir)||!onward(q.path))continue;
      const score=inner+16-q.distance+closing/inner-.21*cross;
      if(score>best){best=score;target=q;}
    }
    if(!target)return;
    // Do not steal a visible, damaged, reserved, or stationary car. Only
    // replace a departing driver whose full model is already out of range.
    let choice;
    best=0;
    for(const v of flow.pool){
      if(v.task!=='traffic'||v.serial>=flow.limit||v.disabled||v.stranded||v.recover>0||v.collision||
         v.damage?.length||v===flow.reserved?.car||v===life.boarding?.car||v===p.car)continue;
      const x=v.x-p.x,z=v.z-p.z,d2=x*x+z*z;
      if(v.active&&(d2<inner*inner||v.speed<1||x*sin(v.yaw)+z*cos(v.yaw)<=0))continue;
      const score=(v.active?1:40)+likeness(target,v)-(x*s+z*c)*.013;
      if(score>best&&this.canTransfer(life,v,target)){best=score;choice=v;}
    }
    if(choice)this.transfer(life,choice,target);
  }
  outgoing(c,p){
    if(!c.active||c.task!=='traffic'||!c.edge||!eligible(c.edge)||!c.dir||c.speed<.5||
       c.recover||c.disabled||c.stranded||c.damage?.length||this.cars.length>=limits[this.tier]+8)return;
    const d=dist(c,p);
    if(d<=this.inner||d>this.radius||cos(c.yaw-c.bearing)<.991)return;
    const path=corridor(c.edge,c.dir,c.track);
    const t=(c.x-path.a.x)*path.s+(c.z-path.a.z)*path.c;
    if(t<=0||t>path.r.len)return;
    const q={path,t,source:c,type:c.type,cruise:c.cruise,speed:c.speed,age:1,brake:c.brake,distance:d};
    point(q,path,t);
    if(dist(q,c)>.55||!fits(q))return;
    q.oldX=c.x;q.oldZ=c.z;
    this.cars.push(q);
    return q;
  }
  promote(life,c,tier){
    if(tier!==this.tier||!this.cars.length)return false;
    const leaving=this.outgoing(c,life.p);
    const {p}=life,f=sin(p.yaw),g=cos(p.yaw),range=this.inner;
    let best=-Infinity,choice;
    for(const q of this.cars){
      const dx=q.x-p.x,dz=q.z-p.z,d2=dx*dx+dz*dz;
      if(q===leaving||d2>(range+15)**2||d2<(range-20)**2||q.age<.39)continue;
      if(q.t<3||q.t>q.path.r.len-5||!onward(q.path)||!through(q.path.r,q.path.dir)||reserved(life,q))continue;
      const ahead=dx*f+dz*g;
      const approaching=dx*q.path.s+dz*q.path.c<0;
      if(ahead<0&&!approaching)continue;
      const score=(ahead>0?8:0)+(approaching?10:0)+likeness(q,c)+range-sqrt(d2);
      if(score<=best||!this.canTransfer(life,c,q))continue;
      choice=q;best=score;
    }
    if(!choice)return false;
    return this.transfer(life,c,choice,true);
  }
  transfer(life,c,q,outgoing=false){
    if(!outgoing)this.outgoing(c,life.p);
    const {r,dir,k}=q.path;
    install(c,r,dir,k);
    c.seenNear=false;
    resetDynamics(c);life.repair(c);
    const {x,z}=this.pose(q,c.type);
    Object.assign(c,{x,z,yaw:q.yaw,speed:q.speed,cruise:q.cruise,brake:q.brake,
      steer:0,stuck:0,blocked:0,cool:0,changed:0,brakeHold:0,fixed:undefined,active:true,pending:false});
    c.committed=!!q.commit;
    this.cars.splice(this.cars.indexOf(q),1);
    this.promoted++;
    return true;
  }
}
