// Local steering for people sharing a sidewalk. The simulation uses metres,
// with +Z along the current heading and +X to the person's left.
import {clamp,blend,delta,heading,road,streetSamples,dist,clear} from '../map.js';
import {dimensions} from '../collision.js';
import {pedestrianLook} from './pedestrians.js';
import {walk,footHit} from '../street-physics.js';

const {abs,max,min,sin,cos,hypot,PI}=Math;

// The active list is shared with steering, traffic, weapons and shadows.
// Keep unplaced walkers in a separate queue so none of those systems see
// a stale location. A failed search pauses the whole queue, not just one slot.
export class WalkerPool {
  constructor(){
    this.waiting=[];this.credit=3;this.retry=0;this.fresh=0;
  }
  park(w){
    w.active=w.model.visible=w.shadow.visible=false;
    this.waiting.push(w);
  }
  seed(life,w){
    if(this.waiting.length<3&&life.recycle(w,true,true))life.walkers.push(w);
    else this.park(w);
  }
  update(life,dt){
    const {p,walkers}=life;
    const warp=this.x!==undefined&&hypot(p.x-this.x,p.z-this.z)>85;
    this.x=p.x;this.z=p.z;
    for(let i=walkers.length-1;i>=0;i--){
      const w=walkers[i],d=dist(w,p),behind=(w.x-p.x)*sin(p.yaw)+(w.z-p.z)*cos(p.yaw)<0;
      const retire=w.hp<=0?(w.dead+=dt)>13||d>72:d>100||w.slot<14&&d>59&&behind;
      if(retire){walkers.splice(i,1);this.park(w);}
    }
    if(!this.waiting.length)return;
    if(warp){
      this.retry=0;this.fresh=.8;
      this.waiting.sort((a,b)=>a.slot-b.slot);
    }
    this.fresh=max(0,this.fresh-dt);
    this.credit=min(3,this.credit+dt*48);
    this.retry-=dt;
    if(this.retry>0&&hypot(p.x-this.missX,p.z-this.missZ)<14)return;
    while(this.credit>=1&&this.waiting.length){
      this.credit--;
      const w=this.waiting.shift();
      if(life.recycle(w,true,this.fresh>0)){
        walkers.push(w);this.retry=0;
      }else{
        this.park(w);
        this.missX=p.x;this.missZ=p.z;this.retry=.38;
        break;
      }
    }
  }
}

// Index fallback points once. A candidate must lie within 98 metres of
// the player after its curb offset, so only neighbouring cells can qualify.
const cells=new Map(),cell=x=>Math.floor(x/120);
export function nearbyPavement(p){
  if(!cells.size)for(const q of streetSamples){
    const key=cell(q.x)*1000+cell(q.z);
    if(!cells.has(key))cells.set(key,[]);
    cells.get(key).push(q);
  }
  const local=[];
  for(let i=cell(p.x)-1;i<=cell(p.x)+1;i++)for(let j=cell(p.z)-1;j<=cell(p.z)+1;j++){
    const list=cells.get(i*1000+j);
    if(list)for(const q of list)if(dist(p,q)<=101+q.width/2)local.push(q);
  }
  return local;
}

export function prepareWalker(w,i){
  // Separate the wardrobe, gait, umbrella and reaction cycles so two people
  // with the same underlying skeleton don't repeat as a matched pair.
  w.slot=i;
  w.cover=i%5===4?0:1+(i*7+Math.floor(i/5)*3)%12;
  w.laneBias=(((i+5)*.61803399)%1-.5)*.88;
  w.curb=i%4<2?1:-1;
  w.temper=((i+7)*.75487767)%1;
  w.tempo=1;
}
export function resetWalker(w){
  if(Number.isInteger(w.slot)){
    const look=pedestrianLook(w.slot,w.x,w.z);
    w.model.userData.pedestrian=look;
    w.tempo=look.tempo;
  }
  w.fall=null;w.model.userData.fallPose=null;
  w.delay=0;w.alarm=0;w.flinch=0;w.sideTime=0;w.pass=0;w.queued=0;
  w.model.userData.witness=null;w.notice=w.turnRate=0;
  w.look=0;w.brace=0;w.sheltered=false;w.turnAway=w.recoil=false;
  w.model.userData.umbrella=w.model.userData.glance=w.model.userData.rainPanic=w.model.userData.flinch=0;
}
export function rainGear(w,wet){
  // Stagger opening and closing on either side of the shower threshold.
  if(!w.cover||w.hp<=0)return;
  const trigger=.45+.14*w.temper;
  if(!w.sheltered&&wet>trigger)w.sheltered=true;
  if(w.sheltered&&wet<trigger-.09)w.sheltered=false;
  w.model.userData.umbrella=w.sheltered?w.cover:0;
}

// Estimate when a moving car will reach the crossing. Account for reverse
// and lateral momentum after a spin. A car driving away isn't a threat.
export function approachRisk(w,c){
  const s=sin(c.yaw),k=cos(c.yaw),dx=w.x-c.x,dz=w.z-c.z;
  const {W,L}=dimensions(c.type);
  const forward=(dx*s+dz*k)*Math.sign(c.speed),speed=abs(c.speed);
  if(speed<1.55||forward<0||forward>L+speed*1.63)return;
  const eta=max(0,(forward-L-.35)/speed);
  const across=dx*k-dz*s-(c.slip||0)*eta;
  const drift=sin(w.yaw-c.yaw)*w.speed*eta;
  if(abs(across)>W+2.45&&abs(across+drift)>W+1.04)return;
  return {eta,distance:abs(across)-W,closing:abs(across+drift)<W+.59,
    away:c.yaw+(across>=0?1:-1)*PI/2};
}

function between(w,o,s,k,padding){
  const dx=o.x-w.x,dz=o.z-w.z;
  if(abs(dx)>3.4||abs(dz)>3.4)return;
  const ahead=dx*s+dz*k,side=dx*k-dz*s;
  if(ahead<-.14||ahead>3.32||abs(side)>padding)return;
  const approaching=cos(w.yaw-o.yaw)<-.31;
  if(ahead>1.62&&!approaching)return;
  // Two people head-on both bear right. When following, slow down before
  // overtaking, keeping the same shoulder until the other person has passed.
  const dir=abs(side)<.16&&approaching?-1:side>=0?-1:1;
  const risk=(1-abs(side)/padding)*clamp((3.33-ahead)*.48,0,1);
  if(risk>w.conflict){w.conflict=risk;w.pass=dir;w.sideTime=.38;}
  if(abs(side)<padding*.8){
    const gap=(ahead-.44)/max(.54,padding);
    w.pace=min(w.pace,clamp(gap,approaching?.34:.06,1));
  }
}

export function sidewalkIntent(w,life,dt,wet){
  const {p,cars,walkers,crew,props}=life;
  const s=sin(w.yaw),k=cos(w.yaw),x=w.x,z=w.z;
  const dx=p.x-x,dz=p.z-z,d=hypot(dx,dz);
  w.sideTime=max(0,w.sideTime-dt);w.alarm=max(0,w.alarm-dt);
  w.flee=max(0,w.flee-dt);w.delay=max(0,w.delay-dt);
  w.conflict=0;w.pace=1;w.dodge=null;
  let face=0,attention=0,brake=false,urgency=Infinity;
  const control=w.model.userData;
  if(control.witness&&(control.witness.age+=dt)>1.72)control.witness=null;
  // A loud impact need not involve Joon's car. Look towards the actual
  // contact point, even when the player is standing behind the witness.
  const gun=life.s?.gun,armed=gun>0&&gun<6;
  let source=null,kind='',level=0;
  if(!w.alarm){
    for(const car of cars){
      const hit=car.collision;
      if(!car.active||!hit||hit.age>.12||hit.severity<.16)continue;
      const away=dist(w,hit);
      if(away>7+hit.severity*15)continue;
      const weight=min(1,.6+hit.severity)-away*.021;
      if(weight>level){source=hit;level=weight;kind='crash';}
    }
    if(!source&&d<18&&life.impact>.33){source=p;level=.95;kind='crash';}
    if(!p.car&&life.fireDelay>.04&&d<(armed?18:4.7)){
      source=p;level=armed?1:.75;kind=armed?'shot':'fight';
    }
    // Require a sustained, visible threat. Do not react to turning the
    // camera with empty hands, someone looking away, or a wall between us.
    const seen=!source&&p.aim&&armed&&!p.car&&d<9&&!w.flee&&
      dx*s+dz*k>d*.21&&-(dx*sin(p.yaw)+dz*cos(p.yaw))>d*.92&&clear(w,p);
    w.notice=seen?(w.notice||0)+dt:0;
    if(w.notice>.095+.136*w.temper){
      source=p;
      // A witness further along the pavement ducks and runs rather than
      // mirroring the hands-up gesture of the person directly in front.
      kind=d<4.9&&abs(dx*cos(p.yaw)-dz*sin(p.yaw))<.81?'aim':'sight';
      level=kind==='aim'?.8:.55;
    }
    if(!source&&life.horn>0&&d<14){source=p;level=.57;kind='horn';}
  }
  if(source){
    const horn=kind==='horn';
    w.alarm=horn?1.34:2.25;
    w.brace=level;
    w.delay=kind==='aim'?.53+.33*w.temper:.075+.24*w.temper;
    w.recoil=!horn||d<6;
    w.sourceX=source.x;w.sourceZ=source.z;
    control.witness={kind,age:0,level,side:sin(heading(w,source)-w.yaw)<0?-1:1,temper:w.temper};
  }
  if(w.alarm){
    face=heading(w,{x:w.sourceX,z:w.sourceZ});attention=w.alarm>.98?1:.48;
    if(w.delay>0)brake=true;
    else if(w.recoil){
      w.recoil=false;w.flee=2.35+2.46*w.temper;
      if(cos(face-w.bearing)>0)w.turnAway=true;
    }
  }
  // Anticipate moving traffic before entering a crossing. If already on
  // the road, clear the swept lane instead of freezing in its centre.
  for(const c of cars){
    if(!c.active||abs(c.x-x)>32||abs(c.z-z)>32)continue;
    const risk=approachRisk(w,c);
    if(!risk||risk.eta>=urgency)continue;
    urgency=risk.eta;
    if(risk.distance<1.7||risk.closing){
      face=heading(w,c);attention=.87;
      if(risk.distance<.47||risk.closing&&risk.distance<.85&&road(w)){
        w.dodge=risk.away;brake=false;
        if(!control.witness)control.witness={kind:'dodge',age:0,level:.81,temper:w.temper,
          side:sin(heading(w,c)-w.yaw)<0?-1:1};
        w.brace=max(w.brace,.64);w.flee=max(w.flee,1.17);
      }else if(risk.closing||road({x:x+1.55*s,z:z+1.55*k}))brake=true;
    }
  }
  // Avoid pedestrians and parked cars before their collision circles touch.
  if(!p.car&&d<3.4){
    between(w,p,s,k,w.sheltered?1.19:.93);
    if(d<2.3&&!attention&&dx*s+dz*k>-.3){face=heading(w,p);attention=.61;}
  }
  for(const o of walkers){
    if(o===w||o.hp<=0)continue;
    between(w,o,s,k,w.sheltered&&o.sheltered?1.31:1.01);
  }
  if(!p.car)for(const o of crew)if(o.active)between(w,o,s,k,1.06);
  if(w.dodge===null){
    const reach=w.flee>0?1.54:.99;
    const h=footHit(x+s*reach,z+k*reach,.436,cars,props);
    if(h){
      const direction=h.nx*k-h.nz*s;
      if(!w.sideTime||abs(direction)>.55)w.pass=abs(direction)<.03?-1:Math.sign(direction);
      w.sideTime=.42;w.conflict=1;
    }
    if(brake)w.pace=0;
  }
  // A blocked pavement can leave two groups negotiating the same gap.
  // Give way for a moment, then double back. Keep traffic waits intact.
  if(w.dodge===null&&!brake&&!w.flee&&w.conflict>0&&w.speed<.26){
    w.queued+=dt;
    if(w.queued>1.3+.65*w.temper){
      w.turnAway=true;w.queued=w.sideTime=w.avoid=0;w.pace=1;
    }
  }else w.queued=max(0,w.queued-dt*1.4);
  const steer=w.sideTime?w.pass*(.32+.8*w.conflict):0;
  w.avoid=blend(w.avoid||0,steer,9,dt);
  // Hold a glance over the same shoulder as the person turns to leave.
  // A small yaw change near 180 degrees must not whip the neck across.
  const angle=delta(w.yaw,face);
  const behind=abs(angle)>2.43&&abs(w.look)>.31;
  const glance=attention?clamp(behind?Math.sign(w.look)*abs(angle):angle,-1.08,1.08)*attention:0;
  w.look=blend(w.look,glance,8,dt);
  w.flinch=blend(w.flinch,w.brace,w.brace>w.flinch?21:8,dt);
  w.brace=max(0,w.brace-dt*2.7);
  const data=w.model.userData;
  data.glance=w.look;data.flinch=w.flinch;
  data.rainPanic=blend(data.rainPanic||0,w.dodge!==null?1:clamp(w.flee,0,1),7,dt);
  const hurry=wet>.47&&!w.sheltered?1.17:1;
  return w.pace*w.tempo*(w.flee>0?3.67+.65*w.temper:w.cruise*hurry);
}

// Resolve the last few centimetres without moving Joon, a car or a building.
// Split corrections between two pedestrians and try the free side first.
function nudge(w,dx,dz,cars,props){
  if(!footHit(w.x+dx,w.z+dz,.317,cars,props)){
    w.x+=dx;w.z+=dz;
  }else walk(w,dx,dz,.317,cars,props);
}
export function separateWalkers({walkers,cars,props,p,crew}){
  for(let i=0;i<walkers.length;i++){
    const w=walkers[i];
    if(w.hp<=0)continue;
    for(let j=-3;j<i;j++){
      const o=j===-3?p:j<0?crew[j+2]:walkers[j];
      if(!o||j<0&&(p.car||o!==p&&!o.active)||o.hp<=0)continue;
      const dx=w.x-o.x,dz=w.z-o.z;
      if(abs(dx)>1.1||abs(dz)>1.1)continue;
      const gap=hypot(dx,dz);
      const minGap=w.sheltered&&o.sheltered?1.075:.681;
      if(gap>=minGap)continue;
      const ux=gap>1e-5?dx/gap:cos(w.yaw),uz=gap>1e-5?dz/gap:-sin(w.yaw);
      const amount=minGap-gap;
      if(j>=0)nudge(o,-ux*amount*.5,-uz*amount*.5,cars,props);
      const remaining=minGap-((w.x-o.x)*ux+(w.z-o.z)*uz);
      nudge(w,ux*remaining,uz*remaining,cars,props);
    }
  }
}
