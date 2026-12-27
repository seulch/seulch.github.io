// The first nine cells form a 3 × 3 photographic campaign sheet. Below
// the screens, smaller cells hold individual tenant lightboxes. Coordinates
// are in the sector batch's virtual 2048-unit square, fourth page.
const atlasSize=1536, pitch=336, fascia=1008;
const campaigns=[
  ['살결','맑게, 가볍게','SEORIN   /   SEOUL','#f6ded1','#e4757f'],
  ['HOUR','DAWN   AUTOMATIC','S • 05     200 M','#e3ecff','#316ab4'],
  ['톡! 유자','제주에서 온 탄산','CITRUS    SODA','#fffcec','#ff991f'],
  ['MUN','OPTICAL  COLLECTION','도산 쇼룸','#f7ede6','#d01b37'],
  ['설원','첫눈을 따라','WINTER    PASS','#fcfaff','#4fbcf8'],
  ['O N D A','장미가 머문 자리','EAU DE PARFUM','#532637','#ebb4a3'],
  ['숯과 소금','한우 직화구이','삼성동 본점','#ffdda1','#f68444'],
  ['새벽 한 시','서울 앵콜 공연','LIVE    IN    SEOUL','#fff6db','#e130aa'],
  ['PACE','도심을 달리다','SEOUL    RUN    CLUB','#ffffff','#2875ed']
];
const shops=[
  ['수연피부과','야간진료','#efeee6','#273855','#cb6571','3F'],
  ['더봄안과','시력검사','#112b47','#fcf6de','#66cfde','5F'],
  ['소리노래방','최신곡','#32163a','#ffa5c6','#d879ef','B1'],
  ['한결치과','교정센터','#e9f3eb','#11518a','#42acc7','4F'],
  ['하루필라테스','개인 레슨','#403e49','#f8e1ca','#e69c89','6F'],
  ['오늘헤어','예약 가능','#24282c','#fff4d9','#cc9156','2F'],
  ['대림어학원','회화 전문','#183c8b','#ffe790','#ef593c','4F'],
  ['강남바른정형외과','재활센터','#e4e4df','#2c4c65','#51a3b9','3F'],
  ['한강법률사무소','상담 예약','#292d34','#dbceb0','#b38b55','7F'],
  ['예담한의원','야간진료','#efe9ce','#215040','#bd5441','2F'],
  ['숨요가','소그룹','#603e39','#f7d4ab','#b09b80','5F'],
  ['별빛PC방','24시','#102737','#aceffa','#3396ee','3F'],
  ['다정약국','연중무휴','#e2e9e2','#166448','#cc3939','1F'],
  ['우주당구장','포켓볼','#9d2a1e','#fff4be','#ffc234','4F'],
  ['행복독서실','24시','#1a444a','#faf1c7','#86c4a5','6F'],
  ['고기와 불','한우구이','#311b16','#ffb874','#d14534','2F'],
  ['청담스튜디오','증명사진','#fff3e3','#373142','#cc7d74','2F'],
  ['마루휘트니스','헬스 전문','#1e2837','#f0df3d','#f1a819','5F']
];
const blades=[
  ['노래방','#391028','#ff93bd'],['안과','#194476','#c9fcff'],['김치찌개','#a82417','#ffe5a8'],
  ['피부과','#f3eee6','#402e48'],['호프','#132d39','#ffd650'],['치과','#24a69f','#f3fbea'],
  ['당구장','#273438','#79ffe7'],['약국','#f6e9dd','#cc2731'],['사진관','#2e2528','#f1c7a6'],
  ['카페','#495040','#fff0d2'],['한의원','#e7e6d4','#375644'],['곱창','#b93916','#ffebbb']
];
const font='"Apple SD Gothic Neo","Malgun Gothic","Noto Sans CJK KR",sans-serif';
const signCell=(x,y,w,h,pad=3)=>[6144+(x+pad)*4/3,(y+pad)*4/3,(w-2*pad)*4/3,(h-2*pad)*4/3];
const screen=i=>signCell(i%3*512,Math.floor(i/3)*pitch,512,pitch,6);
const letters=i=>signCell(i%3*384,fascia+Math.floor(i/3)*88,384,88);
const vertical=i=>signCell(1152+i%6*64,fascia+Math.floor(i/6)*264,64,264);

export function lightboxSheet(photo){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=atlasSize;
  const c=canvas.getContext('2d',{alpha:false});
  function rect(x,y,w,h,col){c.fillStyle=col;c.fillRect(x,y,w,h);}
  function label(name,x,y,size,limit,colour,weight=800,family=font){
    c.fillStyle=colour;c.font=weight+' '+size+'px '+family;
    c.fillText(name,x,y,limit);
  }
  c.textBaseline='middle';
  for(const [i,[brand,copy,issue,ink]] of campaigns.entries()){
    const w=photo.width/3,h=photo.height/3;
    c.save();c.translate(i%3*512,Math.floor(i/3)*pitch);
    c.drawImage(photo,w*(i%3)+3,h*Math.floor(i/3)+3,w-6,h-6,0,0,512,pitch);
    if(i!==5){
      const veil=c.createLinearGradient(0,0,293,0);
      veil.addColorStop(0,i===0?'#55111d40':'#01041960');veil.addColorStop(1,'#080b1900');
      rect(0,0,293,pitch,veil);
    }
    const serif=[1,5,6].includes(i);
    const sy=i===4?83:152;
    label(brand,31,sy,brand.length<4?69:55,i===7?240:190,ink,serif?500:900,serif?'Georgia,'+font:font);
    label(copy,34,sy+56,20,177,ink,500);
    rect(35,39,32,3,ink);
    label(issue,35,298,13,180,ink,650);
    c.restore();
  }
  c.textAlign='center';
  for(const [i,[word,detail,bg,fg,accent,floor]] of shops.entries()){
    c.save();c.translate(i%3*384,fascia+Math.floor(i/3)*88);
    rect(0,0,384,88,bg);
    rect(6,6,372,2,accent);rect(6,81,372,2,accent);
    rect(16,18,48,52,accent);
    label(floor,40,45,24,40,bg,900);
    label(word,184,44,45,224,fg,900);
    label(detail,338,45,18,66,fg,650);
    c.restore();
  }
  for(const [i,[word,bg,fg]] of blades.entries()){
    c.save();c.translate(1152+i%6*64,fascia+Math.floor(i/6)*264);
    rect(0,0,64,264,bg);c.strokeStyle=fg;c.lineWidth=1.1;c.strokeRect(6,6,52,252);
    const step=word.length===2?69:word.length===3?54:46;
    Array.from(word).forEach((ch,j)=>label(ch,32,126+(j-(word.length-1)/2)*step,46,44,fg,900));
    label(i%3===2?'1F':i===0?'B1':'2F',32,238,16,43,fg);
    c.restore();
  }
  return canvas;
}

// In the shopping streets several unrelated businesses share a floor.
// A continuous fascia sits at the slab edge. Projecting blades read from
// both approaches. All steelwork starts above pedestrian and van clearance.
const metal='#30353b',edge='#77818b',back='#151b23';
function cassette(a,u,y,w,h,z,tex){
  a.face(u,z-.032,y-.059,w+.12,h+.118,back);
  for(const s of [-1,1]){
    a.jamb(u+s*(w/2+.061),z-.212,y-.059,.364,h+.118,metal);
    a.ledge(u,z-.212,y+h/2+s*(h/2+.06),w+.12,.364,metal);
    a.face(u,z-.011,y+h*(s===1?1:0)+s*.034,w+.122,.026,s===1?edge:metal);
  }
  a.face(u,z,y,w,h,'#ffffff',tex);
}
function pilon(a,u,y,id,h){
  const z=.95,w=h*.232;
  for(const b of [.24,h-.29]){
    a.box(u,.4,y+b,.16,.73,.118,metal,edge);
    a.box(u,.244,y+b-.14,.22,.18,.41,metal);
  }
  a.box(u,z,y-.061,.201,w+.104,h+.122,back,edge);
  a.face(u,z+w*.5+.059,y,.093,h,'#778388');
  const [x,v,l,t]=vertical(id);
  a.jamb(u-.106,z,y,w,h,'#ffffff',[x,v,l,t]);
  a.jamb(u+.106,z,y,w,h,'#ffffff',[x+l,v,-l,t]);
}

// Distinguish Gangnam-daero, its commercial side streets and the corporate
// frontages along Teheran-ro. Street position and the road normal decide
// where to put a screen. Building identifiers keep the programme stable.
export function businessFace(a,base,ht,lot,side,design,fit,nearRoad){
  const W=a.width,H=ht-base;
  if(W<6.8||H<3.12||lot.id||design.home&&!fit)return;
  const k=design.key*113+side*53;
  const busy=nearRoad.name==='강남대로',arterial=nearRoad.width>=10.5;
  const key=(Math.imul(k,1597334677)>>>0);
  const towards=nearRoad.alignment>.72;
  const tall=H>=10.6&&W>=12.3;
  const plaza=busy||arterial&&nearRoad.name==='테헤란로';
  const board=!fit&&tall&&towards&&arterial&&key%100<(busy?48:plaza?22:11);
  const sideSign=key%2?1:-1;
  const long=H>7.8;
  if(board){
    const width=Math.min(W-2.6,24.8,(H-1.74)*1.53);
    const height=width/1.53;
    const u=sideSign*(W-width-2.3)*.222,y=base+1.26;
    const preferred=(key>>>5)%9;
    const id=a.emitter?.(u,1.226,y+height*.5,width,preferred)??preferred;
    // The rear maintenance platform, two wall brackets and the underside
    // are visible as the player walks under a deep screen housing.
    for(const s of [-1,1]){
      a.box(u+s*width*.368,.58,y-.087,.36,1.16,height+.26,metal,edge);
      a.ledge(u,.548,y+height*(s>0?1:0)+s*.083,width+.19,1.081,back);
    }
    cassette(a,u,y,width,height,1.226,screen(id));
    a.face(u,1.22,y-.162,width+.18,.09,'#1a2132');
    a.ledge(u,.61,y-.164,width+.18,1.239,'#2d3136');
    for(let j=0;j<6;j++){
      const x=u+width*(j-2.5)/6;
      a.face(x,1.225,y-.124,.24,.026,edge);
    }
    return 'display';
  }
  if(key%101>=(busy?98:fit?93:arterial?58:37))return;
  const blade=!fit&&W>7.3&&key%7<5;
  const available=W-(blade?3.12:1.3);
  const center=blade?-.84*sideSign:0;
  const rows=long&&key%6<=(busy?4:1)?2:1;
  const upper=Math.min(3.85,(H-.4)/rows);
  for(let row=0;row<rows;row++){
    const slots=Math.max(1,Math.min(3,Math.floor(available/(row?7.4:6.6))));
    const rowW=Math.min(available,9.68*slots);
    const n=key>>>(row===1?11:3);
    const width=rowW/slots;
    for(let j=0;j<slots;j++){
      const id=(n+j*7+row*3)%shops.length;
      const h=Math.min(row?1.21:1.43,(width-.16)*.243);
      const y=base+.284+row*upper;
      if(j>0&&row&&n%5===1)continue;
      const u=center+(j-(slots-1)*.5)*width;
      cassette(a,u,y,width-.134,h,.796,letters(id));
    }
  }
  if(blade)pilon(a,sideSign*(W/2-.684),base+.32,(key>>>9)%blades.length,Math.min(H-.65,4.84));
  return blade?'pylon':'fascia';
}

// One shared clock drives both the emissive pixels and the pool beneath
// each screen. Offset by the original cell so a block never changes at once.
export function programme(id,time){
  const v=time+id*.76;
  const turn=Math.floor(v/12),a=(turn*5+id)%9;
  const t=Math.max(0,Math.min(1,(v-turn*12-11.38)/.62));
  return [a,(a+5)%9,t*t*(3-2*t)];
}
export const displayGLSL=`
  uniform sampler2D signs;
  vec3 citySign(vec2 uv,vec3 V,vec3 N){
    vec2 pix=vec2(uv.x-3.,1.-uv.y)*1536.;
    vec2 dx=dFdx(pix),dy=dFdy(pix);
    float angle=clamp(abs(dot(N,V)),0.,1.);
    if(pix.y>=1008.){
      vec3 ink=textureGrad(signs,vec2(uv.x-3.,uv.y),dFdx(uv),dFdy(uv)).rgb;
      float luminous=max(ink.r,max(ink.g,ink.b));
      vec3 glow=ink*(1.06+.93*smoothstep(.02,.36,luminous));
      return glow*(.83+.17*angle)*(1.-day*.45)+vec3(.018,.022,.029)*day;
    }
    vec2 size=vec2(512.,336.);
    vec2 box=floor(pix/size),local=pix-box*size;
    float id=box.x+box.y*3.;
    float v=clock+id*.76,turn=floor(v/12.);
    float i=mod(turn*5.+id,9.);
    float next=mod(i+5.,9.);
    float t=smoothstep(11.38,12.,v-turn*12.);
    vec2 off=vec2(mod(i,3.),floor(i/3.))*size;
    vec2 uv0=(off+local)/1536.;
    vec2 scale=vec2(1.,-1.)/1536.;
    vec3 image=textureGrad(signs,vec2(uv0.x,1.-uv0.y),dx*scale,dy*scale).rgb;
    if(t>0.){
      vec2 uv1=(vec2(mod(next,3.),floor(next/3.))*size+local)/1536.;
      image=mix(image,textureGrad(signs,vec2(uv1.x,1.-uv1.y),dx*scale,dy*scale).rgb,t);
    }
    // Individual LED modules are only resolved from up close. Average
    // the matrix before its pitch reaches a pixel to avoid a moving moiré.
    vec2 grid=local/size*vec2(500.,328.);
    float footprint=max(length(dx),length(dy));
    vec2 panel=abs(fract(grid/vec2(50.,41.))-.5);
    float seam=smoothstep(.478,.499,max(panel.x,panel.y))*(1.-smoothstep(.85,4.,footprint));
    vec2 diode=abs(fract(grid)-.5);
    float emitter=smoothstep(.27,.49,max(diode.x,diode.y))*(1.-smoothstep(.31,.84,footprint));
    return (.007+image*(2.67-1.26*day))*(.53+.47*sqrt(angle))*(1.-.159*seam-.35*emitter);
  }
`;
export const spillGLSL=`
  uniform int displayCount;
  uniform vec4 displaySite[4],displayFlux[4];
  vec3 reflectedSigns(vec2 p){
    vec3 light=vec3(0.);
    for(int i=0;i<displayCount;i++){
      vec4 q=displaySite[i],energy=displayFlux[i];
      vec2 v=p-q.xy;
      float depth=dot(v,q.zw);
      if(depth<=0.||depth>=29.)continue;
      float side=abs(v.x*q.w-v.y*q.z);
      side=max(0.,side-energy.w*.36);
      float radius=depth*depth+side*side*1.8;
      float attenuation=1.-smoothstep(55.,840.,radius);
      light+=energy.rgb*attenuation*smoothstep(0.,4.,depth)/(1.+.012*radius);
    }
    return light;
  }
`;
// Keep advertisers apart on neighbouring buildings. A slot survives sector
// disposal, so a return journey never swaps the creative at the same address.
export function displaySchedule(){
  const seen=new Map();
  return site=>{
    const key=site.x+','+site.z;
    if(seen.has(key))return seen.get(key);
    const score=Array(9).fill(0);
    for(const p of seen.values()){
      const dx=site.x-p.x,dz=site.z-p.z;
      const r=dx*dx+dz*dz;
      if(r>145**2)continue;
      const weight=2800/(280+r);
      score[p.id]+=weight*5;
      // During a staggered changeover two different cells may share an
      // image for a few seconds. Keep those pairs further apart as well.
      score[(p.id+5)%9]+=weight;
      score[(p.id+4)%9]+=weight;
    }
    const first=site.id;
    for(let j=1;j<9;j++){
      const slot=(first+j*7)%9;
      if(score[slot]<score[site.id])site.id=slot;
    }
    seen.set(key,site);return site;
  };
}
export function mediaLight(T){
  const pool=new Map();
  const displaySite=Array.from({length:4},()=>new T.Vector4());
  const displayFlux=displaySite.map(()=>new T.Vector4());
  const color=campaigns.map(row=>new T.Color(row[4]));
  const local=[];
  return {displaySite,displayFlux,pool,assign:displaySchedule(),revision:0,update(p,time,day){
    local.length=0;
    for(const sites of pool.values())for(const e of sites){
      const x=e.x-p.x,z=e.z-p.z;
      e.d=x*x+z*z;
      // A stationary car's cube capture normally sleeps. Bring it up to
      // date once when a nearby display completes a change of programme.
      if(e.d<8100){
        const turn=Math.floor((time+e.id*.76)/12);
        if(e.turn!==turn){e.turn=turn;this.revision++;}
      }
      if(day<.985&&e.d<2401)local.push(e);
    }
    local.sort((a,b)=>a.d-b.d);
    const count=Math.min(4,local.length);
    for(let i=0;i<count;i++){
      const e=local[i];
      displaySite[i].set(e.x,e.z,e.nx,e.nz);
      const [a,b,t]=programme(e.id,time),x=color[a],y=color[b];
      const gain=Math.min(1.1,e.w/16)*Math.min(1,(2401-e.d)/1280)*(1-day);
      displayFlux[i].set((x.r+(y.r-x.r)*t)*gain,(x.g+(y.g-x.g)*t)*gain,
        (x.b+(y.b-x.b)*t)*gain,e.w);
    }
    return count;
  }};
}
