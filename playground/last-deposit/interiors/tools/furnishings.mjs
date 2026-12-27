// Add the exact placed, quantized triangles as occluders in the room bake.
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import * as T from '../../vendor/three.module.min.js';
import {MeshoptDecoder} from '../../vendor/meshopt_decoder.mjs';
import {decor} from '../../placements.js';

const require=createRequire(import.meta.url);
const cache=new Map();
async function vertices(id){
  if(cache.has(id))return cache.get(id);
  const {NodeIO}=require('@gltf-transform/core');
  const {ALL_EXTENSIONS}=require('@gltf-transform/extensions');
  await MeshoptDecoder.ready;
  const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder});
  const doc=await io.read(fileURLToPath(new URL('../../props/'+id+'.glb',import.meta.url)));
  const data={points:[],indices:[]};
  doc.getRoot().listScenes()[0].traverse(node=>{
    const matrix=new T.Matrix4().fromArray(node.getWorldMatrix());
    for(const face of node.getMesh()?.listPrimitives()||[]){
      const start=data.points.length, positions=face.getAttribute('POSITION');
      for(let k=0;k<positions.getCount();k++){
        data.points.push(new T.Vector3().fromArray(positions.getElement(k,[])).applyMatrix4(matrix));
      }
      for(const i of face.getIndices().getArray())data.indices.push(start+i);
    }
  });
  cache.set(id,data);
  return data;
}
export async function addFurnishings(room,p,n,ix,furnishings){
  for(const [id,x,y,z,yaw=0,scale=1,tilt=0,roll=0] of [...(decor[room]||[]),...furnishings]){
    const {points,indices}=await vertices(id),start=p.length/3;
    const rotation=new T.Euler(tilt,yaw,roll,'YXZ');
    const world=points.map(v=>v.clone().multiplyScalar(scale).applyEuler(rotation));
    const box=new T.Box3().setFromPoints(world),mid=box.getCenter(new T.Vector3());
    for(const v of world){
      p.push(v.x+x-mid.x,v.y+y-box.min.y,v.z+z-mid.z);
      n.push(0,1,0); // Only the receiving charts use vertex normals.
    }
    for(const i of indices)ix.push(i+start);
  }
}
