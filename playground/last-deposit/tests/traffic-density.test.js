import test from 'node:test';
import assert from 'node:assert/strict';
import {roads,places,offset,dist,clear} from '../map.js';
import {travel,fits} from '../street-physics.js';
import {driveTraffic,steerCar,TrafficFlow,vehicleRange} from '../traffic.js';

const {abs,sin,cos}=Math;
function street(pose,free){
  const player={...pose,type:'hero',task:'driver',active:true,speed:0};
  const flow=new TrafficFlow();
  const life={p:{...pose,car:player},cars:[player],walkers:[],crew:[],flow,time:0,s:{free},
    repair(){},
    moveCar(c,dt,rate){
      return travel(c,dt,rate,this.cars,[],null,(car,event)=>{
        assert.notEqual(event.other,player,'ambient traffic hit the parked player');
        assert.ok(event.loss<2.5,'traffic crashed during ordinary driving');
      });
    }};
  for(let serial=0;serial<40;serial++){
    const c={task:'traffic',type:serial%4?'sedan':'van',serial,active:false,model:{},pending:true};
    life.cars.push(c);flow.pool.push(c);
  }
  flow.allocate(life,1);flow.refresh(life,true);
  return life;
}

// Count only moving cars in the foreground with unobstructed sightlines.
// The earlier opening protection stopped the entire neighbourhood, even
// when the physical pool reported 34 active vehicles.
function sample(life){
  const {p,flow}=life,s=sin(p.yaw),f=cos(p.yaw);
  let moving=0,empty=0,stuck=0,samples=0;
  const hz=30,dt=1/hz;
  for(let i=1;i<=70*hz;i++){
    life.time+=dt;flow.frame++;flow.refresh(life);
    for(const c of flow.pool)if(c.active)driveTraffic(c,life,dt,steerCar);
    if(i%hz||i<=10*hz)continue;
    let seen=0;
    for(const c of flow.pool){
      if(!c.active)continue;
      assert.ok(fits(c,life.cars),'physical vehicle overlaps scenery or another car');
      if(c.stuck>8)stuck++;
      const x=c.x-p.x,z=c.z-p.z;
      if(c.speed>1&&abs(x*f-z*s)<(x*s+z*f)*.92+6&&
          dist(c,p)<vehicleRange[flow.quality]&&clear(p,c,.05))seen++;
    }
    if(!seen)empty++;
    moving+=seen;samples++;
  }
  return {empty,mean:moving/samples,stalled:stuck/samples};
}

for(const free of [false,true])test('garage lane stays live in '+(free?'free roam':'the opening chapter'),()=>{
  const life=street(places.garage.parking,free);
  assert.equal(life.flow.reserved.edge,roads[2613]);
  assert.equal(life.flow.reserved.dir,1);
  const stats=sample(life);
  assert.ok(stats.empty<10&&stats.mean>3&&stats.stalled<3,JSON.stringify(stats));
  life.p.car.speed=2;life.flow.refresh(life);
  assert.equal(life.flow.reserved,null);
});

test('COEX carries traffic through repeated green waves within the normal pool budget',()=>{
  const r=roads[1443],life=street({...offset(r.a,r.yaw,Math.min(r.len*.36,57),-1.61),yaw:r.yaw},true);
  const stats=sample(life);
  assert.equal(life.flow.limit,34);
  assert.ok(stats.empty<10&&stats.mean>5.5,JSON.stringify(stats));
});

test('recycling offers a slot to an approaching distant car before sampling new spawn points',()=>{
  const life=street(places.garage.parking,true),flow=life.flow;
  let promoted=0;
  life.distant={promote(owner,target,quality){
    assert.equal(owner,life);assert.equal(target,flow.pool[2]);assert.equal(quality,1);
    promoted++;return true;
  }};
  flow.refresh(life,true);
  assert.equal(flow.place(life,flow.pool[39],false),false);
  assert.equal(promoted,0);
  assert.equal(flow.place(life,flow.pool[2],false),true);
  assert.equal(promoted,1);
});
