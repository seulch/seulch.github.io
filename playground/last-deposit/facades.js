import * as T from 'three';
import {places,rng,road} from './map.js';

// One atlas for the city's opaque geometry. Batch uses 2048² design pixels.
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
  Object.values(places).forEach((p,i)=>{
    const rect=p.rect=PLAQUE(i);
    const [,bg,fg,accent]=SITES[p.id]||[0,'#123345','#fdf4db',COOL];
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
    const [x,y,w,h]=DETAIL(i);
    fill(x-2,y-2,w+4,h+4,'#192029');c.save();c.translate(x,y);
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

const surfaceSheets=typeof Image==='undefined'?[]:['workshop','utility'].map(name=>{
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
    for(const n of [-1,1]){
      box(center+n*(opening/2+.064),.087,.05,.118,.191,H-.56,'#35444c',EDGE);
      face(center+n*(opening/2+.064),.195,.14,.116,.79,'#dcd2b6',DETAIL(6));
    }
    utilities(a,center-opening/2-.98,.44);
    // Rainwater downpipe and the standoff rings.
    box(center+opening/2+.46,.1,.052,.093,.111,H+2.5,'#65747a');
    for(const y of [.53,1.91,3.26,4.98])box(center+opening/2+.46,.104,y,.135,.128,.058,'#929995');
  }else{
    const w=opening*.81;
    face(center,.023,.06,w,H*.72,'#9faeb7',crop(BAY(3),.597,.05,.398,.788));
    for(let j=0;j<6;j++)face(center+w*(j/5-.5),.104,.045,.067,H*.74,'#30363a');
    for(const y of [1.2,H*.72])box(center,.066,y,w+.13,.115,.089,'#394046',EDGE);
    face(center,.11,.07,w,1.09,'#6a7272',crop(DETAIL(4),.056,.13,.886,.32));
    ledge(center,.3,H*.74,w+.31,.6,EDGE);
    face(center,.58,H*.74-.11,w+.32,.127,'#384750');
    utilities(a,center+w/2+1.13,.41);
  }
}

// Hanbit Villa's gas and water meters flank a ground-floor unit. The stone
// plinth and return piers cover the change in bond at the entrance.
function villaWing(a,u,width,H,s){
  const {face,box,ledge}=a;
  face(u,0,.02,width,H-.02,'#c8b4c4',MASONRY(true));
  face(u,.033,.035,width,.574,'#927f87',crop(MASONRY(false),0,.498,1,.295));
  box(u,.073,.581,width,.116,.064,'#62545b','#908790');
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
    utilities(a,u-.644,.343,-1);
    const lid=u+.75;
    const inlet=lid-.17;
    box(inlet,.114,.61,.056,.054,2.48,'#a17839','#d5a467');
    for(const y of [.78,1.31,1.93,2.39])box(inlet,.114,y,.104,.091,.074,'#846632','#b5925e');
    box(lid+.013,.111,1.774,.402,.072,.061,'#99743f','#cb9c69');
    box(lid+.191,.111,1.46,.061,.072,.315,'#a87845');
    box(lid+.22,.121,1.249,.31,.201,.274,'#837870','#988578');
    face(lid+.22,.226,1.264,.29,.235,'#e5d6be',crop(DETAIL(5),.801,.298,.105,.106));
    box(lid-.027,.14,2.431,1.422,.31,.067,'#444749',EDGE);
    ledge(lid-.027,.14,2.425,1.399,.28,'#222129');
  }else{
    const w=Math.min(2.68,width*.571),wh=1.492,mid=u-.064,y=1.163;
    face(mid,.021,y,w,wh,'#9fa4ae',crop(WINDOW(2),.528,.051,.407,.159));
    for(const n of [-1,1])box(mid+n*w*.5,.076,y-.034,.083,.13,wh+.083,'#2c2b31',EDGE);
    box(mid,.118,y-.091,w+.23,.288,.104,'#4d5057','#7f8382');
    box(mid,.125,y+wh,w+.221,.278,.083,'#483940','#6c6763');
    for(let j=0;j<10;j++)face(mid+(j/9-.5)*(w-.134),.156,y,.025,wh,'#2b3134');
    for(const h of [.26,1.23])box(mid,.143,y+h,w+.102,.043,.038,'#172127','#6d695e');
    // A compact gas meter and line continue past the kitchen window.
    const valve=mid-w/2-.422;
    box(valve,.082,.137,.054,.055,2.932,'#ac8252','#d2ba8d');
    for(const y of [.68,1.874,2.857])box(valve,.081,y,.085,.094,.06,'#806646','#c4a16c');
    box(valve+.031,.142,1.351,.232,.156,.252,'#746253','#b09f8f');
    face(valve+.031,.226,1.384,.208,.205,'#d5cec0',crop(DETAIL(5),.79,.301,.133,.124));
  }
}

function streetSide(batch,lot,nx,nz,width){
  // OSM footprints have arbitrary winding. Resolve which faces actually
  // meet a road before deciding where to fit a shop window or a service bay.
  const c=lot.c??Math.cos(lot.yaw),s=lot.sn??Math.sin(lot.yaw);
  const dx=nx*c+nz*s,dz=nz*c-nx*s;
  const x=batch.x??lot.x,z=batch.z??lot.z,r=(nx?lot.w:lot.l)/2;
  const check=(d,a)=>road({x:x+dx*(r+d)+a*dz,z:z+dz*(r+d)-a*dx});
  return check(3.25,0)||check(6.4,0)||check(10,0)||
    (width>17&&(check(5.3,width*.31)||check(5.3,-width*.31)));
}

function entrance(a,id,width,H) {
  if(id==='garage')return workshop(a,width,H);
  const {face,jamb,ledge,box}=a;
  const [tile,,fg,glow]=SITES[id], home=id==='home';
  const [mid,span,ratio]=OPENING[tile], half=Math.min(mid,1-mid), start=mid-half;
  const tex=BAY(tile), doorW=width*span/(2*half), sideW=(width-doorW)/2, doorH=H*ratio;
  const inset=home?.39:.28;
  const trim=home?'#877662':id==='hotel'?'#957555':'#424750';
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
  const n=Math.max(1,Math.round(length/(tower?9:7.5))),w=length/n;
  for(let i=0;i<n;i++){
    const x=u+(i+.5-n/2)*w;
    let tile=RETAIL[Math.floor(rand()*RETAIL.length)];
    if(tile===last)tile=RETAIL[(RETAIL.indexOf(tile)+3)%RETAIL.length];
    if(tower&&rand()<.54)tile=rand()<.5?10:22;
    const warm=[2,5,12,13,14,22].includes(tile);
    const tint=tile===7?'#b1b1b8':warm?'#fff5e9':'#e6f2f6',tex=BAY(tile);
    const edge=x-w/2,frame=warm?'#554237':'#414f59';
    const [lo,hi,frac]=retailCuts[tile];
    const ht=H*frac;
    if(!street||w<3.65){
      face(x,0,0,w,H,tint,tex);
    }else{
      const door=edge+(lo+hi)*w/2,doorW=w*(hi-lo),depth=tile===7?.108:tower?.47:.16+rand()*.23;
      const reach=tile===7?.19:.22+rand()*.34;
      // Glass, jamb returns and a deep recessed door sit behind the sign box.
      face(edge+lo*w/2,0,0,w*lo,ht,tint,crop(tex,0,1-frac,lo,frac));
      face(edge+(1+hi)*w/2,0,0,w*(1-hi),ht,tint,crop(tex,hi,1-frac,1-hi,frac));
      face(door,-depth,.035,doorW,ht-.035,tint,crop(tex,lo,1-frac,hi-lo,frac));
      jamb(edge+lo*w,-depth/2,.032,depth,ht-.032,frame);
      jamb(edge+hi*w,-depth/2,.032,depth,ht-.032,DARK);
      ledge(door,.07-depth/2,.067,doorW+.04,depth+.19,'#71716c',MASONRY(false));
      face(x,reach,ht-.015,w-.04,H-ht+.015,'#fff9f0',crop(tex,0,0,1,1-frac));
      for(const s of [-1,1]){
        jamb(x+s*(w/2-.02),reach/2,ht-.016,reach,H-ht+.016,frame);
        face(door+s*(doorW/2+.025),.028,.052,.064,ht-.045,s===1?frame:'#253039');
      }
      if(tile!==7){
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
  const seed=Math.imul(Math.round((batch.x??x)*17+w*991),73856093)^Math.imul(Math.round((batch.z??z)*17+l*563),19349663)^Math.round(h*113);
  const rand=rng(seed), pick=list=>list[Math.floor(rand()*list.length)];
  const poi=!!SITES[id]&&!!places[id], home=id==='home';
  const style=home||id==='garage'?2:(lot.style??(h>36?0:1))&3;
  const housing=home||(!poi&&(lot.use==='residential'||(!lot.use&&style===2&&rand()<.71)));
  const tower=h>=34||['hotel','tower','news'].includes(id);
  const brick=style===2&&(home||rand()<.79);
  const tint=home?'#dfd1c7':pick(TINTS);
  const base=Math.min(h-.35,id==='garage'?4.22:home?3.16:housing?3.24:tower?4.63:3.7+.32*rand());
  const accent=poi?SITES[id][3]:pick([COOL,'#e9cd97','#48668f','#8fa8af']);
  let last=-1;
  for(let side=0;side<4;side++){
    const nx=[0,1,0,-1][side],nz=[1,0,-1,0][side];
    const a=wall(batch,x+nx*w/2,z+nz*l/2,nx,nz);
    const width=nx?l:w, front=side===(s?0:2), corner=side===(e?1:3);
    const exposed=streetSide(batch,lot,nx,nz,width);
    const retailSide=front||(!housing&&exposed);
    const color=new T.Color(tint).multiplyScalar(front||exposed?1:corner?.83:.66);
    upper(a,width,base,h,style,color,rand,brick,front||exposed,tower);
    if(front&&(poi||housing)){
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
    } else {
      service(a,0,width,base,brick,rand,!corner||rand()<.6);
      if(exposed&&width>5.1)utilities(a,width*.5-1.03,.45);
    }
    // Recess shadow and drip edge separate the shop fronts from upper floors.
    a.face(0,.026,base-.04,width,.17,DARK);
    if(retailSide||front){
      a.ledge(0,.119,base+.1,width,.25,'#373e4a');
      a.face(0,.24,base+.035,width,.095,tower?accent:'#48525b');
    }
    if(exposed&&!housing&&h>=7.7&&(!tower||poi)&&rand()<(poi?1:.72)){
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
