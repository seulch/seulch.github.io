import test from 'node:test';
import assert from 'node:assert/strict';
import {binDeformer,collapsePoint} from '../bin-damage.js';
import {BoxGeometry,Float32BufferAttribute} from '../vendor/three.module.min.js';

test('folded plastic stays on the pavement, below the chassis, with a separate rim',()=>{
  const q={};
  for(const side of [-1,1])for(let j=0;j<=16;j++){
    const phase=j/8-1;
    for(const x of [-.268,-.219,0,.217,.268])for(const z of [-.241,0,.241]){
      const bottom=collapsePoint(q,x,.063,z,phase,side).y;
      for(let i=0;i<=64;i++){
        collapsePoint(q,x,.063+.92*i/64,z,phase,side);
        assert.ok(q.y>=.063&&q.y<.2);
        assert.ok(Math.abs(q.x)<.32&&Math.abs(q.z)<.31);
      }
      assert.ok(q.y>bottom+.042);
    }
  }
});
test('a bin creases locally once, retains its final shape and resets with its block',()=>{
  const geo=new BoxGeometry(.51,.914,.469,2,8,2).translate(0,.521,0);
  geo.setAttribute('color',new Float32BufferAttribute(new Float32Array(geo.attributes.position.array.length).fill(.17),3));
  const {position,normal,color}=geo.attributes;
  const rest=[position,normal,color].map(a=>a.array.slice());
  const bend=binDeformer(geo,{x:78,z:-20,hit:{sign:-1}});
  const version=position.version;
  bend(0);assert.equal(position.version,version);
  bend(.5);const half=position.array.slice();
  bend(1);assert.notDeepEqual(half,position.array);
  assert.ok(position.array.every(Number.isFinite));
  assert.ok(normal.array.every(Number.isFinite));
  assert.notDeepEqual(color.array,rest[2]);
  const frozen=position.version;
  bend(1);assert.equal(position.version,frozen);
  bend(0);
  for(const [i,a] of [position,normal,color].entries())assert.deepEqual(a.array,rest[i]);
  geo.dispose();
});
