// Original street-scale materials. One atlas for the existing opaque block batch.
// Design coordinates are offset by one atlas width to distinguish them from
// the shop atlas. Gutters between cells keep lower mip levels from bleeding.
import * as T from 'three';
import {paintStencils} from './markings.js';
import {rng} from './map.js';
export const edgeCell=(x,y,w,h,inset=3)=>[2048+x+inset,y+inset,w-2*inset,h-2*inset];

export function makeEdgeAtlas(){
  const canvas=document.createElement('canvas');
  // Retain the same UV layout at a quarter of the texture memory on phones.
  const size=document.documentElement.dataset.platform==='mobile'?1024:2048;
  canvas.width=canvas.height=size;
  const c=canvas.getContext('2d'),rand=rng(170351);
  c.scale(size/2048,size/2048);
  draw(c,rand);
  const tex=new T.CanvasTexture(canvas);
  tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;
  tex.name='Granite, iron, guidance tiles and road repairs';
  return tex;
}
function draw(c,r){
  const tau=Math.PI*2;
  const rect=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x,y,w,h);};
  const disk=(x,y,radius,color,line=0)=>{
    c.beginPath();c.arc(x,y,radius,0,tau);
    if(line){c.strokeStyle=color;c.lineWidth=line;c.stroke();}
    else{c.fillStyle=color;c.fill();}
  };
  const fill=(y,h,colors)=>{
    const g=c.createLinearGradient(0,y,0,y+h);
    colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));
    return g;
  };
  const specks=(w,h,n,size)=>{
    for(let j=0;j<n;j++){
      const x=r()*w,y=r()*h;
      rect(x,y,.6+r()*size,.45+r()*size*.75,r()<.56?'#231b154d':'#fdf7dd45');
    }
  };
  const at=(x,y,w,h,fn)=>{
    c.save();c.translate(x,y);c.beginPath();c.rect(0,0,w,h);c.clip();fn(w,h);c.restore();
  };
  // Bedding, lip and scuffed vertical granite. Runtime flips the strips
  // and varies their tint, preserving the dark waterline on both sides.
  for(let i=0;i<2;i++){
    const x=i*1024;
    at(x,0,1024,128,(w,h)=>{
      rect(0,0,w,h,fill(0,h,['#58554b',i?'#9c9a94':'#aba9a0','#afa99e','#aaa79c','#bfbab0','#8b887e']));
      specks(w,h,10800,3.8);
      for(let k=0;k<130;k++){
        const a=r()*w,d=r()**3*19;
        rect(a,118+r()*9-d,1+r()*12,1+d,'#453d3061');
        rect(a,118+r()*9-d,1+r()*7,1.7,'#e9e6ce73');
      }
      for(const a of [0,w-8])rect(a,0,8,h,'#342f2a92');
    });
    at(x,128,1024,80,(w,h)=>{
      rect(0,0,w,h,fill(0,h,['#b7b6ab','#9c9890','#938e84','#7c756e','#46433e','#242427']));
      for(let j=0;j<208;j++)rect(r()*w,r()*46,1+r()**3*25,r()*h,'#271f161f');
      specks(w,h,4600,4);
      for(const a of [0,w-8])rect(a,0,8,h,'#28252293');
    });
    at(x,208,1024,176,(w,h)=>{
      rect(0,0,w,h,fill(0,h,['#3f4141','#5a5852','#66625c','#5c5751','#423e36','#191c20']));
      for(let j=0;j<155;j++)rect(r()*w,r()*h,5+r()*88,.3+r()**3*5,j%2?'#100d0b38':'#d6c8a324');
      specks(w,h,5700,5);
      // Gravel, pine needles and wet leaf fragments get caught in the channel.
      for(let k=0;k<54;k++){
        const a=r()*w,y=h-12-r()**2*84;
        c.save();c.translate(a,y);c.rotate(r()*tau);
        const len=r()**2*17+3;
        rect(-len/2,-1,len,1.9,'#191916a8');
        if(k%4===0){
          c.beginPath();c.ellipse(0,-2,len*.55,len*.21,.42,0,tau);
          c.fillStyle=['#7b522b','#ad7137','#806235'][k%3];c.fill();
        }
        c.restore();
      }
    });
    at(x,384,1024,128,(w,h)=>{
      rect(0,0,w,h,fill(0,h,['#302f2b','#54524c','#67655f','#7f7c71','#777269','#4f504d']));
      specks(w,h,6300,5.4);
      for(let k=0;k<9;k++)rect(7+k*126,0,3,h,'#1e211fb0');
    });
  }
  // Ribbed castings, stamped lettering, lifting eyes and a retaining ring.
  for(let i=0;i<2;i++)at(i*512,512,512,512,()=>{
    c.translate(256,256);
    disk(0,0,254,'#1b1c1b');disk(0,0,246,'#68635b');
    for(let k=0;k<44;k++){
      c.rotate(tau/44);rect(-4,-244,8,15,'#242729');rect(-3,-242,3,11,'#85837a');
    }
    disk(0,0,224,'#101316');disk(0,-2,214,'#898b84');
    disk(0,1,210,'#383b3b');disk(0,1,193,'#191e20',5);
    disk(0,0,189,'#5c615f',4);
    for(let n=0;n<5;n++){
      const rad=90+n*21,total=22+n*6;
      c.save();c.rotate(n*.07);
      for(let k=0;k<total;k++){
        c.rotate(tau/total);
        c.save();c.translate(0,-rad);c.rotate(i?.68:.25);
        rect(-9,-4,19,10,'#17191a');rect(-9,-7,18,10,'#686963');rect(-9,-7,17,2.3,'#adb2ab');
        c.restore();
      }
      c.restore();
    }
    disk(0,0,78,'#909088',4);disk(0,0,71,'#222729',5);
    c.textAlign='center';c.textBaseline='middle';
    for(const [t,y,size] of [['서울특별시',-21,20],[i?'통 신':'하 수',17,30]]){
      c.font='800 '+size+'px "Apple SD Gothic Neo","Malgun Gothic",sans-serif';
      c.fillStyle='#151614';c.fillText(t,1,y+3);c.fillStyle='#a8a89c';c.fillText(t,0,y);
    }
    for(const s of [-1,1]){
      rect(s*161-14,-31,28,61,'#2e3132');rect(s*161-11,-28,22,56,'#81807a');
      rect(s*161-7,-24,14,48,'#101619');
    }
  });
  for(let i=0;i<2;i++)at(1024+i*512,512,512,290,(w,h)=>{
    rect(0,0,w,h,'#272928');rect(8,8,w-16,h-16,'#74746a');
    rect(12,14,w-24,h-28,'#292d2e');rect(16,18,w-32,h-36,i?'#605447':'#52544f');
    for(let k=0;k<15;k++)for(let j=0;j<3;j++){
      const x=23+k*31.3,y=28+j*79;
      rect(x-2,y-3,25,73,'#737975');rect(x,y,22,68,'#13191c');
      rect(x,y,20,61,'#090e10');rect(x+22,y+2,3,66,'#99988f');
    }
    for(const x of [18,w-18])for(const y of [18,h-18]){
      disk(x,y,9,'#171b1c');disk(x,y-1,5.8,'#8c8e85');
    }
    if(i)for(let k=0;k<37;k++)disk(12+r()*(w-24),r()*h,r()**2*19,'#8951262e');
    specks(w,h,2400,2.7);
  });
  // Small sealed rectangular sidewalk valve covers.
  at(1024,802,1024,222,(w,h)=>{
    rect(0,0,w,h,'#191d1d');rect(8,8,w-16,h-16,'#696860');
    for(let j=0;j<2;j++){
      const x=14+j*501;
      rect(x,16,494,190,'#282a29');rect(x+6,21,482,180,'#50514c');
      for(let k=0;k<350;k++){
        const a=x+12+(k%25)*19+(k%2?3:0),y=28+Math.floor(k/25)*12;
        rect(a,y,11,5,'#242926');rect(a,y-1.7,11,3,'#939288');
      }
      rect(x+157,71,180,74,'#414641');c.fillStyle='#9b9e93';
      c.font='bold 28px "Apple SD Gothic Neo","Malgun Gothic",sans-serif';
      c.textAlign='center';c.fillText('통 신',x+247,116);
    }
  });
  // Six columns of raised warning studs or four directional ribs per tile.
  for(let i=0;i<2;i++)at(i*1024,1024,1024,512,()=>{
    for(let j=0;j<6;j++)for(let k=0;k<3;k++){
      const x=170.66*j,y=170.66*k;
      rect(x,y,172,172,'#51402c');rect(x+2,y+2,167,167,'#ebc26a');
      rect(x+5,y+5,163,163,['#b28a3e','#b08a41','#c39846','#b48e43'][(j+2*k+i)%4]);
      if(k===0){
        for(let l=0;l<4;l++){
          const v=y+19+l*39;
          rect(x+8,v,156,21,'#805923');rect(x+8,v-3,154,20,'#edc068');rect(x+9,v,152,15,'#c49c4e');
        }
      }else{
        for(let a=0;a<6;a++)for(let b=0;b<6;b++){
          const u=x+20+a*26,v=y+20+b*26;
          disk(u+1,v+3,10.2,'#7a5928');disk(u-1,v-1,9.4,'#f6c970');disk(u,v,7.6,'#d0a554');
        }
      }
    }
    specks(1024,512,8700,5);
  });
  // Irregularly saw-cut repairs with a darker tar edge. Preserve the alpha
  // outside the seal so the surrounding road still catches reflected light.
  c.save();c.scale(.5,1);
  for(let i=0;i<2;i++)at(i*1024,1536,1024,512,(w,h)=>{
    c.beginPath();
    for(const [x,y,dx,dy] of [[26,30,968,0],[994,30,0,448],[994,478,-968,0],[26,478,0,-448]]){
      for(let j=0;j<83;j++)c.lineTo(x+dx*j/83+r()*10,y+dy*j/83+r()*11);
    }
    c.closePath();c.fillStyle=i?'#494946':'#3d4143';c.fill();
    c.strokeStyle='#1c1d1dcc';c.lineWidth=14;c.stroke();c.lineWidth=4;c.strokeStyle='#55504c';c.stroke();
    c.clip();specks(w,h,19500,4);
    for(let j=0;j<94;j++)rect(r()*w,0,r()*3,h,j%3?'#13141313':'#b2b3a20b');
  });
  c.restore();
  paintStencils(c);
  // Granite aggregate and casting pores survive close camera angles.
  const im=c.getImageData(0,0,c.canvas.width,c.canvas.height),pixels=im.data;
  for(let i=0;i<pixels.length;i+=4){
    const d=(r()-.5)*35;
    pixels[i]+=d;pixels[i+1]+=d;pixels[i+2]+=d;
  }
  c.putImageData(im,0,0);
}
