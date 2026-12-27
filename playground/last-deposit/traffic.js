// Road coordinates follow the driver. Positive lateral offsets point left.
import * as world from './map.js';
import {streetPlan} from './street-obstacles.js';
import {fits,near,resetDynamics} from './street-physics.js';

const {roads,places,offset,dist,clamp,delta}=world;
const {abs,sin,cos,min,max,round,floor,PI,sqrt}=Math;
const corridors=new Map();
for(const r of roads){
  if(!r.oneway||r.width<9||!r.name)continue;
  if(!corridors.has(r.name))corridors.set(r.name,[]);
  corridors.get(r.name).push(r);
}

// Measure the opposite centerline along the local road normal. OSM ways are
// split at different points on each side so the two ends can differ in width.
function separation(r,z){
  const p=offset(r.a,r.yaw,z),s=sin(r.yaw),c=cos(r.yaw);
  let nearest=Infinity,score=Infinity;
  for(const q of corridors.get(r.name)||[]){
    const dot=cos(q.yaw-r.yaw);
    if(dot>-.935)continue;
    const dx=q.a.x-p.x,dz=q.a.z-p.z;
    const t=-(dx*s+dz*c)/dot;
    const overrun=max(-t,t-q.len,0);
    if(overrun>13)continue;
    const x=dx*c-dz*s+t*sin(q.yaw-r.yaw);
    if(x<3||x>32||x+overrun*2>score)continue;
    score=x+overrun*2;nearest=x;
  }
  return nearest;
}

const plans=new WeakMap();
export function roadLanes(r){
  if(plans.has(r))return plans.get(r);
  const outer=.26-r.width/2;
  const paired=r.oneway&&r.width>=9&&corridors.has(r.name);
  const bus=paired&&r.name==='강남대로'&&r.width>=13;
  const busWidth=bus?3.53:0;
  const sep0=paired?separation(r,0):Infinity,sep1=paired?separation(r,r.len):Infinity;
  const inner=d=>min(-outer,max(.75,d*.5-(bus?1.23:.54)));
  const u=inner(sep0),v=inner(sep1);
  const left=z=>u+(v-u)*z/r.len;
  const edge=paired&&roads[r.id]!==r?inner(separation(roads[r.id],roads[r.id].len*.5)):(u+v)*.5;
  const count=max(1,round(r.oneway?(edge-outer-busWidth)/3.48:-outer/3.43));
  const lane=(index,z)=>outer+(r.oneway?left(z)-outer-busWidth:-outer)*index/count;
  const shape={outer,paired,bus,busWidth,sep0,sep1,left,count,lane};
  plans.set(r,shape);
  return shape;
}

// Both carriageways can end on different OSM nodes at a single intersection.
// Give their signal heads a common clock and offset adjacent junctions by
// travel time at urban road speed, with a short all-red clearance interval.
const stops=new Map();
let signalsReady=false;
function makeSignals(){
  if(signalsReady)return;
  signalsReady=true;
  const junctions=[],crossings=[];
  for(const tile of streetPlan(world).sectors.values())for(const q of tile.roads){
    const r=roads[q.piece.id];
    for(const dir of [1,-1]){
      if(dir<0?r.oneway||!q.startCross:!q.endCross)continue;
      const at=dir>0?r.b:r.a;
      const light=(dir>0?q.endSignal:q.startSignal)!=null;
      const line=(dir>0?q.finish:q.begin)+4.96;
      crossings.push({r,dir,at,line,light});
      if(light&&!junctions.some(x=>dist(x,at)<41))junctions.push(at);
    }
  }
  for(const {r,dir,at,line,light} of crossings){
    const hub=junctions.find(x=>dist(x,at)<41);
    if(!hub||!light&&dist(hub,at)>27)continue;
    const ew=abs(sin(r.yaw))>.69;
    const shift=(hub.x*1.21+hub.z*.425)/13.4;
    const phase=((ew?0:16)-shift%32+32)%32;
    stops.set(r.id*2+(dir<0),{line,phase});
  }
}
export function signalFor(r,dir){
  makeSignals();
  return stops.get(r.id*2+(dir<0));
}
export function signalState(time,phase){
  const t=(time+phase)%32;
  return t<12.9?3:t<15.1?1:0;
}
// Lenses are part of the street batch. Negative red marks only those
// vertices, with lens index in green and the junction offset in blue.
export const signalVertex=`
  if(color.r<-.5){
    float t=mod(clock+color.b,32.);
    float lit=t<12.9?3.:t<15.1?1.:0.;
    tint=abs(lit-color.g)<.25?
      (lit>2.?vec3(.065,2.45,1.12):lit>.5?vec3(2.96,.99,.04):vec3(2.71,.087,.037)):
      vec3(.012,.023,.021);
  }
`;

const index=new Map(),cell=(x,z)=>floor(x/96)*4096+floor(z/96);
for(const r of roads){
  if(r.len<12||r.width<5.3||r.kind==='service')continue;
  const n=Math.ceil(r.len/70);
  for(let k=0;k<n;k++){
    const p=offset(r.a,r.yaw,(k+.5)*r.len/n),key=cell(p.x,p.z);
    if(!index.has(key))index.set(key,new Set());
    index.get(key).add(r);
  }
}

function stripe(r,lane,z){return roadLanes(r).lane(lane+.5,z);}
function along(c,p){return (p.x-c.x)*sin(c.yaw)+(p.z-c.z)*cos(c.yaw);}
function install(c,r,dir,lane){
  c.edge=r;c.dir=dir;c.end=dir>0?r.b:r.a;c.bearing=r.yaw+(dir<0?PI:0);
  c.track=clamp(lane,0,roadLanes(r).count-1);
  c.lane=-stripe(r,c.track,dir>0?r.len:0);
  c.goal=offset(c.end,c.bearing,0,-c.lane);
  c.signal=signalFor(r,dir);c.committed=false;c.next=null;
}

function choose(c){
  const node=c.end;
  let best,score=Infinity;
  const lanes=roadLanes(c.edge).count;
  for(const r of node.links){
    if(r===c.edge||r.oneway&&r.a!==node||r.width<4.8)continue;
    const dir=r.a===node?1:-1,bearing=r.yaw+(dir<0?PI:0);
    const turn=delta(c.bearing,bearing);
    if(abs(turn)>2.05)continue;
    // Keep through traffic on the arterial, with occasional turns from
    // its outside lanes. A lane number never jumps across the median.
    const allowed=turn<0?c.track===0:c.track===lanes-1;
    const exit=allowed&&abs(turn)>.73&&r.width>=7&&
      (node.id*17+c.serial*23)%11===0;
    const cost=abs(turn)+(r.name===c.edge.name?-.48:0)+(r.kind==='service'?1.6:0)
      +(abs(turn)>.73&&!allowed?2:0)-(exit?2.65:0);
    if(cost>=score)continue;
    const count=roadLanes(r).count;
    let lane=turn<0?0:count-1;
    if(abs(turn)<=.73){
      let error=Infinity;
      for(let i=0;i<count;i++){
        const d=abs(stripe(r,i,dir>0?0:r.len)+c.lane*cos(turn));
        if(d<error){lane=i;error=d;}
      }
    }
    const x=stripe(r,lane,dir>0?0:r.len);
    // Intersection of the two offset lane center lines. The driver
    // approaches a side road's actual mouth, not the center of its median.
    const corner=abs(turn)>.5?clamp((-c.lane*cos(turn)-x)/sin(turn),-14,14):0;
    best={r,dir,lane,bearing,turn,corner};score=cost;
  }
  return best;
}

function sampleRoads(p,rand){
  const local=new Set(),origin=cell(p.x,p.z),options=[];
  for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++){
    const items=index.get(origin+4096*i+j);
    if(items)for(const r of items)local.add(r);
  }
  for(const r of local){
    const major=r.width>=9;
    const lanes=roadLanes(r).count;
    for(const dir of r.oneway?[1]:[1,-1]){
      const yaw=r.yaw+(dir<0?PI:0);
      const start=dir>0?r.a:r.b;
      const sig=signalFor(r,dir);
      const stop=sig?sig.line+3.15:6;
      for(let k=0;k<lanes;k++){
        const step=major?12.8:18.5;
        for(let s=r.len-stop-rand()*step;s>=5;s-=step*(.88+rand()*.47)){
          const x=stripe(r,k,dir>0?s:r.len-s);
          const q=offset(start,yaw,s,x);
          if(dist(q,p)>225)continue;
          options.push({...q,yaw,r,dir,k,sig,stop:r.len-s-stop,
            weight:(major?1:r.width>=7?.46:.19)*(.4+rand()*.6)});
        }
      }
    }
  }
  return options;
}

const budget=[23,34,40],spawnRadius=[108,147,173],retireRadius=[124,164,187];
export class TrafficFlow{
  constructor(){
    this.rand=world.rng(592031);
    this.frame=0;this.quality=1;this.pool=[];
  }
  allocate(life,quality){
    this.retry=null;this.cursor=0;
    this.quality=quality;
    const size=budget[quality];
    for(const c of this.pool){
      if(c.task!=='traffic')continue;
      if(c.serial>=size){c.active=false;c.pending=true;c.model.visible=false;}
    }
    this.limit=size;
  }
  place(life,c,initial){
    if(c.serial>=this.limit)return false;
    const {p,cars}=life;
    if(!this.anchor||dist(this.anchor,p)>32){
      this.anchor={x:p.x,z:p.z};
      this.options=sampleRoads(p,this.rand);
    }
    const rand=this.rand,opening=!life.s.free&&!life.s.chapter&&!life.s.step;
    const nearGarage=dist(p,places.garage)<48;
    let best=0,choice=null;
    const radius=spawnRadius[this.quality];
    const sn=sin(p.yaw),cs=cos(p.yaw);
    const start=floor(rand()*this.options.length);
    const slots=this.options;
    for(let i=0;i<slots.length;i++){
      const q=slots[(start+i)%slots.length],dx=q.x-p.x,dz=q.z-p.z;
      const d2=dx*dx+dz*dz;
      if(d2>radius*radius||d2<12*12)continue;
      // A save can face across several moving lanes. Keep both the resume
      // position and the first few meters of forward/reverse travel clear
      // of cars that would sweep past during the first two seconds. This is
      // only a placement check. All cars remain solid from the first tick.
      if(initial&&life.time<2.25&&d2<58*58){
        if(d2<36*36)continue;
        const t=clamp(-dx*sin(q.yaw)-dz*cos(q.yaw),0,35);
        const fx=dx+sin(q.yaw)*t,fz=dz+cos(q.yaw)*t;
        const along=fx*sn+fz*cs,side=fx*cs-fz*sn;
        if(abs(side)<8&&along>-14&&along<22)continue;
      }
      const front=dx*sn+dz*cs;
      const lateral=abs(dx*cs-dz*sn);
      if(!initial&&d2<(front>0?radius*.75:62)**2)continue;
      if(nearGarage&&d2<(opening?53:42)**2||opening&&dist(q,places.garage)<43)continue;
      if(front>0&&front<31&&lateral<3.2)continue;
      const forward=front>0&&lateral<front*.56+5;
      const inbound=dx*sin(q.yaw)+dz*cos(q.yaw)<0;
      const weight=q.weight*(.35+rand()*.65)*(forward?1.22:1)*(d2<85*85?1.13:1)*
        (initial?1:inbound?1.6:.61);
      if(weight<=best)continue;
      if(cars.some(o=>{
        if(o===c||!o.active||abs(o.x-q.x)>13||abs(o.z-q.z)>13)return false;
        const dx=o.x-q.x,dz=o.z-q.z,s=sin(q.yaw),f=cos(q.yaw);
        return abs(dx*f-dz*s)<2.55&&abs(dx*s+dz*f)<(initial?10.5:12.8);
      }))continue;
      if(!fits({x:q.x,z:q.z,yaw:q.yaw,type:c.type},cars,c))continue;
      choice=q;best=weight;
    }
    if(!choice){c.active=false;c.model.visible=false;c.pending=true;return false;}
    const q=choice;
    install(c,q.r,q.dir,q.k);
    resetDynamics(c);life.repair(c);
    c.x=q.x;c.z=q.z;c.yaw=q.yaw;
    c.cruise=(q.r.width>=9?10.6:6.6)+rand()*(q.r.width>=9?3.5:2.1);
    const wait=q.sig&&signalState(life.time,q.sig.phase)!==3;
    c.speed=wait?min(c.cruise,sqrt(max(0,5.2*q.stop))):c.cruise*(.83+rand()*.17);
    c.steer=c.stuck=c.blocked=c.cool=c.changed=0;c.fixed=undefined;
    c.brake=c.speed<.5;c.active=true;c.pending=false;
    return true;
  }
  refresh(life,initial=false){
    const p=life.p;
    const warp=initial||!this.last||dist(this.last,p)>85;
    // The player can strafe while looking elsewhere. Use resolved motion
    // instead of inferring the crossing direction from the camera or pose.
    const dt=life.time-this.sampleTime;
    const walking=!warp&&!p.car&&dt>0&&dt<.15;
    this.footX=walking?clamp((p.x-this.last.x)/dt,-9,9):0;
    this.footZ=walking?clamp((p.z-this.last.z)/dt,-9,9):0;
    this.sampleTime=life.time;
    this.last??={};this.last.x=p.x;this.last.z=p.z;
    if(warp){
      this.cursor=0;this.retry=null;
      for(const c of this.pool)if(c.task==='traffic')c.active=false;
    }
    // In a park, every traffic slot can fail the same search. A blocked
    // road may clear with time, but an empty radius needs player movement.
    const pause=this.retry;
    const waiting=pause&&life.time<pause.until&&dist(pause,p)<3&&
      (pause.empty||abs(delta(pause.yaw,p.yaw))<.22);
    const start=this.cursor,range=retireRadius[this.quality];
    let tried=0,added=0;
    for(let i=0;i<this.pool.length;i++){
      const slot=(start+i)%this.pool.length,c=this.pool[slot];
      if(c.serial>=this.limit||c.task!=='traffic')continue;
      if(!warp&&(c.active?dist(c,p)<range:!c.pending))continue;
      if(waiting||!warp&&tried>=2){
        // Still retire distant cars even when the spawn budget is blocked.
        if(c.active){c.active=c.model.visible=false;c.pending=true;}
        continue;
      }
      // Advance on failure too. A van that cannot fit a narrow side street
      // must not prevent the smaller vehicles behind it from being tried.
      this.cursor=(slot+1)%this.pool.length;
      tried++;
      if(this.place(life,c,warp))added++;
    }
    if(tried){
      this.retry=null;
      if(!added){
        const radius=spawnRadius[this.quality];
        const empty=!this.options.some(q=>dist(q,p)<=radius);
        this.retry={x:p.x,z:p.z,yaw:p.yaw,empty,until:empty?Infinity:life.time+.36};
      }
    }
  }
}

// A physical stop line is measured from the near side of the zebra. Leave
// the front plate behind it, not the center of the chassis.
function stopFor(c,remaining,time){
  const q=c.signal;
  if(!q||c.committed)return Infinity;
  const gap=remaining-q.line-(c.type==='van'?3.17:2.98);
  if(gap<-.54){c.committed=true;return Infinity;}
  const state=signalState(time,q.phase);
  if(state===3)return Infinity;
  if(state===1&&c.speed>2&&c.speed*c.speed>8*max(0,gap)){
    c.committed=true;return Infinity;
  }
  return max(0,gap);
}
function safePace(gap,rate=3.35){
  return gap<.12?0:min(gap*1.62,sqrt(2*rate*gap));
}

// Probe the actual street colliders, not a second low-resolution map.
// Workers are staggered; a driver moving at 50 km/h advances less than
// three meters between checks even at the mobile update rate.
function obstruction(c,tx,tz){
  for(let step=3.2;step<21;step+=1.65){
    const x=c.x+tx*step,z=c.z+tz*step;
    for(const q of near(x,z)){
      if(q.motion?.hit&&!q.motion.hit.pinned)continue;
      const dx=x-q.x,dz=z-q.z;
      if(abs(dx)>q.dx+1.13||abs(dz)>q.dz+1.13)continue;
      if(q.r?dx*dx+dz*dz<(q.r+1.16)**2:
        abs(dx*q.c-dz*q.s)<q.W+1.05&&abs(dx*q.s+dz*q.c)<q.L+1.05)return step;
    }
  }
  return Infinity;
}

// Positive direction is the median, negative the curb. Check the whole
// adjacent slot, including a faster car arriving from behind.
function change(c,cars,side,s,f){
  const k=c.track+side;
  if(k<0||k>=roadLanes(c.edge).count)return false;
  const stripeX=stripe(c.edge,k,c.edge.len*.5);
  const across=(c.edge.a.x-c.x)*f-(c.edge.a.z-c.z)*s+stripeX;
  for(const o of cars){
    if(!o.active||o===c)continue;
    const x=o.x-c.x,z=o.z-c.z;
    if(abs(x*f-z*s-across)>2.55)continue;
    const forward=x*s+z*f;
    if(forward>-max(8,o.speed*1.15)&&forward<max(12,c.speed*1.4))return false;
  }
  install(c,c.edge,c.dir,k);c.changed=3.7;c.fixed=Infinity;
  return true;
}

export function driveTraffic(c,life,dt,steer){
  const {p,cars,time}=life;
  c.changed=max(0,c.changed-dt);
  c.cool=max(0,c.cool-dt);
  let remaining,turn=0;
  for(let i=0;i<4;i++){
    remaining=(c.end.x-c.x)*sin(c.bearing)+(c.end.z-c.z)*cos(c.bearing);
    if(remaining>39)break;
    c.next??=choose(c);
    if(!c.next)break;
    const next=c.next;
    turn=abs(next.turn);
    if(remaining+next.corner>min(5.2,2.35+c.speed*.18))break;
    install(c,next.r,next.dir,next.lane);
    turn=0;
  }
  const edge=c.edge,s=sin(c.bearing),f=cos(c.bearing);
  const stop=stopFor(c,remaining,time);
  const straight=turn<.52,laneRoom=remaining>20&&roadLanes(edge).count>1;
  const plus=sin(c.yaw),ahead=cos(c.yaw);
  let goal=min(c.cruise,edge.width>=9?15:8.5);
  let gap=stop,block=false,emergency=false,urgent=false;
  if(!c.next&&remaining<22)gap=min(gap,remaining-3);
  else if(!straight)goal=min(goal,5.15+max(0,remaining-6)*.34);
  if(c.cool>0)goal=0;
  if(!life.s.free&&!life.s.chapter&&!life.s.step&&dist(p,places.garage)<48&&dist(c,places.garage)<48&&along(c,places.garage)>0)goal=0;

  if((life.flow.frame+c.serial)%6===0||c.fixed===undefined){
    c.fixed=obstruction(c,plus,ahead);
  }else c.fixed-=dt*c.speed;
  if(c.fixed<21){
    block=laneRoom&&c.fixed>6;
    gap=min(gap,c.fixed-3.28);
  }
  for(const o of cars){
    if(o===c||!o.active)continue;
    const x=o.x-c.x,z=o.z-c.z;
    if(abs(x)>36||abs(z)>36)continue;
    const forward=x*plus+z*ahead,side=x*ahead-z*plus;
    const police=o.task==='patrol'&&!o.foot&&o.speed>3;
    if(police&&forward<0&&forward>-29&&abs(side)<3&&cos(o.yaw-c.yaw)>.65){
      emergency=true;goal=min(goal,c.speed*.62);
    }
    if(forward<.1||forward>34)continue;
    const aligned=cos(o.yaw-c.yaw);
    const merging=c.edge===o.edge&&c.dir===o.dir&&c.track===o.track;
    // A lane change can turn the nose past a stopped car before the rear
    // axle has cleared it. Keep the original lane in the driver's checks.
    const crossing=abs(sin(o.yaw-c.yaw)),width=1.16+abs(aligned)+crossing*2.52;
    const passing=c.changed>0&&abs(x*f-z*s)<2.2&&abs(o.speed)<2;
    if(merging&&abs(side)<3.95||abs(side)<width||passing){
      const front=max(0,o.speed*aligned);
      const clearance=forward-(c.type==='van'?2.52:2.35)-(o.type==='van'?2.52:2.35)*abs(aligned)-crossing-1.96;
      if(c.speed>front&&clearance<(c.speed-front)*1.48)urgent=true;
      const following=front+max(-front,(clearance-front*.72)*.86);
      goal=min(goal,following,sqrt(front*front+max(0,clearance)*9));
      if(front<.5)gap=min(gap,clearance);
      if(laneRoom&&forward>7&&forward<24&&(o.task==='parked'||o===p.car&&front<1.2))block=true;
    }else if(abs(aligned)<.78&&abs(o.speed)>1.5){
      const cross=o.speed*sin(o.yaw-c.yaw);
      const t=-side/cross,where=forward+t*o.speed*aligned;
      if(t>0&&t<3.1&&where>0&&where<30&&abs(t-where/max(c.speed,2))<1.05&&
        (police||o===p.car||t<where/max(c.speed,2)||o.serial<c.serial))gap=min(gap,where-5.65);
    }
  }
  if(!p.car){
    const yieldTo=w=>{
      const x=w.x-c.x,z=w.z-c.z,d=x*plus+z*ahead;
      if(d>0&&d<27&&abs(x*ahead-z*plus)<1.78)gap=min(gap,d-4.85);
    };
    const x=p.x-c.x,z=p.z-c.z,d=x*plus+z*ahead,side=x*ahead-z*plus;
    if(d>0&&d<39&&abs(side)<15){
      const vx=life.flow.footX||0,vz=life.flow.footZ||0;
      const toward=vx*plus+vz*ahead,lateral=vx*ahead-vz*plus;
      const relative=max(2,c.speed-toward);
      const arrival=max(0,(d-2.5)/relative);
      // Overlap the pedestrian's time in the lane with the interval
      // in which the car would occupy it, including both bumpers.
      const crossing=side*lateral<0&&abs(lateral)>.12&&
        (abs(side)-1.91)/abs(lateral)<min(2.35,(d+2.9)/relative+.32)&&
        (abs(side)+1.91)/abs(lateral)>arrival-.23;
      if(crossing||abs(side)<1.81){
        const room=d-4.9+min(0,toward)*min(1.2,arrival);
        gap=min(gap,room);
        if(c.speed*c.speed>10*room)urgent=true;
      }
    }
    for(const w of life.crew)if(w.active)yieldTo(w);
  }
  for(const w of life.walkers||[]){
    const x=w.x-c.x,z=w.z-c.z;
    if(abs(x)>23||abs(z)>23)continue;
    const d=x*plus+z*ahead,side=x*ahead-z*plus;
    if(d<0||d>22||abs(side)>3.6)continue;
    const lead=w.speed*sin(w.yaw-c.yaw)*min(.85,d/max(3,c.speed));
    if(abs(side)<1.48||abs(side+lead)<1.36)gap=min(gap,d-4.27);
  }
  if((block||emergency)&&laneRoom&&!c.changed&&stop>19){
    const side=emergency?-1:1;
    if(!change(c,cars,side,s,f))change(c,cars,-side,s,f);
  }
  goal=min(goal,safePace(gap));
  if(goal<.16)goal=0;
  const braking=goal<c.speed-.18;
  const accel=c.rejoin>0?6.1-c.rejoin*2.4:2.32+(c.serial%7)*.17;
  const decel=urgent||gap<4?11.6:gap<11?7.6:5.6;
  c.speed+=clamp(goal-c.speed,-decel*dt,accel*dt);
  c.brake=braking||c.speed<.35&&goal===0;
  c.rejoin=max(0,c.rejoin-dt);
  const look=clamp(5.6+c.speed*.42,6.8,13.1);
  const across=(c.end.x-c.x)*f-(c.end.z-c.z)*s+
    stripe(edge,c.track,clamp(c.dir>0?edge.len-remaining+look:remaining-look,0,edge.len));
  const target=c.bearing+clamp(Math.atan2(across,look),-.84,.84);
  const turnRate=steer(c,delta(c.yaw,target)*.62,dt);
  const result=life.moveCar(c,dt,turnRate);
  if(result.event||result.blocked){c.brake=true;c.cool=max(c.cool,.34);}
  c.stuck=c.speed<.28&&stop===Infinity?c.stuck+dt:0;
  if(c.stuck>14&&dist(c,p)>(along(p,c)<0?69:[85,116,143][life.flow.quality]))
    life.flow.place(life,c,false);
}
