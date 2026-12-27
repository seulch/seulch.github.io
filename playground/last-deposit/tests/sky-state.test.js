import test from 'node:test';
import assert from 'node:assert/strict';
import {skyState} from '../sky-state.js';

const noon=12+32/60;
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,`${a} != ${b}`);

test('the Gangnam sun rises in the east and reaches its maximum to the south',()=>{
  const dawn=skyState(noon-6,0),peak=skyState(noon,0),evening=skyState(noon+6,0);
  assert.ok(dawn.x>.9&&evening.x<-.9);
  close(peak.x,0);
  assert.ok(peak.z>0&&peak.y>.91&&peak.y<.94);
  close(dawn.altitude,evening.altitude);
  close(dawn.day,evening.day);
  assert.ok(dawn.day>0&&dawn.day<1&&peak.day===1);
  assert.equal(skyState(22,0).direct,0);
  assert.equal(skyState(22,0).day,0);
});

test('wet weather mutes low sunlight without changing the direction of shadows',()=>{
  const dry=skyState(6.4,0),rain=skyState(6.4,1);
  for(const key of ['x','y','z','day','altitude','direct'])close(dry[key],rain[key]);
  assert.ok(dry.warm>rain.warm&&dry.red>rain.red&&dry.blue<rain.blue);
  assert.ok(dry.warm>skyState(noon,0).warm);
});

test('daylight cycles reuse their state and stay continuous across midnight and twilight',()=>{
  const out={};
  for(const wet of [0,.5,1]){
    let prev=skyState(-1/60,wet);
    for(let minute=0;minute<=1440;minute++){
      const t=minute/60;
      assert.equal(skyState(t,wet,out),out);
      const next=skyState(t+24,wet);
      for(const key in out)close(out[key],next[key]);
      for(const key of ['direct','sky','high','day','warm'])assert.ok(out[key]>=0&&out[key]<=1);
      assert.ok(out.y>0&&Math.abs(prev.day-out.day)<.025);
      close(Math.hypot(out.x,out.y,out.z),1);
      assert.ok(Math.hypot(out.x-prev.x,out.y-prev.y,out.z-prev.z)<.12);
      prev=next;
    }
  }
});
