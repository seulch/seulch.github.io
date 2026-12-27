import * as T from 'three';
import {decor} from './placements.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from './vendor/meshopt_decoder.mjs';

const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const library=new Map();
// Decode once. Clones share the compressed model's materials and GPU buffers.
export function propSource(id){
  if(!library.has(id))library.set(id,loader.loadAsync(new URL('./props/'+id+'.glb',import.meta.url).href).then(g=>{
    g.scene.traverse(mesh=>{
      if(!mesh.isMesh)return;
      if(!mesh.geometry.attributes.normal)mesh.geometry.computeVertexNormals();
      mesh.castShadow=!mesh.material.transparent;
      mesh.receiveShadow=true;
      const m=mesh.material;
      if(m.map)m.map.anisotropy=4;
      if(m.normalMap)m.normalMap.anisotropy=2;
      if(m.aoMap)m.aoMapIntensity=.85;
      if(m.name.endsWith('_paper')){m.transparent=false;m.alphaTest=.36;m.depthWrite=true;}
    });
    return g.scene;
  }).catch(error=>{
    library.delete(id);
    throw error;
  }));
  return library.get(id);
}
// Anchor at the lowest point of the rotated mesh, respecting tool pivots.
export function mount(source,x,y,z,yaw=0,size=1,tilt=0,roll=0){
  const group=source.clone(true);
  group.rotation.set(tilt,yaw,roll,'YXZ');
  group.scale.multiplyScalar(size);group.updateMatrixWorld();
  const a=new T.Box3().setFromObject(group,true);
  const p=a.getCenter(new T.Vector3());
  group.position.add(new T.Vector3(x-p.x,y-a.min.y,z-p.z));
  return group;
}
// Venue set dressing is requested only for rooms in use. No downloads
// are made from asset libraries in the shipped game.
export async function dressRoom(room){
  const entries=[...(decor[room.id]||[]),...room.furnishings];
  const queue=entries.map(async ([id,...transform])=>{
    try{
      const source=await propSource(id);
      if(!room.root.parent)return;
      room.root.add(mount(source,...transform));
    }catch(e){console.warn('Could not load optional furnishing',id,e.message);}
  });
  if(room.id==='shop'){
    queue.push(import('./shop-stock.js').then(({stockShop})=>{
      if(room.root.parent)return stockShop(room.root);
    }).catch(e=>console.warn('Counter displays unavailable',e.message)));
  }
  await Promise.all(queue);
  room.ready=true;
}
