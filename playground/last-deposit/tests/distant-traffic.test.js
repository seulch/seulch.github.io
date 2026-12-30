import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {dist,offset,roads} from '../map.js';
import {overlaps} from '../collision.js';
import {DistantTraffic} from '../distant-traffic.js';
import {avenueCars} from '../avenue-cars.js';
import {TrafficFlow,vehicleRange,driveTraffic,steerCar} from '../traffic.js';
import {fits,travel} from '../street-physics.js';

function scene(tier=2,id=1443){
  const r=roads[id],p={...offset(r.a,r.yaw,34,-1.8),yaw:r.yaw};
  const flow=new TrafficFlow(),distant=new DistantTraffic();
  const cars=Array.from({length:40},(_,serial)=>({
    active:false,pending:true,task:'traffic',type:serial%5?'sedan':'van',serial,
    x:p.x,z:p.z,speed:0,yaw:p.yaw,damage:[],
    model:{userData:{roof:1.48,finish:{paint:new T.Color(0x224466)},bulbs:new T.Vector4(1,0,1,0)}}
  }));
  flow.pool=cars;
  const l={flow,p,cars,distant,time:0,s:{free:true},crew:[],repair(c){c.recover=c.folded=0;},
    moveCar(c,dt,rate){return travel(c,dt,rate,this.cars);}};
  flow.allocate(l,tier);
  distant.tick(l,1/60);
  return l;
}

test('avenue drivers follow real carriageways, keep clear and stay outside the playable radius',()=>{
  for(const tier of [0,1,2]){
    const l=scene(tier),d=l.distant;
    const budget=[52,108,156][tier];
    assert.ok(d.cars.length>budget*.7&&d.cars.length<=budget);
    const starts=new Map(d.cars.map(q=>[q,{x:q.x,z:q.z}]));
    for(let i=0;i<240;i++){
      l.time+=1/30;d.tick(l,1/30);
      if(i%30)continue;
      for(const q of d.cars){
        assert.ok(q.path.r.width>=8.9&&(!q.path.r.oneway||q.path.dir>0));
        assert.ok(q.t>=0&&q.t<=q.path.r.len);
        assert.ok(dist(l.p,q)>vehicleRange[tier]-29&&dist(l.p,q)<d.radius+15);
        assert.ok(fits(q));
        for(const other of d.cars)if(other!==q)assert.ok(!overlaps(q,other));
      }
    }
    assert.ok(d.cars.filter(q=>starts.has(q)&&dist(starts.get(q),q)>14).length>budget*.18);
    const old=new Set(d.cars);
    Object.assign(l.p,roads[3970].a);d.tick(l,1/60);
    assert.ok(d.cars.length>10&&d.cars.every(q=>!old.has(q)));
  }
});

test('distant drivers brake before the stop line and accelerate on the same green as the lamps',()=>{
  const l=scene(),d=l.distant,q=d.cars.find(q=>q.path.light&&q.path.r.len>65&&q.t<q.path.r.len-q.path.light.line-20);
  assert.ok(q);
  const light=q.path.light,stop=q.path.r.len-light.line-3.15;
  q.t=stop-19;q.speed=8;q.commit=false;
  const clear={clearance:()=>Infinity};
  for(let i=0;i<88;i++)assert.ok(d.advance(q,32+16-light.phase+i*.114,.114,clear));
  assert.ok(q.brake&&q.speed<.01&&Math.abs(q.t-stop)<.01);
  for(let i=0;i<14;i++)assert.ok(d.advance(q,64-light.phase+i*.114,.114,clear));
  assert.ok(q.t>stop+2&&q.speed>3&&!q.brake);
});

test('a handoff preserves the rendered position and traffic state, and refuses an occupied lane',()=>{
  const l=scene(),d=l.distant;
  const q=d.cars.find(q=>q.path.next&&q.t>12&&q.t<q.path.r.len-10&&q.speed>6);
  const c=q.source;
  d.cars=[q];d.clock=.057;
  const old=offset(q,q.yaw,-1.5);
  q.oldX=old.x;q.oldZ=old.z;
  Object.assign(l.p,offset(q,q.yaw,d.inner-3),{yaw:q.yaw+Math.PI});
  assert.equal(d.occupied(q),true);
  const pose=d.pose(q,c.type);
  assert.ok(dist(pose,q)>.74);
  l.walkers=[{...old,active:true,hp:100}];
  assert.equal(d.promote(l,c,2),false);
  l.walkers=[];
  l.props=[{...pose,kind:'bin'}];
  assert.equal(d.promote(l,c,2),false);
  l.props=[];
  const other={...pose,active:true};
  l.cars.push(other);assert.equal(d.promote(l,c,2),false);
  l.cars.pop();
  l.flow.reserved={...offset(q,q.yaw,12),edge:q.path.r,dir:q.path.dir};
  assert.equal(d.promote(l,c,2),false);
  l.flow.reserved=null;
  assert.equal(d.promote(l,c,2),true);
  assert.ok(c.active&&!c.pending&&dist(c,pose)<1e-6&&c.edge===q.path.r);
  assert.equal(c.speed,q.speed);assert.equal(c.track,q.path.k);
  assert.equal(d.cars.length,0);assert.equal(d.promoted,1);
  assert.equal(d.promote(l,c,2),false);
});

test('traffic can enter the full driving simulation without creating another physical vehicle slot',()=>{
  const l=scene(),d=l.distant;
  l.flow.refresh(l,true);
  for(let i=0;i<900;i++){
    l.time+=1/30;l.flow.frame++;d.tick(l,1/30);l.flow.refresh(l);
    for(const c of l.cars)if(c.active)driveTraffic(c,l,1/30,steerCar);
    assert.ok(d.cars.length<=164&&l.cars.length===40);
  }
  assert.ok(d.promoted>1);
  assert.ok(l.cars.every(c=>!c.active||Number.isFinite(c.x+c.z+c.yaw+c.speed)));
});

test('the body and lamp batches reuse geometry and mask broken bulbs at distance',()=>{
  const l=scene(),parent=new T.Group(),show=avenueCars(T,parent,{});
  const [fleet,lamps]=parent.children.map(o=>o.geometry);
  show(l,2);
  assert.equal(fleet.instanceCount,lamps.instanceCount);
  assert.ok(fleet.instanceCount>100);
  const c=l.cars[1];Object.assign(c,offset(l.p,l.p.yaw,58),{active:true});
  show(l,2);
  assert.equal(lamps.instanceCount,fleet.instanceCount+1);
  assert.deepEqual(Array.from(lamps.attributes.power.array.slice(0,8)),[1,0,1,0,1,1,1,1]);
  assert.ok(parent.children.length===2&&parent.children[0].geometry===fleet);
  l.p.car=c;l.distant.cars.length=0;show(l,2);
  assert.ok(parent.children.every(o=>!o.visible));
});

test('transferred traffic stays solid in forward, reverse and offset crashes on all three tiers',()=>{
  let contacts=0;
  for(const id of [1443,1478,3970,4427,2849,2936,2613,4062])for(const tier of [0,1,2]){
    const l=scene(tier,id),d=l.distant;
    const incoming=d.cars.filter(q=>q.path.next&&q.t>9&&q.t<q.path.r.len-16&&q.speed>6);
    // Replay the same location with both gears and either bumper corner.
    // Each trial starts with the car outside physics, then recycles one slot.
    for(const q of incoming.slice(0,12)){
      const c=q.source;
      for(const speed of [42,-14])for(const hz of [15,30,60,120])for(const offsetX of [-1.08,0,1.08]){
        c.active=false;c.pending=true;d.cars=[q];
        Object.assign(l.p,offset(q,q.yaw,d.inner-3),{yaw:q.yaw+Math.PI});
        assert.ok(d.promote(l,c,tier));
        const a={...offset(c,c.yaw,10,offsetX),yaw:c.yaw+(speed<0?0:Math.PI),
          speed,type:'hero',task:'driver',active:true};
        if(!fits(a,[c]))continue; // No room to start the approach.
        const cars=[a,c],label=JSON.stringify({id,tier,speed,hz,offsetX,x:q.x,z:q.z});
        const initial=c.speed,alongX=Math.sin(c.yaw),alongZ=Math.cos(c.yaw);
        let hit;
        for(let i=0;i<hz&&!hit;i++){
          hit=travel(a,1/hz,0,cars).event||travel(c,1/hz,0,cars).event;
          assert.ok(!overlaps(a,c),label);
          assert.ok((a.x-c.x)*alongX+(a.z-c.z)*alongZ>0,label);
        }
        assert.ok(hit?.other===a||hit?.other===c,label);
        assert.ok(hit.loss>1&&c.speed<initial&&Math.abs(a.speed)<Math.abs(speed),label);
        contacts++;
      }
      c.active=false;
    }
  }
  assert.ok(contacts>=6000);
});
