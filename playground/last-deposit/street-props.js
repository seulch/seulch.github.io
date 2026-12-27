import * as T from 'three';
import {dist} from './map.js';
import * as streetMap from './map.js';
import {streetPlan,poseLoose} from './street-obstacles.js';
import {propSource,mount} from './props.js';

function menu(site){
  const page=document.createElement('canvas');page.width=384;page.height=540;
  const ctx=page.getContext('2d');ctx.textAlign='center';
  const lines=site==='cafe'?['서촌','COFFEE','아메리카노  4.0','카페라떼   4.5','바닐라라떼  5.0','TAKE OUT']:
    site==='shop'?['한빛','24 HOURS','도시락 • 김밥','우유 • 생수','아이스 커피','1 + 1']:['VESPER','FRI + SAT','라이브 세션','저녁 10시','입장 무료','OPEN  22–04'];
  for(let i=0;i<6;i++){
    const size=[59,32,32,32,32,36][i];
    ctx.save();ctx.translate(192,[91,145,268,324,379,486][i]);ctx.rotate(Math.sin(i*5)*.019);
    ctx.font='600 '+size+'px Georgia, sans-serif';ctx.fillStyle=i===1||i===5?'#ebba6e':'#e5e6d5';ctx.fillText(lines[i],0,0,351);ctx.restore();
  }
  ctx.strokeStyle='#bdcaba';ctx.lineWidth=3;
  for(const y of [186,421]){ctx.beginPath();ctx.moveTo(40,y);ctx.lineTo(341,y-3);ctx.stroke();}
  const atlas=new T.CanvasTexture(page);atlas.anisotropy=4;atlas.colorSpace=T.SRGBColorSpace;
  const mat=new T.MeshStandardMaterial({map:atlas,roughness:.89,transparent:true,depthWrite:false});
  const panel=new T.PlaneGeometry(.751,1.074);
  const g=new T.Group();
  for(const sign of [1,-1]){
    const face=new T.Mesh(panel,mat);face.position.set(0,.881,sign*.185);face.rotation.set(-.209,sign===1?0:Math.PI,0,'YXZ');g.add(face);
  }
  return g;
}
function receiver(){
  const g=new T.Group(),blue=new T.MeshStandardMaterial({color:0x15496a,roughness:.34,metalness:.38}),
    steel=new T.MeshStandardMaterial({color:0x98a2a0,roughness:.43,metalness:.64});
  function part(x,y,z,w,h,d,material){
    const m=new T.Mesh(new T.BoxGeometry(w,h,d),material);m.position.set(x,y,z);m.castShadow=true;g.add(m);
  }
  part(0,.059,0,.64,.118,.507,steel);part(0,.436,-.116,.32,.829,.208,steel);
  part(0,.802,-.026,.545,.093,.423,blue);part(0,1.245,-.183,.529,1.099,.077,blue);
  part(0,1.734,.021,.619,.126,.53,blue);
  part(0,1.669,.021,.545,.014,.418,new T.MeshBasicMaterial({color:0xa8dce8}));
  for(const s of [-1,1])part(s*.279,1.288,.002,.046,.844,.46,blue);
  return g;
}
export function streetProps(world){
  const parcels=streetPlan(streetMap).parcels.map(p=>({...p}));
  // Keep the four shared materials alive for the scene. The renderer may
  // still be waiting on their shaders when a downloaded model replaces a box.
  const proxies=new Map();
  const shadow=new T.PlaneGeometry(1,1);
  const shade=new T.ShaderMaterial({transparent:true,depthWrite:false,
    vertexShader:'varying vec2 p;void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec2 p;void main(){gl_FragColor=vec4(0.,.001,.004,.71*(1.-smoothstep(.06,1.,dot(p,p))));}'});
  async function attach(p){
    const group=new T.Group();
    const phone=p.id==='korean_public_payphone_01',board=p.id==='standing_chalkboard_01';
    const {w,l,h}=p.dimensions;
    const color=board?0x392d26:phone?0x275c82:p.motion?0x252d2c:0x657774;
    if(!proxies.has(color))proxies.set(color,new T.MeshStandardMaterial({color,roughness:.64}));
    const proxy=new T.Mesh(new T.BoxGeometry(w,h,l),proxies.get(color));
    proxy.position.y=h*.5;group.add(proxy);
    const contact=new T.Mesh(shadow,shade);
    contact.rotation.x=-Math.PI/2;contact.position.set(p.x,.075,p.z);contact.rotation.y=p.yaw;
    contact.scale.set(board?1.57:1,board?1.28:1,1).multiplyScalar(p.size);
    group.position.set(p.x,.061,p.z);group.rotation.y=p.yaw;group.scale.setScalar(p.size);
    group.visible=contact.visible=false;world.add(group,contact);p.model=group;p.shadow=contact;
    const source=await propSource(p.id);
    group.add(mount(source,0,phone?.851:0,0));
    if(phone)group.add(receiver());
    if(board)group.add(menu(p.site));
    group.remove(proxy);proxy.geometry.dispose();
  }
  const update=(player,quality)=>{
    for(const p of parcels){
      const distance=dist(p,player);
      if(!p.loading&&distance<75)p.loading=attach(p).catch(e=>console.warn('Street prop unavailable',p.id,e.message));
      if(p.model){
        p.model.visible=p.shadow.visible=distance<[19,29,45][quality];
        if(p.model.visible&&p.motion)poseLoose(p.model,p.shadow,p.motion,.061);
      }
    }
  };
  update.ready=()=>Promise.all(parcels.map(p=>p.loading));
  return update;
}
