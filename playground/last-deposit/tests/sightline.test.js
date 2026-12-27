import assert from 'node:assert/strict';
import test from 'node:test';
import {ChaseClearance,carClearance} from '../sightline.js';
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

test('a tilted on-foot camera stays out of van seats and clears low cars above the roof',()=>{
  for(const angle of [0,.59,Math.PI/2,-1.24,Math.PI]){
    const s=Math.sin(angle),c=Math.cos(angle);
    const van={type:'van',x:0,z:0,yaw:angle,active:true};
    const query=(y,dy,limit)=>carClearance([van],3.6*c,-3.6*s,y,-3.62*c+.44*s,3.62*s+.44*c,dy,limit);
    for(const dy of [-1.65,-.92,-.24,0,.31]){
      const limit=query(1.6,dy);
      assert.ok(limit>.65&&limit<.7);
    }
    assert.equal(query(1.6,0,.42),.42);
    assert.equal(query(2.43,.3),1);
    assert.ok(query(3.68,-1.79)<.9);
    assert.equal(query(2.25,.35),1);
    van.type='sedan';
    assert.equal(query(1.6,.31),1);
    assert.ok(query(1.5,-.18)<.74);
    // The same 21 cm clearance includes padding around each roof.
    assert.equal(query(1.71,0),1);
    van.model={userData:{roof:1.645}};
    assert.ok(query(1.71,0)<.75);
    assert.equal(query(1.89,0),1);
    van.active=false;
    assert.equal(query(1.5,-.18),1);
  }
});
