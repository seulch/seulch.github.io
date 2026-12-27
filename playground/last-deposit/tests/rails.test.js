import test from 'node:test';
import assert from 'node:assert/strict';
import * as map from '../map.js';
import {streetPlan} from '../street-obstacles.js';
import {drawRail,railDamage} from '../crossing-rails.js';
import {bodyHit,bumperHit,carBox,collider} from '../collision.js';
import {fits,footHit,settle,travel,walk} from '../street-physics.js';
import {approach} from '../transfer.js';

const plan=streetPlan(map);
const rails=plan.obstacles.filter(o=>o.kind==='rail');
const at=(q,side,z=0)=>map.offset(q,q.yaw,z,side*q.side);
const across=(q,p)=>q.side*((p.x-q.x)*Math.cos(q.yaw)-(p.z-q.z)*Math.sin(q.yaw));
const close=(a,b)=>assert.ok(Math.abs(a-b)<.0005,a+' ≠ '+b);
const label=q=>'rail at '+q.x.toFixed(2)+', '+q.z.toFixed(2);

test('both lengths of guardrail match the rendered caps, feet and end posts',()=>{
  const drawn=[...plan.sectors.values()].flatMap(tile=>tile.rails||[]);
  assert.ok(rails.length>100);
  assert.equal(drawn.length,rails.length);
  assert.deepEqual(new Set(drawn),new Set(rails));
  assert.deepEqual(new Set(rails.map(q=>q.n)),new Set([2,3]));
  // Capture the actual batch primitives, including the cuffs and reflectors.
  for(const q of rails){
    let x0=0,x1=0,z0=0,z1=0,top=0,feet=0;
    const point=(x,y,z)=>{
      x0=Math.min(x,x0);x1=Math.max(x,x1);top=Math.max(top,y);
      z0=Math.min(z,z0);z1=Math.max(z,z1);
    };
    drawRail({
      origin(p,yaw){assert.equal(p,q);assert.equal(yaw,q.yaw);},
      box(x,y,z,w,h,d){
        point(x-w/2,y,z-d/2);point(x+w/2,y+h,z+d/2);
        if(y<.1)feet++;
      },
      face(x,z,y,w,h,u,v){
        point(x-w*u/2,y,z-w*v/2);point(x+w*u/2,y+h,z+w*v/2);
      },
      quad(a,b,c,d){for(const p of [a,b,c,d])point(...p);}
    },q);
    assert.equal(feet,q.n+1);
    close(x0,-q.w/2);close(x1,q.w/2);
    close(z0,-q.l/2);close(z1,q.l/2);close(top,q.h);
  }
});

test('rails leave the pavement, both ends and every mission approach navigable',()=>{
  const sites=Object.values(map.places);
  const traverse=(q,a,b)=>{
    assert.ok(!footHit(a.x,a.z,.32),label(q));
    assert.equal(walk(a,b.x-a.x,b.z-a.z,.32),false,label(q));
    close(map.dist(a,b),0);
  };
  for(const q of rails){
    for(const site of sites){
      assert.ok(map.dist(q,site)>=21,label(q)+' near '+site.id);
      assert.ok(map.dist(q,site.parking)>=14,label(q)+' near '+site.id+' parking');
    }
    for(const d of [-1,0,1])assert.ok(!map.road(at(q,0,d*q.l/2)),label(q));
    for(const u of [.60,1.11]){
      const end=q.l/2+.51;
      traverse(q,at(q,u,-end),at(q,u,end));
    }
    for(const sign of [-1,1]){
      const z=sign*(q.l/2+.71);
      traverse(q,at(q,-1.16,z),at(q,1.11,z));
      // Neither the driver nor a pedestrian can squeeze through the
      // decorative openings. A full-speed walking step still hits steel.
      const a=at(q,sign*.99),b=at(q,-sign*.46);
      assert.ok(walk(a,b.x-a.x,b.z-a.z,.32),label(q));
      close(across(q,a),sign*(q.w/2+.32));
      assert.ok(!footHit(a.x,a.z,.32),label(q));
    }
  }
});

test('a direct strike, a reverse strike and shallow scrapes hit the actual rails at 20 Hz',()=>{
  for(const q of rails)for(const reverse of [false,true])for(const glance of [false,true]){
    const yaw=q.yaw+q.side*(glance?.34:Math.PI/2)+(reverse?Math.PI:0);
    const speed=reverse?-14:39,type=reverse?'van':'hero';
    const c={...at(q,glance?-3.4:-6.31,glance?-6.45:0),yaw,type,speed,task:'driver'};
    assert.ok(fits(c),label(q));
    let event;
    for(let i=0;i<25&&!event;i++)({event}=travel(c,1/20,0));
    assert.equal(event?.material,'rail',label(q));
    if(glance)assert.ok(event.slide>8&&event.approach<Math.abs(speed)*.55,label(q));
    else close(event.approach,Math.abs(speed));
    const body=carBox(c),obstacle=collider(q);
    assert.ok(across(q,c)<-body.W,label(q));
    assert.ok(!bodyHit(body,obstacle)&&!bumperHit(body,obstacle),label(q));
    assert.ok(fits(c),label(q));
  }
});

test('older saves separate locally and a blocked door sends the driver to the clear side',()=>{
  for(const q of rails){
    const p=at(q,-.04);
    walk(p,0,0,.32);
    assert.ok(!footHit(p.x,p.z,.32),label(q));
    close(across(q,p),-.32-q.w/2);
    for(const type of ['hero','van']){
      for(const yaw of [q.yaw,q.yaw+Math.PI/2]){
        const saved={...at(q,-.14),type,yaw};
        assert.ok(!fits(saved),label(q));
        settle(saved);
        assert.ok(fits(saved)&&map.dist(saved,q)<3.5,label(q));
      }
      for(const yaw of [q.yaw,q.yaw+Math.PI]){
        const car={...at(q,-1.49),type,yaw,active:true};
        assert.ok(fits(car),label(q));
        const start={...at(q,-.03),yaw};
        const blocked=(p,except)=>!!footHit(p.x,p.z,.27,[car],[],except);
        const exit=approach(car,start,false,blocked);
        assert.ok(exit&&across(q,exit.foot)<-1.49,label(q));
        assert.ok(!footHit(exit.foot.x,exit.foot.z,.32,[car]),label(q));
        assert.ok(approach(car,exit.foot,true,blocked),label(q));
      }
    }
  }
});

test('the struck panel flexes, holds its crease across streaming and leaves the anchored shoe in place',()=>{
  const q=rails.find(q=>q.n===3),damage=railDamage();
  const attribute=array=>({array:new Float32Array(array),addUpdateRange(start,count){
    assert.equal(start,3);assert.equal(count,9);
  }});
  const a=at(q,0),b=at(q,0,2.94);
  function load(){
    const position=attribute([8,9,10,a.x,.061,a.z,a.x,.998,a.z,b.x,.998,b.z,11,12,13]);
    const color=attribute(Array(15).fill(.44));
    damage.bind({rail:q,start:3,end:12},{position,color});
    return {position,color};
  }
  const mesh=load(),rest=mesh.position.array.slice();
  const strike={...a,nx:-q.side*Math.cos(q.yaw),nz:q.side*Math.sin(q.yaw),loss:17,approach:18};
  damage.hit({...strike,loss:1.2});damage.update(0);
  assert.deepEqual(mesh.position.array,rest);
  damage.hit(strike);damage.update(.15);damage.update(.195);
  const deflected=mesh.position.array[7];
  damage.update(1.1);
  const bent=mesh.position.array.slice();
  assert.deepEqual(bent.slice(0,6),rest.slice(0,6));
  assert.deepEqual(bent.slice(12),rest.slice(12));
  assert.ok(deflected<bent[7]&&bent[7]<.8&&bent[10]>.99);
  assert.ok(across(q,{x:bent[6],z:bent[8]})>0);
  assert.ok(mesh.color.array[6]<.4);
  damage.hit({...strike,loss:4});damage.update(2);damage.update(3);
  assert.deepEqual(mesh.position.array,bent);
  damage.release([q]);
  const next=load();
  assert.deepEqual(next.position.array,bent);
  assert.deepEqual(next.color.array,mesh.color.array);
  const clean=railDamage(),position=attribute(rest);
  clean.bind({rail:q,start:3,end:12},{position,color:next.color});
  assert.deepEqual(position.array,rest);
});
