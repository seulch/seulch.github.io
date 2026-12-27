// Reuse the installed tree's quantized vertices, bark and branching pattern.
// Only a reduced triangle list is needed in the second ring of trees.
import {writeFile} from 'node:fs/promises';
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {MeshoptSimplifier,MeshoptDecoder} from 'meshoptimizer';

await Promise.all([MeshoptSimplifier.ready,MeshoptDecoder.ready]);
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({'meshopt.decoder':MeshoptDecoder});
const doc=await io.read('props/jacaranda_tree.glb');
const indices=[];
for(const piece of doc.getRoot().listMeshes()[0].listPrimitives()){
  const n=piece.getMaterial().getName();
  const budget=n.endsWith('_trunk')?840:960;
  const attr=piece.getAttribute('POSITION');
  if(attr.getCount()>65535)throw Error('Expected 16-bit vertices');
  const positions=Float32Array.from(attr.getArray());
  const input=Uint32Array.from(piece.getIndices().getArray());
  const [tri]=MeshoptSimplifier.simplify(input,positions,3,budget*3,.024,['Permissive','Prune']);
  const data=Uint16Array.from(tri);
  console.log(n,tri.length/3);
  indices.push(data);
}
const counts=Uint16Array.from(indices.map(p=>p.length));
await writeFile('art/canopy/branches.bin',Buffer.concat([counts,...indices].map(p=>Buffer.from(p.buffer))));
