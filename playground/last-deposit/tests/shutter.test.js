import test from 'node:test';
import assert from 'node:assert/strict';
import {shutterWeight} from '../shutter.js';

function setup(){
  const car={speed:25},history={view:new Float64Array(16)};
  const view=Float64Array.from([1,0,0,0,0,1,0,0,0,0,1,0,0,1.5,0,1]);
  const step=(c=car,dt=1/60,fov=62)=>shutterWeight(history,c,view,fov,dt);
  return {step,car,view};
}
test('the simulated exposure stays constant between 30 and 90 fps and eases out at low speed',()=>{
  const {step,car}=setup();
  assert.equal(step(),0);
  for(const rate of [30,60,90]){
    const weight=step(car,1/rate);
    assert.ok(Math.abs(weight/rate-1/146)<1e-8);
  }
  assert.equal(step(car,.001),.65);
  car.speed=15;
  assert.ok(Math.abs(step()-30/146)<1e-8);
  car.speed=8;
  assert.equal(step(),0);
});
test('no exposure during collisions, camera cuts, reduced motion or vehicle changes',()=>{
  const {step,view,car}=setup();
  step();assert.ok(step()>0);
  car.collision={age:.1};assert.equal(step(),0);
  car.collision.age=.5;assert.ok(step()>0);
  view[12]=41;assert.equal(step(),0);
  assert.ok(step()>0);
  view[10]=-1;assert.equal(step(),0);
  assert.equal(step(car,.08),0);
  assert.equal(step(car,0),0);
  assert.equal(step(car,1/60,54),0);
  assert.equal(step(null),0);
  assert.equal(step(),0);
  assert.ok(step()>0);
  assert.equal(step({...car}),0);
});
