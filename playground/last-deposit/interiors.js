// All interior geometry, signs and surface patterns are built locally. Static
// geometry is batched by finish, with separate batches for the cutaway entrance.
import * as T from 'three';
import { clamp, places, rng } from './map.js';
import { makeCar } from './vehicles.js';

const { PI, sin, cos, abs, min, max } = Math;
const TAU=PI*2, white=0xffffff, ink=0x22262c, iron=0x38404c, oak=0xa67854, brass=0xbe935d;
const pale=0xe1d4bb, paper=0xece9de, black=0x111619, light=0xffe0af;
const theme = {
  // floor, floor tint, wall, accent, local key, reflected light, display name
  home:    ['oak',0xb6865c,0xbcb29a,0x506c65,0xffbc77,0x639cbf,'HANBIT VILLA   /   302'],
  garage:  ['tile',0x6d777d,0x85929a,0xb8482f,0xffb26b,0x5aaeff,'MINA   /   AUTO SERVICE'],
  shop:    ['tile',0xc8c7bc,0xd3d5ca,0x167565,0xffe8bf,0x99d9ff,'HANBIT   24    /    OPEN ALL NIGHT'],
  cafe:    ['oak',0x906346,0xd2b99a,0x275d51,0xffb66d,0x7cbbaf,'SEOCHON    /    COFFEE   &   TEA'],
  karaoke: ['carpet',0x472344,0x432840,0xad3269,0xff4c9a,0x563aff,'ECHO    /    STUDIO 06'],
  club:    ['tile',0x272837,0x22182f,0x9a255a,0xf92794,0x427dff,'V E S P E R    /    S E O U L'],
  clinic:  ['tile',0xc1cac7,0xdadbd5,0x468c89,0xfff6df,0x75e7ff,'YEOKSAM   /   MEDICAL CENTER'],
  bank:    ['marble',0xc3bbb0,0xc3ccc8,0x104971,0xffdf9e,0x62c6ff,'JUNGANG   /    24H   A T M'],
  tower:   ['marble',0x85898e,0x787e84,0x263a4b,0xffcc82,0x719ed7,'MYEONGSEONG   /   PRIVATE SALES'],
  print:   ['tile',0x879196,0xb3b9b5,0x16727d,0xffe1a1,0x99c8ff,'SORI    /    DIGITAL PRINTING'],
  news:    ['carpet',0x394454,0x354358,0x103b69,0xdfedff,0x377dff,'HAN RIVER NEWS   /   LIVE'],
  hotel:   ['marble',0xc3a889,0x90765d,0x492c2b,0xffb36b,0xffd8ac,'S E O R I N    /    H O T E L'],
  vault:   ['tile',0x666c72,0x646b76,0x222d37,0xffbb7c,0x719bdd,'PRIVATE   /   04']
};

function atlas() {
  const canvas=document.createElement('canvas');canvas.width=canvas.height=2048;
  const c=canvas.getContext('2d'), random=rng(911213), r={};
  const rect=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x,y,w,h)};
  const text=(s,x,y,size,col,w=225,bold=700)=>{
    c.fillStyle=col;c.font=bold+' '+size+'px sans-serif';c.textAlign='center';c.textBaseline='middle';
    c.fillText(s,x,y,w);
  };
  const cell=(id,x,y,w,h,draw)=>{
    r[id]=[x+2,y+2,w-4,h-4];
    c.save();c.translate(x,y);c.beginPath();c.rect(0,0,w,h);c.clip();draw();c.restore();
  };
  const line=(x,y,u,v,col,d=2)=>{c.strokeStyle=col;c.lineWidth=d;c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke()};
  const noise=(n,opacity=.07)=>{
    for(let i=0;i<n;i++)rect(random()*512,random()*512,random()*3+.5,1,random()<.5?'rgba(255,255,255,'+opacity+')':'rgba(0,0,0,'+opacity+')');
  };
  cell('tile',0,0,512,512,()=>{
    rect(0,0,512,512,'#999994');
    for(let x=0;x<512;x+=128)for(let y=0;y<512;y+=128) {
      const v=round(226+random()*16);rect(x+1,y+1,126,126,'rgb('+[v,v,v]+')');
      rect(x+1,y+1,126,1,'white');rect(x+1,y+1,1,126,'white');
    }
    noise(16000);
  });
  cell('oak',512,0,512,512,()=>{
    rect(0,0,512,512,'#76665b');
    for(let i=0;i<12;i++){
      const y=512*i/12;
      const offset=random()*205;
      for(let x=offset-232;x<512;x+=232){
        let v=round(204+random()*40);
        rect(x,y,231,41.8,'rgb('+[v,v-2,v-5]+')');
        for(let k=0;k<40;k++) {
          let h=y+random()*41;
          line(x+random()*80,h,x+95+random()*136,h+random()*2-1,'rgba(84,65,45,.108)',random()*1.5);
        }
      }
    }
  });
  cell('carpet',1024,0,512,512,()=>{
    rect(0,0,512,512,'#d1cfce');noise(26200,.26);
    for(let i=-512;i<512;i+=4)line(i,0,i+512,512,'#ffffff32',1);
  });
  cell('marble',1536,0,512,512,()=>{
    rect(0,0,512,512,'#e6e4de');
    for(let i=0;i<39;i++){
      let x=random()*812-170,y=0;
      for(let j=0;j<66;j++){
        const p=x+(random()-.7)*31;
        line(x,y,p,y+8,'rgba(104,93,88,'+(random()*.097)+')',random()*5);
        y+=8;x=p;
      }
    }
    for(let i=0;i<=512;i+=256){line(i,0,i,512,'#96928f',2);line(0,i,512,i,'#96928f',2)}
    noise(4900,.065);
  });
  cell('city',0,512,1024,512,()=>{
    const sky=c.createLinearGradient(0,0,0,512);
    sky.addColorStop(0,'#081024');sky.addColorStop(.5,'#31445e');sky.addColorStop(1,'#966268');rect(0,0,1024,512,sky);
    for(let layer=0;layer<3;layer++){
      for(let x=-20;x<1024;){
        const w=(38+random()*116)*(1+layer*.21), y=30+random()*211+layer*77;
        rect(x,y,w,512-y,['#27354b','#15223a','#0a1526'][layer]);
        rect(x+w*.2,y-11,w*.5,11,'#132033');
        line(x+w*.56,y,x+w*.56,y-31,'#161d31',2);
        rect(x+w*.56-1,y-33,3,3,'#ff826d');
        for(let u=x+5;u<x+w-9;u+=10+layer*3)for(let v=y+7;v<512;v+=13+layer*4){
          if(random()>.44) continue;
          rect(u,v,6+layer*2,7+layer*2,['#e6b47b','#77a4bb','#5878a4','#364969','#ffdfa9'][round(random()*4)]);
        }
        if(layer===2){
          const sign=['한빛','세탁소','다방','약국','고기','노래방'][Math.floor(random()*6)];
          rect(x+4,y+7,29,sign.length*27+12,random()>.5?'#b53256':'#126c96');
          Array.from(sign).forEach((s,i)=>text(s,x+18,y+26+i*27,21,'white'));
        }
        x+=w+random()*17;
      }
    }
    for(let i=0;i<430;i++) {
      const x=random()*1024,y=random()*512;
      line(x,y,x-1,y+random()*11,'#c6dafa36',random()*1.8);
    }
    const ref=c.createLinearGradient(0,0,1024,0);
    ref.addColorStop(0,'#ffffff03');ref.addColorStop(.4,'#88caff2b');ref.addColorStop(.61,'#cdeaff04');ref.addColorStop(1,'#9ed4e72a');
    rect(0,0,1024,512,ref);
  });
  cell('art',1024,512,512,512,()=>{
    rect(0,0,512,512,'#e0cead');
    c.fillStyle='#da7049'; c.beginPath();c.arc(307,181,87,0,TAU);c.fill();
    for(let j=0;j<5;j++){
      c.beginPath();c.moveTo(0,512);
      for(let i=0;i<=512;i+=4)c.lineTo(i,213+j*52+sin(i*.016+j*3)*45+cos(i*.033+j*7)*11+random()*7);
      c.lineTo(512,512);c.closePath();c.fillStyle=['#ae9c83','#847d6b','#465960','#2c3c44','#1c2e34'][j];c.fill();
    }
    noise(13200,.12);
  });
  cell('goods',1536,512,512,512,()=>{
    rect(0,0,512,512,'#1e2629');
    const colors=['#a34142','#dc7531','#52885a','#558495','#f2c640','#503a4c','#c6b191'];
    for(let i=0;i<6;i++)for(let j=0;j<11;j++){
      const x=46*j+4,y=85*i+5,ht=round(random()*18)+53;
      rect(x,y+74-ht,42,ht,colors[(i+Math.floor(j/3)*2)%7]);
      rect(x+3,y+77-ht,36,3,'#ffffff82');rect(x+3,y+66,35,2,'#00000055');
      text(['미역','우유','라면','커피','국수','쌀과자'][i],x+21,y+40,14,'white',39);
      rect(x,y+75,46,6,'#e2dccc');rect(x+4,y+75,15,6,'#ffac34');
    }
  });
  const entries=Object.keys(theme);
  for(const [i,id] of entries.entries())cell(id,(i%4)*512,1024+Math.floor(i/4)*128,512,128,()=>{
    const th=theme[id], col=new T.Color(th[3]);
    rect(0,0,512,128,'#'+col.getHexString());
    text(places[id].kr,256,52,52,'#fff6e1',465,800);
    text(th[6],256,103,19,'#e7cba2',463);
  });
  cell('exit',512,1408,512,128,()=>{rect(0,0,512,128,'#087b52');text('←    비상구     EXIT',256,66,62,'white',465)});
  cell('special',1024,1408,512,128,()=>{rect(0,0,512,128,'#252330');text('V E S P E R',256,67,56,'#ff98c1',442)});
  cell('live',1536,1408,512,128,()=>{rect(0,0,512,128,'#b92730');text('●   ON   AIR',256,65,67,'white',454)});
  const square=(name,i,draw)=>cell(name,i%8*256,1536+Math.floor(i/8)*256,256,256,draw);
  square('ledger',0,()=>{
    rect(0,0,256,256,'#e8e7e2');text('거래명세서',128,28,22,'#25364c',200);
    for(let i=0;i<9;i++){
      rect(16,57+i*17,223,1,'#777878');
      rect(21,61+i*17,45+random()*90,5,'#415063');
      rect(174,61+i*17,49,5,'#8d9092');
    }
    c.strokeStyle='#a2332f';c.lineWidth=4;c.strokeRect(169,168,54,54);text('확인',196,195,18,'#a2332f');
  });
  square('monitor',1,()=>{
    rect(0,0,256,256,'#152a3c');rect(10,15,236,36,'#284c64');
    text('서울   /   NETWORK',128,32,15,'#a1dbed');
    for(let i=0;i<15;i++)rect(15,63+i*10,random()*134+15,4,i%4?'#548199':'#a2d5db');
    rect(12,224,232,5,'#eeb765');
    for(let i=0;i<6;i++)rect(175+i*12,123-random()*50,9,55+random()*34,'#4993b1');
  });
  square('terminal',2,()=>{
    rect(0,0,256,256,'#174d70');text('중앙은행',128,32,26,'#fffcfc');
    text('현금자동입출금기',128,71,16,'#c4e6fa');
    for(let i=0;i<6;i++){const x=i%2*118+16,y=Math.floor(i/2)*47+99;
      rect(x,y,106,39,i===1?'#e6954f':'#e5eff6');
      text(['입금','이체','출금','조회','명세표','종료'][i],x+53,y+20,17,'#173457');
    }
  });
  square('menu',3,()=>{
    rect(0,0,256,256,'#18302d');text('COFFEE   BAR',128,30,22,'#f5ddac');
    for(const [i,n] of ['아메리카노       4.0','카페라떼          4.5','바닐라라떼       5.0','콜드브루          4.8','생강차             4.5','유자차             4.5'].entries())
      text(n,128,75+i*27,16,'#e7e9d9',220,500);
  });
  square('studio',4,()=>{
    rect(0,0,256,256,'#111832');
    for(let i=0;i<41;i++){
      let h=14+112*abs(sin(i*.217)*cos(i*.52));rect(6+i*6,134-h*.5,4,h,i%2?'#7adff7':'#e768a0');
    }
    text('ECHO    06',128,35,24,'#f7f0ee');text('▸     00 : 42     ▮ ▮',128,220,16,'#ccecff');
  });
  square('clock',5,()=>{
    rect(0,0,256,256,'#13252d');text('접수  /  수납',128,52,25,'#a5dcdb');
    text('042',128,142,85,'#faaf72');text('진료실    02',128,221,18,'white');
  });
  square('control',6,()=>{
    rect(0,0,256,256,'#232632');
    for(let j=0;j<9;j++)for(let i=0;i<8;i++)rect(10+i*30,11+j*27,16,14,['#66717c','#4f5964','#e25960','#629a73'][round(random()*3)]);
  });
  square('shadow',7,()=>{
    const g=c.createRadialGradient(128,128,4,128,128,125);
    g.addColorStop(0,'#ffffffff');g.addColorStop(.54,'#ffffffb0');g.addColorStop(1,'#ffffff00');rect(0,0,256,256,g);
  });
  square('shelves',8,()=>{
    rect(0,0,256,256,'#141d25');
    for(let i=0;i<3;i++)for(let j=0;j<15;j++){
      const x=j*17+2,y=i*85+9;
      rect(x,y,15,71,['#4c5962','#42777c','#e4e0c9','#773e42'][Math.floor(random()*4)]);
      rect(x+3,y+7,9,25,'#cbc7aa');rect(x+5,y+51,5,5,'#24262a');
    }
  });
  square('notice',9,()=>{
    rect(0,0,256,256,'#e8e3d9');rect(0,0,256,55,'#893c2d');text('공 고',128,28,26,'white');
    for(let y=70;y<=224;y+=13)rect(19,y,109+random()*108,4,'#525663');
    rect(187,190,47,44,'#933d42');text('관리',210,211,16,'white');
  });
  square('printSample',10,()=>{
    rect(0,0,256,256,'#f0e9dc');
    for(let i=0;i<4;i++){c.fillStyle=['#149cbc','#b03061','#e2ba30','#26292c'][i];c.beginPath();c.arc(56+48*i,96+i*18,48,0,TAU);c.fill()}
    text('C   M   Y   K',128,218,21,'#273137');
  });
  square('audio',11,()=>{
    rect(0,0,256,256,'#181827');
    for(let k=0;k<26;k++)for(let y=0;y<12;y++)
      rect(k*9+13,223-y*16,6,11, y>random()*11?'#272938':y<5?'#3baf8d':y<9?'#ccaa5a':'#ff4a39');
  });
  square('white',12,()=>rect(0,0,256,256,'#fff'));
  square('foil',13,()=>{
    for(let i=0;i<256;i++){const v=round(156+random()*22+cos(i*.036)*25);rect(i,0,1,256,'rgb('+[v,v,v]+')')}
  });
  square('grille',14,()=>{
    rect(0,0,256,256,'#51555a');for(let i=0;i<256;i+=6)rect(0,i,256,4,'#1d2225');
  });
  square('label',15,()=>{
    rect(0,0,256,256,'#efe6ce');text('이삿짐',128,45,28,'#273e46');text('↑     ↑',128,119,65,'#344968');
    rect(20,174,216,55,'#9c4132');text('취급주의',128,202,26,'white');
  });
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  return {map,r};
}
const round=Math.round;

const cube=new T.BoxGeometry(), panel=new T.PlaneGeometry(), post=new T.CylinderGeometry(1,1,1,14);
const lampshade=new T.CylinderGeometry(.49,1,1,18), pot=new T.CylinderGeometry(1,.74,1,16);
const ball=new T.SphereGeometry(1,12,8), ring=new T.TorusGeometry(1,.083,7,30);
const wheel=new T.TorusGeometry(1,.32,9,28);
const pos=new T.Vector3(), scale=new T.Vector3(), normal=new T.Vector3(), transform=new T.Matrix4();
const quat=new T.Quaternion(), rot=new T.Euler(), nmat=new T.Matrix3(), col=new T.Color(), up=new T.Vector3(0,1,0);
const shade=(c,v)=>new T.Color(c).multiplyScalar(v);

class Batch {
  constructor(){this.p=[];this.n=[];this.c=[];this.uv=[];this.i=[]}
  add(g,tint,rect){
    const {position,normal:n,uv}=g.attributes, offset=this.p.length/3;
    const [x,y,w,h]=rect;
    col.set(tint);nmat.getNormalMatrix(transform);
    for(let i=0;i<position.count;i++){
      pos.fromBufferAttribute(position,i).applyMatrix4(transform);
      normal.fromBufferAttribute(n,i).applyNormalMatrix(nmat);
      this.p.push(pos.x,pos.y,pos.z);this.n.push(normal.x,normal.y,normal.z);
      this.c.push(col.r,col.g,col.b);
      this.uv.push((x+uv.getX(i)*w)/2048,1-(y+(1-uv.getY(i))*h)/2048);
    }
    for(const i of g.index.array)this.i.push(offset+i);
  }
  bake(mat){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.p,3));
    g.setAttribute('normal',new T.Float32BufferAttribute(this.n,3));
    g.setAttribute('color',new T.Float32BufferAttribute(this.c,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2));g.setIndex(this.i);
    const m=new T.Mesh(g,mat);m.receiveShadow=true;
    return m;
  }
}

// Surfaces, light boxes, contact shadows and light blooms are four draws per room.
function buildRoom(id,resources){
  const [floor,tint,wall,accent,key,fill] = theme[id];
  const {r,materials}=resources, rnd=rng(2417+Object.keys(theme).indexOf(id)*501);
  const root=new T.Group(), entrance=new T.Group();
  root.name=places[id].name;root.add(entrance);
  const solids=[], batches=[], roomHeight=id==='garage'||id==='hotel'||id==='club'?4.65: id==='home'?3.03:3.72;
  const H=roomHeight, W=id==='home'?4.34:id==='garage'||id==='club'?6.04:5.34, D=5.8;
  const club=id==='club'||id==='karaoke', commercial=['garage','shop','print','clinic'].includes(id);
  const rich=id==='hotel'||id==='tower'||id==='bank';
  let dest=root;
  const bucket=()=>[new Batch(),new Batch(),new Batch(),new Batch()];
  let layers=bucket();
  const flush=()=>{
    layers.forEach((layer,i)=>{
      if(layer.i.length){const m=layer.bake(materials[i]);dest.add(m);batches.push(m)}
    });
    layers=bucket();
  };
  function draw(g,x,y,z,w,h,d,color,tex='white',layer=0,yaw=0,pitch=0,roll=0) {
    quat.setFromEuler(rot.set(pitch,yaw,roll,'YXZ'));
    transform.compose(pos.set(x,y,z),quat,scale.set(w,h,d));
    layers[layer].add(g,color,r[tex]);
  }
  // Boxes and cylinders use floor-relative lower edges. Panels face local +Z.
  function box(x,y,z,w,h,d,color,tex,layer=0,yaw=0) {
    draw(cube,x,y+h/2,z,w,h,d,color,tex,layer,yaw);
  }
  function tube(x,y,z,rad,h,color,shape=post,layer=0) {
    draw(shape,x,y+h/2,z,rad,h,rad,color,'white',layer);
  }
  function rod(a,b,rad,color,layer=0) {
    const v=new T.Vector3(...b).sub(new T.Vector3(...a)), len=v.length();
    quat.setFromUnitVectors(up,v.normalize());
    transform.compose(pos.set((a[0]+b[0])*.5,(a[1]+b[1])*.5,(a[2]+b[2])*.5),quat,scale.set(rad,len,rad));
    layers[layer].add(post,color,r.white);
  }
  const oval=(x,y,z,rx,ry,rz,c,yaw=0,roll=0)=>draw(ball,x,y,z,rx,ry,rz,c,'white',0,yaw,0,roll);
  const sign=(x,y,z,w,h,t,yaw=0,c=white,lit=1)=>draw(panel,x,y,z,w,h,1,c,t,lit,yaw);
  const flat=(x,y,z,w,d,c,t='white',layer=0,yaw=0)=>draw(panel,x,y,z,w,d,1,c,t,layer,yaw,-PI/2);
  const halo=(x,y,z,w,h,c,yaw=0)=>sign(x,y,z,w,h,'shadow',yaw,c,3);
  const shadow=(x,z,w,d,y=.008)=>flat(x,y,z,w,d,0x090708,'shadow',2);
  function block(x,z,w,d,h=1) {
    solids.push({x,z,u:w*.5,v:d*.5,h});shadow(x,z,w*1.35+.48,d*1.35+.48);
  }
  const lightAt=(x,y,z,col,intensity,d=8)=>{
    const lamp=new T.PointLight(col,intensity,d);lamp.position.set(x,y,z);root.add(lamp);
  };
  function table(x,z,w,d,h=.79,wood=oak,frame=ink) {
    block(x,z,w,d,h);
    box(x,h-.076,z,w,.076,d,wood,'oak');
    for(const u of [-1,1]) for(const v of [-1,1])box(x+u*(w*.5-.105),0,z+v*(d*.5-.105),.077,h-.075,.077,frame);
    box(x,h-.163,z,w-.2,.103,d-.18,frame);
  }
  function chair(x,z,yaw=0,seat=accent) {
    const c=cos(yaw),s=sin(yaw);
    block(x,z,.54,.54,.95);
    const part=(u,y,v,w,h,d,tint)=>box(x+c*u+s*v,y,z-s*u+c*v,w,h,d,tint,'white',0,yaw);
    part(0,.42,0,.49,.10,.47,seat);part(0,.54,-.215,.47,.38,.065,seat);
    for(const u of [-.189,.189])for(const v of [-.18,.18])part(u,.004,v,.038,v<0?.91:.433,.037,ink);
  }
  function sofa(x,z,len,yaw,tint){
    const c=cos(yaw),s=sin(yaw),parts=Math.max(2,round(len/.71));
    block(x,z,abs(c)*len+abs(s)*.95,abs(s)*len+abs(c)*.95,1);
    const part=(u,y,v,w,h,d,col,tilt=0)=>draw(cube,x+c*u+s*v,y+h/2,z-s*u+c*v,w,h,d,col,'carpet',0,yaw,tilt);
    part(0,.093,0,len,.25,.92,shade(tint,.55));
    part(0,.33,-.36,len,.62,.197,tint,-.06);
    const pitch=(len-.34)/parts;
    for(let j=0;j<parts;j++) {
      const k=(j-(parts-1)/2)*pitch;
      part(k,.325,.086,pitch-.015,.176,.699,shade(tint,1.19));
      part(k,.505,-.227,pitch-.019,.463,.217,tint,-.148);
    }
    for(const d of [-1,1]){
      part(d*(len*.5-.079),.24,0,.164,.427,.94,tint);
      for(const side of [-1,1])part(d*(len*.5-.144),0,side*.33,.076,.11,.076,brass);
    }
  }
  function plant(x,z,size=1,base=0){
    const w=.238*size;
    if(!base)block(x,z,w*2.13,w*2.13,1);
    tube(x,base,z,w,size*.423,id==='home'?0x9e5331:clad,pot);
    tube(x,base+.417*size,z,w*.91,.015,0x302219);
    for(let k=0;k<12;k++){
      const theta=k*2.399,rr=(.11+rnd()*.245)*size, rise=(.35+rnd()*.66)*size;
      const a=x+sin(theta)*rr,b=z+cos(theta)*rr,y=base+.416*size+rise;
      rod([x,base+.412*size,z],[a,y,b],.009*size,0x394b28);
      draw(ball,a,y,b,size*.082,size*(.175+rnd()*.12),size*.032,[0x425b3e,0x35634b,0x658359,0x29483a][k%4],'white',0,theta,.61+rnd()*.69,rnd()*.44);
    }
  }
  function folder(x,y,z,yaw=.04){
    box(x,y,z,.412,.028,.31,0x805233,'white',0,yaw);
    for(let i=0;i<3;i++)flat(x+i*.013,y+.03+.002*i,z,.299,.208,paper,'ledger',0,yaw+PI*.5+i*.11);
    box(x-.16,y+.034,z-.003,.014,.014,.195,ink,'white',0,yaw-.35);
  }
  function monitor(x,y,z,w=.64,screen='monitor',back=false){
    const h=w*.568,d=back?-1:1;
    box(x,y,z,w*.46,.029,.226,ink);box(x,y+.025,z,.061,.245,.06,iron);
    box(x,y+.163,z,w,h,.055,black);
    sign(x,y+.163+h*.5,z+d*.029,w-.039,h-.035,screen,back?PI:0);
    box(x,y+.175,z-d*.028,.088,.022,.012,iron);
    box(x,y+.008,z+d*.225,w*.73,.022,.134,ink);
    for(let j=0;j<3;j++)box(x,y+.030,z+d*(.188+j*.034),w*.69,.003,.016,iron);
    oval(x+w*.46,y+.029,z+d*.22,.039,.024,.058,ink);
  }
  function carton(x,z,y=0,size=.665){
    if(!y)block(x,z,size,size*.81,y+size*.76);
    box(x,y,z,size,size*.75,size*.809,0xb18557);
    box(x,y+size*.736,z,size*1.01,.021,size*.825,0xc59866);
    box(x,y+.012,z,size*.135,size*.756,size*.83,0x947551);
    sign(x+size*.155,y+size*.44,z+size*.418,size*.297,size*.252,'label',0,white,0);
  }
  function counter(x,z,w=3.3,d=1.03,h=1.032,c=accent,wood=oak){
    block(x,z,w,d,h);
    box(x,0,z,w-.24,.128,d-.20,ink);
    box(x,.119,z,w-.09,h-.179,d-.09,c);
    box(x,h-.075,z,w,.075,d,wood,rich?'marble':'oak');
    box(x,.155,z+d*.5-.039,w-.129,.025,.025,rich?brass:shade(c,.53));
    if(rich||club||id==='cafe') {
      const count=round(w/.069);
      for(let i=1;i<count;i++)box(x-w*.5+i*w/count,.199,z+d*.5-.039,.021,h-.327,.025,shade(c,1.38));
    }
    box(x,h-.111,z+d*.5-.044,w-.115,.027,.025,key,'white',1);
    return h;
  }
  function mug(x,y,z,c=paper){
    tube(x,y,z,.051,.117,c,pot);tube(x,y+.115,z,.045,.004,0x442c16);
    draw(ring,x+.052,y+.066,z,.037,.039,.027,c);
  }
  function rack(x,z,width,height=2.17,tex='shelves',yaw=0,metal=iron) {
    const dx=sin(yaw),dz=cos(yaw);
    const part=(u,y,v,w,h,d,c)=>box(x+u*dz+v*dx,y,z-u*dx+v*dz,w,h,d,c,'white',0,yaw);
    block(x,z,abs(dz)*width+abs(dx)*.51,abs(dx)*width+abs(dz)*.51,height);
    part(0,0,0,width,height,.474,metal);
    sign(x+.241*dx,height*.5+.02,z+.241*dz,width-.094,height-.146,tex,yaw,white,0);
    const levels=tex==='goods'?6:3;
    for(let i=0;i<=levels;i++)part(0,.074+(height-.139)*i/levels,.253,width,.035,.065,shade(metal,1.16));
    for(const u of [-1,1])part(u*(width*.5-.028),0,.225,.057,height,.124,metal);
  }
  function pendant(x,z,drop=1,rad=.28){
    const y=H-drop;
    rod([x,H-.01,z],[x,y,z],.012,ink);
    tube(x,y,z,rad,rad*.7,rich?brass:iron,lampshade);
    tube(x,y-.012,z,rad*.93,.013,key,post,1);
    halo(x,y-.024,z,rad*3,rad*2,key);
    flat(x,.012,z,rad*7.8,rad*7.8,key,'shadow',3);
  }
  function painting(x,y,z,w,h,tex='art',yaw=0){
    box(x,y-h*.5,z,w,h,.07,ink,'white',0,yaw);
    sign(x+sin(yaw)*.038,y,z+cos(yaw)*.038,w-.093,h-.093,tex,yaw,white,0);
  }
  function windowUnit(x,y,z,w,h,yaw=0){
    const dx=sin(yaw),dz=cos(yaw);
    const frame=(u,v,depth,a,b,c,t)=>box(x+u*dz+depth*dx,y+v,z-u*dx+depth*dz,a,b,c,t,'white',0,yaw);
    frame(0,0,0,w,h,.092,ink);
    sign(x+.051*dx,y+h*.5,z+.051*dz,w-.104,h-.104,'city',yaw);
    frame(0,-.036,.07,w+.154,.078,.225,clad);
    for(let i=-1;i<=1;i++)frame(i*w*.25,.025,.076,.046,h-.05,.068,iron);
    frame(0,h*.73,.067,w,.048,.068,iron);
    if(!club)for(let i=0;i<5;i++)frame(0,h-.08-i*.085,.096,w+.01,.045,.072,shade(clad,.72));
  }
  const clad=rich?0xb5a48d:commercial?0xabb7bf:club?0x2d283e:0x99866a;
  const foot=shade(wall,.34);
  const soffit=club?0x13131e:commercial||id==='news'||id==='vault'?0x474e5a:0xbab4a7;
  // Architecture and trim. A continuous floor behind the entry permits a full
  // third-person camera distance even when the player stands in the doorway.
  for(let a=0;a<4;a++)for(let b=0;b<5;b++)
    flat(-W+(a+.5)*W/2,0,-D+(b+.5)*D/2,W/2+.001,D/2+.001,tint,floor);
  box(0,0,-D-.07,W*2+.24,H,.14,wall);
  box(0,H,0,2*W+.18,.12,2*D+.2,soffit);
  box(0,0,-D+.028,W*2,.132,.06,foot);
  box(0,H-.197,-D+.069,W*2,.201,.14,foot);
  for(const d of [-1,1]){
    box(d*(W+.07),0,.01,.14,H,2*D+.05,wall);
    box(d*(W-.02),0,0,.049,.15,D*2,foot);
    box(d*(W-.069),H-.177,0,.141,.177,D*2,foot);
    if(club||rich||commercial){
      box(d*(W-.118),H-.199,0,.039,.028,2*D-.164,club?fill:key,'white',1);
      box(d*(W-.042),.875,0,.062,.034,D*2,rich?brass:accent);
    }
    if(commercial)box(d*(W-.031),.903,0,.039,.186,D*2,accent);
    // Low, narrow wall panels break up long flat side elevations.
    for(let j=0;j<6;j++){
      const zz=-D+(j+.5)*D/3;
      box(d*(W-.026),.149,zz,.04,.706,D/3-.019,shade(wall,.642),rich?'marble':'white');
    }
  }
  for(const d of [-1,1]){
    if(commercial||id==='vault'||id==='news') {
      for(let i=-1;i<=1;i++){
        const x=d*W*.44,z=i*3.38;
        box(x,H-.18,z,.477,.178,2.32,iron);
        box(x,H-.198,z,.39,.021,2.23,i===-1?fill:0xf7faff,'white',1);
      }
    } else {
      for(let j=0;j<3;j++)pendant(d*W*.54,3.4-j*3.48,rich?.9:.59,rich?.34:.24);
    }
  }
  if(id!=='vault'&&!club)windowUnit(W-.055,.988,.08,4.842,H-1.337,-PI/2);
  if(!['garage','vault','club','print','shop'].includes(id)) windowUnit(-W+.055,1.016,1.746,3.585,H-1.39,PI/2);
  const centerZ=-3.625;
  // Keep attendants behind the service desks or beside freestanding kiosks.
  const guest = ({
    shop:[.239,.006,-4.548], cafe:[2.452,.006,-2.411], bank:[2.033,.006,-1.216],
    karaoke:[1.848,.006,-3.651], print:[1.122,.006,-4.649], news:[.462,.006,-4.681],
    clinic:[.497,.006,-4.574], club:[.453,.006,-4.633],
    tower:[.86,.006,-4.604], hotel:[1.013,.006,-4.604]
  })[id];
  if(guest) {
    solids.push({x:guest[0],z:guest[2],u:.224,v:.178,h:1.71});
    shadow(guest[0],guest[2],.924,.726,.017);
  }
  const signAt=(y=2.454,w=3.28,z=-D+.153)=>{
    box(0,y-w*.122,z-.054,w+.123,w*.244+.04,.083,ink);
    sign(0,y,z,w,w*.239,id);
  };
  const setLight=()=>{
    lightAt(.58,min(2.94,H-.36),-2.26,key,club?21:14,8.1);
    lightAt(-W*.61,min(H-.4,2.77),1.02,fill,club?25:13,8.8);
    lightAt(W*.62,min(H-.35,2.95),1.664,club?key:fill,club?19:9,8.4);
  };
  setLight();
  if(id==='home'){
    windowUnit(0,.96,-D+.082,4.318,1.798);
    // A half-packed apartment. The low blue stool and rice cooker are mentioned
    // by the family when the player returns to look for the auction slip.
    for(const d of [-1,1])for(let k=0;k<7;k++){
      const x=d*(1.714+k*.14);
      box(x,.12,-5.524+sin(k*1.74)*.063,.154,2.682,.095,[0x806f5e,0x9c8d7b,0xbaa991][k%3],'carpet');
    }
    sofa(.06,-4.85,3.08,0,0x586e62);
    for(const d of [-1,1])draw(cube,d*1.051,.726,-4.70,.48,.419,.219,d<0?0xc78853:0xddd2b1,'carpet',0,0,-.12,d*.168);
    flat(0,.003,-3.424,4.192,2.91,0x947561,'carpet');
    for(const d of [-1,1])flat(0,.005,-3.424+d*1.286,4.082,.068,0xd0af8b);
    table(0,-3.27,1.678,.787,.414,0x996333,0x70401f);folder(-.17,.414,-3.211,.055);
    mug(.461,.414,-3.154,0x617786);box(.462,.415,-3.523,.313,.031,.155,0x2b3438);
    tube(-1.42,.306,-3.344,.216,.085,0x3d789b);block(-1.42,-3.344,.411,.411,.393);
    for(let j=0;j<4;j++)rod([-1.42+sin(j*PI/2)*.185,.008,-3.344+cos(j*PI/2)*.185],[-1.42+sin(j*PI/2)*.129,.335,-3.344+cos(j*PI/2)*.129],.021,0x3d789b);
    table(-3.433,-3.8,1.442,.631,.84,0xb39777);
    tube(-3.43,.856,-3.77,.183,.267,0xb9b7ab);oval(-3.43,1.12,-3.77,.182,.058,.182,0x392e33);
    sign(-3.43,1,-3.584,.156,.074,'control');mug(-3.036,.84,-3.686);
    painting(-W+.067,1.86,-3.12,1.219,1.208,'art',PI/2);
    block(-3.694,-.292,.96,2.274,.59);
    box(-3.694,.06,-.292,.96,.499,2.274,oak,'oak');
    box(-3.592,.612,-.292,.349,.052,.744,ink);
    box(-3.598,1.034,-.292,.083,1.07,1.872,ink);
    sign(-3.548,1.562,-.292,1.808,1.006,'city',PI/2,0x8899b2);
    plant(-3.451,-2.167,1.174);plant(3.551,-4.437,1.168);
    for(let i=0;i<6;i++) {
      const x=2.401+(i%2)*.779,z=-2.369+Math.floor(i/2)*.707;
      carton(x,z);
      if(i%3!==1)carton(x,z,.519);
    }
    for(const x of [-3.101,-2.312])carton(x,2.772,.0,.76);
    carton(-3.101,2.772,.587,.76);
    table(2.788,2.346,1.537,.935,.787);chair(2.651,1.483,0);chair(2.717,3.133,PI);
    mug(2.678,.788,2.597);plant(3.135,2.238,.376,.786);
    // A pendant, radial pool of light, and a line of open cabinetry.
    pendant(.095,-3.144,.789,.306);
    for(let i=0;i<3;i++){
      box(2.36+i*.59,.033,4.918,.575,.851,.602,0xc8b692,'oak');
      box(2.36+i*.59,.697,4.606,.182,.038,.035,iron);
    }
    box(2.95,.885,4.918,1.85,.074,.716,0xebe6dd,'marble');block(2.95,4.918,1.85,.716,.96);
  }
  if(id==='garage'){
    signAt(3.12,4.32);
    box(0,.14,-5.664,9.34,1.891,.106,0x37424b,'grille');
    for(let j=0;j<23;j++) {
      const x=-4.239+j*.381,y=1.263+(j%4)*.085;
      rod([x,y,-5.563],[x+.06,y+.426,-5.563],.026,j%3?0x999b99:0xc94c36);
      draw(ring,x+.061,y+.427,-5.563,.061,.061,.068,0x899397);
    }
    table(0,centerZ,3.46,1.077,1.003,0x778188);
    box(0,1.003,centerZ,.774,.226,.482,0x8d2d23);
    box(0,1.208,centerZ,.784,.021,.494,0x232830);
    for(const d of [-1,1])box(d*.231,1.119,centerZ+.245,.077,.085,.024,brass);
    box(0,1.072,centerZ+.281,.245,.037,.034,ink);
    monitor(-1.135,1.003,centerZ,.659);mug(1.29,1.003,centerZ);
    // Raised tuner and a two-post lift. The car shares assets with the street.
    const car=makeCar('tuner',0xcc4936);
    car.position.set(3.675,.674,-.44);car.rotation.y=-.078;root.add(car);
    block(3.66,-.411,2.863,5.412,2.32);
    for(const d of [-1,1]){
      box(3.675+d*.788,.508,-.445,.451,.166,4.928,0x2e3944);
      box(3.675+d*1.379,.031,-.51,.371,3.332,.472,0x245369);
      box(3.675+d*1.379,.062,-.268,.189,3.199,.034,0x697985,'foil');
      for(let j=0;j<6;j++)box(3.675+d*1.379,.45+j*.106,-.241,.203,.044,.042,j%2?ink:0xd8a034);
      box(3.675+d*1.379,0,-.51,.626,.074,.692,ink);
      box(3.675+d*1.414,.004,-.355,.063,.005,6.527,0xdca644);
    }
    box(3.675,3.344,-.51,3.108,.319,.472,0x244c62);
    box(3.675,3.318,-.51,2.437,.033,.241,0xcaf1ff,'white',1);
    for(let n=0;n<3;n++){
      const x=-4.90+n*.87;
      for(let k=0;k<3+n%2;k++)draw(wheel,x,.105+.201*k,-3.285,.258,.258,.319,0x1d2023,'white',0,0,PI/2);
      block(x,-3.285,.744,.744,.841);
    }
    for(let j=0;j<2;j++){
      const z=-1.167+j*1.813,x=-4.858;
      block(x,z,1.259,1.594,1.32);box(x,.085,z,1.245,1.193,1.573,0x87261f);
      box(x,1.279,z,1.309,.078,1.651,iron);
      for(let i=0;i<6;i++){
        box(x+.641,.163+i*.178,z,.069,.163,1.47,0xb2372b);
        box(x+.687,.28+i*.178,z,.028,.031,1.245,0xacaeac);
      }
      for(let k=0;k<6;k++)tube(x+.151,1.358,z-.619+k*.211,.064,.257,[accent,0xb6bcc2,iron][k%3]);
    }
    for(let i=0;i<14;i++)box(-3.761,.006,-3.45+.534*i,.168,.006,.287,0xb99942,'white',0,.564);
    for(let j=0;j<3;j++)carton(-4.965+j*.805,3.497);
    rack(-W+.351,3.667,2.34,2.412,'shelves',PI/2);
    painting(-W+.113,2.29,-1.21,1.12,1.454,'notice',PI/2);
    for(let i=0;i<4;i++) {
      const x=2.645+.566*i;
      tube(x,.084,3.52,.213,.48,accent,lampshade);
      tube(x,.348,3.52,.148,.063,paper,lampshade);
      box(x,.017,3.52,.473,.08,.473,ink);
    }
    block(3.474,3.52,2.286,.556,.558);
  }
  if(id==='shop'){
    signAt(2.793,3.85);
    for(let i=0;i<4;i++) {
      const x=-3.95+i*2.631;
      rack(x,-5.39,2.58,2.114,'goods',0,0x405360);
      for(const d of [-1,1])box(x+d*.621,.176,-5.056,.033,1.845,.048,0xb7d6dd);
      box(x,2.115,-5.37,2.603,.084,.541,0xb4efff,'white',1);
    }
    counter(.02,centerZ,3.262,1.0,1.03,accent,0xacb3a7);
    monitor(.871,1.031,centerZ,.631);folder(.049,1.032,centerZ+.127);
    for(let i=0;i<3;i++){
      const x=-1.231+i*.227;
      tube(x,1.035,centerZ,.072,.236,[0x762b26,0x336b57,0xc8a761][i]);
      tube(x,1.27,centerZ,.078,.027,black);
    }
    for(const d of [-1,1]) for(let n=0;n<2;n++){
      const z=-.689+n*2.455;
      rack(d*2.61,z,2.36,1.477,'goods',-d*PI/2,0xb1b0a0);
      rack(d*3.064,z,2.36,1.477,'goods',d*PI/2,0xb1b0a0);
      rack(d*(W-.322),z-.38,2.273,2.133,'goods',-d*PI/2,0x69777c);
      const x=d*2.84;
      box(x,2.488,z,.87,.344,.063,accent);
      sign(x,2.658,z+.035,.81,.264,'shop');
      for(const k of [-1,1])rod([x+k*.329,2.812,z],[x+k*.329,H,z],.008,iron);
    }
    for(let i=0;i<4;i++)carton(-4.207+(i%2)*.61,3.731+Math.floor(i/2)*.526,0,.521);
    flat(0,.002,4.477,2.354,1.396,accent,'carpet');
    plant(4.213,3.935,1.058);
  }
  if(id==='cafe'){
    signAt(2.46,3.224);
    for(const d of [-1,1]) {
      painting(d*2.893,2.083,-5.729,1.547,1.586,'menu');
      rack(d*4.527,-5.373,1.127,2.098,'shelves',0,oak);
      pendant(d*.95,-3.395,1.04,.293);
      for(let i=0;i<2;i++){
        const x=d*3.503,z=-.873+i*3.061;
        table(x,z,1.286,1.077,.79,0xb18a62);
        chair(x,z-.839,0,0x70462c);chair(x,z+.849,PI,0x70462c);
        mug(x-.233,.79,z-.162);mug(x+.248,.79,z+.168,0x59846d);
        plant(x+.02,z,.295,.79);
      }
      plant(d*4.488,4.219,1.154);
    }
    counter(0,-5.049,5.927,.897,.975,0x493b30,oak);
    for(let i=0;i<10;i++){const x=-1.901+i*.397;mug(x,.975,-4.793,i%3?0xe0d4b8:accent)}
    box(-1.538,.976,-5.194,.986,.452,.451,iron,'foil');
    box(-1.538,1.337,-5.012,.971,.114,.138,brass);
    table(0,centerZ,3.79,1.085,.811,0xb08359);
    for(let i=0;i<5;i++)folder(-.839+i*.398,.811+i*.004,centerZ+(i%2-.5)*.34,(rnd()-.5)*.35);
    mug(1.436,.811,-3.493);plant(-1.46,-3.688,.364,.811);
    for(const d of [-1,1])chair(d*2.291,centerZ,-d*PI/2);
    flat(0,.005,-.099,2.381,6.2,0x735b46,'carpet');
  }
  if(club){
    const disco=id==='club';
    // A bank of speakers, ribbed acoustic panels and recessed light strips.
    for(let j=0;j<36;j++) {
      const x=(j-17.5)*.286;
      box(x,.156,-5.658,.197,H-.419,.256,j%3?0x2e223b:0x432849,'carpet');
      if(j%4===0)box(x,.201,-5.519,.026,H-.567,.026,j%8?fill:key,'white',1);
    }
    for(const d of [-1,1]) {
      const x=d*3.801;
      box(x,0,-4.751,1.023,2.346,.758,black,'grille');block(x,-4.751,1.023,.772,2.346);
      for(let j=0;j<3;j++){
        const y=.438+j*.732;
        draw(ring,x,y,-4.351,.336,.336,.197,iron);
        oval(x,y,-4.35,.286,.286,.063,ink);
        oval(x,y,-4.279,.122,.122,.047,0x373344);
      }
      for(let n=0;n<6;n++){
        const z=-3.99+n*1.605;
        box(d*(W-.068),.216,z,.119,H-.417,.102,n%2?key:fill,'white',1);
        const v=(n%2?key:fill);
        halo(d*(W-.147),1.53,z,1.426,4.437,v,-d*PI/2);
      }
      sofa(d*(W-.856),.587,5.187,-d*PI/2,disco?0x6f294b:0x6f213b);
      for(const z of [-.759,1.883]){
        const x=d*(W-2.095);
        tube(x,.411,z,.553,.084,ink);tube(x,.04,z,.084,.419,iron);tube(x,.009,z,.367,.047,iron);block(x,z,1.10,1.10,.54);
        for(let i=0;i<3;i++)mug(x+.212*cos(i*2),.496,z+.184*sin(i*2),0x91613a);
      }
    }
    box(0,.942,-5.314,4.897,2.236,.208,black);
    sign(0,2.106,-5.202,4.621,1.991,disco?'audio':'studio');
    sign(0,3.218,-5.176,2.369,.508,disco?'special':'karaoke');
    for(let i=0;i<4;i++) {
      const rr=.84+.384*i;
      draw(ring,0,H-.119,-.371,rr,rr,.543,i%2?key:fill,'white',1,0,PI/2);
    }
    if(disco) {
      const top=counter(0,centerZ,3.867,1.091,1.121,0x251934,0x333340);
      for(const d of [-1,1]) {
        box(d*.983,top,centerZ,.847,.098,.66,ink);tube(d*.983,top+.099,centerZ,.269,.028,0x323645);
        tube(d*.983,top+.126,centerZ,.084,.014,0xcc7984);
      }
      flat(0,top+.003,centerZ,.866,.662,white,'control',1);
      for(let j=0;j<7;j++) for(let k=0;k<9;k++){
        const x=(j-3)*.578,z=-1.986+k*.612,a=(j+k*3)%8;
        flat(x,.005,z,.549,.578,a===2?0x74254f:a===4?0x383d83:0x2b273c,'white',1);
      }
    } else {
      table(0,centerZ,2.746,1.217,.69,0x613550);
      box(0,.695,centerZ,.979,.14,.513,0x222733);
      flat(0,.842,centerZ,.924,.48,white,'control',1);
      for(const d of [-1,1]){
        rod([d*.81,.738,-3.9],[d*1.03,.738,-3.373],.044,iron);
        oval(d*1.03,.741,-3.373,.071,.071,.071,0xa9b1bb);
      }
      for(let i=0;i<4;i++)for(let j=0;j<4;j++){
        const x=(i-1.5)*1.119,z=(j-1.5)*1.044;
        flat(x,.006,z,.994,.986,i%2?0x442550:0x28243b,'carpet');
      }
    }
  }
  if(id==='clinic'){
    signAt(2.576,3.417);
    for(const d of [-1,1]){
      const x=d*3.73;
      box(x,.015,-5.647,1.574,2.391,.23,0x538382);
      box(x,.029,-5.511,1.373,2.27,.064,0xc0d3ca);
      box(x,1.408,-5.477,.969,.487,.026,0x819b9c);
      box(x+d*.526,.982,-5.431,.164,.046,.079,iron);
      box(x,2.564,-5.576,.164,.581,.068,accent);
      box(x,2.772,-5.575,.59,.164,.071,accent);
      for(let j=0;j<4;j++){
        const z=-1.445+j*.757;
        chair(d*3.93,z,-d*PI/2,j===2?0xb4d3ca:0x427a7c);
      }
      box(d*3.93,.278,-.309,.11,.085,3.094,iron);
      plant(d*4.062,2.409,1.286);
    }
    rack(-1.15,-5.416,1.31,1.679);rack(.28,-5.416,1.31,1.679);
    const h=counter(0,centerZ,5.167,1.05,1.113,accent,0xdde0dd);
    monitor(-1.509,h,-3.694,.71,'monitor',true);monitor(1.425,h,-3.69,.71,'monitor',true);
    folder(.014,h,-3.43);plant(2.185,centerZ,.438,h);
    painting(-W+.057,1.726,-2.206,.969,1.313,'notice',PI/2);
    sign(1.589,1.459,-5.516,.89,.865,'clock');
    box(.031,.35,-3.12,.138,.493,.055,white);box(.031,.527,-3.115,.492,.139,.058,white);
    for(let i=0;i<6;i++)flat(0,.01,.614*i-1.33,.093,.306,0x2d7b78);
    // Self-check kiosk beside the aisle.
    const x=-2.886,z=3.066;
    block(x,z,.583,.644,1.462);box(x,0,z,.568,.216,.633,iron);box(x,.151,z,.379,1.346,.466,0x7c9493);
    box(x,1.095,z+.112,.623,.611,.231,0x394954);sign(x,1.4,z+.231,.529,.529,'clock');
  }
  if (id==='bank'){
    signAt(2.806,4.226);
    for(const x of [-2.702,0,2.702]){
      const z=-4.084;
      block(x,z,1.741,1.366,2.257);
      box(x,0,z,1.702,2.369,1.311,accent);
      box(x,.106,z+.632,1.442,2.021,.156,0x9ba3a4,'foil');
      box(x,1.157,z+.743,.902,.818,.137,0x242c32);sign(x,1.566,z+.814,.793,.706,'terminal');
      box(x,.929,z+.875,1.482,.187,.566,iron);
      box(x,.519,z+.733,.62,.068,.047,black);
      box(x,.547,z+.758,.555,.013,.009,0x6bdbad,'white',1);
      box(x+.497,1.135,z+.78,.276,.038,.049,black);
      flat(x-.228,1.024,z+.919,.41,.304,white,'control');
      box(x,2.12,z+.68,1.374,.075,.077,0x9ae2ef,'white',1);
      for(const d of [-1,1]){
        const side=x+d*.911;
        block(side,z+.524,.131,1.995,1.973);
        box(side,0,z+.524,.128,1.983,1.989,0x587888);
        box(side,1.973,z+.524,.139,.049,2.008,0xb6bfc1,'foil');
      }
      flat(x,.013,-1.652,1.394,.076,0xb19962);
    }
    for(const d of [-1,1]) {
      sofa(d*4.154,.535,2.652,-d*PI/2,0x374e60);
      plant(d*4.44,3.081,1.106);
      for(let i=0;i<3;i++){
        const x=d*1.56,z=2.402-i*1.565;
        block(x,z,.324,.324,1.051);
        tube(x,.039,z,.158,.048,iron);tube(x,.087,z,.029,.921,0xa6afb2);tube(x,.982,z,.049,.081,accent);
        if(i)box(x,.918,z+.788,.037,.075,1.561,accent);
      }
    }
  }
  if(id==='print'){
    signAt(2.515,3.367);
    for(const d of [-1,1]){
      rack(d*3.42,-5.393,2.344,2.459,'shelves',0,0x675e59);
      rack(d*(W-.368),-2.723,2.678,2.269,'shelves',-d*PI/2,0x675e59);
      for(let i=0;i<3;i++)carton(d*(W-1.002),2.382+i*.744,0,.74);
      // Two office copiers, with scanner lids, control screens and paper trays.
      const x=d*3.493,z=-.579,yaw=-d*PI/2;
      block(x,z,1.417,1.774,1.451);
      box(x,.084,z,1.265,.85,1.493,0xd5d1c9);
      for(let j=0;j<3;j++){
        box(x-d*.64,.15+j*.235,z,.04,.217,1.357,0xbab7af);
        box(x-d*.674,.267+j*.235,z,.03,.043,.48,iron);
      }
      box(x+d*.311,.928,z,.655,.338,1.47,ink);
      box(x,1.268,z,1.337,.173,1.565,0xd8d4ca);
      box(x,1.448,z-.151,1.017,.122,.94,iron);
      box(x-d*.658,1.146,z+.394,.286,.307,.411,iron);
      sign(x-d*.804,1.298,z+.397,.362,.236,'monitor',yaw);
      flat(x-d*.217,.937,z,.49,.69,white,'ledger');
    }
    table(0,centerZ,3.548,1.376,.983,0xb89f81);
    for(let i=0;i<5;i++){
      const x=-1.383+i*.137;
      tube(x,.986,-3.817,.062,.624+rnd()*.236,[paper,0x5ba7b8,0x992961,0xd8a945,ink][i]);
    }
    folder(0,.984,centerZ+.041,-.07);monitor(1.064,.983,centerZ,.73);
    painting(-W+.049,1.693,-.324,1.127,1.238,'printSample',PI/2);
    table(2.842,2.44,1.585,1.074);chair(2.754,3.283,PI);
    for(let i=0;i<3;i++)flat(2.65+i*.18,.795+i*.006,2.41,.425,.55,white,'printSample',0,i*.185);
  }
  if(id==='hotel'||id==='tower'){
    const hotel=id==='hotel';
    // High-gloss lobby, illuminated nameplate, and brass-lined lift bays.
    for(let i=0;i<19;i++)box((i-9)*.244,0,-5.674,.233,H-.084,.238,hotel?0x664732:0x324755,'oak');
    signAt(2.399,3.749,-5.51);
    const y=counter(0,centerZ,5.375,1.202,1.126,hotel?0x62452f:0x324455,0xc7bba0);
    for(const d of [-1,1]){
      const x=d*3.747;
      box(x,.003,-5.533,1.987,2.854,.389,ink);
      for(const i of [-1,1]){
        box(x+i*.404,.013,-5.311,.795,2.614,.103,hotel?0xd8ba86:0x97b1b8,'foil');
        box(x+i*.834,.018,-5.278,.069,2.694,.083,brass);
      }
      box(x,2.703,-5.32,.237,.062,.033,key,'white',1);
      box(x+d*1.079,1.224,-5.618,.123,.325,.115,brass);
      monitor(d*1.743,y,-3.722,.641,'monitor',true);
      sofa(d*4.261,.493,3.036,-d*PI/2,hotel?0x724438:0x273642);
      tube(d*2.937,.467,.613,.59,.072,0xac8a61);tube(d*2.937,.025,.613,.206,.455,iron);block(d*2.937,.613,1.169,1.169,.547);
      plant(d*2.936,.613,.39,.54);
      for(const z of [-2.387,3.115]){
        tube(d*4.829,.019,z,.329,H-.03,hotel?0xab8a64:0x859092);
        tube(d*4.829,.016,z,.419,.167,ink);tube(d*4.829,H-.271,z,.422,.254,brass);
        block(d*4.829,z,.779,.779,H);
      }
      plant(d*3.959,4.232,1.427);
      for(let j=0;j<3;j++)flat(d*(1.426+j*.046),.006,.348,.021,8.517,brass);
    }
    folder(.027,y,-3.459,.05);
    if(hotel) {
      for(let i=0;i<3;i++) {
        const rad=1.343-i*.325,cy=H-.796-i*.323;
        draw(ring,0,cy,.396,rad,rad,.549,brass,'white',0,0,PI/2);
        for(let k=0;k<16;k++){
          let x=rad*cos(k*TAU/16),z=.396+rad*sin(k*TAU/16);
          rod([x,H,z],[x,cy,z],.004,brass);
          tube(x,cy-.197,z,.031,.188,0xffdb99,post,1);
        }
      }
      tube(.794,y,-3.41,.106,.037,ink);oval(.794,y+.057,-3.41,.095,.061,.095,brass);
      tube(.794,y+.116,-3.41,.012,.032,brass);
      flat(0,.003,.561,2.671,8.546,0x7d3531,'carpet');
    } else {
      for(let i=0;i<4;i++){
        const x=-1.095+i*.185;
        box(x,y,-3.676,.119,.193+i*.057,.395,0xa2acb5);
        box(x,y+.178+i*.057,-3.676,.135,.032,.401,white);
      }
      painting(-W+.058,1.886,-.996,1.073,1.552,'notice',PI/2);
    }
  }
  if(id==='news'){
    for(let i=0;i<3;i++){
      const x=(i-1)*3.017;
      box(x,.568,-5.616,2.997,2.705,.219,ink);
      sign(x,2.158,-5.502,2.93,2.116,i===1?'city':'monitor');
      sign(x,.877,-5.49,2.941,.379,'news');
    }
    for(const d of [-1,1]) {
      box(d*4.506,0,-5.348,.097,H,.229,0x278cbf,'white',1);
      table(d*3.391,1.193,2.004,.869,.879,0x404954);
      for(let i=0;i<2;i++)monitor(d*3.391+(i-.5)*.875,.879,1.083,.813,i%2?'audio':'monitor');
      chair(d*3.391,2.08,PI,ink);
      const x=d*2.287,z=-.766;
      block(x,z,.864,.864,1.638);
      for(let i=0;i<3;i++)rod([x+.448*sin(i*TAU/3),.018,z+.448*cos(i*TAU/3)],[x,1.346,z],.024,iron);
      box(x,1.299,z,.398,.318,.576,ink);
      box(x,1.322,z-.361,.295,.257,.204,black);
      sign(x,1.467,z+.291,.295,.223,'city');
      box(x,1.623,z,.072,.041,.071,0xf73138,'white',1);
      for(let i=0;i<3;i++){
        box(d*(W-.126),.124,-4.32+i*.724,.151,2.898,.501,0x334169);
      }
    }
    const y=counter(0,centerZ,4.325,1.139,.909,0x214669,0x99999a);
    sign(0,.524,-3.069,2.601,.487,'news');
    sign(0,3.039,-5.365,1.504,.339,'live');
    folder(.059,y,-3.512);
    for(const d of [-1,1]){
      chair(d*1.039,-4.674,0,ink);
      rod([d*.921,y,-3.682],[d*1.018,y+.295,-3.853],.018,iron);
      oval(d*1.018,y+.297,-3.857,.055,.047,.074,black);
    }
  }
  if(id==='vault'){
    signAt(3.29,2.01,-3.548);
    for(const d of [-1,1]) {
      for(let j=0;j<11;j++)for(let k=0;k<6;k++){
        const x=d*(W-.27),z=-4.907+j*.965,y=.153+k*.449;
        box(x,y,z,.516,.436,.947,k%2?0x737f85:0x8b9396,'foil');
        box(x-d*.272,y+.185,z,.045,.069,.219,0x2c363c);
        box(x-d*.277,y+.206,z+.25,.043,.041,.042,brass);
      }
      block(d*(W-.25),0,.556,11.013,2.809);
      for(let k=0;k<2;k++)rack(d*3.32,-5.391+k*.678,2.378,2.507,'shelves',0,iron);
      for(let i=0;i<4;i++){
        const x=d*2.184,z=.627+i*.82;
        block(x,z,.655,.788,.66);
        box(x,0,z,.637,.622,.741,0x272f3b,'foil');box(x,.598,z,.666,.054,.774,iron);
        box(x,.304,z+.38,.276,.072,.025,0x343b42);
      }
      flat(d*1.653,.004,-.243,.058,8.091,0xb48948);
    }
    const z=-3.674;
    block(0,-4.315,3.306,2.124,3.003);
    box(0,0,-4.523,3.265,2.972,1.529,0x2e363f,'foil');
    box(0,.067,z-.062,2.976,2.794,.271,0x77838e,'foil');
    for(let k=0;k<4;k++){
      const v=1.216-k*.079;
      draw(ring,0,1.476,z+.069+.017*k,v,v,.741,k%2?0x58616a:0x2f383e);
    }
    oval(0,1.476,z+.121,.973,.973,.085,0x6d7a84);
    draw(ring,0,1.476,z+.362,.481,.481,.462,0xb0b4b5);
    for(let i=0;i<8;i++){
      const a=i*PI/4;
      rod([0,1.476,z+.366],[.531*cos(a),1.476+.531*sin(a),z+.366],.029,0x414951);
      oval(.837*cos(a),1.476+.837*sin(a),z+.189,.039,.039,.035,iron);
    }
    oval(0,1.476,z+.353,.131,.131,.084,brass);
    box(1.234,1.265,z+.136,.362,.497,.219,ink);
    sign(1.234,1.51,z+.253,.279,.337,'control');
    for(const y of [.407,1.988])tube(-1.243,y,z+.151,.103,.561,iron);
    flat(0,.012,-1.762,3.25,.087,0xd7ab59);
  }
  flush();

  // Physical entry doors are culled as a unit when the camera backs through them.
  dest=entrance;
  box(0,0,D+.07,W*2+.14,H,.14,wall);
  box(0,0,D-.04,W*2,.123,.082,foot);
  box(0,0,D-.074,2.198,2.544,.208,ink);
  for(const d of [-1,1]){
    box(d*.515,.052,D-.164,.994,2.362,.093,rich?0x5c4335:accent);
    box(d*.515,.892,D-.227,.766,1.267,.046,0x2d3d4b);
    sign(d*.515,1.519,D-.253,.721,1.181,'city',PI,0x758a9c);
    box(d*.164,.932,D-.317,.049,.516,.081,0xacb5b4);
  }
  sign(0,2.733,D-.141,1.154,.287,'exit',PI);
  for(const d of [-1,1])painting(d*3.047,1.738,D-.113,1.187,1.382,d>0?'notice':'art',PI);
  flush();
  return {root,entrance,solids,W,D,H,batches,guest:guest||[0,.006,-4.64]};
}

export async function createInteriors(scene,city) {
  const {map,r}=atlas();
  const shared={map,vertexColors:true};
  const materials=[
    new T.MeshStandardMaterial({...shared,roughness:.75,metalness:.055}),
    new T.MeshBasicMaterial({...shared,toneMapped:false}),
    new T.MeshBasicMaterial({...shared,transparent:true,opacity:.64,depthWrite:false}),
    new T.MeshBasicMaterial({...shared,transparent:true,opacity:.19,blending:T.AdditiveBlending,depthWrite:false})
  ];
  // Paint contact falloff in room space so the corners and floor retain depth
  // even when the renderer runs without shadow maps on an integrated GPU.
  const bounds=new T.Vector3(), spill=new T.Color(), cast=new T.Color();
  materials[0].onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{roomBounds:{value:bounds},warmPool:{value:spill},coolPool:{value:cast}});
    shader.vertexShader='varying vec3 roomPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n roomPoint = position;');
    shader.fragmentShader='varying vec3 roomPoint; uniform vec3 roomBounds,warmPool,coolPool;\n'+
      shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec3 p = roomPoint;
        float xWall=roomBounds.x-abs(p.x);
        float zWall=roomBounds.z-abs(p.z);
        float roof=roomBounds.y-p.y;
        float edge=min(xWall,zWall);
        float shade = .88;
        if (p.y < .02) {
          shade *= .52+.48*smoothstep(0.,1.34,edge);
          vec2 reflected = vec2((abs(p.x)-roomBounds.x*.44)*2.45, mod(p.z+1.69,3.38)-1.69);
          outgoingLight += .082*exp(-dot(reflected,reflected)*1.85)*warmPool;
          outgoingLight += .082*coolPool*exp(-.66*length(vec2(xWall-.3,p.z)));
        } else if (roof<.02) {
          shade *= .53+.35*smoothstep(0.,1.23,edge);
        } else {
          shade *= (.56+.44*smoothstep(.0,.62,p.y)) * (.72+.28*smoothstep(0.,.52,roof));
          shade *= .74+.26*smoothstep(0.,1.26,max(xWall,zWall));
          if(edge<.16) {
            shade *= .58+.30*smoothstep(.14,2.3,p.y);
            float pool=exp(-2.45*abs(roof-.32));
            outgoingLight += (.092*coolPool+.059*warmPool)*pool;
          }
        }
        outgoingLight *= shade;
        #include <opaque_fragment>
      `);
  };
  const floorPatch=new T.PlaneGeometry(1.153,.88).rotateX(-PI/2);
  const uv=floorPatch.attributes.uv, [u,v,w,h]=r.shadow;
  for(let i=0;i<uv.count;i++)uv.setXY(i,(u+w*uv.getX(i))/2048,1-(v+h*(1-uv.getY(i)))/2048);
  const contact=new T.Mesh(floorPatch,new T.MeshBasicMaterial({map,transparent:true,color:0x0c090e,opacity:.62,depthWrite:false}));
  contact.visible=false;
  scene.add(contact);
  const resources={r,materials};
  let current=null;
  function enter(id){
    if(!Object.hasOwn(theme,id))throw new Error('No indoor address for '+id);
    if(current?.id!==id){
      if(current) {
        current.root.removeFromParent();
        for (const mesh of current.batches)mesh.geometry.dispose();
        current.root.traverse(o=>{if(o.name==='Coachwork')o.material.dispose()});
      }
      current=buildRoom(id,resources);current.id=id;scene.add(current.root);
    }
    bounds.set(current.W,current.H,current.D);
    spill.set(theme[id][4]);cast.set(theme[id][5]);
    current.root.visible=true;
    contact.visible=true;
    if(city?.world) city.world.visible=false;
  }
  function exit(){
    if(current)current.root.visible=false;
    contact.visible=false;
    if(city?.world)city.world.visible=true;
  }
  function move(p,dx,dz,radius=.31){
    if(!current?.root.visible)return;
    const {solids,W,D}=current;
    const free=(x,z)=>{
      if(abs(x)>W-radius-.075 || z<-D+radius+.12 || z>D-radius-.279)return false;
      for(const s of solids){
        const ax=max(abs(x-s.x)-s.u,0),az=max(abs(z-s.z)-s.v,0);
        if(ax*ax+az*az<radius*radius)return false;
      }
      return true;
    };
    const n=max(1,Math.ceil(Math.hypot(dx,dz)/.135));
    for(let i=0;i<n;i++){
      if(free(p.x+dx/n,p.z))p.x+=dx/n;
      if(free(p.x,p.z+dz/n))p.z+=dz/n;
    }
  }
  function camera(p,cam,target){
    if(!current?.root.visible)return;
    const {W,D,H,entrance}=current;
    contact.position.set(p.x,.021,p.z);
    contact.rotation.y=p.yaw||0;
    const jump=max(0,p.y||0);
    contact.material.opacity=.61/(1+jump*1.52);
    contact.scale.setScalar(1+jump*.29);
    const v=cam.position || cam;
    v.x=clamp(v.x,-W+.285,W-.285);
    v.z=clamp(v.z,-D+.299,D+4.6);
    v.y=clamp(v.y,.58,H-.249);
    entrance.visible=v.z<D-.516;
    // Keep the player visible while orbiting around high shelves and the car lift.
    const dx=v.x-p.x,dz=v.z-p.z;
    let fraction=1;
    for(const o of current.solids){
      if(o.h<1.32)continue;
      for(let t=.16;t<fraction;t+=.035){
        const y=1.36+(v.y-1.36)*t;
        if(y>o.h+.089)continue;
        if(abs(p.x+dx*t-o.x)<o.u+.138 && abs(p.z+dz*t-o.z)<o.v+.138){
          if(o.h+.313<H-.249 && t>.39)v.y=min(H-.249,max(v.y,1.36+(o.h+.268-1.36)/t));
          else fraction=max(.22,t-.049);
          break;
        }
      }
    }
    if(fraction<1){v.x=p.x+dx*fraction;v.z=p.z+dz*fraction}
  }
  return {enter,exit,move,camera,get guest(){return current?.guest||[0,0,0]},goal:{x:0,z:-3.4},door:{x:0,z:5}};
}
