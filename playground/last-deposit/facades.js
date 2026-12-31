import * as T from 'three';
import {businessFace} from './shopfront-light.js';
import {places,rng} from './map.js';
import * as streetMap from './map.js';
import {streetSide,openingBlock,villaPlinth,bayHardware} from './street-obstacles.js';
import {roofSigns,roofPlant,addressPane,highFinish,parcelSeed,officePlan,turnPoints,parapet} from './highrise.js';
import {drawForecourtSigns} from './forecourts.js';
import {stock as STOCK,roomShell,retailFurniture,paintRetail,alternateSign} from './retail.js';

// One atlas for the city's opaque geometry. Batch uses 2048² design pixels.
// The white swatch is at (3,1028). The southeast quarter holds the retail
// fit-out. Keep these bounds in sync with the material ranges in surfaces.js.
const WINDOW = i => [2+(i%2)*416, 2+(i>>1)*208, 412,204];
// The photographed buildings have different bay widths and storey heights.
// Rectify each bay once during atlas creation so a room can be rearranged
// behind the same masonry and its mullions still line up at each floor.
// Coordinates are measured on 830 × 830 contact prints of the two sheets.
const ELEVATIONS=[
  [[24,72,120,171,220,269,326,374],[29,112,198,289,375],.935,.110,.88],
  [[425,506,585,664,744,824],[12,104,196,288,380],.845,.249,.765],
  [[1,104,208,312,414],[420,522,623,725,827],.796,.254,.764],
  [[421,478,543,609,678,745,813],[422,524,628,730,830],.657,.286,.824],
  [[17,149,273,401],[15,115,212,307,403],.951,.153,.852],
  [[425,560,685,820],[12,112,210,308,407],.865,.180,.842],
  [[14,149,278,408],[423,525,622,720,820],.841,.176,.816],
  [[426,556,691,820],[427,526,622,721,820],.769,.087,.917]
];
export const elevationBays=ELEVATIONS.map(([xs,,width,head,sill])=>
  `vec4(${xs.length-1}.,${width},${head},${sill})`).join(',');

function rectifyWindows(ctx,sheet,start){
  const sx=sheet.naturalWidth/830,sy=sheet.naturalHeight/830;
  for(let style=start;style<start+4;style++){
    const [xs,ys]=ELEVATIONS[style];
    const [x,y,w,h]=WINDOW(style),W=w/(xs.length-1),H=h/4;
    for(let j=0;j<4;j++)for(let i=0;i<xs.length-1;i++){
      const left=xs[i],top=ys[j],dx=xs[i+1]-left,dy=ys[j+1]-top;
      // A small bleed covers fractional atlas pixels, especially at 1×.
      ctx.drawImage(sheet,left*sx,top*sy,dx*sx,dy*sy,x+W*i-.36,y+H*j-.36,W+.72,H+.72);
    }
  }
}
const STICKER = i => [17+i*83,1028,80,25];
const NOTICE = i => [770+i*63,1962,60,76];
// Six non-enterable landmarks use the separate streets atlas. Their
// unused door-plaque cells carry neighborhood business signs.
const TENANT = i => PLAQUE([3,8,10,14,15,18][i]);
const BUSINESSES=[
  ['우림내과','내과   ·   건강검진','#e4e4dc','#12677a'],
  ['라온헤어','RAON HAIR','#1a2225','#f0c698'],
  ['지음음악학원','피아노  ·  기타','#272031','#efd9e6'],
  ['한길치과','치과의원','#e3f0ed','#24446b'],
  ['서진독서실','24시간  ·  자율학습','#15354d','#b3ddee'],
  ['골목사진관','FILM & PRINT','#672f29','#ffe0bc']
];
const BAY = i => [834+(i%4)*304, 2+Math.floor(i/4)*170, 300,166];
const MASONRY = brick => [brick?2:418,834,412,188];
const BLADE = i => [2+(i%12)*74,1058+Math.floor(i/12)*224,70,220];
const PLAQUE = i => [2+(i%4)*256,1642+Math.floor(i/4)*80,252,76];
const DETAIL = i => i<4?[2+i*64,1506,60,130]:[2+i*128,1506,124,130];
const crop = ([x,y,w,h],u,v,s,t) => [x+w*u,y+h*v,w*s,h*t];
const DARK='#17212a', EDGE='#3d4a55', WARM='#ffd18b', COOL='#8fdef0';
const SHOPS=['고기','치맥','카페','호프','약국','노래방','식당','미용실','태권도','고시텔','세탁','수선','갈비','의원','안경','주차','서점','포차','김밥','치과','만화','피자','호텔','야식'];
const STYLES=[
  ['#9c3022','#ffecb8'],['#fff3d7','#1c354f'],['#193342','#ffebcb'],['#d97219','#211e21'],
  ['#f1f3d3','#0a9265'],['#562864','#ffbbeb'],['#0c4852','#f8edcb'],['#184d84','#e5f8fb'],
];
const SITES={
  // storefront, fascia, lettering, canopy light
  home:    [8,'#344043','#f8d1a0','#ffbb67'],
  shop:    [0,'#ef5c10','#fff8df','#ffcc78'],
  garage:  [3,'#173248','#f0efda','#ffc263'],
  karaoke: [18,'#48235f','#ffb0e1','#f274dc'],
  cafe:    [5,'#322823','#fbe4ba','#fbb26e'],
  bank:    [21,'#103b66','#d0f6ff','#75c8ff'],
  tower:   [10,'#172731','#eee9ce','#acdcea'],
  clinic:  [16,'#ecf3ea','#11705a','#82e6ce'],
  print:   [17,'#8e341d','#fff0d3','#ffc691'],
  club:    [11,'#171124','#f0c6ff','#c449f4'],
  hotel:   [9,'#232125','#f2d59d','#ffc977'],
  news:    [20,'#10283b','#d6ebef','#51c8ff'],
  vault:   [19,'#29292e','#e7cb8a','#ffe6ad'],
};
const sheets=typeof Image==='undefined'?[]:['doors','entries'].map(name=>{
  const image=new Image();
  image.src=new URL(`./art/facade-${name}.webp`,import.meta.url).href;
  return image;
});

const signageFont='"Apple SD Gothic Neo","Malgun Gothic","Noto Sans CJK KR",Arial,sans-serif';

// Sign boxes have a rolled metal edge, a stained lower gasket and softly
// lit lettering. Even a small patch of dirt breaks up long, perfect strips.
function drawSigns(c){
  const rand=rng(320871);
  const fill=(x,y,w,h,col)=>{c.fillStyle=col;c.fillRect(x,y,w,h);};
  const letter=(text,x,y,size,max,col,weight=800)=>{
    c.fillStyle=col;c.font=weight+' '+size+'px '+signageFont;c.fillText(text,x,y,max);
  };
  const enamel=([x,y,w,h],bg,fg,n,paint)=>{
    c.save();c.translate(x,y);c.beginPath();c.rect(-1,-1,w+2,h+2);c.clip();
    fill(-2,-2,w+4,h+4,bg);
    const glow=c.createLinearGradient(0,0,w*.22,h);
    glow.addColorStop(0,'#000e1b82');glow.addColorStop(.14,'#ebfaff11');
    glow.addColorStop(.57,'#f6efd71a');glow.addColorStop(.92,'#251c1d45');glow.addColorStop(1,'#090712c9');
    fill(0,0,w,h,glow);
    fill(0,0,w,1.4,'#c3d5d4a8');fill(0,h-2,w,1.2,'#d4e5e780');
    for(const u of [1,w-2])fill(u,0,1,h,'#b185645f');
    c.save();c.shadowColor=fg+'6b';c.shadowBlur=5;paint(w,h);c.restore();
    for(let i=0;i<335;i++){
      const a=rand()*w,b=rand()*h,grease=rand()<.17;
      fill(a,b,.15+rand()*.83,grease?rand()*9:.2+rand(),i%3?'#020d251f':'#f6f8ef28');
    }
    for(let i=0;i<25;i++){
      const a=rand()*w;
      fill(a,0,.3+rand(),h*(.03+rand()**2*.64),'#11152120');
      fill(a,h-1-rand()*1.2,rand()*4,rand()*2.1,'#95543188');
    }
    for(const a of [3.4,w-3.4])for(const b of [4,h-4]){
      fill(a-1,b-1,2,2,'#070b12b8');fill(a-.75,b-.85,1,.79,'#f7ead7c4');
    }
    c.restore();
  };
  c.textAlign='center';c.textBaseline='middle';
  SHOPS.forEach((word,i)=>{
    const [bg,fg]=STYLES[i%STYLES.length],box=BLADE(i);
    enamel(box,bg,fg,i,(w,h)=>{
      const gap=word.length>2?48:61;
      const top=110-(word.length-1)*gap/2;
      if(i%4===0){
        c.strokeStyle=fg;c.lineWidth=1.6;c.strokeRect(6,7,w-12,h-14);
      }else if(i%3===1){
        fill(8,31,w-16,1.3,fg);fill(8,h-35,w-16,1.3,fg);
      }
      letter(['전문','동네','OPEN','강남'][i%4],w*.5,20,11,w-17,fg,750);
      Array.from(word).forEach((s,j)=>letter(s,w/2,top+j*gap-3,word.length>2?40:47,57,fg,900));
      letter(['1F','2F','B1','1층'][i%4],w*.5,h-19,14,50,fg);
    });
  });
  // Actual printed labels at eye height. They stay in front of the stock
  // behind the windows instead of sliding across it as the camera moves.
  ['행사상품  1+1','24시간 영업','밀어주세요','처방전 접수','건강 상담','접수 · 수납','오늘의 커피','복사 · 제본','포장 됩니다','대형 출력','중고서적','꽃다발 예약'].forEach((name,i)=>{
    const [x,y,w,h]=STICKER(i);
    fill(x-1,y-1,w+2,h+2,['#a62217','#dc6219','#183148','#295d53','#2a5675','#30383d','#6c482b','#681c19','#ad542c','#463b2c','#64492f','#2a6452'][i]);
    letter(name,x+w/2,y+13,i===2?13:15,w-6,'#faf4e9',800);
  });
  const flyer=(i,bg,fg,small,big)=>{
    const [x,y,w,h]=NOTICE(i);
    fill(x-1,y-1,w+2,h+2,bg);
    c.strokeStyle=fg;c.lineWidth=1.1;c.strokeRect(x+3,y+3,w-6,h-6);
    letter(small,x+w/2,y+15,12,w-9,fg);
    letter(big,x+w/2,y+45,38,w-8,fg,900);
  };
  flyer(0,'#ad1a12','#fff2da','행사상품','1+1');
  flyer(1,'#e2e7e1','#af1812','처방 조제','약');
  flyer(2,'#213335','#eedfc9','오늘의 메뉴','점심');
  flyer(3,'#e7dfcc','#283032','테이크아웃','커피');
  Object.values(places).forEach((p,i)=>{
    const rect=p.rect=PLAQUE(i);
    if(!SITES[p.id]){
      const [title,desc,bg,fg]=BUSINESSES[[3,8,10,14,15,18].indexOf(i)]||BUSINESSES[0];
      enamel(rect,bg,fg,i,(w,h)=>{
        letter(title,w*.357,37,36,145,fg,850);
        fill(170,13,1,51,fg);
        letter('2 F',211,26,20,52,fg,650);
        letter(desc,211,49,12,70,fg,600);
      });
      return;
    }
    const [,bg,fg,accent]=SITES[p.id];
    enamel(rect,bg,fg,i,(w,h)=>{
      if(p.id==='garage'){
        // This face is wide on the actual building. Condense its artwork
        // horizontally here so it retains natural proportions on the canopy.
        c.save();c.translate(23,36);c.scale(.45,1);c.strokeStyle='#ecb968';c.lineWidth=6;
        for(const s of [-1,1]){
          c.save();c.rotate(.79*s);c.beginPath();c.moveTo(0,22);c.lineTo(0,-18);
          c.moveTo(-8,-27);c.lineTo(-8,-19);c.lineTo(0,-14);c.lineTo(8,-19);c.lineTo(8,-27);c.stroke();
          c.beginPath();c.arc(0,22,5,0,Math.PI*2);c.stroke();c.restore();
        }
        c.restore();
        letter('미나 카센터',107,30,37,119,fg,950);
        letter('M I N A ’ S   G A R A G E',107,58,12,104,'#d5ded9',650);
        fill(181,10,.75,54,'#f3cc8299');
        letter('정비  ·  수리',216,21,14,49,accent);
        letter('타이어  교체',216,39,14,49,'#fff1d1');
        letter('엔진오일',216,57,13,42,'#fff1d1');
      }else{
        const wide=p.id!=='home',top=wide?35:31;
        if(['karaoke','club','news','shop'].includes(p.id)){
          fill(7,8,w-14,1.9,accent);fill(7,h-9,w-14,1.4,accent);
        }
        letter(p.kr,w/2,26,top,Math.min(w-26,p.kr.length*(wide?17.5:23)),fg,900);
        letter(p.id==='home'?'HANBIT VILLA':p.name.toUpperCase(),w/2,55,14,Math.min(w-27,p.name.length*5.4+12),fg,700);
      }
    });
  });
}

// Narrow return walls, brick plinths, machinery and small decals occupy atlas gaps.
function drawDetails(c) {
  const rand=rng(3152);
  const fill=(x,y,w,h,color)=>{ c.fillStyle=color; c.fillRect(x,y,w,h); };
  for(const brick of [true,false]){
    const [x,y,w,h]=MASONRY(brick);
    fill(x-2,y-2,w+4,h+4,brick?'#635651':'#404549');
    const dx=brick?13:68, dy=brick?5:42;
    c.save();c.beginPath();c.rect(x-1,y-1,w+2,h+2);c.clip();
    for(let j=0;j<h/dy;j++)for(let k=0;k<=w/dx+1;k++){
      const a=x+k*dx-(brick&&j%2?dx/2:0), b=y+j*dy;
      const n=Math.floor(rand()*(brick?23:10));
      fill(a,b,dx-1,dy-1,brick?`rgb(${93+n},${54+n*.6},${47+n*.6})`:`rgb(${98+n},${106+n},${111+n})`);
      fill(a,b,dx-1,1,brick?'#ffffff0e':'#ffffff19');
    }
    for(let j=0;j<8000;j++)fill(x+rand()*w,y+rand()*h,1+rand()*2,1,j%2?'#ffffff11':'#00000016');
    const g=c.createLinearGradient(x,y,x,y+h);g.addColorStop(0,'#070d19b0');g.addColorStop(.3,'#0a102200');g.addColorStop(.82,'#00000000');g.addColorStop(1,'#05091394');
    fill(x,y,w,h,g);c.restore();
  }
  for(let i=0;i<8;i++){
    const [x,y,texWidth,h]=DETAIL(i),w=124;
    fill(x-2,y-2,texWidth+4,h+4,'#192029');c.save();c.translate(x,y);c.scale(texWidth/w,1);
    c.beginPath();c.rect(0,0,w,h);c.clip();
    if(i===0){ // apartment utility door with wired glass
      fill(5,5,114,125,'#5d666e');fill(9,9,106,121,'#343b44');fill(17,14,90,39,'#151f27');
      for(let n=0;n<5;n++)fill(17+18*n,14,1,39,'#6a7379');
      fill(86,67,20,3,'#acb3ac');for(let n=0;n<4;n++)fill(29,93+n*4,66,2,'#1b2129');
    } else if(i===1){ // louvered metal cooling grille
      fill(2,2,120,126,'#4a535c');fill(7,8,110,114,'#161e24');
      for(let j=0;j<13;j++){fill(9,10+j*9,106,3,'#7e8891');fill(9,13+j*9,106,2,'#3a424b');}
      fill(60,8,4,114,'#4c5b64');
    } else if(i===2){ // address enamel
      fill(0,0,w,h,'#122f52');c.strokeStyle='#cde9fb';c.lineWidth=3;c.strokeRect(6,6,w-12,h-12);
      c.font='bold 23px sans-serif';c.fillStyle='#d7edff';c.fillText('강남대로100길',62,30,106);
      c.font='bold 56px sans-serif';c.fillText('17',62,76);
      c.font='bold 12px sans-serif';c.fillText('Gangnam-daero 100-gil',62,112);
    } else if(i===3){ // intercom
      fill(2,2,120,126,'#919899');fill(11,8,102,39,'#121f25');fill(26,19,70,7,'#629b90');fill(27,30,40,3,'#89eac0');
      for(let j=0;j<12;j++)fill(19+30*(j%3),55+17*Math.floor(j/3),22,12,'#27363e');
    } else if(i===4){ // striped closing shutter
      fill(0,0,w,h,'#52595f');for(let j=0;j<26;j++){fill(0,5*j,w,1,'#adb2b3');fill(0,5*j+3,w,2,'#33383e');}
      fill(0,124,w,6,'#232a30');
    } else if(i===5){ // marble and brass lobby panels
      fill(0,0,w,h,'#313039');for(let j=0;j<130;j++)fill(rand()*w,rand()*h,rand()*35,1,'#ffffff07');
      for(let j=0;j<4;j++)fill(30*j+13,0,2,h,'#a28761');
    } else if(i===6){ // yellow/black safety marker
      fill(0,0,w,h,'#252626');c.rotate(-Math.PI/4);for(let j=-4;j<6;j++)fill(j*25,-5,13,190,'#ffbc3c');
    } else {
      fill(2,3,120,124,'#d6d4b7');fill(6,7,112,35,'#93351d');
      c.font='bold 24px sans-serif';c.fillStyle='#f6edd5';c.fillText('주차금지',62,26,101);
      c.fillStyle='#1b2d3f';c.font='900 64px sans-serif';c.fillText('P',62,89);
      c.strokeStyle='#ab322a';c.lineWidth=7;c.beginPath();c.arc(62,85,35,0,2*Math.PI);c.stroke();c.beginPath();c.moveTo(37,60);c.lineTo(87,110);c.stroke();
    }
    c.restore();
  }
}

const surfaceSheets=typeof Image==='undefined'?[]:['workshop','utility','retail','floors'].map(name=>{
  const image=new Image();
  image.src=new URL(`./art/facade-${name}.webp`,import.meta.url).href;
  return image;
});

function detailSurfaces(c,image,kind){
  const w=image.naturalWidth,h=image.naturalHeight;
  const sample=(u,v,s,t,[x,y,a,b])=>{
    c.drawImage(image,w*u,h*v,w*s,h*t,x-1.5,y-1.5,a+3,b+3);
  };
  if(kind===0){
    sample(.004,.006,.992,.488,BAY(3));
    sample(.004,.506,.992,.488,BAY(6));
  }else if(kind===2){
    for(let i=0;i<8;i++)sample(i%2*.5+.002,(i>>1)*.25+.002,.496,.246,STOCK(i));
  }else if(kind===3){
    rectifyWindows(c,image,4);
  }else{
    sample(.006,.084,.487,.405,MASONRY(false));
    sample(.507,.114,.487,.373,MASONRY(true));
    sample(.006,.507,.488,.487,DETAIL(5));
    sample(.506,.507,.488,.487,DETAIL(4));
  }
}

export function makeAtlas(windows,shops,paving){
  const roomy=(navigator.deviceMemory||8)>=8&&(navigator.hardwareConcurrency||4)>=6;
  const scale=roomy?2:1;
  const canvas=document.createElement('canvas');canvas.width=canvas.height=2048*scale;
  const c=canvas.getContext('2d',{alpha:false});c.imageSmoothingQuality='high';c.scale(scale,scale);
  c.fillStyle='#fff';c.fillRect(0,0,2048,2048);
  c.drawImage(windows,0,0,832,416);
  rectifyWindows(c,windows,0);
  // Base sheets provide an immediate fallback while enhanced maps decode.
  c.drawImage(windows,0,416,832,416);
  c.drawImage(shops,1024,1024,1024,1024);
  const paint=(image,first)=>{
    const sw=image.width/2, sh=image.height/4;
    for(let i=0;i<8;i++){
      const [x,y,w,h]=BAY(first+i);
      c.drawImage(image,(i%2)*sw+2,Math.floor(i/2)*sh+2,sw-4,sh-4,x-2,y-2,w+4,h+4);
    }
  };
  paint(shops,0);
  for(let i=0;i<sheets.length;i++){
    const sheet=sheets[i];
    paint(sheet.complete&&sheet.naturalWidth?sheet:shops,8*(i+1));
  }
  drawSigns(c);drawForecourtSigns(c,streetMap);drawDetails(c);roofSigns(c,signageFont);paintRetail(c,signageFont);
  const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
  surfaceSheets.forEach((sheet,i)=>{
    const apply=()=>{detailSurfaces(c,sheet,i);texture.needsUpdate=true;};
    if(sheet.complete&&sheet.naturalWidth)apply();else sheet.addEventListener('load',apply,{once:true});
  });
  sheets.forEach((sheet,i)=>{
    if(!sheet.complete)sheet.addEventListener('load',()=>{
      paint(sheet,8*(i+1));texture.needsUpdate=true;
    },{once:true});
  });
  return texture;
}

// Local coordinates of a wall. u runs left to right when viewed from the
// street, v points out into it. No additional meshes, lights or materials.
function wall(batch,x,z,nx,nz,glassBatch,width,depth) {
  const ax=nz,az=-nx, X=(u,v)=>x+u*ax+v*nx, Z=(u,v)=>z+u*az+v*nz;
  const face=(u,v,y,w,h,col,tex)=>batch.face(X(u,v),Z(u,v),y,w,h,ax,az,col,tex);
  const jamb=(u,v,y,d,h,col,tex)=>batch.face(X(u,v),Z(u,v),y,d,h,nx,nz,col,tex);
  const ledge=(u,v,y,w,d,col,tex)=>batch.flat(X(u,v),Z(u,v),y,nx?d:w,nx?w:d,col,tex);
  const box=(u,v,y,w,d,h,col,top)=>batch.box(X(u,v),y,Z(u,v),nx?d:w,h,nx?w:d,col,top);
  // This transparent batch has no normals attribute. Store the exact world
  // normal in R/B to keep thin glazing stable a kilometre from world zero.
  const glass=(u,v,y,w,h,col)=>{
    if(!glassBatch)return;
    const c=batch.c??1,s=batch.s??0;
    const direction=new T.Color(nx*c+nz*s,col==='#869fac'?1:0,nz*c-nx*s);
    // The glass doesn't sample the city sheet. Use its existing UV channel
    // for the local pane, including a thin reflected edge near the seal.
    glassBatch.face(X(u,v),Z(u,v),y,w,h,ax,az,direction,[0,0,2048,2048]);
  };
  const diagonal=(u1,v1,u2,v2,y,h,col,tex)=>{
    const dx=X(u2,v2)-X(u1,v1),dz=Z(u2,v2)-Z(u1,v1),len=Math.hypot(dx,dz);
    batch.face(X((u1+u2)/2,(v1+v2)/2),Z((u1+u2)/2,(v1+v2)/2),y,len,h,dx/len,dz/len,col,tex);
  };
  function worldPoint(u,v){
    const px=X(u,v),pz=Z(u,v),c=batch.c??1,s=batch.s??0;
    return {x:batch.x+px*c+pz*s,z:batch.z+pz*c-px*s,nx:nx*c+nz*s,nz:nz*c-nx*s};
  }
  function emitter(u,v,y,w,id){
    const site={...worldPoint(u,v),y,w,id};
    const display=batch.assign?.(site)??site;
    batch.emitters?.push(display);
    return display.id;
  }
  return {face,jamb,ledge,box,glass,diagonal,width,depth,emitter,worldPoint};
}

// The split is measured in the source image, so photographed trim stays
// continuous across a real recessed entrance. Recenter each doorway on u=0.
const OPENING={
  0:[.448,.145,.73],3:[.627,.536,.73],5:[.486,.19,.72],8:[.543,.33,.75],
  9:[.516,.266,.86],10:[.534,.31,.83],11:[.519,.298,.754],16:[.5,.35,.844],
  17:[.505,.158,.734],18:[.5,.27,.71],19:[.5,.404,.796],
  20:[.5,.287,.758],21:[.515,.208,.743],
};

// The forecourt view looks along this rack. Separate the lip of each shelf
// from the oil cans behind it so the stock can be seen through the uprights.
function toolRack(a,left,depth,ht,source){
  const {face,jamb,ledge,box}=a;
  const projection=.473;
  const v0=-depth*.089,v1=-depth*.414;
  const length=v0-v1,mid=(v0+v1)/2;
  const uprights='#424d55';
  jamb(left+.036,-depth/2,.07,depth,ht,'#858996',crop(source,1,0,-1,1));
  // Return panels and the individually lit shelves. The front break in
  // the texture matches the same position on the side-wall photograph.
  jamb(left+projection-.128,mid,.081,length,ht*.862,'#faf1dd',crop(source,.414,.135,-.325,.865));
  for(const v of [v0,v1]){
    face(left+projection*.5,v,.08,projection,ht*.861,'#646566',crop(DETAIL(5),.502,.114,.105,.803));
    box(left+projection,v,.075,.047,.051,ht*.861,uprights,'#77838a');
    face(left+projection,v+.028,.19,.023,ht*.797,'#7b898c');
  }
  for(const k of [.003,.28,.466,.65,.862]){
    const y=.067+ht*k;
    ledge(left+projection*.5,mid,y,projection+.05,length,'#666664');
    jamb(left+projection+.024,mid,y-.041,length,.046,'#384046');
    jamb(left+projection+.027,mid,y-.005,length,.008,'#82929d');
  }
  box(left+.315,mid,ht*.868+.084,.177,length*.88,.104,'#324049','#515651');
  jamb(left+.411,mid,ht*.868+.091,length*.78,.032,'#cddfe3');
  ledge(left+.32,mid,ht*.868+.08,.122,length*.79,'#edffff');
  // Compressor and tool chest on the back half of the working wall.
  for(const [u,v,h,t,d] of [[.412,.697,.439,.552,.373],[.75,.964,.514,.478,.492]]){
    const len=depth*(v-u),z=-depth*(u+v)*.5;
    jamb(left+d,z,.074,len,ht*t,'#e2e3da',crop(source,v,h,u-v,t));
    for(const end of [-1,1])face(left+d*.5,z+end*len*.5,.076,d,ht*t,end<0?'#253139':'#36404a');
    ledge(left+d*.5,z,.074+ht*t,d,len,'#4c565c');
  }
}

// A complete bay sits behind the threshold. Its sides, rear wall, lift and
// cabinets separate in parallax as the player turns toward the garage.
function workshop(a,width,H){
  const {face,jamb,ledge,box}=a,half=width*.5,depth=5.35;
  const opening=H-.86,steel='#4b5a62',coal='#1b252b',lift='#145c85',light='#ddf9ff';
  const wall=BAY(3),side=BAY(6);
  face(0,-depth,.048,width,opening,'#fff7e8',wall);
  face(0,0,opening,width,H-opening,'#747069',MASONRY(false));
  ledge(0,-depth*.5,.068,width,depth+.04,'#667575',crop(MASONRY(false),0,.02,1,.84));
  ledge(0,-depth*.5,opening,width,depth+.04,'#33404a',DETAIL(4));
  // Yellow guide lines, wheel pads and the lintel shadow.
  ledge(0,-.105,.078,width+.05,.24,'#182129',DETAIL(1));
  ledge(0,.18,.073,width,.33,'#6e787b',MASONRY(false));
  for(const s of [-1,1]){
    if(s<0)toolRack(a,-half,depth,opening-.07,side);
    else {
      jamb(half,-depth*.5,.07,depth,opening-.06,'#acb6b9',MASONRY(false));
      // The opposite wall is a fire door and switchboard, kept separate
      // from the stocked shelves and compressor on the driver's left.
      jamb(half-.018,-3.38,.08,2.96,opening-.147,'#c1c9cc',DETAIL(5));
      jamb(half-.052,-1.02,.082,1.46,opening-.39,'#98a3ad',crop(DETAIL(4),.037,.08,.531,.92));
      box(half-.044,-1.025,opening-.35,.135,1.56,.18,steel);
      for(const n of [-1,1])box(half-.034,-1.03+n*.756,.073,.112,.083,opening-.26,steel,coal);
      box(half-.221,-2.71,.087,.417,1.24,1.35,'#51232a','#4c4442');
      jamb(half-.438,-2.71,.11,1.235,1.304,'#efd2c9',crop(side,.76,.519,.211,.456));
      box(half-.22,-2.71,1.418,.471,1.318,.077,'#3a4349','#737473');
    }
    box(s*(half-.06),.025,0,.19,.22,opening+.01,steel,coal);
    face(s*(half-.06),.144,.12,.17,1.22,'#e8dcc6',DETAIL(6));
    face(s*(half-.06),.145,1.43,.15,.41,'#a1acb0',crop(DETAIL(5),.12,.14,.32,.37));
    ledge(s*1.1,-2.35,.074,.068,4.31,'#deb05e');
    // Chipped two-post hydraulic lift, chassis arms and inspection fixtures.
    const u=s*1.5,v=-1.7;
    box(u,v,.075,.46,.52,.112,'#1c2731','#444b50');
    box(u,v,.18,.235,.32,opening-.28,lift,'#2b4055');
    face(u,v+.164,.23,.146,opening-.42,'#386284',crop(DETAIL(5),.504,.017,.095,.945));
    jamb(u-s*.119,v,.235,.285,opening-.426,'#5c8caa',crop(DETAIL(4),.846,.022,.113,.884));
    box(u,v-.038,.241,.249,.339,.113,'#223e55','#405163');
    box(u,v-.017,opening-.205,.255,.335,.093,'#484e53','#59626c');
    face(u,v+.169,.73,.018,opening-1.12,'#91a8b7');
    face(u+s*.069,v+.168,.23,.028,opening-.42,'#7298ad');
    face(u,v+.174,1.42,.18,.38,'#aea891',crop(DETAIL(5),.12,.16,.32,.37));
    box(u-s*.09,v,.18,.39,.43,.39,'#164e6b','#487794');
    face(u-s*.09,v+.219,.187,.377,.366,'#5789a8',crop(DETAIL(5),.501,.375,.123,.218));
    face(u-s*.09,v+.222,.298,.254,.067,'#aca066',crop(DETAIL(6),.084,.03,.857,.67));
    box(u-s*.43,v-.11,.184,.72,.19,.095,'#c89941','#d9ad58');
    box(u-s*.75,v-.11,.27,.193,.17,.066,'#151c22','#333d43');
    if(s>0){
      box(u+.19,v+.023,1.02,.2,.25,.31,'#2a3035',EDGE);
      face(u+.19,v+.154,1.08,.16,.19,'#ebdca4',DETAIL(3));
    }
    // Roll-up door runner, industrial electrical supply and ceiling strips.
    box(s*(half-.23),-2.34,opening-.2,.059,4.5,.075,steel);
    for(const n of [-.62,-3.44]){
      box(s*1.31,n,opening-.146,1.74,.19,.083,'#32404e',steel);
      box(s*1.31,n,opening-.168,1.62,.12,.032,light,light);
      ledge(s*1.31,n,opening-.173,1.62,.117,light);
    }
  }
  // Match the projected workbench and drawers in the rear elevation.
  const edge=-depth+.64;
  box(-.41,edge-.32,.066,width*.443,.64,opening*.245,'#16262a',steel);
  face(-.41,edge+.005,.067,width*.443,opening*.242,'#dbe1d8',crop(wall,.226,.752,.44,.248));
  box(width*.241,edge-.268,.097,width*.149,.59,opening*.264,'#461e21','#686660');
  face(width*.241,edge+.034,.1,width*.149,opening*.263,'#f8d7c9',crop(wall,.665,.72,.15,.27));
  box(-.42,edge-.226,opening*.245+.06,width*.46,.78,.09,'#394040','#777878');
  for(const n of [-1,1]){
    const u=n*(half-1.1);
    box(u,-.04,opening-.013,.11,1.53,.14,'#4d595f',steel);
    face(u,.731,opening,.1,.141,'#c2ab81');
  }
  const reach=.69;
  box(0,reach/2,opening-.038,width+.22,reach,.142,'#14232e',steel);
  box(0,.535,opening+.04,width+.25,.32,.827,'#131e26',EDGE);
  face(0,.703,opening+.069,width+.17,.76,'#fffbe7',places.garage.rect);
  face(0,.708,opening+.033,width+.21,.017,'#eeb073');
  ledge(0,.535,opening-.042,width+.09,.247,'#687378');
  for(const u of [-2.12,0,2.12]){
    box(u,.57,opening-.067,1.275,.098,.044,'#ffdfb9');
    ledge(u,.57,opening-.071,1.24,.08,'#ffdcad');
  }
}

// A vent fan, electrical panel and conduit cast real side shadows. The atlas
// carries both the original grime and the face of each projecting component.
function utilities(a,u,y,s=1){
  const {face,box,jamb,ledge}=a,source=DETAIL(5);
  const unit=(x,height,w,h,d,uv,shell,front)=>{
    const v=.024+d;
    face(x,v,height,w,h,front,uv);
    for(const side of [-1,1])jamb(x+side*w/2,v/2,height,v,h,side===s?shell:'#1d2c35');
    ledge(x,v/2,height+h,w,v,'#718088');ledge(x,v/2,height,w,v,DARK);
  };
  unit(u,y,1.01,.756,.34,crop(source,.081,.635,.34,.27),'#596365','#e7e3d9');
  for(const k of [-1,1])a.face(u+k*.346,.038,y-.14,.065,.19,EDGE);
  if(y<2){
    unit(u+s*.072,y+1.03,.825,.91,.123,crop(source,.109,.127,.37,.397),'#344248','#e2dfda');
    a.face(u+s*.644,.025,y-.22,.192,2.81,'#d0d4d1',crop(source,.617,.02,.087,.915));
    a.jamb(u+s*.732,.021,y-.22,.042,2.81,DARK);
    a.face(u-s*.625,.028,y-.23,.136,2.86,'#d7d3c4',crop(source,.026,0,.069,.963));
  }
}

function garageWing(a,u,width,H,side){
  const {face,box,jamb,ledge}=a;
  face(u,0,0,width,H,'#c4c7c9',MASONRY(false));
  // The inspection bay next to Mina's is closed for the night.
  const opening=width*.57,center=u-side*.094*width;
  if(side<0){
    face(center,.037,.058,opening,H-.53,'#acb6b9',DETAIL(4));
    box(center,.127,H-.52,opening+.36,.27,.37,'#40505e','#64717b');
    face(center,.266,H-.465,opening+.22,.247,'#7b8387',crop(DETAIL(4),.1,.2,.8,.09));
    face(center-.42,.048,1.25,.33,.345,'#edead7',DETAIL(7));
    bayHardware(center,opening,H,(x,z,y,w,d,h,kind)=>{
      if(kind==='downpipe'){
        box(x,z,y,w,d,h,'#65747a');
        for(const ring of [.53,1.91,3.26,4.98])box(x,.104,ring,.135,.128,.058,'#929995');
      }else{
        box(x,z,y,w,d,h,'#35444c',EDGE);
        face(x,z+d/2+.003,.14,.116,.79,'#dcd2b6',DETAIL(6));
      }
    });
  }else{
    const w=opening*.81;
    face(center,.023,.06,w,H*.72,'#9faeb7',crop(BAY(3),.597,.05,.398,.788));
    for(let j=0;j<6;j++)face(center+w*(j/5-.5),.104,.045,.067,H*.74,'#30363a');
    for(const y of [1.2,H*.72])box(center,.066,y,w+.13,.115,.089,'#394046',EDGE);
    face(center,.11,.07,w,1.09,'#6a7272',crop(DETAIL(4),.056,.13,.886,.32));
    ledge(center,.3,H*.74,w+.31,.6,EDGE);
    face(center,.58,H*.74-.11,w+.32,.127,'#384750');
  }
}

// Hanbit Villa's gas and water meters flank a ground-floor unit. The stone
// plinth and return piers cover the change in bond at the entrance.
function villaWing(a,u,width,H,s){
  const {face,box,ledge}=a;
  face(u,0,.02,width,H-.02,'#c8b4c4',MASONRY(true));
  // Keep all the service boxes and the sill above the real stone footing.
  const lip=villaPlinth;
  box(u,(lip-.009)/2,.035,width,lip-.009,.546,'#655c60');
  face(u,lip,.035,width,.546,'#927f87',crop(MASONRY(false),0,.498,1,.295));
  box(u,lip/2,.581,width,lip,.064,'#62545b','#908790');
  const pier=u-s*(width*.5-.026);
  box(pier,.051,.044,.168,.146,H-.048,'#474448','#675c58');
  face(pier,.129,.048,.158,H-.045,'#b5aba4',crop(BAY(8),.306,.121,.049,.866));
  const pipe=u+s*(width*.5-.357);
  box(pipe,.071,.044,.095,.117,H+2.28,'#776353','#5f655e');
  face(pipe+.023,.133,.075,.017,H+2.21,'#a39980');
  for(const y of [.23,1.21,2.22,3.09,4.53])box(pipe,.078,y,.142,.146,.061,'#636462','#a79c89');
  box(pipe,.109,H+2.28,.109,.128,.123,'#635b52','#81705a');
  box(pipe,.041,H+2.352,.122,.098,.112,'#564d48');
  if(s<0){
    const lid=u+.75;
    const inlet=lid-.17;
    box(inlet,.114,.61,.056,.054,2.48,'#a17839','#d5a467');
    for(const y of [.78,1.31,1.93,2.39])box(inlet,.114,y,.104,.091,.074,'#846632','#b5925e');
    box(lid+.013,.111,1.774,.402,.072,.061,'#99743f','#cb9c69');
    box(lid+.191,.111,1.46,.061,.072,.315,'#a87845');
    box(lid+.22,lip/2,1.249,.31,lip-.008,.274,'#837870','#988578');
    face(lid+.22,lip,1.264,.29,.235,'#e5d6be',crop(DETAIL(5),.801,.298,.105,.106));
    box(lid-.027,.14,2.431,1.422,.31,.067,'#444749',EDGE);
    ledge(lid-.027,.14,2.425,1.399,.28,'#222129');
  }else{
    const w=Math.min(2.68,width*.571),wh=1.492,mid=u-.064,y=1.163;
    face(mid,.021,y,w,wh,'#9fa4ae',crop(WINDOW(2),.528,.051,.407,.159));
    for(const n of [-1,1])box(mid+n*w*.5,.076,y-.034,.083,.13,wh+.083,'#2c2b31',EDGE);
    box(mid,lip/2,y-.091,w+.23,lip,.104,'#4d5057','#7f8382');
    box(mid,.125,y+wh,w+.221,.278,.083,'#483940','#6c6763');
    for(let j=0;j<10;j++)face(mid+(j/9-.5)*(w-.134),.156,y,.025,wh,'#2b3134');
    for(const h of [.26,1.23])box(mid,.143,y+h,w+.102,.043,.038,'#172127','#6d695e');
    // A compact gas meter and line continue past the kitchen window.
    const valve=mid-w/2-.422;
    box(valve,.082,.137,.054,.055,2.932,'#ac8252','#d2ba8d');
    for(const y of [.68,1.874,2.857])box(valve,.081,y,.085,.094,.06,'#806646','#c4a16c');
    box(valve+.031,lip/2,1.351,.232,lip-.008,.252,'#746253','#b09f8f');
    face(valve+.031,lip,1.384,.208,.205,'#d5cec0',crop(DETAIL(5),.79,.301,.133,.124));
  }
}

// Interior shelves and light fittings live behind the exterior plane.
// Atlas indices select refrigerators, dry goods, dispensary, electronics,
// a late-night grill, café, bookstore and florist respectively.
const STOCK_FOR={0:0,1:3,2:4,4:2,5:5,12:7,13:4,14:6,15:8,16:2,17:6,21:9};

// The three shops opposite the garage are in the very first sight line.
// Dress the window side of their fixtures with stock at its real scale.
// Everything sits behind the glass, clear of the recessed door.
function shopDisplay(a,tile,x,width,side){
  if(width<.8)return;
  const {face,ledge,jamb}=a;
  const book=tile===14,tech=tile===1;
  const span=Math.min(width-.27,book?1.64:1.48),b=x-span*.5;
  const w=span-.034,v=-.189;
  const top=book?.688:tech?.81:.702;
  const edge=book?'#765239':tech?'#30383f':'#bbc4c6';
  const foot=book?'#422818':tech?'#12222f':'#5b777d';
  const cap=book?'#ab8969':tech?'#74838c':'#e6e8da';
  for(const s of [-1,1]){
    const u=x+s*(span/2-.037);
    face(u,v-.05,.083,.046,top-.083,edge);
    jamb(u+s*.021,v-.185,.083,.316,top-.083,foot);
  }
  ledge(x,v-.107,top,span+.028,.338,cap);
  face(x,v+.063,top-.059,span+.028,.062,edge);
  face(x,v+.065,top-.009,span+.034,.011,cap);
  if(tech){
    // One laptop and one larger display. Recess the backlight and add a
    // sliver of cream paper for the price on the front of the stand.
    for(let i=0;i<2;i++){
      const big=i!==side,unit=w*(big?.425:.321),u=x+(i-.5)*w*.503;
      const y=top+(big?.102:.018),h=unit*.602;
      face(u,v-.116,top,.051,.155,'#393d43');
      ledge(u,v-.115,top+.009,unit*.78,.143,edge);
      face(u,v-.063,y,unit,h,'#12171d');
      face(u,v-.061,y+.016,unit-.033,h-.035,big?'#b1e4ff':'#d2b893',crop(STOCK(3),big?.038:.204,.099,.116,.147));
      jamb(u+unit/2,v-.079,y,.031,h,foot);
      if(!big)ledge(u,v+.002,y,unit,.146,'#6b7179');
      face(u+unit*.4,v+.07,top-.047,.079,.041,'#e8d9ac');
    }
    face(x,v-.081,.141,w,.386,'#93a5b4',crop(STOCK(3),.627,.514,.337,.319));
    return;
  }
  const print=STOCK(book?6:2);
  face(x,v-.112,.196,w,.36,'#c4b9af',crop(print,book?.126:.017,book?.835:.636,.637,book?.138:.111));
  const count=Math.floor(w/(book?.186:.139));
  const step=w/count;
  for(let i=0;i<count;i++){
    const u=b+.017+(i+.5)*step,kind=(i+side*2)%5;
    if(book&&(kind===1||kind===4)){
      // Low, alternating stacks catch light from above the aisle.
      for(let j=0;j<(kind===1?3:5);j++){
        const y=top+.033*j,dx=(j%2)*.009;
        face(u+dx,v+.012,y,step*.89,.029,'#cfc3a8');
        face(u+dx,v+.014,y+.026,step*.92,.006,j%2?'#213747':'#9e4f35');
        ledge(u+dx,v-.098,y+.032,step*.92,.222,j%2?'#213747':'#9e4f35');
      }
    }else{
      const h=book?.231+.019*(kind%3):.128+.029*(kind%3);
      const depth=book?.036:.109,dx=book?.179:.083;
      const z=v-.056-.011*kind,ww=Math.min(dx,.885*step);
      const image=book?crop(print,.596,.451,.079,.183):crop(print,[.028,.177,.542,.696,.237][kind],kind%2?.395:.145,.047,.076);
      const tint=book?['#e3cfad','#abb1b9','#98b2c4','#b28870','#daded9'][kind]:'#e6eadf';
      face(u,z,top,ww,h,tint,image);
      jamb(u+ww*.5,z-depth*.5,top,depth,h,edge);
      jamb(u-ww*.5,z-depth*.5,top,depth,h,foot);
      ledge(u,z-depth*.5,top+h,ww,depth,cap);
    }
  }
}

function glazedShop(a,x,w,H,tile,hero=false,key=0){
  const {face,jamb,ledge,glass,diagonal}=a;
  const profile=STOCK_FOR[tile],warm=profile>=4&&profile<=7&&tile!==17,bar=profile===4||profile===5;
  const clinic=tile===16,press=tile===17,pharmacy=profile===2,market=profile===0;
  const color=warm?'#f5ddc4':pharmacy?'#d7e7ec':'#dce9ee';
  const paint=warm?'#4a3024':'#42505b',top=warm?'#946241':'#93a1a3';
  const trim=warm?'#95725c':'#7b8789';
  const light=warm?'#ffcf84':'#dffbff';
  const eye=market?'#c95620':pharmacy?'#207064':press?'#36546b':profile===9?'#214089':paint;
  const depth=Math.max(.55,Math.min(hero?3.92:2.64,w*.47,a.depth*.466,
    a.width-w<.029?(w-1.28)/2:Infinity));
  const left=x-w/2,right=x+w/2;
  const doorW=Math.min(hero?1.86:1.48,.292*w);
  const door=x+(hero?0:tile===1||tile===5?-.072:.045)*w;
  const dl=door-doorW/2,dr=door+doorW/2,recess=hero?.246:.139;
  const side=(u,s)=>Math.min(depth,Math.max(0,depth-(a.width/2-u*s)))+.094;
  // Pair of 45-degree party walls at corner shops. The two interiors of a
  // corner building never occupy the same space or cut across each other.
  const a0=left+side(left,-1),a1=right-side(right,1);
  const rear=(a1+a0)/2,rw=a1-a0;
  const tone=warm?'#ecc9a7':pharmacy?'#bebfbd':'#b5c6cd';
  const image=STOCK(profile),fill=STOCK(market?1:profile);
  const detail=!!(hero||a.merchants||key%7===0);
  const room={profile,hero,key,detail,left,right,a0,a1,rear,rw,depth,H,badge:places.bank.rect};
  // The clinic is a reception lobby. Use the same wood, privacy screens
  // and check-in counter as the waiting room instead of a second drugstore.
  if(clinic){
    const timber=crop(BAY(16),.548,.349,.089,.23),wallHeight=H-.26;
    face(rear,-depth,.073,rw,H-.059,'#b4aba4',timber);
    face(rear,-depth+.025,1.578,2.19,.644,'#e6f4e5',places.clinic.rect);
    const u=rear+.261,v=-depth+.836;
    a.box(u,v,.074,Math.min(rw-.159,4.93),.721,.984,'#6e8681','#d7d5c3');
    face(u,v+.374,.182,Math.min(rw-.325,4.584),.656,'#dde2db',crop(BAY(16),.398,.703,.222,.143));
    face(u,v+.386,.947,Math.min(rw-.174,4.921),.033,'#ffe7b7');
    for(const n of [-1,1]){
      const pos=u+n*.918;
      a.box(pos,v,1.05,.075,.159,.27,'#273139');
      a.box(pos,v,1.25,.517,.063,.313,'#253136','#52616a');
      face(pos,v+.036,1.272,.453,.243,'#26353d');
      face(pos,v-.13,wallHeight-.45,.015,.728,DARK);
      face(pos,v-.13,wallHeight-.491,.529,.118,'#f2dab3');
    }
  }else if(press)face(rear,-depth,.073,rw,H-.059,tone,image);
  if(clinic||press){
    diagonal(left,.008,a0,-depth,.07,H-.054,tone,clinic?crop(BAY(16),.046,.207,.079,.363):fill);
    diagonal(a1,-depth,right,.008,.07,H-.054,tone,clinic?crop(BAY(16),.895,.184,.049,.386):fill);
  }else roomShell(a,room);
  ledge(x,-depth/2+.036,.077,w,depth+.141,warm?'#8f7b68':'#c8ced3',MASONRY(false));
  if(hero){
    // A recessed shadow line and a narrow exposed duct behind the lintel.
    for(const s of [-1,1]){
      const u=x+s*w*.328;
      for(const h of [H-.181,H-.118])face(u,-.14,h,.042,.091,trim);
      ledge(u,-depth*.365,H-.193,.069,depth*.673,trim);
    }
  }
  ledge(x,-depth/2,H-.007,w,depth,warm?'#534237':'#7a8586');
  // Aisle lighting and separate shelf lips under the rear display.
  for(const s of [-1,1]){
    const u=x+w*.206*s;
    ledge(u,-depth*.52,H-.063,.183,depth*.68,light);
    if(detail)face(u,-depth*.18,H-.066,.185,.046,light);
  }
  if((clinic||press)&&rw>1.65){
    const t=.105;
    ledge(rear,-depth+.12,H*t+.077,rw-.094,.238,top);
    face(rear,-depth+.237,.07,rw-.096,t*H,'#46484b');
  }
  // Cabinets are freestanding. Their ends cannot intersect the angled walls.
  const fixture=(u,width,v,h,d,tex,tint,deck)=>{
    face(u,v,.081,width,h,tint,tex);
    for(const n of [-1,1])jamb(u+n*width*.5,v-d/2,.083,d,h,paint);
    ledge(u,v-d*.5,h+.079,width+.036,d+.038,deck);
    face(u,v+.019,h+.042,width+.04,.043,trim);
    if(detail)face(u,v+.007,.087,width,.078,'#232d32');
  };
  const wing=(s,v)=>{
    const end=s<0?dl:dr,outer=s<0?left:right;
    const loss=Math.max(0,side(outer,s)*(-v+.42)/depth)+.109;
    const width=Math.abs(end-outer)-loss-.063;
    return [end+s*(width*.5+.027),width];
  };
  const [shelf,width]=wing(-1,-.71),[cashier,cw]=wing(1,-.91);
  const bespoke=market||profile===8||profile===9;
  if(press){
    // The Sori print counter has a copier, an actual paper tray, color
    // proofs and a wide-format plotter. Leave a direct view down the aisle.
    const u=shelf-.079,v=-.691,unit=Math.min(width*.573,1.136);
    fixture(u,unit,v,1.453,.842,crop(BAY(17),.121,.532,.167,.367),'#cfd4db','#6f7880');
    a.box(u+.079,v-.424,1.498,unit*.92,.762,.089,'#676f75','#acb6b8');
    a.box(u-.161,v-.47,1.574,unit*.594,.581,.094,'#8d9397','#c6cccc');
    for(const y of [.205,.421,.68])face(u,v+.018,y,unit-.027,.012,'#33424b');
    a.box(u+.167,v+.086,1.144,.692,.161,.053,'#41474e','#e0dccc');
    const swatches=['#037b9a','#ad316e','#d7ad36','#1a2731'];
    for(let i=0;i<swatches.length;i++){
      const pos=u+unit*.547+i*.093;
      a.box(pos,v-.214,.092,.083,.132,1.238-i*.073,swatches[i],'#b7b7af');
    }
    const pw=Math.min(cw*.787,1.867),x2=cashier-.117,z2=-.839;
    for(const s of [-1,1]){
      const pos=x2+s*pw*.435;
      a.box(pos,z2,.08,.076,.13,1.242,'#2b333a');
      a.box(pos,z2,.085,.171,.714,.097,'#38404a','#51575d');
    }
    a.box(x2,z2,1.032,pw,.428,.374,'#36424d','#617580');
    face(x2,z2+.22,1.069,pw-.027,.299,'#d6dcea',crop(BAY(17),.61,.537,.24,.139));
    face(x2,z2+.167,.561,pw*.708,.508,'#d1d5e6',crop(BAY(17),.681,.685,.142,.108));
    ledge(x2,z2+.216,.558,pw*.727,.108,'#edebe1');
    for(let i=0;i<3;i++)a.box(x2+pw*.518+i*.095,z2,.085,.087,.118,1.164+i*.137,'#b9b4a8','#cfcfc7');
    const workW=Math.min(rw*.578,4.56);
    a.box(rear,-depth+.03,.114,workW,.081,H-.127,'#cabaa3');
    const bench=-depth+.633;
    face(rear,-depth+.127,2.778,workW-.44,.032,'#ffe4b1');
    a.box(rear,bench,.887,workW-.059,.871,.079,'#665142','#9b8266');
    for(const n of [-1,1]){
      const pos=rear+n*workW*.237;
      a.box(rear+n*(workW*.5-.131),bench,.077,.078,.74,.824,'#32404a');
      a.box(pos,bench,.964,.723,.536,.137,'#dad8c7','#f8f5e7');
      for(const y of [.994,1.053])face(pos,bench+.273,y,.721,.008,'#a7a194');
      a.box(pos,-depth+.122,1.645,1.28,.074,.944,'#2c333b');
      face(pos,-depth+.171,1.691,1.194,.846,'#f5eeee',n<0?crop(BAY(17),.108,.244,.064,.215):crop(BAY(17),.752,.242,.112,.24));
    }
  }else if(clinic){
    // Seats are visible above a band of frosted privacy film.
    for(const u of [shelf,cashier])for(const n of [-1,1]){
      const pos=u+n*.351;
      a.box(pos,-.681,.499,.613,.547,.107,'#27363d','#576e76');
      a.box(pos,-.957,.581,.613,.102,.502,'#485b66','#74828d');
      for(const s of [-1,1])a.box(pos+s*.26,-.672,.086,.034,.072,.42,'#666c72');
    }
  }else if(!bespoke&&width>.47){
    if(bar){
      // Counter glazing and a suspended brass pendant over the seating.
      const topY=.836;
      fixture(shelf,width,-.61,topY,.479,crop(STOCK(4),.018,.932,.934,.066),'#c9aa91','#956b4f');
      for(const n of [-1,1]){
        const u=shelf+n*width*.244;
        face(u,-.815,H-.672,.018,.681,'#202028');
        face(u,-.815,H-.768,.216,.121,'#846241');
        ledge(u,-.815,H-.771,.233,.187,light);
        face(u,-.795,H-.817,.081,.064,light);
      }
      if(hero||w>6.42){
        for(const s of [-1,1]){
          const u=shelf+s*width*.255;
          face(u,-.366,.076,.043,.583,'#59504a');
          ledge(u,-.366,.644,.328,.312,'#956a52');
          face(u,-.215,.578,.329,.068,'#543b2d');
          ledge(u,-.362,.089,.274,.243,'#312b2d');
          if(hero){
            jamb(u,-.37,.076,.047,.564,'#493f37');
            face(u,-.327,.097,.239,.015,'#726a62');
          }
        }
      }
    }else{
      const h=pharmacy?1.08:profile===6?1.805:1.352;
      const t=profile===3?crop(image,.021,.038,.603,.736):crop(fill,.017,.303,.637,.691);
      fixture(shelf,width,-.684,h,.406,t,color,top);
      if(!pharmacy&&profile!==7){
        const num=3;
        for(let k=1;k<num;k++){
          const y=.074+h*k/num;
          face(shelf,-.656,y,width+.013,.028,trim);
          if(detail)ledge(shelf,-.669,y+.024,width+.013,.065,top);
        }
      }
    }
  }
  if(cw>.57&&!clinic&&!press&&!bespoke){
    const v=bar?-1.133:-.876;
    const tex=pharmacy?crop(image,.071,.842,.676,.146):
      bar?crop(STOCK(5),.195,.855,.772,.143):crop(image,.42,.357,.562,.625);
    fixture(cashier,cw,v,.877,.58,bar?crop(STOCK(4),.048,.934,.898,.062):tex,bar?'#797064':'#a6b8bf',top);
    if(bar){
      for(let i=0;i<=7;i++)face(cashier+cw*(i/7-.5),v+.027,.126,.021,.764,'#583726');
      face(cashier,v+.036,.89,cw+.067,.054,'#8e7253');
    }
    // Checkout display on its own foot, with an angled customer display.
    if(cw>1.05&&profile!==7){
      const u=cashier-cw*.181;
      face(u,v-.141,.93,.054,.288,'#273039');
      ledge(u,v-.142,.975,.291,.203,'#273039');
      face(u,v-.112,1.134,.433,.286,'#142128');
      face(u,v-.103,1.151,.383,.242,'#9cc4df',crop(STOCK(3),.026,.08,.154,.211));
      jamb(u+.216,v-.151,1.134,.081,.29,trim);
    }
    if(pharmacy||profile===6){
      const topY=H-.464,across=Math.min(cw*.90,1.56);
      face(cashier,v-.213,topY,across,.29,paint);
      face(cashier,v-.202,topY+.029,across-.05,.23,'#f5f7ed',STICKER(pharmacy?3:10));
      for(const n of [-1,1])face(cashier+n*across*.33,v-.213,topY+.287,.018,.19,DARK);
    }
  }
  if(!clinic&&!press)retailFurniture(a,Object.assign(room,{shelf,width,cashier,cw}));
  if(a.merchants&&(tile===14||tile===4||tile===1)){
    shopDisplay(a,tile,(left+dl)*.5,dl-left,0);
    shopDisplay(a,tile,(right+dr)*.5,right-dr,1);
  }
  // Separate glass leaves, threshold, stiles, steel lock rails and handles.
  const transom=H-.087;
  for(const n of [-1,1]){
    const outer=n<0?left:right,inner=n<0?dl:dr;
    const width=Math.abs(inner-outer),u=(inner+outer)*.5;
    // Wide bays have a full-height mullion. Each side retains its own
    // laminate after impact, even though the reflection spans both lights.
    const leaves=width>1.64?2:1;
    for(let j=0;j<leaves;j++){
      const mid=u+width*((j+.5)/leaves-.5);
      glass(mid,-.021,.116,width/leaves-.035,transom-.116,warm?'#869fac':'#89adb3');
    }
    face(outer-.046*n,.024,.055,.108,H-.046,paint);
    face(inner+.032*n,.023,.064,.082,transom,trim);
    jamb(inner,-recess*.5,.078,recess,transom-.039,paint);
    face(u,.035,.069,width,.125,paint);
    if(detail)ledge(u,.018,.194,width,.133,trim);
    if(width>1.64)face(u,.014,.183,.038,transom-.179,paint);
    if(clinic){
      face(u,-.037,.217,width-.112,.927,'#bdc8c6',crop(BAY(16),n<0?.043:.71,.666,.254,.253));
      face(u,-.043,1.216,width-.111,.815,'#cad1ca',crop(BAY(16),.049,.352,.069,.191));
      const logo=u-n*width*.214;
      face(logo,.014,1.553,.41,.141,eye);
      face(logo,.015,1.417,.139,.41,eye);
      face(u,.023,1.126,width-.084,.045,eye);
      face(u,.022,2.034,width-.087,.018,'#d8efed');
      face(u+n*width*.21,.036,1.492,.743,.237,'#f3f8ee',STICKER(n<0?5:4));
    }else if(press){
      face(u,.027,1.11,width-.094,.045,'#c4cbc6');
      face(u-.471,.032,1.31,1.064,.296,'#e2e9e6',STICKER(n<0?7:9));
      for(let i=0;i<4;i++)face(u+.304+.084*i,.035,1.431,.081,.082,['#047792','#a63c75','#dbb94c','#192730'][i]);
    }else if(market||pharmacy){
      face(u,.019,1.011,width-.079,market?.109:.068,eye);
      face(u,.023,1.004,width-.079,.016,'#f9efd2');
      if(pharmacy){
        face(u,.027,1.38,.501,.627,'#e2e8e6',NOTICE(1));
        face(u,.031,.541,.77,.252,'#e6eae9',STICKER(n<0?3:4));
      }else if(n<0){
        face(u-.405,.044,1.238,.384,.486,'#fce4cc',NOTICE(0));
      }
    }else if(profile===9){
      face(u,.016,1.014,width-.09,.089,'#174276');
      face(u,.018,1.121,width-.09,.021,'#4b6894');
    }else if((hero||profile===4)&&n<0){
      face(u,.026,1.152,Math.min(width*.66,.81),.218,'#c8beac',STICKER(profile===5?6:8));
    }else if(bar&&n>0){
      face(u+width*.316,.026,1.161,.316,.413,'#cec6b6',NOTICE(profile===5?3:2));
    }
    if(detail||n<0){
      // Nearby hero doors have a second gasket. The frame hides the seam
      // on standard doors, which can share a pane and two continuous rails.
      const center=detail?door+n*doorW/4:door,span=detail?doorW/2:doorW;
      glass(center,-recess,.116,span-.019,transom-.114,'#788a94');
      face(center,-recess+.01,.079,span,.096,trim);
      face(center,-recess+.013,1.008,span-.013,.071,eye);
    }
    face(door+n*.098,-recess+.087,.815,.029,.693,'#a2afae');
    if(detail){
      face(door+n*.098-.006,-recess+.09,.823,.006,.676,'#e1ddd2');
      face(door+n*doorW*.437,-recess+.02,.14,.079,.092,trim);
      face(door+n*doorW*.437,-recess+.02,transom-.109,.079,.104,trim);
    }
    if(hero)for(const y of [.888,1.441])jamb(door+n*.098,-recess+.041,y,.081,.023,trim);
  }
  if(detail){
    // Hydraulic closer and exposed stainless top track, visible edge-on.
    face(door,-recess+.069,transom-.141,doorW-.066,.105,paint);
    face(door,-recess+.071,transom-.139,doorW-.068,.018,trim);
    ledge(door,-recess+.035,transom-.14,doorW-.068,.067,trim);
  }
  face(door,-recess+.013,.083,.034,transom-.071,trim);
  face(door+.251,-recess+.022,1.323,.211,.089,'#eee6da',STICKER(2));
  ledge(door,.049-recess*.5,.097,doorW+.094,recess+.25,'#b3b6b1',MASONRY(false));
  face(x,.033,transom,w,.086,paint);
  if(detail)face(x,.036,transom+.031,w,.013,trim);
  ledge(x,.093,.068,w,.271,'#454441');
}

function entrance(a,id,width,H) {
  if(id==='garage')return workshop(a,width,H);
  const {face,jamb,ledge,box}=a;
  const [tile,,fg,glow]=SITES[id], home=id==='home';
  const [mid,span,ratio]=OPENING[tile], half=Math.min(mid,1-mid), start=mid-half;
  const tex=BAY(tile), doorW=width*span/(2*half), sideW=(width-doorW)/2, doorH=H*ratio;
  const inset=home?.39:.28;
  const trim=home?'#877662':id==='hotel'?'#957555':'#424750';
  if(STOCK_FOR[tile]!==undefined){
    const head=Math.max(H*.748,doorH+.02);
    glazedShop(a,0,width,head,tile,true);
    face(0,0,head,width,H-head,'#393e44');
    ledge(0,.553,head,width,1.135,'#322f2c');
  }else{
    for(const n of [-1,1]){
      const u=n*(doorW+sideW)/2;
      face(u,0,0,sideW,H,'#fff',crop(tex,n<0?start:mid+span/2,0,half-span/2,1));
      jamb(n*doorW*.5,-inset/2,0,inset,doorH,n<0?trim:'#272e38');
      box(n*(doorW*.5+.027),.018,0,.053,.074,doorH,trim);
    }
    face(0,-inset,0,doorW,doorH,'#fffbf4',crop(tex,mid-span/2,1-ratio,span,ratio));
    if(id!=='vault'&&id!=='club'){
      // The panes reflect the same passing headlights as the shops next door.
      a.glass(0,-inset+.028,.09,doorW-.063,doorH-.143,'#788a94');
      face(0,-inset+.044,.085,.034,doorH-.124,'#333b3d');
      for(const n of [-1,1]){
        const u=n*(home?.073:.135);
        const h=home?.554:.772;
        if(home)face(n*.064,-inset+.057,.785,.103,.782,'#645042');
        box(u,-inset+.128,.825,.028,.032,h,'#a7987c','#d9b986');
        for(const y of [.867,.779+h])jamb(u,-inset+.093,y,.079,.031,'#baa371');
      }
      if(home){
        // Project the mailboxes, faceplate and over-door lamp beyond the brick.
        const u=width*.352;
        box(u,.042,.999,1.062,.137,.763,'#4a3930','#886b4c');
        face(u,.116,1.015,1.05,.732,'#f8e6bd',crop(tex,.789,.447,.162,.229));
        for(const n of [-1,1])face(u+n*.175,.122,1.021,.012,.704,'#392e25');
        box(u,.054,2.213,.17,.136,.451,'#6f5849','#7e6758');
        face(u,.126,2.267,.097,.32,'#ffdfa0');
      }
    }
    face(0,0,doorH,doorW,H-doorH,'#fff',crop(tex,mid-span/2,0,span,1-ratio));
    ledge(0,-inset/2,doorH,doorW,inset,DARK);
    ledge(0,.12-inset/2,.035,doorW+.045,inset+.27,'#99948b');
    ledge(0,-.025,.043,doorW,.045,fg);
    if(home||id==='vault'||id==='club'){
      face(doorW/2+.19,.049,1.17,.148,.265,'#fff',DETAIL(3));
      if(home) face(-doorW/2-.29,.048,1.53,.37,.3,'#fff',DETAIL(2));
    }
  }
  // Deep marquee with lit soffit. A short residential canopy leaves the
  // granite and lamp visible, and the shop name replaces the image's fascia.
  const canopyW=home?Math.max(doorW+.85,3.1):width+.13;
  const reach=home?.77:id==='hotel'?2.03:1.13;
  const y=home?H*.88:Math.max(H*.748,doorH+.02);
  const boardW=home?Math.min(width*.57,3.25):width+.08;
  const boardH=home?.68:Math.max(H-y+.085,.98), panelY=y+.092;
  box(0,reach/2,y-.09,canopyW,reach,.16,home?'#574c42':DARK,EDGE);
  ledge(0,reach/2,y-.092,canopyW,reach,home?'#968065':'#404349');
  ledge(0,reach*.8,y-.096,canopyW*.81,.065,glow);
  face(0,reach+.006,y-.055,canopyW,.031,glow);
  const front=reach+.017;
  box(0,front-.07,panelY-.04,boardW+.10,.14,boardH+.086,DARK,EDGE);
  face(0,front+.004,panelY,boardW,boardH,'#fff',places[id].rect);
  if(['hotel','tower','news','vault'].includes(id)){
    for(const n of [-1,1]){
      box(n*(width/2-.19),.18,0,.31,.45,y,trim,EDGE);
      face(n*(width/2-.19),.41,.19,.041,y-.42,glow);
    }
  }
}

function blade(a,u,y,len,label){
  const w=.63+len*.072, d=.155;
  a.box(u,w/2+.18,y-.05,d,w,len+.1,DARK,EDGE);
  for(const k of [.21,len-.23])a.ledge(u,.168,y+k,d*.8,.36,'#6b777d');
  a.face(u,w+.188,y-.035,d*.57,len+.072,'#445261');
  // Each side is its own face so lettering reads correctly on both approaches.
  const tex=BLADE(label);
  a.jamb(u-d/2-.006,w/2+.18,y,w-.046,len,'#fff',tex);
  a.jamb(u+d/2+.006,w/2+.18,y,w-.046,len,'#fff',crop(tex,1,0,-1,1));
}

// Side and rear elevations get loading doors and services instead of a
// continuous ring of lit shops. All repeated features are measured in metres.
function service(a,u,width,H,brick,rand,allowDoor) {
  if(width<.005)return;
  const n=Math.max(1,Math.round(width/7.5));
  for(let i=0;i<n;i++){
    const w=width/n, pos=u+(i+.5-n/2)*w;
    a.face(pos,0,0,w,H,brick?'#dddcd4':'#c2c7c9',MASONRY(brick));
    if(w<2.4)continue;
    if(allowDoor&&i===0){
      const shutter=w>5&&rand()<.39;
      a.face(pos,.018,.012,shutter?Math.min(w*.75,4.3):1.15,shutter?H*.82:2.25,'#b1b9c5',DETAIL(shutter?4:0));
      if(shutter&&rand()>.4)a.face(pos,.041,1.15,.4,.47,'#fff',DETAIL(7));
    } else if(rand()<.56) {
      a.face(pos,.015,H-.97,Math.min(w*.71,2.27),.57,'#b0b8c2',DETAIL(1));
    } else {
      const m=brick?2:1;
      a.face(pos,.019,H*.38,w*.62,H*.41,'#afc0ce',crop(WINDOW(m),brick?.53:.227,brick?.57:.319,brick?.415:.367,brick?.158:.13));
    }
  }
}

// The kerb across a broad plaza may be well beyond the usual retail range.
// Stop at the first obstruction so hidden alleys don't pay for a full lobby.
function acrossPlaza(batch,lot,side){
  const yaw=lot.yaw+side*Math.PI/2,x=Math.sin(yaw),z=Math.cos(yaw);
  const reach=(side%2?lot.w:lot.l)*.5;
  for(const d of [2,7,13,17,21,26,32,38,44]){
    const p={x:batch.x+x*(reach+d),z:batch.z+z*(reach+d)};
    if(streetMap.road(p))return true;
    if(streetMap.inside(p.x,p.z,.3))return false;
  }
  return false;
}

// Tower podiums on a plaza can be set well back from the carriageway. A
// recessed side lobby occupies one structural bay. The remaining bays alternate
// between a perimeter office and dark service louvres, inside the footprint.
function lobbyDoors(a,x,w,d,top,index,metal){
  const image=BAY(index),round=index===10;
  const lo=round?.363:index===9?.381:.352,hi=round?.705:index===9?.675:.724;
  const left=x+w*(lo-.5),span=(hi-lo)*w,h=top-.162;
  const bend=round?Math.min(d-.11,span*.35):.143;
  const count=round?6:2;
  for(const [u,t] of [[0,lo],[hi,1-hi]])
    a.face(x+w*(u+t*.5-.5),-d,.162,w*t,h,'#ece6d7',crop(image,u,0,t,1));
  // Revolving doors are a faceted drum. The other lobbies have paired
  // sliding leaves and deep chrome jambs between the glass and the sidelights.
  const v=i=>-d+(round?Math.sin(Math.PI*i/count)*bend:bend);
  for(let i=0;i<count;i++){
    const u=left+span*i/count,z=v(i);
    a.diagonal(u,z,u+span/count,v(i+1),.162,h,'#f5eee4',
      crop(image,lo+(hi-lo)*i/count,0,(hi-lo)/count,1));
    if(!round||i===1||i===5){
      a.face(u,z+.021,.166,.036,h-.005,metal);
      a.jamb(u+.018,z,.166,.041,h-.005,'#162229');
    }
  }
  for(const u of [left,left+span]){
    if(!round)a.jamb(u,-d+bend/2,.162,bend,h,metal);
    a.face(u,v(0)+.031,.166,.046,h-.005,'#222831');
    a.face(u+.009,v(0)+.034,.167,.011,h-.007,metal);
  }
}

function podium(a,H,design,side){
  const {width,face,ledge,jamb}=a;
  const count=Math.max(3,Math.round(width/5.4)),span=width/count;
  const entrance=1+Math.min(count-3,Math.floor((count-2)*design.skin));
  const cool=design.family===3||design.family===0,gold=!cool&&design.pattern>.58;
  const post=gold?'#74675b':cool?'#293749':'#677077';
  const trim=gold?'#ba9f74':cool?'#728598':'#999c9b';
  const ceiling=gold?'#534236':'#343c42',lamp=gold?'#ffd7a0':'#d1edff';
  const canopy=H-.456,ht=canopy-.19;
  const recess=Math.min(.93,a.depth*.15);
  const louvre=Math.floor((count-1)*design.pattern);
  for(let i=0;i<count;i++){
    const x=(i+.5-count/2)*span,entry=i===entrance;
    const d=entry?recess:Math.min(.256,recess*.48);
    const right=x+span/2;
    const edge=Math.min(.21,span*.049),w=span-edge*2;
    face(x,-d,0,span,.179,'#424342',MASONRY(false));
    if(entry){
      const img=side===1?22:side===2?(gold?10:9):gold?9:cool?10:22;
      lobbyDoors(a,x,span,d,ht,img,trim);
      ledge(x,-d*.5,.162,span,d,'#686d6e',MASONRY(false));
      face(x,-.002,.057,span,.107,'#444c53');
      const reach=.876;
      ledge(x,(reach-d)*.5,ht,span+.16,reach+d,ceiling);
      face(x,reach,ht,span+.16,.158,post);
      face(x,reach+.004,ht+.11,span+.16,.016,trim);
      ledge(x,reach-.27,ht-.014,w*.77,.067,lamp);
      for(const n of [-1,1])jamb(x+n*(span*.5+.08),reach*.5,ht,reach,.158,post);
      face(right-edge*.54,.079,1.378,edge*.82,.226,'#e3dfce',DETAIL(3));
    }else if(i===louvre||((i+side)%4===0&&count>4)){
      face(x,-d,.167,span,ht-.167,post,MASONRY(false));
      const y=.474,pitch=(ht-.8)*.5;
      for(let j=0;j<2;j++)face(x,.003,y+j*pitch,w-.327,pitch-.149,'#9b9d9b',DETAIL(1));
    }else{
      // Deep shop-office windows with a projecting plinth, bronze cap
      // and a high transom. Crop the photograph clear of masonry borders.
      const row=(i+side+1)%4;
      face(x,-d,.167,span,ht-.167,gold?'#d4ad85':'#c2ced3',
        crop(WINDOW(5),((i+side)%3+.061)/3,(row+.193)/4,.878/3,.639/4));
      face(x,-d+.008,.169,.074,ht-.176,post);
      face(x,-d+.016,ht-.678,span,.067,post);
      face(x,.037,.045,w,.276,post);
      ledge(x,-d*.5+.018,.322,w,d+.037,trim);
    }
    for(const n of [-1,1]){
      const v=x+n*(span-edge)*.5;
      face(v,.051,0,edge,canopy,post);
      jamb(x+n*w*.5,(.05-d)*.5,0,d+.05,ht,ceiling);
      face(v-n*edge*.36,.057,.31,.023,ht-.31,trim);
    }
    if(!entry)ledge(x,-d*.5,ht,span,d,ceiling);
  }
  face(0,.067,ht,width,H-ht,post);
  face(0,.07,ht+.069,width,.027,trim);
  ledge(0,.041,ht,width,.082,ceiling);
}

// A second-floor tenant plate and its frame. These are separate from the
// sign over the shop below, as on the mixed-use streets around Yeoksam.
function upperSign(a,base,index,side){
  const width=Math.min(4.46,a.width*.41),h=Math.min(.857,width*.237);
  const u=side*(a.width/2-width*.5-.536),y=base+.612;
  a.box(u,.215,y-.037,width+.101,.379,h+.074,'#222c31','#657179');
  a.face(u,.411,y,width,h,'#e0e2dd',TENANT(index));
  a.ledge(u,.279,y-.044,width+.031,.285,'#344249');
  for(const x of [u-width*.309,u+width*.309]){
    a.face(x,.121,y+h,.052,.212,'#596160');
    a.jamb(x,.088,y+h,.146,.224,'#4b5962');
  }
}

// Two businesses sharing the first office storey. The upper sign rail
// attaches to the solid slab edge, clear of the convenience-store fascia.
function tenantRail(a,base,key){
  const w=Math.min(10.45,a.width*.77),u=(key%2?1:-1)*(a.width-w)*.174;
  const z=.607,y=base+.265,h=Math.min(.962,w*.128);
  const left=.43+.11*(key%3)/2,s=w*left;
  a.face(u,z,y,w,h,'#213142');
  a.ledge(u,z/2,y,w,z,'#252932');
  for(const k of [-1,1])a.jamb(u+w*.5*k,z/2,y,z,h,'#37404b');
  a.face(u+(s-w)*.5,z+.012,y+.056,s-.107,h-.107,'#e6dccb',TENANT(key%6));
  a.face(u+s*.5,z+.012,y+.056,w-s-.107,h-.107,'#c9ccce',TENANT((key+1+(key>>4)%5)%6));
  a.face(u,z+.015,y+h-.023,w,.026,'#859396');
}

function architecture(seed,lot,near,corner){
  const r=rng(seed^0x371bef51);
  const {w,l,h,id}=lot;
  const tower=h>34,apartment=lot.use==='residential';
  const family=corner?corner[2]:id==='garage'||id==='home'?6:apartment?
    (r()<.34?7:r()<.67?6:2):tower?
    [0,3,4,4,5,1][Math.floor(r()*6)]:
    [0,1,2,3,4,5,5,6][Math.floor(r()*8)];
  const drop=h>=15&&Math.min(w,l)>7&&(near||r()<.6)?
    Math.min(h*.28,(tower?1+Math.floor(r()*2):1)*(tower?3.71:3.14)):0;
  const setback=drop?Math.min(Math.min(w,l)*.153,.98+r()*1.83):0;
  return {family,drop,setback,pattern:r(),skin:r(),near};
}

// Street-facing cut corners follow the same floors and tenant addresses as
// the main wall. The arcs use 15/45/75 degree glass normals, with a separate
// polished pressure plate between lights and real depth at the slab edge.
function cornerGlazing(a,base,H,design,tower,tint){
  const {plan,family:style,levels,key}=design;
  const r=plan.cuts[a.side];
  if(!r||levels<1)return;
  const span=turnPoints(a.width,r,plan.round),height=H/levels;
  const metal=key%4===0?'#a7855e':key%4===1?'#a5afb0':'#53616b';
  const dark='#26303b';
  const sheet=WINDOW(style),cols=ELEVATIONS[style][0].length-1;
  for(let i=0;i<span.length-1;i++){
    const [x,z]=span[i],[u,v]=span[i+1],dx=u-x,dz=v-z;
    const len=Math.hypot(dx,dz),cs=dx/len,sn=-dz/len;
    const section=(lo,hi,depth,y,h,col,tex)=>{
      a.diagonal(x+cs*lo+sn*depth,z-sn*lo+cs*depth,
        x+cs*hi+sn*depth,z-sn*hi+cs*depth,y,h,col,tex);
    };
    const count=plan.round?1:Math.min(cols,Math.max(1,Math.round(len/2.2)));
    const start=(key+i)%(cols-count+1);
    for(let j=0;j<levels;j+=4){
      const floors=Math.min(4,levels-j);
      const pane=addressPane(tint.clone(),design,j+floors,i+21,false,plan.round?i+1:2,len/count,height);
      const image=crop(sheet,start/cols,0,count/cols,floors/4);
      section(0,len,0,base+j*height,floors*height,pane,image);
    }
    for(let k=0;k<=count;k++){
      const at=k*len/count;
      if(i>0&&!k)continue;
      section(at-.063,at+.063,.039,base,H,dark);
      section(at-.027,at+.024,.051,base,H,metal);
    }
    section(0,len,.013,base+.015,.255,dark);
    section(-.027,len+.027,.057,base+H-.226,.224,metal);
    const spacing=tower?5:3;
    for(let k=spacing;k<levels;k+=spacing){
      section(0,len,.033,base+height*k-.124,.16,dark);
      if(!plan.round)section(0,len,.045,base+height*k+.018,.042,metal);
    }
  }
}

function roofLevel(b,w,l,h,design,tint){
  const {drop,setback,family,pattern}=design;
  if(!drop)return;
  const base=h-drop;
  const xset=setback,zset=setback*(.58+.44*pattern);
  const W=w-2*xset,L=l-2*zset;
  if(design.plan)parapet(b,w,l,base-.135,.236,design.plan,'#252f3a','#424e55');
  else b.box(0,base-.135,0,w+.17,.236,l+.17,'#252f3a','#424e55');
  const floors=Math.max(1,Math.round(drop/3.6)),rows=4;
  for(let side=0;side<4;side++){
    const nx=[0,1,0,-1][side],nz=[1,0,-1,0][side];
    const half=nx?W/2:L/2,width=nx?L:W;
    const a=wall(b,nx*half,nz*half,nx,nz);
    const count=Math.max(1,Math.round(width/14));
    for(let j=0;j<count;j++){
      const u=width*((j+.5)/count-.5);
      const cut=family===2?.5:1;
      const pane=addressPane(new T.Color(tint),design,design.levels+floors,j,false,0,
        width/count/(cut*(ELEVATIONS[family][0].length-1)),(drop-.061)/(floors-.002));
      a.face(u,0,base+.086,width/count,drop-.061,pane,
        crop(WINDOW(family),cut===1?0:.5,.001,cut,(floors-.002)/rows));
    }
    a.face(0,.041,base+.093,width,.147,'#222c36');
    a.ledge(0,.107,h-.26,width+.28,.234,'#313e46');
    a.face(0,.222,h-.291,width+.32,.064,pattern>.65?'#727574':'#243544');
  }
}

// Window glass stays behind a projecting outer skin. Fins and concrete
// slab edges are sized from the actual number of floors in each block.
function articulation(a,width,base,H,design,floors,cols,front,tower,brick){
  const {family,pattern,skin,near}=design;
  if(!front||H<2.3)return;
  const pitch=H/floors;
  const {face,jamb,ledge}=a;
  const bronze=family===4&&pattern>.46;
  const frame=bronze?'#806956':family===7?'#52545b':family===5?'#666c75':'#33424f';
  const edge=bronze?'#c1a488':family===5?'#a19c92':'#778994';
  const band=(u,v,y,w,h,d)=>{
    face(u,v,y,w,h,frame);
    for(const n of [-1,1])jamb(u+n*w/2,v/2,y,v,h,n<0?'#222d3a':edge);
    if(d)ledge(u,v/2,y,w,v,'#313944');
  };
  const lip=(y,d,thick,color)=>{
    ledge(0,d*.5,y,width,d,'#28343f');
    face(0,d,y,width,thick,color);
  };
  if(family===7){
    // Deep exposed concrete balcony slabs and dark handrails.
    const reach=.55+skin*.316;
    for(let j=0;j<floors;j++){
      const y=base+j*pitch+.076;
      lip(y,reach,.158,'#848891');
      ledge(0,reach*.5,y+.158,width,reach,'#46525c');
      face(0,reach-.051,y+1.04,width,.043,'#777979');
      if(near)for(let k=1;k<cols*5;k++)face(width*(k/(cols*5)-.5),reach-.051,y+.148,.028,.921,'#454a50');
    }
    for(let i=0;i<=cols;i++)band((width-.21)*(i/cols-.5),reach,base,.194,H,true);
  }else if(family===4||family===3||family===0||tower){
    const fin=family===3?.218:family===4?.104:.124;
    const depth=family===4?.17+skin*.265:family===3?.33:.117+skin*.24;
    const n=cols*(ELEVATIONS[family][0].length-1);
    const spacing=family===4||family===3?1:n>10?3:2;
    if(pattern<.8||near||tower)for(let i=spacing;i<n;i+=spacing){
      const u=width*(i/n-.5);
      band(u,depth,base,fin,H);
      face(u-fin*.38,depth+.006,base,.018,H,edge);
    }
    if(near||pattern>.59||tower)for(let j=1;j<floors;j+=(tower&&skin>.49?3:2)){
      lip(base+j*pitch+.019,.142,tower&&skin>.7?.234:.115,frame);
    }
    if(near&&H>8.45){
      const y=base+pitch*2;
      lip(y-.197,.56,.219,'#44535f');
      face(0,.567,y-.187,width,.029,bronze?'#e1ab7f':'#79999e');
    }
  }else if(family===5||family===6||brick){
    const ledgeDepth=family===5?.217:.136;
    for(let j=0;j<floors;j++){
      const y=base+(j+.036)*pitch;
      lip(y,ledgeDepth,.092,family===5?'#7d8080':'#545157');
    }
    const left=-width/2+.133;
    band(left,.143,base,.107,H);
    if(near){
      // Clamped downpipe and a braced exterior cooling unit.
      for(let j=0;j<floors;j++)face(left,.151,base+j*pitch+.87,.179,.055,'#898c89');
      for(let k=0;k<Math.min(3,cols);k++){
        const u=width*((k+.729)/cols-.5),y=base+pitch*(k%2===0?.035:1.013);
        if(y+.656>base+H)continue;
        const w=.855;
        face(u,.392,y,w,.606,'#c3c5c4',crop(DETAIL(5),.081,.635,.34,.27));
        for(const s of [-1,1]){
          jamb(u+s*w*.5,.196,y,.39,.602,'#59626a');
          jamb(u+s*.289,.183,y-.091,.366,.091,'#434e58');
        }
        ledge(u,.196,y+.603,w,.393,'#7b8891');
        ledge(u,.196,y,w,.391,'#353b41');
      }
    }
  }
}

// Window returns follow the measured openings in each upper-floor sheet.
// A sill, two side reveals and a lintel project from the photographed wall
// by 13–18 cm. Use the actual off-axis UV crop on all four edge pieces.
function windowReveal(a,u,base,w,height,style,tint,tex,band,count,flip){
  const [xs,,width,head,sill]=ELEVATIONS[style],n=xs.length-1;
  const openings=Array.from({length:n},(_,i)=>[(i+.5-width/2)/n,(i+.5+width/2)/n]);
  const {face,jamb,ledge,glass}=a,deep=style===4?.109:.165;
  const reveal=style===6?'#352b2a':style===4?'#283342':'#3d4244';
  for(let k=0;k<Math.min(count,2);k++){
    const row=band+count-1-k,top=(row+head)/4,bottom=(row+sill)/4;
    const y=base+height*((band+count)-bottom*4),H=height*4*(bottom-top);
    for(const [l,r] of openings){
      const x=u+w*((l+r)*.5-.5)*(flip?-1:1),W=w*(r-l);
      // Outside edge of the sill projects furthest, with a dark underside.
      ledge(x,deep*.5,y,W+.074,deep+.018,reveal);
      ledge(x,deep*.5,y+H,W+.079,deep+.018,reveal);
      face(x,deep+.011,y-.057,W+.139,.058,'#796c61');
      for(const n of [-1,1]){
        jamb(x+n*W/2,deep*.5,y,deep,H,reveal);
        face(x+n*(W/2+.025),deep,y,.055,H,'#354049');
      }
      glass(x,.01,y+.008,W-.033,H-.012,'#6893b0');
    }
    // Restore the projecting masonry around the openings with aligned UVs.
    const panes=[0,...openings.flat(),1];
    for(let j=0;j<panes.length-1;j+=2){
      const l=panes[j],r=panes[j+1],x=u+w*((l+r)*.5-.5)*(flip?-1:1);
      const panel=crop(tex,flip?r:l,top,(r-l)*(flip?-1:1),bottom-top);
      face(x,deep-.006,y,w*(r-l),H,tint,panel);
    }
    const span=(v0,v1)=>face(u,deep-.006,base+height*(band+count-v1*4),w,(v1-v0)*4*height,tint,
      crop(tex,flip?1:0,v0,flip?-1:1,v1-v0));
    const from=row*.25;
    span(from,top);span(bottom,from+.25);
  }
}

// Enclosed apartment verandas break up broad residential blocks. The frame
// projects above the existing shop roof, with a recessed bank of sliding
// windows, a continuous party wall and separate returned concrete slabs.
function verandas(a,base,H,design,floors,cols,tint){
  const {face,jamb,ledge,width}=a;
  const {key,family,skin}=design;
  if(family===7||width<8.8||floors<3||key%6===1)return;
  const pitch=H/floors,n=cols*(family===2?2:3),cell=width/n;
  const count=width>26?2:1;
  const side=((key+a.side)&1)?1:-1;
  const shade=key%3===0?'#c3b69b':key%3===1?'#8a9393':'#aeb2ac';
  const depth=.64+skin*.328;
  const panel=Math.min(5.11,cell*1.16,width*.385);
  for(let index=0;index<count;index++){
    const reverse=index?-side:side;
    const centre=reverse*(width/2-cell*(width>14?1.5:.5));
    const u=Math.max(-width/2+panel*.5+.15,Math.min(width/2-panel*.5-.15,centre));
    const start=key%4===2&&floors>4?1:0,y=base+start*pitch;
    const glass=depth-.092;
    for(let j=start;j<floors;j+=4){
      const rows=Math.min(4,floors-j);
      const room=addressPane(tint.clone(),design,j+rows,11+index,false);
      face(u,glass,base+j*pitch,panel,rows*pitch,room,crop(WINDOW(7),((index+key)%3)/3,0,1/3,rows*.25));
    }
    for(const n of [-1,1]){
      const end=u+n*panel*.5;
      jamb(end,depth*.5,y,depth,H-start*pitch,n===side?'#656967':'#817f79');
      face(end,depth,y,.121,H-start*pitch,shade);
      face(u+n*panel*.176,depth-.075,y,.032,H-start*pitch,'#bcc3c4');
    }
    for(let j=start;j<=floors;j++){
      const slab=base+j*pitch;
      face(u,depth+.018,slab-.061,panel+.176,.161,shade);
      if(j===start||j===floors)ledge(u,depth*.5,slab-.059,panel+.159,depth+.036,'#454e51');
      if(j<floors&&j<5)face(u,depth+.021,slab+1.19,panel+.039,.044,'#aab2af');
    }
  }
}

function upper(a,width,base,h,style,tint,rand,brick,front,tower,design) {
  const H=h-base;
  if(H<1.9){
    a.face(0,0,base,width,H,'#adb7c1',MASONRY(brick));
    return;
  }
  const floors=Math.max(1,Math.round(H/(tower?3.8:3.25)));
  const height=H/floors;
  // Retain the original parcel module count so a curved upper corner
  // cannot consume a different random draw and replace the shops below.
  const moduleWidth=a.parcelWidth??width;
  const simpleBrick=style===2&&(brick||moduleWidth<=11);
  const tex=simpleBrick?crop(WINDOW(2),brick?.5:0,0,.5,1):WINDOW(style);
  const cols=Math.max(1,Math.round(moduleWidth/(simpleBrick?8:style>=4?11.6:tower?18:15)));
  const rows=4;
  const W=width/cols;
  for(let i=0;i<cols;i++){
    const u=(i+.5-cols*.5)*W;
    const flip=rand()>.6;
    for(let j=0;j<floors;j+=rows){
      const count=Math.min(rows,floors-j);
      const band=count===rows?0:Math.floor(rand()*(rows-count+1));
      const t=crop(tex,flip?1:0,band/rows,flip?-1:1,count/rows);
      const shade=new T.Color(tint).multiplyScalar((.84+.18*rand())*(.92+.08*j/floors));
      const bays=(ELEVATIONS[style][0].length-1)*(simpleBrick?.5:1);
      addressPane(shade,design,j+count+band,i,flip,0,W/bays,height);
      a.face(u,0,base+j*height,W,count*height,shade,t);
      if(j===0&&front&&design.near&&style!==2&&style!==7)
        windowReveal(a,u,base,W,height,style,shade,tex,band,count,flip);
    }
    if(front&&i&&(!tower||rand()<.7)){
      a.face(u-W*.5,.045,base,tower?.23:.1,H,tower?'#4a5c70':'#394450');
      a.face(u-W*.5+.045,.055,base,.025,H,tower?'#8897a2':'#646a72');
    }
  }
  if(front&&tower){
    for(const n of [-1,1]){
      a.box(n*(width/2-.28),.11,base,.36,.26,H,style===3?'#445365':'#1b3041',EDGE);
      a.face(n*(width/2-.28),.246,base,.045,H,style===3?'#9caeaf':'#507da1');
    }
  }
  articulation(a,width,base,H,design,floors,cols,front,tower,brick);
  if(front&&design.home&&!design.id)verandas(a,base,H,design,floors,cols,tint);
  highFinish(a,base,H,design,floors,cols,(ELEVATIONS[style][0].length-1)*(simpleBrick?.5:1),front,tower,a.side);
}

const TINTS=['#becbd8','#a7bac8','#b1c1d3','#b4b3bc','#acc1c4','#ccc4bb'];
const RETAIL=[0,1,2,4,5,7,12,13,14,15,22];
const KEY_SIGN={shop:23,garage:15,karaoke:5,cafe:2,clinic:13,print:16,hotel:22,club:17};
const SIGN_BY_STORE={0:23,1:10,2:12,3:15,4:4,5:2,6:15,7:11,12:7,13:0,14:16,15:10};

// Measured hinge positions and fascia heights in the shop photography.
const retailCuts={
  0:[.364,.655,.745],1:[.43,.685,.741],2:[.361,.543,.715],4:[.38,.625,.70],
  5:[.391,.582,.724],7:[.032,.957,.742],10:[.387,.658,.84],
  12:[.414,.602,.771],13:[.383,.643,.76],14:[.437,.607,.743],
  15:[.405,.562,.734],22:[.334,.687,.866]
};
function retail(a,u,length,H,rand,tower,last,street=true){
  if(length<.01)return last;
  const {face,jamb,ledge}=a;
  const n=a.merchants?.length??Math.max(1,Math.round(length/(tower?9:7.5))),w=length/n;
  for(let i=0;i<n;i++){
    const x=u+(i+.5-n/2)*w;
    let tile=RETAIL[Math.floor(rand()*RETAIL.length)];
    if(tile===last)tile=RETAIL[(RETAIL.indexOf(tile)+3)%RETAIL.length];
    if(tower&&rand()<.54)tile=rand()<.5?10:22;
    if(a.merchants)tile=a.merchants[i];
    const warm=[2,5,12,13,14,22].includes(tile);
    const tint=tile===7?'#b1b1b8':warm?'#fff5e9':'#e6f2f6',tex=BAY(tile);
    const key=(Math.imul(a.address,457)+Math.imul(i+1,7369)+Math.round(u*654))>>>0;
    const edge=x-w/2,frame=warm?'#554237':'#414f59';
    const [lo,hi,frac]=retailCuts[tile];
    const ht=H*frac;
    if(!street||w<3.65){
      face(x,0,0,w,H,tint,tex);
    }else{
      const door=edge+(lo+hi)*w/2,doorW=w*(hi-lo),depth=tile===7?.108:tower?.47:.16+rand()*.23;
      const reach=tile===7?.19:.22+rand()*.34;
      const showroom=STOCK_FOR[tile]!==undefined&&a.depth>3.45&&w>4.48;
      if(showroom)glazedShop(a,x,w,ht,tile,false,key);
      else {
        // Doors on office lobbies and shuttered businesses sit behind the sign box.
        face(edge+lo*w/2,0,0,w*lo,ht,tint,crop(tex,0,1-frac,lo,frac));
        face(edge+(1+hi)*w/2,0,0,w*(1-hi),ht,tint,crop(tex,hi,1-frac,1-hi,frac));
        face(door,-depth,.035,doorW,ht-.035,tint,crop(tex,lo,1-frac,hi-lo,frac));
        jamb(edge+lo*w,-depth/2,.032,depth,ht-.032,frame);
        jamb(edge+hi*w,-depth/2,.032,depth,ht-.032,DARK);
        ledge(door,.07-depth/2,.067,doorW+.04,depth+.19,'#71716c',MASONRY(false));
      }
      const enamel=!a.merchants&&showroom&&alternateSign(tile,key);
      face(x,reach,ht-.015,w-.04,H-ht+.015,'#fff9f0',enamel||crop(tex,0,0,1,1-frac));
      for(const s of [-1,1]){
        jamb(x+s*(w/2-.02),reach/2,ht-.016,reach,H-ht+.016,frame);
        if(!showroom)face(door+s*(doorW/2+.025),.028,.052,.064,ht-.045,s===1?frame:'#253039');
      }
      if(!showroom&&tile!==7){
        // Threshold kick plates sit slightly proud of the glazed panels.
        face(door,-depth+.01,.078,doorW,.06,frame);
        face(door,-depth+.015,.135,doorW,.012,warm?'#887766':'#9ca8af');
      }
      ledge(x,(reach-depth)/2,ht-.014,w,reach+depth,DARK);
      face(x,reach+.006,ht-.043,w,.061,'#20272b');
      face(x,reach+.009,ht+.016,w,.014,warm?'#ad9768':'#8ca2b3');
      if(tile!==7&&rand()<.57){
        const glow=warm?'#ffe1a4':'#c6f1ff';
        ledge(x,reach-.046,ht-.021,w*.76,.057,glow);
        face(x,reach-.012,ht-.036,w*.76,.024,glow);
      }
      if(tile!==7&&rand()<.29){
        const awning=warm?'#574136':'#334d52',out=reach+.61;
        ledge(x,out/2,ht-.138,w-.08,out,awning);
        face(x,out,ht-.24,w-.08,.135,awning);
        face(x,out+.004,ht-.229,w-.08,.013,'#b8b49e');
      }
    }
    face(edge+.055,.128,0,.115,H,'#313a41');
    jamb(edge+.11,.063,0,.13,H,DARK);
    last=tile;
  }
  return last;
}

// A second, thin layer over the shop fit-out. A local cubemap supplies the
// street opposite the windows. No read from the probe while it is rendered.
export function makeShopGlass(uniforms){
  return new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`
      attribute vec3 color;
      attribute vec4 crack;
      varying vec4 damage;
      varying vec3 at,tint;
      varying vec2 pane;
      void main(){
        at=(modelMatrix*vec4(position,1.)).xyz;
        tint=color;pane=uv;damage=crack;
        gl_Position=projectionMatrix*viewMatrix*vec4(at,1.);
      }`,
    fragmentShader:`
      uniform samplerCube streetProbe;
      uniform sampler2D paneMirror,stress,lightField;
      uniform vec4 panePlane;
      uniform mat4 paneVP;
      varying vec4 damage;
      uniform vec3 probeOrigin,haze;
      uniform float mirrorPass,day,wet;
      varying vec3 at,tint;
      varying vec2 pane;
      float hashGlass(vec2 p){
        vec3 a=fract(p.xyx*vec3(.1177,.1371,.1249));
        a+=dot(a,a.zyx+33.33);
        return fract((a.x+a.y)*a.z);
      }
      void main(){
        if(mirrorPass>.5)discard;
        vec3 diff=cameraPosition-at;
        float d=length(diff);
        if(d>66.)discard;
        vec3 N=normalize(vec3(tint.r,0.,tint.b)),V=diff/d;
        if(dot(N,V)<0.)N=-N;
        vec3 tintGlass=mix(vec3(.224,.417,.439),vec3(.192,.327,.394),tint.g);
        float fresnel=pow(clamp(1.-abs(dot(N,V)),0.,1.),3.5);
        float angle=dot(at.xz,vec2(N.z,-N.x));
        vec2 grid=vec2(angle,at.y);
        vec2 dirt=vec2(0.);
        vec2 edge=min(pane,1.-pane);
        float border=min(edge.x,edge.y);
        float rim=(1.-smoothstep(.001,.011,border))*(1.-smoothstep(5.,24.,d));
        float mist=0.;
        if(d<14.){
          vec2 q=grid*vec2(107.,75.);
          float n=hashGlass(floor(q));
          vec2 v=fract(q)-.5;
          float bead=(1.-smoothstep(.025,.18,dot(v,v)))*step(.848,n);
          float closeUp=1.-smoothstep(3.,14.,d);
          float mark=hashGlass(vec2(floor(angle*23.),0.));
          // Water catches in the lower seal. Vertical runnels and glass
          // waviness move the reflected street independently of the stock.
          float wipe=(1.-smoothstep(.0,.427,at.y))+.11*mark;
          dirt=closeUp*wet*(bead*v*.086+vec2(.0017*mark,0.));
          mist=closeUp*(.17*bead*wet+.039*wipe);
          dirt+=.0056*rim*(pane-.5)+.002*(pane-.5)*sin(12.*pane.yx);
        }
        vec3 ray=reflect(-V,N);
        vec3 projected=at-probeOrigin+ray*(15./max(.51,abs(dot(ray,N))));
        projected.xz+=dirt*length(projected);
        vec3 reflected=textureLod(streetProbe,projected,.53+mist*2.2).rgb;
        // The street probe has no road or sidewalks. A downward ray sees
        // the irradiance at its ground intersection, never the sky below it.
        if(ray.y<-.012){
          float ground=(at.y-.055)/(-ray.y);
          vec2 uv=(at.xz+ground*ray.xz+vec2(2260.,1760.))/vec2(4860.,3330.);
          vec4 field=textureLod(lightField,vec2(uv.x,1.-uv.y),.6);
          vec3 paving=vec3(.038,.048,.055)*day*(.42+field.a)+.067*field.rgb*field.rgb;
          reflected=mix(reflected,paving,1.-smoothstep(6.,21.,ground));
        }
        if(panePlane.w>0.&&dot(panePlane.xy,N.xz)>.9998){
          float depth=abs(dot(at.xz,panePlane.xy)-panePlane.z);
          if(depth<.3){
            vec4 pos=paneVP*vec4(at,1.);
            vec2 uv=pos.xy/max(.01,pos.w)*.5+.5;
            uv+=dirt*vec2(.34,.68);
            vec2 border=min(uv,1.-uv);
            float cover=smoothstep(.002,.077,min(border.x,border.y))*panePlane.w;
            vec3 street=texture2D(paneMirror,uv).rgb;
            reflected=mix(reflected,street,cover*(1.-smoothstep(.19,.30,depth)));
          }
        }
        reflected/=1.+.93*reflected;
        vec3 light=reflected*(1.48+.32*fresnel)+tintGlass*(.035+.087*day+mist+.21*rim);
        float alpha=(.194+.091*day+.53*fresnel+mist+.13*rim)*(1.-smoothstep(33.,66.,d));
        if(damage.z>.0&&d<32.){
          float a=damage.w;
          vec2 uv=mat2(cos(a),-sin(a),sin(a),cos(a))*damage.xy/damage.z;
          float r=length(uv);
          float fracture=texture2D(stress,.5+uv*.5).a*(1.-smoothstep(.81,1.,r));
          float frost=1.-smoothstep(.0,.17,r);
          float cuts=min(1.,1.38*fracture+.79*frost)*(1.-smoothstep(17.,32.,d));
          light=mix(light,vec3(.54,.72,.81)*(.33+.43*day+reflected.g),cuts);
          alpha=mix(alpha,.83,cuts);
        }
        gl_FragColor=vec4(mix(light,haze,smoothstep(18.,64.,d)*.36),alpha);
        #include <colorspace_fragment>
      }`
  });
}

export function facade(batch,lot,glassBatch){
  const {x,z,w,l,h,s,e,id}=lot;
  // Per-building randomness stays stable across chunk loads and map edits.
  const seed=parcelSeed(batch.x??x,batch.z??z,w,l,h);
  const rand=rng(seed), pick=list=>list[Math.floor(rand()*list.length)];
  const poi=!!SITES[id]&&!!places[id], home=id==='home';
  const near=(batch.x-places.garage.x)**2+(batch.z-places.garage.z)**2<68**2||poi;
  const block=near&&!poi?openingBlock(batch,places):null;
  const design=architecture(seed,lot,near,block),style=design.family;
  const housing=home||(!poi&&(lot.use==='residential'||(!lot.use&&style===2&&rand()<.71)));
  const tower=h>=34||['hotel','tower','news'].includes(id);
  const brick=style===6||style===2&&(home||rand()<.79);
  const tint=home?'#dfd1c7':pick(TINTS);
  const base=Math.min(h-.35,id==='garage'?4.22:home?3.16:housing?3.24:tower?4.63:3.7+.32*rand());
  Object.assign(design,{key:(seed>>>0)%4093+1,id,home:housing,levels:Math.round((h-design.drop-base)/(tower?3.8:3.25))});
  const plan=design.plan=housing?null:officePlan(lot,design.key);
  if(plan){
    // The ground floor is never cut. This is the exposed podium roof.
    batch.flat(x,z,base+.036,w,l,'#34414b');
    if(design.drop)design.setback=Math.max(design.setback,plan.radius*.69);
  }
  const accent=poi?SITES[id][3]:pick([COOL,'#e9cd97','#48668f','#8fa8af']);
  let last=-1;
  for(let side=0;side<4;side++){
    const nx=[0,1,0,-1][side],nz=[1,0,-1,0][side];
    const a=wall(batch,x+nx*w/2,z+nz*l/2,nx,nz,glassBatch,nx?l:w,nx?w:l);
    const width=nx?l:w, front=side===(s?0:2), corner=side===(e?1:3);
    const fit=block?.[3][side];
    a.merchants=fit;a.side=side;a.address=design.key*4+side;
    const exposed=!!fit||streetSide(batch,lot,nx,nz,width,streetMap);
    const retailSide=front||!!fit||(!housing&&exposed);
    const plaza=tower&&!retailSide&&!housing&&!poi&&width>11.1&&a.depth>4.25&&acrossPlaza(batch,lot,side);
    const color=new T.Color(tint).multiplyScalar(front||exposed?1:corner?.83:.66);
    let upperWall=a;
    if(plan){
      const left=plan.cuts[(side+3)%4],right=plan.cuts[side];
      const shift=(left-right)*.5;
      if(left||right){
        upperWall=wall(batch,x+nx*w/2+nz*shift,z+nz*l/2-nx*shift,nx,nz,glassBatch,width-left-right,a.depth);
        upperWall.side=side;
        upperWall.parcelWidth=width;
      }
      if(right)cornerGlazing(a,base,h-design.drop-base,design,tower,color);
    }
    upper(upperWall,upperWall.width,base,h-design.drop,style,color,rand,brick,front||exposed||plaza,tower,design);
    if(front&&(poi||housing&&!fit)){
      const target=home?5.6:id==='garage'?7.26:tower?9.6:housing?5.9:7.6;
      const mid=width-target<1.45?width:target, leftover=(width-mid)/2;
      if(poi)entrance(a,id,mid,base);
      else {
        a.face(0,0,0,mid,base,'#dfdbd4',BAY(tower?22:brick?pick([8,23]):pick([22,8])));
        a.ledge(0,.38,base-.27,mid*.59,.78,DARK);
        a.face(0,.77,base-.32,mid*.59,.105,EDGE);
        a.face(0,.773,base-.29,mid*.52,.024,WARM);
      }
      for(const n of [-1,1]){
        const u=n*(mid+leftover)/2;
        if(id==='garage'&&leftover>5.4)garageWing(a,u,leftover,base,n);
        else if(home&&leftover>3.98)villaWing(a,u,leftover,base,n);
        else if(leftover>4.8&&!housing&&!['garage','hotel','tower','news','vault'].includes(id)){
          last=retail(a,u,leftover,base,rand,tower,last);
        } else service(a,u,leftover,base,brick,rand,false);
      }
    } else if(retailSide){
      last=retail(a,0,width,base,rand,tower,last,exposed);
    } else if(plaza){
      podium(a,base,design,side);
    } else {
      service(a,0,width,base,brick,rand,!corner||rand()<.6);
    }
    const units=lot.utilities?.[side];
    if(units)for(const unit of units)utilities(a,...unit);
    // Recess shadow and drip edge separate the shop fronts from upper floors.
    a.face(0,.026,base-.04,width,.17,DARK);
    if(retailSide||front){
      a.ledge(0,.119,base+.1,width,.25,'#373e4a');
      a.face(0,.24,base+.035,width,.095,tower?accent:'#48525b');
    }
    let business;
    if(exposed&&!poi&&(!housing||fit)&&upperWall.width>=6.8&&h-design.drop-base>3.12){
      const point=upperWall.worldPoint(0,9);
      const r=streetMap.snapRoad(point);
      const alignment=Math.abs(Math.cos(r.yaw)*point.nx-Math.sin(r.yaw)*point.nz);
      business=businessFace(upperWall,base,h-design.drop,lot,side,design,fit,{name:r.name,width:r.width,alignment});
    }
    if(!business&&exposed&&h-design.drop-base>2.91&&!poi&&upperWall.width>7.58){
      const business=block?block[4]:(front&&!housing&&design.pattern>.771?Math.floor(design.skin*6):-1);
      if(!fit&&!housing&&upperWall.width>10.55&&(design.key+side)%5===0){
        tenantRail(upperWall,base,design.key+side);
      }else if(business>=0&&(fit||front))upperSign(upperWall,base,business,e?-1:1);
    }
    if(exposed&&(!housing||fit)&&h>=7.7&&(!tower||poi)&&(fit||rand()<(poi?1:.72))){
      const len=Math.min(h-base-.48,2.4+rand()*1.32);
      const sign=KEY_SIGN[id]??SIGN_BY_STORE[fit?.[0]??last]??Math.floor(rand()*SHOPS.length);
      const clear=business!=='display'&&business!=='pylon';
      if(clear&&(!poi||id in KEY_SIGN))blade(upperWall,(e?1:-1)*(upperWall.width/2-.52),base+.26,len,sign);
      if(!poi&&width>=22&&rand()<.62){
        const extra=Math.floor(rand()*SHOPS.length);
        if(clear)blade(upperWall,(e?-1:1)*(upperWall.width/2-.85),base+.51,len*.93,extra);
      }
    }
    if(tower&&(front||corner)&&!design.drop){
      upperWall.face(0,.11,h-.34,upperWall.width,.17,accent);
      if(style===0&&rand()<.57)upperWall.face(0,.09,h-1.13,upperWall.width,.08,'#58758e');
    }
  }
  roofLevel(batch,w,l,h,design,tint);
  roofPlant(batch,x,z,w-2*design.setback,l-2*design.setback*(.58+.44*design.pattern),h,design,tower,rand,DETAIL(1));
}
