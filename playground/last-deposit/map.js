import {hotelFootprint,gardens} from './concourse.js';
export const clamp = (x,a,b) => Math.max(a,Math.min(b,x));
export const dist = (p,q) => Math.hypot(p.x-q.x,p.z-q.z);
export const heading = (p,q) => Math.atan2(q.x-p.x,q.z-p.z);
export const delta = (a,b) => Math.atan2(Math.sin(b-a),Math.cos(b-a));
export const mix = (a,b,f) => a+(b-a)*f;
export const blend = (a,b,s,dt) => mix(a,b,1-Math.exp(-dt*s));
export function rng(seed) {
  return () => { seed = (Math.imul(1664525,seed)+1013904223)>>>0; return seed/4294967296; };
}

// Metric coordinates. East is +X and south is +Z. Data © OpenStreetMap contributors, ODbL.
import data from './district.json' with {type:'json'};
import frontages from './frontages.json' with {type:'json'};
export const {parks,water}=data;
const [x1,z1,x2,z2]=data.bounds;
export const limits={x1,z1,x2,z2};
const {sin,cos,PI,abs,min,max,floor}=Math;
export const offset=(p,yaw,along,across=0)=>({x:p.x+sin(yaw)*along+cos(yaw)*across,z:p.z+cos(yaw)*along-sin(yaw)*across});
const nodes=data.nodes.map(([x,z],id)=>({x,z,id,links:[]}));
const key=(x,z)=>floor(x/48)*1000+floor(z/48);
const laneIndex=new Map(),spatial=new Map(),empty=[];
function index(map,item,x,z,u,v){
  for(let a=floor(x/48);a<=floor(u/48);a++)for(let b=floor(z/48);b<=floor(v/48);b++){
    const k=a*1000+b;if(!map.has(k))map.set(k,[]);map.get(k).push(item);
  }
}
export const roads=data.links.map(([u,v,width,h,n,o],id)=>{
  const a=nodes[u],b=nodes[v],yaw=heading(a,b),len=dist(a,b);
  const r={a,b,width,kind:data.kinds[h],name:data.names[n],oneway:!!o,id,yaw,len};
  a.links.push(r);b.links.push(r);
  index(laneIndex,r,min(a.x,b.x)-28,min(a.z,b.z)-28,max(a.x,b.x)+28,max(a.z,b.z)+28);
  return r;
});
function project(p,r) {
  const {a,b,len}=r,dx=b.x-a.x,dz=b.z-a.z;
  const t=clamp(((p.x-a.x)*dx+(p.z-a.z)*dz)/(len*len),0,1);
  return {x:a.x+t*dx,z:a.z+t*dz};
}
// In parks or along the river, an empty lane cell used to force a scan
// of the entire district per spawn attempt. Search outward once per cell.
// Each road's bounds have a 28 m apron, so after ring n an unseen road
// is at least 28 + n*48 metres from any point in the starting cell.
const distantLanes=new Map();
function nearestCandidates(p){
  if(p.x<x1-300||p.x>x2+300||p.z<z1-300||p.z>z2+300)return roads;
  const id=key(p.x,p.z);
  if(distantLanes.has(id))return distantLanes.get(id);
  const x=floor(p.x/48),z=floor(p.z/48),center={x:x*48+24,z:z*48+24};
  const seen=new Set(),radius=Math.hypot(24,24);
  let best=Infinity;
  function scan(i,j){
    for(const r of laneIndex.get(i*1000+j)||empty){
      if(seen.has(r))continue;
      seen.add(r);
      best=min(best,dist(center,project(center,r)));
    }
  }
  scan(x,z);
  for(let n=1;best+radius>=28+(n-1)*48;n++){
    if(n>32)return roads;
    for(let k=-n;k<=n;k++){
      scan(x+k,z-n);scan(x+k,z+n);
      if(abs(k)<n){scan(x-n,z+k);scan(x+n,z+k);}
    }
  }
  // Preserve input order at intersections. Moving anywhere in the cell
  // can change a pair of distances by at most one cell diagonal.
  const candidates=[...seen].filter(r=>dist(center,project(center,r))<=best+2*radius)
    .sort((a,b)=>a.id-b.id);
  distantLanes.set(id,candidates);
  return candidates;
}
export function snapRoad(p,selected){
  let best,d=Infinity,q;
  function consider(r){
    const v=project(p,r),dd=dist(p,v);
    if(dd<d){best=r;d=dd;q=v;}
  }
  if(selected)consider(selected);
  else {
    for(const r of laneIndex.get(key(p.x,p.z))||empty)consider(r);
    if(d>28)for(const r of nearestCandidates(p))consider(r);
  }
  const {yaw,width,kind,name,oneway}=best;
  return {...q,yaw,width,kind,name,oneway,edge:best,distance:d};
}
export function road(p,except){
  for(const r of laneIndex.get(key(p.x,p.z))||empty)
    if(r!==except&&dist(project(p,r),p)<r.width*.5)return true;
  return false;
}
// Preserve the base lot indices saved in sites. Supplemental walls enter
// the same spatial index, sector meshes, atlas and light bake as those lots.
export const solids=data.buildings.concat(frontages).map(([x,z,w,l,yaw,h,style,use],k)=>{
  const c=cos(yaw),s=sin(yaw),dx=abs(c)*w/2+abs(s)*l/2+6,dz=abs(s)*w/2+abs(c)*l/2+6;
  const q={x,z,w,l,yaw,h,style,use:use?'residential':'commercial',c,sn:s,s:1,e:k%2};
  index(spatial,q,x-dx,z-dz,x+dx,z+dz);
  return q;
});
const riverCells=new Map();
for(const poly of water){
  const xs=poly.map(p=>p[0]),zs=poly.map(p=>p[1]);
  index(riverCells,poly,min(...xs),min(...zs),max(...xs),max(...zs));
}
export function contains(poly,x,z){
  let inPoly=false;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const [u,v]=poly[i],[a,b]=poly[j];
    if((v>z)!==(b>z)&&x<(a-u)*(z-v)/(b-v)+u)inPoly=!inPoly;
  }
  return inPoly;
}
export function inside(x,z,r=0){
  const k=key(x,z);
  for(const q of spatial.get(k)||empty){
    const dx=x-q.x,dz=z-q.z;
    if(abs(dx*q.c-dz*q.sn)<q.w/2+r&&abs(dx*q.sn+dz*q.c)<q.l/2+r)return q;
  }
  return inWater(x,z);
}
export function inWater(x,z){
  for(const poly of riverCells.get(key(x,z))||empty)if(contains(poly,x,z)&&!road({x,z}))return poly;
}
export function move(p,dx,dz,r){
  const x=clamp(p.x+dx,x1,x2),z=clamp(p.z+dz,z1,z2);
  const hit=inside(x,z,r);
  if(!hit){p.x=x;p.z=z;return x===x1||x===x2||z===z1||z===z2;}
  if(hit.w){
    // Project onto each local axis to slide smoothly along angled walls.
    for(const [u,v] of [[hit.c,-hit.sn],[hit.sn,hit.c]]){
      const d=u*dx+v*dz,a=p.x+d*u,b=p.z+d*v;
      if(!inside(a,b,r)){p.x=clamp(a,x1,x2);p.z=clamp(b,z1,z2);}
    }
  }
  return true;
}
export function clear(p,t,r=0){
  const n=Math.ceil(dist(p,t)/1.6);
  for(let k=1;k<n;k++)if(inside(mix(p.x,t.x,k/n),mix(p.z,t.z,k/n),r))return false;
  return true;
}
export const streetSamples=[];
for(const edge of roads){
  const {a,b,width,kind,name,yaw,len,oneway}=edge;
  const count=Math.round(len/(width>9?31:37));
  for(let i=0;i<count;i++){
    const p=offset(a,yaw,(i+.5)*len/count);
    const margin=q=>q.links.length<3?3:max(...q.links.map(r=>r.width/2))+3;
    if(dist(a,p)<margin(a)||dist(b,p)<margin(b))continue;
    if((oneway?[-1]:[-1,1]).some(side=>road(offset(p,yaw,0,side*(width/2+.5)),edge)))continue;
    streetSamples.push({...p,yaw,width,kind,name,oneway,edge});
  }
}
const addresses={
  home:['Joon’s apartment','한빛빌라',1],
  shop:['Corner store','한빛편의점',1],
  garage:['Mina’s garage','미나 카센터',1],
  station:['Gangnam Station · 11','강남역 11번 출구'],
  karaoke:['Echo Karaoke','에코 노래방',1],
  cafe:['Café Seochon','카페 서촌',1],
  bank:['Jungang Bank','중앙은행',1],
  tower:['Myeongseong Tower','명성타워',1],
  parking:['Valet lot','발레 주차장'],
  clinic:['Yeoksam Clinic','역삼의원',1],
  park:['Seolleung Park','선릉공원'],
  print:['Sori Print','소리인쇄',1],
  club:['Club Vesper','클럽 베스퍼',1],
  hotel:['Seorin Hotel','서린호텔',1],
  coex:['COEX plaza','코엑스 광장'],
  loading:['Loading bay','하역장'],
  news:['Han River News','한강뉴스',1],
  vault:['Private vault','프라이빗 금고',1],
  river:['Tancheon overlook','탄천 전망대'],
};
export const places={},doors={};
for(const [id,[name,kr,inside]] of Object.entries(addresses)){
  const [x,z,yaw,i,k]=data.sites[id],lot=solids[k]||null,edge=roads[i];
  const site=places[id]={id,x,z,yaw,name,kr,sign:1,inside:!!inside,lot};
  if(lot){lot.id=id;doors[id]=lot;}
  const q=snapRoad(site,edge);
  const dir=edge.oneway||cos(q.yaw)*(x-q.x)-sin(q.yaw)*(z-q.z)<0?q.yaw:q.yaw+PI;
  site.parking={...offset(q,dir,0,-max(.92,q.width/2-1.6)),yaw:dir};
}
// Entrance geometry, collision and legacy save recovery share this footprint.
export let stationStairs;
{
  for(const [site,back,w,l,h,side=0] of [
    [places.station,.15,6.5,2.67,2.8,-8],[places.coex,14.7,23.4,9.6,14],[places.loading,79,166,118,24],
    [places.river,-32,9,36,3,-39],[places.river,207,9,36,3,-39]
  ]){
    const {yaw}=site,{x,z}=offset(site,yaw,-back,side);
    const building={x,z,w,l,h,yaw,c:cos(yaw),sn:sin(yaw),special:true};
    if(site===places.station)stationStairs=building;
    const reach=Math.hypot(w,l)*.5+5;
    solids.push(building);index(spatial,building,x-reach,z-reach,x+reach,z+reach);
  }
}
// The atlas, city geometry, obstacle tests and old-save migration all use
// these same COEX outlines. Do not add obstructions on mapped carriageways.
export const concourse=[];
{
  const place=places.coex;
  function register(name,right,forward,w,l,h,turn=0){
    const p=offset(place,place.yaw,forward,right),yaw=place.yaw+turn*Math.PI/2;
    const reach=Math.hypot(w,l)*.5+5;
    const lot={...p,yaw,c:cos(yaw),sn:sin(yaw),w,l,h,special:true,concourse:name};
    solids.push(lot);concourse.push(lot);
    index(spatial,lot,p.x-reach,p.z-reach,p.x+reach,p.z+reach);
  }
  register('podium',...hotelFootprint);
  for(const [x,z,turn] of gardens)register('garden',x,z,6.46,1.76,.55,turn);
}
const districts=[
  [-1562,604,'Gangnam Station','강남역'],[-1960,-420,'Sinnonhyeon','신논현'],[-730,375,'Yeoksam','역삼'],
  [-690,-1320,'Nonhyeon','논현'],[350,-200,'Seolleung','선릉'],[440,866,'Daechi','대치'],
  [1360,-715,'Samseong · COEX','삼성 · 코엑스'],[2000,-700,'Tancheon','탄천'],[730,-1560,'Cheongdam','청담'],
  [2210,890,'Tancheon','탄천'],[-1650,1490,'Seocho','서초']
];
function districtOf({x,z}){
  let d=Infinity,out;
  for(const q of districts){const dd=(q[0]-x)**2+(q[1]-z)**2;if(dd<d){d=dd;out=q;}}
  return out;
}
export const district=p=>districtOf(p)[2],korean=p=>districtOf(p)[3];
const locations=Object.values(places);
export const nearestPlace=p=>locations.reduce((a,b)=>dist(p,a)<dist(p,b)?a:b);

// A* on both projections. Allow a wrong-way escape from cut-off roads at the district edge.
const cost=new Float64Array(nodes.length),prev=new Int32Array(nodes.length);
export function route(p,t){
  const a=snapRoad(p),b=snapRoad(t),from=a.edge,to=b.edge;
  const start={x:a.x,z:a.z},end={x:b.x,z:b.z};
  const points=[p,start];
  if(from!==to||from.oneway&&dist(from.a,a)>dist(from.a,b)){
    const heap=[];
    cost.fill(Infinity);prev.fill(-1);
    function push(n,d,last){
      if(cost[n.id]<=d)return;
      cost[n.id]=d;prev[n.id]=last;
      const el={n,rank:d+dist(n,b),d};let i=heap.length;
      while(i>0&&heap[(i-1)>>1].rank>el.rank){heap[i]=heap[(i-1)>>1];i=(i-1)>>1;}
      heap[i]=el;
    }
    function pop(){
      const result=heap[0],el=heap.pop();let i=0;
      if(heap.length){
        while(2*i+1<heap.length){
          let j=i*2+1;if(heap[j+1]?.rank<heap[j].rank)j++;
          if(heap[j].rank>=el.rank)break;
          heap[i]=heap[j];i=j;
        }
        heap[i]=el;
      }
      return result;
    }
    push(from.a,dist(a,from.a)*(from.oneway?24:1),-1);push(from.b,dist(a,from.b),-1);
    let best=Infinity,finish=-1;
    while(heap.length){
      const {n,d,rank}=pop();
      if(rank>=best)break;
      if(d>cost[n.id])continue;
      if(n===to.a||n===to.b){
        const score=d+dist(n,b)*(n===to.b&&to.oneway?24:1);
        if(score<best){best=score;finish=n.id;}
      }
      for(const r of n.links){
        const f=r.a===n;
        const penalty=!f&&r.oneway?24:r.kind==='service'?1.32:r.width<8?1.1:1;
        push(f?r.b:r.a,d+r.len*penalty,n.id);
      }
    }
    const sequence=[];
    for(let i=finish;i>=0;i=prev[i])sequence.push({x:nodes[i].x,z:nodes[i].z});
    points.push(...sequence.reverse());
  }
  points.push(end,t);
  return points.filter((q,i)=>!i||dist(q,points[i-1])>.12);
}
