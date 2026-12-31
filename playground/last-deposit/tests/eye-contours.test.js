import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {refineHead,portraits} from '../actors/portrait.js';

// Read only the rig data used by the head pass, without constructing a
// renderer or decoding the images in the six local GLBs.
function scan(name){
  const raw=readFileSync(new URL('../actors/'+name+'.glb',import.meta.url));
  const end=20+raw.readUInt32LE(12),file=JSON.parse(raw.toString('utf8',20,end));
  const mesh=file.meshes[0].primitives[0],geo=new T.BufferGeometry();
  function attr(index,Type,width){
    const a=file.accessors[index],b=file.bufferViews[a.bufferView];
    const from=raw.byteOffset+end+8+(b.byteOffset||0)+(a.byteOffset||0);
    const stride=b.byteStride/Type.BYTES_PER_ELEMENT||width;
    const src=new Type(raw.buffer,from,a.count*stride);
    const out=new Type(a.count*width);
    for(let i=0;i<a.count;i++)for(let k=0;k<width;k++)out[i*width+k]=src[i*stride+k];
    return new T.BufferAttribute(out,width,!!a.normalized);
  }
  const a=mesh.attributes;
  geo.setAttribute('position',attr(a.POSITION,Float32Array,3));
  geo.setAttribute('normal',attr(a.NORMAL,Int8Array,3));
  geo.setAttribute('skinIndex',attr(a.JOINTS_0,Uint8Array,4));
  geo.setAttribute('skinWeight',attr(a.WEIGHTS_0,Uint8Array,4));
  geo.setAttribute('lipEdge',new T.BufferAttribute(new Float32Array(geo.attributes.position.count),1));
  geo.setIndex(attr(mesh.indices,Uint16Array,1));
  return geo;
}

for(const name of ['joon','mina','tae'])test(name+' close eyes keep a smooth, round surface as the head turns',()=>{
  const source=scan(name),copy=source.attributes.position.array.slice();
  const near=refineHead(source,name,T);
  assert.deepEqual(source.attributes.position.array,copy);
  const [,,h,half,axis]=portraits[name],{position:p,normal:n,skinWeight}=near.attributes;
  for(const side of [-1,1]){
    const center=axis+side*half;
    let front=0,inside=0,outside=0,rows=0;
    for(let i=0;i<p.count;i++){
      const x=side*(p.getX(i)-center),y=p.getY(i)-h,z=p.getZ(i);
      if(Math.abs(x)>.009||Math.abs(y)>.0048||z<.04)continue;
      // The bind normal used to point nearly down under Mina's lashes.
      // Every point of the visible iris must now face forward, even at
      // UV seams. An outer rim slopes away on both sides of the face.
      assert.ok(n.getZ(i)>.84);
      assert.ok(Math.abs(n.getY(i))<.25,'no sharp vertical fold through the iris');
      assert.ok(Math.abs(new T.Vector3().fromBufferAttribute(n,i).length()-1)<.009);
      const w=new T.Vector4().fromBufferAttribute(skinWeight,i);
      assert.ok(Math.abs(w.x+w.y+w.z+w.w-1)<.001);
      if(Math.abs(x)<.004)front=Math.max(front,z);
      if(x<-.005)inside=Math.max(inside,z);
      if(x>.005)outside=Math.max(outside,z);
      rows++;
    }
    assert.ok(rows>=5,'iris vertices '+rows);
    assert.ok(inside>0&&outside>0&&front>outside+.00085,'corneal curve at both corners');
  }
});

test("Mina's swept hair covers the ear without inheriting its recessed normals",()=>{
  const source=scan('mina'),original=source.attributes.normal.array.slice();
  const near=refineHead(source,'mina',T);
  assert.deepEqual(source.attributes.normal.array,original,'leave the far rig unchanged');
  const {position:p,normal:n}=near.attributes;
  let covered=0,folds=0;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    if(x<.081||y<1.589||y>1.647||z<-.027||z>.022)continue;
    if(i<source.attributes.position.count&&source.attributes.normal.getX(i)<.5)folds++;
    // At this side of the head the hair falls down and back. An upward,
    // downward or inward-facing fold picks up a false ear-shaped highlight.
    assert.ok(n.getX(i)>.82);
    assert.ok(Math.abs(n.getY(i))<.23);
    assert.ok(Math.abs(new T.Vector3().fromBufferAttribute(n,i).length()-1)<.009);
    covered++;
  }
  assert.ok(folds>1&&covered>50,'sample the actual ear and its subdivided neighbours');
});
