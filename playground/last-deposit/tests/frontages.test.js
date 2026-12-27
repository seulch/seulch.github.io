import test from 'node:test';
import assert from 'node:assert/strict';
import * as map from '../map.js';
import district from '../district.json' with {type:'json'};
import frontages from '../frontages.json' with {type:'json'};
import {collider,bodyHit,diskHit,streetIndex} from '../collision.js';
import {streetPlan} from '../street-obstacles.js';
import {fits,settle,travel,walk,footHit} from '../street-physics.js';

const lots=map.solids.slice(district.buildings.length,district.buildings.length+frontages.length);

test('new shop walls share their rendered lots and leave a continuous sidewalk on both sides of every road',()=>{
  // Some lots are copied when compressors are mounted on their walls.
  const footprint=q=>[q.x,q.z,q.w,q.l,q.h,q.yaw].join(',');
  const drawn=new Set([...streetPlan(map).sectors.values()].flatMap(q=>q.lots.map(footprint)));
  const nearby=streetIndex(lots);
  assert.ok(frontages.some(row=>row[8]===0)&&frontages.some(row=>row[8]===1));
  for(const q of lots){
    assert.ok(drawn.has(footprint(q)));
    assert.equal(map.inside(q.x,q.z),q);
    for(const site of Object.values(map.places))assert.ok(!diskHit(site.x,site.z,26,collider(q)));
  }
  // Use oriented rectangles and rounded ends. Checking only the four
  // corners of each building would miss an oblique crossing.
  for(const {a,b,yaw,len,width} of map.roads){
    const r=width/2+2.8;
    const lane=collider({x:(a.x+b.x)/2,z:(a.z+b.z)/2,yaw,w:2*r,l:len});
    const seen=new Set();
    for(let i=0;i<=Math.ceil(len/8);i++){
      const p=map.offset(a,yaw,Math.min(i*8,len));
      for(let s=-r;s<=r+3;s+=3){
        const t=map.offset(p,yaw,0,Math.min(s,r));
        for(const q of nearby(t.x,t.z)){
          if(seen.has(q))continue;
          seen.add(q);
          assert.ok(!bodyHit(lane,q)&&!diskHit(a.x,a.z,r,q)&&!diskHit(b.x,b.z,r,q));
        }
      }
    }
  }
});

test('previous checkpoints inside restored blocks recover on foot and behind the wheel',()=>{
  for(const {x,z,yaw} of lots){
    const foot={x,z};
    walk(foot,0,0,.32);
    assert.ok(!footHit(foot.x,foot.z,.32));
    for(const type of ['hero','van']){
      const car={x,z,yaw,type};
      settle(car);
      assert.ok(fits(car),type+' '+x+', '+z);
    }
  }
});

test('forward and reverse impacts at speed stop outside the new facades',()=>{
  let hits=0;
  for(const q of lots)for(const sign of [1,-1]){
    const c={...map.offset(q,q.yaw,q.l/2+4.4),yaw:q.yaw+(sign>0?Math.PI:0),type:'hero',speed:sign*38};
    if(!fits(c))continue;
    const hit=travel(c,.17,0).event;
    assert.equal(hit?.material,'wall');
    const normal=(c.x-q.x)*q.sn+(c.z-q.z)*q.c;
    assert.ok(normal>q.l/2+2.29);
    hits++;
  }
  assert.ok(hits>lots.length);
});
