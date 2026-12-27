import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {dippedProjectors,beamUniforms} from '../beam-field.js';

function rig(){
  const scene=new T.Scene(),model=new T.Group(),body=new T.Group();
  body.name='Coachwork';
  model.add(body);scene.add(model);
  const background=scene.background=new T.Color(0x123456);
  const override=scene.overrideMaterial=new T.MeshBasicMaterial();
  const {userData:data}=model;
  data.bulbs=new T.Vector4(1,1,1,1);
  data.headlamps=[new T.Vector3(.56,.64,2.32),new T.Vector3(-.56,.64,2.32)];
  const atlas=new T.WebGLRenderTarget(1,1);
  const projected=[];
  const renderer={
    autoClear:true,initRenderTarget(){},setRenderTarget(rt){assert.equal(rt,atlas);},
    clear(){projected.length=0;},
    render(s,camera){
      // Three clears the whole atlas for a solid background, even if
      // autoClear is false. A second pass must retain the left lens.
      if(this.autoClear||s.background?.isColor)this.clear();
      assert.equal(model.visible,false);
      projected.push({lens:camera.position.clone(),viewport:atlas.viewport.toArray()});
    }
  };
  const project=dippedProjectors(renderer,scene,new T.MeshDepthMaterial(),()=>atlas);
  const cast=(q=2,day=0)=>{
    projected.length=0;
    project({model},q,day);
    assert.equal(scene.background,background);
    assert.equal(scene.overrideMaterial,override);
    assert.ok(model.visible&&renderer.autoClear);
    return projected;
  };
  return {cast,body,data,model};
}
test('both lamp projections survive the second draw and follow a crushed, pitching nose',()=>{
  const {cast,model,body,data}=rig();
  model.position.set(183,0,-230);
  model.rotation.y=1.37;body.rotation.x=.09;
  const shots=cast();
  assert.deepEqual(shots.map(q=>q.viewport),[[0,0,512,256],[512,0,512,256]]);
  const first=shots[0].lens;
  data.headlamps[0].z-=.32;
  const next=cast(1);
  assert.ok(Math.abs(first.distanceTo(next[0].lens)-.32)<1e-8);
  assert.deepEqual(next[1].viewport,[320,0,320,160]);
  for(const [i,q] of next.entries()){
    const ahead=new T.Vector3(0,0,1).transformDirection(body.matrixWorld);
    const point=q.lens.clone().addScaledVector(ahead,7).applyMatrix4(beamUniforms.beamVP.value[i]);
    assert.ok(Math.hypot(point.x,point.y)<1e-7&&Math.abs(point.z)<1);
  }
});
test('broken lamps, daytime and Performance never reuse a live beam',()=>{
  const {cast,data}=rig();
  data.bulbs.x=0;
  assert.deepEqual(cast().map(q=>q.viewport[0]),[512]);
  assert.equal(beamUniforms.beamPower.value.x,0);
  assert.ok(beamUniforms.beamPower.value.y>0);
  for(const pair of [[0,0],[2,1],[2,0]]){
    if(pair[0]===2&&!pair[1])data.bulbs.y=0;
    assert.equal(cast(...pair).length,0);
    assert.equal(beamUniforms.beamPower.value.length(),0);
  }
});
