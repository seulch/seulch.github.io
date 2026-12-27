// OSM geometry in the same metre coordinates as the road and building plan.
// Index a segment along its entire span, including its rounded endpoints.
import data from './parkways.json' with {type:'json'};
import {clamp,contains} from './map.js';

const {floor,min,max,hypot}=Math;
const {tile,origin}=data;
const paths=new Map(),lawns=new Map(),empty=[];
const grid=(x,i)=>floor((x-origin[i])/tile);
function reserve(store,x,z,u,v,p){
  for(let i=grid(x,0);i<=grid(u,0);i++)for(let j=grid(z,1);j<=grid(v,1);j++){
    const k=i+256*j;
    if(!store.has(k))store.set(k,[]);
    store.get(k).push(p);
  }
}
for(const [width,...q] of data.trails){
  const r=width/2+.87;
  for(let i=0;i+3<q.length;i+=2){
    const x=q[i],z=q[i+1],u=q[i+2],v=q[i+3],a=u-x,b=v-z;
    reserve(paths,min(x,u)-r,min(z,v)-r,max(x,u)+r,max(z,v)+r,
      {x,z,a,b,r,inv:1/max(.0001,a*a+b*b)});
  }
}
for(const poly of data.lawns){
  const x=poly.map(p=>p[0]),z=poly.map(p=>p[1]);
  reserve(lawns,min(...x),min(...z),max(...x),max(...z),poly);
}
export function parkClearing(x,z){
  const key=grid(x,0)+256*grid(z,1);
  for(const q of paths.get(key)||empty){
    const u=x-q.x,v=z-q.z;
    const t=clamp((u*q.a+v*q.b)*q.inv,0,1);
    if(hypot(u-t*q.a,v-t*q.b)<q.r)return true;
  }
  return (lawns.get(key)||empty).some(poly=>contains(poly,x,z));
}

// The sparse index serves both the ground shader and the moving grass patch.
export const parkLayout=data;
export function parkIndex(){
  const bytes=new Uint8Array(256*144*2);
  data.cells.forEach((key,i)=>{
    bytes[key*2]=(i+1)%data.columns;
    bytes[key*2+1]=floor((i+1)/data.columns);
  });
  return bytes;
}
