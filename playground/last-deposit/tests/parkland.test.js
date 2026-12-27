import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as map from '../map.js';
import {streetPlan} from '../street-obstacles.js';
import {parkLayout,parkClearing,parkIndex} from '../parkways.js';
import {travel,resetDynamics,fits,walk} from '../street-physics.js';
import {driveIntent} from '../vehicles/handling.js';
import {wheelGround,tireSurface} from '../vehicles/ground.js';

const trees=[...streetPlan(map).sectors.values()].flatMap(q=>q.trees).filter(t=>!t.bed);

test('mapped paths, including tile seams and endpoints, and open lawns stay free of park trunks',()=>{
  const {trails,lawns,cells,origin,tile,columns}=parkLayout;
  const atlas=parkIndex();
  const seen=new Set();
  for(const id of cells){
    const n=atlas[2*id]+columns*atlas[2*id+1];
    assert.ok(n>0&&n<columns**2&&!seen.has(n));seen.add(n);
  }
  let total=0;
  for(const [, ...points] of trails){
    for(let i=0;i+3<points.length;i+=2){
      const [a,b,c,d]=points.slice(i,i+4),len=Math.hypot(c-a,d-b);
      total+=len;
      const steps=Math.max(1,Math.ceil(len/.5));
      for(let k=0;k<=steps;k++){
        const x=a+(c-a)*k/steps,z=b+(d-b)*k/steps;
        assert.ok(parkClearing(x,z));
        const key=Math.floor((x-origin[0])/tile)+256*Math.floor((z-origin[1])/tile);
        assert.ok(atlas[key*2]||atlas[key*2+1]);
      }
    }
  }
  assert.ok(total>14500&&lawns.length>=20&&trees.length>7500);
  assert.equal(trees.filter(t=>parkClearing(t.x,t.z)).length,0);
});

test('the same Seolleung trunk stops pedestrians and cars in both directions even at 12 Hz',()=>{
  const trunk=trees.find(q=>Math.hypot(q.x-341.69,q.z+339.68)<.01);
  const solid=streetPlan(map).obstacles.find(q=>q.kind==='tree'&&q.x===trunk.x&&q.z===trunk.z);
  assert.equal(solid.h,trunk.h);
  const walker=map.offset(trunk,0,-2);
  for(let i=0;i<40;i++)walk(walker,0,.16,.32,[],[]);
  assert.ok(map.dist(walker,trunk)>=solid.r+.319&&walker.z<trunk.z);
  for(const hz of [12,30,60,120])for(const sign of [1,-1]){
    const c={...map.offset(trunk,0,-9),yaw:sign<0?Math.PI:0,type:'hero',active:true,task:'driver',speed:sign*29};
    resetDynamics(c);
    assert.ok(fits(c));
    let hit;
    for(let i=0;i<hz&&!hit;i++)hit=travel(c,1/hz,0,[c]).event;
    assert.equal(hit?.material,'tree');
    assert.ok(c.z<trunk.z-2.35&&fits(c));
    assert.ok(c.speed*sign<=0);
  }
});

test('each tire contributes its own share of traction when crossing from road to turf',()=>{
  const court=wheelGround({sidewalks:[],parks:[[[0,-20,20,-20,20,20,0,20],[0,1,2,2,3,0]]]});
  const wheels=x=>tireSurface(court,{x,z:0,yaw:0},1.41,.82);
  assert.equal(wheels(-1),0);assert.equal(wheels(0),5);assert.equal(wheels(1),15);
  function stop(bits,rain,hz){
    const c={type:'hero',speed:20,softWheels:bits};
    let distance=0;
    for(let i=0;i<hz*10&&c.speed>0;i++){
      driveIntent(c,1/hz,-1,0,false,false,rain,0);distance+=c.speed/hz;
    }
    assert.equal(c.speed,0);
    return distance;
  }
  for(const wet of [0,1]){
    const dry=stop(0,wet,60),half=stop(5,wet,60),all=stop(15,wet,60);
    assert.ok(dry+2<half&&half+2<all&&all<50);
    assert.ok(Math.abs(stop(15,wet,30)-stop(15,wet,120))<.8);
  }
  assert.ok(stop(15,1,60)>stop(15,0,60)+7);
});

test('sparse road lookups agree with a full nearest-segment search across cell seams',()=>{
  const rand=map.rng(745);
  const points=[{x:517.99,z:-542.93},{x:0,z:0},{x:-2308,z:-1870}];
  for(let i=0;i<140;i++){
    const x=Math.floor(rand()*96-45)*48,z=Math.floor(rand()*68-35)*48;
    for(const shift of [-.001,.001,23.9,47.98])points.push({x:x+shift,z:z+shift});
  }
  let gaps=0;
  for(const p of points){
    const q=map.snapRoad(p);
    let best=Infinity;
    for(const {a,b} of map.roads){
      const x=b.x-a.x,z=b.z-a.z;
      const t=map.clamp(((p.x-a.x)*x+(p.z-a.z)*z)/(x*x+z*z),0,1);
      const dx=p.x-a.x-x*t,dz=p.z-a.z-z*t;
      best=Math.min(best,dx*dx+dz*dz);
    }
    if(q.distance>28)gaps++;
    assert.ok(Math.abs(q.distance-Math.sqrt(best))<1e-6);
  }
  assert.ok(gaps>100);
});
