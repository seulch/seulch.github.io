import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {offset,dist,roads} from '../map.js';
import {fresh,validate} from '../session.js';
import {trafficDoor,crossingTraffic,advance} from '../transfer.js';
import {travel,footHit} from '../street-physics.js';

// Exercise the real StreetLife transfer and checkpoint methods headlessly.
// There are no GPU resources on the stand-in parked vehicle.
const three=new URL('../vendor/three.module.min.js',import.meta.url).href;
const addons=new URL('../vendor/addons/',import.meta.url).href;
register('data:text/javascript,'+encodeURIComponent(`
  export function resolve(id,ctx,next){
    return next(id==='three'?${JSON.stringify(three)}:id.replace(/^three\\/addons\\//,${JSON.stringify(addons)}),ctx);
  }
`));
const {StreetLife}=await import('../street-life.js');
const road=roads[1478],yaw=road.yaw,o=offset(road.a,yaw,85,-1.61);
const car=(along,side,speed=0)=>({...offset(o,yaw,along,side),yaw,type:'hero',active:true,
  speed,task:'parked',damage:[],hp:100,model:{userData:{}}});
const driver={...offset(o,yaw,0,4.7),yaw:yaw-Math.PI/2};
const free=()=>false;

test('a sliding or reversing vehicle cannot sweep across an entry path on Teheran-ro',()=>{
  for(const sign of [-1,1])for(const type of ['van','hero','sedan']){
    const ride=car(0,0),moving=car(-sign*6.5,3.22,sign*13);moving.type=type;
    assert.equal(trafficDoor(ride,driver,true,free,[ride,moving]),false);
    moving.speed*=-1;
    assert.ok(trafficDoor(ride,driver,true,free,[ride,moving]));
    moving.active=false;moving.speed*=-1;
    assert.ok(trafficDoor(ride,driver,true,free,[ride,moving]));
  }
});

test('choose the protected exit or wait in the seat when both sides are threatened',()=>{
  for(const sign of [-1,1]){
    const ride=car(0,0),busy=car(-6.5,sign*2.34,13),other=car(6.5,-sign*2.37,-13);
    const q=offset(o,yaw,0,sign*1.74);
    assert.equal(trafficDoor(ride,q,false,free,[ride,busy]).side,-sign);
    assert.equal(trafficDoor(ride,q,false,free,[ride,busy,other]),false);
    assert.equal(trafficDoor(ride,q,false,()=>true,[ride]),null);
    busy.speed=0;busy.slip=0;
    assert.equal(trafficDoor(ride,q,false,free,[ride,busy]).side,sign);
  }
});

test('a sideways skid is considered and looking ahead never consumes a walking frame',()=>{
  const ride=car(0,0),moving=car(0,9);moving.slip=-15;
  const t=trafficDoor(ride,driver,true,free,[ride]);
  const actor={...t.actor};
  assert.equal(crossingTraffic(t,[ride,moving]),true);
  assert.deepEqual(t.actor,actor);assert.equal(t.elapsed,0);
  moving.slip=15;
  assert.equal(crossingTraffic(t,[ride,moving]),false);
});

test('late threats interrupt once, drop queued F and save on the correct side of the door',()=>{
  for(const hz of [30,60,144])for(const quick of [false,true]){
    for(const [entering,seconds,inCar] of [[true,.20,false],[false,.31,true],[false,.52,false]]){
      const ride=car(0,0),moving=car(-3.7,entering?3.22:2.29,13);
      const t=trafficDoor(ride,entering?driver:{...offset(o,yaw,0,1.74),yaw},entering,free,[ride]);
      const life=Object.assign(Object.create(StreetLife.prototype),{
        p:{...(entering?o:t.foot),car:entering?ride:null,yaw,model:{}},
        s:fresh(),ride,cars:[ride,moving],props:[],crew:[],audio:{fx(){}}
      });
      life.startTransfer(t,free);t.next='KeyF';
      if(entering)ride.task='driver';
      advance(t,seconds);
      let saved=0;
      life.onTransferInterrupted=()=>{
        assert.equal(life.boarding,null);assert.equal(t.next,null);
        life.snapshot();const checkpoint=validate(life.s);
        assert.equal(checkpoint.driving,inCar);assert.ok(dist(checkpoint.checkpoint,life.p)<1e-6);
        saved++;
      };
      assert.ok(life.transferStep(1/hz,quick));assert.equal(saved,1);
      assert.equal(!!life.p.car,inCar);assert.equal(life.transferStep(1/hz,quick),false);
      for(let i=0;i<hz*.82;i++){
        travel(moving,1/hz,0,life.cars,[],null,null,inCar?null:life.p);
        if(!inCar)assert.equal(footHit(life.p.x,life.p.z,.30,life.cars),undefined);
      }
      assert.equal(saved,1);
    }
  }
});

test('pressing F cannot claim a car through traffic and works as soon as the lane clears',()=>{
  const ride=car(0,0),moving=car(-6.5,3.22,13);
  const life=Object.assign(Object.create(StreetLife.prototype),{
    p:{...driver,car:null,model:{}},ride,s:fresh(),cars:[ride,moving],props:[],crew:[],
    audio:{fx(){}},say(message){this.message=message;}
  });
  assert.equal(life.switchCar(),undefined);
  assert.match(life.message,/traffic/);assert.equal(life.p.car,null);
  assert.equal(ride.task,'parked');assert.equal(life.boarding,undefined);
  Object.assign(moving,offset(o,yaw,9,3.22));
  assert.equal(life.switchCar(),ride);
  for(let i=0;i<150&&life.boarding;i++)life.transferStep(1/60,false);
  assert.equal(life.boarding,null);assert.equal(life.p.car,ride);
  assert.equal(ride.task,'driver');
});
