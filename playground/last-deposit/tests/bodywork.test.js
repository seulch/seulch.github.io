import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {prepareImpact,setBodywork} from '../vehicles/bodywork.js';
import {zones} from '../vehicles/damage.js';
import {parts} from '../vehicles/crumple.js';
import {makeFragments} from '../crash-fx.js';

const spec={L:2.35,W:.954,axle:1.406,emitters:[[0,1],[2,3]]};
const mark={x:.48,z:spec.L,span:.83,depth:.33,slide:.04};
function shell(){
  const g=new T.BufferGeometry();
  const p=new T.Float32BufferAttribute([.56,.63,2.33,.56,.65,2.33,-.56,.63,2.33,-.56,.65,2.33,
    .83,.55,2.25,-.83,.55,2.25,.65,.49,-2.28,-.65,.49,-2.28],3);
  g.setAttribute('position',p);
  g.setAttribute('restPanel',p);
  g.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(p.count*3).fill(.8),3));
  g.setAttribute('panelKind',new T.Uint8BufferAttribute(new Uint8Array(p.count).fill(parts.lamp),1));
  g.setIndex([0,2,1,2,3,1,4,0,1,2,5,3,4,5,0,4,6,7,5,4,7]);
  g.computeVertexNormals();g.computeBoundingSphere();
  const range=(start,count)=>({drawRange:{start,count}});
  g.doors={both:range(3,15),1:{fixed:range(3,18),moving:range(0,3)}};
  return g;
}
function vehicle(body){
  const mesh=()=>({geometry:body});
  return {spec,skin:mesh(),panes:mesh(),distant:mesh(),bumper:{},
    headlamps:[new T.Vector3(),new T.Vector3()],
    uniforms:{hits:{value:Array.from({length:zones},()=>new T.Vector4())},
      rupture:{value:new T.Vector4()},abrasion:{value:new T.Vector4()},bulbs:{value:new T.Vector4()},hitCount:{}}};
}

test('the impact warm-up and striking one car never alter shared factory data or another car',()=>{
  const body=shell(),a=vehicle(body),b=vehicle(body);
  const rest=body.attributes.position.array.slice(),normal=body.attributes.normal.array.slice();
  prepareImpact({spec,body});
  setBodywork(a,[mark]);
  const dent=a.skin.geometry;
  assert.equal(b.skin.geometry,body);
  assert.equal(body.attributes.position,body.attributes.restPanel);
  assert.deepEqual(body.attributes.position.array,rest);
  assert.deepEqual(body.attributes.normal.array,normal);
  assert.equal(dent.index,body.index);
  for(const k of ['restPanel','color','panelKind'])assert.equal(dent.attributes[k],body.attributes[k]);
  for(const k of ['position','normal'])assert.notEqual(dent.attributes[k],body.attributes[k]);
  assert.equal(dent.doors[1].moving.attributes.position,dent.attributes.position);
  assert.deepEqual(dent.doors[1].moving.drawRange,{start:0,count:3});
  assert.ok(a.headlamps[0].z<a.headlamps[1].z-.15);
  const shape=dent.attributes.position.array.slice();
  setBodywork(a,[mark]);
  assert.deepEqual(dent.attributes.position.array,shape);
  assert.ok(a.bumper.frontProfile.every(Number.isFinite));
});

test('a repair releases only private GPU streams, even when a matching car is also dented',()=>{
  const body=shell(),a=vehicle(body),b=vehicle(body);
  setBodywork(b,[mark]);const neighbour=b.skin.geometry.attributes.position.array.slice();
  for(let i=0;i<5;i++){
    setBodywork(a,[mark]);
    assert.ok(a.uniforms.rupture.value.z>.5);
    let panels=0,ranges=0;
    for(const {crushed,views} of a.panels){
      crushed.addEventListener('dispose',()=>{
        assert.equal(crushed.index,null);
        assert.deepEqual(Object.keys(crushed.attributes).sort(),['normal','position']);
        panels++;
      });
      for(const g of views)g.addEventListener('dispose',()=>{
        assert.equal(g.index,null);assert.equal(Object.keys(g.attributes).length,0);ranges++;
      });
    }
    setBodywork(a,[]);
    assert.equal(a.uniforms.rupture.value.z,0);
    assert.equal(panels,3);assert.equal(ranges,9);
    assert.equal(a.skin.geometry,body);assert.equal(a.panels,null);
    assert.ok(!a.bumper.active&&a.headlamps[0].z>2.32);
    assert.equal(b.skin.geometry.attributes.restPanel,body.attributes.position);
    assert.deepEqual(b.skin.geometry.attributes.position.array,neighbour);
  }
});

test('priming impact sparks draws no particles and leaves a reusable batch for later strikes',()=>{
  const cloud=makeFragments(T),car=new T.Group(),{mesh}=cloud;
  const hit={x:10,z:-6,severity:.9,slide:5,material:'streetlamp',side:.4,forward:-1};
  assert.equal(mesh.geometry.instanceCount,0);
  mesh.onAfterRender();
  assert.equal(mesh.visible,false);
  for(let i=0;i<2;i++){
    cloud.emit(car,hit,21);
    assert.equal(cloud.mesh,mesh);
    assert.equal(mesh.visible,true);
    assert.ok(mesh.geometry.instanceCount>0);
    mesh.onAfterRender();
    assert.equal(mesh.visible,true);
    cloud.tick(car,1);
    assert.equal(mesh.visible,false);
    assert.equal(cloud.owner,null);
  }
});
