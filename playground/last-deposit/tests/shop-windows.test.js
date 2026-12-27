import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {safetyGlass,panes,strike,aimMirror} from '../shop-windows.js';

const angle=1.358,nx=Math.sin(angle),nz=Math.cos(angle);
function project(u,y,depth=0){
  return new T.Vector3(-1476+nz*u+nx*depth,y,391-nx*u+nz*depth);
}
function batch(){
  const v=[],colors=[];
  for(const center of [0,2]){
    for(const [side,y] of [[-1,.1],[1,.1],[1,2.9],[-1,2.9]]){
      v.push(...project(center+.97*side,y).toArray());colors.push(nx,0,nz);
    }
  }
  return {v,colors};
}
function wall(u,approach=22,depth=.021){
  const {x,z}=project(u,.7,depth);
  return {x,z,nx,nz,material:'wall',approach};
}

test('only glazing at bumper height inside the struck face receives a fracture',()=>{
  const [pane,other]=panes(batch());
  const hit=strike(pane,wall(-.61));
  assert.ok(Math.abs(hit.u+.61)<1e-9);
  assert.equal(strike(other,wall(-.61)),null);
  for(const e of [wall(1),wall(.18,4),wall(-.2,13,.38),wall(.13,11,-.11),
    {...wall(.4),nx:-nx,nz:-nz},{...wall(.4),material:'vehicle'},{...wall(.4),material:'rail'}]){
    assert.equal(strike(pane,e),null);
  }
  assert.equal(strike({...pane,bottom:1.12},wall(0)),null);
});

test('a crack stays on one leaf after streaming, and a resting bumper cannot repeat the glass sound',()=>{
  const windows=safetyGlass(T),q={};
  const upload=()=>{
    const mesh=new T.Mesh();
    windows.bind(q,batch(),mesh);
    return mesh.geometry.attributes.crack;
  };
  const a=upload();
  assert.ok(windows.hit(wall(.16)));
  assert.ok(!windows.hit(wall(.16)));
  assert.ok(!windows.hit(wall(.16,12)));
  for(let i=0;i<8;i++)assert.equal(a.getZ(i)>0,i<4);
  assert.ok(Math.abs(a.getX(0)+1.13)<.00001&&Math.abs(a.getX(1)-.81)<.00001);
  windows.sectors.delete(q);
  assert.ok(!windows.hit(wall(2)));
  const b=upload();
  assert.deepEqual(a.array,b.array);
  assert.ok(windows.hit(wall(2)));
  assert.equal(b.getZ(2),b.getZ(6));
});

test('the off-axis mirror maps traffic to its optical position and clips the shop interior',()=>{
  const camera=new T.PerspectiveCamera(),[pane]=panes(batch());
  for(const offset of [-4.3,0,3.7])for(const distance of [.34,2.2,9.6]){
    const eye=project(offset,1.74,distance);
    aimMirror(camera,eye,pane,-5,5,0,4);
    assert.ok(camera.position.distanceTo(project(offset,1.74,-distance))<1e-9);
    assert.ok(project(0,1.74,-.08).project(camera).z<-1);
    for(const x of [-2.41,0,1.305]){
      const point=project(x,1.09,4.7),sample=point.clone().project(camera);
      const t=distance/(distance+4.7);
      const across=offset+(x-offset)*t,height=1.74+(1.09-1.74)*t;
      assert.ok(Math.abs(sample.x+across/5)<1e-8);
      assert.ok(Math.abs(sample.y-(height/2-1))<1e-8);
      assert.ok(sample.z>-1&&sample.z<1);
    }
  }
});
