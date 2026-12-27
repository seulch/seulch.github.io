import assert from 'node:assert/strict';
import test from 'node:test';
import {places,roads,solids,concourse,streetSamples,route,inside,move,offset,road,clear,dist,limits} from '../map.js';
import {fresh,validate,restore,mission,save,readSave,storageKey} from '../session.js';
import {chapters,endings} from '../story.js';
import seoul from '../seoul.json' with {type:'json'};
import terrain from '../terrain.json' with {type:'json'};

const locations=Object.values(places);
const total=path=>path.reduce((d,b,i)=>i?d+dist(b,path[i-1]):0,0);
test('real-scale Gangnam roads and the full Seoul overview',()=>{
  assert.equal(limits.x2-limits.x1,4860);assert.equal(limits.z2-limits.z1,3330);
  assert.ok(roads.length>6500&&solids.length>10000&&streetSamples.length>8000);
  assert.ok(roads.some(e=>e.name==='테헤란로'&&e.oneway));
  assert.ok(roads.some(e=>e.name==='강남대로'&&e.oneway));
  assert.ok(roads.some(e=>e.kind==='residential'&&e.len>15));
  assert.ok(roads.reduce((n,r)=>n+r.len,0)>340000);
  assert.ok(Math.abs(places.station.x+1550)<40&&Math.abs(places.station.z-585)<45);
  assert.ok(Math.abs(places.coex.x-1370)<120&&Math.abs(places.coex.z+525)<140);
  assert.ok(seoul.roads.length>8000&&seoul.border.length);
  const span=arr=>Math.max(...arr)-Math.min(...arr);
  assert.ok(seoul.water.some(a=>span(a.filter((_,i)=>!(i%2)))>20000),'Han River missing');
  assert.ok(seoul.border.some(a=>span(a.filter((_,i)=>!(i%2)))>35000));
  for(const k of ['sidewalks','water','parks'])for(const [v,indices] of terrain[k]){
    assert.equal(indices.length%3,0);
    assert.ok(v.every(Number.isFinite)&&indices.every(i=>Number.isInteger(i)&&i*2<v.length&&i>=0));
  }
});
test('each segment clears the vehicle collision volume',()=>{
  for(const e of roads){
    assert.ok(e.len>0);
    assert.ok(clear(e.a,e.b,1.32),'Blocked edge '+e.id+' '+e.name);
  }
});
test('all 342 directed journeys have clear approaches, useful routes and safe parking',()=>{
  assert.equal(locations.length,19);
  for(const a of locations){
    assert.ok(!inside(a.x,a.z,.35)&&!inside(a.parking.x,a.parking.z,1.32)&&road(a.parking),a.id);
    assert.ok(clear(a,a.parking,.33),a.id);
    for(const b of locations){
      if(a===b)continue;
      const r=route(a.parking,b.parking);
      assert.ok(r.length>=2&&dist(r[0],a.parking)<.01&&dist(r.at(-1),b.parking)<.14);
      assert.ok(total(r)>=dist(a.parking,b.parking)-.2&&total(r)<8000,a.id+' → '+b.id);
      for(let i=1;i<r.length;i++)assert.ok(clear(r[i-1],r[i],1.32),a.id+' → '+b.id);
    }
  }
});
test('a person cannot walk through the facade of an angled building',()=>{
  const site=places.home,p={x:site.x,z:site.z},v=offset({x:0,z:0},site.yaw,-.1);
  for(let i=0;i<80;i++)move(p,v.x,v.z,.32);
  assert.ok(dist(p,site)<1.75&&!inside(p.x,p.z,.32));
  assert.ok(inside(site.lot.x,site.lot.z));
});
test('story progression, timed legs and both verdicts',()=>{
  let count=0,a=places.garage,car=null;
  for(const [chapter,ch] of chapters.entries())for(const [step,s] of ch.steps.entries()){
    const b=places[s.at];assert.ok(b&&s.lines.length&&s.action.length&&s.hint.length);
    assert.ok(!s.inside||b.inside);
    if(s.seconds)assert.ok(total(route(a,b))<s.seconds*11,s.action);
    if(s.keep)assert.ok(car);
    if(s.take)car=s.take;
    else if(!s.keep)car=null;
    const checkpoint={...fresh(),chapter,step,required:s.keep?{...a.parking,type:car,hp:100}:null};
    assert.equal(mission(validate(checkpoint)),s);
    count++;a=b;
  }
  assert.equal(count,47);assert.equal(chapters.length,9);assert.ok(chapters.at(-1).steps.at(-1).finale);
  for(const k of ['cash','proof'])assert.ok(endings[k].length>0);
});
test('save and import preserve progress and reject invalid positions and missing cars',async()=>{
  const memory=new Map();
  globalThis.localStorage={setItem:(k,v)=>memory.set(k,v),getItem:k=>memory.get(k)};
  const s=fresh();s.crew=['mina'];s.cash=310500;s.waypoint='coex';s.picked=[1,3];
  assert.ok(save(s));assert.deepEqual(readSave(),s);
  assert.deepEqual(await restore(new Blob([memory.get(storageKey)])),s);
  for(const obj of [{version:-1},{step:77},{cash:-100},{crew:['mina','mina']},{chapter:1,step:3,required:null},
    {checkpoint:{x:Infinity,z:4,yaw:0}},{checkpoint:{...places.home.lot}},{car:null},{gear:[]}]){
    assert.throws(()=>validate({...s,...obj}));
  }
  await assert.rejects(restore(new Blob(['x'.repeat(64001)])));
  assert.deepEqual(readSave(),s);delete globalThis.localStorage;
});

test('a legacy checkpoint over the new station stairs recovers to safe pavement',()=>{
  const st=places.station,hole=offset(st,st.yaw,-.15,-8);
  assert.ok(inside(hole.x,hole.z,.24));
  const s=fresh(true);
  Object.assign(s.checkpoint,hole);s.cash=135000;
  const loaded=validate(s);
  assert.equal(dist(loaded.checkpoint,st),0);
  assert.equal(loaded.cash,s.cash);
  assert.equal(dist(s.checkpoint,hole),0);
  s.driving=true;Object.assign(s.car,hole);
  const driving=validate(s);
  assert.equal(dist(driving.checkpoint,st.parking),0);
  assert.equal(dist(driving.car,st.parking),0);
  assert.throws(()=>validate({...s,checkpoint:{...hole,yaw:null}}));
});

test('the COEX hotel and planted seats leave the mapped roadways clear',()=>{
  assert.equal(concourse.filter(q=>q.concourse==='podium').length,1);
  assert.ok(concourse.some(q=>q.concourse==='garden'));
  for(const q of concourse){
    assert.equal(inside(q.x,q.z),q);
    const nx=Math.ceil(q.w/.6),nz=Math.ceil(q.l/.6);
    for(let i=0;i<=nx;i++)for(let j=0;j<=nz;j++){
      const p=offset(q,q.yaw,(j/nz-.5)*q.l,(i/nx-.5)*q.w);
      assert.ok(!road(p),'COEX obstruction at '+p.x+', '+p.z);
    }
  }
});

test('old COEX saves recover the player and cars without changing progress',()=>{
  for(const {x,z} of concourse){
    const s=fresh(true);
    s.cash=161000;s.waypoint='coex';s.picked=[1,6];
    Object.assign(s.checkpoint,{x,z});
    const onFoot=validate(s);
    assert.equal(dist(onFoot.checkpoint,places.coex),0);
    assert.deepEqual({...onFoot,checkpoint:s.checkpoint},s);
    assert.equal(s.checkpoint.x,x);
    s.driving=true;Object.assign(s.car,{x,z});
    s.required={...s.car,type:'van'};
    const driving=validate(s);
    for(const k of ['checkpoint','car','required']){
      assert.equal(dist(driving[k],places.coex.parking),0);
      assert.equal(s[k].x,x);
    }
    assert.equal(driving.required.type,'van');
    assert.deepEqual(validate(driving),driving);
  }
});
