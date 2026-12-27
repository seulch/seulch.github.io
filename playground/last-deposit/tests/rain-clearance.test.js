import assert from 'node:assert/strict';
import test from 'node:test';
import {Vector3} from '../vendor/three.module.min.js';
import {dist,roads,offset,road} from '../map.js';
import {diskHit,carBox} from '../collision.js';
import {near,footHit} from '../street-physics.js';
import {prepareWalker,resetWalker,rainGear,sidewalkIntent,separateWalkers} from '../actors/sidewalk.js';
import {clearShaft} from '../actors/pedestrians.js';

const e=roads[1443],yaw=e.yaw;
const point=(t,x)=>offset(e.a,yaw,t,x-e.width/2);
function walker(slot,t,x){
  const w={...point(t,x),yaw,bearing:yaw,speed:1.27,cruise:1.27,hp:100,flee:0,model:{userData:{}}};
  prepareWalker(w,slot);resetWalker(w);rainGear(w,1);
  return w;
}
const scene=(...walkers)=>({walkers,p:{...point(49,-3),yaw},crew:[],cars:[],props:[]});
const centre=(w,u=w.model.userData.shelter)=>({x:w.x+u.x,z:w.z+u.z});

test('the wet Teheran-ro directory, lamp and façade clear both the pedestrian and the rim',()=>{
  for(const [kind,t,x,slot] of [['directory',66.24856,-3.83,2],['streetlamp',46.64765,-1.12,5],['wall',19,-13.42,2]]){
    const w=walker(slot,t,x),life=scene(w);
    life.p=offset(w,yaw,-6);
    const obstacle=near(w.x,w.z).find(o=>o.kind===kind&&diskHit(w.x,w.z,.67,o));
    assert.ok(obstacle,kind);
    assert.ok(!footHit(w.x,w.z,.318));
    const start={...w};
    separateWalkers(life);
    const u=w.model.userData.shelter,c=centre(w);
    assert.ok(diskHit(w.x+u.restX,w.z+u.restZ,u.r,obstacle),'unadjusted rim should intersect '+kind);
    assert.equal(diskHit(c.x,c.z,u.r,obstacle),undefined,kind);
    assert.ok(u.raise>0);
    assert.equal(dist(w,start),0);
    // Probe the anticipatory step before the pedestrian is abreast of a
    // narrow post. At its centre the next half step may already be clear.
    Object.assign(w,point(t-.61,x));
    separateWalkers(life);
    const pace=sidewalkIntent(w,life,1/60,1);
    assert.ok(pace>0);
    if(!road(w))assert.ok(w.avoid*w.model.userData.rainSide<0,kind+' must step away from the obstacle');
  }
});

test('raised rain covers clear a high van but pass over a parked sedan without a detour',()=>{
  for(const type of ['van','sedan']){
    const w=walker(5,55,-2.61),life=scene(w);
    const car={...offset(w,yaw,0,1.36),type,yaw,active:true,speed:0};
    life.cars.push(car);
    separateWalkers(life);
    const u=w.model.userData.shelter;
    if(type==='van'){
      const c=centre(w);
      assert.equal(diskHit(c.x,c.z,u.r,carBox(car)),undefined);
      assert.ok(u.raise>0);
    }else assert.deepEqual([u.x,u.z,u.raise],[u.restX,u.restZ,0]);
    car.active=false;
    separateWalkers(life);
    assert.deepEqual([u.x,u.z,u.raise],[u.restX,u.restZ,0]);
  }
});

test('adjacent carriers with opposite hands make room, then let go on a dry or recycled rig',()=>{
  const a=walker(5,55,-3.15),b=walker(6,55,-2.07),life=scene(a,b);
  separateWalkers(life);
  const u=a.model.userData.shelter,v=b.model.userData.shelter;
  assert.ok(dist(centre(a),centre(b))>u.r+v.r);
  assert.ok((u.raise>0)!==(v.raise>0));
  assert.ok(Math.abs(dist(a,b)-1.08)<1e-6);
  rainGear(a,0);
  separateWalkers(life);
  assert.equal(a.model.userData.shelter,null);
  resetWalker(b);
  assert.equal(b.model.userData.shelter,null);
});

test('the carrying hand limits the shaft to a tangent outside either temple, including a direct hit',()=>{
  for(const d of [-1,1])for(const scale of [.89,1,1.05]){
    const head=new Vector3(-.154*d,.357,-.193).multiplyScalar(scale);
    for(const angle of [-.21,0,.21]){
      const pole=head.clone().normalize();pole.x+=angle;pole.normalize();
      clearShaft(pole,head.clone(),scale,new Vector3());
      assert.ok(Math.abs(pole.length()-1)<1e-7);
      assert.ok(head.clone().cross(pole).length()>=.159*scale-1e-6);
    }
    const safe=new Vector3(0,1,0);
    clearShaft(safe,head.clone(),scale,new Vector3());
    assert.deepEqual(safe.toArray(),[0,1,0]);
  }
});
