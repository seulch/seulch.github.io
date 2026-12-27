// Build an approach in the car's own frame so the short path around its
// nose or boot stays clear of the bodywork. All distances are in metres.
import {delta,dist,offset,heading,road,inside,limits,clamp,mix} from './map.js';
import {carBox,diskHit} from './collision.js';

export const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
export function approach(car,start,entering,occupied=()=>false,passenger=null){
  const dx=start.x-car.x,dz=start.z-car.z;
  const c=Math.cos(car.yaw),s=Math.sin(car.yaw);
  const x=dx*c-dz*s,z=dx*s+dz*c;
  const front=passenger?.rear?(car.type==='van'?-.79:car.type==='tuner'?-1.29:-1.14):
    car.type==='van'?.17:car.type==='tuner'?-.42:-.23;
  const near=x<-.16?-1:1;
  const blocked=pt=>pt.x<limits.x1||pt.x>limits.x2||pt.z<limits.z1||pt.z>limits.z2||
    inside(pt.x,pt.z,.265)||occupied(pt,car);
  for(const side of passenger?[passenger.side]:[near,-near]){
    const foot=offset(car,car.yaw,front,1.45*side);
    if(blocked(foot))continue;
    foot.y=road(foot)?.01:.067;
    foot.yaw=entering?car.yaw-side*1.22:start.yaw;
    const path=[{x:start.x,z:start.z,yaw:start.yaw}];
    if(entering){
      const end=z>=0?1:-1;
      const corner=((car.type==='van'?2.97:2.72)+(passenger?.rear?.38:0))*end;
      if(side*x< -1.08&&Math.abs(z)<2.52)path.push(offset(car,car.yaw,corner,-side*1.57));
      if(side*x<1.13&&Math.abs(z)>1.78||path.length>1){
        path.push(offset(car,car.yaw,corner,side*(passenger?.rear?1.9:1.48)));
      }
      path.push(foot);
    }else path[0]=foot;
    let length=0;
    const nodes=[{...path[0],distance:0}];
    // Round the corner of the path instead of pivoting between two straight legs.
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i],next=path[i+1];
      if(next){
        const radius=Math.min(.53,dist(a,b)*.4,dist(b,next)*.4);
        const u=offset(b,heading(b,a),radius),v=offset(b,heading(b,next),radius);
        for(let j=0;j<=6;j++){
          const t=j/6,k=1-t;
          nodes.push({x:u.x*k*k+2*t*k*b.x+v.x*t*t,z:u.z*k*k+2*t*k*b.z+v.z*t*t});
        }
      }else nodes.push(b);
    }
    let valid=true;
    for(let i=1;i<nodes.length&&valid;i++){
      const a=nodes[i-1],b=nodes[i],d=dist(a,b);
      length+=d;b.distance=length;
      for(let j=1;j<=Math.ceil(d/.18);j++){
        const t=j/Math.ceil(d/.18);
        if(blocked({x:mix(a.x,b.x,t),z:mix(a.z,b.z,t)})){valid=false;break;}
      }
    }
    if(!valid)continue;
    const walk=length<.11?0:Math.min(1.52,.09+length/4.14);
    return {car,entering,foot,side,start:{...nodes[0],yaw:start.yaw},nodes,length,walk,
      duration:entering?.91:.81,elapsed:0,progress:0,pace:0,actor:{...nodes[0]},origin:{x:car.x,z:car.z,yaw:car.yaw}};
  }
  return null;
}

export function advance(transfer,dt,quick=false){
  const t=transfer;
  const previous=t.elapsed;
  t.elapsed+=dt*(quick?(t.elapsed<t.walk?1.36:1.45):1);
  t.progress=clamp((t.elapsed-t.walk)/t.duration,0,1);
  if(!t.walk||!t.length||previous>=t.walk)return;
  // Preserve an even middle stride with brief acceleration and braking.
  const ease=u=>u<.17?u*u/.34:u>.83?.83-(1-u)*(1-u)/.34:u-.085;
  const a=clamp(t.elapsed/t.walk,0,1),distance=t.length*ease(a)/.83;
  let i=1;
  while(i<t.nodes.length-1&&t.nodes[i].distance<distance)i++;
  const from=t.nodes[i-1],to=t.nodes[i];
  const u=(distance-from.distance)/Math.max(.0001,to.distance-from.distance);
  const p=t.actor,last=p.yaw;
  const x=mix(from.x,to.x,u),z=mix(from.z,to.z,u);
  // A clearance forecast only needs the 2D position. Skip road queries,
  // heading and pose interpolation for each previewed sample.
  if(t.predict){p.x=x;p.z=z;return;}
  t.pace=Math.hypot(x-p.x,z-p.z)/Math.max(.001,dt);
  p.x=x;p.z=z;p.y=road(p)?.01:.067;
  const angle=heading(from,to);
  const facing=angle+delta(angle,t.foot.yaw)*smooth((a-.73)/.27);
  p.yaw=last+delta(last,facing)*(1-Math.exp(-dt*21));
}

// Look ahead along the *timed* foot path, rather than treating every car
// in the next lane as an obstruction. The latch and open door also need
// clearance for the part of the turn when a rider is still outside.
export function crossingTraffic(t,cars,horizon=Infinity,quick=false){
  const end=t.walk+t.duration*(t.entering?.63:1)+(!t.entering?.13:0);
  const seconds=Math.min(horizon,end-t.elapsed);
  if(seconds<=0)return false;
  const origin=t.elapsed<t.walk?t.actor:t.foot;
  for(const c of cars){
    if(!c.active||c===t.car)continue;
    const speed=Math.hypot(c.speed||0,c.slip||0),spin=c.spin||0;
    if(!speed&&!spin&&t.elapsed===0&&horizon===Infinity)continue;
    const reach=3.35+seconds*speed+Math.min(t.length,seconds*8);
    if(Math.abs(c.x-origin.x)>reach||Math.abs(c.z-origin.z)>reach)continue;
    const cs=Math.cos(c.yaw),sn=Math.sin(c.yaw);
    const dx=sn*(c.speed||0)+cs*(c.slip||0),dz=cs*(c.speed||0)-sn*(c.slip||0);
    const count=Math.max(1,Math.ceil(seconds*(speed+Math.abs(spin)*2.8+8)/.29));
    const step=seconds/count,q={...t,actor:{...t.actor},predict:true},box={};
    const probe={type:c.type,model:c.model};
    for(let i=0;i<=count;i++){
      if(i)advance(q,step,quick);
      const seated=q.entering?q.progress:1-q.progress;
      if(seated>.63)continue;
      const a=q.elapsed<q.walk?q.actor:q.foot;
      const time=i*step;
      probe.x=c.x+dx*time;probe.z=c.z+dz*time;probe.yaw=c.yaw+spin*time;
      if(diskHit(a.x,a.z,(speed||spin) ? .39 : .27,carBox(probe,box)))return true;
    }
  }
  return false;
}

// A pass on the far side of a moving car must never be mistaken for the
// existing emergency exit used when a parked car is boxed in on both sides.
export function trafficDoor(car,start,entering,blocked,cars){
  const first=approach(car,start,entering,blocked);
  if(!first||!crossingTraffic(first,cars))return first;
  const avoid=(p,c)=>dist(p,first.foot)<.01||blocked(p,c);
  const other=approach(car,start,entering,avoid);
  if(other&&!crossingTraffic(other,cars))return other;
  return false;
}

// A crew member uses the opposite door and finishes with the driver. If a
// wall obstructs that door or a companion is still a block away, keep the
// existing off-camera regroup instead of pulling a body through the wall.
export function passengerRoute(driver,member,index,blocked){
  const {car,side,entering,foot}=driver;
  const start=entering?member:foot;
  if(entering&&dist(member,car)>9.5)return null;
  const route=approach(car,start,entering,blocked,{side:-side,rear:!!index});
  if(!route)return null;
  if(entering){
    // The back passenger trails the front passenger by a fraction of a step.
    route.walk=Math.max(driver.walk,Math.min(driver.walk+.26,route.length/5.65));
    if(route.length>.01&&route.walk<.05)route.walk=.05;
    if(route.length<.01)route.walk=0;
    route.duration=driver.walk+driver.duration-route.walk;
  }else route.duration=driver.duration;
  return route;
}

// Separating axes of a line segment and an oriented, expanded car footprint.
// This is also used for short detours by crew leaving the far-side doors.
export function crossesVehicle(a,b,c){
  const sn=Math.sin(c.yaw),cs=Math.cos(c.yaw);
  const x=(a.x-c.x)*cs-(a.z-c.z)*sn,z=(a.x-c.x)*sn+(a.z-c.z)*cs;
  const u=(b.x-c.x)*cs-(b.z-c.z)*sn,v=(b.x-c.x)*sn+(b.z-c.z)*cs;
  const width=1.325,length=2.72;
  if(Math.min(x,u)>width||Math.max(x,u)<-width||Math.min(z,v)>length||Math.max(z,v)<-length)return false;
  return Math.abs(x*v-u*z)<width*Math.abs(z-v)+length*Math.abs(x-u);
}
export function walkAround(a,b,car){
  // A rectangle can always be bypassed using at most two adjacent corners.
  // A little extra room lets the shoulders start turning before the shoes.
  const corners=[[-1,-1],[-1,1],[1,1],[1,-1]].map(([s,e])=>offset(car,car.yaw,e*3.15,s*1.77));
  let next=null,score=Infinity;
  for(let i=0;i<4;i++){
    const p=corners[i],d=dist(a,p);
    if(d<.16||crossesVehicle(a,p,car)||inside(p.x,p.z,.34))continue;
    for(const j of [i,(i+1)%4,(i+3)%4]){
      const q=corners[j];
      if(crossesVehicle(q,b,car)||inside(q.x,q.z,.34))continue;
      const cost=d+dist(p,q)+dist(q,b);
      if(cost<score){next=p;score=cost;}
    }
  }
  return next||b;
}

// Probe short arcs around obstructions at shoulder height. Score the
// second leg too, so a straight approach into the same wall cannot win.
export function crewDetour(a,b,blocked){
  const yaw=heading(a,b);
  let best=null,score=Infinity;
  for(const sign of [1,-1])for(const angle of [.56,.97,1.31,1.64,2.08,2.55]){
    const dir=yaw+sign*angle;
    for(let n=1;n<=8;n++){
      const q=offset(a,dir,n*.23);
      if(blocked(q.x,q.z))break;
      if(n<4)continue;
      const ahead=heading(q,b),d=dist(q,b);
      let reach=0;
      for(;reach<Math.min(d,2.26);reach+=.23){
        const t=offset(q,ahead,reach+.12);
        if(blocked(t.x,t.z))break;
      }
      const cost=d+n*.23*.71+angle*.12-reach*.88;
      if(cost<score){best=q;score=cost;}
    }
  }
  return best;
}
