import assert from 'node:assert/strict';
import test from 'node:test';
import {dist,streetSamples} from '../map.js';
import {WalkerPool,nearbyPavement} from '../actors/sidewalk.js';

const park={x:517.99,z:-542.93,yaw:1};
const gangnam={x:-1557,z:564,yaw:-.2};
const coex={x:1317,z:-407,yaw:1.935};
function population(start){
  const pool=new WalkerPool(),all=[],walkers=[];
  const life={p:{...start},walkers,blocked:false,searches:0,near:0,
    recycle(w,walk,initial){
      assert.equal(walk,true);
      this.searches++;
      if(this.blocked||dist(park,this.p)<120)return false;
      if(initial)this.near++;
      Object.assign(w,{x:this.p.x+w.slot*1.5,z:this.p.z+7,hp:100,active:true,dead:0});
      return true;
    }};
  for(let i=0;i<36;i++){
    const w={slot:i,model:{visible:true},shadow:{visible:true}};
    all.push(w);pool.seed(life,w);
  }
  const advance=(hz,seconds)=>{
    for(let i=0;i<seconds*hz;i++){
      pool.update(life,1/hz);
      assert.equal(walkers.length+pool.waiting.length,36);
      assert.equal(new Set([...walkers,...pool.waiting]).size,36);
      assert.ok(walkers.every(w=>w.active&&dist(w,life.p)<=100));
      assert.ok(pool.waiting.every(w=>!w.active&&!w.model.visible&&!w.shadow.visible));
    }
  };
  return {all,life,pool,advance};
}

test('downtown to a park and back retains the same slots without retrying every frame',()=>{
  for(const hz of [24,60,120]){
    const {life,advance,pool,all}=population(gangnam);
    assert.equal(life.walkers.length,36);
    advance(hz,1);
    life.p={...park};life.searches=0;advance(hz,10);
    assert.equal(life.walkers.length,0);
    assert.equal(pool.waiting.length,36);
    assert.ok(life.searches>=20&&life.searches<=27);
    for(const p of [coex,gangnam]){
      life.p={...p};life.near=0;advance(hz,1);
      assert.equal(life.walkers.length,36);
      assert.ok(life.near>=14);
      assert.ok(all.every(w=>life.walkers.includes(w)));
    }
  }
});

test('blocked saves stay empty and release promptly when the player reaches open streets',()=>{
  const {life,advance,pool}=population(park);
  assert.ok(life.searches<=3);
  advance(60,1);
  assert.equal(pool.waiting.length,36);
  life.p={...coex};advance(60,1);
  assert.equal(life.walkers.length,36);
  const old=life.walkers[0];old.hp=0;old.dead=12.95;
  life.blocked=true;advance(60,1);
  assert.equal(life.walkers.length,35);
  assert.equal(pool.waiting[0],old);
  life.blocked=false;advance(60,1);
  assert.equal(old.hp,100);assert.equal(life.walkers.length,36);
});

test('local fallback lookup covers nearby pavement and excludes distant park streets',()=>{
  for(const p of [park,gangnam,coex,{x:-120,z:120},{x:0,z:0}]){
    const local=nearbyPavement(p);
    assert.deepEqual(new Set(local),new Set(streetSamples.filter(q=>dist(p,q)<=101+q.width/2)));
    if(p===park)assert.equal(local.length,0);
    if(p===gangnam||p===coex)assert.ok(local.length>10);
  }
});
