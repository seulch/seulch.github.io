import * as T from 'three';

// The filled displays are static. Every store visit reuses one atlas,
// one indexed mesh and one material, independently of the room light bake.
let display;
const SIZE=2048;
const products=[
  ['아침우유','FRESH MILK','#ecece1','#285c81','2,200'],
  ['검은콩','SOY MILK','#312739','#efe8d8','1,600'],
  ['딸기우유','STRAWBERRY','#e78a91','#752546','1,800'],
  ['고소한 밤','CHESTNUT','#ac6b31','#fff4d0','2,100'],
  ['초코볼','COCOA BITES','#462420','#f4ba79','2,800'],
  ['꿀샌드','HONEY CREAM','#c88b2d','#472a1e','1,800'],
  ['보리과자','BARLEY','#ece0bd','#46604a','2,400'],
  ['볶은깨','SESAME','#654628','#fff1ce','2,500'],
  ['김스낵','ROASTED LAVER','#19473f','#f7e5b5','2,000'],
  ['매콤새우','CHILI SHRIMP','#a02d1e','#ffe5aa','1,500'],
  ['바삭감자','POTATO CHIPS','#e4a82c','#6f271d','1,500'],
  ['고구마칩','SWEET POTATO','#613759','#f8df92','1,800'],
  ['양파칩','CRISPY ONION','#a7b64d','#21372f','1,600'],
  ['왕만두','DUMPLINGS','#b93228','#fff3d8','3,800'],
  ['쌀과자','RICE CRACKERS','#f1deac','#6e3127','1,500'],
  ['구운밤','CHESTNUTS','#70422d','#ffddac','2,500'],
  ['밤커피','BLACK COFFEE','#252425','#e5be7c','1,800'],
  ['탄산수','SPARKLING','#cbebec','#115678','1,200'],
  ['한라감귤','MANDARIN','#e18823','#75361e','1,700'],
  ['복숭아차','PEACH TEA','#ebada1','#932932','1,800'],
  ['매운면','HOT NOODLES','#982927','#fff0cd','1,700'],
  ['우동','UDON CUP','#1e6371','#fae8c2','2,100'],
  ['사골면','BEEF BROTH','#e0d4af','#512624','1,800'],
  ['들깨면','PERILLA','#5f723f','#ffefc2','2,200']
];
const pack=i=>[i%8*256+3,Math.floor(i/8)*256+3,250,250];
const price=i=>[i%8*256+3,771+Math.floor(i/8)*84,250,78];
const endcap=i=>[i*384+2,1026,380,504];
const aisle=i=>[512*i+2,1538,508,170];
const steel=[2,1720,506,306],bubble=i=>[528+146*i,1720,142,207];
const screen=[770,1026,634,332],offer=[1410,1026,634,330];
const slip=[770,1366,178,160],pad=[958,1366,146,160];
const mini=[1112,1366,290,160],tag=[1410,1366,634,160],white=[2022,1992,12,12];
const ink='#172934',cream='#fff4d9',mint='#087763';
function artwork(){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=SIZE;
  const c=canvas.getContext('2d',{alpha:false});
  c.textAlign='center';c.textBaseline='middle';
  const fill=(x,y,w,h,col)=>{c.fillStyle=col;c.fillRect(x,y,w,h)};
  const dot=(x,y,r,col)=>{c.fillStyle=col;c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fill()};
  const label=(msg,x,y,size,col,limit=242,strong=800)=>{
    c.fillStyle=col;c.font=strong+' '+size+'px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",Arial,sans-serif';c.fillText(msg,x,y,limit);
  };
  const area=([x,y,w,h],color,fn)=>{
    c.save();c.translate(x,y);fill(-2,-2,w+4,h+4,color);
    c.beginPath();c.rect(0,0,w,h);c.clip();fn(w,h);c.restore();
  };
  function fruit(i,x,y,s){
    c.save();c.translate(x,y);c.scale(s,s);c.rotate(-.21);
    if(i>=20){
      // Bowl with actual noodle strands, scallions and chilli rings.
      c.scale(1,.56);dot(0,2,78,'#3f211b');dot(0,0,74,'#efe7d4');dot(0,0,66,i===20?'#a12f14':'#995425');
      c.rotate(.48);c.lineWidth=3.75;c.strokeStyle='#ffdc87';
      for(let k=-4;k<=4;k++){
        const yy=k*8,w=51-Math.abs(k)*3;
        c.beginPath();c.moveTo(-w,yy);c.bezierCurveTo(-12,yy+27,6,yy-31,w,yy);c.stroke();
      }
      for(let n=0;n<9;n++){
        const a=2.39*n;dot(Math.sin(a)*41,Math.cos(a)*49,5.7,n%3?'#568238':'#bc2b19');
      }
    }else if(i<4||i===17||i===18||i===19){
      const main=['#fffdf3','#252025','#c82954','#a74d16'][i]||['#c1edf2','#ffb02d','#e96b53'][i-17];
      dot(-2,3,43,'#381f1a4a');dot(0,-1,39,main);dot(-11,-14,16,'#fffbc737');
      if(i===17||i===0){dot(-43,-27,11,main);dot(41,22,16,main);dot(35,-26,7,main);}
      else {c.rotate(.53);c.scale(1,.4);dot(3,-94,17,'#46714a');}
    }else{
      for(let j=0;j<5;j++){
        c.save();c.translate(Math.sin(j*3.7)*(52-j*3),Math.cos(j*1.7)*19);c.rotate(j*.7-.53);c.scale(1,.67);
        const shell=i===8?'#172f20':i===11?'#6d2f4c':i===4||i===16?'#3b2014':'#a05423';
        dot(1,2,26,'#22130855');dot(0,-2,25,shell);dot(-3,-6,21,i===16?'#532e1e':i===4?'#773418':i===8?'#335549':i===9?'#f48b3a':'#eec169');
        if(i===12||i===9)dot(-1,-4,14,shell);
        if(i===16){fill(-2,-26,4,42,'#271b16');}
        else {for(let k=0;k<5;k++)dot(Math.sin(k*17)*13,Math.cos(k*17)*15-4,1.7,'#52350f70');}
        c.restore();
      }
    }
    c.restore();
  }
  fill(0,0,SIZE,SIZE,'#2d373a');
  products.forEach(([ko,en,bg,fg,won],i)=>{
    area(pack(i),bg,(w,h)=>{
      const p=i<8,bag=i>=8&&i<16;
      fill(0,19,w,2,fg+'8e');fill(0,217,w,1,fg+'8e');
      if(p){
        fill(0,0,16,h,fg);fill(231,0,19,h,fg);
        fill(21,0,2,h,fg+'9f');
      }else if(bag){
        for(let k=0;k<w;k+=5){fill(k,0,2,11,'#3f1e1780');fill(k,h-11,2,11,'#32151075');}
      }else{
        fill(0,0,w,9,'#cdd4cf');fill(0,9,w,5,'#50565a');
        fill(0,h-7,w,7,'#ced6ca');fill(0,h-12,w,4,'#545d5b');
      }
      label('한 빛   ·   H A N B I T',125,36,14,fg,185);
      c.save();c.translate(125,87);if(bag)c.rotate(-.069);
      c.shadowColor='#2915074c';c.shadowBlur=2;c.shadowOffsetY=3;
      label(ko,0,-7,bag?63:55,fg,p?188:215,950);c.restore();
      label(en,125,118,14,fg,191,800);
      fruit(i,125,172,bag?1.09:.91);
      label(i<4||i>=16&&i<20?'250 mL    •    냉장 보관':'한빛식품    /    '+(60+3*i)+' g',125,230,10,fg,174,700);
      const shine=c.createLinearGradient(0,0,w,bag?42:0);
      for(const [k,col] of [[0,'#0e0a135b'],[.11,'#a8b5ba17'],[.32,'#fffad625'],[.45,'#fffde216'],[.65,'#14080c19'],[.86,'#ede8cb24'],[1,'#110b1936']])shine.addColorStop(k,col);
      fill(0,0,w,h,shine);
      if(bag){
        for(let j=0;j<17;j++){
          const x=13+j*14,base=j%2?0:h,end=base+(j%2?1:-1)*(25+47*Math.abs(Math.sin(3.6*j+i)));
          c.beginPath();c.moveTo(x,base);c.lineTo(x+13,base);
          c.lineTo(x+Math.sin(j*3.18+i)*31,end);c.closePath();
          c.fillStyle=j%3?'#fff9da25':'#130c1b30';c.fill();
        }
      }
    });
    area(price(i),i%4===1?'#fbd15d':'#edeada',(w,h)=>{
      fill(0,0,8,h,i%4===1?'#b0290b':mint);
      label(ko,61,21,18,ink,98);label(won,169,44,39,ink,122,850);
      label('원',239,49,14,ink);
      for(let n=0;n<32;n++)fill(18+n*2.4,36,(n*7+i)%3+.6,28,ink);
    });
  });
  for(let i=0;i<2;i++)area(endcap(i),i?'#174751':'#9b3825',(w,h)=>{
    fill(0,0,w,8,cream);fill(0,h-9,w,9,cream);fill(33,71,w-66,2,cream);
    label('한빛편의점   /   HANBIT 24',w/2,43,20,cream,303);
    label(i?'오늘의 음료':'이번 주 간식',w/2,120,44,cream,315,850);
    label(i?'1 + 1':'2 + 1',w/2,204,104,i?'#b9f5d5':'#ffdc75',335,900);
    for(let j=-1;j<2;j++){
      c.save();c.translate(w/2+j*84,331+Math.abs(j)*14);c.rotate(j*.18);
      const [x,y,s,t]=pack((i?17:10)+j);
      c.drawImage(canvas,x,y,s,t,-47,-68,94,136);c.restore();
    }
    label(i?'MIX & MATCH DRINKS':'SNACK SPECIAL',w/2,447,24,cream,301);
    label('한정 수량   •   재고 소진 시 종료',w/2,476,15,'#fff4db',307,600);
  });
  [['과자 · 초콜릿','SNACKS'],['우유 · 음료','DRINKS'],['컵라면 · 즉석식품','INSTANT FOOD'],['커피 · 차','COFFEE & TEA']].forEach(([ko,en],i)=>{
    area(aisle(i),i%2?'#105c63':'#125851',(w,h)=>{
      fill(4,4,w-8,4,'#92c8a3');fill(4,h-8,w-8,4,'#92c8a3');
      label('0'+(i+1),71,84,64,'#c7edd7',109);
      fill(139,34,3,102,'#98c1a8');label(ko,322,63,48,cream,318,900);
      label(en,322,120,23,'#c5dfd5',303,700);
    });
  });
  area(screen,'#eceee4',(w,h)=>{
    fill(0,0,w,58,mint);label('한빛편의점     HANBIT 24',147,30,22,'#fff',282);
    label('강남점    /    고객용',520,30,20,'#e1f6e8');
    const lines=[['딸기우유','1,800'],['소금 주먹밥','1,500'],['편의점 할인','− 300']];
    lines.forEach(([item,val],n)=>{
      const y=88+n*45;
      label(item,105,y,23,n===2?'#935130':ink,183);label('1',339,y,21,ink);label(val,549,y,26,ink);
      fill(21,y+22,w-42,1,'#94a29c');
    });
    fill(0,230,w,102,'#19303a');label('결제금액',101,264,31,cream);
    label('TOTAL',101,303,18,'#b0d9c9');label('₩ 3,000',465,280,61,'#dcf6ce',288);
  });
  area(offer,'#e9e4cd',(w,h)=>{
    fill(0,0,19,h,'#bd3920');label('한빛 24   /   NIGHT SPECIAL',w/2,50,32,'#8e2c1a',538);
    fill(54,82,w-98,3,'#993e25');
    label('야간 간식 할인',w/2,148,66,ink,540);label('밤 10시부터  20%',w/2,235,57,'#a0321c',563);
    label('10 PM — MIDNIGHT    ·    SELECTED SNACKS',w/2,298,20,ink,525);
  });
  area(mini,'#e4d9b8',(w,h)=>{
    fill(0,0,w,31,'#b73823');label('오늘만   •   TODAY',w/2,17,18,'#fff');
    label('껌  2+1',w/2,82,54,ink,252);label('한빛 24   /   GUM',w/2,136,17,ink);
  });
  area(slip,'#eeeada',(w,h)=>{
    label('한빛 24',w/2,20,18,ink);for(let j=0;j<7;j++){fill(17,41+j*12,63-j%3*11,2,ink);fill(112,41+j*12,46-j%2*13,2,ink);}
    for(let i=0;i<42;i++)fill(29+2.7*i,128,i%3+.7,22,ink);
  });
  area(pad,'#1c2527',(w,h)=>{
    fill(8,11,130,42,'#355949');label('카드를 넣어주세요',73,33,14,'#cbfad6',113);
    for(let i=0;i<12;i++){
      const x=10+i%4*33,y=64+Math.floor(i/4)*31;
      fill(x,y,27,24,i%4!==3?'#566068':['#a33724','#a67c27','#2b724e'][i>>2]);
      label(i%4===3?['X','←','OK'][i>>2]:(i+1-(i>>2)),x+13,y+12,13,cream,22);
    }
  });
  area(tag,mint,(w,h)=>{label('계산하는 곳    /    CHECKOUT',w/2,79,41,cream,581);});
  area(steel,'#29363e',(w,h)=>{
    const shade=c.createLinearGradient(0,0,0,h);
    shade.addColorStop(0,'#141e25');shade.addColorStop(.72,'#4d5552');shade.addColorStop(1,'#1a222a');
    fill(0,0,w,h,shade);
    for(let j=0;j<12;j++)for(let i=0;i<20;i++){
      const x=12+25*i,y=13+25*j;
      dot(x,y,3.5,'#77807b');dot(x,y-1.4,3.6,'#232b2a');
    }
  });
  ['민트','레몬','자몽','사과'].forEach((name,i)=>{
    area(bubble(i),['#075a70','#d7a538','#b33242','#385e32'][i],(w,h)=>{
      for(let j=0;j<9;j++)dot(24+j*14,143+Math.sin(j*1.3)*11,16,'#ffffff30');
      label('한 빛',w*.5,31,19,cream);label(name+'껌',w*.5,83,44,'#fff',130);
      label(['ICE MINT','LEMON','GRAPEFRUIT','APPLE'][i],w*.5,182,18,cream,118);
    });
  });
  fill(1992,1971,56,77,'white');
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  return map;
}

// Build in shelf-local coordinates (+u across, +v toward the shopper).
// Flat shading is deliberate on the folds. The front of each can follows
// six small arcs, with an elliptical lip and cap seen from above.
function assemble(){
  const pos=[],uv=[],rgb=[],index=[],color=new T.Color();
  let ox=0,oz=0,co=1,sn=0,seed=74013;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  function origin(x,z,angle=0){ox=x;oz=z;co=Math.cos(angle);sn=Math.sin(angle)}
  function vertex(pt,u,v,k){
    const [x,y,z]=pt;
    pos.push(ox+x*co+z*sn,y,oz+z*co-x*sn);
    uv.push(u/SIZE,1-v/SIZE);
    rgb.push(Math.min(255,Math.round(color.r*k*255)),Math.min(255,Math.round(color.g*k*255)),Math.min(255,Math.round(color.b*k*255)));
  }
  function quad(a,b,c,d,t=white,tint=0xffffff,sh=1,light=sh){
    color.set(tint);const i=pos.length/3,[x,y,w,h]=t;
    vertex(a,x,y+h,sh);vertex(b,x+w,y+h,sh);vertex(c,x+w,y,light);vertex(d,x,y,light);
    index.push(i,i+1,i+2,i,i+2,i+3);
  }
  function panel(u,y,z,w,h,t,col,k=1){
    const a=u-w*.5,b=u+w*.5;
    quad([a,y,z],[b,y,z],[b,y+h,z],[a,y+h,z],t,col,k);
  }
  function top(u,y,z,w,d,col,t=white){
    const a=u-w*.5,b=u+w*.5,l=z-d*.5,r=z+d*.5;
    quad([a,y,r],[b,y,r],[b,y,l],[a,y,l],t,col);
  }
  function block(u,y,z,w,h,d,col,front,faceColor=0xffffff){
    const a=u-w*.5,b=u+w*.5,l=z-d*.5,r=z+d*.5,v=y+h;
    panel(u,y,r,w,h,front,front?faceColor:col);
    top(u,v,z,w,d,col);
    quad([a,y,l],[a,y,r],[a,v,r],[a,v,l],white,col,.64,.92);
    quad([b,y,r],[b,y,l],[b,v,l],[b,v,r],white,col,.64,.92);
  }
  const clip=([x,y,w,h],u,v,s,t)=>[x+w*u,y+h*v,w*s,h*t];
  function packet(u,y,z,w,h,i){
    const img=pack(i),drift=(rand()-.5)*.036;
    const left=u-w*.487,right=u+w*.487;
    const back=z-.083,face=z+.014*rand(),crown=y+h;
    const p=[left,y,z-.038],q=[right,y,z-.035];
    const r=[right-.007,y+h*.23,face],s=[left+.004,y+h*.23,face-.003];
    const a=[left+.004+drift*.38,y+h*.75,face-.009],b=[right-.009+drift*.38,y+h*.75,face-.013];
    const c=[right+drift,crown,back+.036],d=[left+drift,crown,back+.029];
    quad(p,q,r,s,clip(img,0,.77,1,.23),0xffffff,.57,1);
    quad(s,r,b,a,clip(img,0,.25,1,.52));
    quad(a,b,c,d,clip(img,0,0,1,.25),0xffffff,1,.85);
    quad(d,c,[c[0]+.003,crown+.009,c[2]-.006],[d[0],crown+.009,d[2]+.004],clip(img,0,0,1,.04),0xffe9dd,.86,.65);
    const tint=products[i][2];
    quad([left,y,back],p,s,a,white,tint,.35,.77);
    quad([left,y,back],a,d,[left+drift,crown,back-.012],white,tint,.39,.65);
    quad(q,[right,y,back],b,r,white,tint,.45,.8);
    quad([right,y,back],c,b,r,white,tint,.51,.76);
  }
  function tin(u,y,z,r,h,i,bottom=.95,arcs=5,cap=true){
    const img=pack(i),k=bottom*r;
    const ring=(n,rad,Y)=>[u-rad*Math.cos(n*Math.PI/arcs),Y,z+rad*Math.sin(n*Math.PI/arcs)];
    for(let j=0;j<arcs;j++){
      const t=clip(img,j/arcs,0,1/arcs,1);
      quad(ring(j,k,y),ring(j+1,k,y),ring(j+1,r,y+h),ring(j,r,y+h),t,0xffffff,.74,1);
    }
    if(!cap)return;
    const lid=i<20?0xadb7b9:products[i][2];
    for(let j=0;j<arcs;j++)
      quad(ring(j,r,y+h),ring(j+1,r,y+h),ring(j+1,-r,y+h).map((v,k)=>k===0?2*u-v:v),ring(j,-r,y+h).map((v,k)=>k===0?2*u-v:v),white,lid);
    if(i<20)top(u,y+h+.001,z,.025,.042,0x626d70);
  }
  function rack(x,z,yaw,w,H,s){
    origin(x,z,yaw);
    const inc=(H-.139)/6,usable=w-.132;
    // Opaque perforated backplate and the folded end of each price strip
    // hide the source photograph even when a facing has just sold out.
    // Adjacent facings share a product and price, with occasional gaps
    // and uneven stock levels so the silhouette changes along the aisle.
    const cold=H>2.10;
    const plan=cold?[0,4,16,0,16,20]:[8,12,4,8,16,20];
    for(let level=0;level<6;level++){
      const base=.074+level*inc,y=base+.038;
      const group=plan[(level+(s%3)*2)%6],can=group>=16,bag=group>=8&&!can;
      const buckets=4,pitch=usable/buckets;
      for(let band=0;band<4;band++)panel(usable*(band/4-.375),base,.246,usable/4+.002,inc,steel);
      top(0,y-.002,.319,usable,.151,0x777b77);
      for(const d of [-1,1]){
        const edge=usable*.5*d;
        block(edge,base-.004,.332,.007,.041,.132,0x637173);
      }
      panel(0,base-.006,.397,usable,.044,white,0x455254);
      panel(0,base+.031,.398,usable,.004,white,0xcdcfbf);
      for(let section=0;section<buckets;section++){
        const anchor=-usable/2+pitch*section;
        const i=group+(s+section+level)%4;
        const count=group===16?5:group===20||bag?3:4,step=pitch/count;
        const gap=rand()<.22?Math.floor(rand()*count):-1;
        const hh=(inc-.054)*(.82+.171*rand());
        for(let n=0;n<count;n++){
          if(n===gap)continue;
          const u=anchor+(n+.5)*step+(rand()-.5)*.0045;
          const front=.373-rand()*.027;
          if(can){
            const rad=Math.min(.073,step*.464);
            const v=Math.max(.267+rad*.55,front-rad);
            const h=Math.min(hh,group===20?.135:.218);
            tin(u,y,v,rad,h,i,group===20?.729:.98,5);
            if(group===20&&cold&&n!==1)tin(u+.005,y+h+.001,v-.004,rad,h,i,.729,5);
          }else if(bag)packet(u,y,front,step*.944,hh*(.84+.16*rand()),i);
          else{
            const h=hh*(.978+.022*rand());
            const width=step*(.865+rand()*.088);
            block(u,y,(front+.239)*.5,width,h,front-.239,products[i][2],pack(i));
            if(i<4)top(u+.023,y+h+.001,(front+.239)*.5,.027,.027,0xe8e7d2);
          }
        }
        panel(anchor+pitch*.41,base-.004,.401,.137,.039,price(i));
        if((section+s+level)%8===1)panel(anchor+pitch*.67,base-.004,.401,.069,.038,white,0xb33520);
      }
    }
  }
  for(let i=0;i<4;i++)rack(-3.95+i*2.631,-5.39,0,2.58,2.114,i);
  for(const d of [-1,1])for(let j=0;j<2;j++){
    const z=-.689+j*2.455,k=d<0?j:j+2;
    rack(d*2.61,z,-d*Math.PI*.5,2.36,1.477,k);
    rack(d*3.064,z,d*Math.PI*.5,2.36,1.477,k+5);
    rack(d*5.018,z-.38,-d*Math.PI*.5,2.273,2.133,k+7);
    origin(d*2.84,z);
    panel(0,2.52,.039,.833,.274,aisle(k));
    // Gondola ends face the door. Keep the signs on their metal brackets.
    for(const side of [-1,1]){
      origin(d*2.837,z+side*1.18,side>0?0:Math.PI);
      if(j===0&&side>0||j===1&&side<0)continue;
      panel(0,.046,.007,.903,1.415,white,0x8a8f86);
      for(const t of [-1,1])block(t*.444,.037,.019,.022,1.431,.034,0x5b6466);
      block(0,.52,.026,.674,.88,.044,0x384047);
      panel(0,.544,.05,.637,.83,endcap(d<0?j:1-j));
      block(0,.114,.082,.818,.055,.152,0x43484a);
      block(0,.119,.155,.824,.053,.021,0x8b9a96);
      for(let i=0;i<7;i++)tin((i-3)*.108,.171,.084,.048,.195,16+(i%4));
      for(let i=0;i<3;i++)panel((i-1)*.274,.124,.168,.118,.037,price(16+i));
    }
  }
  // Checkout equipment sits outside the receipt interaction, on top of
  // the existing counter. y = 1.03 is the laminate surface, z = 0 its axis.
  origin(.0,-3.625);
  for(let j=0;j<3;j++){
    const u=-1.231+j*.227;
    tin(u,1.046,0,.074,.213,[16,8,10][j],1,9,false);
    top(u,1.298,0,.069,.052,0xf2dbaa,price([16,8,10][j]));
  }
  block(-.978,1.032,.241,.671,.048,.243,0x423632);
  for(let j=0;j<9;j++){
    const x=-.978+(j-4)*.068,i=(j>>1)%4;
    block(x,1.081,.193,.061,.112,.051,products[i][2],bubble(i));
    block(x,1.081,.262,.061,.083,.063,products[(i+2)%4][2],bubble((i+2)%4));
  }
  block(-.978,1.036,.35,.678,.078,.02,0x744838);
  panel(-.978,1.039,.363,.177,.095,mini);
  const monitorY=1.031+.163+.631*.284;
  panel(.871,monitorY-.164,.033,.588,.328,screen);
  block(.493,1.034,.313,.181,.062,.215,0x1e2528);
  const a=.412,b=.574;
  quad([a,1.097,.41],[b,1.097,.41],[b,1.173,.222],[a,1.173,.222],pad);
  quad([a,1.095,.41],[a,1.096,.222],[a,1.173,.222],[a,1.098,.41],white,ink);
  quad([b,1.096,.222],[b,1.095,.41],[b,1.098,.41],[b,1.173,.222],white,ink);
  block(.493,1.058,.426,.123,.011,.014,0x0c1114);
  // Key rows replace the placeholder slots in the register keyboard.
  for(let r=0;r<3;r++)for(let j=0;j<13;j++){
    const pos=.677+j*.032;
    block(pos,1.064,.189+r*.034,.028,.008,.026,j===12?0x466261:0x30383e);
    top(pos,1.073,.189+r*.034,.013,.005,0xb5b4a9);
  }
  block(1.362,1.033,.052,.265,.164,.307,0x343d41);
  block(1.362,1.199,.042,.241,.032,.242,0x495154);
  block(1.362,1.224,.088,.193,.013,.025,0x161b22);
  quad([1.294,1.235,.088],[1.43,1.235,.088],[1.43,1.392,.032],[1.294,1.392,.032],slip);
  block(1.364,1.129,.207,.18,.025,.006,0x1f292e);
  panel(1.428,1.136,.212,.018,.01,white,0x64ceab);
  block(-.655,.263,.467,1.171,.627,.026,0x283a39);
  panel(-.655,.286,.484,1.129,.584,offer);
  panel(.904,.614,.463,.818,.209,tag);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setAttribute('color',new T.Uint8BufferAttribute(rgb,3,true));
  geometry.setIndex(index);geometry.computeVertexNormals();geometry.computeBoundingSphere();
  const material=new T.MeshLambertMaterial({vertexColors:true,map:artwork()});
  const mesh=new T.Mesh(geometry,material);
  mesh.name='Hanbit 24 · shelves and checkout';mesh.receiveShadow=true;
  return mesh;
}
export async function stockShop(root){
  if(!display)display=assemble();
  root.add(display.clone());
}
