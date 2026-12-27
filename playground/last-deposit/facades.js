import * as T from 'three';
import {places,rng} from './map.js';

// One 2048² atlas for all the city's opaque geometry. Batch expects design pixels.
// Its untextured white swatch (3,1028) and the southeast pavement stay fixed.
const WINDOW = i => [2+(i%2)*416, 2+(i>>1)*416, 412,412];
const BAY = i => [834+(i%4)*304, 2+Math.floor(i/4)*170, 300,166];
const MASONRY = brick => [brick?2:418,834,412,188];
const BLADE = i => [2+(i%12)*85,1058+Math.floor(i/12)*224,81,220];
const PLAQUE = i => [2+(i%4)*256,1642+Math.floor(i/4)*80,252,76];
const DETAIL = i => [2+i*128,1506,124,130];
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

function drawSigns(c) {
  c.textAlign='center';c.textBaseline='middle';
  SHOPS.forEach((word,i)=>{
    const [x,y,w,h]=BLADE(i), [bg,fg]=STYLES[i%8];
    c.fillStyle=bg;c.fillRect(x-2,y-2,w+4,h+4);
    c.fillStyle=fg;
    if(i%3===0){c.strokeStyle=fg;c.lineWidth=2;c.strokeRect(x+5,y+6,w-10,h-12);}
    else {c.fillRect(x+14,y+11,w-28,4);c.fillRect(x+14,y+h-15,w-28,4);}
    c.font='900 52px sans-serif';
    const gap=word.length>2?57:71;
    Array.from(word).forEach((s,j)=>c.fillText(s,x+w/2,y+h/2+(j-(word.length-1)/2)*gap,64));
  });
  Object.values(places).forEach((p,i)=>{
    const [x,y,w,h]=p.rect=PLAQUE(i);
    const [,bg,fg,accent]=SITES[p.id]||[0,'#123345','#fdf4db',COOL];
    c.fillStyle=bg;c.fillRect(x-2,y-2,w+4,h+4);
    c.fillStyle=accent;c.fillRect(x+8,y+7,3,h-14);c.fillRect(x+w-11,y+7,3,h-14);
    c.fillStyle=fg;c.font='900 32px sans-serif';c.fillText(p.kr,x+w/2,y+26,w-35);
    c.font='bold 16px sans-serif';c.fillText(p.id==='home'?'HANBIT VILLA':p.name.toUpperCase(),x+w/2,y+56,w-32);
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
    const [x,y,w,h]=DETAIL(i);
    fill(x-2,y-2,w+4,h+4,'#192029');c.save();c.translate(x,y);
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

export function makeAtlas(windows,shops,paving){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=2048;
  const c=canvas.getContext('2d',{alpha:false});c.imageSmoothingQuality='high';
  c.fillStyle='#fff';c.fillRect(0,0,2048,2048);
  c.drawImage(windows,0,0,832,832);c.drawImage(paving,1024,1024,1024,1024);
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
  drawSigns(c);drawDetails(c);
  const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
  sheets.forEach((sheet,i)=>{
    if(!sheet.complete)sheet.addEventListener('load',()=>{
      paint(sheet,8*(i+1));texture.needsUpdate=true;
    },{once:true});
  });
  return texture;
}

// Local coordinates of a wall. u runs left to right when viewed from the
// street, v points out into it. No additional meshes, lights or materials.
function wall(batch,x,z,nx,nz) {
  const ax=nz,az=-nx, X=(u,v)=>x+u*ax+v*nx, Z=(u,v)=>z+u*az+v*nz;
  const face=(u,v,y,w,h,col,tex)=>batch.face(X(u,v),Z(u,v),y,w,h,ax,az,col,tex);
  const jamb=(u,v,y,d,h,col,tex)=>batch.face(X(u,v),Z(u,v),y,d,h,nx,nz,col,tex);
  const ledge=(u,v,y,w,d,col,tex)=>batch.flat(X(u,v),Z(u,v),y,nx?d:w,nx?w:d,col,tex);
  const box=(u,v,y,w,d,h,col,top)=>batch.box(X(u,v),y,Z(u,v),nx?d:w,h,nx?w:d,col,top);
  return {face,jamb,ledge,box};
}

// The split is measured in the source image, so photographed trim stays
// continuous across a real recessed entrance. Recenter each doorway on u=0.
const OPENING={
  0:[.448,.145,.73],3:[.627,.536,.73],5:[.486,.19,.72],8:[.543,.33,.75],
  9:[.516,.266,.86],10:[.534,.31,.83],11:[.519,.298,.754],16:[.5,.35,.844],
  17:[.505,.158,.734],18:[.5,.27,.71],19:[.5,.404,.796],
  20:[.5,.287,.758],21:[.515,.208,.743],
};
function entrance(a,id,width,H) {
  const {face,jamb,ledge,box}=a;
  const [tile,,fg,glow]=SITES[id], home=id==='home', garage=id==='garage';
  const [mid,span,ratio]=OPENING[tile], half=Math.min(mid,1-mid), start=mid-half;
  const tex=BAY(tile), doorW=width*span/(2*half), sideW=(width-doorW)/2, doorH=H*ratio;
  const inset=garage?.56:home?.39:.28;
  const trim=home?'#877662':garage?'#43515d':id==='hotel'?'#957555':'#424750';
  for(const n of [-1,1]){
    const u=n*(doorW+sideW)/2;
    face(u,0,0,sideW,H,'#fff',crop(tex,n<0?start:mid+span/2,0,half-span/2,1));
    jamb(n*doorW*.5,-inset/2,0,inset,doorH,n<0?trim:'#272e38');
    box(n*(doorW*.5+.027),.018,0,.053,.074,doorH,trim);
  }
  face(0,-inset,0,doorW,doorH,'#fffbf4',crop(tex,mid-span/2,1-ratio,span,ratio));
  face(0,0,doorH,doorW,H-doorH,'#fff',crop(tex,mid-span/2,0,span,1-ratio));
  ledge(0,-inset/2,doorH,doorW,inset,DARK);
  ledge(0,.12-inset/2,.035,doorW+.045,inset+.27,'#99948b');
  ledge(0,-.025,.043,doorW,.045,fg);
  if(home||id==='vault'||id==='club'){
    face(doorW/2+.19,.049,1.17,.148,.265,'#fff',DETAIL(3));
    if(home) face(-doorW/2-.29,.048,1.53,.37,.3,'#fff',DETAIL(2));
  }
  if(garage){
    for(const n of [-1,1])face(n*(doorW/2+.11),.064,.14,.17,1.16,'#f2ecdc',DETAIL(6));
  }
  // Deep marquee with lit soffit. A short residential canopy leaves the
  // granite and lamp visible, and the shop name replaces the image's fascia.
  const canopyW=home?Math.max(doorW+.85,3.1):width+.13;
  const reach=home?.77:garage?.83:id==='hotel'?2.03:1.13;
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
  const w=.84+len*.088, d=.18;
  a.box(u,w/2+.09,y-.05,d,w,len+.1,DARK,EDGE);
  // Each side is its own face so lettering reads correctly on both approaches.
  const tex=BLADE(label);
  a.jamb(u-d/2-.006,w/2+.09,y,w-.046,len,'#fff',tex);
  a.jamb(u+d/2+.006,w/2+.09,y,w-.046,len,'#fff',crop(tex,1,0,-1,1));
}

// Side and rear elevations get loading doors and services instead of a
// continuous ring of lit shops. All repeated features are measured in metres.
function service(a,u,width,H,brick,rand,allowDoor) {
  if(width<.005)return;
  const n=Math.max(1,Math.round(width/7.5));
  for(let i=0;i<n;i++){
    const w=width/n, pos=u+(i+.5-n/2)*w;
    a.face(pos,0,0,w,H,brick?'#b5b5c8':'#899caf',MASONRY(brick));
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

function upper(a,width,base,h,style,tint,rand,brick,front,tower) {
  const H=h-base;
  if(H<1.9){
    a.face(0,0,base,width,H,'#adb7c1',MASONRY(brick));
    return;
  }
  const floors=Math.max(1,Math.round(H/(tower?3.8:3.25)));
  const height=H/floors;
  const simpleBrick=style===2&&(brick||width<=11);
  const tex=simpleBrick?crop(WINDOW(2),brick?.51:.007,0,.478,1):WINDOW(style);
  const cols=Math.max(1,Math.round(width/(simpleBrick?8:tower?18:15)));
  const rows=(style===1||style===2||style===3)?4:5;
  const W=width/cols;
  for(let i=0;i<cols;i++){
    const u=(i+.5-cols*.5)*W;
    const flip=rand()>.6;
    for(let j=0;j<floors;j+=rows){
      const count=Math.min(rows,floors-j);
      const band=count===rows?0:Math.floor(rand()*(rows-count+1));
      const t=crop(tex,flip?1:0,band/rows,flip?-1:1,count/rows);
      const shade=new T.Color(tint).multiplyScalar((.84+.18*rand())*(.92+.08*j/floors));
      a.face(u,0,base+j*height,W,count*height,shade,t);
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
  } else if(front&&brick&&H>2.7) {
    // Shallow projecting stone sills and slim rainwater pipe.
    for(let j=0;j<floors;j++){
      const y=base+(j+.034)*height;
      a.ledge(0,.084,y,width,.17,'#6a6c6f');
      a.face(0,.17,y-.085,width,.089,'#393c43');
    }
    a.box(-width/2+.18,.055,base,.095,.119,H,'#535660');
  }
}

const TINTS=['#becbd8','#a7bac8','#b1c1d3','#b4b3bc','#acc1c4','#ccc4bb'];
const RETAIL=[1,2,4,7,12,13,14,15];
const KEY_SIGN={shop:23,garage:15,karaoke:5,cafe:2,clinic:13,print:16,hotel:22,club:17};
const SIGN_BY_STORE={0:23,1:10,2:12,3:15,4:4,5:2,6:15,7:11,12:7,13:0,14:16,15:10};

function retail(a,u,length,H,rand,tower,last) {
  if(length<.01)return last;
  const n=Math.max(1,Math.round(length/(tower?9:7.5)));
  const w=length/n;
  for(let i=0;i<n;i++){
    const x=u+(i+.5-n/2)*w;
    let tile=RETAIL[Math.floor(rand()*RETAIL.length)];
    if(tile===last)tile=RETAIL[(RETAIL.indexOf(tile)+3)%RETAIL.length];
    if(tower&&rand()<.56)tile=rand()<.5?10:22;
    const tint=tile===7?'#8c98a3':rand()>.45?'#fffaef':'#d9edff';
    a.face(x,0,0,w,H,tint,BAY(tile));
    const edge=x-w/2+.06;
    a.face(edge,.15,0,.15,H,EDGE);a.jamb(edge+.075,.075,0,.15,H,DARK);
    if(rand()<.37&&tile!==9&&tile!==10&&tile!==7){
      const y=H*.738;
      a.ledge(x,.315,y,w,.64,DARK);
      a.face(x,.64,y-.115,w,.136,tile===5||tile===14?'#375345':'#68372e');
      a.face(x,.644,y-.1,w,.018,WARM);
    }
    last=tile;
  }
  return last;
}

function crown(b,x,z,w,l,h,rand,tower,style) {
  const fascia=tower?'#263947':'#26313c';
  b.box(x,h,z,w+.16,tower?.77:.32,l+.16,fascia,'#39434d');
  const y=h+(tower?.77:.32);
  if(tower){
    const ww=w*(.52+rand()*.28),ll=l*(.47+rand()*.34),H=1.7+rand()*4.2;
    b.box(x,y,z,ww,H,ll,style===3?'#334656':'#263443','#53616e');
    b.box(x-ww*.14,y+H,z+ll*.07,ww*.52,.7+rand()*1.3,ll*.66,'#192a37','#475664');
    if(rand()>.3){
      const pole=3+rand()*5;
      b.box(x,y+H+.8,z,.19,pole,.19,'#43505e');
      b.box(x,y+H+.8+pole,z,.26,.23,.26,'#f14333','#ff965f');
    }
  } else if(rand()<.73) {
    // Rooftop stair housing or equipment enclosure, kept within the lot.
    const wx=Math.min(w*.34,4.25),lz=Math.min(l*.38,4.8);
    const X=x+w*(rand()-.5)*.4,Z=z+l*(rand()-.5)*.39;
    b.box(X,y,Z,wx,2.16,lz,'#414852','#555d65');
    b.face(X,Z+lz/2+.018,y+.23,wx*.76,1.52,1,0,'#9aabb4',DETAIL(1));
    if(rand()>.49)b.box(X,y+2.16,Z,wx+.19,.15,lz+.19,'#242e38','#727779');
  }
}

export function facade(batch,lot){
  const {x,z,w,l,h,s,e,id}=lot;
  // Per-building randomness stays stable across chunk loads and map edits.
  const seed=Math.imul(Math.round(x*17+w*991),73856093)^Math.imul(Math.round(z*17+l*563),19349663)^Math.round(h*113);
  const rand=rng(seed), pick=list=>list[Math.floor(rand()*list.length)];
  const poi=!!SITES[id]&&!!places[id], home=id==='home';
  const style=home?2:(lot.style??(h>36?0:1))&3;
  const housing=home||(!poi&&(lot.use==='residential'||(!lot.use&&style===2&&rand()<.71)));
  const tower=h>=34||['hotel','tower','news'].includes(id);
  const brick=style===2&&(home||rand()<.79);
  const tint=home?'#dfd1c7':pick(TINTS);
  const base=Math.min(h-.35,home?3.16:housing?3.24:tower?4.63:3.7+.32*rand());
  const accent=poi?SITES[id][3]:pick([COOL,'#e9cd97','#48668f','#8fa8af']);
  let last=-1;
  for(let side=0;side<4;side++){
    const nx=[0,1,0,-1][side],nz=[1,0,-1,0][side];
    const a=wall(batch,x+nx*w/2,z+nz*l/2,nx,nz);
    const width=nx?l:w, front=side===(s?0:2), corner=side===(e?1:3);
    const retailSide=front||(!housing&&corner&&rand()<.48);
    const color=new T.Color(tint).multiplyScalar(front?1:corner?.83:.66);
    upper(a,width,base,h,style,color,rand,brick,front,tower);
    if(front&&(poi||housing)){
      const target=home?5.6:id==='garage'?7.55:tower?9.6:housing?5.9:7.6;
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
        if(leftover>4.8&&!housing&&!['garage','hotel','tower','news','vault'].includes(id)){
          last=retail(a,u,leftover,base,rand,tower,last);
        } else service(a,u,leftover,base,brick,rand,false);
      }
    } else if(retailSide){
      last=retail(a,0,width,base,rand,tower,last);
    } else {
      service(a,0,width,base,brick,rand,!corner||rand()<.6);
    }
    // Recess shadow and drip edge separate the shop fronts from upper floors.
    a.face(0,.026,base-.04,width,.17,DARK);
    if(retailSide||front){
      a.ledge(0,.119,base+.1,width,.25,'#373e4a');
      a.face(0,.24,base+.035,width,.095,tower?accent:'#48525b');
    }
    if(front&&!housing&&h>=7.7&&(!tower||poi)&&rand()<(poi?1:.72)){
      const len=Math.min(h-base-.48,2.4+rand()*1.32);
      const sign=KEY_SIGN[id]??SIGN_BY_STORE[last]??Math.floor(rand()*SHOPS.length);
      if(!poi||id in KEY_SIGN)blade(a,(e?1:-1)*(width/2-.52),base+.26,len,sign);
      if(!poi&&width>=22&&rand()<.62)blade(a,(e?-1:1)*(width/2-.85),base+.51,len*.93,Math.floor(rand()*SHOPS.length));
    }
    if(tower&&(front||corner)){
      a.face(0,.11,h-.34,width,.17,accent);
      if(style===0&&rand()<.57)a.face(0,.09,h-1.13,width,.08,'#58758e');
    }
  }
  crown(batch,x,z,w,l,h,rand,tower,style);
}
