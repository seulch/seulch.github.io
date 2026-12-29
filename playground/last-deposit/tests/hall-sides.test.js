import test from 'node:test';
import assert from 'node:assert/strict';
import * as map from '../map.js';
import {freightSidePiers,streetPlan} from '../street-obstacles.js';
import {footHit,walk,fits,travel,settle} from '../street-physics.js';
import {dimensions} from '../collision.js';

const hall=map.places.loading;
const at=(x,z)=>map.offset(hall,hall.yaw,z,x);
const lateral=p=>(p.x-hall.x)*Math.cos(hall.yaw)-(p.z-hall.z)*Math.sin(hall.yaw);
const close=(a,b)=>assert.ok(Math.abs(a-b)<.001,'got '+a+', expected '+b);

test('every projecting COEX side pier stops a walker at its face, leaving the adjacent bay open',()=>{
  const piers=streetPlan(map).obstacles.filter(q=>q.kind==='hall side pier');
  assert.equal(piers.length,34);
  let rendered=0;
  freightSidePiers((x,z,w,l,y,h)=>{
    rendered++;
    const pier=piers.find(q=>map.dist(q,at(x,z))<.001);
    assert.ok(pier);close(pier.w,w);close(pier.l,l);close(pier.h,y+h);
    const side=Math.sign(x),face=x+side*w/2;
    const p=at(x+side*2,z),end=at(x-side,z);
    assert.ok(walk(p,end.x-p.x,end.z-p.z,.32));
    close(lateral(p),face+side*.32);
    assert.ok(!footHit(p.x,p.z,.32));
    const gap=at(x+side*.416,z+1.52);
    assert.ok(!footHit(gap.x,gap.z,.32));
  });
  assert.equal(rendered,piers.length);
});

test('both gears stop at the concrete returns and a save against the old wall settles locally',()=>{
  freightSidePiers((x,z,w)=>{
    const side=Math.sign(x),face=Math.abs(x)+w/2;
    for(const dir of [-1,1]){
      const type=dir>0?'hero':'van';
      const c={...at(x+side*4,z),yaw:hall.yaw-side*dir*Math.PI*.5,type,speed:dir>0?22:-10};
      assert.ok(fits(c));
      let hit;
      for(let i=0;i<24&&!hit;i++)hit=travel(c,1/60,0).event;
      assert.equal(hit?.material,'hall side pier');
      const bumper=dimensions(type).L+(dir>0?.069:.074);
      assert.ok(side*lateral(c)-bumper>=face-.001);
      assert.ok(fits(c));
      const old=at(x+side*(bumper+.012),z);
      Object.assign(c,old);assert.ok(!fits(c));
      settle(c);assert.ok(fits(c));assert.ok(map.dist(c,old)<.18);
    }
  });
});
