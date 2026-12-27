import test from 'node:test';
import assert from 'node:assert/strict';
import {addressPane,roofPlant,highFinish} from '../highrise.js';
import {rng} from '../map.js';

test('an upper-floor tile keeps its room address and tint through the shared float32 batch',()=>{
  for(const key of [1,15,1403,4093])for(const start of [0,8,56]){
    for(const band of [0,1,3])for(const flip of [false,true]){
      const base={r:.5254,g:.6432,b:.7268},column=7,count=4-band;
      const c=addressPane({...base},{key},start+count+band,column,flip);
      const encoded=Object.values(c).map(Math.fround);
      const [building,top,col]=encoded.map(Math.floor);
      assert.equal(building,key);
      assert.equal(Math.floor(col/2),column);
      assert.equal(col%2,Number(flip));
      for(let y=0;y<count;y++)assert.equal(top-(band+count-1-y),start+y+1);
      for(let i=0;i<3;i++)assert.ok(Math.abs(encoded[i]%1-Object.values(base)[i])<.00025);
    }
  }
});

test('roofline variants are stable when streamed back in and sit on the existing roof',()=>{
  for(let key=1;key<=36;key++)for(const h of [7.3,21.4,38.2,163]){
    const run=()=>{
      const solids=[];
      const b={box:(...args)=>solids.push(args),face(){}};
      roofPlant(b,0,0,19,11,h,{key,pattern:key/36,skin:key%13/13},h>=34,rng(key),null);
      return solids;
    };
    const first=run();
    assert.deepEqual(first,run());
    assert.ok(first.length>0&&first.length<24);
    for(const [x,y,z,w,height,l] of first){
      assert.ok([x,y,z,w,height,l].every(Number.isFinite));
      assert.ok(y>=h&&height>0&&w>0&&l>0);
      assert.ok(Math.abs(x)+w/2<=9.66&&Math.abs(z)+l/2<=5.66);
    }
  }
});

test('office screening and cornices stay above pedestrian and vehicle space',()=>{
  for(let key=1;key<=65;key++){
    const b={width:24,face:check,box:check,ledge:check,jamb:check};
    function check(x,z,y){assert.ok(y>=4&&Math.abs(x)<=12&&Math.abs(z)<=.71);}
    highFinish(b,4,54,{key,skin:.61,pattern:.4,home:false},14,2,5,true,true,0);
  }
});
