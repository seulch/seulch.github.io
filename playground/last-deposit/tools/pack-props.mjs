// Offline only. Pass one or more unpacked Poly Haven 1k glTF scene paths.
// The parent folder name is the asset id used for the game's placements.
import {basename,dirname,resolve} from 'node:path';
import {readFile,writeFile} from 'node:fs/promises';
import {NodeIO,Logger} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {weld,prune,dedup,flatten,join,simplify,textureCompress,meshopt} from '@gltf-transform/functions';
import {MeshoptEncoder,MeshoptSimplifier} from 'meshoptimizer';
import sharp from 'sharp';

const paths=process.argv.slice(2);
if(!paths.length)throw Error('Pass a path to an unpacked scene in a folder named after its Poly Haven asset ID.');
const manifest=await readFile(new URL('../props/README.md',import.meta.url),'utf8');
await Promise.all([MeshoptEncoder.ready,MeshoptSimplifier.ready]);
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder});
for(const file of paths){
  const name=basename(dirname(resolve(file)));
  if(!/^[a-z0-9_]+$/.test(name)||!manifest.includes('polyhaven.com/a/'+name+')'))throw Error('Uncredited asset '+name);
  const doc=await io.read(file);
  doc.setLogger(new Logger(Logger.Verbosity.ERROR));
  const root=doc.getRoot();
  for(const a of root.listAnimations())a.dispose();
  if(name==='jacaranda_tree'){
    // Canopy leaf positions are stored separately for the instanced renderer.
    const mesh=root.listMeshes()[0];
    mesh.removePrimitive(mesh.listPrimitives()[2]);
    for(const p of mesh.listPrimitives()){
      p.setAttribute('COLOR_0',null);
      p.setAttribute('COLOR_1',null);
    }
  }
  if(name==='bench_vice_01'){
    for(const n of root.listNodes())n.setSkin(null);
    for(const skin of root.listSkins())skin.dispose();
    for(const mesh of root.listMeshes())for(const prim of mesh.listPrimitives()){
      prim.setAttribute('JOINTS_0',null);
      prim.setAttribute('WEIGHTS_0',null);
    }
  }
  const primitives=root.listMeshes().flatMap(m=>m.listPrimitives());
  if(name==='korean_public_payphone_01')for(const p of primitives)p.setAttribute('NORMAL',null);
  const tri=primitives.reduce((sum,p)=>sum+p.getIndices().getCount()/3,0);
  const large=/tool_cart|welding|chest|ladder|jacaranda|korean_public|drill|utility_box|hand_truck|potted_plant_02/;
  const size=large.test(name)?512:/fire_extinguisher|crate/.test(name)?320:384;
  const limit=/jacaranda/.test(name)?8700:/cart|korean_public|drill|potted_plant_02/.test(name)?12000:6500;
  const dataSize=Math.min(320,size);
  await doc.transform(prune(),dedup(),flatten(),join(),weld());
  if(tri>limit*1.15)await doc.transform(simplify({
    simplifier:MeshoptSimplifier,ratio:limit/tri,error:/jacaranda/.test(name)?.04:.003
  }));
  const common={encoder:sharp,targetFormat:'webp'};
  await doc.transform(prune(),dedup(),
    textureCompress({...common,resize:[size,size],quality:82,effort:5,slots:/^(baseColorTexture|emissiveTexture)$/}),
    textureCompress({...common,resize:[dataSize,dataSize],quality:74,effort:4,slots:/^(?!baseColorTexture|emissiveTexture).+/}),
    meshopt({encoder:MeshoptEncoder,level:'medium'})
  );
  const data=await io.writeBinary(doc);
  await writeFile(new URL('../props/'+name+'.glb',import.meta.url),data);
  console.log(name,Math.round(data.length/1024)+' KiB');
}
