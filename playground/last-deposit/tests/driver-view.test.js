import assert from 'node:assert/strict';
import test from 'node:test';
import {driverEye,driverSeat} from '../vehicles/camera-modes.js';

const seat=driverSeat({front:.045,rise:0,track:.374},false);
const rest={x:seat.x,y:seat.y,z:seat.z};
const hit={age:.1,severity:1,along:1,across:0};

test('the seat belt limits a severe front, side or rear impact without drift',()=>{
  const eye={};
  for(const hz of [30,60,120]){
    for(const [along,across] of [[1,0],[-1,0],[0,-1],[0,1],[.6,.8]]){
      let peak=0;
      for(let i=0;i<=hz;i++){
        const age=i/hz;
        driverEye(eye,seat,{...hit,age,along,across},false);
        const d=Math.hypot(eye.x-seat.x,eye.y-seat.y,eye.z-seat.z);
        if(i===1){
          assert.equal(Math.sign(eye.z-seat.z),along?Math.sign(along):0);
          assert.equal(Math.sign(eye.x-seat.x),across?Math.sign(across):0);
        }
        peak=Math.max(peak,d);
      }
      assert.ok(peak>.01&&peak<.03);
      assert.deepEqual(eye,rest);
    }
  }
});

test('the cockpit does not add camera travel on light touches, repair, or reduced motion',()=>{
  const eye=driverEye({},seat,hit,false);
  assert.notDeepEqual(eye,rest);
  for(const impact of [null,{...hit,age:0},{...hit,severity:.12}]){
    assert.deepEqual(driverEye(eye,seat,impact,false),rest);
  }
  assert.deepEqual(driverEye(eye,seat,hit,true),rest);
});
