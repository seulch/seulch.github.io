import assert from 'node:assert/strict';
import test from 'node:test';
import {detectMobile,usesTouch,districtMaps} from '../platform.js';
import {stickAxis} from '../touch-input.js';
import {TouchControls} from '../touch.js';

test('device detection handles phones, tablet desktop mode and touchscreen laptops',()=>{
  const detect=(device,coarse=false,hover=true)=>detectMobile(device,
    query=>({matches:query==='(pointer: coarse)'?coarse:!hover}));
  assert.ok(detect({userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS)'},false));
  assert.ok(detect({userAgent:'Mozilla/5.0 (Linux; Android 15; Tablet)'}));
  assert.ok(detect({userAgentData:{mobile:true}}));
  assert.ok(detect({userAgent:'Safari',platform:'MacIntel',maxTouchPoints:5}));
  assert.ok(detect({maxTouchPoints:1},true,false));
  assert.equal(detect({platform:'MacIntel',maxTouchPoints:0}),false);
  assert.equal(detect({platform:'Win32',maxTouchPoints:10},false,true),false);
  assert.equal(detect({platform:'Win32',maxTouchPoints:10},true,true),false);
  assert.equal(detect({maxTouchPoints:0},true,false),false);
});

test('explicit control selection overrides the detected platform',()=>{
  for(const mobile of [true,false]){
    assert.equal(usesTouch('auto',mobile),mobile);
    assert.equal(usesTouch('keyboard',mobile),false);
    assert.equal(usesTouch('touch',mobile),true);
  }
});

test('thumbstick is quiet in the center, normalized at the rim, and analog in between',()=>{
  const center=stickAxis(0,0,50),drift=stickAxis(2,2,50);
  assert.ok(!center.x&&!center.y&&!drift.x&&!drift.y);
  const slow=stickAxis(0,-22,50),fast=stickAxis(0,-90,50);
  assert.ok(slow.y>.2&&slow.y<.5&&!slow.sprint);
  assert.ok(fast.sprint&&fast.y===1&&fast.top===-50);
  const diagonal=stickAxis(100,-100,50);
  assert.ok(diagonal.x<0&&diagonal.y>0);
  assert.ok(Math.abs(Math.hypot(diagonal.x,diagonal.y)-1)<.000001);
  assert.ok(!stickAxis(0,90,50).sprint);
  assert.ok(!stickAxis(0,0,0).sprint);
});

test('steering has fine control and ignores vertical travel',()=>{
  const soft=stickAxis(-21,67,42,true);
  assert.ok(soft.x>0&&soft.x<.5&&!soft.y&&!soft.top&&!soft.sprint);
  assert.equal(stickAxis(50,-60,42,true).x,-1);
  assert.equal(stickAxis(-50,60,42,true).x,1);
});

test('a secondary tap acts once and cancellation releases every held input',()=>{
  const pad=Object.create(TouchControls.prototype),calls=[];
  const el={classList:{remove(){}},setAttribute(){},hasPointerCapture:()=>false,
    getBoundingClientRect:()=>({left:20,right:65,top:4,bottom:50,width:45})};
  pad.command=id=>calls.push(id);
  pad.buttons={aim:el,crouch:el};pad.knob={style:{}};
  pad.pointers=new Map([[1,{id:'stick',el}],[2,{id:'gas',el}],[3,{id:'jump',el,tap:true}]]);
  pad.gas=true;pad.x=.7;
  const event={clientX:42,clientY:35};
  pad.up(3,event);pad.up(3,event);
  assert.deepEqual(calls,['jump']);
  assert.ok(pad.gas&&pad.x>.6);
  pad.pointers.set(4,{id:'pause',el,tap:true});
  pad.up(4,{clientX:400,clientY:200});
  pad.pointers.set(5,{id:'car',el,tap:true});
  pad.reset();
  assert.deepEqual(calls,['jump']);
  assert.ok(!pad.pointers.size&&!pad.x&&!pad.gas&&!pad.sprint&&!pad.aim&&!pad.fire);
});

test('phones and small GPUs request only the compact district textures',()=>{
  const compact=['irradiance-mobile','verges-mobile'];
  assert.deepEqual(districtMaps(8192,true),compact);
  assert.deepEqual(districtMaps(2048,false),compact);
  assert.deepEqual(districtMaps(4096,false),['irradiance','verges']);
});
