import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {makeFragments} from '../crash-fx.js';

function strike(material='wall',extra={},wet=0){
  const cloud=makeFragments(T),car=new T.Group();
  car.rotation.y=.742;
  cloud.mesh.onAfterRender();
  cloud.emit(car,{x:18,z:-17,across:0,along:1,side:.93,forward:1,severity:1,slide:0,age:0,
    material,...extra},17,wet,.28);
  const {geometry,material:mat}=cloud.mesh;
  return {cloud,car,geometry,age:mat.uniforms.age,...geometry.attributes};
}

test('offset hit at a rotated wall ejects both ways along the wall, entirely into free space',()=>{
  const {car,geometry,origin,velocity,age}=strike();
  const x=Math.sin(car.rotation.y),z=Math.cos(car.rotation.y);
  let left=0,right=0,firstFrame=0;
  for(let i=0;i<geometry.instanceCount;i++){
    const dx=velocity.getX(i),dz=velocity.getZ(i);
    assert.ok(origin.getX(i)*x+origin.getZ(i)*z<0);
    assert.ok(dx*x+dz*z<0);
    if(dx*z-dz*x<0)left++;else right++;
    if(origin.getW(i)<age.value)firstFrame++;
  }
  assert.ok(left&&right&&firstFrame);
});

test('fragments carry the moving vehicle contact forward, and water quenches sparks',()=>{
  const strikeCar=wet=>strike('vehicle',{slide:16},wet);
  const sparks=({shape,geometry})=>{
    let result=0;
    for(let i=0;i<geometry.instanceCount;i++)if(shape.getX(i)===0)result++;
    return result;
  };
  const dry=strikeCar(0),wet=strikeCar(1);
  assert.ok(sparks(dry)>sparks(wet));
  assert.equal(sparks(strike('tree')),0);
  assert.ok(dry.geometry.instanceCount<=80&&wet.geometry.instanceCount<=80);
  const x=Math.sin(dry.car.rotation.y),z=Math.cos(dry.car.rotation.y);
  for(let i=0;i<dry.geometry.instanceCount;i++){
    const forward=dry.velocity.getX(i)*x+dry.velocity.getZ(i)*z;
    assert.ok(forward>0&&forward<=8);
  }
});

test('soft and parking contacts stay quiet, resetting the owner clears a live burst immediately',()=>{
  assert.equal(strike('cardboard').geometry.instanceCount,0);
  assert.equal(strike('vehicle',{severity:.09}).geometry.instanceCount,0);
  const {cloud,car,geometry}=strike('signal');
  cloud.tick(new T.Group(),0);
  assert.ok(geometry.instanceCount>0&&cloud.mesh.visible);
  cloud.tick(car,0);
  assert.equal(geometry.instanceCount,0);
  assert.equal(cloud.owner,null);
  assert.equal(cloud.mesh.visible,false);
});
