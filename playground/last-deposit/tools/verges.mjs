// Bake distances in metres from the OSM carriageway boundaries and walls.
// This is a material lookup, independent of surface colour and time of day.
import {roads,solids,limits} from '../map.js';
import {renameSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const step=1.5;
const W=Math.round((limits.x2-limits.x1)/step),H=Math.round((limits.z2-limits.z1)/step);
const field=Buffer.alloc(W*H*3,255);
const {min,max,round,abs,ceil,floor,hypot}=Math;
function sample(x,z,dx,dz,channel,falloff){
  const x0=max(0,floor((x-dx-limits.x1)/step)),x1=min(W-1,ceil((x+dx-limits.x1)/step));
  const z0=max(0,floor((z-dz-limits.z1)/step)),z1=min(H-1,ceil((z+dz-limits.z1)/step));
  for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++){
    const u=limits.x1+(i+.5)*step-x,v=limits.z1+(j+.5)*step-z;
    const k=3*(j*W+i)+channel;
    field[k]=min(field[k],max(0,round(falloff(u,v))));
  }
}
for(const {a,b,width,len} of roads){
  const ux=b.x-a.x,uz=b.z-a.z,reach=width*.5+8;
  sample(a.x,a.z,abs(ux)+reach,abs(uz)+reach,0,(x,z)=>{
    const t=min(1,max(0,(x*ux+z*uz)/(len*len)));
    return 128+19*(hypot(x-t*ux,z-t*uz)-.5*width);
  });
}
for(const {x,z,c,sn,w,l,h} of solids){
  const dx=abs(c)*w/2+abs(sn)*l/2+9,dz=abs(sn)*w/2+abs(c)*l/2+9;
  sample(x,z,dx,dz,1,(a,b)=>38+28*max(abs(a*c-b*sn)-w/2,abs(a*sn+b*c)-l/2));
  // Hold rooftop runoff and the building's rain shadow close to its wall.
  sample(x,z,dx,dz,2,(a,b)=>28+32*max(abs(a*c-b*sn)-w/2,abs(a*sn+b*c)-l/2)-min(26,h*.55));
}
const input=Buffer.concat([Buffer.from('P6\n'+W+' '+H+'\n255\n'),field]);
for(const [suffix,options] of [['',[]],['-mobile',['-resize','1944','1332']]]){
  const dst=fileURLToPath(new URL('../art/verges'+suffix+'.webp',import.meta.url));
  const result=spawnSync('cwebp',['-quiet',...options,'-q','75','-sharp_yuv','-m','5','-o',dst+'.tmp','--','-'],{input});
  if(result.error)throw result.error;
  if(result.status)throw new Error(result.stderr.toString());
  renameSync(dst+'.tmp',dst);
}
console.log(W,H,roads.length,'segments,',solids.length,'building and landmark footprints');
