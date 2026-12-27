import test from 'node:test';
import assert from 'node:assert/strict';
import * as map from '../map.js';
import {coexDoorFrames,freightPiers,streetPlan} from '../street-obstacles.js';
import {dimensions} from '../collision.js';
import {footHit,walk,travel,fits,settle} from '../street-physics.js';

const {sin,cos,abs,PI}=Math;
const site=map.places.coex,hall=map.places.loading;
const at=(q,x,z)=>map.offset(q,q.yaw,z,x);
const localZ=(q,p)=>(p.x-q.x)*sin(q.yaw)+(p.z-q.z)*cos(q.yaw);
const close=(a,b)=>assert.ok(abs(a-b)<.0015,a+' ≠ '+b);

test('all COEX door stiles and both rows of loading hall piers share their rendered footprints',()=>{
  const {obstacles}=streetPlan(map);
  for(const [q,draw,kind,count] of [[site,coexDoorFrames,'lobby frame',10],[hall,freightPiers,'hall pier',46]]){
    const hits=obstacles.filter(o=>o.kind===kind);
    assert.equal(hits.length,count);
    draw((x,z,w,l,y,h)=>{
      const p=at(q,x,z);
      const o=hits.find(a=>map.dist(p,a)<.0001);
      assert.ok(o);
      close(o.w,w);close(o.l,l);close(o.h,y+h);close(o.yaw,q.yaw);
      assert.ok(footHit(p.x,p.z,.032));
    });
  }
});

test('COEX hardware stops a person and the car nose or tail without trapping an older save',()=>{
  for(const [q,u,v,s,kind] of [[site,-1.88,-9.696,1,'lobby frame'],
    [hall,-46.76,-19.761,1,'hall pier'],[hall,-46.76,-138.239,-1,'hall pier']]){
    const p=at(q,u,v+s*1.44),end=at(q,u,v-s*.43);
    assert.ok(walk(p,end.x-p.x,end.z-p.z,.32));
    close(localZ(q,p),v+s*.32);
    assert.ok(!footHit(p.x,p.z,.32));
    for(const type of ['hero','van'])for(const gear of [-1,1]){
      const yaw=q.yaw+(gear*s>0?PI:0);
      const c={...at(q,u,v+s*4.54),yaw,type,speed:12*gear};
      assert.ok(fits(c));
      let event;
      for(let i=0;i<36&&!event;i++){
        c.speed=12*gear;
        ({event}=travel(c,1/60,0));
      }
      assert.equal(event?.material,kind);
      close(localZ(q,c),v+s*(dimensions(type).L+(gear>0?.069:.074)));
      assert.ok(fits(c));
      Object.assign(c,at(q,u,localZ(q,c)-s*.16));
      assert.ok(!fits(c));
      settle(c);
      assert.ok(fits(c));
      assert.ok(map.dist(p,c)<3);
    }
  }
});

test('gaps between frames, the approach to a door pull and the sidewalk by the piers stay clear',()=>{
  for(const [q,u,v,s] of [[site,-.864,-9.9,1],[hall,-45.47,-20,1],[hall,-45.47,-138,-1]]){
    const p=at(q,u,v+s*.6),end=at(q,u,v+s*.327);
    assert.equal(walk(p,end.x-p.x,end.z-p.z,.32),false);
    assert.ok(!footHit(p.x,p.z,.32));
    close(localZ(q,p),v+s*.327);
  }
  // The pulls sit above knee height. A pedestrian can pass continuously
  // along the jambs and never hit a phantom ankle-height door handle.
  const p=at(site,-3.2,-9.328),end=at(site,3.2,-9.328);
  assert.equal(walk(p,end.x-p.x,end.z-p.z,.32),false);
  assert.ok(map.dist(p,end)<.0001);
});

test('both brass door pulls sit above solid hotel stiles, leaving the gaps between frames open',()=>{
  const hotel=map.concourse.find(q=>q.concourse==='podium');
  const bay=hotel.w/Math.round(hotel.w/7.2);
  const point=(u,d)=>at(hotel,u,hotel.l/2+d);
  for(const side of [-1,1]){
    const u=side*bay/6;
    const p=point(u,1.25),end=point(u,0);
    assert.ok(walk(p,end.x-p.x,end.z-p.z,.32));
    close(localZ(hotel,p)-hotel.l/2,.185+.32);
    const gap=point(side*bay/3,.136);
    assert.ok(!footHit(gap.x,gap.z,.02));
    for(const type of ['hero','van']){
      const c={...point(u,4.25),type,yaw:hotel.yaw,speed:-3};
      assert.ok(fits(c));
      let event;
      for(let k=0;k<48&&!event;k++)({event}=travel(c,1/60,0));
      assert.ok(event?.material==='hotel frame'||event?.material==='hotel pier');
      assert.ok(localZ(hotel,c)-hotel.l/2-dimensions(type).L-.074>=.184);
    }
  }
});
