import assert from 'node:assert/strict';
import test from 'node:test';
import {rearScreenEdges} from '../vehicles/window-optics.js';

test('backlight rows use curved surface distance instead of depth along the car',()=>{
  // A 0.5 m diagonal, then a 0.3 m almost upright piece of a tailgate.
  const rows=[[[0,1,-2],[.714,.97,-2]],[[0,1.3,-1.6],[.68,1.27,-1.6]],
    [[0,1.6,-1.6],[.621,1.55,-1.6]]];
  const uv=[.19,.51,...Array(12).fill(0),.7,.11];
  rearScreenEdges(uv,2,rows);
  assert.deepEqual(uv.slice(0,2),[.19,.51]);
  assert.deepEqual(uv.slice(-2),[.7,.11]);
  assert.ok(Math.abs(uv[7]-.625)<1e-10);
  assert.equal(uv[7],uv[9]);
  assert.deepEqual(uv.slice(10,14),[.621,1,0,1]);
  assert.deepEqual(uv.slice(2,6),[.714,0,0,0]);
});

test('a tapered saloon backlight has identical demister alignment on both sides and after damage',()=>{
  const halves=[];
  for(const s of [-1,1]){
    const rows=Array.from({length:6},(_,i)=>{
      const z=-2.155+i*.284,y=.87+i*.121;
      return [[0,y,z],[s*.416,y-.017,z],[s*(.73-.014*i),y-.032,z]];
    });
    const uv=new Float32Array(36);
    rearScreenEdges(uv,0,rows);
    rows[2][1][2]-=.34;
    assert.ok(uv.every(v=>v>=0&&v<=1));
    assert.equal(uv[35],1);
    for(let i=0;i<6;i++){
      const j=i*6;
      assert.equal(uv[j+4],0);
      assert.equal(uv[j+1],uv[j+3]);
      assert.equal(uv[j+3],uv[j+5]);
      assert.ok(!i||uv[j+1]>uv[j-5]);
    }
    halves.push(uv);
  }
  assert.deepEqual(halves[0],halves[1]);
});
