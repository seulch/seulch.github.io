import test from 'node:test';
import assert from 'node:assert/strict';
import {addressPane,roofPlant,highFinish,parcelSeed,officePlan,roofRing,parapet} from '../highrise.js';
import {rng,solids} from '../map.js';

test('an upper-floor tile keeps its room address and tint through the shared float32 batch',()=>{
  for(const key of [1,15,1403,4093])for(const start of [0,8,56]){
    for(const band of [0,1,3])for(const flip of [false,true]){
      const base={r:.5254,g:.6432,b:.7268},column=7,count=4-band;
      const c=addressPane({...base},{key},start+count+band,column,flip);
      const encoded=Object.values(c).map(Math.fround);
      const [building,top,col]=encoded.map(Math.floor);
      assert.equal(building,key);
      assert.equal(Math.floor(col/2),column);
      assert.equal(col%2,Number(flip));
      for(let y=0;y<count;y++)assert.equal(top-(band+count-1-y),start+y+1);
      for(let i=0;i<3;i++)assert.ok(Math.abs(encoded[i]%1-Object.values(base)[i])<.00025);
    }
  }
});

test('roofline variants are stable when streamed back in and sit on the existing roof',()=>{
  for(let key=1;key<=36;key++)for(const h of [7.3,21.4,38.2,163]){
    const run=()=>{
      const solids=[];
      const b={box:(...args)=>solids.push(args),face(){}};
      roofPlant(b,0,0,19,11,h,{key,pattern:key/36,skin:key%13/13},h>=34,rng(key),null);
      return solids;
    };
    const first=run();
    assert.deepEqual(first,run());
    assert.ok(first.length>0&&first.length<24);
    for(const [x,y,z,w,height,l] of first){
      assert.ok([x,y,z,w,height,l].every(Number.isFinite));
      assert.ok(y>=h&&height>0&&w>0&&l>0);
      assert.ok(Math.abs(x)+w/2<=9.66&&Math.abs(z)+l/2<=5.66);
    }
  }
});

test('office screening and cornices stay above pedestrian and vehicle space',()=>{
  for(let key=1;key<=65;key++){
    const b={width:24,face:check,box:check,ledge:check,jamb:check};
    function check(x,z,y){assert.ok(y>=4&&Math.abs(x)<=12&&Math.abs(z)<=.71);}
    highFinish(b,4,54,{key,skin:.61,pattern:.4,home:false},14,2,5,true,true,0);
  }
});

test('angled windows keep the same room IDs, finish and exact glass bearing in the existing batch',()=>{
  for(const turn of [0,1,2,3])for(const key of [7,1494,3493,4093]){
    const tint={r:.5156,g:.729,b:.335},packed=addressPane({...tint},{key},65,23,false,turn);
    const [r,g,b]=[packed.r,packed.g,packed.b].map(Math.fround);
    const turnIndex=Math.floor(b/128);
    assert.equal(Math.floor(r),key);
    assert.equal(Math.floor(g),65);
    assert.equal(Math.floor(b)-128*turnIndex,46);
    assert.equal(Math.max(0,2*turnIndex-1)*15,[0,15,45,75][turn]);
    assert.ok(Math.abs(b%1-tint.b)<.00004);
  }
});

test('street-facing corners are convex, remain above their own parcel, and have continuous roof coping',()=>{
  let round=0,straight=0;
  for(const lot of solids){
    const {w,l,x,z,h}=lot;
    const key=(parcelSeed(x,z,w,l,h)>>>0)%4093+1;
    const plan=officePlan(lot,key);
    if(!plan)continue;
    assert.ok(!lot.id&&!lot.concourse&&lot.use!=='residential');
    assert.ok(plan.radius<Math.min(w,l)*.24);
    assert.deepEqual(plan,officePlan(lot,key));
    if(plan.round)round++;else straight++;
    const ring=roofRing(w,l,plan),faces=[];
    const b={face(...q){faces.push(q);},quad(...q){
      for(const [u,y,v] of q.slice(0,4)){
        assert.equal(y,h+.5);
        assert.ok(ring.some(([r,s])=>r===u&&s===v));
      }
    }};
    parapet(b,w,l,h,.5,plan,'#325977','#537491');
    assert.equal(faces.length,ring.length);
    for(let i=0;i<ring.length;i++){
      const [x,z]=ring[i],[u,v]=ring[(i+1)%ring.length],[a,c]=ring[(i+2)%ring.length];
      assert.ok(Math.abs(x)<=w*.5&&Math.abs(z)<=l*.5);
      assert.ok((u-x)*(c-v)-(v-z)*(a-u)<0);
      const [cx,cz,y,len,lip,dx,dz]=faces[i];
      assert.ok(len>.23&&y===h&&lip===.5);
      assert.ok(Math.hypot(cx-dx*len*.5-x,cz-dz*len*.5-z)<.00001);
      assert.ok(Math.hypot(cx+dx*len*.5-u,cz+dz*len*.5-v)<.00001);
    }
  }
  assert.ok(round>50&&straight>400);
});
