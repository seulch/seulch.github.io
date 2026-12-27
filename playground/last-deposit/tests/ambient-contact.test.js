import test from 'node:test';
import assert from 'node:assert/strict';
import {places,roads,dist,offset,road,rng} from '../map.js';
import {fits,footHit,spawnFits,travel} from '../street-physics.js';
import {patrolPosition} from '../traffic.js';

function street(p,cars=[]){
  return {p,cars,props:[],walkers:[],cops:[],guards:[],crew:[]};
}

test('dispatch on Teheran-ro clears the queue, parked cars and all earlier units',()=>{
  // In a five-unit pursuit the second cruiser used to spawn nose-to-nose
  // inside this passing car. Its centre point alone was clear.
  const p={x:784.46082049,z:-206.16088843,yaw:2.118258094};
  const traffic={x:834.18062301,z:-225.20832432,yaw:1.93965059,type:'sedan',active:true};
  const old={x:836.79932107,z:-226.33850264,yaw:-1.202833435,type:'police'};
  assert.ok(fits(traffic)&&fits(old)&&!fits(old,[traffic]));
  const rand=rng(4717);
  for(const at of [p,...Object.values(places)]){
    const parked=places[at.id]?.parking;
    const life=street({...at,yaw:at.yaw??rand()*Math.PI*2},[traffic]);
    if(parked)life.cars.push({...parked,type:'van',active:true});
    for(let i=0;i<5;i++){
      const pos=patrolPosition(life,i);
      assert.ok(pos,`missing patrol ${i} at ${at.id||'Teheran-ro'}`);
      const car={...pos,type:'police',active:true};
      assert.ok(dist(car,at)>=30&&road(car)&&fits(car,life.cars));
      life.cars.push(car);
    }
  }
});

test('a fully occupied dispatch area stays blocked until a space clears',()=>{
  const r=roads[1478],life=street({...offset(r.a,r.yaw,51,-2.8),yaw:r.yaw});
  for(let i=0;i<24;i++){
    const pos=patrolPosition(life,0);
    if(!pos)break;
    life.cars.push({...pos,type:'sedan',active:true});
  }
  assert.ok(life.cars.length>1);
  assert.equal(patrolPosition(life,0),undefined);
  life.cars[0].active=false;
  assert.ok(patrolPosition(life,0));
});

test('recycling respects a crossing, an officer, a fallen walker and a loose bin',()=>{
  const r=roads[1443],pos=offset(r.a,r.yaw,51,-2.8);
  const car={...pos,type:'van',yaw:r.yaw};
  const life=street({...r.a,yaw:r.yaw}),w={...offset(pos,r.yaw,2.7),active:true,hp:100};
  assert.ok(spawnFits(car,life));
  life.walkers.push(w);assert.ok(!spawnFits(car,life));
  w.hp=0;assert.ok(!spawnFits(car,life));life.walkers.pop();
  life.cops.push({active:true,officer:w,foot:true});assert.ok(!spawnFits(car,life));
  life.cops[0].foot=false;assert.ok(spawnFits(car,life));
  life.props.push({...pos,kind:'bin',yaw:r.yaw,tilt:0});assert.ok(!spawnFits(car,life));
  life.props[0].crushed=true;assert.ok(spawnFits(car,life));
});

test('forward and reversing AI cannot wedge standing people through the bank glass',()=>{
  const wall=places.bank.lot,base=offset(wall,wall.yaw,wall.l/2);
  for(const hz of [12,30,60,144])for(const dir of [1,-1]){
    for(const role of ['walkers','crew','guards','officer']){
      const w={...offset(base,wall.yaw,.33),yaw:wall.yaw,hp:100,speed:0,active:true};
      const c={...offset(w,wall.yaw,3.6),type:role==='crew'?'van':'police',yaw:wall.yaw+(dir>0?Math.PI:0),
        active:true,task:role==='walkers'?'patrol':'traffic',speed:9*dir};
      const life=street({},[c]);
      if(role==='officer')life.cops.push({active:true,foot:true,officer:w});
      else life[role].push(w);
      assert.ok(fits(c)&&!footHit(w.x,w.z,.318,[c]));
      let stopped=false;
      for(let frame=0;frame<hz/2;frame++){
        const result=travel(c,1/hz,0,life.cars,life.props,null,null,null,life);
        if(result.blocked===w)stopped=true;
        assert.ok(!footHit(w.x,w.z,.318,[c]));
        assert.ok(fits(c));
      }
      assert.ok(stopped&&c.brake&&c.speed===0);
      assert.equal(w.hp,100);assert.ok(!w.struck);
    }
  }
});

test('a shunted, sliding parked car deflects a bystander but ignores hidden passengers',()=>{
  const r=roads[1443],origin=offset(r.a,r.yaw,51,-2.8);
  for(const hidden of [false,true]){
    const w={...origin,yaw:r.yaw,active:true,hp:100,slot:3};
    const c={...offset(origin,r.yaw,0,-2.3),type:'sedan',yaw:r.yaw,speed:0,slip:8,
      task:'parked',active:true};
    const life=street({car:hidden?{}:null},[c]);
    life[hidden?'crew':'walkers'].push(w);
    for(let i=0;i<14;i++){
      travel(c,1/30,0,[c],[],null,null,null,life);
      if(!hidden)assert.ok(!footHit(w.x,w.z,.318,[c]));
    }
    if(hidden)assert.equal(dist(w,origin),0);
    else assert.ok(dist(w,origin)>.4&&w.brace>.5&&c.brake);
  }
});
