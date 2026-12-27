import test from 'node:test';
import assert from 'node:assert/strict';
import {windscreenEdges} from '../vehicles/window-optics.js';

test('windscreen seal distances meet at the centre of a tapered pane',()=>{
  const result=[];
  for(const side of [-1,1]){
    const rows=[[[0,1.44,.28],[side*.37,1.4,.28],[side*.61,1.36,.28]],
      [[0,.93,1.1],[side*.48,.92,1.1],[side*.74,.91,1.1]]];
    const uv=new Float32Array(12);
    windscreenEdges(uv,0,rows,1.1);
    result.push(uv);
    assert.deepEqual(uv,new Float32Array([.61,.82,.24,.82,0,.82,.74,0,.26,0,0,0]));
  }
  assert.deepEqual(result[0],result[1]);
});

test('windscreen packing preserves adjacent pane coordinates and rest distances after impact',()=>{
  const rows=[[[0,1.4,.25],[.65,1.39,.25]],[[0,.99,1.2],[.8,.98,1.2]]];
  const uv=[.123,.965,0,0,0,0,0,0,0,0,.784,.346];
  windscreenEdges(uv,2,rows,1.2);
  rows[1][1][2]-=.31;
  assert.deepEqual(uv,[.123,.965,.65,.95,0,.95,.8,0,0,0,.784,.346]);
  for(const d of uv) assert.ok(Math.abs(Math.round(d*65535)/65535-d)<.00001);
});
