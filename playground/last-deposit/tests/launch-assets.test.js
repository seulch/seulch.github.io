import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareAssets} from '../launch-assets.js';

test('one launch counts each source once, selects one GPU map pair and retries only a missing image',async t=>{
  const seen=[];
  const old=Object.getOwnPropertyDescriptor(globalThis,'Image');
  t.after(()=>{if(old)Object.defineProperty(globalThis,'Image',old);else delete globalThis.Image;});
  globalThis.Image=class {
    async decode(){
      seen.push(this.src);
      if(this.src.includes('sky-rain.webp'))throw Error('missing sky');
    }
  };
  t.mock.method(globalThis,'fetch',async url=>{
    seen.push(url.href);
    return {ok:true,arrayBuffer:async()=>new ArrayBuffer(0),json:async()=>({})};
  });
  const counts=[];
  const flight=prepareAssets((done,total)=>counts.push([done,total]));
  assert.ok(seen.some(u=>u.endsWith('.glb?v=2')));
  assert.ok(!seen.some(u=>/irradiance|verges/.test(u)));
  const city=flight.city(2048);
  assert.equal(city,flight.city(4096));
  const [images]=await Promise.all([city,...flight.rooms,...Object.values(flight.cloth),...flight.bodies.map(([,data])=>data)]);
  assert.equal(images[11],null);
  assert.equal(seen.filter(u=>u.includes('retry=1')).length,1);
  assert.equal(seen.filter(u=>/-mobile\.webp/.test(u)).length,2);
  assert.equal(seen.length,new Set(seen).size);
  const n=seen.length-1;
  assert.deepEqual(counts,Array.from({length:n+1},(_,i)=>[i,n]));
});
