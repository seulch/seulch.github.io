import test from 'node:test';
import assert from 'node:assert/strict';
import {carBox,bodyHit,collider,dimensions,impact,overlaps} from '../collision.js';
import {travel,fits} from '../street-physics.js';
import {roads,streetSamples,offset,dist} from '../map.js';

const {sin,cos,abs,PI}=Math;
const avenue=roads[2539],yaw=avenue.yaw,origin=offset(avenue.a,yaw,avenue.len*.51,-3.1);
const car=(pos,yaw,speed,type='hero')=>({...pos,yaw,speed,type,spin:0,slip:0,active:true});

test('a T-bone produces a sustained lateral skid, an offset hit also pivots the target',()=>{
  for(const hz of [12,30,60,144])for(const side of [0,2.96,-2.96]){
    const a=car(offset(origin,yaw,-9,side),yaw,24);
    const b=car(origin,yaw+PI/2,0,'sedan');
    b.task='parked';
    let hit;
    for(let i=0;i<2*hz;i++){
      const {event}=travel(a,1/hz,0,[a,b]);
      if(event&&!hit)hit={i,velocity:abs(b.slip)};
      travel(b,1/hz,0,[a,b]);
      assert.ok(!overlaps(a,b));
      if(hit&&i-hit.i===Math.round(hz*.6)){
        const turn=b.yaw-yaw-PI/2;
        if(side){
          assert.ok(abs(turn)>.8&&abs(turn)<1.85);
          assert.ok(turn*side<0);
        }else{
          assert.ok(abs(turn)<1e-6);
          assert.ok(hit.velocity>11&&abs(b.slip)>7.5);
          assert.ok(dist(origin,b)>6&&dist(origin,b)<8);
        }
        break;
      }
    }
    assert.ok(hit);
  }
});

test('a nearly square wall impact does not produce a corner spin or repeated bounce',()=>{
  const wall=collider({x:0,z:4,yaw:0,w:80,l:3,kind:'wall'});
  for(const angle of [-.04,0,.04]){
    const c=car({x:0,z:.17},angle,25);
    const h=bodyHit(carBox(c),wall);
    assert.ok(impact(c,null,h,'wall'));
    assert.ok(c.speed<0&&c.speed>-2.6);
    assert.ok(abs(c.spin)<.3);
    assert.equal(impact(c,null,h,'wall'),undefined);
  }
});

function energy(c){
  const {mass,W,L}=dimensions(c.type);
  return mass*(c.speed**2+c.slip**2+(W*W+L*L)*c.spin**2/3)*.5;
}
function outward(c,h){
  const x=c.speed*sin(c.yaw)+c.slip*cos(c.yaw)+(h.z-c.z)*c.spin;
  const z=c.speed*cos(c.yaw)-c.slip*sin(c.yaw)-(h.x-c.x)*c.spin;
  return x*h.nx+z*h.nz;
}

test('secondary impacts resolve closing velocity without adding energy, including at the yaw limit',()=>{
  let state=567,count=0;
  const sample=(lo,hi)=>lo+(hi-lo)*((state=(state*1664525+1013904223)>>>0)/4294967296);
  function moving(x,z,type){
    const c=car({x,z},sample(-PI,PI),sample(-10,29),type);
    c.slip=sample(-7,7);c.spin=sample(-3.2,3.2);
    return c;
  }
  for(let i=0;i<15000;i++){
    const a=moving(0,0,'hero');
    const b=i%2?moving(sample(-5,5),sample(-5,5),i%4===1?'sedan':'van'):null;
    const obstacle=b?carBox(b):collider({x:sample(-3,3),z:sample(-3,3),r:.21});
    const h=bodyHit(carBox(a),obstacle);
    if(!h||h.depth>.16)continue;
    const before=energy(a)+(b?energy(b):0);
    if(!impact(a,b,h,b?'vehicle':'post'))continue;
    count++;
    assert.ok(energy(a)+(b?energy(b):0)<=before+1e-7);
    assert.ok(outward(a,h)-(b?outward(b,h):0)>-1e-7);
  }
  assert.ok(count>300);
});

test('a post can enter a local bumper fold but cannot tunnel through the surviving shoulders',()=>{
  const e=roads[1443],sample=streetSamples.filter(q=>q.edge===e)[1];
  const pole=offset(sample,sample.yaw,0,-7),heading=sample.yaw-PI/2;
  const {L}=dimensions('hero');
  for(const dir of [1,-1]){
    const c=car(offset(pole,heading,-7),heading+(dir<0?PI:0),dir*23);
    const frontProfile=new Float32Array(21).fill(L),rearProfile=frontProfile.slice();
    const end=dir>0?frontProfile:rearProfile;
    end.fill(L-.34,6,15);
    const crush=()=>{c.model={userData:{bumper:{active:true,front:L,rear:L,nose:0,tail:0,frontProfile,rearProfile}}};};
    for(let i=0;i<30&&!c.model;i++)travel(c,1/60,0,[c],[],null,crush);
    assert.ok(c.model&&fits(c));
    assert.ok(abs(dist(c,pole)-(L+.19-.34))<.065);
    const atRest={...c};
    c.speed=c.spin=c.slip=0;
    for(let i=0;i<10;i++)travel(c,1/60,0);
    assert.ok(dist(c,atRest)<1e-6);
    Object.assign(c,offset(c,heading,0,.56));
    assert.ok(!fits(c));
  }
});

test('a very thin post still meets a surviving plate ahead of the shorter main box',()=>{
  const c=car({x:0,z:0},0,0);
  const frontProfile=new Float32Array(21).fill(2.1);
  frontProfile[10]=2.168;
  const bumper={active:true,front:2.1,rear:2.35,nose:.068,tail:0,frontProfile,rearProfile:new Float32Array(21).fill(2.35)};
  c.model={userData:{bumper}};
  const h=bodyHit(carBox(c),collider({x:0,z:2.15,r:.022}));
  assert.ok(h&&h.nz<-.99&&abs(h.depth-.04)<.001);
  assert.ok(!bodyHit(carBox(c),collider({x:0,z:2.2,r:.022})));
});
