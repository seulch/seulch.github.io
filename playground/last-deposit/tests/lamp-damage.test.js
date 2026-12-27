import test from 'node:test';
import assert from 'node:assert/strict';
import * as map from '../map.js';
import {streetPlan} from '../street-obstacles.js';
import {footHit,travel,fits} from '../street-physics.js';
import {bendPoint,lampDamage} from '../lamp-damage.js';

const plan=streetPlan(map);
const site=[...plan.sectors.values()].flatMap(q=>q.lights)
  .find(q=>q.p.edge===map.roads[1443]&&q.p===map.streetSamples.filter(r=>r.edge===map.roads[1443])[1]&&q.side<0);
const single=(light=site,inside=map.inside)=>lampDamage({sectors:new Map([[0,{lights:[light]}]])},inside);
const contact=(s,speed,slide=0)=>({...s.foot,material:s.foot.kind,nx:0,nz:-1,approach:speed,loss:speed,slide});

test('the bumper deforms the correct lamp and releases while the anchored foot stays solid',()=>{
  const rig=lampDamage(plan,map.inside);
  const yaw=site.p.yaw-Math.PI/2;
  const c={...map.offset(site.foot,yaw,-7),yaw,speed:23.5,type:'hero'};
  const light=rig.lookup.get(site);
  let affected;
  for(let i=0;i<50&&!affected;i++)travel(c,1/60,0,[],[],null,(_,event)=>{affected=rig.hit(event);});
  assert.equal(affected,light);
  assert.ok(fits(c));
  const initial={x:light.x,z:light.z};
  rig.update(0);assert.equal(rig.update(.09),true);
  assert.equal(light.output,0);
  rig.update(.22);
  const overshoot=map.dist(initial,light);
  rig.update(2.1);
  assert.ok(map.dist(initial,light)>.9&&map.dist(initial,light)<overshoot);
  assert.equal(rig.lights.filter(l=>!l.output).length,1);
  assert.ok(footHit(site.foot.x,site.foot.z,.32));
  const start=map.dist(c,site.foot);c.speed=-4;
  for(let i=0;i<30;i++)travel(c,1/60,0);
  assert.ok(fits(c)&&map.dist(c,site.foot)>start+1);
  const baked={set(x,z){Object.assign(this,{x,z});}};
  assert.equal(rig.outages(c,[baked]),1);
  assert.deepEqual({x:baked.x,z:baked.z},initial);
  assert.equal(rig.outages({x:0,z:0},[baked]),0);
});

test('a graze does not break the bulb and a small knock damps back to rest',()=>{
  const rig=single(),l=rig.lights[0],a={x:l.x,z:l.z};
  assert.equal(rig.hit(contact(site,2.4,23)),undefined);
  assert.equal(rig.hit(contact(site,4)),l);
  rig.update(1);rig.update(1.1);
  assert.ok(l.output>0&&map.dist(a,l)>.001);
  rig.update(3.5);
  assert.equal(l.output,1);
  assert.ok(map.dist(a,l)<.001);
});

test('hard strikes respect walls, wiring, mirror and head clearance, including the rebound',()=>{
  const power=[...plan.sectors.values()].flatMap(q=>q.lights).find(q=>q.foot.kind==='utility pole');
  for(const s of [site,power]){
    const rig=single(s,()=>false),l=rig.lights[0],f=s.foot;
    rig.hit(contact(s,30));
    for(let i=0;i<=130;i++){
      rig.update(i/60);
      if(l.power)assert.equal(l.hit.angle,0);
      for(const h of [.14,.66,.904,1.5,2.17]){
        const v=bendPoint({},l,f.x,h,f.z+.14,false);
        assert.ok(map.dist(v,f)<f.r);
      }
      assert.ok(l.y>4.45);
    }
    assert.ok(l.output===0&&l.y<6.78);
    assert.ok(rig.hit(contact(s,4.1)));
    rig.update(3);rig.update(5.5);
    assert.equal(l.output,0);
  }
  const constrained=single(site,()=>true);
  const l=constrained.hit(contact(site,30));constrained.update(0);constrained.update(.2);
  assert.equal(l.hit.angle,0);
});

test('a sector can stream out and back without waking the LEDs or translating the foot',()=>{
  const rig=single(),l=rig.lights[0],f=site.foot;
  const attr=v=>({array:new Float32Array(v),addUpdateRange(){}});
  const mesh=()=>({position:attr([f.x,.1,f.z,f.x,6.56,f.z,l.foot.x+l.ax*2.4,6.88,l.foot.z+l.az*2.4]),
    color:attr(new Array(9).fill(1))});
  const first=mesh(),next=mesh(),range={start:0,arm:6,bulb:6,end:9};
  rig.bind(site,first,range);
  rig.hit(contact(site,24));rig.update(0);rig.update(2.75);
  rig.release({lights:[site]});assert.equal(l.mesh,null);
  assert.ok(first.color.array[7]<.1);
  assert.deepEqual(first.position.array.slice(0,3),next.position.array.slice(0,3));
  assert.notDeepEqual(first.position.array.slice(3),next.position.array.slice(3));
  rig.bind(site,next,range);
  assert.deepEqual(first.position.array,next.position.array);
  assert.deepEqual(first.color.array,next.color.array);
});

test('Teheran-ro signal keeps a solid base, traffic phase and van clearance after a crash and stream-out',()=>{
  const frame=[...plan.sectors.values()].find(t=>t.roads.some(r=>r.piece.id===1850&&r.endFoot));
  const road=frame.roads.find(r=>r.piece.id===1850&&r.endFoot),f=road.endFoot;
  const rig=lampDamage(plan,map.inside),s=rig.signals.get(f);
  assert.equal(rig.signals.size,plan.obstacles.filter(o=>o.kind==='signal').length);
  const yaw=road.piece.yaw-.68;
  const c={...map.offset(f,yaw,-12.5),yaw,speed:22,type:'hero'};
  const attribute=a=>({array:new Float32Array(a),addUpdateRange(){}});
  const make=()=>({position:attribute([f.x,.11,f.z,f.x,6.19,f.z,f.x+s.ax*6.1,5.04,f.z+s.az*6.1]),
    color:attribute([1,1,1,1,1,1,-1,3,12])});
  const mesh=make(),next=make(),range={start:0,arm:6,bulb:9,end:9};
  rig.bind(f,mesh,range);
  let hit;
  for(let i=0;i<90&&!hit;i++)travel(c,1/60,0,[],[],null,(_,event)=>{hit=rig.hit(event);});
  assert.equal(hit,s);
  assert.ok(fits(c)&&footHit(f.x,f.z,.2));
  for(let t=0;t<=130;t++){
    rig.update(t/60);
    assert.ok(mesh.position.array[7]>3.15);
    assert.equal(mesh.color.array[8],12);
  }
  assert.equal(rig.outages(f,[{}]),0);
  assert.ok(mesh.position.array[7]<4.7);
  assert.deepEqual(mesh.position.array.slice(0,3),next.position.array.slice(0,3));
  rig.release(frame);
  assert.equal(s.mesh,null);
  rig.bind(f,next,range);
  assert.deepEqual(mesh.position.array,next.position.array);
  assert.deepEqual(mesh.color.array,next.color.array);
});
