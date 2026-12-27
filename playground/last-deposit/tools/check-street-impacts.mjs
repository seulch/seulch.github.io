// Run offline with Node. Exercise the same map objects, collision shapes
// and fall trajectories as the game, including the moving license plate.
import assert from 'node:assert/strict';
import * as map from '../map.js';
import {streetPlan} from '../street-obstacles.js';
import {fits,near,tickDebris,travel} from '../street-physics.js';
import {bodyHit,bumperHit,carBox} from '../collision.js';

const rates=[12,30,60],speeds=[2,7,22];
const plan=streetPlan(map);
const targets=[...new Set(plan.obstacles.map(q=>q.motion).filter(Boolean))];
let approaches=0,contacts=0,skipped=0;
const moving=p=>p.hit&&!p.hit.pinned&&!p.hit.crushed;

function approach(target,index,bearing,gear,pace){
  const yaw=target.yaw+bearing*Math.PI/12;
  const hz=rates[(bearing+pace*2+index)%rates.length];
  const speed=speeds[pace],start=map.offset(target,yaw,-6.7);
  const car={...start,speed:speed*gear,type:gear===1?'hero':'van',
    yaw:yaw+(gear<0?Math.PI:0),task:'driver',active:true};
  if(!fits(car)){skipped++;return;}
  approaches++;
  const touched=new Set(),cars=[car];
  const strike=p=>{contacts++;touched.add(p);};
  const inspect=(hit,first,second)=>{
    if(!hit||hit.depth<.001)return;
    assert.fail(JSON.stringify({first,second,depth:hit.depth,index,target:target.kind,
      x:target.x,z:target.z,bearing,gear,speed,hz,frame,carX:car.x,carZ:car.z}));
  };
  let frame=0;
  for(;frame<hz*(3.1/speed+1.18);frame++){
    const result=travel(car,1/hz,0,cars,[],strike);
    tickDebris(car,1/hz,cars);
    const a=carBox(car);
    for(const q of near(car.x,car.z)){
      if(!q.motion||q.motion.hit&&!q.motion.hit.pinned)continue;
      inspect(bodyHit(a,q),'vehicle',q.kind);
      inspect(bumperHit(a,q),'plate',q.kind);
    }
    for(const p of touched){
      if(!moving(p))continue;
      const b=p.hit.current;
      inspect(bodyHit(a,b),'vehicle',p.kind);
      inspect(bumperHit(a,b),'plate',p.kind);
      for(const q of near(b.x,b.z)){
        if(q.motion===p||q.motion?.hit&&!q.motion.hit.pinned)continue;
        inspect(bodyHit(b,q),p.kind,q.kind);
      }
      for(const other of touched)if(other!==p&&moving(other))
        inspect(bodyHit(b,other.hit.current),p.kind,other.kind);
    }
    if(!touched.size&&result.event)break;
  }
  // Move out of streaming range to restore the block for the next run.
  tickDebris({x:1e5,z:1e5},30,[]);
}

for(const [index,target] of targets.entries()){
  for(let bearing=0;bearing<24;bearing++)for(const gear of [1,-1]){
    for(let pace=0;pace<speeds.length;pace++)approach(target,index,bearing,gear,pace);
  }
}
assert.ok(approaches>0&&contacts>0,'The sweep must exercise street objects');
console.log({targets:targets.length,approaches,skipped,contacts});
