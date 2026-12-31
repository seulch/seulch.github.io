import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import test from 'node:test';
import {MeshoptDecoder} from '../vendor/meshopt_decoder.mjs';
import {decor} from '../placements.js';

const root=new URL('../',import.meta.url);
const read=path=>readFileSync(new URL(path,root));
const ids=readdirSync(new URL('props/',root)).filter(f=>f.endsWith('.glb')).map(f=>f.slice(0,-4));
const credits=read('props/README.md').toString();

test('all placed props have local, decodable geometry and source credits',async()=>{
  await MeshoptDecoder.ready;
  const used=new Set(Object.values(decor).flat().map(([id])=>id));
  const code=['interiors.js','avenue.js','street-props.js','street-obstacles.js'].map(p=>read(p).toString()).join('\n');
  for(const id of ids)if(code.includes(id))used.add(id);
  assert.deepEqual([...used].sort(),ids.sort());
  for(const id of ids){
    const raw=read('props/'+id+'.glb');
    assert.equal(raw.toString('ascii',0,4),'glTF',id);
    assert.equal(raw.readUInt32LE(8),raw.length,id);
    const end=20+raw.readUInt32LE(12);
    const json=JSON.parse(raw.toString('utf8',20,end));
    const bin=raw.subarray(end+8);
    assert.ok(credits.includes('polyhaven.com/a/'+id+')'),id);
    assert.ok(json.meshes.length>0,id);
    // Prop clones are independent static transforms. A retained armature
    // would bind every instance to the source's original coordinate frame.
    assert.ok(!json.skins?.length,id);
    for(const image of json.images??[]){
      assert.equal(image.uri,undefined,id);
      const view=json.bufferViews[image.bufferView];
      assert.ok(view.byteLength>0&&(view.byteOffset??0)+view.byteLength<=bin.length,id);
    }
    let decoded=0;
    for(const view of json.bufferViews){
      const pack=view.extensions?.EXT_meshopt_compression;
      if(!pack)continue;
      const off=pack.byteOffset??0;
      assert.equal(pack.byteStride*pack.count,view.byteLength,id);
      assert.ok(off+pack.byteLength<=bin.length,id);
      MeshoptDecoder.decodeGltfBuffer(new Uint8Array(view.byteLength),pack.count,pack.byteStride,
        bin.subarray(off,off+pack.byteLength),pack.mode,pack.filter);
      decoded++;
    }
    assert.ok(decoded>0,id);
  }
});

test('lower-detail trees use the installed branch and trunk vertices',()=>{
  const glb=read('props/jacaranda_tree.glb');
  const doc=JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12)));
  const bin=read('art/canopy/branches.bin');
  let offset=4;
  for(const [i,part] of doc.meshes[0].primitives.entries()){
    const size=bin.readUInt16LE(i*2),count=doc.accessors[part.attributes.POSITION].count;
    assert.ok(size>0&&size%3===0&&size<doc.accessors[part.indices].count/10);
    for(let k=0;k<size;k++,offset+=2)assert.ok(bin.readUInt16LE(offset)<count);
  }
  assert.equal(offset,bin.length);
});

test('shipped pavement, canopy, cast and interior atlases are WebP',()=>{
  const paths=['art/grass_path_2','art/leafy_grass','art/leaf-normal','art/parkland',
    'art/asphalt_02_ard','art/electronic','art/suites','art/paver-normal','art/sky-day','art/sky-dawn','art/sky-rain','art/canopy/leaf','art/canopy/alpha','art/facade-retail','art/facade-floors',
    'art/verges','art/irradiance','art/verges-mobile','art/irradiance-mobile','art/coex-hotel','actors/bomber','actors/faces','actors/hair','actors/profiles'];
  const rooms=readdirSync(new URL('interiors/',root)).filter(n=>n.endsWith('-light.webp'));
  assert.equal(rooms.length,13);
  assert.equal(read('art/canopy/clusters.bin').length,2580*3);
  for(const file of [...paths.map(p=>p+'.webp'),...rooms.map(p=>'interiors/'+p)]){
    const bytes=read(file);
    assert.equal(bytes.toString('ascii',0,4),'RIFF',file);
    assert.equal(bytes.toString('ascii',8,12),'WEBP',file);
    assert.equal(bytes.readUInt32LE(4)+8,bytes.length,file);
  }
});

test('the import map and cache-busted game entry point resolve locally',()=>{
  const page=read('index.html').toString();
  const {imports}=JSON.parse(page.match(/<script type="importmap">([^<]+)<\/script>/)[1]);
  const version=page.match(/src="\.\/main\.js(\?v=\d+)"/)[1];
  for(const [from,to] of Object.entries(imports)){
    if(!from.startsWith('./'))continue;
    assert.equal(to,from+version,from);
    assert.ok(read(from).length,from);
  }
  assert.ok(read('interiors.js').toString().includes('-light.webp'+version));
});
