import test from 'node:test';
import assert from 'node:assert/strict';
import {ResolutionControl} from '../resolution.js';

function windows(state,scale,count,ms,slow=0,last=50){
  const times=Array(90-slow).fill(ms).concat(Array(slow).fill(last));
  const mean=times.reduce((s,n)=>s+n,0)/90;
  const results=[];
  for(let i=0;i<count;i++)results.push(scale=state.choose(scale,times,mean));
  return results;
}

test('a browser locked to 30 Hz restores the full view after a single resolution trial',()=>{
  const control=new ResolutionControl();
  assert.deepEqual(windows(control,1,8,33.33),[.92,1,1,1,1,1,1,1]);
  assert.deepEqual(windows(control,1,2,33.33,1,430),[1,1]);
});

test('faster frames after a trial retain the benefit, and returning to 60 Hz restores detail',()=>{
  const control=new ResolutionControl();
  const [trial]=windows(control,1,1,33.3);
  assert.deepEqual(windows(control,trial,3,20),[.92,.92,.92]);
  assert.deepEqual(windows(control,trial,3,16.67).map(v=>Math.round(v*100)),[96,100,100]);
});

test('a stable cap never masks sustained slow frames or a recurring hitch',()=>{
  const control=new ResolutionControl();
  windows(control,1,2,33.33);
  assert.equal(windows(control,1,1,33.33,6)[0],.92);
  assert.equal(windows(control,.92,9,42).at(-1),.63);
  const restored=windows(control,.63,30,33.33);
  assert.deepEqual(restored.slice(0,3),[.63,.63,.67]);
  assert.equal(restored.at(-1),1);
  assert.equal(windows(control,1,1,16.67,6,49)[0],.92);
});
