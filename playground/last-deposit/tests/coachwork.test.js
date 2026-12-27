import test from 'node:test';
import assert from 'node:assert/strict';
import {dimensions} from '../collision.js';
import {fresh,validate,restore} from '../session.js';
import {coachwork,fleetStyle,fleetBody,fleetPlate,validFleet} from '../vehicles/fleet.js';

test('short traffic pools include the two new profiles and retain unmodified saloons',()=>{
  const slots=Array.from({length:20},(_,i)=>fleetStyle('sedan',i));
  assert.deepEqual([...new Set(slots.slice(0,5))].sort(),['','crossover','estate','liftback']);
  assert.equal(slots.filter(style=>style==='crossover').length,6);
  assert.equal(slots.filter(style=>style==='liftback').length,4);
  assert.equal(fleetStyle('sedan',undefined),'');
  for(const kind of Object.keys(coachwork)){
    const available=new Set(Array.from({length:10},(_,i)=>fleetStyle(kind,i)));
    assert.deepEqual(available,new Set(['',...coachwork[kind]]));
  }
});

test('tailgate, roof and windscreen profiles keep the donor floorpan and mirror mounts',()=>{
  const original=dimensions('sedan'),top=z=>.931-.02*z;
  for(const style of ['crossover','liftback']){
    const body=fleetBody({...original,top},style);
    assert.equal(body.W,original.W);
    assert.equal(body.L,original.L);
    assert.equal(body.crown,original.roof+(style==='crossover'?.17:0));
    assert.ok(-body.L<body.rearBase&&body.rearBase<body.deck&&body.deck<body.rearCrown);
    assert.ok(body.top(-1.94)>top(-1.94));
    assert.ok(body.top(-1.94)<body.crown-.35);
    for(const z of [.814,.932,1.192,body.L])assert.equal(body.top(z),top(z));
  }
  assert.equal(fleetBody({...original,top},'').top,top);
});

test('registration textures stay clear of other plates and the untextured paint sample',()=>{
  const rows=Object.values(coachwork).flat().map(fleetPlate).sort((a,b)=>a[1]-b[1]);
  let end=20;
  for(const [x,y,w,h] of rows){
    assert.ok(x>=0&&x+w<=126&&y>end+4);
    end=y+h;
  }
  assert.ok(end<265);
});

test('a crossover and liftback round-trip independently in a saved vehicle swap',async()=>{
  const s=fresh(true);
  s.car={...s.car,type:'sedan',fleet:{style:'crossover',color:0xc91e23}};
  s.required={...s.car,fleet:{style:'liftback',color:0x091852}};
  for(let i=0;i<2;i++){
    const copy=await restore(new Blob([JSON.stringify(s)]));
    assert.deepEqual(copy.car.fleet,s.car.fleet);
    assert.deepEqual(copy.required.fleet,s.required.fleet);
    assert.equal(copy.version,1);
    for(const type of ['van','taxi','hero','tuner','police'])assert.equal(validFleet(type,copy.car.fleet),false);
    [s.car,s.required]=[s.required,s.car];
  }
  assert.throws(()=>validate({...s,car:{...s.car,fleet:{style:['liftback'],color:0}}}),/checkpoint/);
});
