// Extract world-space emitters from the same metre-scale geometry used by the renderer.
import {solids,streetSamples,offset,rng} from '../map.js';
const rnd=rng(63245), pick=list=>list[Math.floor(rnd()*list.length)];
const lights=[];
function emitter({x,z},y,power,c) {lights.push([x,z,y,...c.map(q=>power*q)]);}
for(const b of solids){
  console.log('b',b.x,b.z,b.w,b.l,b.h,b.yaw,b.style??1);
  if(b.special)continue;
  const residential=b.use==='residential';
  const n=Math.ceil(b.w/6);
  const hue=pick([[1,.52,.19],[.5,.8,1],[.28,.63,1],[1,.27,.09],[1,.79,.48],[1,.56,.26],[.37,.92,.83]]);
  for(let k=0;k<n;k++){
    const p=offset(b,b.yaw,b.l*.5+1.25,((k+.5)/n-.5)*b.w);
    emitter(p,residential?2.3:3.15,(residential?3:13)*(.47+rnd())*(b.id?1.75:1),
      b.id==='garage'?[.39,.73,1]:residential?[1,.54,.19]:hue);
  }
}
for(const p of streetSamples){
  for(const side of p.oneway?[-1]:[-1,1]){
    const q=offset(p,p.yaw,0,side*(p.width/2-1.9));
    emitter(q,6.91,72,p.width>=10?[.53,.78,1]:[1,.63,.29]);
  }
}
for(const l of lights)console.log('l',...l);
