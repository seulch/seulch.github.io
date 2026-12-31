import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {addressPane} from '../highrise.js';
import {loadSuites} from '../office-interiors.js';

test('window pitch survives a float32 round trip without changing the bay address',()=>{
  for(const [width,height] of [[0,0],[1.3,3.31],[2.27,3.8],[3.942,4.56],[5.91,5.33],[7.95,7.94]])
    for(const level of [1,25,76,127])for(const column of [0,21,54,63])
      for(const turn of [0,1,2,3])for(const flip of [false,true])for(const tint of [.189,.496,.9999]){
        const c=addressPane({r:.3,g:tint,b:tint},{key:19},level,column,flip,turn,width,height);
        const [,g,b]=new Float32Array([c.r,c.g,c.b]);
        assert.ok(Math.abs(Math.floor(b/512)/32-width)<=1/64);
        assert.ok(Math.abs(Math.floor(g/128)/32-height)<=1/64);
        assert.equal(Math.floor(g)%128,level);
        assert.equal(Math.floor(b/128)%4,turn);
        assert.equal(Math.floor(b/2)%64,column);
        assert.equal(Math.floor(b)%2,+flip);
        assert.ok(Math.abs(b%1-tint)<.009&&Math.abs(g%1-tint)<.009);
      }
});

test('a missing or incorrectly sized room sheet leaves the original elevations playable',()=>{
  let request;
  class Sheet {constructor(){request=this;}}
  const original={},u={floorPlan:{value:original},roomDepth:{value:0}};
  loadSuites(u,(image,filtered)=>({image,filtered}),Sheet);
  assert.equal(request.decoding,'async');
  assert.match(request.src,/\/art\/suites\.webp$/);
  assert.equal(u.roomDepth.value,0);
  request.naturalWidth=1536;
  request.naturalHeight=512;
  request.onload();
  assert.equal(u.floorPlan.value,original);
  assert.equal(u.roomDepth.value,0);
  request.naturalHeight=1024;
  request.onload();
  assert.equal(u.floorPlan.value.image,request);
  assert.equal(u.floorPlan.value.filtered,true);
  assert.equal(u.roomDepth.value,1);
});

test('the furnished wall sheet fits 16 tiles in the download budget',()=>{
  const sheet=readFileSync(new URL('../art/suites.webp',import.meta.url));
  assert.equal(sheet.toString('ascii',12,16),'VP8 ');
  assert.equal(sheet.readUInt16LE(26),4*384);
  assert.equal(sheet.readUInt16LE(28),4*256);
  assert.ok(sheet.length<240*1024);
});
