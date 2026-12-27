import test from 'node:test';
import assert from 'node:assert/strict';
import * as map from '../map.js';
import {streetPlan} from '../street-obstacles.js';
import {travel} from '../street-physics.js';
import {vehicleHit,carBox} from '../collision.js';
import {roadLanes,signalFor,signalState,TrafficFlow,driveTraffic} from '../traffic.js';

const {abs,cos,sin,PI}=Math;
const {roads,offset,dist}=map;
const e=roads[1478],dt=1/60;
function location(r,k,t){
  return offset(r.a,r.yaw,t,roadLanes(r).lane(k+.5,t));
}
function car(r,k,t,speed=10){
  const lane=-roadLanes(r).lane(k+.5,r.len);
  return {...location(r,k,t),edge:r,dir:1,end:r.b,track:k,bearing:r.yaw,yaw:r.yaw,lane,
    goal:offset(r.b,r.yaw,0,-lane),type:'sedan',active:true,model:{},task:'traffic',serial:1,
    speed,cruise:speed,steer:0,stuck:0,cool:0,changed:0,signal:signalFor(r,1)};
}
function scene(p,cars=[]){
  const flow=new TrafficFlow();
  return {p,cars,flow,time:0,crew:[],s:{free:true},repair(c){c.recover=c.folded=0;},
    moveCar(c,hz,rate){return travel(c,hz,rate,this.cars);}};
}
function advance(life,c){
  life.time+=dt;life.flow.frame++;life.flow.refresh(life);
  driveTraffic(c,life,dt,()=>0);
}

test('every signal head uses a stop line, amber phase and clearance time',()=>{
  let n=0;
  for(const block of streetPlan(map).sectors.values())for(const q of block.roads){
    for(const dir of [1,-1]){
      if((dir===1?q.endSignal:q.startSignal)==null)continue;
      const s=signalFor(q.piece,dir);n++;
      assert.ok(abs(s.line-4.96-(dir===1?q.finish:q.begin))<1e-5);
      const origin=32-s.phase;
      assert.equal(signalState(origin+5,s.phase),3);
      assert.equal(signalState(origin+14,s.phase),1);
      assert.equal(signalState(origin+15.65,s.phase),0);
      assert.equal(signalState(origin+21,s.phase),0);
      assert.equal(signalState(origin+33,s.phase),3);
    }
  }
  assert.ok(n>600);
});

test('a stopped queue waits behind the stripe and rolls out in order under green',()=>{
  const front=car(e,1,e.len-40),rear=car(e,1,e.len-57);
  const life=scene({...e.a,yaw:e.yaw},[front,rear]);
  life.time=(16-front.signal.phase+32)%32;
  const step=()=>{
    life.time+=dt;life.flow.frame++;
    for(const c of life.cars)driveTraffic(c,life,dt,()=>0);
    assert.ok(!vehicleHit(carBox(front),carBox(rear)));
  };
  for(let i=0;i<12*60;i++)step();
  assert.equal(front.speed,0);assert.equal(rear.speed,0);
  const gap=(e.b.x-front.x)*sin(e.yaw)+(e.b.z-front.z)*cos(e.yaw)-front.signal.line;
  assert.ok(gap>2.35&&gap<3.2);
  for(let i=0;i<6*60;i++)step();
  assert.ok(front.speed>rear.speed&&rear.speed>1);
});

test('a police car approaching from behind gets a clear lane, but a blind-spot car prevents a merge',()=>{
  for(const blocked of [false,true]){
    const leader=car(e,2,58),cop=car(e,2,43,17);cop.task='patrol';
    const life=scene({...e.a,yaw:e.yaw},[leader,cop]);
    if(blocked)life.cars.push(car(e,1,56),car(e,3,56));
    advance(life,leader);
    assert.equal(leader.track,blocked?2:1);
    assert.ok(leader.brake&&leader.speed<10);
  }
});

test('a loaded save facing across Teheran-ro has a clear two-second approach and populated lanes',()=>{
  const r=roads[1443],sample=map.streetSamples.filter(q=>q.edge===r)[1];
  const yaw=r.yaw-PI/2,light=offset(sample,r.yaw,0,-7),pose={...offset(light,yaw,-10.5),yaw};
  for(const quality of [0,1,2]){
    const player={...pose,active:true,type:'hero',task:'driver',speed:0};
    const life=scene({...pose,car:player},[player]);
    for(let i=0;i<40;i++){
      const c={type:i%4?'sedan':'van',task:'traffic',active:false,model:{},serial:i};
      life.flow.pool.push(c);life.cars.push(c);
    }
    life.flow.allocate(life,quality);life.flow.refresh(life,true);
    const live=life.flow.pool.filter(c=>c.active);
    assert.equal(live.length,[23,34,40][quality]);
    assert.ok(new Set(live.filter(c=>c.edge.name===r.name).map(c=>c.track)).size>=3);
    for(const c of live){
      assert.ok(!c.edge.oneway||c.dir===1);
      assert.ok(dist(player,c)>=36);
      for(let i=0;i<=20;i++){
        const carAt=offset(c,c.yaw,c.speed*i*.1),driverAt=offset(player,yaw,Math.min(8,.033*i*i));
        assert.ok(dist(carAt,driverAt)>5.5);
      }
    }
  }
});

test('motorists predict a crossing from actual lateral movement, even while the player looks away',()=>{
  const r=roads[1443],line=location(r,1,53);
  for(const sign of [-1,1]){
    const c=car(r,1,41,13.2);
    const p={...offset(line,r.yaw,0,sign*3),yaw:r.yaw};
    const life=scene(p,[c]);life.flow.allocate(life,0);life.flow.refresh(life,true);
    let closest=Infinity;
    for(let i=0;i<85;i++){
      Object.assign(p,offset(line,r.yaw,0,sign*(3-i*dt*2.6)));
      advance(life,c);
      closest=Math.min(closest,dist(c,p));
    }
    assert.ok(closest>2.8&&c.speed<1);
    Object.assign(p,offset(line,r.yaw,0,-sign*7));
    for(let i=0;i<120;i++)advance(life,c);
    assert.ok(c.speed>3);
  }
});

function parkTraffic(quality){
  const life=scene({x:517.99,z:-542.93,yaw:0}),flow=life.flow;
  life.time=80;
  for(let i=0;i<40;i++){
    const c={type:i%4?'sedan':'van',task:'traffic',active:false,pending:true,model:{},serial:i};
    flow.pool.push(c);life.cars.push(c);
  }
  flow.allocate(life,quality);flow.refresh(life,true);
  const tried=[],place=flow.place.bind(flow);
  flow.place=(l,c,initial)=>{tried.push(c.serial);return place(l,c,initial);};
  const tick=()=>{life.time+=dt;flow.frame++;flow.refresh(life);};
  const count=()=>flow.pool.filter(c=>c.active).length;
  return {life,flow,tick,tried,count};
}

test('an empty park sleeps until movement or a wider traffic radius makes a road reachable',()=>{
  const {life,flow,tick,tried,count}=parkTraffic(0);
  assert.equal(count(),0);
  for(let i=0;i<600;i++){life.p.yaw+=.02;tick();}
  assert.equal(tried.length,0);
  flow.allocate(life,2);tick();
  assert.ok(count()>0);
  assert.ok(tried.length<=2);
});

test('sparse roads share retries across cars and fill promptly on returning to the avenue',()=>{
  const to=location(roads[1443],1,53);
  for(const quality of [0,1,2]){
    const {life,flow,tick,tried,count}=parkTraffic(quality);
    const pending=flow.pool.filter(c=>c.serial<flow.limit&&c.pending);
    for(let i=0;i<600;i++)tick();
    assert.ok(tried.length<65);
    if(quality)for(const c of pending)assert.ok(tried.includes(c.serial));
    const from={...life.p},steps=Math.ceil(dist(from,to)/3.5);
    for(let i=1;i<=steps;i++){
      const before=tried.length;
      life.p.x=from.x+(to.x-from.x)*i/steps;life.p.z=from.z+(to.z-from.z)*i/steps;
      tick();
      assert.ok(tried.length-before<=2);
    }
    for(let i=0;i<24;i++)tick();
    assert.equal(count(),flow.limit);
    for(const c of flow.pool)if(c.active)assert.ok(dist(c,life.p)<[124,164,187][quality]);
  }
});

test('drivers follow the painted lane grid through every cut in a divided road',()=>{
  let samples=0;
  for(const tile of streetPlan(map).sectors.values())for(const {piece} of tile.roads){
    const source=roads[piece.id],plan=roadLanes(source);
    if(!plan.paired||piece===source)continue;
    const paint=roadLanes(piece),start=dist(source.a,piece.a);
    assert.equal(plan.count,paint.count,source.name+' #'+source.id);
    if(start>.01)assert.ok(plan.cuts.some(z=>abs(z-start)<1e-5));
    for(let i=0;i<plan.count;i++)for(let j=0;j<=5;j++){
      const z=piece.len*j/5;
      assert.ok(abs(plan.lane(i+.5,z+start)-paint.lane(i+.5,z))<1e-5);
      samples++;
    }
  }
  assert.ok(samples>100);
  assert.equal(roadLanes(roads[2936]).count,3);
  const pinch=roads[4427],p=roadLanes(pinch),z=pinch.len/2;
  assert.ok(p.lane(4.5,z)<p.left(z)-p.busWidth-1.4);
});

test('a slow crossing car and a fast arrival take turns on the actual unsignalled side street',()=>{
  const a=roads[2119],b=roads[2116];
  const fast=car(a,0,a.len-14,7.42),slow=car(b,0,b.len-4.4,1.98);
  fast.serial=25;slow.serial=26;
  const life=scene({...a.a,yaw:a.yaw},[fast,slow]);
  for(let i=0;i<8*60;i++){
    life.time+=dt;life.flow.frame++;
    for(const c of life.cars)driveTraffic(c,life,dt,()=>0);
    assert.ok(!vehicleHit(carBox(fast),carBox(slow)));
    assert.equal(fast.cool+slow.cool,0);
  }
  for(const c of life.cars){
    const beyond=(c.x-a.b.x)*sin(c.yaw)+(c.z-a.b.z)*cos(c.yaw);
    assert.ok(beyond>4,'neither car should gridlock in the crossing');
  }
});

test('traffic approaches from beyond the visible avenue and avoids a one-way map cutoff',()=>{
  for(const quality of [0,1,2])for(const r of [roads[4062],roads[1444]]){
    const p={...location(r,1,37),yaw:r.yaw};
    const life=scene(p),{flow}=life;
    life.time=60;
    flow.allocate(life,quality);
    let forward=0;
    for(let i=0;i<20;i++){
      const c={type:'sedan',serial:1,model:{},task:'traffic'};
      assert.ok(flow.place(life,c,false));
      assert.notEqual(c.edge.id,4986);
      assert.notEqual(c.edge.id,4062);
      if((c.x-p.x)*sin(p.yaw)+(c.z-p.z)*cos(p.yaw)>0){
        assert.ok(dist(c,p)>[85,119,165][quality]);
        forward++;
      }
    }
    if(r.id===1444)assert.ok(forward>0);
  }
});
