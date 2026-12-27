import assert from 'node:assert/strict';
import test from 'node:test';
import {Float32BufferAttribute,Mesh,Vector3} from '../vendor/three.module.min.js';
import {mountScooter} from '../scooter-fall.js';
import {poseLoose} from '../street-obstacles.js';

for(const sign of [-1,1])test('scooter folds only the pavement-side hardware, then resets · '+sign,()=>{
  // Two grips, the rear case and the lower frame each reach different
  // distances from the centreline. The large grip used to prop up the chassis.
  const coords=[];
  for(const s of [1,-1]){
    for(const [x,y,z] of [[.41,1.28,.422],[-.83,1.1,.254],[.29,.371,.183],[-.36,.28,.17],
      [.65,.064,.026],[-.65,.064,.026],[.314,1.09,.376],[-.219,.093,.303]]){
      coords.push(x,y,s*z);
    }
  }
  const attr=new Float32BufferAttribute(coords,3),original=attr.array.slice();
  const body=new Mesh(),shadow=new Mesh(),motion={x:12,z:-93,yaw:2.32,height:1.4,depth:.31};
  body.userData.foldBars=mountScooter(attr,motion,0);
  motion.hit={t:0,rate:1,age:2,sign,dx:0,dz:0,slideX:0,slideZ:0,lift:0,twist:0};
  const v=new Vector3();
  for(let j=0;j<=60;j++){
    motion.hit.t=j===60?1.8:j/60;
    poseLoose(body,shadow,motion,0);body.updateMatrix();
    let low=Infinity;
    for(let k=0;k<attr.count;k++){
      low=Math.min(low,v.fromBufferAttribute(attr,k).applyMatrix4(body.matrix).y);
      if(Math.sign(original[3*k+2])!==sign)assert.equal(attr.getZ(k),original[k*3+2]);
    }
    assert.ok(Math.abs(low-.062)<.009,'contact at '+j+' was '+low);
  }
  assert.ok(Math.abs(attr.getZ(sign>0?0:8))<.274);
  assert.ok(shadow.scale.z>1.48);
  motion.hit=null;
  poseLoose(body,shadow,motion,0);
  assert.deepEqual(attr.array,original);
  assert.equal(shadow.scale.z,1);
  assert.equal(body.rotation.z,0);
});
