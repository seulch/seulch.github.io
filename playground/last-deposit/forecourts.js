import {collider,bodyHit} from './collision.js';

// Plan once on the complete city, before any sector streams in. Rendering,
// pedestrians, vehicle impacts and old-save recovery use the same footprints.
// Local +Z always looks towards the shop's customers on the pavement.
export function planForecourts(world,plan,size){
  const {roads,streetSamples,solids,offset,places,limits,inWater,road,rng}=world;
  // Place a buffer around entire oriented edges. Only checking four corners
  // misses thin objects, narrow roads and oblique junctions in this district.
  const cells=new Map(),key=(i,j)=>i*4096+j;
  const cell=x=>Math.floor(x/23);
  function reserve(p,gap){
    const b=p.r?collider({...p,r:p.r+gap}):collider({...p,w:p.w+gap*2,l:p.l+gap*2});
    // Every new item fits a 4.25 m circle, including the long seating beds.
    for(let i=cell(p.x-b.dx-4.25);i<=cell(p.x+b.dx+4.25);i++)
      for(let j=cell(p.z-b.dz-4.25);j<=cell(p.z+b.dz+4.25);j++){
        const k=key(i,j);
        if(!cells.has(k))cells.set(k,[]);
        cells.get(k).push(b);
      }
  }
  for(const {a,b,width,len,yaw} of roads){
    reserve({x:(a.x+b.x)*.5,z:(a.z+b.z)*.5,w:width,l:len+width,yaw},3.38);
  }
  for(const p of solids)reserve(p,p.special?5.4:3.28);
  for(const p of plan.obstacles)reserve(p,p.kind==='tree'?3.2:2.12);
  for(const p of Object.values(places)){
    reserve({x:p.x,z:p.z,r:19},0);
    reserve({x:p.parking.x,z:p.parking.z,r:13.5},0);
  }
  function put(q){
    const {x,z,w,l,yaw}=q;
    if(x<limits.x1+6||x>limits.x2-6||z<limits.z1+6||z>limits.z2-6)return false;
    const tile=plan.sectors.get(Math.floor(x/size)*1000+Math.floor(z/size));
    if(!tile)return false;
    const bounds=collider(q);
    if(cells.get(key(cell(x),cell(z)))?.some(p=>bodyHit(bounds,p)))return false;
    for(const u of [-w*.5,0,w*.5])for(const v of [-l*.5,0,l*.5]){
      const pt=offset(q,yaw,v,u);
      if(inWater(pt.x,pt.z))return false;
    }
    (tile.courts??=[]).push(q);
    plan.obstacles.push(q);
    reserve(q,q.kind==='kiosk'?7.9:q.kind==='planter'?5.1:3.23);
    if(q.treeHeight){
      const tree={...offset(q,yaw,0,q.treeOffset),h:q.treeHeight,variant:q.finish%2,bed:.456};
      tile.trees.push(tree);
      plan.obstacles.push({...tree,kind:'tree',r:Math.min(.32,tree.h*.029)});
    }
    return true;
  }

  // Work from outward verges, not medians. Front and rear rows have
  // independent setbacks and clear gaps large enough for through walks.
  for(let i=0;i<streetSamples.length;i++){
    const p=streetSamples[i];
    if(p.width<7||!p.name||p.kind==='motorway'||p.kind==='trunk')continue;
    const major=p.kind==='primary'||p.kind==='secondary';
    const rand=rng(Math.imul(131071,i+17)^0x4568a89d);
    if(!major&&rand()>.215)continue;
    for(const s of p.oneway?[-1]:[-1,1]){
      const yaw=p.yaw-s*Math.PI/2;
      const position=(u,v)=>({...offset(p,p.yaw,u,s*(p.width*.5+v)),yaw});
      const blocked=v=>{
        const a=position(0,v);
        return road(a)||world.inside(a.x,a.z,.65);
      };
      if(blocked(4))continue;
      function bed(u,v,turn,large){
        const q=position(u,v),finish=Math.floor(rand()*6);
        const w=large?6.37+rand()*1.38:4.38+rand()*.98;
        const l=large?2.32:1.77;
        const treeHeight=large||rand()>.21?5.3+rand()*(large?4.38:2.4):0;
        const treeOffset=(finish%2?1:-1)*w*.205;
        return put({...q,yaw:yaw+turn,w,l,h:.539,kind:'planter',finish,treeHeight,treeOffset});
      }
      const drift=(rand()-.5)*8;
      const ok=bed(drift,5.24+rand()*2.23,0,false);
      if(!major||blocked(9.8))continue;
      if(rand()<.32){
        const sign=position(drift+(rand()<.5?-1:1)*9.18,4.36+rand());
        put({...sign,w:1.16,l:.286,h:2.48,kind:'directory'});
      }
      if(blocked(15))continue;
      const hand=rand()>.5?1:-1,off=hand*(5.4+rand()*4.3);
      if(rand()<.32){
        const q=position(off,12.43+rand()*3.69);
        put({...q,w:4.68,l:2.93,h:3.28,kind:'kiosk',finish:Math.floor(rand()*3)});
      }else if(!ok||rand()>.37)bed(off,13.1+rand()*3.98,Math.PI*.5,true);
      if(!blocked(21)&&!blocked(26)){
        bed(-off,19.7+rand()*6.39,rand()<.46?Math.PI*.5:0,true);
        if(rand()>.38)bed(off,28.9+rand()*4.28,0,true);
      }
    }
  }
}


// The last strip of the projecting-sign row holds a map, three shop names
// and café menu boards. Reuse the existing illuminated sign material.
const GUIDE=[891,1059,128,204];
const FASCIA=i=>[891,1268+43*i,128,39];
const MENU=i=>[891+65*i,1398,62,96];
const LIGHT=[892,1497,126,5];
const LETTERING='"Apple SD Gothic Neo","Malgun Gothic","Noto Sans CJK KR",sans-serif';
export function drawForecourtSigns(c,world){
  const box=(x,y,w,h,t)=>{c.fillStyle=t;c.fillRect(x,y,w,h);};
  const text=(s,x,y,n,w,col,weight=800)=>{
    c.font=weight+' '+n+'px '+LETTERING;c.fillStyle=col;c.fillText(s,x,y,w);
  };
  function plate(rect,base,fn){
    const [x,y,w,h]=rect;
    c.save();c.translate(x,y);c.textAlign='center';c.textBaseline='middle';
    box(-1,-1,w+2,h+2,base);c.beginPath();c.rect(0,0,w,h);c.clip();
    fn(w,h);c.restore();
  }
  const paper='#e4dfc9',ink='#152a35';
  plate(GUIDE,ink,(w,h)=>{
    text('강남구',w*.28,18,19,53,paper);
    text('GANGNAM',w*.74,17,11,57,'#a2dfdb');
    box(6,33,w-12,139,'#536a76');
    c.save();c.beginPath();c.rect(6,33,w-12,139);c.clip();
    // The same projected OSM streets and green spaces as the player map.
    // Emphasize the stations on Line 2 along the Teheran-ro corridor.
    c.translate(64,103);
    const k=.0301;
    for(const poly of world.parks){
      c.beginPath();
      for(const [x,z] of poly)c.lineTo(x*k,z*k);
      c.fillStyle='#437a5f';c.fill();
    }
    for(const main of [false,true]){
      c.beginPath();
      for(const {a,b,width} of world.roads)if((width>=11)===main){
        c.moveTo(a.x*k,a.z*k);c.lineTo(b.x*k,b.z*k);
      }
      c.lineWidth=main?1.15:.47;c.strokeStyle=main?'#c0c6ba':'#8fa6a3';c.stroke();
    }
    const stops=[[-1550,587,'강남'],[-710,366,'역삼'],[363,-51,'선릉'],[1572,-517,'삼성']];
    c.beginPath();for(const [x,z] of stops)c.lineTo(x*k,z*k);
    c.strokeStyle='#42cd80';c.lineWidth=3;c.stroke();
    for(const [x,z,title] of stops){
      const u=x*k,v=z*k;
      box(u-9,v-12,19,9,ink);text(title,u,v-7,7,17,paper,700);
      c.beginPath();c.arc(u,v,3.7,0,Math.PI*2);c.fillStyle='#137450';c.fill();
      c.beginPath();c.arc(u,v,2.1,0,Math.PI*2);c.fillStyle='#eef6de';c.fill();
    }
    box(-58,-70,116,14,'#226047');
    text('②  2호선       LINE 2',0,-63,8,88,'#fffdf2');
    box(-58,55,116,14,ink);text('© OpenStreetMap contributors',0,62,6,103,'#c6d9e3',500);
    c.restore();
    text('지역 안내도',35,187,11,56,paper);text('AREA MAP',96,187,9,47,'#a5cccf');
  });
  const inks=[['#15473f','#f4e9bb'],['#772e20','#ffe3b4'],['#163650','#c9e1e6']];
  const names=[['오늘커피','COFFEE'],['한입분식','STREET FOOD'],['가로판매대','NEWS & MORE']];
  names.forEach(([ko,en],i)=>plate(FASCIA(i),inks[i][0],(w,h)=>{
    text(ko,40,18,18,68,inks[i][1]);box(78,8,1,22,inks[i][1]);
    text(en,104,19,9,40,inks[i][1],600);
    box(6,h-4,w-12,1,'#f2db8d8c');
  }));
  plate(LIGHT,'#ffc477',()=>{});
  for(const i of [0,1])plate(MENU(i),i?'#732c1a':'#192e2a',(w,h)=>{
    text(i?'분식':'COFFEE',31,13,11,53,'#f9d996');box(6,24,50,1,paper);
    const items=i?['김밥','떡볶이','어묵','라면','튀김']:['아메리카노','카페라떼','모카','유자차','아이스티'];
    items.forEach((s,j)=>{
      text(s,20,35+j*13,7,29,paper);text(['3,000','4,500','4,000','3,500','3,500'][j],47,35+j*13,6,21,'#efcc8e');
    });
  });
}


// The footprint of each assembly is its solid base, including the seat.
const granite=[2052,132,1016,72],coping=[2052,4,1016,120];
const stock=i=>[1027+i%2*512,1027+(i>>1)*256,506,250];
const crop=([x,y,w,h],u,v,a,b)=>[x+w*u,y+h*v,w*a,h*b];
const iron='#19232a',metal='#647079',gold='#ffd498',glass='#becfcb';

function planter(b,trees,q){
  const {w,l,finish,treeOffset}=q;
  const dark=finish===1||finish===2,basalt=dark?'#737579':'#c4bfad';
  const wood=finish<2?'#a07754':finish<4?'#ba834c':'#855039';
  b.box(0,.054,0,w-.116,.088,l-.117,'#2b2d2b');
  b.flat(0,0,.074,w+.225,l+.228,'#545652',coping);
  const n=Math.ceil(w/2.18),unit=w/n;
  for(const s of [-1,1]){
    for(let i=0;i<n;i++){
      const x=(i+.5-n*.5)*unit;
      b.face(x,s*l*.5,.14,unit-.011,.308,1,0,basalt,granite);
      b.flat(x,s*(l*.5-.126),.499,unit-.009,.244,basalt,coping);
      if(i)b.face(x-unit*.5,s*(l*.5-.007),.14,.018,.319,1,0,iron);
    }
    b.face(s*w*.5,0,.14,l,.308,0,1,basalt,granite);
    b.flat(s*(w*.5-.126),0,.499,.244,l-.49,basalt,coping);
    b.face(0,s*l*.5,.46,w,.039,1,0,basalt,granite);
    b.face(s*w*.5,0,.46,l,.039,0,1,basalt,granite);
    b.face(0,s*(l*.5-.021),.447,w,.014,1,0,'#262727');
    b.face(s*(w*.5-.021),0,.447,l,.014,0,1,'#262727');
  }
  b.flat(0,0,.462,w-.48,l-.48,'#302f25',coping);
  // A timber perch at the sheltered end of the planter. All slats,
  // support rails and the planting tray stay inside this same footing.
  const direction=treeOffset<0?1:-1,seat=Math.min(2.3,w*.372);
  const end=direction*(w*.5-seat*.5-.108),span=l-.156;
  b.flat(end,0,.502,seat,span,iron);
  const boards=Math.floor(span/.155);
  for(let j=0;j<boards;j++){
    const z=((j+.5)/boards-.5)*span;
    b.flat(end,z,.539,seat,span/boards-.014,j%3?wood:'#916345',coping);
    b.face(end+direction*seat*.5,z,.502,span/boards-.014,.037,0,1,'#594331');
  }
  for(const s of [-1,1]){
    b.face(end,s*span*.5,.502,seat,.037,1,0,'#5a3e2d');
    if(finish!==2)b.face(end,s*(l*.5-.012),.45,seat-.134,.01,1,0,'#cfb69e',LIGHT);
  }
  if(finish!==2)b.face(direction*(w*.5-.01),0,.45,l-.29,.01,0,1,'#c2ae9f',LIGHT);
  const length=w-seat-.654,cols=Math.ceil(length/1.08);
  // Cropped foliage uses the existing cutout material, independently of
  // the 3-D tree slots. Intersecting crowns disappear into the soil rim.
  trees.origin(q,q.yaw);
  for(let i=0;i<cols;i++){
    const x=direction*(-w*.5+.269+(i+.5)*length/cols);
    const high=.59+.245*Math.sin(4.31*i+finish);
    const tex=[(i+finish)%2?1062:5,3,973,1078];
    trees.face(x,-.09,.407,1.39,high,1,0,glass,tex);
    trees.face(x+.08,.083,.407,1.21,high+.086,.28,.96,glass,tex);
    trees.face(x-.033,.19,.397,1.07,high*.82,.92,-.392,glass,tex);
  }
}

function directory(b,{w,l,h}){
  b.box(0,.055,0,w,.187,l,'#313437','#b0aaa1');
  b.box(0,.242,0,w-.041,h-.242,l-.037,iron,metal);
  for(const s of [-1,1]){
    const z=l*.5*s;
    b.face(0,z,.469,w-.122,1.789,s,0,'#e8f6fe',GUIDE);
    b.face(0,z,.303,w-.118,.043,s,0,'#50897f');
    b.face(0,z,2.339,w-.15,.038,s,0,'#a4f2ec');
    b.face(s*(w/2-.015),0,.242,l-.033,h-.242,0,1,metal);
    for(const x of [-.098,-.05,0,.05,.098])b.face(s*(w/2-.01),x,.597,.011,1.32,0,1,iron);
  }
}

function kiosk(b,{w,l,h,finish}){
  const v=l/2,half=w/2,food=finish!==2;
  const band=['#163b37','#672a20','#1b3445'][finish];
  const enamel=['#5a9994','#c6654e','#547695'][finish];
  const edge=food?'#9c8667':'#89949c',glow=food?gold:'#ccefff';
  const photo=stock([5,4,1][finish]);
  // Continuous low plinth and counter. Only the window is recessed.
  b.flat(0,0,.073,w+.41,l+.48,'#62635e',coping);
  b.box(0,.064,0,w-.065,.15,l-.06,iron);
  b.box(0,.213,0,w-.03,.801,l-.04,band,iron);
  b.face(0,v-.01,.226,w-.081,.766,1,0,enamel,coping);
  b.box(0,1.014,0,w,.067,l,edge,'#b0a291');
  b.box(0,1.081,-v+.154,w-.081,.54,.254,metal);
  b.face(0,-v+.284,1.084,w-.201,1.397,1,0,'#c7bcb0',photo);
  b.face(0,-v+.024,1.59,w,.94,-1,0,iron);
  b.face(0,-v+.317,1.111,w-.17,.187,1,0,iron);
  b.flat(0,.18,2.439,w-.19,l-.456,iron);
  for(const n of [-1,1]){
    b.face(n*(half-.027),0,1.081,l,1.374,0,-n,band);
    // The side advertises the counter inside. Leave an aluminium
    // service hatch and a ribbed return instead of repeating the sign.
    b.face(n*(half-.019),.119,1.201,2.026,1.126,0,-n,iron);
    b.face(n*(half-.012),.194,1.251,1.764,1.019,0,-n,'#bdb4a4',
      crop(photo,food?.446:.082,.21,.459,.695));
    b.face(n*(half-.005),.213,1.221,.041,1.079,0,-n,metal);
    b.face(n*half,.11,1.199,2.113,.036,0,-n,edge);
    for(let i=0;i<5;i++)b.face(n*half,-v+.084+i*.093,1.083,.025,1.341,0,-n,iron);
    b.face(n*(half-.037),.02,1.081,l-.138,1.406,0,n,'#a89980',
      crop(photo,n<0?.297:.635,.03,.349,.865));
    b.face(n*half,.24,.296,1.83,.594,0,-n,'#e5dad0',[130,1506,124,130]);
    b.face(n*(half-.021),v-.122,1.082,.22,1.391,0,1,metal);
    b.face(n*(half-.071),v-.018,1.082,.129,1.391,1,0,edge);
    b.face(n*(half-.102),-v,1.049,.136,1.387,-1,0,metal);
    // A small, recessed light in the soffit and a framed rear access panel.
    b.flat(n*.979,v-.328,2.425,1.36,.083,glow);
    b.face(n*.979,v-.263,2.416,1.36,.031,1,0,glow);
    b.face(n*1.194,-v,.271,1.11,2.031,-1,0,'#bfc3c7',[2,1506,124,130]);
    for(let i=0;i<5;i++)b.face(n*(.209+i*.424),v,.24,.021,.738,1,0,iron);
  }
  // Independent shelves inside the return walls let the viewer see parallax.
  const counter=food?stock(5):stock(1);
  b.box(-.956,1.083,v-.479,1.965,.353,.487,'#584b3f',edge);
  b.face(-.956,v-.226,1.109,1.921,.271,1,0,'#eddcc7',crop(counter,.586,.339,.392,.208));
  if(food)for(let i=0;i<3;i++){
    const x=-1.681+i*.156,y=1.437;
    const count=4+i;
    b.box(x,y,v-.435,.103,.026*count,.118,'#c5af96','#f3ead5');
    for(let j=1;j<count;j++)b.face(x,v-.369,y+j*.026,.114,.008,1,0,'#e5ddd6');
  }
  b.face(1.548,v-.234,1.084,1.024,1.361,1,0,metal);
  b.face(1.548,v-.222,1.152,.921,1.204,1,0,'#fcf4da',
    food?MENU(finish):crop(stock(0),.246,.039,.337,.894));
  b.face(.722,v-.287,1.079,.066,.249,1,0,iron);
  b.face(.722,v-.251,1.281,.417,.254,1,0,iron);
  b.face(.722,v-.239,1.295,.38,.212,1,0,'#97cfdc',crop(stock(3),.035,.09,.116,.139));
  b.box(0,2.446,0,w,.157,l,iron,edge);
  b.box(0,2.603,0,w-.089,.571,l-.07,band);
  b.face(0,v-.027,2.625,w-.11,.517,1,0,enamel,coping);
  b.face(0,v-.019,2.644,2.74,.476,1,0,'#f9ead9',FASCIA(finish));
  b.face(0,-v+.019,2.657,2.55,.443,-1,0,'#d3cec8',FASCIA(finish));
  b.box(0,h-.106,0,w,.106,l,metal,'#51565a');
  b.face(0,v+.001,2.517,w-.14,.041,1,0,glow);
  for(const s of [-1,1])b.face(half*s,0,2.658,1.914,.441,0,-s,'#f5eadc',FASCIA(finish));
}

export function drawForecourt(batch,trees,q){
  batch.origin(q,q.yaw);
  if(q.kind==='planter')planter(batch,trees,q);
  else if(q.kind==='directory')directory(batch,q);
  else kiosk(batch,q);
}
