import assert from 'node:assert/strict';
import test from 'node:test';
import {ChaseClearance} from '../sightline.js';
import {collider,diskHit} from '../collision.js';

test('a centered signal moves to the side of the chase view and the camera recenters smoothly',()=>{
  const pole=collider({x:0,z:-3.6,r:.168,h:6.19,kind:'signal'});
  const fixtures=[pole];
  const boom=new ChaseClearance(()=>fixtures);
  const step=snap=>boom.resolve(0,0,0,1,7,2.5,0,1,1/60,snap);
  assert.equal(step(true),1);
  const shift=boom.offset;
  assert.ok(Math.abs(shift)>1.2);
  assert.ok(Math.abs(Math.hypot(boom.x,boom.z)-7)<1e-8);
  for(let i=0;i<=50;i++)assert.ok(!diskHit(boom.x*i/50,boom.z*i/50,.16,pole));
  pole.x=.005;
  step(false);
  assert.ok(shift*boom.offset>0);
  fixtures.length=0;
  step(false);
  assert.ok(Math.abs(boom.offset)<Math.abs(shift)&&Math.abs(boom.offset)>.8*Math.abs(shift));
  for(let i=0;i<140;i++)step(false);
  assert.equal(boom.offset,0);
});

test('a wide kiosk cuts the boom, including on foot, while a low seat and a fallen sign do not',()=>{
  const p=collider({x:0,z:-2.3,w:4.68,l:1.1,h:3.28,kind:'kiosk',yaw:.38});
  const boom=new ChaseClearance(()=>[p]);
  for(const ride of [0,1]){
    const t=boom.resolve(0,0,0,1,4,2,.17,ride,.016,true);
    assert.ok(t>.24&&t<.52);
    assert.ok(!diskHit(boom.x*t,boom.z*t,.1,p));
  }
  p.height=.56;
  assert.equal(boom.resolve(0,0,0,1,4,2,0,1,.016,true),1);
  p.height=2;p.motion={hit:{pinned:false}};
  assert.equal(boom.resolve(0,0,0,1,4,2,0,1,.016,true),1);
});
