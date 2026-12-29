import * as T from 'three';
import {dippedLight} from './beam-field.js';
import {shadeStandard,visibilityGLSL} from './street-shadows.js';
import {places,rng} from './map.js';
import * as streetMap from './map.js';
import {mountScooter} from './scooter-fall.js';
import {binDeformer} from './bin-damage.js';
import {streetPlan,poseLoose,coexDoorFrames,freightPiers,freightSidePiers} from './street-obstacles.js';

// All the printed surfaces, from street blades to the wraparound media wall,
// share one small atlas. Keep a margin around each cell for mip filtering.
const W = 2048, H = 1216;
const fender=[0,1024,58,192],dockLip=[60,1024,432,192],ribbing=[494,1024,460,192];
const shutterSlats=[956,1024,780,192],dockLabel=[1738,1024,310,192];
const white = [2030, 305, 8, 8];
const delivery=[1984,202,62,32],bikePlate=[1984,236,62,32],sortLabel=[1984,271,62,30],contact=[0,0,W,H];
const subway = [1136, 0, 512, 128], pylon = [1648, 0, 200, 288], parking = [1848, 0, 200, 200];
const boulevard = [1136, 128, 512, 112], plaza = [1136, 240, 512, 96], speed = [1848, 200, 132, 132];
const cargo = [820, 871, 96, 151], logistics = [1649, 291, 196, 43];
const lobby = [0, 772, 820, 252];
const lobbySection=(begin,span)=>[lobby[0]+begin*lobby[2],772,span*lobby[2],252];
const cityArt = [0, 0, 1136, 336];
const destinations = [
  ['강남역', 'Gangnam Stn'], ['역삼역', 'Yeoksam Stn'], ['선릉역', 'Seolleung Stn'],
  ['삼성역', 'Samseong Stn'], ['코엑스', 'COEX'], ['탄천', 'Tancheon'],
  ['강남대로', 'Gangnam-daero'], ['테헤란로', 'Teheran-ro']
];
const direction = i => [i % 4 * 512, 336 + (i >> 2) * 156, 512, 156];
const service = i => [i * 512, 648, 512, 124];
const platforms = [1768, 858, 276, 64];
const stairs = [1768, 925, 276, 96], paving = [820, 772, 96, 96], timetable = [922, 772, 176, 252];
const panel = [1100, 772, 664, 252], chevrons = [1770, 772, 276, 82];
const metal = '#455663', steel = '#8499a6', dark = '#132332', stripe = '#ffbf39';
const font = '"Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans CJK KR", sans-serif';

const exhibit=typeof Image==='undefined'?null:new Image();
if(exhibit)exhibit.src=new URL('./art/facade-plaza.webp',import.meta.url).href;

function paintAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const c = canvas.getContext('2d');
  const fill = (color, x, y, w, h) => { c.fillStyle = color; c.fillRect(x, y, w, h); };
  const text = (s, x, y, size, color = 'white', max = 1000) => {
    c.fillStyle = color; c.font = 'bold ' + size + 'px ' + font; c.fillText(s, x, y, max);
  };
  const disk = (x, y, r, color) => {
    c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  };
  const paint = ([x,y,w,h], color, draw) => {
    c.save(); c.translate(x,y); c.beginPath(); c.rect(0,0,w,h); c.clip();
    fill(color,0,0,w,h); draw(w,h); c.restore();
  };
  c.textAlign = 'center'; c.textBaseline = 'middle';
  fill('#fff',0,0,W,H);
  destinations.forEach(([kr,en], i) => paint(direction(i), '#006c54', (w,h) => {
    c.lineWidth = 4; c.strokeStyle = 'white'; c.strokeRect(10,10,w-20,h-20);
    c.lineWidth = 11; c.beginPath(); c.moveTo(42,73); c.lineTo(75,34); c.lineTo(108,73);
    c.moveTo(75,34); c.lineTo(75,124); c.stroke();
    text(kr, 302, 58, 68, '#ffffff', 338); text(en, 302, 118, 34, '#e3fff5', 342);
  }));
  paint(boulevard, '#1256a3', (w,h) => {
    c.lineWidth=4; c.strokeStyle='#e1edff'; c.strokeRect(7,7,w-14,h-14);
    text('테헤란로', 130, 57, 53, '#fff', 206); text('Teheran-ro', 365, 62, 40);
  });
  paint(speed, '#233442', () => {
    disk(66,66,62,'#ea3229'); disk(66,66,51,'#fff8eb'); text('50',66,70,60,'#172531');
  });
  paint(subway, '#102d32', () => {
    fill('#25b569',0,0,512,12); disk(60,68,40,'#07a854'); text('2',60,71,56);
    text('강남역',228,50,55); text('Gangnam',228,101,31,'#d8f9ea');
    fill('#ffca31',356,12,156,116); text('11',435,76,88,'#111d23');
  });
  paint(pylon, '#18212a', () => {
    fill('#ffcd33',0,0,200,147); text('11',100,82,130,'#171e24');
    text('출구 EXIT',100,186,34); fill('#1d9e5a',0,222,200,66); text('강남역',100,256,43);
  });
  paint(delivery,'#e9f6eb',()=>{
    fill('#136b61',1,1,60,30);text('야간퀵',31,17,17,'#fff',54);
  });
  paint(bikePlate,'#e5e9dd',()=>{
    text('서울 강남',31,8,11,'#274353',58);text('아 2846',31,23,16,'#172a36',58);
  });
  paint(sortLabel,'#f3f5ec',()=>{
    fill('#2f6d65',1,1,60,28);text('재활용',31,16,18,'#fff',53);
  });
  paint(parking, '#0463b1', () => {
    c.strokeStyle = 'white'; c.lineWidth = 5; c.strokeRect(10,10,180,180);
    text('P',100,84,150); text('주차장',100,167,36);
  });
  paint(plaza,'#07264b',()=>text('COEX   ·   코엑스',256,52,56,'#edfcff'));
  ['발레파킹   VALET','하역장   LOADING','서울버스   Seoul Bus','탄천   Tancheon'].forEach((label,i)=>
    paint(service(i),['#154157','#26333f','#145d51','#215d71'][i], () => {
      fill(i===1?'#e69a34':'#75dce7',0,0,512,9); text(label,256,68,52,'white',466);
    }));
  paint(platforms,'#142433',(w,h)=>{
    disk(30,31,21,'#18ad58'); text('2',30,33,29);
    text('타는 곳',128,23,31);text('Platforms',128,50,17,'#cbe8db');
    text('↓',239,29,50,'#e2ebe8');fill('#1a9955',0,h-4,w,4);
  });
  paint(stairs,'#788182',(w,h)=>{
    const r=rng(93254);
    for(let i=0;i<7300;i++)fill(i%3?'#2c323b45':'#e9efe74f',r()*w,r()*h,1+r()*1.2,.4+r()*1.4);
    for(let i=1;i<4;i++)fill('#2b343986',w*.25*i,0,1,h);
    for(let k=0;k<42;k++)fill('#0913232f',r()*w,h-7,r()*3,r()*13);
  });
  paint(paving,'#d79928', () => {
    for(let i=0;i<5;i++) for(let j=0;j<5;j++){
      disk(i*19+10,j*19+11,7,'#a07222'); disk(i*19+9,j*19+9,6,'#edb644');
    }
  });
  paint(timetable, '#c9d4cf', () => {
    fill('#1a3f50',0,0,176,44); text('버스 BUS',88,24,26);
    for(let i=0;i<6;i++){
      fill(i<3?'#2762bb':'#178455',10,54+i*32,57,26); text(['146','341','360','3412','4412','4312'][i],38,69+i*32,18);
      for(let k=0;k<3;k++)fill('#698294',76,58+i*32+6*k,k===2?48:86,3);
    }
  });
  paint(panel, '#112844', (w,h) => {
    const g = c.createLinearGradient(0,0,w,h);
    g.addColorStop(0,'#063948'); g.addColorStop(.52,'#1f7579'); g.addColorStop(1,'#0b3948');
    fill(g,0,0,w,h); fill('#93d1bf',0,8,w,3);
    for(let n=0;n<15;n++)fill('#defffa10', n*64,0,4,h);
    text('강남',337,83,98); text('Gangnam',337,157,47,'#d9f4ea');
    fill('#18c571',0,203,w,9); disk(332,207,22,'#10b662'); text('2',332,209,29);
  });
  paint(chevrons, '#f6be40', () => {
    c.rotate(-.52); for(let i=-2;i<=6;i++) fill('#191e27',i*60,0,29,250);
  });
  paint(cargo, '#213a4b', (w,h)=>{
    const g=c.createLinearGradient(0,0,0,h);
    g.addColorStop(0,'#495762');g.addColorStop(.38,'#303d49');g.addColorStop(1,'#151e28');
    fill(g,0,0,w,h);
    for(let y=3;y<h;y+=6){
      fill('#a4abb341',0,y,w,1);fill('#0e1c28ad',0,y+1.8,w,2.2);
    }
    for(const s of [-1,1]){
      fill('#161e27',46+s*43,0,4,h);fill('#778697',45+s*43,0,1,h);
      for(let i=0;i<3;i++){
        const x=48+s*(9+i*11);
        fill('#0e2230',x-5,50,10,16);fill('#879aa1',x-4,51,8,11);fill('#193c4b',x-4,53,8,9);
      }
    }
    fill('#aebac2',11,125,72,2);fill('#121c26',4,144,88,5);
  });
  paint(logistics,'#2c444f',()=>{
    text('전시장   ·   HALL B',98,23,19,'#e5faff',180);
  });
  // Reuse one strip of the civic atlas for all service bays. Dirt follows
  // joints and drainage, with scuffs concentrated at bumper height.
  const wear=rng(39812);
  function bolt(x,y){
    disk(x,y,4,'#141a1d');disk(x,y-1,3,'#a6a99d');disk(x,y,1.7,'#414648');
  }
  function grime(w,h,n){
    for(let j=0;j<n;j++){
      const x=wear()*w,y=h*(1-wear()**1.62);
      fill(wear()<.74?'#231b1852':'#ead7bc42',x,y,.45+wear()*2.4,.5+wear()**4*7);
    }
  }
  paint(fender,'#222725',(w,h)=>{
    for(let j=-1;j<7;j++){
      const y=j*37;
      c.fillStyle='#edac33';c.beginPath();c.moveTo(1,y);c.lineTo(w,y+26);
      c.lineTo(w,y+45);c.lineTo(1,y+19);c.fill();
    }
    for(const x of [4,46]){
      fill('#141a1b',x,0,8,h);fill('#8b795f',x,0,1.7,h);
    }
    for(const y of [15,94,175])bolt(29,y);
    grime(w,h,490);
  });
  paint(dockLip,'#626661',(w,h)=>{
    for(let y=0;y<h;y+=36){
      fill('#464c4d',0,y,w,2);fill('#adb0a4',0,y+2,w,1.5);
    }
    fill('#d1a743',0,22,w,15);fill('#433d32',0,37,w,4);
    for(const x of [4,w/2,w-5]){
      fill('#21272b',x-2,0,4,h);fill('#c6c8b6',x+2,0,1.5,h);
      for(const y of [12,168])for(const d of [-1,1])bolt(x+d*14,y);
    }
    const g=c.createLinearGradient(0,58,0,h);
    g.addColorStop(0,'#12212c00');g.addColorStop(1,'#16100dba');fill(g,0,0,w,h);
    for(let i=0;i<61;i++)fill('#52322221',wear()*w,39,3*wear(),85*wear());
    grime(w,h,2500);
  });
  paint(ribbing,'#677883',(w,h)=>{
    for(let x=0;x<w;x+=23){
      fill('#a7b3b9',x,0,2,h);fill('#394852',x+3,0,4,h);fill('#495863',x+7,0,2,h);
    }
    fill('#1b2b36',0,4,w,3);fill('#96a4ae',0,7,w,1);
    for(let j=0;j<4;j++)bolt(12+115*j,16);
    grime(w,h,581);
  });
  paint(shutterSlats,'#71808a',(w,h)=>{
    const gradient=c.createLinearGradient(0,0,0,24);
    ['#212930','#8e9ca1','#6e7e8a','#5e6c76','#253342'].forEach((a,i)=>gradient.addColorStop(i/4,a));
    for(let i=0;i<8;i++){c.save();c.translate(0,i*24);fill(gradient,0,0,w,24);c.restore();}
    for(const x of [8,w-28]){
      fill('#374049',x,0,19,h);fill('#b1b7b4',x+17,0,2,h);
      bolt(x+9,30);bolt(x+9,h-30);
    }
    grime(w,h,2038);
  });
  paint(dockLabel,'#e6e4d8',(w,h)=>{
    fill('#943325',4,4,w-8,71);text('주차금지',w*.5,41,49,'#fff9de');
    text('화물차 출입구',w*.5,115,37,'#242929');
    text('KEEP  CLEAR',w*.5,162,24,'#343d45');
    for(const x of [12,w-12])for(const y of [15,h-15])bolt(x,y);
    grime(w,h,260);
  });
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
  function panorama(){
    const ix=exhibit.naturalWidth,iy=exhibit.naturalHeight;
    const panel=(src,rect)=>{
      const [x,y,w,h]=rect;
      c.drawImage(exhibit,1,src+2,ix-2,iy/2-4,x,y,w,h);
    };
    panel(0,cityArt);panel(iy/2,lobby);
    // Closely spaced rows break up the otherwise continuous LED panel.
    for(let k=0;k<336;k+=3)fill('#08132625',0,k,1136,.77);
    texture.needsUpdate=true;
  }
  if(exhibit.complete&&exhibit.naturalWidth)panorama();
  else{
    paint(cityArt,'#102744',()=>text('서울',568,158,114,'#d8ecf4'));
    paint(lobby,'#263441',()=>text('COEX',410,126,54,'#d6e6ef'));
    exhibit.addEventListener('load',panorama,{once:true});
  }
  return texture;
}

// A few indexed meshes, split by district for culling. No object per sign or per light.
const palette = new Map();
class Section {
  positions=[]; colors=[]; uvs=[]; indices=[];
  quad(a,b,c,d,hex,rect=white) {
    const i=this.positions.length/3;
    this.positions.push(...a,...b,...c,...d);
    if(!palette.has(hex)) palette.set(hex,new T.Color(hex));
    const col=palette.get(hex);
    for(let k=0;k<4;k++){
      this.colors.push(col.r,col.g,col.b);
      if(this.finishes)this.finishes.push(...(hex.coat||baseTrim));
    }
    const [x,y,w,h]=rect,L=(x+1.3)/W,R=(x+w-1.3)/W,lo=1-(y+h-1.3)/H,hi=1-(y+1.3)/H;
    this.uvs.push(L,lo,R,lo,R,hi,L,hi);
    this.indices.push(i,i+1,i+2,i,i+2,i+3);
  }
  wall(x,z,dx,dz,y,h,col,rect){
    const a=x-dx/2,b=z-dz/2,c=x+dx/2,d=z+dz/2;
    this.quad([a,y,b],[c,y,d],[c,y+h,d],[a,y+h,b],col,rect);
  }
  flat(x,z,w,d,y,col,rect){
    this.quad([x-w/2,y,z+d/2],[x+w/2,y,z+d/2],[x+w/2,y,z-d/2],[x-w/2,y,z-d/2],col,rect);
  }
  box(x,z,w,d,y,h,col,side=metal,top=steel){
    this.wall(x,z+d/2,w,0,y,h,col);this.wall(x,z-d/2,-w,0,y,h,col);
    this.wall(x+w/2,z,0,-d,y,h,side);this.wall(x-w/2,z,0,d,y,h,side);
    this.flat(x,z,w,d,y+h,top);
    if(y>.2)this.flat(x,z,w,d,y,col);
  }
  build(material){
    const geo = new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(this.positions,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(this.colors,3));
    geo.setAttribute('uv',new T.Float32BufferAttribute(this.uvs,2));geo.setIndex(this.indices);
    if(this.finishes)geo.setAttribute('finish',new T.Float32BufferAttribute(this.finishes,3));
    geo.computeBoundingSphere();
    return new T.Mesh(geo,material);
  }
}

// One reusable quad for the halo and the pool of light. Each placement is
// eight floats. Sector culling keeps distant lamps off the GPU entirely.
function lampBatch(){
  const pos=[],colors=[],size=[],heads=[];
  function glow(x,y,z,r,color,power,ground=false,downlight=false){
    pos.push(x,y,z);size.push(ground?-r:r);
    colors.push(color[0],color[1],color[2],downlight?-power:power);
  }
  function build(material){
    if(!size.length)return;
    const geometry=new T.InstancedBufferGeometry();
    geometry.setIndex([0,1,2,0,2,3]);
    geometry.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
    geometry.setAttribute('center',new T.InstancedBufferAttribute(new Float32Array(pos),3));
    geometry.setAttribute('tint',new T.InstancedBufferAttribute(new Float32Array(colors),4));
    geometry.setAttribute('extent',new T.InstancedBufferAttribute(new Float32Array(size),1));
    for(const {first,light} of heads){
      const {center,tint}=geometry.attributes;
      light.halos={first,center,tint};
    }
    geometry.instanceCount=size.length;
    const box=new T.Box3().setFromArray(pos).expandByScalar(10);
    geometry.boundingSphere=box.getBoundingSphere(new T.Sphere());
    const mesh=new T.Mesh(geometry,material);mesh.renderOrder=2;
    return mesh;
  }
  function lamp(light){
    const tone=light.wide?[.55,.86,1]:[1,.63,.28];
    heads.push({first:size.length,light});
    glow(light.x,light.y+.01,light.z,2.1,tone,.205);
    glow(light.x,.03,light.z,5.2,tone,.069,true);
  }
  return {glow,build,lamp};
}
function lampMaterial(day){
  return new T.ShaderMaterial({
    uniforms:{day},transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`
      uniform float day;
      attribute vec3 center;
      attribute float extent;
      attribute vec4 tint;
      varying vec2 vUv;
      varying vec4 vColor;
      void main(){
        vec4 p=modelViewMatrix*vec4(center,1.);
        float fade=1.-smoothstep(88.,178.,-p.z);
        vUv=position.xy;vColor=vec4(tint.rgb,abs(tint.a)*fade*(1.-.955*day));
        if(extent>0.) {
          // The downlights sit just under the steel canopy. Compress the
          // upper half of the light cone so it fades before the ceiling.
          vec2 shape=position.xy;
          if(tint.a<0.)shape.y=shape.y*.65-.53;
          p.xy+=shape*extent*fade;
          p.z+=.09;
        } else {
          p+=modelViewMatrix*vec4(vec3(-position.x,0.,position.y)*extent*fade,0.);
        }
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec2 vUv;
      varying vec4 vColor;
      void main(){
        float r=dot(vUv,vUv);
        float fade=max(0.,1.-r);
        gl_FragColor=vec4(vColor.rgb,vColor.a*fade*fade/(1.+7.*r));
        #include <colorspace_fragment>
      }`
  });
}

// The structural steel has a brushed finish. Stainless highlights track the
// camera while translucent sign faces retain their own backlighting.
function civicMaterial(environment){
  const {day,lightField,solarAxis,solarColor}=environment;
  const mat=new T.MeshBasicMaterial({map:paintAtlas(),vertexColors:true,side:T.DoubleSide});
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{day,lightField,solarAxis,solarColor});
    for(const key of ['nearDepth','farDepth','nearVP','farVP','lampA','lampB','occluders','solarWeight','staticSun',
      'beamDepth','beamPower','beamVP','beamDirection'])shader.uniforms[key]=environment[key];
    shader.vertexShader='varying vec3 civicWorld;\n'+shader.vertexShader.replace('#include <worldpos_vertex>',
      '#include <worldpos_vertex>\n civicWorld=(modelMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader=visibilityGLSL+dippedLight+'uniform float day;uniform vec3 solarAxis,solarColor;uniform sampler2D lightField;varying vec3 civicWorld;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 atlasPixel=vec2(vMapUv.x,1.-vMapUv.y)*vec2(${W}.,${H}.);
      vec3 p=civicWorld;
      vec3 viewDir=normalize(cameraPosition-p);
      vec3 n=normalize(cross(dFdx(p),dFdy(p)));
      vec3 base=diffuseColor.rgb;
      float brightness=max(base.r,max(base.g,base.b));
      float distanceToEye=length(cameraPosition-p);
      float fresnel=pow(1.-max(0.,dot(viewDir,n)),3.);
      float fine=1.-smoothstep(12.,54.,distanceToEye);
      vec3 coord=fract(floor(p*vec3(56.,89.,53.))*.1013);
      coord+=dot(coord,coord.zyx+21.99);
      float grain=fract((coord.x+coord.z)*coord.y);
      bool metal=atlasPixel.x>2025.&&atlasPixel.y>302.&&atlasPixel.y<321.;
      bool screen=atlasPixel.x<1136.&&atlasPixel.y<336.;
      bool serviceWall=atlasPixel.y>=1024.;
      bool windowPane=atlasPixel.x<820.&&atlasPixel.y>772.&&!serviceWall;
      float wash=.68+.32*smoothstep(-.6,1.2,p.y);
      if(metal){
        vec3 r=reflect(-viewDir,n);
        float lightDir=dot(n,normalize(vec3(-.4,.7,.48)));
        float spec=pow(max(0.,dot(r,normalize(vec3(.32,.67,-.45)))),28.);
        float reflectSky=smoothstep(-.2,.83,r.y);
        float streak=sin(31.*(p.x*.82+p.z*.23)+sin(p.y*.72));
        vec3 fill=mix(vec3(.28,.35,.46),vec3(.82,.88,.96),lightDir*.5+.5);
        float emit=smoothstep(.57,.94,brightness);
        vec3 sky=vec3(.28,.4,.56)*reflectSky*(.02+.27*fresnel);
        vec3 polished=base*fill*(.92+.11*grain*fine+.042*streak)+sky+vec3(.18*spec);
        diffuseColor.rgb=mix(polished*wash,base*1.65,emit);
      }else if(screen||windowPane){
        diffuseColor.rgb=base*(screen?1.67:1.23)+base*base*.38+fresnel*vec3(.015,.034,.052);
      }else{
        float glow=1.04+.47*smoothstep(.32,.91,brightness);
        diffuseColor.rgb=base*glow*wash*(.92+.09*grain*fine);
      }
      vec2 lookup=(p.xz+vec2(2260.,1760.))/vec2(4860.,3330.);
      vec4 sky=texture2D(lightField,vec2(lookup.x,1.-lookup.y));
      float selfLight=serviceWall?0.:(screen||windowPane)?.89:smoothstep(.44,.84,brightness);
      vec3 bounce=.25*vec3(.6,.81,1.3)+sky.rgb*sky.rgb*.86;
      float visibility=shadeAt(p,n);
      vec3 sunlit=vec3(.62,.77,.95)*(.53+sky.a)+solarColor*max(0.,dot(n,solarAxis))*1.15*visibility;
      diffuseColor.rgb*=mix(mix(bounce*(.58+.42*visibility),sunlit,day),vec3(1.-.31*day),selfLight);
      if(beamPower.w>.001&&p.y<2.8&&selfLight<.8){
        float shine=lowBeams(p,1.)*beamPower.w*(.053+.947*max(0.,dot(n,-beamDirection)));
        diffuseColor.rgb+=base*vec3(1.73,2.08,2.48)*shine;
      }
    `);
  };
  return mat;
}

function exitEleven(b,lights){
  const x=0,z=0;
  const front=x+3.35, back=x-3.35;
  // This opening is also cut into the terrain in surfaces.js. Each tread,
  // riser, end wall and return overlaps its neighbor by a few millimetres.
  const rise=.16,run=.312,start=3.245,count=20;
  for(let k=0;k<count;k++){
    const xx=start-run*k,yy=.066-rise*k;
    const tint=1-k*.039;
    const stone=new T.Color('#aec1c1').multiplyScalar(tint);
    b.flat(xx-run/2,0,run+.004,2.714,yy,stone,stairs);
    b.wall(xx-run,0,0,2.712,yy-rise-.004,rise+.007,'#57656e',stairs);
    b.flat(xx-run+.043,0,.079,2.68,yy+.004,k<2?'#eec357':'#929f9c');
    b.flat(xx-run+.029,0,.014,2.61,yy+.008,'#39474d');
  }
  b.flat(-3.114,0,.4,2.772,-3.132,'#1e333a');
  b.wall(-3.246,0,0,-2.76,-3.21,3.4,'#20373e');
  // A recessed view of the concourse beyond the bottom landing.
  b.wall(-3.239,0,0,-2.51,-3.125,2.35,'#91acbd',lobbySection(.029,.338));
  b.wall(-3.226,0,0,-2.71,-.844,.891,'#6d7e84',stairs);
  b.box(-3.16,0,.114,2.14,-.752,.57,dark,dark,steel);
  b.wall(-3.098,0,0,-2.066,-.706,.481,'#fff',platforms);
  b.box(-3.152,0,.253,2.67,-.877,.065,'#cbe8ed','#d9ebf0','#b0c1cb');
  b.flat(-3.127,0,.16,2.48,-.882,'#e3f4f1');
  for(const s of [-1,1]){
    b.box(-3.164,s*1.222,.186,.133,-3.14,2.303,steel,'#596269','#d3d6c9');
    b.wall(-3.067,s*1.222,0,.029,-3.044,2.046,'#bfcec9');
  }
  b.wall(3.24,0,0,2.76,-.32,.385,'#32444c');
  // Glazed tile and a handrail beside the flight. The orange rail changes
  // height with each stair, rather than vanishing at the surface.
  for(const s of [-1,1]){
    const z=s*1.347;
    b.wall(0,z,s*6.58,0,-3.31,3.58,'#526267',stairs);
    for(let j=0;j<11;j++)b.wall(0,z-s*.007,s*6.53,0,.02-j*.298,.013,'#2b3b45');
    for(let i=-5;i<=5;i++)b.wall(i*.587,z-s*.009,.011,0,-3.22,3.31,'#2a3e49');
    for(const d of [1.205,1.237]){
      const y=d>1.21?.989:.964;
      b.quad([3.2,y,s*d],[-2.95,y-3.141,s*d],[-2.95,y-3.071,s*d],[3.2,y+.07,s*d],d>1.21?'#8f957e':'#e0b266');
    }
    b.quad([3.2,1.034,s*1.205],[-2.95,-2.107,s*1.205],[-2.95,-2.082,s*1.237],[3.2,1.059,s*1.237],'#e4c695');
    for(let k=0;k<20;k+=4){
      b.box(3.11-k*run,s*1.22,.044,.048,.055-k*rise,.922,steel,metal);
      b.box(3.11-k*run,s*1.22,.123,.107,.057-k*rise,.025,metal,steel);
    }
    b.box(-3.275,z,.14,.133,.052,1.04,metal,steel);
    b.box(0,s*1.36,6.76,.095,.055,.095,'#53636b',metal);
  }
  // The back of this entrance is closed off with a ventilated steel skirt.
  b.box(-3.287,0,.132,2.82,.051,1.01,dark,steel);
  for(let i=0;i<11;i++)b.wall(-3.213,0,0,-2.76,.13+i*.083,.041,'#596a6e');
  b.box(-3.282,0,.19,2.85,1.054,.075,steel,metal,'#aac0bd');
  b.box(3.33,0,.174,2.75,.053,.041,'#b99b64');
  for(const s of [-1,1]){
    const edge = z+s*1.46;
    b.box(x,edge,6.8,.18,.06,.26,metal,dark,steel);
    b.box(x,edge,6.75,.1,.89,.065,steel,metal,'#c5d8ce');
    b.box(x,edge,6.8,.13,2.61,.14,metal,dark);
    b.box(x,edge-s*.12,6.7,.085,2.55,.057,'#e6fff9','#fff','#fff');
    for(let i=0;i<=4;i++){
      const a=back+i*1.675;
      b.box(a,edge,.085,.12,.29,2.37,steel,metal);
      if(i<4)b.wall(a+.8375,edge,s*1.56,0,.32,.53,'#436d71');
    }
  }
  b.box(x,z+1.46,4.92,.19,1.07,1.47,metal,dark);
  for(const s of [-1,1])b.wall(x,z+1.46+s*.105,s*4.78,0,1.14,1.36,'#fff',panel);
  // Teal glazed barrel canopy with narrow silver arch ribs.
  const arch=(i,r)=>[z+1.62*Math.sin(i*Math.PI/12)*r,2.73+.76*Math.cos(i*Math.PI/12)*r];
  for(let i=-6;i<6;i++){
    const [z1,y1]=arch(i,1),[z2,y2]=arch(i+1,1);
    b.quad([back,y1,z1],[front,y1,z1],[front,y2,z2],[back,y2,z2],
      ['#1b5760','#24737b','#31918d','#398e89','#4a9d98','#5ab0a1'][Math.min(i+6,5-i)]);
    for(const a of [back,front])b.quad([a,2.72,z1],[a,2.72,z2],[a,y2,z2],[a,y1,z1],'#386763');
    for(let k=0;k<=4;k++){
      const a=back+k*1.675;
      b.quad([a-.05,y1+.03,z1],[a+.05,y1+.03,z1],[a+.05,y2+.03,z2],[a-.05,y2+.03,z2],'#9ebbbb');
    }
  }
  for(const s of [-1,1]){
    const a=x+s*3.35;
    b.box(a,z,.16,3.29,2.36,.92,dark,dark,'#588783');
    b.wall(a+s*.087,z,0,-s*3.2,2.41,.8,'#fff',subway);
    lights.glow(a+s*.12,2.58,z,1.01,[.35,1,.67],.105);
  }
  // Thin extrusions and dark return seams keep the luminous acrylic
  // separate from the brushed-steel casing at close range.
  for(const s of [-1,1]){
    const end=x+s*3.35;
    for(const k of [-1,1])b.box(end+s*.027,1.608*k,.207,.044,2.36,.933,metal,steel);
    for(const y of [2.346,3.228])b.box(end+s*.05,0,.139,3.264,y,.054,'#2b393a','#68726f',steel);
    b.box(end-s*.172,0,.19,2.735,2.502,.06,metal,steel);
    b.flat(end-s*.172,0,.129,2.56,2.496,'#daf7fa');
    for(const k of [-1,1]){
      const v=1.46*k;
      b.box(end,v,.117,.129,.065,2.27,'#62707c','#77868d');
      b.box(end,v,.148,.173,.061,.232,metal,steel);
      b.box(end,v,.161,.188,.277,.021,steel);
    }
  }
  const px=front+.32,pz=z+1.4;
  b.box(px,pz,.18,.16,.06,4.78,steel,metal);
  b.box(px,pz,.2,1.03,3.21,1.55,dark,dark,dark);
  for(const s of [-1,1])b.wall(px+s*.108,pz,0,-s,3.25,1.45,'#fff',pylon);
  lights.glow(px,4.25,pz,1.35,[1,.62,.12],.135);
  for(let i=0;i<7;i++) b.flat(front+.33,z+(i-3)*.4,.4,.4,.079,'#fff',paving);
}

function gantry(b,lights,place,width,oneway){
  const x=0,s=1,pole=width/2+.45,zc=oneway?0:width*.245;
  b.box(x,pole,.29,.28,0,8.04,steel,metal);
  b.box(x,pole,.38,.38,0,.65,dark,metal);
  for(const y of [5.95,7.72])b.box(x,(pole+zc-4.5)/2,.19,pole-zc+4.5,y,.19,steel,metal);
  b.box(x,zc,.37,9.1,5.68,2.69,dark,metal);
  b.wall(x-s*.197,zc,0,s*9,5.72,2.59,'#fff',direction(place));
  b.box(x,pole-.74,.29,1.36,5.97,1.36,metal,dark);
  b.wall(x-s*.155,pole-.74,0,s*1.35,5.98,1.34,'#fff',speed);
  for(let i=-2;i<=2;i++)b.box(x+s*.24,zc+i*1.88,.12,.08,5.73,2.55,metal,steel);
  for(const y of [6.07,7.76])b.box(x+s*.32,zc,.1,9.03,y,.12,metal,dark);
  for(const a of [-2.8,2.8]){
    b.box(x-s*.55,zc+a,1.18,.11,5.6,.1,metal,steel);
    b.box(x-s*1.03,zc+a,.31,.88,5.61,.14,'#c3f8ff','#bcf1fe');
    lights.glow(x-s*1.08,5.73,zc+a,1.18,[.52,.92,1],.33);
  }
  b.box(x,pole,.26,.21,7.88,1.44,metal,steel);
  b.box(x,pole-2.81,.14,5.94,8.58,1.33,metal,dark);
  b.wall(x-s*.079,pole-2.81,0,s*5.86,8.61,1.27,'#fff',boulevard);
}

// The limits of this recessed lobby match the civic building collision box.
function plazaLobby(b,lights){
  const x=0,z=-14.7,front=-9.9;
  b.box(x,z,23.4,9.6,.025,7.1,'#1f3240','#1e3542',metal);
  for(const s of [-1,1]){
    b.wall(s*11.72,z,0,-s*9.36,.2,5.15,'#bfd6d5',lobbySection(s>0?0:.681,.318));
    b.wall(s*7.72,front+.02,7.78,0,.2,5.15,'#d9ecf1',lobbySection(s>0?.654:0,.346));
    b.wall(s*5.78,z-4.82,-11.4,0,.2,5.12,'#a6c3c8',lobbySection(s>0?.5:0,.5));
    for(let j=0;j<5;j++)b.box(s*11.72,z+(j-2)*2.34,.105,.112,.06,5.37,dark,steel);
    for(let j=0;j<=4;j++){
      const u=s*(3.81+j*1.94);
      b.box(u,front+.055,.115,.125,.08,5.35,metal,dark);
      b.box(u,front+.126,.045,.025,.1,5.3,steel,metal);
    }
    b.box(s*7.74,front+.116,7.77,.036,1.36,.072,'#dfeeee');
    b.box(s*7.74,front+.116,7.77,.036,3.37,.072,metal);
    b.box(s*4.07,front+.23,.36,.47,.05,6.77,'#74828b',metal);
    b.box(s*4.07,front+.484,.045,.046,.15,5.67,'#ffeeaf');
    for(const y of [5.51,5.76,6.01,6.26,6.51,6.76])b.box(s*8.02,front+.084,7.28,.135,y,.063,steel,metal);
    lights.glow(s*4.07,4.6,front+.65,2.14,[1,.71,.37],.27);
  }
  b.wall(0,front+.023,7.6,0,.18,5.14,'#f4fcff',lobbySection(.346,.308));
  coexDoorFrames((u,v,w,d,y,h,trim)=>{
    b.box(u,v,w,d,y,h,trim?steel:dark,trim?dark:steel);
  });
  // Short glass-mounted pulls sit inside the frame depth. There is no
  // chest-height handle collider to snag a passing ankle or a bumper.
  for(const i of [-2,-1,1,2]){
    const u=i*1.88-Math.sign(i)*.183;
    b.box(u,front+.099,.039,.036,.97,.76,'#dfc998',metal);
    for(const y of [1.015,1.662])b.box(u,front+.054,.031,.065,y,.029,metal);
  }
  b.box(0,front+.22,8.36,.47,4.24,.28,dark,metal);
  b.box(0,front+.43,8.38,.077,4.255,.047,'#d7fff8');
  b.box(0,front+.2,8.2,.45,5.16,1.74,dark,metal);
  b.wall(0,front+.438,8.1,0,5.23,1.61,'#fff',plaza);
  b.box(0,front+.25,23.7,.68,6.98,.12,steel,metal);
  b.box(0,front+.71,8.1,.65,.025,.083,metal);
  for(const x of [-2.5,2.5])lights.glow(x,4.28,front+.48,1.92,[.54,.95,1],.32);
}

function plazaScreen(b,lights){
  const x=0,z=-12;
  // A continuous media wall bends around the corners of the existing portico.
  const path = [[-15,-7],[-15,3]];
  for(let i=1;i<=9;i++){
    const a=Math.PI/2*i/9;
    path.push([-9-6*Math.cos(a),3+6*Math.sin(a)]);
  }
  path.push([9,9]);
  for(let i=1;i<=9;i++){
    const a=Math.PI/2*i/9;
    path.push([9+6*Math.sin(a),3+6*Math.cos(a)]);
  }
  path.push([15,-7]);
  const length = k=>Math.hypot(path[k][0]-path[k-1][0],path[k][1]-path[k-1][1]);
  const total=path.slice(1).reduce((s,_,i)=>s+length(i+1),0);
  let u=0;
  for(let i=1;i<path.length;i++){
    const [ax,az]=path[i-1],[bx,bz]=path[i],du=cityArt[2]*length(i)/total;
    const strip=(y,h,r,color,uv)=>b.wall(x+(ax+bx)*r/2,z+(az+bz)*r/2,(bx-ax)*r,(bz-az)*r,y,h,color,uv);
    strip(7.53,1.05,1.003,metal);
    strip(8.55,11.8,1,'#fff',[u-1.2,0,du+2.4,cityArt[3]]);
    strip(20.35,.65,1.002,'#89acc0');
    strip(8.18,.09,1.005,'#b1f8ff');
    strip(20.51,.13,1.005,'#e4f9ff');
    b.quad([x+ax,7.54,z+az],[x+bx,7.54,z+bz],[x,7.54,z],[x,7.54,z],metal);
    b.quad([x+ax,20.99,z+az],[x+bx,20.99,z+bz],[x,20.99,z],[x,20.99,z],dark);
    u+=du;
  }
  b.wall(x,z-7,-30,0,7.5,13.5,dark);
  b.box(x,z-3.5,30,7,7.48,.25,metal);
  b.wall(x,z-7.1,-12,0,12,2.3,'#fff',plaza);
  for(const s of [-1,1]){
    for(const k of [3.2,8.35,13]){
      b.box(x+s*k,z-1,.27,11,7.18,.3,steel,metal);
      b.box(x+s*k,z-1,.14,9.75,7.14,.07,'#fcdeb3','#fff');
      lights.glow(x+s*k,7.09,z+3.3,2.14,[.94,.77,.54],.126,false,true);
    }
    // The angled braces sit at the two outer edges of the plaza.
    for(const dz of [-6.6,2.8]){
      const px=x+s*13.6;
      for(const a of [-1,1]){
        const high=px+a*1.5;
        b.quad([px-.18,.07,z+dz],[px+.18,.07,z+dz],[high+.18,7.5,z+dz],[high-.18,7.5,z+dz],steel);
        b.quad([px+.18,.07,z+dz],[px+.18,.07,z+dz+.34],[high+.18,7.5,z+dz+.34],[high+.18,7.5,z+dz],metal);
      }
    }
    b.box(x+s*13.6,z+7,.44,.48,0,4.8,dark,metal);
    b.box(x+s*13.6,z+7,.47,.5,3,.1,'#9fedff','#9fedff');
    lights.glow(x+s*13.6,3,z+7.27,1.33,[.27,.84,1],.47);
  }
  // A broad wash beneath the illuminated screen, kept off the driving lanes.
  lights.glow(x,.078,z+9.35,7.5,[.27,.45,.75],.062,true);
}

// The convention hall's service side occupies the adjoining enclosed parcel.
// All the shutters and roof details share the existing street material.
function freightHall(b,lights){
  const blue='#1e3445',shell='#4a5c6b';
  // The rubber guards wrap each exposed face inside its physical footprint.
  freightPiers((x,z,w,d,y,h)=>{
    const s=Math.sign(z+79),front=z+s*d*.5;
    b.box(x,z,w,d,y,h,'#566777',metal);
    b.wall(x,front+s*.002,s*w,0,y,1.29,'#dac7a6',fender);
    for(const sign of [-1,1]){
      b.wall(x+sign*(w*.5+.002),z+s*.111,0,-.204*sign,y,1.29,'#efe3ce',fender);
      b.wall(x+sign*(w*.5+.003),z+s*.111,0,-.204*sign,1.354,.033,'#222420');
    }
    b.wall(x,front+s*.003,s*w,0,1.354,.033,'#34393c');
    b.wall(x,front+s*.003,s*w,0,1.39,.042,'#909189');
  });
  freightSidePiers((x,z,w,d,y,h)=>b.box(x,z,w,d,y,h,'#607583',metal));
  b.box(0,-79,166,118,.025,23.84,shell,'#354858','#354856');
  b.box(0,-79,166.8,118.8,23.8,.62,steel,metal,'#172533');
  b.box(0,-79,166.8,118.8,8.2,.56,'#192a38',dark);
  b.box(0,-79,166.9,118.9,8.75,.09,'#a6d7da');
  b.box(0,-79,166.8,118.8,19.86,.44,'#253d4b',metal);
  for(const s of [-1,1]){
    const z=-79+s*59.024;
    for(let k=-11;k<=11;k++){
      const x=k*7.2;
      const bay=s>0&&Math.abs(k)<=5;
      if(!bay){
        const tint=['#beb9ad','#d9dbdf','#b8c3ce'][(k+11)%3];
        for(let j=0;j<2;j++){
          const u=x+s*(j-.5)*3.59;
          b.wall(u,z,3.59*s,0,.033,1.06,tint,dockLip);
          b.wall(u,z,3.59*s,0,1.093,1.62,tint,ribbing);
          if(Math.abs(k)<=8)b.wall(u,z,3.59*s,0,2.713,5.48,tint,ribbing);
        }
        if(k%3===0)b.wall(x+s*2.61,z+s*.017,.56*s,0,1.48,.35,'#e0ded1',dockLabel);
      }
      b.wall(x,z,7.08*s,0,9,10.68,k%3?'#1f3545':'#243b4a');
      b.wall(x,z+s*.036,7.04*s,0,15.22,3.97,k%4?'#325367':'#587278');
      b.wall(x,z+s*.061,6.86*s,0,17.25,.063,'#a5c8c3');
      for(const i of [-1,0,1])b.wall(x+i*2.36,z+s*.072,.087*s,0,9,10.68,'#5b717d');
      b.wall(x,z+s*.05,7*s,0,20.55,2.84,'#445d6c');
      b.wall(x,z+s*.08,7*s,0,21.56,.076,'#203443');
      if(Math.abs(k)>8){
        b.wall(x,z+s*.036,6.83*s,0,10.13,4.49,'#9cb1bc',lobbySection(.19+.109*((k+11)%4),.21));
        b.wall(x,z+s*.085,7.02*s,0,14.67,.106,'#829399');
        b.wall(x,z+s*.076,7.02*s,0,9.97,.113,'#657c86');
        for(const n of [-1,1])b.wall(x+n*2.15,z+s*.046,2.54*s,0,2.8,3.23,'#4a606b',lobbySection(.333+.08*n,.132));
        for(let j=0;j<5;j++)b.wall(x,z+s*.036,6.97*s,0,.52+j*1.61,.057,'#24303b');
      }
    }
    for(let i=0;i<17;i++){
      const z=-23.47-i*6.94;
      b.wall(83.025*s,z,0,-6.86*s,8.97,10.8,'#203847');
      b.wall(83.04*s,z,0,-6.81*s,14.8,4.4,i%6?'#425e6f':'#6c8286');
      // The side overlooking Yeongdong-daero has a high public gallery
      // behind the mullions, broken by the cores of two service stairs.
      const core=i===3||i===9||i===14;
      if(!core){
        const ix=(i*5+7)%7;
        const terrace=lobbySection(.249+.079*ix,.214);
        b.wall(83.059*s,z,0,-6.8*s,10.1,4.27,i%4>0?'#a9c3d3':'#55768b',terrace);
        b.wall(83.069*s,z,0,-6.8*s,14.39,.117,'#b3b7ad');
        b.wall(83.066*s,z,0,-6.8*s,10.02,.083,'#17212e');
        for(const k of [-1,1]){
          b.box(83.104*s,z+k*1.15,.138,.095,9.04,10.69,'#627581','#385260');
          b.wall(83.179*s,z+k*1.15,0,-.025*s,9.04,10.69,'#98a6aa');
        }
        b.wall(83.099*s,z,0,-6.84*s,17.32,.093,'#7595a2');
      }else{
        b.wall(83.06*s,z,0,-6.68*s,9.06,10.57,'#142431');
        for(let j=0;j<12;j++)b.wall(83.084*s,z,0,-6.48*s,9.62+j*.81,.154,'#647887');
      }
      const gallery=(i<3||i>=5&&i<=7||i>=12&&i<=13);
      if(gallery){
        const section=i<3?i:i<=7?i-5:i-12;
        const piece=i<3?lobbySection((s<0?2-section:section)*.324+.009,.323)
          :lobbySection(.314+section*.167,.166);
        b.wall(83.026*s,z,0,-6.79*s,.56,5.46,i<3?'#b1bfc7':'#607786',piece);
        b.wall(83.061*s,z,0,-6.81*s,2.78,.071,'#283842');
        for(const n of [-1,1])b.wall(83.074*s,z+n*1.14,0,-.096*s,.47,5.66,'#1a2e39');
        b.box(83.21*s,z,.83,6.94,6,.32,'#344753','#82909a');
        b.wall(83.63*s,z,0,-6.81*s,6.144,.052,'#c9bda1');
        b.wall(83.066*s,z,0,-6.83*s,.18,.367,'#1c2831');
      }else{
        for(let j=1;j<8;j++)b.wall(83.021*s,z,0,-6.79*s,j*.997,.042,'#273944');
        for(const n of [-1,1])b.wall(83.029*s,z+n*1.16,0,-.032*s,.06,8.08,'#223644');
        if(i%4===0){
          b.wall(83.041*s,z,0,-5.7*s,1.18,2.57,'#172938');
          for(let j=0;j<9;j++)b.wall(83.076*s,z,0,-5.56*s,1.34+j*.263,.082,'#556369');
        }
      }
    }
    b.box(83.14*s,-32.3,.34,14.23,15.396,3.312,'#243847');
    b.wall(83.36*s,-32.3,0,-13.98*s,15.5,3.088,'#efeeee',plaza);
    b.box(82.1*s,-77,1.78,113,24.31,.57,'#68757c',dark);
    for(let j=0;j<6;j++)b.box(81.8*s,-31-j*18.34,1.22,11.51,24.8,1.21,metal,steel);
    for(let k=-4;k<=4;k++){
      const x=k*15.4;
      b.box(x,-79+s*36,9.5,15.7,24.15,2.9,'#586770',metal);
      for(let j=0;j<5;j++)b.wall(x,-79+s*43.89,8.44*s,0,24.49+j*.44,.21,dark);
    }
  }
  // High clerestory over the covered loading bays.
  b.box(0,-18.55,88,3.7,7.11,.74,blue,metal);
  b.box(0,-16.66,88,.12,7.58,.13,'#8abdc1');
  for(let i=-5;i<=5;i++){
    const x=i*7.2;
    b.wall(x,-19.924,5.95,0,.05,5.91,'#f0eee1',cargo);
    for(let j=0;j<3;j++)b.wall(x,-19.919,5.59,0,.15+j*.852,.852,'#b5bcc3',shutterSlats);
    b.wall(x,-19.917,5.61,0,.059,.101,'#161b1e');
    b.wall(x,-19.916,5.59,0,.161,.025,'#929486');
    if(i%2===0)b.wall(x+1.98,-19.912,.72,0,1.5,.446,'#deddd6',dockLabel);
    b.box(x,-19.62,6.05,.77,5.9,.42,dark,metal);
    for(const s of [-1,1]){
      b.box(x+s*3.08,-19.77,.22,.54,.07,6.3,'#27333b',metal);
      b.box(x+s*3.08,-19.38,.23,.22,.065,1.55,stripe,metal);
      b.box(x+s*3.08,-19.38,.24,.236,.62,.42,dark,metal);
      b.flat(x+s*2.93,-14.76,.105,8.4,.037,'#d9c176');
    }
    b.box(x,-18,3.4,.23,7.01,.14,'#f8efe0','#f8efe0');
    lights.glow(x,6.92,-18,2.23,[.66,.93,1],.5);
    lights.glow(x,.036,-16,4.9,[.55,.82,1],.14,true);
    b.box(x+2.44,-19.25,.29,.18,4.86,.29,i%3===2?'#59edac':'#f1aa63',metal);
  }
  b.box(0,-19.65,22.6,.88,10.82,4.82,dark,metal);
  b.wall(0,-19.19,22.3,0,11,4.46,'#fff',logistics);
  for(const s of [-1,1]){
    b.box(s*57.5,-19.72,14.4,.7,8.92,10.8,'#192f3d',metal);
    for(let i=0;i<14;i++)b.box(s*57.5,-19.322,13.6,.17,9.4+i*.71,.22,steel,dark);
  }
}

function valetBays(b){
  const paint='#9dabb1';
  for(const x of [-3.68,16.86]){
    b.flat(x,-28.2,5.2,36.5,.022,'#222f36');
    for(let i=0;i<=13;i++)b.flat(x,-10.25-i*2.76,5.14,.118,.04,paint);
    b.flat(x+(x<0?-2.5:2.5),-28.2,.12,35.88,.045,paint);
  }
  // Ticket dispenser and folded barrier beside the existing pillar.
  b.box(6.58,-3.58,.58,.67,.067,1.36,dark,metal);
  b.box(6.58,-3.58,.63,.71,1.42,.25,stripe,metal);
  b.box(6.58,-3.23,.36,.045,.95,.19,'#67c7c3',dark);
  b.box(6.58,-3.24,.38,.06,.81,.042,steel,dark);
  b.box(6.27,-3.61,.1,.18,1.14,3.36,'#c9d6d4',steel);
  for(let j=0;j<5;j++)b.box(6.27,-3.61,.11,.19,1.75+j*.57,.28,'#d84f36','#a7362d');
}

function portico(b,lights,loading){
  if(loading)freightHall(b,lights);else valetBays(b);
  const x=loading?0:.48,s=1,dz=-5.8,w=loading?16.8:13.9;
  b.box(x,dz,w,7.08,4.53,.43,dark,metal,steel);
  b.box(x,dz,w+.15,7.15,4.94,.088,loading?stripe:'#91dfff');
  for(const a of [-1,1]){
    for(const end of [-1,1]){
      const px=x+a*(w/2-.42),pz=dz+end*3.15;
      b.box(px,pz,.23,.28,0,4.55,metal,steel);
      b.box(px,pz,.31,.33,.16,.75,stripe,metal);
    }
    b.box(x+a*5.4,dz,4.65,.24,4.46,.09,'#fcf0da','#fff');
    lights.glow(x+a*5.4,4.39,dz,3.54,[.84,.93,1],.5);
    lights.glow(x+a*5.4,.075,dz,5.2,[.47,.79,1],.23,true);
  }
  b.box(x,dz+s*3.62,8,.24,3.67,1.8,dark);
  b.wall(x,dz+s*3.76,s*7.78,0,3.72,1.67,'#fff',service(loading?1:0));
  if(loading){
    for(const k of [-1,0,1])b.flat(x+5.3*k,dz-s*3.19,4.65,.69,.075,'#fff',chevrons);
  }else{
    b.box(x-6.4,dz,.26,.26,0,7.25,steel);
    b.box(x-6.4,dz,2.08,.25,5.11,2.08,dark);
    b.wall(x-6.4,dz+.14,2,0,5.15,2,'#fff',parking);
  }
}

function bench(b,x,z,s){
  for(const a of [-1,1])b.box(x+a*.83,z,.105,.49,.06,.39,dark);
  for(let i=0;i<4;i++)b.box(x,z+(i-1.5)*.135,2.2,.108,.43,.071,'#886043',metal,i%2?'#b77d50':'#ae784f');
  for(const a of [-1,1])b.box(x+a*.83,z-s*.24,.09,.1,.41,.63,dark);
  for(let i=0;i<3;i++)b.box(x,z-s*.235,2.23,.08,.63+i*.14,.12,i%2?'#906345':'#a87245',dark,'#bc8d5a');
}

function busStop(b,lights,x,z,s){
  b.box(x,z,6.98,1.97,2.94,.24,metal,dark);
  b.box(x,z+s*.975,7.05,.12,3.09,.11,'#64efbd',steel);
  b.box(x,z+s*.97,3.46,.12,2.46,.65,dark);
  b.wall(x,z+s*1.04,s*3.36,0,2.47,.63,'#fff',service(2));
  for(const a of [-1,1]){
    b.box(x+a*3.25,z-s*.73,.125,.13,0,3,dark);
    b.box(x+a*2,z,1.47,.09,2.88,.07,'#f8ffee');
    lights.glow(x+a*2,2.78,z,1.65,[.72,.96,1],.28);
  }
  bench(b,x,z-s*.32,s);
  b.box(x+s*2.3,z-s*.63,.08,.095,0,2.97,metal);
  b.box(x+s*2.3,z-s*.63,1.24,.12,.35,1.92,dark);
  b.wall(x+s*2.3,z-s*.556,s*1.18,0,.43,1.78,'#fff',timetable);
}

function footbridge(b,lights){
  // Spans Tancheon just beyond the overlook.
  const x=0,z=0;
  // Carry the same deck clear over the west bank roads before descending.
  b.box(-101.5,z,47,9,5.2,1.4,'#32455e',dark,steel);
  for(const d of [-4.3,4.3]){
    for(const y of [5.91,7.42])b.box(-101.5,z+d,47,.15,y,.12,'#dcbea5');
    for(let i=0;i<11;i++)b.box(-80-i*4.2,z+d,.09,.1,6.6,.84,steel);
  }
  for(const s of [-1,1]){
    const start=s<0?-125:78,finish=start+s*36;
    b.quad([start,6.6,-4.5],[finish,.11,-4.5],[finish,.11,4.5],[start,6.6,4.5],steel);
    for(const d of [-4.5,4.5]){
      b.quad([start,.03,d],[finish,.03,d],[finish,.11,d],[start,6.6,d],'#344b5e');
      for(const h of [0,.95])
        b.quad([start,6.6+h,d],[finish,.11+h,d],[finish,.21+h,d],[start,6.7+h,d],'#c4afa1');
      for(let i=0;i<=10;i++)b.box(start+s*i*3.6,d,.1,.1,6.6-i*.649,1.03,steel);
    }
    b.box(start+s*.52,0,.96,8.98,.016,6.15,metal,dark);
    b.box(finish,0,.22,8.92,.1,.74,metal,dark);
    b.wall(finish+s*.125,0,0,-8.83*s,.21,.57,'#fff',chevrons);
  }
  b.box(x,z,156,9,5.2,1.4,'#32455e',dark,steel);
  for(const d of [-4.3,4.3]){
    b.box(x,z+d,156,.16,7.42,.1,'#dcbea5');
    b.box(x,z+d,156,.16,5.91,.13,'#edb368');
    for(let k=-18;k<=18;k++)b.box(x+k*4.2,z+d,.09,.1,6.6,.84,steel);
    for(let k=0;k<32;k++){
      const a=k*Math.PI/32,h=a+Math.PI/32;
      const ax=x-65*Math.cos(a),bx=x-65*Math.cos(h),ay=6+24*Math.sin(a),by=6+24*Math.sin(h);
      b.quad([ax,ay,z+d],[bx,by,z+d],[bx,by+1.2,z+d],[ax,ay+1.2,z+d],'#80a9bc');
      b.quad([ax,ay,z+d-.03],[bx,by,z+d-.03],[bx,by+.19,z+d-.03],[ax,ay+.19,z+d-.03],'#88d9fd');
      if(k%2===1)b.box(ax,z+d,.105,.105,6.6,ay-6.6,'#91b0c0');
      if(k%4===2)lights.glow(ax,ay,z+d-.3,4,[.16,.56,1],.72);
    }
  }
  for(const s of [-1,1])b.box(x+s*65,z,3.6,10,0,5.22,'#59727c');
  for(let j=-6;j<=6;j++){
    const px=x+11.5*j;
    b.box(px,z-3.8,.13,.13,6.5,4.3,metal);
    b.box(px,z-3.8,.67,.17,10.75,.18,'#fff6cc');
    lights.glow(px,10.9,z-3.95,3.8,[1,.67,.29],.62);
    lights.glow(px,.089,z-5.3,4.8,[.98,.42,.13],.33,true);
  }

}

// A small kinetic bronze in the open plaza. The pedestal is off the public path.
function ribbon(b,lights){
  const x=-10.6,z=-2.2;
  b.box(x,z,3.7,2.99,.04,.48,dark,metal);
  b.box(x,z,3.25,2.52,.52,.12,'#ffcb85');
  lights.glow(x,.72,z+1.31,2.2,[1,.43,.13],.51);
  const ring=new T.Mesh(new T.TorusKnotGeometry(1.13,.26,112,10,2,3),
    new T.MeshStandardMaterial({color:'#e5a04d',metalness:.83,roughness:.19}));
  ring.geometry.rotateX(.55);
  ring.geometry.computeBoundingBox();
  ring.position.set(x,.645-ring.geometry.boundingBox.min.y,z);
  return ring;
}


// Each frontage is built in a local frame and baked directly into its sector.
// +Z points out of a building, or toward the right-hand curb for road props.
function place(p,x,z,angle=p.yaw){
  const a=Math.cos(angle),b=Math.sin(angle);
  return {x:p.x+x*a+z*b,z:p.z-x*b+z*a};
}
function frame(section,origin,yaw=origin.yaw){
  const a=Math.cos(yaw),b=Math.sin(yaw);
  const point=([x,y,z])=>[origin.x+a*x+b*z,y,origin.z-b*x+a*z];
  const local=Object.create(Section.prototype);
  local.quad=(p,q,r,s,col,rect)=>{
    const target=rect===contact?section.shadow:section.mesh;
    target.quad(point(p),point(q),point(r),point(s),col,rect);
  };
  const glow=(x,y,z,...rest)=>section.lamps.glow(...point([x,y,z]),...rest);
  return [local,{glow}];
}

// Satin vinyl, alloy, paint and mirror glass stay in the same draw call.
// Capture the street in the smooth surfaces, never in the painted decals.
const baseTrim=[.57,.11,.035];
const finish=(color,...coat)=>Object.assign(new T.Color(color),{coat});
function scooterPaint(map,environment){
  const material=new T.MeshStandardMaterial({map,vertexColors:true,side:T.DoubleSide});
  material.onBeforeCompile=shader=>{
    shadeStandard(shader);
    shader.uniforms.wet=environment.wet;
    shader.uniforms.streetProbe=environment.streetProbe;
    shader.vertexShader='attribute vec3 finish; varying vec3 coating,localPos;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      coating=finish;localPos=position;
    `);
    shader.fragmentShader='varying vec3 coating,localPos;uniform float wet;uniform samplerCube streetProbe;\n'+shader.fragmentShader
      .replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        roughnessFactor=max(.07,coating.x*(1.-wet*.28));
      `)
      .replace('#include <metalnessmap_fragment>',`
        #include <metalnessmap_fragment>
        metalnessFactor=coating.y;
      `)
      .replace('#include <opaque_fragment>',`
        vec3 eye=normalize(cameraPosition-streetPoint);
        vec3 bounce=reflect(-eye,streetNormal);
        float fresnel=pow(clamp(1.-abs(dot(streetNormal,eye)),0.,1.),3.);
        float reach=length(cameraPosition-streetPoint);
        vec2 uv=vec2(localPos.x+.63*localPos.z,localPos.y-.66*localPos.z);
        vec2 cell=uv*vec2(185.,152.);
        float speck=fract(52.982*fract(dot(floor(cell),vec2(.06711,.00584))));
        float closeUp=1.-smoothstep(1.3,4.5,reach);
        vec2 drop=fract(cell)-.5;
        float bead=(1.-smoothstep(.011,.092,dot(drop,drop)))*step(.86,speck)*wet*closeUp;
        bounce.xy+=drop*bead*.95;
        vec3 glint=textureLod(streetProbe,bounce,roughnessFactor*4.4).rgb;
        glint/=1.+.51*glint;
        float pane=step(.84,coating.z);
        float gloss=coating.z*(.72+fresnel*.8)+wet*(.039+.22*fresnel)+.29*bead;
        outgoingLight*=.93+.16*(speck-.5)*closeUp;
        outgoingLight+=glint*gloss;
        outgoingLight=mix(outgoingLight,(glint*1.74+.021)*vec3(.8,.96,1.),pane);
        #include <opaque_fragment>
      `);
  };
  return material;
}

// Static detail close to a wall has its own short draw distance. The wheels,
// fairings, fork and cargo case all share the sign atlas and a single mesh.
const scooterLean=variant=>variant%2?-.073:.073;
function courier(b,variant){
  const tau=2*Math.PI,{sin,cos,pow,abs,sign}=Math;
  const rubber=finish('#101316',.73,.015,.016),tyre=finish('#191c21',.71,.04,.019);
  const alloy=finish('#9ca5a4',.28,.77,.34),rim=finish('#414c55',.34,.56,.154),gunmetal=finish('#29323b',.41,.47,.107);
  const chrome=finish('#b1bfc2',.16,.87,.7),silver=finish('#516069',.078,.97,.98),optic=finish('#1b2738',.125,.63,.54);
  const body=finish(['#617c85','#9b3126','#164051','#9e5d29'][variant%4],.238,.54,.325);
  const cargoColor=['#2b343d','#292d37','#35414a','#2b3a40'][variant%4];
  // A scooter rests on its side stand, just off vertical.
  const lean=scooterLean(variant),L=cos(lean),R=sin(lean);
  const turn=([x,y,z])=>[x,.064+y*L-z*R,y*R+z*L];
  const m=Object.create(Section.prototype);
  const quad=m.quad=(a,c,d,e,tint,rect)=>b.quad(turn(a),turn(c),turn(d),turn(e),tint,rect);
  const part=(x,z,y,w,d,h,...colors)=>m.box(x,z,w,d,y,h,...colors);
  const join=(a,c,tint)=>{
    for(let j=0;j<a.length;j++){
      const k=(j+1)%a.length;
      quad(a[j],a[k],c[k],c[j],tint);
    }
  };
  // Superellipse sections give the vinyl seat and case rounded corners.
  function skin(rows,tint,exp=1,n=20){
    const curve=t=>sign(t)*pow(abs(t),exp);
    let prev;
    for(const [x,y,h,w,z=0] of rows){
      const ring=Array.from({length:n},(_,k)=>[x,y+h*curve(sin(tau*k/n)),z+w*curve(cos(tau*k/n))]);
      if(prev)join(prev,ring,tint);prev=ring;
    }
  }
  function tube(a,c,r,tint,n=6){
    const p=new T.Vector3(...a),q=new T.Vector3(...c);
    const f=q.clone().sub(p).normalize();
    const u=f.clone().cross(Math.abs(f.y)>.9?new T.Vector3(1,0,0):new T.Vector3(0,1,0)).normalize();
    const v=f.clone().cross(u);
    const ring=o=>Array.from({length:n},(_,i)=>o.clone().addScaledVector(u,r*cos(tau*i/n)).addScaledVector(v,r*sin(tau*i/n)).toArray());
    const first=ring(p),last=ring(q);
    join(first,last,tint);
    for(let j=1;j<n-1;j++){
      quad(first[0],first[j],first[j+1],first[0],tint);
      quad(last[0],last[j],last[j+1],last[0],tint);
    }
  }
  function wheel(x){
    const y=.251,n=32;
    const ring=(r,z)=>Array.from({length:n},(_,i)=>[x+cos(tau*i/n)*r,y+sin(tau*i/n)*r,z]);
    let prev=ring(.175,-.039);
    for(const [r,z,color] of [[.19,-.052,tyre],[.229,-.047,tyre],[.253,-.023,rubber],[.253,.023,rubber],[.229,.047,tyre],[.19,.052,tyre],[.175,.039,tyre],[.175,-.039,gunmetal]]){
      const next=ring(r,z);join(prev,next,color);prev=next;
    }
    for(const s of [-1,1]){
      join(ring(.174,s*.042),ring(.153,s*.042),alloy);
      join(ring(.153,s*.042),ring(.154,s*.024),rim);
      for(let j=0;j<5;j++){
        const a=tau*j/5;
        const p=(r,d)=>[x+cos(a+d)*r,y+sin(a+d)*r,.031*s];
        quad(p(.048,-.32),p(.16,.01),p(.16,.205),p(.048,.35),rim);
      }
    }
    tube([x,y,-.057],[x,y,.057],.066,gunmetal,10);
    tube([x,y,-.07],[x,y,-.06],.104,alloy,12);
    tube([x,y,-.095],[x,y,.095],.022,'#b8bbb7');
    for(const s of [-1,1])join(ring(.209,s*.054),ring(.213,s*.054),'#30383c');
    if(x>0)part(x-.064,-.072,y+.007,.05,.05,.093,'#935739','#7a5831','#b89257');
    b.flat(x,0,.532,.291,.074,'#080f12',contact);
    // Slightly arched mudguard and rolled hem above the front tire.
    const f=x>0;
    const arc=(i,r,z)=>{
      const a=.41+(f?.27:.04)+(f?2.18:1.79)*i/10;
      return [x+r*cos(a),y+r*sin(a),z];
    };
    for(let i=0;i<10;i++){
      quad(arc(i,.29,-.074),arc(i+1,.29,-.074),arc(i+1,.29,.074),arc(i,.29,.074),f?body:gunmetal);
      for(const s of [-1,1])quad(arc(i,.29,s*.074),arc(i+1,.29,s*.074),arc(i+1,.257,s*.074),arc(i,.257,s*.074),f?body:rubber);
    }
  }
  wheel(-.65);wheel(.65);
  // Sill, exhaust and engine.
  skin([[-.798,.396,0,0],[-.702,.389,.09,.126],[-.415,.376,.182,.173],[-.254,.287,.134,.152],[-.158,.222,.08,.184],[.277,.213,.058,.18],[.343,.247,.048,.154],[.355,.249,0,0]],gunmetal,.64);
  part(.033,0,.261,.423,.36,.039,rubber,tyre,rubber);
  for(let j=0;j<4;j++)part(-.084+j*.073,0,.297,.012,.351,.009,rim,rim,rim);
  for(const s of [-1,1])tube([-.645,.265,s*.114],[-.253,.335,s*.115],.038,rim);
  tube([-.875,.309,.136],[-.482,.244,.167],.068,rubber,9);
  tube([-.872,.319,.158],[-.509,.263,.187],.045,alloy,9);
  tube([-.905,.319,.136],[-.858,.311,.133],.023,tyre);
  tube([-.916,.324,.136],[-.904,.319,.136],.017,'#101418');
  tube([-.924,.324,.136],[-.922,.324,.136],.012,tyre);
  const side=sign(lean);
  tube([-.124,.238,.122*side],[-.218,.029,.302*side],.02,rim);
  tube([-.252,.218,.136*side],[-.194,.096,.242*side],.01,alloy);
  part(-.219,.302*side,.022,.082,.054,.011,rim,tyre,alloy);
  // A stepped saddle and painted side panels.
  skin([[-.931,.652,0,0],[-.858,.635,.067,.122],[-.664,.587,.121,.197],[-.404,.539,.176,.202],[-.241,.485,.19,.168],[-.164,.408,.12,.152],[-.119,.332,.016,.125],[-.116,.332,0,0]],body,.63);
  skin([[-.838,.717,0,0],[-.773,.727,.052,.148],[-.61,.726,.068,.191],[-.432,.691,.073,.188],[-.336,.674,.067,.171],[-.181,.666,.06,.144],[-.13,.657,.034,.112],[-.111,.654,0,0]],rubber,.69,24);
  for(const s of [-1,1]){
    const z=.198*s;
    quad([-.681,.615,.203*s],[-.361,.514,.209*s],[-.361,.533,.211*s],[-.681,.638,.203*s],'#b6bfba');
    quad([-.612,.553,.207*s],[-.434,.494,.207*s],[-.434,.522,.211*s],[-.612,.577,.207*s],'#26313c');
    tube([-.832,.655,z],[-.496,.653,.212*s],.013,rim);
    tube([-.829,.653,z],[-.837,.8,z],.014,gunmetal);
    tube([-.496,.653,.212*s],[-.688,.785,.184*s],.014,rim);
    tube([-.668,.282,.108*s],[-.554,.558,.124*s],.022,'#919b9b');
  }
  // Raked suspension, front apron and sweep of the two-tone nose.
  for(const s of [-1,1]){
    tube([.65,.247,s*.087],[.529,.595,s*.087],.027,'#7e898e',7);
    tube([.54,.558,s*.087],[.463,.844,s*.064],.035,gunmetal);
    tube([.65,.267,s*.088],[.599,.413,s*.088],.041,'#46515a');
    part(.575,.103*s,.377,.037,.019,.062,'#c57018',rim,alloy);
  }
  skin([[.186,.27,0,0],[.222,.362,.104,.131],[.302,.547,.295,.173],[.396,.681,.319,.216],[.506,.77,.239,.216],[.591,.805,.159,.186],[.681,.826,.085,.151],[.71,.842,0,0]],body,.68,28);
  skin([[.212,.347,0,0],[.233,.447,.111,.136],[.303,.67,.206,.156],[.35,.798,.174,.165],[.388,.916,.094,.145],[.398,.937,0,0]],gunmetal,.76);
  skin([[.619,.85,0,0],[.671,.841,.082,.172],[.714,.844,.068,.143],[.74,.846,0,0]],rubber,.71);
  // A pair of recessed projectors. Shallow annuli leave the internal
  // reflector and the blue-black aspheric lens visible through the bezel.
  skin([[.702,.845,0,0],[.722,.846,.057,.144],[.739,.849,.049,.134],[.743,.851,0,0]],rim,.65,26);
  skin([[.733,.846,0,0],[.743,.846,.047,.131],[.746,.847,.044,.126],[.746,.847,0,0]],rubber,.63,28);
  for(const s of [-1,1]){
    const z=s*.056;
    const dish=(x,r)=>Array.from({length:24},(_,i)=>[x,.846+r*sin(tau*i/24),z+r*cos(tau*i/24)]);
    join(dish(.746,.042),dish(.755,.038),chrome);
    join(dish(.755,.038),dish(.75,.028),gunmetal);
    join(dish(.75,.028),dish(.756,.024),alloy);
    join(dish(.756,.024),dish(.758,.021),chrome);
    skin([[.755,.846,.022,.022,z],[.761,.846,.02,.02,z],[.767,.846,.014,.014,z],[.77,.846,0,0,z]],optic);
    for(let i=0;i<5;i++){
      const a=.091+i*.006;
      tube([.748,.837,a*s],[.748,.86,(a-.004)*s],.0019,alloy,4);
    }
    tube([.718,.791,.105*s],[.732,.785,.044*s],.0033,alloy);
    tube([.732,.785,.044*s],[.732,.786,.001*s],.0033,alloy);
    // Rolled knee-shield surround and the upper return of the footboard.
    const trim=[[.242,.329,.142*s],[.305,.551,.18*s],[.373,.692,.21*s],[.397,.785,.21*s],
      [.417,.909,.174*s],[.463,.972,.115*s]];
    for(let k=1;k<trim.length;k++)tube(trim[k-1],trim[k],.007,gunmetal);
    tube([.321,1.025,.265*s],[.301,1.017,.364*s],.03,rubber,12);
    tube([.301,1.017,.365*s],[.298,1.015,.376*s],.031,rim,12);
    for(let j=0;j<5;j++){
      const a=.276+j*.017;
      tube([.384-a*.233,1.046-a*.08,a*s],[.383-a*.233,1.046-a*.08,(a+.004)*s],.0303,tyre,10);
    }
  }
  // Intake slats follow the rake of the lower nose.
  for(let i=0;i<4;i++){
    const y=.699-.021*i,x=.656-.020*i,w=.091-.008*i;
    for(const s of [-1,1]){
      tube([x,y,0],[x-.017,y+.019,s*w],.0078,rubber,7);
      tube([x+.003,y-.005,0],[x-.013,y+.014,s*w],.0028,rim,5);
    }
  }
  skin([[.661,.746,0,0],[.691,.746,.018,.022],[.696,.746,.015,.019],[.696,.746,0,0]],chrome);
  skin([[.695,.746,.013,.016],[.698,.746,.011,.014],[.699,.746,0,0]],optic);
  // Bar, brake levers, mirror glass and curved mirror stalks.
  tube([.424,.912,0],[.363,1.06,0],.044,gunmetal);
  skin([[.268,1.019,0,0],[.315,1.036,.061,.087],[.445,1.063,.083,.162],[.515,1.079,.042,.129],[.514,1.083,0,0]],tyre,.61);
  for(const s of [-1,1]){
    tube([.279,1.024,.074*s],[.293,1.055,.054*s],.006,rim);
    tube([.293,1.055,.054*s],[.29,1.057,0],.006,rim);
    tube([.405,1.045,0],[.301,1.016,.345*s],.019,alloy);
    tube([.337,1.031,.216*s],[.293,1.015,.376*s],.028,rubber,7);
    tube([.388,1.033,.184*s],[.363,1.002,.373*s],.009,'#a8b4b7',5);
    part(.364,.195*s,1.019,.058,.056,.049,gunmetal,tyre,rim);
    part(.334,.19*s,1.037,.006,.019,.008,s<0?'#ab3829':'#989384',rim,rim);
    tube([.383,1.043,.231*s],[.454,1.188,.311*s],.011,gunmetal);
    tube([.454,1.187,.311*s],[.423,1.226,.343*s],.01,rim);
    const z=.364*s;
    skin([[.393,1.241,0,0,z],[.401,1.245,.053,.086,z],[.421,1.247,.054,.086,z],[.451,1.246,.045,.075,z],[.469,1.244,.03,.061,z],[.48,1.245,0,0,z]],tyre,.77);
    skin([[.393,1.245,.049,.079,z],[.398,1.245,.052,.085,z],[.408,1.245,.055,.087,z]],rim,.73);
    skin([[.386,1.245,0,0,z],[.387,1.245,.033,.059,z],[.389,1.245,.044,.074,z],[.398,1.245,.045,.078,z]],silver,.76,24);
    tube([.608,.799,.145*s],[.629,.81,.179*s],.024,'#e89a27');
    tube([.536,.664,.179*s],[.604,.787,.179*s],.008,rim,5);
    for(let j=0;j<3;j++){
      const f=.628-.017*j;
      tube([f,.752-.021*j,.139*s],[f+.027,.764-.021*j,.099*s],.008,'#30383e',5);
    }
  }
  // Delivery rack, reflective tape, padded lid, latch, rear lamp and plate.
  part(-.803,0,.777,.47,.467,.041,gunmetal,rim,rim);
  part(-.853,0,.558,.111,.258,.095,'#252e34',rim,tyre);
  part(-.914,0,.579,.071,.218,.068,'#782c21','#ae3328','#c45342');
  for(const s of [-1,1])part(-.909,.121*s,.576,.052,.038,.052,'#a96832','#c0804a','#b66d2f');
  m.wall(-.952,0,0,.184,.61,.009,'#dd8275');
  m.wall(-.879,0,0,.223,.411,.125,'#b3c5cd',bikePlate);
  part(-.849,0,.427,.05,.194,.16,tyre,tyre,rim);
  const luggage=(y,h,d,color)=>skin([[-1.097,y,0,0],[-1.092,y,h*.855,d*.83],[-1.066,y,h,d],[-.555,y,h,d],[-.527,y,h*.855,d*.83],[-.524,y,0,0]],color,.24,12);
  luggage(1.024,.205,.241,cargoColor);
  luggage(1.223,.043,.254,'#424a52');
  luggage(1.178,.011,.245,'#849399');
  for(const s of [-1,1]){
    m.wall(-.807,.243*s,.346*s,0,.948,.164,'#cfdfdc',delivery);
    m.wall(-.811,.245*s,.495*s,0,.873,.029,'#c45136');
    for(const x of [-1.054,-.579]){
      part(x,.244*s,.92,.018,.014,.217,'#192630',rubber,rim);
      for(const y of [.927,1.121])m.wall(x,.253*s,.014,0,y,.01,'#9aabb3');
    }
  }
  m.wall(-1.099,0,0,.373,.857,.042,'#c4472c');
  m.wall(-1.1,0,0,.321,.97,.145,'#dde6e3',delivery);
  part(-1.103,0,1.129,.028,.08,.116,gunmetal,alloy,alloy);
  part(-1.119,0,1.158,.007,.066,.033,rim,alloy,rim);
  part(-1.123,0,1.137,.009,.047,.017,tyre,alloy,rim);
  for(const s of [-1,1]){
    part(-1.099,.188*s,.845,.009,.017,.317,gunmetal,rim,rim);
    for(const y of [.874,1.122])tube([-1.112,y,.188*s],[-1.116,y,.188*s],.005,alloy);
    for(let i=0;i<6;i++)part(-.865+i*.042,s*.239,.858,.022,.012,.007,tyre,rim,gunmetal);
    for(let i=0;i<8;i++){
      const z=(.01+i*.021)*s;
      part(-1.101,z,.858,.005,.005,.04,'#df7040',rim,alloy);
    }
  }
  b.flat(-.123,0,2.399,.937,.072,'#121a22',contact);
}

// Seoul source-separated collection. Small lidded cans and folded cartons
// sit inside the wall setback, where a customer would leave them for pickup.
function recycling(b,cartons,variant){
  const colors=['#3c7070','#3d5e88','#94694b'],rim='#283437';
  function bin(x,type){
    const tint=colors[type];
    const ring=(y,w,d)=>{
      const a=.032;
      return [[x-w+a,y,-d],[x+w-a,y,-d],[x+w,y,-d+a],[x+w,y,d-a],[x+w-a,y,d],[x-w+a,y,d],[x-w,y,d-a],[x-w,y,-d+a]];
    };
    const bands=[ring(.121,.204,.178),ring(.243,.224,.205),ring(.358,.229,.209),ring(.479,.234,.214),
      ring(.602,.239,.218),ring(.703,.243,.222),ring(.793,.247,.225),ring(.843,.268,.241),ring(.887,.268,.241),ring(.924,.221,.195)];
    for(let k=1;k<bands.length;k++)for(let j=0;j<8;j++){
      const i=(j+1)%8;
      b.quad(bands[k-1][j],bands[k-1][i],bands[k][i],bands[k][j],k===bands.length-2?rim:k===bands.length-1?'#5f757d':tint);
    }
    b.flat(x,0,.455,.391,.925,'#647976');
    b.box(x,0,.24,.08,.922,.053,rim,metal,steel);
    b.box(x,.112,.256,.047,.929,.054,rim,metal,steel);
    b.wall(x,.227,.309,0,.516,.162,'#d9e6d7',sortLabel);
    for(const s of [-1,1]){
      b.box(x+s*.216,-.136,.055,.145,.063,.135,rim,dark,metal);
      b.wall(x+s*.179,.231,.017,0,.356,.424,'#596e6f');
      b.box(x+s*.181,.074,.068,.104,.061,.093,rim,metal,metal);
      b.box(x+s*.237,-.046,.092,.217,.819,.054,metal,rim,steel);
    }
    b.flat(x,0,.798,.735,.069,'#101b24',contact);
  }
  if(!cartons)bin(0,variant%3);
  else{
    for(let k=0;k<4;k++){
      const x=Math.sin(k*13)*.041;
      b.box(x,.035*Math.sin(k*2),.522,.331,.071+k*.047,.044,k%2?'#8a6644':'#785a3d','#624a37','#af9066');
    }
    b.flat(0,.019,.744,.492,.068,'#101b24',contact);
    for(const x of [-.102,.102]){
      b.box(x,0,.019,.413,.069,.202,'#63656a','#827967','#bbbbab');
    }
  }
}

// Weld shading normals at the shared edges of a fender or tire, retaining
// crisp creases on the hard case and tread. Positions and UV seams stay put.
function polish(geo){
  geo.computeVertexNormals();
  const p=geo.attributes.position,n=geo.attributes.normal,cache=new Map();
  const vec=new T.Vector3(),sum=new T.Vector3();
  const key=i=>Math.round(1000*p.getX(i))+','+Math.round(1000*p.getY(i))+','+Math.round(1000*p.getZ(i));
  for(let i=0;i<p.count;i++){
    const id=key(i);
    if(!cache.has(id))cache.set(id,[]);
    cache.get(id).push(new T.Vector3().fromBufferAttribute(n,i));
  }
  for(let i=0;i<p.count;i++){
    vec.fromBufferAttribute(n,i);sum.set(0,0,0);
    const group=cache.get(key(i));
    for(const v of group){
      const k=vec.dot(v);
      if(Math.abs(k)>.67)sum.addScaledVector(v,Math.sign(k));
    }
    if(sum.lengthSq()===0)sum.copy(group[0]);
    sum.normalize();n.setXYZ(i,sum.x,sum.y,sum.z);
  }
}
function waterfront(b,lights){
  b.box(0,0,.15,.18,0,3.65,metal,dark);
  b.box(0,0,4.36,.22,2.38,1.14,dark);
  for(const s of [-1,1])b.wall(0,.119*s,4.29*s,0,2.42,1.06,'#fff',service(3));
  lights.glow(0,3.45,.18,1.28,[.53,.92,1],.31);
}

// Use the station order along Teheran-ro for the signed direction of travel.
function destination(p){
  const east=Math.sin(p.yaw)>0;
  if(east){
    if(p.x<-1650)return 0;
    if(p.x<-850)return 1;
    if(p.x<240)return 2;
    if(p.x<920)return 4;
    if(p.x<1330)return 3;
    return 5;
  }
  if(p.x>1620)return 3;
  if(p.x>440)return 2;
  if(p.x>-640)return 1;
  return p.x>-1440?0:6;
}

export async function dressStreets(world,environment){
  const material=civicMaterial(environment);
  const glowMaterial=lampMaterial(environment.day),sections=new Map(),street=new T.Group();
  street.name='Station, street furniture and civic lighting';
  function sector(p){
    const key=Math.floor(p.x/340)+100*Math.floor(p.z/340);
    if(!sections.has(key))sections.set(key,{mesh:new Section(),lamps:lampBatch()});
    return sections.get(key);
  }
  const at=(p,yaw)=>frame(sector(p),p,yaw);
  const plan=streetPlan(streetMap),coex=places.coex;
  exitEleven(...at(plan.stairs));
  const plazaFrame=at(coex);
  plazaScreen(...plazaFrame);plazaLobby(...plazaFrame);
  const sculpture=ribbon(...plazaFrame);
  const base=place(coex,sculpture.position.x,sculpture.position.z);
  sculpture.position.set(base.x,sculpture.position.y,base.z);
  for(const id of ['parking','loading'])portico(...at(places[id]),id==='loading');
  const park=places.park;
  for(const side of [-1,1])bench(at(park)[0],side*3.77,-1.25,1);
  const river=places.river;
  waterfront(...at({...place(river,4.1,-.08),yaw:river.yaw}));
  // The span is normal to the west bank of Tancheon, across the channel
  // behind the overlook. No piers extend into either of the driving lanes.
  footbridge(...at(plan.bridge));

  for(const [site,light] of world.userData.lamps.lookup)sector(site.p).lamps.lamp(light);
  for(const {frame,p} of plan.gantries)gantry(...at(frame),destination(p),p.width,p.oneway);
  for(const frame of plan.stops)busStop(...at(frame),0,0,-1);
  // Small, separately pivoted meshes for the few movable items. Their
  // soft contact shadows stay on the ground when the object tips over.
  const clutter=[];
  for(const {frame:q,scooter,cartons,variant} of plan.clutter){
    const section={mesh:new Section(),shadow:new Section(),motion:q.motion};
    const local=frame(section,{x:0,z:0,yaw:0})[0];
    if(scooter){section.mesh.finishes=[];section.lean=scooterLean(variant);courier(local,variant);}
    else recycling(local,cartons,variant);
    clutter.push(section);
  }
  const geometry=[];
  const painted=new T.MeshStandardMaterial({map:material.map,vertexColors:true,side:T.DoubleSide,roughness:.42,metalness:.22});
  painted.onBeforeCompile=shadeStandard;
  const lacquer=scooterPaint(material.map,environment);
  const ambientOcclusion=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`varying vec2 d;
      void main(){ d=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader:`varying vec2 d;
      void main(){ float a=1.-smoothstep(.01,.96,dot(d,d));
        gl_FragColor=vec4(.002,.004,.008,a*.81);
        #include <colorspace_fragment>
      }`
  });
  for(const item of clutter){
    const group=item.body=item.mesh.build(item.mesh.finishes?lacquer:painted);
    group.layers.enable(2);polish(group.geometry);
    item.contact=item.shadow.build(ambientOcclusion);
    group.name=item.motion.kind;
    if(group.name==='recycling bin')group.userData.foldBin=binDeformer(group.geometry,item.motion);
    if(item.motion.kind==='delivery scooter'){
      group.userData.foldBars=mountScooter(group.geometry.attributes.position,item.motion,item.lean);
    }
    street.add(group,item.contact);
    poseLoose(group,item.contact,item.motion,0);
  }
  for(const {mesh,lamps} of sections.values()){
    const surfaces=mesh.indices.length?mesh.build(material):null;
    if(surfaces)surfaces.layers.enable(2);
    const halos=lamps.build(glowMaterial);
    for(const item of [surfaces,halos])if(item){geometry.push(item);street.add(item);}
  }
  street.add(sculpture);world.add(street);
  return function tick(player,timeSeconds){
    for(const {body,contact,motion} of clutter){
      const dx=player.x-motion.x,dz=player.z-motion.z;
      body.visible=contact.visible=dx*dx+dz*dz<78*78;
      if(body.visible)poseLoose(body,contact,motion,0);
    }
    for(const m of geometry){
      const sphere=m.geometry.boundingSphere;
      const dx=player.x-sphere.center.x,dz=player.z-sphere.center.z;
      const reach=210;
      m.visible=dx*dx+dz*dz<(sphere.radius+reach)**2;
    }
    sculpture.visible=Math.abs(player.x-base.x)<160&&Math.abs(player.z-base.z)<160;
    if(sculpture.visible)sculpture.rotation.y=timeSeconds*.11;
  };
}
