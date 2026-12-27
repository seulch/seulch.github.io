import * as T from 'three';
import {carBox,diskHit,dimensions,markImpact} from './collision.js';
import {fits,settle,travel,walk,footHit,resetDynamics,tickDebris} from './street-physics.js';
import {places,limits,streetSamples,rng,snapRoad,offset,road,heading,dist,clamp,route,delta,inside,clear,blend} from './map.js';
import {approach,advance,passengerRoute,crossesVehicle,walkAround} from './transfer.js';
import {recordDamage} from './vehicles/damage.js';
import {makeSteam} from './vehicles/steam.js';
import {makeCar,updateCar,groundCar,setCarDamage,setCarColor,setCarOccupants,poseBoarding,posePassenger,finishBoarding} from './vehicles.js';
import {makeActor,animateActor,setOutfit,trackFootContacts} from './actors.js';
import {makeContacts} from './actors/contact.js';
import {colors,weapons,mission,names} from './session.js';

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
    lane=reverse?-n.lane:(arterial(edge)?dir:1)*(edge.width/2+1.23);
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
function stride(w,a,pace,dt,limit=Infinity){
  const turn=delta(w.yaw,a);
  w.yaw+=turn*(1-Math.exp(-dt*(pace>3?13:9)));
  const facing=Math.max(0,cos(delta(w.yaw,a)));
  const wanted=Math.min(pace*(.06+.94*facing),limit/dt);
  const speed=blend(w.speed,wanted,wanted>w.speed?10:18,dt);
  const step=min(limit,speed*dt),x=w.x,z=w.z;
  const dir=w.yaw+delta(w.yaw,a)*.38;
  const hit=walk(w,sin(dir)*step,cos(dir)*step,.33);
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
  if(walk)hit=stride(n,a,pace,dt);
  else{
    const turn=delta(n.yaw,a);
    const rate=turn*min(1/dt,5.9);
    const result=life.moveCar(n,dt,rate);
    hit=result.event||result.blocked;
    if(hit){n.brake=true;n.cool=max(n.cool,.32);}
  }
  n.blocked=hit?n.blocked+dt:0;
  if(n.blocked>1.2){setLane(n,n.edge,-n.dir,walk);n.blocked=0;}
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
const lateral=(p,q)=>abs((q.x-p.x)*cos(p.yaw)-(q.z-p.z)*sin(p.yaw));
const roadSpeed=c=>(c.speed<0?-1:1)*Math.hypot(c.speed,c.slip||0);
const dot=(p,q)=>(q.x-p.x)*sin(p.yaw)+(q.z-p.z)*cos(p.yaw);
const copyDamage=marks=>marks.map(({x,z,depth,span,slide})=>({x,z,depth,span,slide}));
function carData(c){
  const data={x:c.x,z:c.z,yaw:c.yaw,type:c.type,hp:c.hp};
  if(c.damage.length)data.damage=copyDamage(c.damage);
  return data;
}
const injury=loss=>loss>4.1?min(49,.041*(loss-3)**2+.16*(loss-4)):0;
function place(obj,p){obj.position.set(p.x,.067,p.z);obj.rotation.y=p.yaw;}
function walkToward(w,to,pace,dt){
  stride(w,heading(w,to),pace,dt,dist(w,to));
}
const firstTurn=offset(places.garage.parking,places.garage.parking.yaw,23);
export class StreetLife{
  constructor(scene,s,audio,say,ground){
    this.ground=ground;
    this.s=s;this.audio=audio;this.say=say;
    const group=this.group=new T.Group();scene.add(group);
    this.time=0;this.threatTime=0;this.outOfSight=0;this.caught=0;this.fireDelay=0;this.reload=0;
    this.damageFlash=0;this.impact=0;this.skid=0;this.lastSeen=null;this.triggered=false;
    this.cars=[];this.crew=[];this.walkers=[];this.cops=[];this.guards=[];this.props=[];this.trails=[];
    const p=this.p={...s.checkpoint,speed:0,car:null,y:0,vy:0,model:makeActor(),aim:false};
    scene.add(p.model);setOutfit(p.model,s.coat);
    this.contacts=makeContacts(scene);
    this.footShadow=trackFootContacts(this.contacts,p.model);
    this.ride=this.car(s.car.type,s.car,'parked');
    settle(this.ride);
    this.ride.task=s.driving?'driver':'parked';this.ride.hp=s.car.hp;this.ride.owned=s.ride===s.car.type;
    if(this.ride.owned)setCarColor(this.ride.model,colors[s.paint]);
    if(s.required&&!mission(s)?.take){
      this.required=s.driving&&dist(s.car,s.required)<.3?this.ride:this.car(s.required.type,s.required,'parked');
      settle(this.required);this.required.hp=s.required.hp;this.required.story=true;
    }
    if(s.driving){p.car=this.ride;Object.assign(p,{x:this.ride.x,z:this.ride.z,yaw:this.ride.yaw});}
    if(!p.car)walk(p,0,0,.32,this.cars);
    const rand=rng(63544);
    for(const site of Object.values(places)){
      const spot=site.parking;
      const anchor={...offset(spot,spot.yaw,8.2),yaw:spot.yaw};
      if(inside(anchor.x,anchor.z,1.45)||!fits({...anchor,type:'van'},this.cars))continue;
      if(site.id!=='garage'&&dist(this.ride,anchor)>7&&(!this.required||dist(this.required,anchor)>7)){
        this.car(pick(['sedan','sedan','hero','van','taxi','tuner'],rand),anchor,'parked',pick(paint,rand));
      }
    }
    for(let i=0;i<17;i++){
      const type=pick(['sedan','sedan','sedan','taxi','hero','van','tuner'],rand);
      const c=this.car(type,p,'traffic',type==='taxi'?undefined:pick(paint,rand));this.recycle(c,false,true);
      for(let k=0;k<8&&dist(c,p)<38;k++)this.recycle(c,false,true);
    }
    for(let i=0;i<24;i++){
      const w=this.person('civilian',i);
      this.recycle(w,true,true);this.walkers.push(w);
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
    this.effects();
    this.steam=makeSteam(group);
    this.spawnStep();
    if(s.heat)this.raise(s.heat);
  }
  person(role,variant=0){
    const model=makeActor(role,variant),shadow=trackFootContacts(this.contacts,model);
    this.group.add(model);
    return {model,role,shadow,x:0,z:0,yaw:0,hp:100,speed:0,flee:0,cool:0,dead:0,active:false};
  }
  car(type,loc,task,col){
    const model=makeCar(type,col);this.group.add(model);
    const car={model,type,task,hp:100,speed:0,steer:0,yaw:loc.yaw||0,x:loc.x,z:loc.z,active:true,cool:0};
    car.damage=copyDamage(loc.damage||[]);
    if(car.damage.length)setCarDamage(model,car.damage);
    this.cars.push(car);return car;
  }
  repair(car){
    car.hp=100;car.collision=null;
    if(!car.damage.length)return;
    car.damage.length=0;
    setCarDamage(car.model,car.damage);
  }
  effects(){
    const markers=[streetProp(0),streetProp(1)];
    for(let i=0;i<24;i++){
      const m=markers[i%3?1:0].clone();
      this.group.add(m);this.props.push({model:m,x:0,z:0,life:0,r:i%3?.195:.325,kind:i%3?'cone':'bin'});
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
    const p=this.p;
    let placed=false;
    for(let attempt=0;attempt<18;attempt++){
      const angle=attempt<1?p.yaw+(Math.random()<.42?PI:0)+(Math.random()-.5)*.38:Math.random()*2*PI;
      const distance=initial?9+Math.random()*(walk?63:124):(walk?68:102)+Math.random()*39;
      const q=snapRoad(forward(p,angle,distance)),edge=q.edge;
      const dir=edge.oneway&&!walk?1:pick([-1,1]);
      if(walk&&!footway(edge))continue;
      setLane(n,edge,dir,walk,true);
      const pos=offset(q,n.bearing,0,-n.lane);
      if(walk&&(road(pos)||dist(p,pos)>98||footHit(pos.x,pos.z,.39,this.cars,this.props)))continue;
      if(!walk&&!fits({...pos,yaw:n.bearing,type:n.type},this.cars,n))continue;
      if(walk&&initial&&!this.s.chapter&&!this.s.step&&!this.s.free&&dist(pos,firstTurn)<15)continue;
      if((walk||attempt<17)&&(dist(p,pos)<(initial?walk?9:43:walk?41:75)||inside(pos.x,pos.z,walk?.39:1.3)||
        (walk?this.walkers:this.cars).some(c=>c!==n&&dist(c,pos)<(walk?2.2:13))))continue;
      n.x=pos.x;n.z=pos.z;n.yaw=n.bearing;placed=true;break;
    }
    // Dense junctions can exhaust random candidates. Use a checked block
    // midpoint rather than forcing the last sample into a traffic lane.
    if(!walk){
      resetDynamics(n);
      if(!placed){
        // A crowded block can reject every random spawn. Use the nearest
        // free lane well outside the player's immediate field of view.
        for(const q of streetSamples){
          const d=dist(p,q);
          if(d<74||d>138)continue;
          const pos=offset(q,q.yaw,0,-min(1.6,q.width/4));
          if(!fits({...pos,yaw:q.yaw,type:n.type},this.cars,n))continue;
          setLane(n,q.edge,1,false,true);Object.assign(n,pos,{yaw:n.bearing});break;
        }
      }
    }
    if(walk&&!placed){
      let best=Infinity;
      for(const q of streetSamples){
        if(!footway(q.edge))continue;
        const score=abs(dist(q,p)-(initial?38:74));
        if(score>=best)continue;
        const pos=offset(q,q.yaw,0,-q.width/2-1.23);
        if(road(pos)||inside(pos.x,pos.z,.39)||footHit(pos.x,pos.z,.39,this.cars,this.props)||this.walkers.some(w=>w!==n&&dist(w,pos)<2.2))continue;
        if(initial&&!this.s.chapter&&!this.s.step&&!this.s.free&&dist(pos,firstTurn)<15)continue;
        setLane(n,q.edge,1,true,true);
        n.x=pos.x;n.z=pos.z;n.yaw=n.bearing;best=score;
      }
    }
    if(!walk)this.repair(n);
    n.hp=100;n.flee=0;n.dead=0;n.blocked=0;n.avoid=0;n.passSide=null;
    n.cruise=walk?1.1+Math.random()*.56:6+Math.random()*6;n.speed=n.cruise;n.stuck=0;
  }
  spawnStep(){
    const step=mission(this.s);
    this.guards.forEach(w=>{w.active=false;w.model.visible=w.shadow.visible=false;});
    this.triggered=false;
    if(!step)return;
    const site=places[step.at],spot=site.parking;
    if(step.take){
      if(this.required&&this.required!==this.p.car)this.required.story=false;
      for(const c of this.cars)if(c.active&&c.task!=='patrol'&&dist(c,spot)<4){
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
        w.yaw=site.yaw;w.cool=1.8+i*.45;
      }
    }
  }
  nearestCar(){
    return this.cars.filter(c=>c.active&&c.task!=='patrol'&&abs(c.speed)<4&&c.hp>0&&dist(this.p,c)<5.1)
      .sort((a,b)=>Number(!!b.story)-Number(!!a.story)||dist(this.p,a)-dist(this.p,b))[0];
  }
  startTransfer(t,blocked){
    this.boarding=t;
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
  }
  finishTransfer(){
    const t=this.boarding;
    if(!t)return;
    finishBoarding(t.car.model,this.p.model,t.entering);
    if(!t.entering)setCarOccupants(t.car.model,null,this.s.coat,false,false);
    this.boarding=null;
  }
  transferStep(dt,quick){
    const t=this.boarding;
    if(!t)return false;
    // Explicit state changes (recovery, mission handoff) supersede a visual blend.
    if(t.entering!==(this.p.car===t.car)||dist(t.car,t.origin)>1.5){
      this.finishTransfer();return false;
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
      const exit=approach(c,q,false,blocked);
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
    const entry=approach(car,p,true,blocked);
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
    const brake=parking||keys.has('Space')||!!touch?.brake;
    const turn=parking?0:clamp(Number(keys.has('KeyA'))-Number(keys.has('KeyD'))+(touch?.x||0),-1,1);
    const throttle=Number(keys.has('KeyW')||!!touch?.gas)-Number(keys.has('KeyS')||!!touch?.reverse);
    const stopping=c.speed*throttle<0;
    const factor=c.type==='van'?.72:c.type==='tuner'?1.19:1;
    const top=(31+s.engine*3)*factor;
    c.steer=blend(c.steer,turn,10,dt);
    if(brake||!throttle){
      const drag=brake?23:2.25+abs(c.speed)*.095;
      c.speed=Math.sign(c.speed)*max(0,abs(c.speed)-drag*dt);
    }else{
      c.speed+=throttle*dt*(stopping?20:(10+s.engine*1.7)*factor*(1-.63*abs(c.speed)/top));
      c.speed=clamp(c.speed,-10,top);
    }
    if(brake&&abs(c.speed)>7&&this.skid<=0){this.audio.fx('brake');this.skid=.5;}
    const rate=c.steer*clamp(c.speed/5,-1,1)*(1.92-abs(c.speed)*.022)*(brake?1.6:1);
    this.moveCar(c,dt,rate);
    c.brake=brake||stopping;c.roll=blend(c.roll||0,c.steer*c.speed*.0015,8,dt);
    this.p.x=c.x;this.p.z=c.z;this.p.yaw=c.yaw;this.p.speed=roadSpeed(c);
  }
  walkPlayer(dx,dz){
    walk(this.p,dx,dz,.32,this.cars,this.props);
  }
  moveCar(c,dt,rate){
    const result=travel(c,dt,rate,this.cars,this.props,this.onProp);
    const event=result.event,player=this.p.car;
    if(!event||!player||c!==player&&event.other!==player)return result;
    const other=c===player?event.other:c;
    if(c!==player)event.loss*=dimensions(c.type).mass/dimensions(player.type).mass;
    if(event.approach>2.4&&other?.task==='patrol')this.raise(max(2,this.s.heat));
    // Parking taps, scrapes and hard impacts should feel different. Use
    // the change in velocity along the contact normal, not road speed.
    const last=player.collision;
    if(event.loss<1.25||last&&last.age<.31&&event.loss<last.severity*23+2)return result;
    const {severity,material,slide}=markImpact(player,event);
    if(recordDamage(player,event))setCarDamage(player.model,player.damage);
    if(event.loss>4.1)this.hurt(injury(event.loss));
    if(other){
      // Same impulse, opposite direction. The lighter vehicle takes more damage.
      const hit={...event,loss:event.loss*dimensions(player.type).mass/dimensions(other.type).mass};
      markImpact(other,hit);
      other.hp=max(1,other.hp-injury(hit.loss));
      if(recordDamage(other,hit))setCarDamage(other.model,other.damage);
    }
    this.audio.fx('crash',severity,material,slide);
    this.impact=.36+severity*.32;
    return result;
  }
  traffic(dt){
    const p=this.p;
    for(const c of this.cars){
      if(!c.active||c.task!=='traffic')continue;
      c.cool=max(0,c.cool-dt);
      const junction=dist(c,c.goal);
      let stop=(c.end.links.length>2&&junction>4.2&&junction<10&&
        (Math.floor(this.time/8)+c.end.id)%2===Number(abs(cos(c.yaw))>.65))||c.cool>0;
      if(dist(p,c)<(p.car?15:9)&&lateral(c,p)<(p.car?2.3:1.45)&&dot(c,p)>0)stop=true;
      if(!this.s.free&&!this.s.chapter&&!this.s.step&&dist(p,places.garage)<48&&
        dist(c,places.garage)<48&&dot(c,places.garage)>0)stop=true;
      if(!stop)stop=this.cars.some(o=>o!==c&&o.active&&abs(o.x-c.x)<8&&abs(o.z-c.z)<8&&
        lateral(c,o)<1.72&&dot(c,o)>0&&dot(c,o)<6.6);
      c.brake=stop;c.speed=blend(c.speed,stop?0:c.cruise,stop?6:1.3,dt);
      c.stuck=stop?c.stuck+dt:0;
      steerLane(c,false,dt,0,0,this);
      if(dist(c,p)>165||c.stuck>10&&dist(c,p)>28)this.recycle(c,false);
    }
  }
  followSpot(p,i){
    // A parked car occupies an oriented rectangle. Do not send crew through its cabin.
    const side=i?1:-1;
    for(const angle of [1.12,1.41,.84,1.79,2.24,-1.37,-.82,-2.12,.18]){
      const t=forward(p,p.yaw+PI+angle*side,2.29+i*.23);
      if(inside(t.x,t.z,.36)||footHit(t.x,t.z,.34,this.cars,this.props)||!clear(p,t,.32))continue;
      if(i&&this.crew[0].active&&dist(this.crew[0],t)<1.04)continue;
      return t;
    }
    return {x:p.x,z:p.z};
  }
  blockingCar(q){
    return this.cars.find(c=>c.active&&abs(c.x-q.x)<3.1&&abs(c.z-q.z)<3.1&&diskHit(q.x,q.z,.32,carBox(c)));
  }
  people(dt){
    const p=this.p;
    for(const w of this.walkers){
      let d=dist(w,p);
      if(w.hp<=0){w.dead+=dt;if(w.dead>13||d>72)this.recycle(w,true);continue;}
      if(d>100){this.recycle(w,true);continue;}
      if(p.car&&abs(p.speed)>7.5&&d<3.1&&diskHit(w.x,w.z,.24,carBox(p.car))){
        w.hp=0;this.raise(2);this.audio.fx('punch');p.car.speed*=.75;continue;
      }
      if(d<5&&this.blockingCar(w))walk(w,0,0,.325,this.cars,this.props);
      // Wait at the curb and clear a moving car's path before a crossing.
      const crossing=p.car&&d<20&&p.speed>1&&dot(p,w)>0;
      const approaching=crossing&&lateral(p,w)<3.35;
      if(crossing&&w.flee<=0&&!road(w)&&road(forward(w,w.yaw,2.5))){
        stride(w,w.yaw,0,dt);continue;
      }
      if(approaching&&w.flee<=0&&this.fireDelay<=.04){
        if(!road(w)){stride(w,w.yaw,0,dt);continue;}
        const side=(w.x-p.x)*cos(p.yaw)-(w.z-p.z)*sin(p.yaw)>=0?1:-1;
        const a=p.yaw+side*PI/2;
        stride(w,a,4.9,dt);continue;
      }
      if(d<18&&(this.fireDelay>.04||this.impact>.33||this.horn>0||p.car&&abs(p.speed)>9&&d<7)){
        w.flee=4.6;if(dot(w,p)>0)setLane(w,w.edge,-w.dir,true);
      }
      w.flee-=dt;
      // Make room on the pavement. Keep a chosen passing side until clear.
      let avoid=0;
      if(d<2.7&&!p.car&&dot(w,p)>-.1&&lateral(w,p)<1.06){
        const across=(p.x-w.x)*cos(w.yaw)-(p.z-w.z)*sin(w.yaw);
        w.passSide??=across>0?-1:1;
        avoid=w.passSide*clamp((2.7-d)*.91,0,1.42);
      }else if(d>2.85)w.passSide=null;
      w.avoid=blend(w.avoid||0,avoid,11,dt);
      steerLane(w,true,dt,w.flee>0?4.35:w.cruise,w.avoid);
    }
    this.crew.forEach((w,i)=>{
      if(!this.s.crew.includes(w.role)){w.active=false;return;}
      if(this.boarding||p.car){w.aim=false;w.speed=0;return;}
      const target=this.followSpot(p,i);
      if(!w.active){w.x=target.x;w.z=target.z;w.yaw=p.yaw;w.active=true;}
      if(this.blockingCar(w)){w.x=target.x;w.z=target.z;}
      if(dist(w,p)>34){w.x=target.x;w.z=target.z;w.speed=0;}
      else if(dist(w,target)>.48){
        const x=w.x,z=w.z;
        const obstacle=this.cars.find(c=>c.active&&abs(c.x-x)<7&&abs(c.z-z)<7&&crossesVehicle(w,target,c));
        const next=obstacle?walkAround(w,target,obstacle):target;
        const pace=clamp((dist(w,target)-.38)*2.2,.33,7.8);
        walkToward(w,next,obstacle?min(pace,4.3):pace,dt);
        const hit=this.blockingCar(w);
        if(hit){w.x=x;w.z=z;w.speed=0;
          const slide=forward(hit,hit.yaw+(dot(hit,w)<0?PI:0),3.3);
          walkToward(w,slide,3.2,dt);
          if(this.blockingCar(w)){w.x=x;w.z=z;w.speed=0;}
        }
      }
      else w.speed=0;
      w.cool-=dt;
      const enemy=this.guards.find(g=>g.active&&g.hp>0&&dist(w,g)<22&&clear(w,g));
      w.aim=!!enemy&&this.triggered&&!p.car;
      if(w.aim){
        w.yaw=heading(w,enemy);
        if(w.cool<0){this.trace(w,enemy);enemy.hp-=13;w.cool=2.1;this.audio.fx('pistol');}
      }
    });
  }
  raise(level){
    const s=this.s;const old=s.heat;s.heat=min(5,max(s.heat,level));this.outOfSight=0;
    this.lastSeen={x:this.p.x,z:this.p.z};this.seen=true;
    if(old<s.heat){this.say('Police alert · break line of sight');this.audio.fx('alert');}
    for(let i=0;i<s.heat;i++){
      const c=this.cops[i];if(c.active)continue;
      const p=this.p;
      let pos;
      for(let n=0;n<6;n++){
        const q=snapRoad(forward(p,p.yaw+PI*(1-i%2)+n*.87,46+i*11));
        pos=offset(q,q.yaw,0,-min(1.55,q.width/4));
        if(dist(p,pos)>29&&!inside(pos.x,pos.z,1.2)&&!this.blockingCar(pos))break;
      }
      Object.assign(c,pos);resetDynamics(c);this.repair(c);
      c.active=true;c.hp=105;c.yaw=heading(c,p);c.speed=5;c.wait=0;c.foot=false;c.target=null;c.cool=2;
      settle(c);c.officer.hp=90;c.officer.active=false;c.officer.cool=1.5;
    }
  }
  clearHeat(){
    this.s.heat=0;this.caught=this.outOfSight=0;this.seen=false;
    for(const c of this.cops){c.active=c.officer.active=false;}
  }
  enforcement(dt,indoor){
    const {p,s}=this;
    this.closest=null;
    if(!s.heat)return;
    let watched=false,arrest=false;
    for(const c of this.cops){
      if(!c.active||c.hp<=0)continue;
      const unit=c.foot?c.officer:c,d=dist(unit,p);
      if(unit.hp<=0)continue;
      const sight=!indoor&&d<(p.hide?8:p.car?69:42)&&clear(unit,p,.1);
      if(d<65&&(!this.closest||dist(this.closest,p)>d))this.closest=unit;
      if(sight){watched=true;this.lastSeen={x:p.x,z:p.z};}
      const t=sight?p:this.lastSeen||p;const v=dist(t,unit);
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
        const desired=goalDistance<2.5?0:min(13+s.heat*2.9,abs(diff)>.8?4:max(2,(goalDistance-2)*1.25));
        c.brake=desired<c.speed;
        c.speed=blend(c.speed,desired,c.brake?6.2:2.7,dt);
        const {blocked:block}=this.moveCar(c,dt,clamp(diff/dt,-2.8,2.8));
        if(block){
          c.speed=0;c.brake=true;
          if(block!==p.car&&c.wait>0){
            const side=index%2?1:-1;
            for(const a of [side,-side]){
              const bypass=offset(block,c.yaw,2.2,3.45*a);
              if(!inside(bypass.x,bypass.z,1.25)&&clear(c,bypass,1.1)){c.target=bypass;break;}
            }
          }
        }
        if(sight&&!p.car&&d<14){
          c.foot=true;c.officer.active=true;c.officer.x=c.x;c.officer.z=c.z;c.speed=0;
        }
      }else{
        const w=c.officer;
        if(v>1.36)walkToward(w,t,3.25+s.heat*.22,dt);else w.speed=0;
        w.aim=sight&&d<16;
        if(p.car&&d>22){c.foot=false;w.active=false;}
        if(p.car&&d<2&&abs(p.speed)>6){w.hp=0;this.raise(min(5,s.heat+1));}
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
      w.cool-=dt;w.yaw=heading(w,p);
      if(d>8)walkToward(w,p,2.35,dt);else w.speed=0;
      w.aim=d<29&&clear(w,p);
      if(w.aim&&w.cool<0){
        w.cool=2.45+Math.random();this.trace(w,p);this.audio.fx('pistol');this.hurt(6);
      }
      if(p.car&&d<2.2&&abs(p.speed)>4){w.hp=0;this.audio.fx('punch');}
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
      if(n.hp<=0||n.life>0)continue;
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
    o.life=15;
    const yaw=c?c.yaw+(c.speed<0?PI:0):heading(this.p,o);
    const impulse=min(o.kind==='bin'?5:9,speed*.52);
    o.vx=impulse*(sin(yaw)-(h?.nx||0)*.32);
    o.vz=impulse*(cos(yaw)-(h?.nz||0)*.32);
    o.lift=min(o.kind==='bin'?1.45:3.15,impulse*.48);
    if(!c||c===this.p.car)this.audio.fx('crash',o.kind==='bin'?.16:.065,o.kind,0);
  }
  tickProps(dt){
    for(const o of this.props){
      const p=this.p;
      if(dist(o,p)>113||(!o.x&&!o.z)||o.life>0&&o.life<=dt){
        // Replace knocked-over clutter out of sight, never under a car.
        let placed=false;
        for(let j=0;j<9;j++){
          const q=snapRoad(forward(p,Math.random()*2*PI,35+Math.random()*65));
          const side=q.oneway?-1:pick([-1,1]);
          const spot=offset(q,q.yaw,0,side*(q.width/2+.45));
          if(road(spot)||inside(spot.x,spot.z,.45)||dist(spot,p)<23||
            footHit(spot.x,spot.z,.43,this.cars)||this.props.some(v=>v!==o&&dist(spot,v)<2.4))continue;
          Object.assign(o,spot);o.model.rotation.y=q.yaw-side*PI/2;
          o.life=0;o.model.rotation.z=0;o.model.rotation.x=0;placed=true;break;
        }
        if(!placed){o.life=.001;o.model.visible=false;continue;}
      }
      let y=.069;
      if(o.life>0){
        o.life-=dt;
        const t=15-o.life;
        if(t<1.25){
          const x=o.x+o.vx*dt,z=o.z+o.vz*dt;
          if(!footHit(x,z,o.r)&&!inside(x,z,.2)){o.x=x;o.z=z;}
          else{o.vx*=-.12;o.vz*=-.12;}
          const drag=Math.exp(-dt*3.35);o.vx*=drag;o.vz*=drag;
          y+=max(0,o.lift*t-4.905*t*t);
          const fall=min(1,t*4.5);
          o.model.rotation.z=fall*1.51+sin(t*21)*fall*Math.exp(-4*t)*.42;
          y+=sin(o.model.rotation.z)*o.r*.83;
        }else y+=o.r*.83;
      }
      o.model.position.set(o.x,y,o.z);o.model.visible=dist(p,o)<66;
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
      if(!c.active||c.task!=='parked'||!(c.speed||c.slip||c.spin))continue;
      // Tire friction and the parking brake dissipate a received impulse.
      c.speed=Math.sign(c.speed)*max(0,abs(c.speed)-dt*7.6);
      if(abs(c.slip||0)+abs(c.spin||0)<.017)c.slip=c.spin=0;
      this.moveCar(c,dt,0);
    }
    this.traffic(dt);this.people(dt);this.fight(dt);this.tickProps(dt);tickDebris(p,dt,this.cars);
    if(p.car)p.speed=roadSpeed(p.car);
    else if(!this.boarding&&this.blockingCar(p))this.walkPlayer(0,0);
  }
  show(dt,indoors,quality){
    const {p,s}=this;
    this.group.visible=!indoors;
    p.model.visible=!p.car;place(p.model,p);p.model.position.y=p.y+(indoors||road(p)?.01:.067);
    const pose=p.car?'sit':s.gun===0||s.gun===6?(this.fireDelay?'punch':'walk'):p.aim||this.fireDelay?'aim':'walk';
    p.model.userData.weapon=weapons[s.gun].id;p.model.userData.crouching=p.hide;
    Object.assign(p.model.userData,{jumpHeight:p.y,jumpVelocity:p.vy,aimPitch:p.aimPitch||0,shot:p.shots||0});
    const transfer=this.boarding;
    if(!p.car&&!transfer)animateActor(p.model,dt,p.speed,pose);
    this.footShadow.visible=!p.car;
    if(indoors){this.steam.hide();this.contacts.update(true);return;}
    for(const c of this.cars){
      c.model.visible=c.active&&dist(c,p)<[85,119,165][quality];
      if(!c.model.visible)continue;
      place(c.model,c);
      const shifted=groundCar(c.model,this.ground,c,dt);
      const driving=c===transfer?.car?transfer.elapsed>=transfer.walk:c===p.car;
      const who=driving?'player':c.task==='traffic'?'civilian':c.task==='patrol'&&!c.foot?'police':null;
      setCarOccupants(c.model,who,s.coat,driving&&s.crew.includes('mina'),driving&&s.crew.includes('tae'));
      if(shifted||c.task!=='parked'||c.speed||c.slip||c.collision)updateCar(c.model,dt,c.speed,c.steer,c.brake,c.task==='patrol',c.collision);
    }
    const show=(w,visible)=>{
      w.model.visible=w.shadow.visible=visible;
      if(!visible)return;
      place(w.model,w);w.model.position.y=road(w)?.01:.067;
      w.model.userData.lowDetail=dist(w,p)>9;
      animateActor(w.model,dt,w.speed,w.hp<=0?'down':w.aim?'aim':'walk');
    };
    for(const w of this.walkers)show(w,dist(w,p)<[29,44,65][quality]);
    for(const w of this.guards)show(w,w.active&&dist(w,p)<65);
    for(const c of this.cops)show(c.officer,c.active&&c.foot);
    for(const w of this.crew)show(w,w.active&&!p.car&&!transfer);
    if(transfer){
      const t=transfer;
      if(t.elapsed<t.walk){
        const a=t.actor;
        place(p.model,a);p.model.position.y=a.y??(road(a)?.01:.067);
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
          place(w.model,foot);w.model.position.y=foot.y??(road(foot)?.01:.067);
          w.model.visible=true;
          animateActor(w.model,dt,a.pace,'walk');
        }
        w.shadow.visible=w.model.visible;
      }
    }
    this.steam(this.cars,p,dt,quality);
    this.contacts.update(false);
    for(const f of this.trails)if(this.time>=f.userData.expire)f.visible=false;
    this.muzzle.intensity*=.52;
  }
}
