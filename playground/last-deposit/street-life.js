import {TrafficFlow,driveTraffic,vehicleRange,patrolPosition,steerCar} from './traffic.js';
import {kick,propPose,standProp,propWaiting,parkProp} from './loose-props.js';
import * as T from 'three';
import {carBox,diskHit,dimensions,markImpact,overlaps} from './collision.js';
import {fits,settle,travel,walk,footHit,resetDynamics,tickDebris,advanceProp,advanceStrike} from './street-physics.js';
import {places,limits,rng,snapRoad,offset,road,heading,dist,clamp,route,delta,inside,clear,blend} from './map.js';
import {trafficDoor,crossingTraffic,advance,passengerRoute,crossesVehicle,walkAround,crewDetour} from './transfer.js';
import {footHeight,tireSurface} from './vehicles/ground.js';
import {recordDamage} from './vehicles/damage.js';
import {makeSteam} from './vehicles/steam.js';
import {makeWreckage} from './vehicles/wreckage.js';
import {driveIntent,recoverTraffic,halfWheelbase} from './vehicles/handling.js';
import {makeCar,updateCar,groundCar,setCarDamage,setCarColor,setCarOccupants,poseBoarding,posePassenger,finishBoarding} from './vehicles.js';
import {makeActor,animateActor,setOutfit,trackFootContacts} from './actors.js';
import {makeContacts} from './actors/contact.js';
import {WalkerPool,nearbyPavement,prepareWalker,resetWalker,rainGear,sidewalkIntent,separateWalkers} from './actors/sidewalk.js';
import {patrolExit,pursuitTarget} from './actors/pursuit.js';
import {bodyImpact,beginFall,advanceFall} from './actors/fall.js';
import {colors,weapons,mission,names,wetness} from './session.js';

const {abs,sin,cos,PI,min,max}=Math;
const pick=(a,r=Math.random)=>a[Math.floor(r()*a.length)];
const paint=[0xf3f0e8,0x263844,0x7b878b,0x385e70,0x9c3c31,0xa3aaac,0x252632,0xeee5ed];
const forward=(p,a,d)=>({x:p.x+sin(a)*d,z:p.z+cos(a)*d});
// On paired one-way roads the sidewalk is at the right-hand curb in the
// mapped direction, even when a pedestrian is walking against traffic.
const arterial=r=>r.oneway&&r.width>=9;
function footway(r){
  if(r.oneway&&r.width<6.8&&r.kind==='primary')return false;
  // Short links between the two carriageways are crossings, not blocks
  // where a walker can spawn or pace back and forth along the median.
  if(r.len>43)return true;
  const divided=q=>arterial(q)&&abs(sin(q.yaw-r.yaw))>.52;
  return !r.a.links.some(divided)||!r.b.links.some(divided);
}
function setLane(n,edge,dir,walk,fresh=false){
  let lane=edge.oneway?max(0,edge.width/2-2.08):min(3.1,edge.width/4);
  const end=dir>0?edge.b:edge.a;
  let setback=0,widen=0;
  if(walk){
    const reverse=!fresh&&n.edge===edge&&n.dir!==dir;
    const width=arterial(edge)?1.84:1.18;
    const wander=arterial(edge)?2.62:1;
    // Both directions share each curb. Retain the side through a junction.
    const side=arterial(edge)?dir:fresh?n.curb:Math.sign(n.lane);
    lane=reverse?-n.lane:side*(edge.width/2+width+(n.laneBias||0)*wander);
    // Side streets end at the near curb, not on a divided road's centerline.
    for(const r of end.links){
      if(!arterial(r)||r===edge)continue;
      const angle=abs(sin(r.yaw-edge.yaw));
      if(!arterial(edge)&&angle>.52)setback=max(setback,(r.width/2+1.23)/angle);
      // On a widening boulevard, move to the new curb before entering it.
      if(arterial(edge)&&cos(r.yaw-edge.yaw)>.84)widen=max(widen,(r.width-edge.width)/2);
    }
  }
  n.edge=edge;n.dir=dir;n.lane=lane;n.end=end;n.bearing=edge.yaw+(dir>0?0:PI);
  n.turnBack=setback>0;n.widen=widen*dir;
  n.goal=offset(end,n.bearing,-min(setback,edge.len*.85),-lane-n.widen);
}
function nextLane(n,walk){
  const at=n.end;
  if(walk&&n.turnBack)return setLane(n,n.edge,-n.dir,true);
  let choice,weight=Infinity,dir;
  for(const r of at.links){
    if(r===n.edge||(!walk&&r.oneway&&r.a!==at))continue;
    const d=r.a===at?1:-1;
    const turn=abs(delta(n.bearing,r.yaw+(d<0?PI:0)));
    if(walk&&(!footway(r)||arterial(n.edge)&&(!arterial(r)||turn>.73)))continue;
    const score=turn+Math.random()*2.2+(r.kind==='service'&&!walk?1:0);
    if(score<weight){choice=r;weight=score;dir=d;}
  }
  if(choice)setLane(n,choice,dir,walk);
  else setLane(n,n.edge,-n.dir,walk);
}
// Decelerate into a sharp turn and measure the distance actually covered.
// Even when collision resolution slides the body along a wall, the walk
// cycle then advances by the displacement, not the desired speed.
function stride(w,a,pace,dt,limit=Infinity,life){
  const turn=delta(w.yaw,a);
  const crew=w.role==='mina'||w.role==='tae';
  if(crew){
    // A moving car can change the preferred passing side in one tick.
    // Unwind the old turn before committing to the opposite shoulder.
    w.turnRate=blend(w.turnRate||0,clamp(turn*9,-4.93,4.93),13,dt);
    if(!w.aim)w.yaw+=w.turnRate*dt;
  }else if(w.model?.userData.pedestrian){
    // Give the planted foot time to turn before accelerating out of a
    // startle. A lateral dodge needs a quicker step than normal passing.
    const rate=w.dodge!=null?10.4:w.flee?7.4:5.15;
    w.turnRate=blend(w.turnRate||0,clamp(turn*11,-rate,rate),22,dt);
    w.yaw+=w.turnRate*dt;
  }else w.yaw+=turn*(1-Math.exp(-dt*(pace>3?13:9)));
  const facing=Math.max(0,cos(delta(w.yaw,a)));
  const wanted=Math.min(pace*(.06+.94*facing),limit/dt);
  const speed=blend(w.speed,wanted,wanted>w.speed?10:18,dt);
  const step=min(limit,speed*dt),x=w.x,z=w.z;
  const lead=delta(w.yaw,a)*.38;
  const dir=w.yaw+(crew?clamp(lead,-.66,.66):lead);
  const hit=walk(w,sin(dir)*step,cos(dir)*step,crew?.322:.318,life?.cars,life?.props);
  w.speed=Math.hypot(w.x-x,w.z-z)/dt;
  return hit;
}
function steerLane(n,walk,dt,pace,avoid=0,life){
  const d=dist(n,n.goal);
  if(d<(walk?.72:clamp(n.speed*.28,.98,3.2)))nextLane(n,walk);
  // Rejoin a sidewalk promptly after yielding or changing street width.
  // Aiming directly at the distant end would cut across an entire block.
  let target=n.goal;
  if(walk){
    const along=(n.goal.x-n.x)*sin(n.bearing)+(n.goal.z-n.z)*cos(n.bearing);
    if(along>2.2)target=offset(n.goal,n.bearing,2.2-along,n.widen*clamp((along-2.2)/5,0,1));
  }
  const a=heading(n,target)+avoid;
  let hit;
  if(walk)hit=stride(n,a,pace,dt,Infinity,life);
  else{
    const turn=delta(n.yaw,a);
    const rate=steerCar(n,turn,dt);
    const result=life.moveCar(n,dt,rate);
    hit=result.event||result.blocked;
    if(hit){n.brake=true;n.cool=max(n.cool,.32);}
  }
  n.blocked=hit?n.blocked+dt:0;
  if(n.blocked>1.2&&walk){setLane(n,n.edge,-n.dir,true);n.blocked=0;}
}
function streetProp(i){
  const obj=new T.Group();
  function part(shape,col,y,z=0){
    const mesh=new T.Mesh(shape,new T.MeshStandardMaterial({color:col,roughness:.66}));
    mesh.position.set(0,y,z);obj.add(mesh);
  }
  if(i%3){
    part(new T.BoxGeometry(.47,.064,.47),0x252b30,.033);
    const stripes=[0xe0591d,0xecece0,0xf5722d,0xfff6df,0xd9541c];
    for(let j=0;j<5;j++)part(new T.CylinderGeometry(.15-.023*(j+1),.15-.023*j,.125,10),stripes[j],.125+j*.124);
  }else{
    part(new T.BoxGeometry(.56,.75,.45),0x294341,.415);
    part(new T.BoxGeometry(.59,.16,.48),0x405b54,.87);
    part(new T.BoxGeometry(.37,.087,.02),0x101b1e,.85,.247);
    part(new T.BoxGeometry(.33,.26,.018),0xbbccb4,.52,.231);
    part(new T.BoxGeometry(.24,.044,.019),0x3f837a,.56,.244);
    part(new T.BoxGeometry(.14,.027,.019),0x387765,.47,.244);
    part(new T.BoxGeometry(.59,.07,.48),0x1c262c,.04);
  }
  return obj;
}
const roadSpeed=c=>(c.speed<0?-1:1)*Math.hypot(c.speed,c.slip||0);
const dot=(p,q)=>(q.x-p.x)*sin(p.yaw)+(q.z-p.z)*cos(p.yaw);
const copyDamage=marks=>marks.map(({x,z,depth,span,slide})=>({x,z,depth,span,slide}));
function carData(c){
  const data={x:c.x,z:c.z,yaw:c.yaw,type:c.type,hp:c.hp};
  const {fleet,finish}=c.model.userData;
  if(fleet)data.fleet={style:fleet,color:finish.paint.getHex()};
  if(c.folded)data.folded=c.folded;
  if(c.damage.length)data.damage=copyDamage(c.damage);
  return data;
}
const injury=loss=>loss>4.1?min(82,.122*(loss-3)**2+.39*(loss-4)):0;
function place(obj,p){obj.position.set(p.x,.067,p.z);obj.rotation.y=p.yaw;}
function finishExit(c){
  if(!c.exit)return;
  finishBoarding(c.model,c.officer.model,false);
  c.exit=null;
}
function walkToward(w,to,pace,dt,life){
  const next=pursuitTarget(w,to,life);
  const gap=dist(w,next);
  const hit=stride(w,heading(w,gap<.04?to:next),pace,dt,gap,life);
  if(hit&&w.speed<.15)w.detour=null;
}
// Once the driver stops, let the crew settle into a loose conversation.
// Mina returns her gaze to Joon more often. Tae also watches the street.
function lookAround(w,i,p,friend,dt){
  const data=w.model.userData;
  w.rest=w.speed<.17&&p.speed<.22&&!w.aim?(w.rest||0)+dt:0;
  let interest=0;
  if(w.rest>(i?.67:.38)){
    const primary=heading(w,p),stance=primary+(i?-.64:.39);
    w.yaw+=clamp(delta(w.yaw,stance)*2.38,-1.89,1.89)*dt;
    const phase=w.rest%(i?8.47:7.24);
    let focus=primary;
    if(phase>(i?2.58:3.78)&&phase<(i?4.52:5.13)&&friend.active)focus=heading(w,friend);
    else if(phase>(i?5.61:5.96))focus=stance+(i?-.47:.23);
    interest=clamp(delta(w.yaw,focus),-.93,.93);
  }
  data.attention=w.aim?0:blend(data.attention||0,interest,6.7,dt);
}

function giveRoom(w,other,life,dt){
  const dx=w.x-other.x,dz=w.z-other.z,d=Math.hypot(dx,dz);
  if(d>=.79)return;
  const push=min(.79-d,dt*8);
  const x=d>.001?dx/d:cos(other.yaw),z=d>.001?dz/d:-sin(other.yaw);
  walk(w,push*x,push*z,.32,life.cars,life.props);
}
export class StreetLife{
  constructor(scene,s,audio,say,ground,footfall){
    this.ground=ground;
    this.s=s;this.audio=audio;this.say=say;
    const group=this.group=new T.Group();scene.add(group);
    this.time=0;this.threatTime=0;this.outOfSight=0;this.caught=0;this.fireDelay=0;this.reload=0;
    this.damageFlash=0;this.impact=0;this.skid=0;this.lastSeen=null;this.triggered=false;
    this.cars=[];this.crew=[];this.walkers=[];this.cops=[];this.guards=[];this.props=[];this.trails=[];
    const p=this.p={...s.checkpoint,speed:0,car:null,y:0,vy:0,model:makeActor(),aim:false};
    scene.add(p.model);setOutfit(p.model,s.coat);
    this.contacts=makeContacts(scene,footfall,ground);
    this.footShadow=trackFootContacts(this.contacts,p.model);
    this.ride=this.car(s.car.type,s.car,'parked');
    settle(this.ride);
    this.ride.task=s.driving?'driver':'parked';this.ride.hp=s.car.hp;this.ride.owned=!s.car.fleet&&s.ride===s.car.type;
    if(this.ride.owned)setCarColor(this.ride.model,colors[s.paint]);
    if(s.required&&!mission(s)?.take){
      const same=s.car.type===s.required.type&&s.car.fleet?.style===s.required.fleet?.style&&dist(s.car,s.required)<.3;
      this.required=same?this.ride:this.car(s.required.type,s.required,'parked');
      settle(this.required);this.required.hp=s.required.hp;this.required.story=true;
    }
    if(s.driving){p.car=this.ride;Object.assign(p,{x:this.ride.x,z:this.ride.z,yaw:this.ride.yaw});}
    if(!p.car)walk(p,0,0,.32,this.cars);
    const rand=rng(63544),parkedCounts={};
    for(const site of Object.values(places)){
      const spot=site.parking;
      const anchor={...offset(spot,spot.yaw,8.2),yaw:spot.yaw};
      if(inside(anchor.x,anchor.z,1.45)||!fits({...anchor,type:'van'},this.cars))continue;
      if(site.id!=='garage'&&dist(this.ride,anchor)>7&&(!this.required||dist(this.required,anchor)>7)){
        const type=pick(['sedan','sedan','hero','van','taxi','tuner'],rand);
        const slot=parkedCounts[type]||0;
        this.car(type,anchor,'parked',pick(paint,rand),slot);
        parkedCounts[type]=slot+1;
      }
    }
    this.flow=new TrafficFlow();
    const fleetCounts={};
    for(let i=0;i<40;i++){
      const type=pick(['sedan','sedan','sedan','sedan','taxi','taxi','hero','van','tuner'],rand);
      const fleetIndex=fleetCounts[type]||0;
      fleetCounts[type]=fleetIndex+1;
      const c=this.car(type,p,'traffic',type==='taxi'?undefined:pick(paint,rand),fleetIndex);
      c.active=c.model.visible=false;c.serial=i;c.pending=true;
      this.flow.pool.push(c);
    }
    this.flow.allocate(this,0);
    this.flow.refresh(this,true);
    this.walkerPool=new WalkerPool();
    for(let i=0;i<36;i++){
      const w=this.person('civilian',i);
      prepareWalker(w,i);
      setOutfit(w.model,(i+3*Math.floor(i/8))%8);
      this.walkerPool.seed(this,w);
    }
    for(let i=0;i<5;i++){
      const c=this.car('police',p,'patrol');c.active=false;
      c.officer=this.person('police',i);c.officer.model.visible=false;c.officer.shadow.visible=false;
      this.cops.push(c);
    }
    for(let i=0;i<5;i++)this.guards.push(this.person('civilian',i+1));
    for(let i=0;i<2;i++){
      const n=this.person(i?'tae':'mina');this.crew.push(n);
    }
    this.onProp=(o,c,h,speed)=>this.breakProp(o,c,h,speed);
    this.onCrash=(c,event)=>this.crash(c,event);
    this.effects();
    this.steam=makeSteam(group);
    this.wreckage=makeWreckage(group,ground);
    this.spawnStep();
    if(s.heat)this.raise(s.heat);
  }
  person(role,variant=0){
    const model=makeActor(role,variant),shadow=trackFootContacts(this.contacts,model);
    this.group.add(model);
    return {model,role,shadow,x:0,z:0,yaw:0,hp:100,speed:0,flee:0,cool:0,dead:0,active:false};
  }
  car(type,loc,task,col,fleetIndex){
    const model=makeCar(type,col,fleetIndex,task==='parked'?loc.fleet:undefined);this.group.add(model);
    const car={model,type,task,hp:100,speed:0,steer:0,yaw:loc.yaw||0,x:loc.x,z:loc.z,active:true,cool:0};
    car.folded=loc.folded||0;car.damage=copyDamage(loc.damage||[]);
    if(car.damage.length)setCarDamage(model,car.damage);
    this.cars.push(car);return car;
  }
  repair(car){
    car.hp=100;car.collision=null;car.recover=car.folded=0;
    car.disabled=car.stranded=car.realign=false;
    car.model.userData.hazards=false;
    if(!car.damage.length)return;
    car.damage.length=0;
    setCarDamage(car.model,car.damage);
  }
  effects(){
    const markers=[streetProp(0),streetProp(1)];
    for(let i=0;i<24;i++){
      const m=markers[i%3?1:0].clone();
      this.group.add(m);this.props.push({model:m,slot:i,x:0,z:0,absent:true,life:0,r:i%3?.235:.325,kind:i%3?'cone':'bin'});
    }
    for(let i=0;i<16;i++){
      const m=new T.Mesh(new T.BoxGeometry(.035,.035,1),new T.MeshBasicMaterial({color:0xffca6c}));
      m.visible=false;this.group.add(m);this.trails.push(m);
    }
    this.muzzle=new T.PointLight(0xff9348,0,6);this.group.add(this.muzzle);
  }
  trace(from,to){
    const m=this.trails.shift();this.trails.push(m);
    m.position.set((from.x+to.x)*.5,1.22,(from.z+to.z)*.5);m.rotation.y=heading(from,to);
    m.scale.z=dist(from,to);m.userData.expire=this.time+.075;m.visible=true;
    this.muzzle.position.set(from.x,1.4,from.z);this.muzzle.intensity=20;
  }
  recycle(n,walk,initial=false){
    if(!walk)return this.flow.place(this,n,initial);
    const p=this.p,local=n.slot<14,closest=initial&&n.slot<6;
    const tryPoint=(q,dir)=>{
      if(!footway(q.edge))return false;
      setLane(n,q.edge,dir,true,true);
      const pos=offset(q,n.bearing,0,-n.lane),d=dist(p,pos);
      if(d>98||d<(initial?6.4:35)||local&&d>59&&dot(p,pos)<0)return false;
      if(road(pos)||inside(pos.x,pos.z,.39)||footHit(pos.x,pos.z,.39,this.cars,this.props)||
        this.walkers.some(w=>w!==n&&dist(w,pos)<2.2))return false;
      n.x=pos.x;n.z=pos.z;n.yaw=n.bearing;
      return true;
    };
    let placed=false;
    for(let attempt=0;attempt<(initial?22:12);attempt++){
      // Seed both pavements along the approach. Farther walkers arrive
      // beyond the near field and keep their paths as the player passes.
      const axial=attempt<5;
      const angle=axial?p.yaw+(n.slot%5===4?PI:0)+(Math.random()-.5)*.42:Math.random()*2*PI;
      const distance=closest?7+Math.floor(n.slot/2)*4+Math.random()*3:
        local?(initial?13:38)+Math.random()*17:(initial?27:62)+Math.random()*(initial?54:31);
      const q=snapRoad(forward(p,angle,distance));
      const dir=axial&&attempt<2?(n.slot%2?1:-1):pick([-1,1]);
      if(tryPoint(q,dir)){placed=true;break;}
    }
    if(!placed){
      const target=initial?38:74;
      const points=nearbyPavement(p).sort((a,b)=>abs(dist(a,p)-target)-abs(dist(b,p)-target));
      if(!points.some(q=>tryPoint(q,1)||!arterial(q.edge)&&tryPoint(q,-1)))return false;
    }
    n.active=true;
    resetWalker(n);
    n.hp=100;n.fall=null;n.flee=0;n.dead=0;n.blocked=0;n.avoid=0;n.passSide=null;
    n.cruise=1.1+Math.random()*.56;n.speed=n.cruise;n.stuck=0;
    return true;
  }
  spawnStep(){
    const step=mission(this.s);
    this.guards.forEach(w=>{w.active=false;w.model.visible=w.shadow.visible=false;});
    this.triggered=false;
    if(!step)return;
    const site=places[step.at],spot=site.parking;
    if(step.take){
      if(this.required&&this.required!==this.p.car)this.required.story=false;
      const incoming={...spot,type:step.take};
      for(const c of this.cars)if(c.active&&c.task!=='patrol'&&(dist(c,spot)<4||overlaps(c,incoming))){
        // A mission can reserve this bay after the player has caused a
        // pileup. Retire an ambient wreck rather than stacking two cars.
        if(c.task==='traffic'&&(c.disabled||c.stranded)){
          c.active=c.model.visible=false;c.pending=true;continue;
        }
        for(const along of [7,-7,13,-13,19,-19]){
          const q=offset(spot,spot.yaw,along);
          if(!fits({...q,type:c.type,yaw:c.yaw},this.cars,c))continue;
          Object.assign(c,q);resetDynamics(c);break;
        }
        if(c===this.p.car)Object.assign(this.p,{x:c.x,z:c.z});
      }
      this.required=this.car(step.take,spot,'parked');this.required.story=true;
    }else if(!step.keep&&this.required){
      this.required.story=false;this.required=null;
    }
    if(step.seconds&&!this.s.timeLeft)this.s.timeLeft=step.seconds;
    if(step.ambush&&!this.s.done.includes(this.s.chapter*10+this.s.step)){
      for(let i=0;i<step.ambush;i++){
        const w=this.guards[i];w.active=true;w.hp=75;const q=offset(site,site.yaw,i%2?1:.1,(i%2?-1:1)*(2+i*1.9));
        Object.assign(w,inside(q.x,q.z,.35)?offset(site,site.yaw,i+1):q);
        w.yaw=site.yaw;w.cool=1.8+i*.45;w.speed=w.probeAt=0;w.detour=null;w.fall=null;
        walk(w,0,0,.318,this.cars,this.props);
      }
    }
  }
  nearestCar(){
    return this.cars.filter(c=>c.active&&c.task!=='patrol'&&!c.disabled&&c.hp>0&&
      Math.hypot(c.speed,c.slip||0,(c.spin||0)*2.3)<4&&dist(this.p,c)<5.1)
      .sort((a,b)=>Number(!!b.story)-Number(!!a.story)||dist(this.p,a)-dist(this.p,b))[0];
  }
  startTransfer(t,blocked){
    t.priorRide=this.ride;t.priorTask=t.car.task;
    this.boarding=t;
    this.followYaw=null;
    for(const w of this.crew){
      w.rest=w.stalled=w.turnRate=0;w.detour=null;w.model.userData.attention=0;
    }
    t.passengers=this.crew.map((w,i)=>this.s.crew.includes(w.role)?passengerRoute(t,w,i,blocked):null);
    if(t.entering){
      const longest=Math.max(0,...t.passengers.map(a=>a?a.length:0));
      // Allow time for the crew to round the boot on very short approaches.
      const extra=clamp(longest/6.6-t.walk-.22,0,.58);
      if(extra>.01){
        t.walk+=extra;
        for(const a of t.passengers)if(a)a.walk+=extra;
      }
    }
    // A crew member on the traffic side can wait and regroup, just as
    // when a wall blocks the passenger door.
    for(let i=0;i<t.passengers.length;i++){
      const a=t.passengers[i];
      if(a&&crossingTraffic(a,this.cars))t.passengers[i]=null;
    }
  }
  finishTransfer(){
    const t=this.boarding;
    if(!t)return;
    finishBoarding(t.car.model,this.p.model,t.entering);
    if(!t.entering)setCarOccupants(t.car.model,null,this.s.coat,false,false);
    this.boarding=null;
  }
  interruptTransfer(t){
    const p=this.p,c=t.car,inside=t.entering?t.progress>=.49:t.progress<.51;
    const exposed=t.elapsed<t.walk?t.actor:t.foot;
    // finishBoarding uses the destination state to release the doors,
    // restore rider scales and put the single visible driver in that state.
    t.next=null;
    if(!inside)t.scene=null;
    if(inside){
      p.car=c;p.x=c.x;p.z=c.z;p.yaw=c.yaw;p.speed=roadSpeed(c);c.task='driver';
    }else{
      if(t.entering){this.ride=t.priorRide;c.task=t.priorTask;}
      Object.assign(p,{car:null,x:exposed.x,z:exposed.z,yaw:exposed.yaw,speed:0,y:0,vy:0});
      walk(p,0,0,.32,this.cars,this.props);
      for(const [i,w] of this.crew.entries()){
        if(!this.s.crew.includes(w.role))continue;
        const a=t.passengers[i],q=a?(a.elapsed<a.walk?a.actor:a.foot):this.followSpot(p,i);
        Object.assign(w,{x:q.x,z:q.z,yaw:p.yaw,speed:0,active:true});
        walk(w,0,0,.32,this.cars,this.props);
      }
    }
    t.entering=inside;
    this.finishTransfer();
    this.onTransferInterrupted?.();
  }
  transferStep(dt,quick){
    const t=this.boarding;
    if(!t)return false;
    // Explicit state changes (recovery, mission handoff) supersede a visual blend.
    if(t.entering!==(this.p.car===t.car)){
      this.finishTransfer();return false;
    }
    // Recheck just ahead of the actual stride. Cars can turn, accelerate
    // or be knocked off course after F. Release control before contact so
    // the ordinary swept pedestrian solver handles any resulting strike.
    if(dist(t.car,t.origin)>.28||abs(delta(t.car.yaw,t.origin.yaw))>.095||
       crossingTraffic(t,this.cars,.115,quick)){
      this.interruptTransfer(t);return true;
    }
    const was=t.progress,elapsed=t.elapsed;
    advance(t,dt,quick);
    for(const a of t.passengers)if(a)advance(a,t.elapsed-elapsed);
    if(was<.82&&t.progress>=.82)this.audio.fx('door');
    if(t.progress>=1)this.finishTransfer();
    return true;
  }
  switchCar(){
    if(this.boarding)return;
    const blocked=(q,except)=>!!footHit(q.x,q.z,.27,this.cars,this.props,except);
    const p=this.p;
    if(p.car){
      const c=p.car;
      if(abs(roadSpeed(c))>10){this.say('Slow down to get out');return;}
      let q;
      const stop=places[this.s.waypoint||mission(this.s)?.at];
      const nearby=stop&&dist(stop,c)<20;
      const side=nearby&&(stop.x-c.x)*cos(c.yaw)-(stop.z-c.z)*sin(c.yaw)<0?-1:1;
      for(const angle of [side*PI/2,-side*PI/2,PI,0]){
        const a=forward(c,c.yaw+angle,angle===PI||!angle?3:1.74);
        if(!inside(a.x,a.z,.39)&&!footHit(a.x,a.z,.35,this.cars,this.props)&&!this.blockingCar(a)&&a.x>limits.x1&&a.x<limits.x2&&a.z>limits.z1&&a.z<limits.z2){q=a;break;}
      }
      if(!q){this.say('Move the car away from the wall');return;}
      q.yaw=nearby?heading(q,stop):c.yaw;
      const exit=trafficDoor(c,q,false,blocked,this.cars);
      if(exit===false){this.say('Wait for traffic to clear');return;}
      // If both doors are pinned, retain the existing safe escape via the end of the car.
      if(exit){this.startTransfer(exit,blocked);q=exit.foot;}
      p.x=q.x;p.z=q.z;p.yaw=q.yaw;p.car=null;p.speed=0;c.speed=0;resetDynamics(c);c.task='parked';c.roll=0;c.brake=false;updateCar(c.model,0,0,c.steer,false);
      this.crew.forEach((w,i)=>{
        w.active=this.s.crew.includes(w.role);
        const a=exit?.passengers[i]?.foot||this.followSpot(p,i);w.x=a.x;w.z=a.z;w.yaw=p.yaw;w.speed=0;
      });
      if(!exit)this.audio.fx('door');return 'exit';
    }
    const car=this.nearestCar();
    if(!car){this.say('Stand beside a stopped car, then press F');return;}
    const entry=trafficDoor(car,p,true,blocked,this.cars);
    if(entry===false){this.say('Wait for traffic to clear');return;}
    if(!entry){this.say('Move closer to an open side of the car');return;}
    this.startTransfer(entry,blocked);
    if(car.task==='traffic'&&!car.story)this.raise(1);
    if(this.s.heat&&!this.seen){this.outOfSight+=5;this.say('Vehicle changed · keep out of sight');}
    this.ride=p.car=car;resetDynamics(car);car.task='driver';car.speed=0;p.speed=0;p.y=p.vy=0;p.hide=p.aim=false;p.x=car.x;p.z=car.z;p.yaw=car.yaw;
    return car;
  }
  snapshot(){
    const {p,s}=this;
    s.checkpoint={x:p.x,z:p.z,yaw:p.yaw};s.driving=!!p.car;
    s.car=carData(this.ride);s.required=this.required?carData(this.required):null;
  }
  hurt(amount){
    if(this.p.car){
      this.p.car.hp=max(0,this.p.car.hp-amount*(1-.14*this.s.armor));
      if(this.p.car.hp===0)this.failure='Vehicle wrecked';
    }else{
      this.s.hp=max(0,this.s.hp-amount);if(this.s.hp===0)this.failure='Knocked out';
    }
    this.damageFlash=.35;
  }
  drive(dt,keys,parking=false,touch){
    const c=this.p.car,s=this.s;
    const hand=!parking&&(keys.has('Space')||!!touch?.brake);
    const turn=parking?0:clamp(Number(keys.has('KeyA'))-Number(keys.has('KeyD'))+(touch?.x||0),-1,1);
    const throttle=Number(keys.has('KeyW')||!!touch?.gas)-Number(keys.has('KeyS')||!!touch?.reverse);
    c.softWheels=tireSurface(this.ground,c,halfWheelbase(c),c.model?.userData?.tread?.track??.81);
    const rate=driveIntent(c,dt,throttle,turn,hand,parking,wetness(s),s.engine);
    if(hand&&c.soil<.6&&abs(c.speed)>7&&this.skid<=0){this.audio.fx('brake');this.skid=.5;}
    this.moveCar(c,dt,rate);
    c.roll=blend(c.roll||0,clamp(rate*c.speed,-c.lateralGrip,c.lateralGrip)*.0022,8,dt);
    this.p.x=c.x;this.p.z=c.z;this.p.yaw=c.yaw;this.p.speed=roadSpeed(c);
  }
  walkPlayer(dx,dz){
    walk(this.p,dx,dz,.32,this.cars,this.props);
  }
  moveCar(c,dt,rate){
    const before=c.folded||0;
    if(c!==this.p.car&&(c.recover||c.disabled||c.stranded||c.spin||c.slip||c.task==='parked'))c.roadWet=wetness(this.s);
    const person=!this.p.car&&!this.boarding?this.p:null,prior=person?.struck;
    const result=travel(c,dt,rate,this.cars,this.props,this.onProp,this.onCrash,person,this);
    if(person?.struck&&person.struck!==prior){
      const hit=person.struck;
      if(hit.injury>0)this.hurt(hit.injury);
      this.audio.fx('punch');this.impact=.23+hit.strength*.21;
    }
    if(c===this.p.car&&c.folded!==undefined&&before!==c.folded)this.audio.fx('crash',.16,'metal',abs(c.speed));
    return result;
  }
  hitWalker(w,c,contact){
    // Only one reaction per person, even if the swept bumper reaches the
    // same body on several successive slices or reverses back over it.
    if(w.hp<=0)return false;
    const civilian=Number.isInteger(w.slot),officer=w.role==='police';
    const impact=bodyImpact(w,c,civilian?7.5:officer?6:4,this,contact);
    if(!impact)return false;
    beginFall(w,impact);w.hp=0;
    if(civilian){
      this.raise(2);c.speed*=.75;c.slip=(c.slip||0)*.75;
    }else if(officer)this.raise(min(5,this.s.heat+1));
    if(!officer)this.audio.fx('punch');
    return true;
  }
  crash(c,event){
    const player=this.p.car,{other}=event;
    const involved=c===player||other&&other===player;
    if(!involved&&dist(c,this.p)>70)return;
    if(event.material==='rail')this.ground?.rails?.hit(event);
    if(event.material==='streetlamp'||event.material==='utility pole')this.ground?.hitLamp?.(event);
    if(event.material==='signal')this.ground?.hitSignal?.(event);
    if(!other&&event.approach>5&&this.ground?.hitGlass?.(event))this.audio.fx('glass');
    if(involved&&event.approach>2.4&&(c===player?other:c)?.task==='patrol')this.raise(max(2,this.s.heat));
    // Respond to each contact at its actual point in the sweep. A rear-end
    // collision may push a second car into a third in the same tick.
    const apply=(car,hit)=>{
      const last=car.collision;
      if(last&&last.age<.31&&Math.hypot(last.x-hit.x,last.z-hit.z)<1.6&&hit.loss<last.severity*23+2)return;
      const {severity,material,slide}=markImpact(car,hit);
      if(recordDamage(car,hit)){
        const bumper=car.model.userData.bumper,missing=bumper.missing||0;
        setCarDamage(car.model,car.damage);
        this.wreckage.emit(car,hit,bumper.missing&~missing);
      }
      if(car===player){
        if(hit.loss>4.1)this.hurt(injury(hit.loss));
        this.audio.fx('crash',severity,material,slide);
        this.impact=.36+severity*.32;
      }else{
        car.hp=max(1,car.hp-injury(hit.loss));
        if(!involved&&car===c&&hit.loss>4.5){
          const gain=max(0,1-dist(car,this.p)/28);
          if(gain>.05)this.audio.fx('crash',severity*gain*.64,material,slide*gain);
        }
      }
    };
    apply(c,event);
    if(other)apply(other,{...event,loss:event.loss*dimensions(c.type).mass/dimensions(other.type).mass});
  }
  traffic(dt){
    this.flow.frame++;
    this.distant?.tick(this,dt);
    this.flow.refresh(this);
    for(const c of this.flow.pool){
      if(!c.active||c.task!=='traffic'||c.recover>0||c.disabled||c.stranded)continue;
      driveTraffic(c,this,dt,steerCar);
    }
  }
  followSpot(p,i){
    // A parked car occupies an oriented rectangle. Do not send crew through its cabin.
    const side=i?1:-1;
    for(const angle of [1.12,1.41,.84,1.79,2.24,-1.37,-.82,-2.12,.18]){
      const t=forward(p,(this.followYaw??p.yaw)+PI+angle*side,2.29+i*.23);
      if(inside(t.x,t.z,.36)||footHit(t.x,t.z,.34,this.cars,this.props)||!clear(p,t,.32))continue;
      if(i&&this.crew[0].active&&dist(this.crew[0],t)<1.04)continue;
      return t;
    }
    return {x:p.x,z:p.z};
  }
  blockingCar(q){
    return this.cars.find(c=>c.active&&abs(c.x-q.x)<3.1&&abs(c.z-q.z)<3.1&&diskHit(q.x,q.z,.32,carBox(c)));
  }
  follow(w,i,dt){
    const {p,cars,props}=this,friend=this.crew[1-i];
    const gap=dist(p,w);
    // Reserve regrouping for spawn or a discontinuous location change.
    // Ordinary bumper contact resolves against the nearest edge of the car.
    if(!w.active||(gap>34&&this.regroup)){
      Object.assign(w,this.followSpot(p,i),{yaw:p.yaw,speed:0,active:true,detour:null,stalled:0,rest:0,turnRate:0});
      return;
    }
    if(this.blockingCar(w))walk(w,0,0,.32,cars,props);
    const hold=p.speed<.22&&w.speed<1.05&&gap>1.32&&gap<3.12&&clear(w,p,.29);
    let target=hold?w:this.followSpot(p,i);
    // Retrace the player's route around a blind corner instead of heading
    // straight into a building and having to snap back into formation.
    if(gap>5.8&&!clear(w,target,.32)){
      target=this.footpath.find(t=>dist(w,t)>.78&&clear(w,t,.32)&&!footHit(t.x,t.z,.32,cars,props))||target;
    }
    const remaining=dist(w,target);
    if(remaining>.48){
      const x=w.x,z=w.z;
      if(w.detour&&(dist(w,w.detour)<.28||this.time>w.until))w.detour=null;
      const obstacle=cars.find(c=>c.active&&abs(c.x-x)<7&&abs(c.z-z)<7&&crossesVehicle(w,target,c));
      const next=w.detour||(obstacle?walkAround(w,target,obstacle):target);
      if(!w.detour&&next!==target){
        w.detour=next;w.until=this.time+min(.87,dist(w,next)/2.66);
      }
      let angle=heading(w,next);
      for(const o of [p,friend]){
        if(o===friend&&!o.active)continue;
        const d=dist(o,w),turn=delta(angle,heading(w,o));
        if(d<1.44&&abs(turn)<1.29)angle-=(turn>=0?1:-1)*min(1.06,(1.44-d)*1.75);
      }
      const pace=clamp((remaining-.38)*2.2,.33,obstacle||w.detour?4.3:7.8);
      stride(w,angle,pace,dt,dist(w,next),this);
      // A pole, bin or corner can obstruct a perfectly clear end point.
      // Only plan a short detour if sliding along it has stopped working.
      w.stalled=w.speed<.19&&abs(delta(w.yaw,angle))<.88?(w.stalled||0)+dt:0;
      if(w.stalled>.31){
        w.stalled=0;w.until=this.time+1.1;
        w.detour=crewDetour(w,target,(x,z)=>footHit(x,z,.333,cars,props));
      }
    }else{
      w.speed=w.stalled=w.turnRate=0;w.detour=null;
    }
    giveRoom(w,p,this,dt);
    if(friend.active)giveRoom(w,friend,this,dt);
  }
  people(dt){
    const p=this.p,wet=wetness(this.s);
    this.walkerPool.update(this,dt);
    for(const w of this.walkers){
      if(w.hp<=0)continue;
      const pace=sidewalkIntent(w,this,dt,wet);
      if(w.turnAway){setLane(w,w.edge,-w.dir,true);w.turnAway=false;}
      if(w.dodge!==null)stride(w,w.dodge,4.65,dt,Infinity,this);
      else steerLane(w,true,dt,pace,w.avoid,this);
    }
    // The formation follows travel, not a camera pan while standing still.
    if(!p.car&&!this.boarding&&this.s.crew.length){
      const path=this.footpath??=[];
      this.regroup=!path.length||dist(path[0],p)>9;
      if(this.regroup){path.length=0;this.followYaw=p.yaw;}
      if(!path.length||dist(path[0],p)>.81){
        path.unshift({x:p.x,z:p.z});
        if(path.length>48)path.pop();
      }
      if(p.speed>.22)this.followYaw+=clamp(delta(this.followYaw,p.yaw),-3.8*dt,3.8*dt);
    }else this.footpath=null;
    this.crew.forEach((w,i)=>{
      if(!this.s.crew.includes(w.role)){w.active=false;return;}
      if(this.boarding||p.car){w.aim=false;w.speed=0;return;}
      w.cool-=dt;
      const enemy=this.guards.find(g=>g.active&&g.hp>0&&dist(w,g)<22&&clear(w,g));
      w.aim=!!enemy&&this.triggered&&!p.car;
      this.follow(w,i,dt);
      lookAround(w,i,p,this.crew[1-i],dt);
      if(w.aim){
        const turn=delta(w.yaw,heading(w,enemy));
        w.yaw+=clamp(turn*10,-5.8,5.8)*dt;
        if(w.cool<0&&abs(turn)<.24){this.trace(w,enemy);enemy.hp-=13;w.cool=2.1;this.audio.fx('pistol');}
      }
    });
    separateWalkers(this);
  }
  raise(level){
    const s=this.s;const old=s.heat;s.heat=min(5,max(s.heat,level));this.outOfSight=0;
    this.lastSeen={x:this.p.x,z:this.p.z};this.seen=true;
    if(old<s.heat){this.say('Police alert · break line of sight');this.audio.fx('alert');}
    for(let i=0;i<s.heat;i++)if(!this.cops[i].active)this.dispatch(i);
  }
  dispatch(i){
    const c=this.cops[i],pos=patrolPosition(this,i);
    // In a blocked district retry after traffic has had time to move.
    // Never accept the last rejected position or settle into another car.
    if(!pos){c.retryAt=this.time+.72+i*.09;return;}
    finishExit(c);
    Object.assign(c,pos);resetDynamics(c);this.repair(c);
    c.active=true;c.retryAt=0;c.hp=105;c.speed=5;c.wait=0;c.foot=false;c.target=null;c.cool=2;
    c.officer.hp=90;c.officer.fall=null;c.officer.active=false;c.officer.cool=1.5;
  }
  clearHeat(){
    this.s.heat=0;this.caught=this.outOfSight=0;this.seen=false;
    for(const c of this.cops){finishExit(c);c.retryAt=0;c.active=c.officer.active=false;}
  }
  enforcement(dt,indoor){
    const {p,s}=this;
    this.closest=null;
    if(!s.heat)return;
    let watched=false,arrest=false;
    for(const c of this.cops){
      if(!c.active&&c.retryAt&&this.time>=c.retryAt)this.dispatch(this.cops.indexOf(c));
      if(!c.active||c.hp<=0){finishExit(c);continue;}
      const unit=c.foot?c.officer:c,d=dist(unit,p);
      if(unit.hp<=0){finishExit(c);continue;}
      const sight=!indoor&&d<(p.hide?8:p.car?69:42)&&clear(unit,p,.1);
      if(d<65&&(!this.closest||dist(this.closest,p)>d))this.closest=unit;
      if(sight){watched=true;this.lastSeen={x:p.x,z:p.z};}
      const t=sight?p:this.lastSeen||p;const v=dist(t,unit);
      if(!c.foot&&c.recover>0)continue;
      if(!c.foot){
        c.wait-=dt;
        if(c.wait<0||!c.target||dist(c,c.target)<3){
          c.wait=.6;
          c.target=clear(c,t,1.3)?t:route(c,t).find(q=>dist(c,q)>4)||t;
        }
        const index=this.cops.indexOf(c);
        let intercept=c.target;
        if(sight&&p.car&&index>0&&d<26){
          const lane=offset(p,p.yaw,index>=3?-4:3.2,index%2?3.3:-3.3);
          if(!inside(lane.x,lane.z,1.3)&&clear(c,lane,1.1))intercept=lane;
        }
        const diff=delta(c.yaw,heading(c,intercept));
        const goalDistance=dist(c,intercept);
        // Decelerate before stepping out. If both doors are pinned,
        // creep along the approach until an actual door clears.
        const exit=sight&&!p.car&&d<14?patrolExit(c,this):null;
        const desired=exit||goalDistance<2.5?0:min(13+s.heat*2.9,abs(diff)>.8?4:max(2,(goalDistance-2)*1.25));
        c.brake=desired<c.speed;
        c.speed=blend(c.speed,desired,c.brake?6.2:2.7,dt);
        const {blocked:block}=this.moveCar(c,dt,steerCar(c,diff,dt,true));
        if(block){
          c.brake=true;
          if(block!==p.car&&c.wait>0){
            const side=index%2?1:-1;
            for(const a of [side,-side]){
              const bypass=offset(block,c.yaw,2.2,3.45*a);
              if(!inside(bypass.x,bypass.z,1.25)&&clear(c,bypass,1.1)){c.target=bypass;break;}
            }
          }
        }
        if(exit&&Math.abs(roadSpeed(c))<.55&&Math.abs(c.spin)<.25){
          const foot=patrolExit(c,this);
          if(foot){
            c.foot=true;c.speed=c.slip=c.spin=0;c.brake=true;
            c.exit={x:c.x,z:c.z,progress:0,yaw:c.yaw};
            Object.assign(c.officer,foot,{active:true,speed:0,yaw:heading(foot,t),detour:null,probeAt:0,aim:false});
            continue;
          }
        }
      }else{
        const w=c.officer;
        if(c.exit){
          const e=c.exit;e.progress+=dt/.79;
          // Don't tether an officer to the car if the cruiser is struck.
          if(e.progress<1&&dist(e,c)<.22&&abs(delta(c.yaw,e.yaw))<.11&&
            !footHit(w.x,w.z,.318,this.cars,this.props))continue;
          finishExit(c);
        }
        if(v>1.36)walkToward(w,t,3.25+s.heat*.22,dt,this);
        else {w.speed=0;w.detour=null;walk(w,0,0,.318,this.cars,this.props);}
        // Low-heat officers run to apprehend. A drawn sidearm only makes
        // sense when this unit can actually shoot, and not at a full sprint.
        w.aim=sight&&s.heat>=3&&d<16&&(w.speed<1.75||c.cool<.55);
        if(p.car&&d>22){c.foot=false;w.active=false;}
      }
      c.cool-=dt;
      if(sight&&s.heat>=3&&c.cool<=0&&d<26){
        c.cool=3.4-s.heat*.26;this.trace(unit,p);this.hurt(3+s.heat);this.audio.fx('pistol');
      }
      if(sight&&d<(c.foot?1.9:4.9)&&abs(p.speed)<2.5)arrest=true;
    }
    this.seen=watched;
    this.caught=arrest?this.caught+dt:max(0,this.caught-2*dt);
    if(this.caught>3.6)this.failure='Arrested';
    this.outOfSight=watched?0:this.outOfSight+dt*(indoor?1.7:p.hide?1.4:1);
    if(this.outOfSight>=this.escapeTime){this.clearHeat();this.say('Clear · police search called off');this.audio.fx('win');}
  }
  get escapeTime(){return 7+2*this.s.heat;}
  fight(dt){
    const p=this.p;
    for(const w of this.guards)if(w.active&&w.hp>0){
      const d=dist(w,p);
      if(d<24&&clear(w,p))this.triggered=true;
      if(!this.triggered)continue;
      w.cool-=dt;
      if(d>8)walkToward(w,p,2.35,dt,this);
      else {w.yaw=heading(w,p);w.speed=0;w.detour=null;walk(w,0,0,.318,this.cars,this.props);}
      w.aim=d<29&&clear(w,p);
      if(w.aim&&w.cool<0){
        w.cool=2.45+Math.random();this.trace(w,p);this.audio.fx('pistol');this.hurt(6);
      }
    }
  }
  refill(){
    const i=this.s.gun,w=weapons[i];
    if(!w.clip||this.reload||this.s.ammo[i]===w.clip||!this.s.stock[i])return;
    this.reload=1.15;this.audio.fx('reload');
  }
  shoot(yaw){
    if(this.fireDelay>0||this.reload||this.p.car)return;
    const s=this.s,p=this.p,i=s.gun,w=weapons[i];
    if(w.clip&&!s.ammo[i]){
      if(s.stock[i])this.refill();else this.say('Empty · switch weapon or visit the garage');
      return;
    }
    this.fireDelay=w.rate;p.yaw=yaw;
    this.audio.fx(w.clip?w.id:'punch');
    if(w.clip){s.ammo[i]--;p.shots=(p.shots||0)+1;}
    let target,score=Infinity;
    const enemies=[...this.guards.filter(g=>g.active),...this.cops.filter(c=>c.active).map(c=>c.foot?c.officer:c)];
    for(const n of [...enemies,...this.props,...this.walkers]){
      if(n.hp<=0||n.absent||n.crushed||n.life>14.65)continue;
      const d=dist(p,n),angle=abs(delta(yaw,heading(p,n)));
      const hostile=enemies.includes(n),limit=w.clip?(hostile?.26:.048)+.52/max(1,d):1.45;
      const rank=d+angle*24+(hostile?0:36);
      if(d>w.range||angle>limit||rank>=score||!clear(p,n))continue;
      target=n;score=rank;
    }
    if(w.clip)this.trace(p,target||forward(p,yaw,w.range));
    if(target){
      const civilian=this.walkers.includes(target);
      if(this.props.includes(target))this.breakProp(target);
      else{
        target.hp-=w.power;this.hitMarker=.16;
        if(civilian)this.raise(3);
        else if(!this.guards.includes(target))this.raise(min(5,max(3,s.heat+1)));
        else this.triggered=true;
      }
    }else if(w.clip&&!this.activeGuards&&this.walkers.some(w=>dist(p,w)<24))this.raise(1);
    if(w.clip&&!s.ammo[i])this.refill();
  }
  get activeGuards(){return this.guards.filter(w=>w.active&&w.hp>0).length;}
  breakProp(o,c,h,speed=5){
    if(o.hit){
      if(c===this.p.car)this.audio.fx('crash',clamp(speed*.008+o.kg*.0016,.05,.47),o.kind,0);
      return;
    }
    if(!c){
      const yaw=heading(this.p,o);
      kick(o,sin(yaw),cos(yaw),speed);
    }
    if(!c||c===this.p.car)this.audio.fx('crash',o.kind==='bin'?.16:.065,o.kind,0);
  }
  tickProps(dt){
    for(const o of this.props){
      const p=this.p;
      if(propWaiting(o,p,this.time))continue;
      if(o.absent||dist(o,p)>113){
        // Replace knocked-over clutter out of sight, never under a car.
        let placed=false;
        for(let j=0;j<9;j++){
          const q=snapRoad(forward(p,Math.random()*2*PI,35+Math.random()*65));
          const side=q.oneway?-1:pick([-1,1]);
          const spot=offset(q,q.yaw,0,side*(q.width/2+.45));
          const range=dist(spot,p);
          if(range<23||range>109||road(spot)||inside(spot.x,spot.z,.45)||
            footHit(spot.x,spot.z,.43,this.cars)||this.props.some(v=>v!==o&&!v.absent&&dist(spot,v)<2.4))continue;
          Object.assign(o,spot);o.absent=false;
          standProp(o,q.yaw-side*PI/2);placed=true;break;
        }
        if(!placed){parkProp(o,p,this.time,o.slot);continue;}
      }
      if(o.life>0){
        o.life=max(.001,o.life-dt);
        advanceProp(o,dt,this.cars,this.props);
      }
      o.model.visible=dist(p,o)<66;
      if(o.model.visible)propPose(o,this.ground?footHeight(this.ground,o)+.002:.069);
    }
  }
  tick(dt,indoors){
    const {p,s}=this;this.time+=dt;
    for(const k of ['impact','skid','damageFlash','fireDelay','hitMarker','horn'])this[k]=max(0,(this[k]||0)-dt);
    if(this.reload>0&&(this.reload-=dt)<=0){
      const i=s.gun,n=min((weapons[i].clip||0)-s.ammo[i],s.stock[i]);s.ammo[i]+=n;s.stock[i]-=n;this.reload=0;
    }
    this.enforcement(dt,indoors);
    if(indoors)return;
    for(const c of this.cars){
      if(c.collision&&(c.collision.age+=dt)>1.35)c.collision=null;
      if(!c.active||c===p.car)continue;
      if(c.disabled||c.stranded){
        c.recover=0;c.brake=true;
      }else if(c.recover>0&&c.task!=='parked'){
        recoverTraffic(c,dt);c.brake=true;
        c.steer=blend(c.steer,0,6,dt);
        if(c.recover<=0)continue;
      }else if(c.task!=='parked')continue;
      if(!(c.speed||c.slip||c.spin))continue;
      // travel shares tire grip between the parking brake and a crash skid.
      this.moveCar(c,dt,0);
    }
    this.traffic(dt);this.people(dt);this.fight(dt);this.tickProps(dt);tickDebris(p,dt,this.cars);
    // Resolve against every moving vehicle after traffic has advanced. Keep
    // doing so if another car approaches a person already on the pavement.
    for(const w of this.walkers)if(w.hp<=0)advanceFall(w,dt,this);
    for(const w of this.guards)if(w.active&&w.hp<=0)advanceFall(w,dt,this);
    for(const c of this.cops)if(c.active&&c.foot&&c.officer.hp<=0)advanceFall(c.officer,dt,this);
    if(p.car)p.speed=roadSpeed(p.car);
    else if(!this.boarding){
      if(p.struck)advanceStrike(p,dt,this.cars,this.props);
      else if(this.blockingCar(p))this.walkPlayer(0,0);
    }
  }
  show(dt,indoors,quality){
    const {p,s}=this;
    if(quality!==this.flow.quality){
      const first=this.flow.frame===0;
      this.flow.allocate(this,quality);
      if(first)this.flow.refresh(this,true);
    }
    this.group.visible=!indoors;
    const floor=w=>this.ground?footHeight(this.ground,w):road(w)?.01:.067;
    p.model.visible=!p.car;place(p.model,p);
    p.model.position.y=p.y+(indoors?.01:floor(p));
    const pose=p.car?'sit':s.gun===0||s.gun===6?(this.fireDelay?'punch':'walk'):p.aim||this.fireDelay?'aim':'walk';
    p.model.userData.weapon=weapons[s.gun].id;p.model.userData.crouching=p.hide;
    Object.assign(p.model.userData,{struck:p.struck,jumpHeight:p.y,jumpVelocity:p.vy,aimPitch:p.aimPitch||0,shot:p.shots||0});
    const transfer=this.boarding;
    if(!p.car&&!transfer)animateActor(p.model,dt,p.speed,pose);
    this.footShadow.visible=!p.car;
    if(indoors){this.steam.hide();this.contacts.update(true,dt,0,quality);return;}
    for(const c of this.cars){
      c.model.visible=c.active&&dist(c,p)<vehicleRange[quality];
      if(!c.model.visible)continue;
      place(c.model,c);
      const shifted=groundCar(c.model,this.ground,c,dt);
      const driving=c===transfer?.car?transfer.elapsed>=transfer.walk:c===p.car;
      const who=driving?'player':c.task==='traffic'?'civilian':c.task==='patrol'&&(!c.foot||c.exit)?'police':null;
      c.model.userData.hazards=c.task==='traffic'&&(c.disabled||c.stranded||c.realign&&c.recover>0);
      setCarOccupants(c.model,who,s.coat,driving&&s.crew.includes('mina'),driving&&s.crew.includes('tae'));
      if(shifted||c.task!=='parked'||c.speed||c.slip||c.collision)updateCar(c.model,dt,c.speed,c.steer,c.brake,c.task==='patrol',c.collision);
    }
    const show=(w,visible)=>{
      w.model.visible=w.shadow.visible=visible;
      if(!visible)return;
      place(w.model,w);w.model.position.y=floor(w);
      w.model.userData.streetDistance=dist(w,p);
      w.model.userData.lowDetail=w.model.userData.streetDistance>9;
      w.model.userData.fallPose=w.hp<=0?w.fall:null;
      animateActor(w.model,dt,w.speed,w.hp<=0?'down':w.aim?'aim':'walk');
    };
    const rain=wetness(s);
    for(const w of this.walkers){
      rainGear(w,rain);
      show(w,dist(w,p)<[31,45,61][quality]);
    }
    for(const w of this.guards)show(w,w.active&&dist(w,p)<65);
    for(const c of this.cops){
      const w=c.officer;
      if(!c.exit||!c.active){show(w,c.active&&c.foot);continue;}
      w.model.userData.lowDetail=false;
      poseBoarding(c.model,w.model,w,c.exit.progress,false,dt);
      w.shadow.visible=w.model.visible;
    }
    for(const w of this.crew)show(w,w.active&&!p.car&&!transfer);
    if(transfer){
      const t=transfer;
      if(t.elapsed<t.walk){
        const a=t.actor;
        place(p.model,a);p.model.position.y=a.y??floor(a);
        p.model.visible=true;
        animateActor(p.model,dt,t.pace,'walk');
      }else poseBoarding(t.car.model,p.model,t.foot,t.progress,t.entering,dt);
      this.footShadow.visible=p.model.visible;
      for(const [i,a] of t.passengers.entries()){
        if(!a)continue;
        const w=this.crew[i];
        if(t.elapsed>=t.walk)posePassenger(t.car.model,w.model,i,a.foot,a.progress,t.entering,dt);
        if(t.entering&&!a.progress){
          const foot=a.actor;
          place(w.model,foot);w.model.position.y=foot.y??floor(foot);
          w.model.visible=true;
          animateActor(w.model,dt,a.pace,'walk');
        }
        w.shadow.visible=w.model.visible;
      }
    }
    this.showAvenues?.(this,quality);
    this.steam(this.cars,p,dt,quality);
    this.wreckage.tick(this.cars,p,dt);
    this.contacts.update(false,dt,rain,quality);
    for(const f of this.trails)if(this.time>=f.userData.expire)f.visible=false;
    this.muzzle.intensity*=.52;
  }
}
