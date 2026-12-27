import * as T from 'three';
import {places,offset,dist,inside,road} from './map.js';
import {propSource,mount} from './props.js';

// Distances along the frontage are relative to the real site. Keep the door,
// stairways, and the area where the player gets out of the car unobstructed.
const groups={
  korean_public_payphone_01:[['station',-3.28,-.89,.22],['coex',-11.3,-3.47,.46],['park',-6.46,-1.39,.82]],
  utility_box_01:[['garage',-8.87,-1.192,.03],['garage',8.30,-1.161,-.01],['home',5.72,-1.06,.0],
    ['station',-3.08,-1.85,.096],['hotel',-6.77,-1.112,0],['news',-5.48,-1.16,0],['loading',-12.438,-6.34,.17]],
  trashbag:[['garage',-7.985,-1.079,-.21],['garage',-7.567,-1.194,.76,.84],['garage',-7.81,-.68,.346,.73],
    ['home',-5.77,-1.175,.65],['shop',6.766,-1.023,.43],['print',5.28,-1.258,-.4],['print',5.6,-.877,.57,.87],
    ['club',3.87,-1.216,.24,1.03],['loading',-11.86,-6.256,-.29],['loading',-11.47,-6.075,-.4,.76]],
  standing_chalkboard_01:[['cafe',-2.294,-.367,.64,.794],['club',-2.565,-.255,.55,.839],['shop',3.765,-.14,-.35,.722]]
};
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
  const parcels=[];
  const shadow=new T.PlaneGeometry(1,1);
  const shade=new T.ShaderMaterial({transparent:true,depthWrite:false,
    vertexShader:'varying vec2 p;void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec2 p;void main(){gl_FragColor=vec4(0.,.001,.004,.71*(1.-smoothstep(.06,1.,dot(p,p))));}'});
  for(const [id,entries] of Object.entries(groups))for(const [site,x,z,yaw,size=1] of entries){
    const home=places[site],q=offset(home,home.yaw,z,x);
    if(inside(q.x,q.z,.355)||road(q)||dist(home,q)<2)continue;
    parcels.push({...q,id,site,yaw:yaw+home.yaw,size});
  }
  async function attach(p){
    const source=await propSource(p.id),group=new T.Group();
    const phone=p.id==='korean_public_payphone_01',board=p.id==='standing_chalkboard_01';
    group.add(mount(source,0,phone?.851:0,0));
    if(phone)group.add(receiver());
    if(board)group.add(menu(p.site));
    const contact=new T.Mesh(shadow,shade);
    contact.rotation.x=-Math.PI/2;contact.position.y=.014;
    if(board)contact.scale.set(1.57,1.28,1);
    group.add(contact);
    group.position.set(p.x,.061,p.z);group.rotation.y=p.yaw;group.scale.setScalar(p.size);
    group.visible=false;world.add(group);p.model=group;
  }
  const update=(player,quality)=>{
    for(const p of parcels){
      const distance=dist(p,player);
      if(!p.loading&&distance<75)p.loading=attach(p).catch(e=>console.warn('Street prop unavailable',p.id,e.message));
      if(p.model)p.model.visible=distance<[14,29,45][quality];
    }
  };
  update.ready=()=>Promise.all(parcels.map(p=>p.loading));
  return update;
}
