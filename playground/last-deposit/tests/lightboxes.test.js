import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {businessFace,displaySchedule,mediaLight,programme} from '../shopfront-light.js';

const road={name:'강남대로',width:26.7,alignment:.97};
const address={key:347,home:false};

test('the mounting hardware, fascia and both sides of every blade stay above the vehicle envelope',()=>{
  const kinds=new Set();
  for(const width of [6.82,8.36,12.31,19.45,29.3,64])for(const height of [3.14,5.8,8.2,10.64,16.8,34.4]){
    const base=3.47;
    let slots=0;
    const check=(x,y,w,h)=>{
      assert.ok(Math.abs(x)+w/2<=width/2+.001);
      assert.ok(y>base&&y+h<=base+height+.001);
    };
    const checkTex=tex=>{
      if(!tex)return;
      const [x,y,w,h]=tex;
      assert.ok(Math.min(x,x+w)>=6144&&Math.max(x,x+w)<=8192);
      assert.ok(y>=0&&y+h<=2048&&w!==0&&h>0);
      slots++;
    };
    const wall={width,face:(x,z,y,w,h,ink,uv)=>{check(x,y,w,h);checkTex(uv);},
      jamb:(x,z,y,d,h,ink,uv)=>{check(x,y,0,h);checkTex(uv);},
      ledge:(x,z,y,w)=>check(x,y,w,0),box:(x,z,y,w,d,h)=>check(x,y,w,h)};
    for(let key=1;key<125;key++){
      slots=0;
      const kind=businessFace(wall,base,base+height,{},1,{key},null,road);
      if(!kind)continue;
      kinds.add(kind);
      assert.ok(slots>0);
      if(kind==='display'){assert.equal(slots,1);assert.ok(height>10);}
    }
  }
  assert.deepEqual(kinds,new Set(['display','fascia','pylon']));
});
test('story entrances, apartment windows and distant side walls cannot be overwritten by a screen',()=>{
  const a={width:18,face(){},jamb(){},box(){},ledge(){}};
  assert.equal(businessFace(a,4,24,{id:'tower'},0,address,null,road),undefined);
  assert.equal(businessFace(a,4,24,{},0,{...address,home:true},null,road),undefined);
  for(let key=1;key<=80;key++){
    assert.notEqual(businessFace(a,4,28,{},0,{key},null,{...road,alignment:.2}),'display');
    assert.notEqual(businessFace(a,4,28,{},0,{key},null,{...road,width:6}),'display');
  }
});
test('neighbouring screens separate repeated artwork and retain their slot on a return trip',()=>{
  const assign=displaySchedule();
  const sites=[0,1,2,3].map(i=>assign({x:i*19,z:7,id:3}));
  assert.equal(new Set(sites.map(e=>e.id)).size,4);
  for(const site of sites)assert.equal(assign({...site,id:0}),site);
  assert.equal(assign({x:736,z:900,id:3}).id,3);
});
test('light follows a continuous change of artwork and refreshes a stationary reflection once',()=>{
  const media=mediaLight(T);
  const group={},s={x:20,z:15,nx:-1,nz:0,w:17,id:2};
  const p={x:14,z:13};
  media.pool.set(group,[s]);
  const change=12-s.id*.76;
  assert.equal(media.update(p,change-1,0),1);
  const before=media.displayFlux[0].clone(),rev=media.revision;
  const [i,j,t]=programme(s.id,change-.31);
  assert.equal(i,2);assert.equal(j,7);
  assert.ok(Math.abs(t-.5)<.00001);
  media.update(p,change-.31,0);
  const mix=media.displayFlux[0].clone();
  assert.equal(media.revision,rev);
  media.update(p,change+.06,0);
  assert.equal(media.revision,rev+1);
  const end=media.displayFlux[0].clone();
  assert.ok(before.manhattanLength()!==end.manhattanLength());
  assert.ok(mix.sub(before.lerp(end,.5)).length()<1e-6);
  assert.equal(media.update(p,change+1,0),1);
  assert.equal(media.revision,rev+1);
  assert.equal(media.update(p,change+1,1),0);
  assert.equal(media.update({x:150,z:160},change+13,0),0);
  assert.equal(media.revision,rev+1);
  media.pool.delete(group);assert.equal(media.update(p,change+13,0),0);
});
