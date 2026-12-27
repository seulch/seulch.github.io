import * as T from 'three';
import { places, streetSamples, dist, rng, clear, road, inside } from './map.js';

// All the printed surfaces, from street blades to the wraparound media wall,
// share one small atlas. Keep a margin around each cell for mip filtering.
const W = 2048, H = 1024;
const white = [2030, 305, 8, 8];
const subway = [1136, 0, 512, 128], pylon = [1648, 0, 200, 288], parking = [1848, 0, 200, 200];
const boulevard = [1136, 128, 512, 112], plaza = [1136, 240, 512, 96], speed = [1848, 200, 132, 132];
const cargo = [820, 871, 96, 151], logistics = [1649, 291, 196, 43];
const lobby = [1768, 858, 276, 162];
const cityArt = [0, 0, 1136, 336];
const destinations = [
  ['강남역', 'Gangnam Stn'], ['역삼역', 'Yeoksam Stn'], ['선릉역', 'Seolleung Stn'],
  ['삼성역', 'Samseong Stn'], ['코엑스', 'COEX'], ['탄천', 'Tancheon'],
  ['강남대로', 'Gangnam-daero'], ['테헤란로', 'Teheran-ro']
];
const direction = i => [i % 4 * 512, 336 + (i >> 2) * 156, 512, 156];
const service = i => [i * 512, 648, 512, 124];
const stairs = [0, 772, 820, 252], paving = [820, 772, 96, 96], timetable = [922, 772, 176, 252];
const panel = [1100, 772, 664, 252], chevrons = [1770, 772, 276, 82];
const metal = '#455663', steel = '#8499a6', dark = '#132332', stripe = '#ffbf39';
const font = '"Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans CJK KR", sans-serif';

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
  paint(parking, '#0463b1', () => {
    c.strokeStyle = 'white'; c.lineWidth = 5; c.strokeRect(10,10,180,180);
    text('P',100,84,150); text('주차장',100,167,36);
  });
  paint(plaza,'#07264b',()=>text('COEX   ·   코엑스',256,52,56,'#edfcff'));
  ['발레파킹   VALET','하역장   LOADING','서울버스   Seoul Bus','탄천   Tancheon'].forEach((label,i)=>
    paint(service(i),['#154157','#26333f','#145d51','#215d71'][i], () => {
      fill(i===1?'#e69a34':'#75dce7',0,0,512,9); text(label,256,68,52,'white',466);
    }));
  paint(stairs, '#26353c', () => {
    for(let k=0;k<18;k++){
      const x = 820 * (k/18)**1.68, width = 820*((k+1)/18)**1.68-x;
      fill('#719196',x,0,width-2,252);
      fill('#c3d2ce',x,0,2,252);
    }
    const g=c.createLinearGradient(0,0,820,0);
    g.addColorStop(0,'#10212dee'); g.addColorStop(1,'#12232b00'); fill(g,0,0,820,252);
    fill('#ecc043',793,0,21,252);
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
  paint(lobby, '#263442', (w,h)=>{
    const edge=(points,color)=>{
      c.beginPath();for(const [x,y] of points)c.lineTo(x,y);c.closePath();
      c.fillStyle=color;c.fill();
    };
    const gold=c.createLinearGradient(0,40,0,132);
    gold.addColorStop(0,'#b59471');gold.addColorStop(.48,'#eee2c9');gold.addColorStop(.8,'#776d66');gold.addColorStop(1,'#3b4b50');
    fill(gold,0,32,w,h-32);
    // A receding grid of warm acoustic baffles and long ceiling fittings.
    edge([[0,0],[w,0],[w,32],[210,58],[49,58],[0,28]],'#3b413e');
    for(let i=-250;i<520;i+=19){
      edge([[i,0],[i+6,0],[130+(i-130)*.22,58],[127+(i-130)*.22,58]],'#917a61');
    }
    for(const [y,d] of [[8,4],[31,3],[46,2],[55,1.5]])fill('#fff7db',0,y,w,d);
    for(let i=0;i<9;i++){
      const x=33+i*24;
      fill('#5a5a58',x,61,22,50);fill('#345163',x+1,63,20,46);
      fill(i%2?'#75918f':'#a1af9b',x+2,64,18,12);
      fill('#a9c4be',x+4,82,1,24);fill('#98b2b2',x+16,84,1,22);
    }
    for(const x of [36,63,211,240]){
      fill('#8b7767',x,40,10,77);fill('#d4b991',x+1,40,4,77);
      fill('#ffeec5',x+4,40,2,74);fill('#4f5855',x+1,111,10,5);
    }
    // Escalator rails and coloured wayfinding at the back of the hall.
    for(const off of [0,21]){
      edge([[88+off,113],[167+off,43],[176+off,43],[98+off,113]],'#30404a');
      edge([[85+off,106],[165+off,36],[166+off,39],[86+off,109]],'#fcf9dd');
      edge([[88+off,115],[174+off,41],[176+off,44],[94+off,116]],'#708992');
    }
    fill('#18405c',10,62,60,16);text('B1   ↘',39,71,11);
    fill('#0c2234',198,58,67,16);text('전시장   ↑',232,67,10);
    for(let y=118;y<163;y+=12)fill('#95afb030',0,y,w,1);
    const veil=c.createLinearGradient(0,0,w,h);
    veil.addColorStop(0,'#4aadc04d');veil.addColorStop(.51,'#10253129');veil.addColorStop(1,'#54b8c55c');
    fill(veil,0,0,w,h);
    for(let i=0;i<6;i++)edge([[i*61,0],[i*61+9,0],[i*61-57,h],[i*61-77,h]],'#8ee6ff17');
  });
  // Original illustrated panorama for the bent LED wall at the plaza.
  paint(cityArt, '#07163c', (w,h) => {
    const rand = rng(274), g=c.createLinearGradient(0,0,0,h);
    g.addColorStop(0,'#081440');g.addColorStop(.32,'#224994');g.addColorStop(.75,'#ec5d85');g.addColorStop(1,'#fdba7b');
    fill(g,0,0,w,h);
    for(let n=0;n<160;n++) disk(rand()*w,rand()*165,.6+rand()*1.4,'#d4edffad');
    for(let r=154;r>=90;r-=9) disk(514,167,r,'#ff846311');
    disk(514,167,86,'#ffdf97');
    for(let i=0;i<5;i++) {
      c.fillStyle=['#404f98','#385691','#20487c','#103860','#092040'][i];
      c.beginPath(); c.moveTo(0,h);
      for(let k=0;k<=w;k+=4) c.lineTo(k,177+25*i+Math.sin(i+k*.011)*27+Math.cos(k*.043+i*3)*8-rand()*3);
      c.lineTo(w,h);c.fill();
    }
    for(let i=0;i<w;i+=5+rand()*12) {
      const v=300-rand()**3*109;
      fill('#081932',i,v,15,320-v);
      for(let y=v+5;y<290;y+=6) if(rand()>.5)fill('#ffed90',i+4,y,rand()*7+1,1.5);
    }
    for(let i=0;i<4;i++) {
      c.strokeStyle=['#fc459a','#eb7da3','#8bffff','#25b5f0'][i]; c.lineWidth=3;
      c.beginPath(); c.moveTo(0,216+i*9); c.bezierCurveTo(390,382,676,100+i*23,1140,276+i*9); c.stroke();
    }
    text('서울',752,100,108,'#fff3d9'); text('S E O U L',752,180,40,'#ffe0cb');
  });
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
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
    for(let k=0;k<4;k++)this.colors.push(col.r,col.g,col.b);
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
    geo.computeBoundingSphere();
    return new T.Mesh(geo,material);
  }
}

// One reusable quad for the halo and the pool of light. Each placement is
// eight floats. Sector culling keeps distant lamps off the GPU entirely.
function lampBatch(){
  const pos=[],colors=[],size=[];
  function glow(x,y,z,r,color,power,ground=false){
    pos.push(x,y,z);size.push(ground?-r:r);
    colors.push(color[0],color[1],color[2],power);
  }
  function build(material){
    if(!size.length)return;
    const geometry=new T.InstancedBufferGeometry();
    geometry.setIndex([0,1,2,0,2,3]);
    geometry.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
    geometry.setAttribute('center',new T.InstancedBufferAttribute(new Float32Array(pos),3));
    geometry.setAttribute('tint',new T.InstancedBufferAttribute(new Float32Array(colors),4));
    geometry.setAttribute('extent',new T.InstancedBufferAttribute(new Float32Array(size),1));
    geometry.instanceCount=size.length;
    const box=new T.Box3().setFromArray(pos).expandByScalar(10);
    geometry.boundingSphere=box.getBoundingSphere(new T.Sphere());
    const mesh=new T.Mesh(geometry,material);mesh.renderOrder=2;
    return mesh;
  }
  return {glow,build};
}
function lampMaterial(){
  return new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`
      attribute vec3 center;
      attribute float extent;
      attribute vec4 tint;
      varying vec2 vUv;
      varying vec4 vColor;
      void main(){
        vec4 p=modelViewMatrix*vec4(center,1.);
        float fade=1.-smoothstep(88.,178.,-p.z);
        vUv=position.xy;vColor=vec4(tint.rgb,tint.a*fade);
        if(extent>0.) {
          p.xy+=position.xy*extent*fade;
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

function exitEleven(b,lights){
  const x=0,z=0;
  const front=x+3.35, back=x-3.35;
  // The center aisle stays at pavement level. Ribs and supports sit on its edges.
  b.flat(x,z,6.6,2.6,.071,'#fff',stairs);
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
    lights.glow(a+s*.12,2.58,z,1.36,[.35,1,.67],.25);
  }
  const px=front+.32,pz=z+1.4;
  b.box(px,pz,.18,.16,.06,4.78,steel,metal);
  b.box(px,pz,.2,1.03,3.21,1.55,dark,dark,dark);
  for(const s of [-1,1])b.wall(px+s*.108,pz,0,-s,3.25,1.45,'#fff',pylon);
  lights.glow(px,4.25,pz,1.72,[1,.62,.12],.38);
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
    b.wall(s*11.72,z,0,-s*9.36,.2,5.15,'#bfd6d5',lobby);
    b.wall(s*7.72,front+.02,7.78,0,.2,5.15,'#d9ecf1',lobby);
    b.wall(s*5.78,z-4.82,-11.4,0,.2,5.12,'#a6c3c8',lobby);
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
  b.wall(0,front+.023,7.6,0,.18,5.14,'#f4fcff',lobby);
  for(let i=-2;i<=2;i++){
    const u=i*1.88;
    b.box(u,front+.097,.13,.14,.08,4.26,dark,steel);
    b.box(u,front+.174,.055,.06,.11,4.16,steel,dark);
    if(i===0)continue;
    b.box(u-Math.sign(u)*.27,front+.266,.064,.065,.97,.76,'#dfc998',metal);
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
      lights.glow(x+s*k,7.09,z+3.3,2.7,[.94,.77,.54],.26);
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
  lights.glow(x,.078,z+9.35,8.4,[.25,.43,1],.27,true);
}

// The convention hall's service side occupies the adjoining enclosed parcel.
// All the shutters and roof details share the existing street material.
function freightHall(b,lights){
  const blue='#1e3445',shell='#4a5c6b';
  b.box(0,-79,166,118,.025,23.84,shell,'#354858','#354856');
  b.box(0,-79,166.8,118.8,23.8,.62,steel,metal,'#172533');
  b.box(0,-79,166.8,118.8,8.2,.56,'#192a38',dark);
  b.box(0,-79,166.9,118.9,8.75,.09,'#a6d7da');
  b.box(0,-79,166.8,118.8,19.86,.44,'#253d4b',metal);
  for(const s of [-1,1]){
    const z=-79+s*59.024;
    for(let k=-11;k<=11;k++){
      const x=k*7.2;
      b.wall(x,z,7.08*s,0,9,10.68,k%3?'#1f3545':'#243b4a');
      b.wall(x,z+s*.036,7.04*s,0,15.22,3.97,k%4?'#325367':'#587278');
      b.wall(x,z+s*.061,6.86*s,0,17.25,.063,'#a5c8c3');
      for(const i of [-1,0,1])b.wall(x+i*2.36,z+s*.072,.087*s,0,9,10.68,'#5b717d');
      b.box(x-3.56,z,.205,.43,.06,23.66,'#566777',metal);
      b.wall(x,z+s*.05,7*s,0,20.55,2.84,'#445d6c');
      b.wall(x,z+s*.08,7*s,0,21.56,.076,'#203443');
    }
    for(let i=0;i<17;i++){
      const z=-22.95-i*7;
      b.wall(83.025*s,z,0,-6.86*s,8.97,10.8,'#203847');
      b.wall(83.04*s,z,0,-6.81*s,14.8,4.4,i%6?'#425e6f':'#6c8286');
      b.box(83*s,z-3.41,.33,.145,.41,23.3,'#607583',metal);
    }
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
  local.quad=(p,q,r,s,col,rect)=>section.mesh.quad(point(p),point(q),point(r),point(s),col,rect);
  const glow=(x,y,z,...rest)=>section.lamps.glow(...point([x,y,z]),...rest);
  return [local,{glow}];
}

function shadeLamps(lights,p){
  const {x,z,yaw,width,oneway}=p;
  const dx=-Math.cos(yaw),dz=Math.sin(yaw);
  const tone=width>=10?[.55,.86,1]:[1,.63,.28];
  for(let s=1;s>=(oneway?1:-1);s-=2){
    const d=s*(width/2+.5-2.4);
    lights.glow(x+dx*d,6.89,z+dz*d,2.3,tone,.47);
    lights.glow(x+dx*d,.03,z+dz*d,5.55,tone,.16,true);
  }
}

function waterfront(b,lights){
  b.box(0,0,.15,.18,0,3.65,metal,dark);
  b.box(0,0,4.36,.22,2.38,1.14,dark);
  for(const s of [-1,1])b.wall(0,.119*s,4.29*s,0,2.42,1.06,'#fff',service(3));
  lights.glow(0,3.45,.18,1.28,[.53,.92,1],.31);
}

function laneArrows(b,p){
  const count=Math.round((p.width-.6)/3.22),w=p.width/count;
  const y=.031,paint='#b4bfc2';
  for(let lane=0;lane<count;lane++){
    const z=(lane+.5-count*.5)*w;
    b.flat(-.72,z,3.5,.22,y,paint);
    b.quad([.91,y,z-.62],[2.51,y,z],[.91,y,z+.62],[.91,y,z],paint);
  }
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

export async function dressStreets(world){
  const material=new T.MeshBasicMaterial({map:paintAtlas(),vertexColors:true,side:T.DoubleSide});
  const glowMaterial=lampMaterial(),sections=new Map(),street=new T.Group();
  street.name='Station, street furniture and civic lighting';
  function sector(p){
    const key=Math.floor(p.x/340)+100*Math.floor(p.z/340);
    if(!sections.has(key))sections.set(key,{mesh:new Section(),lamps:lampBatch()});
    return sections.get(key);
  }
  const at=(p,yaw)=>frame(sector(p),p,yaw);
  const st=places.station,coex=places.coex;
  exitEleven(...at({...place(st,-8,-.15),yaw:st.yaw}));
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
  footbridge(...at({...place(river,-39,-111),yaw:river.yaw+Math.PI/2}));

  const placed=[],stops=[];
  const sites=Object.values(places);
  const nearSite=p=>sites.some(site=>dist(site,p)<24);
  for(const p of streetSamples){
    shadeLamps(sector(p).lamps,p);
    if(!p.oneway||p.width<11||p.kind!=='primary')continue;
    const yaw=p.yaw-Math.PI/2;
    if(p.name==='테헤란로'){
      laneArrows(at(p,yaw)[0],p);
      if(placed.some(q=>Math.sin(q.yaw)*Math.sin(p.yaw)>0&&dist(p,q)<330))continue;
      // Center between the lamp poles rather than attaching a second pole to one.
      const q=place(p,10,0,yaw);
      const post=place(q,0,p.width/2+.45,yaw);
      if(nearSite(post)||road(post)||inside(post.x,post.z,.4))continue;
      gantry(...at(q,yaw),destination(p),p.width,p.oneway);placed.push(p);
    }else if(stops.length<48&&['강남대로','영동대로','선릉로','봉은사로','논현로'].includes(p.name)){
      const q=place(p,8,p.width/2+1.48,yaw);
      if(nearSite(q)||stops.some(stop=>dist(stop,q)<275))continue;
      const a=place(q,-3.6,0,yaw),b=place(q,3.6,0,yaw);
      if(road(a)||road(b)||road(q)||inside(a.x,a.z,.88)||inside(b.x,b.z,.88)||!clear(a,b,.96))continue;
      busStop(...at(q,yaw),0,0,-1);stops.push(q);
    }
  }
  const geometry=[];
  for(const {mesh,lamps} of sections.values()){
    const surfaces=mesh.indices.length?mesh.build(material):null;
    const halos=lamps.build(glowMaterial);
    for(const item of [surfaces,halos])if(item){geometry.push(item);street.add(item);}
  }
  street.add(sculpture);world.add(street);
  return function tick(player,timeSeconds){
    for(const m of geometry){
      const sphere=m.geometry.boundingSphere;
      const dx=player.x-sphere.center.x,dz=player.z-sphere.center.z;
      m.visible=dx*dx+dz*dz<(sphere.radius+210)**2;
    }
    sculpture.visible=Math.abs(player.x-base.x)<160&&Math.abs(player.z-base.z)<160;
    if(sculpture.visible)sculpture.rotation.y=timeSeconds*.11;
  };
}
