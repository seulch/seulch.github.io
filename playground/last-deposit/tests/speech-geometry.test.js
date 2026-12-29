import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {register} from 'node:module';
import {BufferGeometry,BufferAttribute} from '../vendor/three.module.min.js';

// Resolve the same bare import as the game. Avoid loading textures or WebGL.
// Node 22.12 supports register(), but not the newer synchronous hooks.
const three=new URL('../vendor/three.module.min.js',import.meta.url);
register('data:text/javascript,'+encodeURIComponent(`
  export function resolve(id,ctx,next){
    return next(id==='three'?${JSON.stringify(three.href)}:id,ctx);
  }
`));
const {mouths,articulate}=await import('../actors/expression.js');

// Use the indexed triangles from the actual faces, including the long
// edge under Mina's right mouth corner and the asymmetric lips on Joon.
function head(model){
  const b=readFileSync(new URL('../actors/'+model+'.glb',import.meta.url));
  const end=20+b.readUInt32LE(12),file=JSON.parse(b.toString('utf8',20,end));
  const mesh=file.meshes[0].primitives[0];
  function read(id,Type,n){
    const a=file.accessors[id],v=file.bufferViews[a.bufferView];
    const start=b.byteOffset+end+8+(v.byteOffset||0)+(a.byteOffset||0);
    return new BufferAttribute(new Type(b.buffer,start,a.count*n),n);
  }
  const geo=new BufferGeometry();
  geo.setAttribute('position',read(mesh.attributes.POSITION,Float32Array,3));
  geo.setIndex(read(mesh.indices,Uint16Array,1));
  return geo;
}

for(const model of ['joon','mina','tae'])test(model+' mouth opens only between the two lip corners',()=>{
  const geo=head(model),original=geo.attributes.position.array.slice();
  const [mx,,radius]=mouths[model];
  articulate(geo,model);
  const {position:p,lipEdge:band}=geo.attributes;
  assert.deepEqual(p.array.subarray(0,original.length),original);
  const x=[];
  for(const i of new Set(geo.index.array)){
    assert.ok(i<p.count);
    if(band.getX(i)!==2)continue;
    x.push(p.getX(i)-mx);
    // A closed mouth has a shared seam at every cut.
    for(const axis of ['getX','getY','getZ']){
      assert.equal(p[axis](i),p[axis](i-1));
      assert.equal(p[axis](i),p[axis](i-2));
    }
  }
  x.sort((a,b)=>a-b);
  assert.ok(Math.abs(x[0]+radius)<.000001&&Math.abs(x.at(-1)-radius)<.000001);
  for(let i=1;i<x.length;i++)assert.ok(x[i]-x[i-1]<.0046,'unsplit lip span');
  assert.ok(p.array.length-original.length<3*400);
});
