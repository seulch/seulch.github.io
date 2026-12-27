// Offline lighting and character accessibility. See ../README.md for usage.
import {addFurnishings} from './furnishings.mjs';
import {readFileSync, writeFileSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const game=new URL('../../',import.meta.url);
const source=path=>new URL(path,game);
const files=process.argv.slice(2);
const human=files.includes('--actors');
const work=mkdtempSync(join(tmpdir(),'last-deposit-bake-'));
const engine=join(work,'raycast');
const input=join(work,'scene.bin'),output=join(work,'lighting.raw');

function trace(positions,normals,indices,charts=[],bounds=[]){
  const parts=[
    Int32Array.of(positions.length/3,indices.length,charts.length,1024),
    Float32Array.from(positions), Float32Array.from(normals), Int32Array.from(indices),
    Int32Array.from(charts.flatMap(c=>[c.i,c.x,c.y,c.w,c.h])),
    Float32Array.from(bounds)
  ];
  writeFileSync(input,Buffer.concat(parts.map(a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength))));
  execFileSync(engine,[input,output]);
  return readFileSync(output);
}

async function rooms(){
  const sharp=require('sharp');
  const vendor=source('vendor/three.module.min.js').href;
  const T=await import(vendor);
  // Import the production builder without a browser or vehicle loader. The car
  // on the service lift casts from a conservative proxy of its main volume.
  const module=readFileSync(source('interiors.js'),'utf8')
    .replace("from 'three'",'from '+JSON.stringify(vendor))
    .replace("from './map.js'",'from '+JSON.stringify(source('map.js').href))
    .replace("import { makeCar } from './vehicles.js';","const makeCar=()=>new T.Group();")
    .replace('function buildRoom(id,resources)','export function buildRoom(id,resources)')
    .replace('lightCharts(g,main?this.faces:[]);','g.userData.charts=lightCharts(g,main?this.faces:[]);')
    +'\nexport {theme};';
  const {buildRoom,theme}=await import('data:text/javascript;base64,'+Buffer.from(module).toString('base64'));
  const r=new Proxy({}, {get:()=>[.5,.5,1,1]});
  for(const id of (files.length?files:Object.keys(theme))){
    if(!Object.hasOwn(theme,id))throw Error('Unknown room '+id);
    const room=buildRoom(id,{r,materials:Array.from({length:4},()=>new T.MeshBasicMaterial())});
    const g=room.batches[0].geometry,charts=g.userData.charts;
    const p=[...g.attributes.position.array],n=[...g.attributes.normal.array],ix=[...g.index.array];
    if(id==='garage'){
      const car=new T.BoxGeometry(1.87,1.3,4.65).rotateY(-.078).translate(3.675,1.436,-.44),start=p.length/3;
      p.push(...car.attributes.position.array);n.push(...car.attributes.normal.array);
      ix.push(...Array.from(car.index.array,i=>i+start));
    }
    await addFurnishings(id,p,n,ix,room.furnishings);
    const size=1024;
    if(!charts.length||charts.some(c=>c.x+c.w+2>size||c.y+c.h+2>size))throw Error('Invalid charts for '+id);
    const data=trace(p,n,ix,charts,[room.W,room.H,room.D]);
    const image=sharp(data,{raw:{width:size,height:size,channels:3}});
    const info=await image.blur(.63).webp({quality:89,effort:4,smartSubsample:true})
      .toFile(fileURLToPath(source('interiors/'+id+'-light.webp')));
    console.log(id,charts.length+' charts',info.size+' bytes');
  }
}

function actors(){
  for(const name of ['joon','tae','mina','elder','patrol','student']){
    const src=source('actors/'+name+'.glb'),raw=readFileSync(src),len=raw.readUInt32LE(12);
    const json=JSON.parse(raw.subarray(20,20+len)),bin=raw.subarray(28+len);
    const glb=json.meshes[0].primitives[0];
    function attribute(index,type,components){
      const acc=json.accessors[index],view=json.bufferViews[acc.bufferView];
      const stride=(view.byteStride||components*type.BYTES_PER_ELEMENT)/type.BYTES_PER_ELEMENT;
      const offset=bin.byteOffset+(view.byteOffset||0)+(acc.byteOffset||0);
      const values=new type(bin.buffer,offset,(acc.count-1)*stride+components);
      return Array.from({length:acc.count*components},(_,i)=>values[Math.floor(i/components)*stride+i%components]);
    }
    const p=attribute(glb.attributes.POSITION,Float32Array,3);
    const n=attribute(glb.attributes.NORMAL,Int8Array,3).map(v=>v/127);
    const i=attribute(glb.indices,Uint16Array,1);
    const ao=trace(p,n,i);
    const a=json.accessors[glb.attributes._CAVITY],v=json.bufferViews[a.bufferView];
    if(ao.length!==a.count||a.componentType!==5121||!a.normalized)throw Error('Unexpected cavity format '+name);
    ao.copy(bin,(v.byteOffset||0)+(a.byteOffset||0));
    writeFileSync(src,raw);console.log(name,ao.length+' vertices');
  }
}

try{
  execFileSync(process.env.CXX||'c++',['-std=c++17','-O3','-ffast-math','-pthread','-o',engine,
    fileURLToPath(new URL('./raycast.cpp',import.meta.url))]);
  if(human)actors();else await rooms();
}finally{
  rmSync(work,{recursive:true,force:true});
}
