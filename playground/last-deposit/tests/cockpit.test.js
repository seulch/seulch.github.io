import assert from 'node:assert/strict';
import test from 'node:test';
import {cycleCamera,driverSeat,mirrorInterval} from '../vehicles/camera-modes.js';

test('one camera command advances a seat at a time and leaves foot controls binary',()=>{
  const v={pitch:.47};
  for(const [drive,eye,hood] of [[false,true,false],[false,false,false],
    [true,true,false],[true,true,true],[true,false,false],[true,true,false],
    [true,true,true],[false,false,false],[false,true,false]]){
    cycleCamera(v,drive);
    assert.deepEqual([v.eyeLevel,v.hoodView,v.pitch],[eye,hood,0]);
  }
});

test('the driver sits behind the column on the steering side in each cabin size',()=>{
  for(const [front,rise,track,van] of [[.045,0,.374,false],[.045,.051,.374,false],[.77,.29,.41,true]]){
    const eye=driverSeat({front,rise,track},van);
    assert.equal(eye.x,track);
    assert.ok(eye.z>front&&eye.z+.2<front+.363);
    assert.ok(eye.y>1.08+rise&&eye.y<1.23+rise);
    assert.ok(eye.pitch>0&&eye.pitch<.2);
  }
});

test('mirror updates are bounded with a lower mobile and idle rate',()=>{
  for(const q of [0,1,2,3]){
    assert.ok(mirrorInterval(q,0)>mirrorInterval(q,22));
    assert.equal(mirrorInterval(q,41),mirrorInterval(q,-12));
    assert.ok(mirrorInterval(q,41)>=1/17);
  }
  assert.ok(mirrorInterval(0,14)>=1/6);
});
