import test from 'node:test';
import assert from 'node:assert/strict';
import {dist,heading,offset,roads} from '../map.js';
import {footHit,walk} from '../street-physics.js';
import {patrolExit,pursuitTarget} from '../actors/pursuit.js';

// Eastbound Teheran-ro. A pursuing officer used to emerge through the hood
// and then walk straight through the other vehicle parked in this lane.
const {a,yaw}=roads[1443];
const at=(along,side=0)=>({...offset(a,yaw,51+along,-2.8+side),yaw});
const car=(type,along,side=0,turn=0)=>({...at(along,side),yaw:yaw+turn,type,active:true});
const world=()=>({time:0,cars:[car('police',-7.5)],props:[],walkers:[],crew:[],cops:[],guards:[],p:at(7)});

test('officers use a clear door or wait when surrounded',()=>{
  const life=world(),patrol=life.cars[0];
  const driver=patrolExit(patrol,life);
  assert.ok(!footHit(driver.x,driver.z,.35,life.cars));
  life.walkers.push({...driver,hp:90});
  const passenger=patrolExit(patrol,life);
  assert.ok(dist(passenger,driver)>2.9);
  life.cars.push(car('van',-7.5,-2.33),car('van',-7.5,2.33),car('sedan',-12.65),car('sedan',-2.35));
  assert.equal(patrolExit(patrol,life),undefined);
});

function pursue(life,w,hz){
  const {p,cars,props}=life;
  for(let i=0;i<8*hz&&dist(w,p)>1.87;i++){
    life.time+=1/hz;
    const next=pursuitTarget(w,p,life),dir=heading(w,next),step=Math.min(dist(w,next),3.47/hz);
    walk(w,step*Math.sin(dir),step*Math.cos(dir),.318,cars,props);
    assert.ok(!footHit(w.x,w.z,.317,cars,props),'walked through an obstacle');
  }
  assert.ok(dist(w,p)<=1.87,'did not reach arrest distance');
}

test('a pursuit rounds a parked car, closely spaced vehicles and a blocked door',()=>{
  for(const hz of [30,60,120]){
    const life=world();
    life.cars.push(car('hero',0));
    pursue(life,patrolExit(life.cars[0],life),hz);
    life.cars.splice(1,1,car('van',0,-1),car('sedan',.4,1.9,-.31));
    pursue(life,patrolExit(life.cars[0],life),hz);
    life.cars.splice(1,2,car('hero',0));
    life.p={...at(0),car:life.cars[1]};
    life.props.push({...at(-.18,1.56),kind:'bin'});
    pursue(life,at(-4.5,1.56),hz);
  }
});

test('on-foot pursuers go around loose cones and bins',()=>{
  for(const kind of ['cone','bin']){
    const life=world();
    life.props.push({...at(0),kind});
    pursue(life,at(-4.1),60);
  }
});
