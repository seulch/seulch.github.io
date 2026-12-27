import assert from 'node:assert/strict';
import test from 'node:test';
import {limits,solids} from '../map.js';
import skyline from '../skyline.json' with {type:'json'};
import terrain from '../ridges.json' with {type:'json'};

test('visible-only architecture cannot project across the playable boundary',()=>{
  const {x1,x2,z1,z2}=limits;
  assert.equal(skyline.length%6,0);
  assert.ok(skyline.length>6*4000);
  for(let i=0;i<skyline.length;i+=6){
    const [x,z,w,l,h,angle]=skyline.slice(i,i+6);
    assert.ok(w>0&&l>0&&h>0&&Math.abs(angle)<=180);
    const c=Math.abs(Math.cos(angle*Math.PI/180)),s=Math.abs(Math.sin(angle*Math.PI/180));
    const dx=(w*c+l*s)/2+2,dz=(w*s+l*c)/2+2;
    assert.ok(x+dx<=x1||x-dx>=x2||z+dz<=z1||z-dz>=z2,`outside building at ${x}, ${z}`);
    assert.ok(Math.abs(x)+dx<terrain.step*(terrain.size-1)/2);
    assert.ok(Math.abs(z)+dz<terrain.step*(terrain.size-1)/2);
  }
});

test('Seoul relief covers Namsan and leaves every playable building on level ground',()=>{
  const {size,step,heights}=terrain;
  assert.equal(heights.length,size*size);
  assert.ok(heights.every(h=>Number.isInteger(h)&&h>=0&&h<1000));
  const at=(x,z)=>heights[(Math.round(z/step)+(size-1)/2)*size+Math.round(x/step)+(size-1)/2];
  assert.ok(at(-5020,-5239)>165);
  assert.ok(at(5100,-949)<50);
  for(const {x,z} of solids)assert.equal(at(x,z),0);
});
