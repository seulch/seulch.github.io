import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { places, roads, streetSamples, offset, solids, parks, contains, inside, road, dist, clamp, rng } from './map.js';
import { makeAtlas,facade } from './facades.js';
const rand=rng(77211), white=[3,1028,5,5];
const load=async name=>{const img=new Image();img.src='./art/'+name+'.webp';await img.decode();return img;};
// Surfaces in a block share a single draw. Texture coordinates use design pixels.
class Batch {
  constructor(){this.v=[];this.uv=[];this.colors=[];this.idx=[];}
  origin(q,a){this.x=q.x;this.z=q.z;this.c=Math.cos(a);this.s=Math.sin(a);}
  quad(a,b,c,d,color,rect=white){
    const i=this.v.length/3;for(const [u,v,w] of [a,b,c,d])
      this.v.push(this.x+u*this.c+w*this.s,v,this.z+w*this.c-u*this.s);
    const [x,y,w,h]=rect;this.uv.push(x/2048,1-(y+h)/2048,(x+w)/2048,1-(y+h)/2048,(x+w)/2048,1-y/2048,x/2048,1-y/2048);
    const col=new T.Color(color);for(let k=0;k<4;k++)this.colors.push(col.r,col.g,col.b);
    this.idx.push(i,i+1,i+2,i,i+2,i+3);
  }
  face(x,z,y,w,h,dx,dz,col,rect){
    const a=x-dx*w/2,b=z-dz*w/2,c=x+dx*w/2,d=z+dz*w/2;
    this.quad([a,y,b],[c,y,d],[c,y+h,d],[a,y+h,b],col,rect);
  }
  flat(x,z,y,w,d,col,rect){
    this.quad([x-w/2,y,z+d/2],[x+w/2,y,z+d/2],[x+w/2,y,z-d/2],[x-w/2,y,z-d/2],col,rect);
  }
  box(x,y,z,w,h,d,col,top=col){
    this.face(x,z+d/2,y,w,h,1,0,col);this.face(x,z-d/2,y,w,h,-1,0,col);
    const shade=new T.Color(col).multiplyScalar(.65);
    this.face(x+w/2,z,y,d,h,0,-1,shade);this.face(x-w/2,z,y,d,h,0,1,shade);
    this.flat(x,z,y+h,w,d,top);
  }
  mesh(mat){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.v,3));g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2));g.setAttribute('color',new T.Float32BufferAttribute(this.colors,3));g.setIndex(this.idx);
    g.computeBoundingSphere();return new T.Mesh(g,mat);
  }
}
// One local coordinate frame for each storefront, street segment and lamp pair.
function roadPaint(b,r){
  const {a,b:end,width:w,yaw,len,oneway}=r;
  b.origin(a,yaw);
  const gap=n=>n.links.length>=3?Math.max(...n.links.filter(k=>k!==r).map(k=>k.width/2))+.5:0;
  const begin=gap(a),finish=gap(end),L=len-begin-finish;
  if(L<1)return;
  const mark=(x,z,w,l,color)=>b.flat(x,z,.026,w,l,color);
  if(w>7.5&&!oneway)for(const side of [-1,1])mark(side*.122,begin+L/2,.106,L,'#cd9e3a');
  if(w>=6.8||r.kind==='primary')for(const sign of [-1,1])
    mark(sign*(w/2-.24),begin+L/2,.115,L,oneway&&sign>0?'#e0b157':'#b9995e');
  const lanes=Math.round(w/3.26);
  if(w>=8)for(let m=1;m<lanes;m++){
    const off=(m/lanes-.5)*w;if(!oneway&&Math.abs(off)<1)continue;
    for(let z=begin+3.7;z<len-finish-2.4;z+=8.2)mark(off,z,.137,3.7,'#93a7b1');
  }
  if(L<11||w<7)return;
  for(const [gap,dir] of [[begin,1],[finish,-1]]){
    if(!gap||gap<3.8||L<19&&dir<0)continue;
    const z=dir>0?gap+2.26:len-gap-2.26;
    for(let x=-w/2+.73;x<w/2-.3;x+=.98)mark(x,z,.49,3.45,'#a9b7c0');
    mark(0,z+dir*2.7,w-.65,.27,'#b5c0c6');
    if(w>9&&(dir<0||!oneway)){
      const x=-w/2-.57;
      b.box(x,.06,z,.18,5.8,.18,'#415261');
      b.box(x+2.9,5.72,z,6,.18,.16,'#556b71');
      b.box(x+5.04,5.05,z,1.96,.66,.32,'#131e27');
      for(let k=0;k<4;k++)b.box(x+4.35+k*.46,5.2,z,.28,.28,.36,k===(r.id%3?3:0)?(k?'#43ffb4':'#ff4d45'):'#29454e');
    }
  }
}
function plant(batch,point,h,id){
  const rect=[id?1062:5,3,973,2040];
  batch.origin(point,h*.7);
  for(const a of [0,Math.PI/2])batch.face(0,0,-.02,h*.756,h,Math.cos(a),Math.sin(a),'#608484',rect);
}
function makeSector(q,mat,leaves){
  const batch=new Batch(),trees=new Batch();
  const random=rng(4211+q.x*7+q.z*31);
  for(const r of q.roads)roadPaint(batch,r);
  for(const p of q.lights){
    batch.origin(p,p.yaw);
    for(const side of p.oneway?[-1]:[-1,1]){
      const x=side*(p.width/2+.5);
      batch.box(x,0,0,.19,.74,.19,'#465b6c');
      batch.box(x,.74,0,.121,6.38,.121,'#506572');
      batch.box(x-side*1.22,7,0,2.55,.13,.15,'#47616e');
      batch.box(x-side*2.4,6.9,0,1.2,.13,.42,p.width>=10?'#c8efff':'#ffd39f');
      if(random()<(p.width<7?.19:.7)){
        const t=offset(p,p.yaw,4.2,x);
        if(!inside(t.x,t.z,.8)&&!road(t)&&dist(t,places.loading)>6&&dist(t,places.station)>7)plant(trees,t,5.7+random()*3.4,random()>.47);
      }
    }
  }
  for(const lot of q.lots){
    batch.origin(lot,lot.yaw);
    facade(batch,{...lot,x:0,z:0});
    batch.flat(0,0,.046,lot.w+1.22,lot.l+1.22,'#2c3b48');
  }
  for(const p of q.trees)plant(trees,p,6.4+random()*6,random()>.6);
  const result=[];
  if(batch.idx.length)result.push(batch.mesh(mat));
  if(trees.idx.length)result.push(trees.mesh(leaves));
  return result;
}
function citySectors(world,mat,leaves){
  const groups=new Map(),size=114,active=new Set();
  function tile(p){
    const u=Math.floor(p.x/size),v=Math.floor(p.z/size),k=u*1000+v;
    if(!groups.has(k))groups.set(k,{x:(u+.5)*size,z:(v+.5)*size,lots:[],lights:[],trees:[],roads:[]});
    return groups.get(k);
  }
  for(const lot of solids)if(!lot.special)tile(lot).lots.push(lot);
  for(const p of streetSamples)tile(p).lights.push(p);
  for(const r of roads){
    const n=Math.max(1,Math.ceil(r.len/95));
    for(let i=0;i<n;i++){
      const a=i?offset(r.a,r.yaw,i*r.len/n):r.a,b=i===n-1?r.b:offset(r.a,r.yaw,(i+1)*r.len/n);
      tile({x:(a.x+b.x)/2,z:(a.z+b.z)/2}).roads.push(n===1?r:{...r,a:a.links?a:{...a,links:[]},b:b.links?b:{...b,links:[]},len:r.len/n});
    }
  }
  const random=rng(2803);
  for(const poly of parks){
    const x=poly.map(q=>q[0]),z=poly.map(q=>q[1]);
    const a=Math.min(...x),b=Math.max(...x),c=Math.min(...z),d=Math.max(...z);
    for(let i=a;i<b;i+=11)for(let j=c;j<d;j+=11){
      const p={x:i+random()*11,z:j+random()*11};
      if(contains(poly,p.x,p.z)&&!inside(p.x,p.z,1)&&!road(p))tile(p).trees.push(p);
    }
  }
  let lastX,lastZ,lastQ;
  return (p,quality)=>{
    if(lastQ===quality&&Math.abs(lastX-p.x)+Math.abs(lastZ-p.z)<13)return;
    lastX=p.x;lastZ=p.z;lastQ=quality;
    const limit=[233,298,366][quality],cx=Math.floor(p.x/size),cz=Math.floor(p.z/size);
    for(const q of active){
      const d=dist(p,q);
      if(d>limit+190){
        for(const mesh of q.items){world.remove(mesh);mesh.geometry.dispose();}
        q.items=null;active.delete(q);
      }else for(const mesh of q.items)mesh.visible=d<limit+68;
    }
    for(let i=cx-4;i<=cx+4;i++)for(let j=cz-4;j<=cz+4;j++){
      const q=groups.get(i*1000+j);
      if(!q||q.items||dist(p,q)>limit+68)continue;
      q.items=makeSector(q,mat,leaves);
      active.add(q);for(const mesh of q.items)world.add(mesh);
    }
  };
}
// These pre-triangulated OSM polygons leave road crossings and bridge decks clear.
function land(world,surfaces,texture){
  for(const [k,y,col] of [['parks',.018,'#32513e'],['water',.021,'#163947'],['sidewalks',.06,'#788896']]){
    const v=[],uv=[],index=[];
    for(const [flat,tris] of surfaces[k]){
      const offset=v.length/3;
      for(let i=0;i<flat.length;i+=2){v.push(flat[i],y,flat[i+1]);uv.push(flat[i]/5,flat[i+1]/5);}
      for(const idx of tris)index.push(idx+offset);
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(v,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(index);
    const mat=new T.MeshBasicMaterial({map:k==='water'?null:texture,color:col,side:T.DoubleSide});
    world.add(new T.Mesh(g,mat));
  }
}
function ground(tex,normal,reflection){
  const uniforms={road:{value:tex},grain:{value:normal},glass:{value:reflection.texture},weather:{value:1},fogColor:{value:new T.Color('#203d50')},
    headlights:{value:new T.Vector4()},police:{value:new T.Vector4()},time:{value:0},sun:{value:1}};
  return new T.ShaderMaterial({uniforms,vertexShader:`
    varying vec3 pos;varying vec4 clip;
    void main(){pos=(modelMatrix*vec4(position,1.)).xyz;clip=projectionMatrix*viewMatrix*vec4(pos,1.);gl_Position=clip;}`,
    fragmentShader:`
    uniform sampler2D road, grain, glass;uniform vec3 fogColor;
    uniform float weather,time,sun;uniform vec4 headlights,police;
    varying vec3 pos;varying vec4 clip;
    void main(){
      vec2 p=pos.xz;vec2 uv=p/7.;vec3 view=cameraPosition-pos;float d=length(view);
      vec2 ripple=texture2D(grain,uv*.64).rg-.5;
      vec2 screen=clip.xy/clip.w*.5+.5;screen.y=1.-screen.y;
      float pool=texture2D(road,p/35.).r;
      vec3 mirror=texture2D(glass,clamp(screen+ripple*vec2(.04,.16),.002,.998)).rgb;
      vec3 asph=texture2D(road,uv).rgb;
      vec2 v=p-headlights.xy;
      float run=dot(v,headlights.zw);
      float side=abs(v.x*headlights.w-v.y*headlights.z);
      float beam=smoothstep(.5,3.,run)*(1.-smoothstep(3.,26.,run))*(1.-smoothstep(1.,2.+run*.26,side));
      vec3 color=asph*(vec3(.33,.42,.54)*sun+vec3(1.3,1.7,1.95)*beam);
      color+=mirror*(.14+.76*weather)*(.35+.7*smoothstep(.013,.14,pool))*(1.-abs(view.y)/d);
      vec2 dv=p-police.xy;color+=vec3(police.z,.01,police.w)*.22*exp(-.04*dot(dv,dv));
      gl_FragColor=vec4(mix(color,fogColor,1.-exp(-.000024*d*d)),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`});
}
export async function createCity(renderer,scene){
  const [walls,shops,paving,asphalt,normal,tree,skyline,surfaces]=await Promise.all([
    ...['windows','shops','concrete_pavement_diff','asphalt_02_diff','asphalt_02_nor_gl','trees','sky'].map(load),
    fetch(new URL('./terrain.json',import.meta.url)).then(r=>r.json())]);
  const atlas=makeAtlas(walls,shops,paving);
  const pmrem=new T.PMREMGenerator(renderer),room=new RoomEnvironment();
  scene.environment=pmrem.fromScene(room,.035).texture;room.dispose();pmrem.dispose();scene.environmentIntensity=.72;
  const world=new T.Group();scene.add(world);
  const ambient=new T.HemisphereLight(0xf3f8ff,0x938a93,1.15);
  const sun=new T.DirectionalLight(0xffdfbf,1.6);sun.position.set(-30,55,-22);scene.add(ambient,sun);
  const rim=new T.DirectionalLight(0x62c6ff,1.5);rim.position.set(40,18,23);scene.add(rim);
  const streetLight=new T.PointLight(0xffbf85,44,14);scene.add(streetLight);
  const fog=new T.FogExp2(0x203d50,.0049);
  scene.fog=fog;scene.background=fog.color;
  const mat=new T.MeshBasicMaterial({map:atlas,vertexColors:true,side:T.DoubleSide});
  const reflection=new T.WebGLRenderTarget(512,260),refCam=new T.PerspectiveCamera();
  const toTex=(img,srgb)=>{const t=new T.Texture(img);t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4;if(srgb)t.colorSpace=T.SRGBColorSpace;t.needsUpdate=true;return t;};
  const leaves=new T.MeshBasicMaterial({map:toTex(tree,true),alphaTest:.42,side:T.DoubleSide,vertexColors:true});
  const update=citySectors(world,mat,leaves);
  land(world,surfaces,toTex(paving,true));
  const groundMat=ground(toTex(asphalt,true),toTex(normal,false),reflection);
  const street=new T.Mesh(new T.PlaneGeometry(6800,5400),groundMat);street.rotation.x=-Math.PI/2;world.add(street);
  const u=groundMat.uniforms;
  const skyMat=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,uniforms:{daylight:{value:0},photo:{value:toTex(skyline,true)},horizon:{value:fog.color},zenith:{value:new T.Color('#071629')}},
    vertexShader:'varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec3 dir;uniform vec3 horizon,zenith;uniform sampler2D photo;uniform float daylight;void main(){
      vec3 v=normalize(dir);float a=max(v.y,0.);
      vec2 uv=vec2(atan(v.z,v.x)/6.283185+.5,.461+asin(a)/3.14159);
      vec3 sky=texture2D(photo,uv).rgb;
      vec3 mist=mix(horizon,zenith,smoothstep(.0,.58,a));
      float cloud=smoothstep(.025,.52,dot(sky,vec3(.25,.65,.1)));
      vec3 day=mix(mist,vec3(.81,.84,.87),cloud*.76);
      gl_FragColor=vec4(mix(mix(mist,sky,smoothstep(.0,.11,a)*.93+.05),day,daylight),1.);
      #include <colorspace_fragment>
    }`});
  const sky=new T.Mesh(new T.SphereGeometry(550,24,12),skyMat);world.add(sky);
  const rainGeo=new T.BufferGeometry();const drops=new Float32Array(1200*6);
  for(let i=0;i<drops.length;i+=6){const x=rand()*54-27,y=rand()*27,z=rand()*54-27;drops.set([x,y,z,x-.038,y+.55,z+.05],i);}
  rainGeo.setAttribute('position',new T.BufferAttribute(drops,3));
  const rain=new T.LineSegments(rainGeo,new T.LineBasicMaterial({color:0x86bdcd,opacity:.29,transparent:true,depthWrite:false}));
  rain.frustumCulled=false;world.add(rain);
  const puddle=new T.Color('#193449'),dawn=new T.Color('#c08772'),day=new T.Color('#89a1ae');
  const high=new T.Color('#366b99'),dark=new T.Color('#061427');
  let ticks=0;
  function render(camera,player,clock,wet,quality,time,police,indoor){
    world.visible=!indoor;streetLight.visible=!indoor;
    if(indoor){scene.fog=null;renderer.render(scene,camera);return;}
    scene.fog=fog;
    const light=clamp(Math.abs(clock-3.2)/2.4,0,1);
    const morning=clamp(Math.min((clock-4.55)/2.1,(20-clock)/2),0,1);
    const daylight=clamp(Math.min((clock-5.65)/2.1,(19.2-clock)/2),0,1);
    sky.position.copy(camera.position);
    fog.color.copy(puddle).lerp(dawn,morning*.78).lerp(day,daylight);
    skyMat.uniforms.daylight.value=morning*.73+daylight*.27;
    skyMat.uniforms.zenith.value.copy(dark).lerp(high,morning);
    sun.intensity=1.6+daylight*1.35;rim.intensity=1.5-daylight*.9;
    fog.density=.00445+wet*.00065;u.fogColor.value.copy(fog.color);u.sun.value=1+morning*1.4;
    mat.color.setRGB(.93+.28*morning,.97+.1*morning,1);
    ambient.intensity=1.05+morning*.73+.12*light;
    update(player,quality);
    streetLight.position.set(player.x+1,5,player.z-2);
    rain.visible=wet>.45;rain.position.set(player.x,-(time*17%13),player.z);rain.material.opacity=.18*wet;
    if(rain.visible){
      const v=rainGeo.attributes.position;
      for(let i=0;i<v.count;i+=2)if(v.getY(i)+rain.position.y<-.3){v.setY(i,v.getY(i)+13);v.setY(i+1,v.getY(i+1)+13);}
      if(time*17%13<1)for(let i=0;i<v.count;i+=2)if(v.getY(i)>14){v.setY(i,v.getY(i)-13);v.setY(i+1,v.getY(i+1)-13);}
      v.needsUpdate=true;
    }
    u.time.value=time;u.weather.value=wet;
    u.headlights.value.set(player.x,player.z,player.car?Math.sin(player.yaw):0,player.car?Math.cos(player.yaw):0);
    if(police)u.police.value.set(police.x,police.z,Math.sin(time*14)>.1?1:0,Math.sin(time*14)<-.1?1:0);
    else u.police.value.set(0,0,0,0);
    if(time===0||(ticks++%[3,2,1][quality])===0){
      refCam.copy(camera);refCam.position.y*=-1;refCam.rotation.x*=-1;refCam.rotation.z*=-1;
      street.visible=false;rain.visible=false;
      renderer.setRenderTarget(reflection);renderer.render(scene,refCam);renderer.setRenderTarget(null);
      rain.visible=wet>.45;street.visible=true;
    }
    renderer.render(scene,camera);
  }
  return {world,render,atlas,mat,update};
}
