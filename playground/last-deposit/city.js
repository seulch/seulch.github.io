import {safetyGlass,shopMirror} from './shop-windows.js';
import {reflectors} from './window-cast.js';
import {makeCarriageway} from './carriageway.js';
import {skyState,cloudWind,skyAtlas,rainSkyGLSL} from './sky-state.js';
import {renderRearView} from './vehicles/cockpit.js';
import {makeFootfall} from './actors/footfall.js';
import {wheelGround} from './vehicles/ground.js';
import {districtMaps} from './platform.js';
import {garden,hotelExterior} from './concourse.js';
import {exteriorShadows} from './street-shadows.js';
import {makeEdgeAtlas} from './street-edges.js';
import {setActorEnvironment} from './actors.js';
import {tireSpray} from './splash.js';
import {streetProps} from './street-props.js';
import {lightboxSheet,mediaLight} from './shopfront-light.js';
import {drawRail,railDamage} from './crossing-rails.js';
import {roadPaint} from './boulevard.js';
import {streetlamp,treeWell,utilityLines} from './roadside.js';
import {lampDamage} from './lamp-damage.js';
import {avenue} from './avenue.js';
import {makeFoliage} from './foliage.js';
import {makeRoomLight} from './room-light.js';
import {roadLighting} from './road-light.js';
import {makeRain} from './weather.js';
import {sportsGround,makeJamsil} from './jamsil.js';
import {makeSkyline} from './skyline.js';
import {makeLens} from './lens.js';
import {meadowMaps,meadow} from './parkland.js';
import {makeSurfaces} from './surfaces.js';
import {setVehicleEnvironment} from './vehicles.js';
import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {stationStairs,streetSamples,offset,dist,clamp} from './map.js';
import * as streetMap from './map.js';
import {streetPlan,streetSectorSize} from './street-obstacles.js';
import {drawForecourt} from './forecourts.js';
import { makeAtlas,facade,makeShopGlass } from './facades.js';
const white=[3,1028,5,5];
const load=async name=>{
  const version=/^(?:irradiance|verges)(?:-mobile)?$/.test(name)?'?v=14':'';
  const url='./art/'+name+'.webp'+version;
  // A burst of requests can lose one connection. Retry the affected image,
  // leaving the other decoded textures, meshes and checkpoint alone.
  for(let attempt=0;attempt<2;attempt++){
    const img=new Image();
    img.src=attempt?url+(version?'&':'?')+'retry=1':url;
    try{
      await img.decode();
      return img;
    }catch(error){
      if(attempt){
        if(name==='sky-rain')return null;
        throw error;
      }
      await new Promise(resolve=>setTimeout(resolve,240));
    }
  }
};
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
function plant(batch,point,h,id){
  const {x,z,bed=0}=point;
  const variation=.5+.5*Math.sin(89.712*x+14.36*z);
  batch.plants.push({x,z,bed,h,variation,first:batch.v.length/3});
  const rect=[id?1062:5,3,973,2040];
  batch.origin(point,h*.7);
  for(const a of [0,Math.PI/3,Math.PI*2/3]){
    const width=h*(.63+.17*variation+.044*Math.sin(h*3+a)),height=h*(1.+.034*Math.cos(h+a*2));
    batch.face(0,0,bed-.02,width,height,Math.cos(a),Math.sin(a),
      new T.Color(.5+.5*variation,.72+.2*variation,.84-.26*variation),rect);
  }
}
function makeSector(q,mat,leaves,glassMat,ground,lamps){
  const batch=new Batch(),trees=new Batch(),glass=new Batch();
  trees.plants=q.plants=[];
  batch.emitters=[];batch.assign=ground.media.assign;
  if(!q.profiled)batch.curb=ground.curb;
  for(const r of q.roads)roadPaint(batch,r);
  const frames=[];
  if(q.rails)for(const rail of q.rails){
    const start=batch.v.length;
    drawRail(batch,rail);
    frames.push({rail,start,end:batch.v.length});
  }
  q.profiled=true;
  const spans=[];
  for(const site of q.lights){
    const {p,x,side,transformer,planting}=site;
    batch.origin(p,p.yaw);
    spans.push(streetlamp(batch,p,side,transformer));
    if(planting){
      treeWell(batch,p,x);
      plant(trees,planting,planting.h,planting.variant);
    }
  }
  const bearings=[];
  if(q.courts)for(const court of q.courts)drawForecourt(batch,trees,court);
  for(const lot of q.lots){
    bearings.push(batch.v.length/3,lot.yaw);
    batch.origin(lot,lot.yaw);
    glass.origin(lot,lot.yaw);
    if(lot.concourse==='garden'){
      garden(batch);
      plant(trees,lot,6.17+.91*Math.sin(lot.z*.41),lot.x%2>1);
      continue;
    }
    if(sportsGround(lot))continue;
    if(lot.concourse==='podium')hotelExterior(batch,glass,lot);
    else facade(batch,{...lot,x:0,z:0},glass);
    batch.flat(0,0,.046,lot.w+1.22,lot.l+1.22,'#2c3b48');
  }
  for(const p of q.trees)plant(trees,p,p.h,p.variant);
  const result=[];
  if(batch.emitters.length)ground.media.pool.set(q,batch.emitters);
  if(batch.idx.length){
    const block=batch.mesh(mat);
    for(const frame of frames)ground.rails.bind(frame,block.geometry.attributes);
    for(let i=0;i<q.lights.length;i++)lamps.bind(q.lights[i],block.geometry.attributes,spans[i]);
    // One packed orientation per vertex keeps distant rooms pinned to the
    // parcel. Recovering an angle from screen derivatives flickers at 150 m.
    const heading=new Int16Array(batch.v.length/3);
    for(let k=0;k<bearings.length;k+=2){
      const a=bearings[k+1];
      heading.fill(Math.round(Math.atan2(Math.sin(a),Math.cos(a))*32767/Math.PI),
        bearings[k],bearings[k+2]??heading.length);
    }
    block.geometry.setAttribute('bearing',new T.BufferAttribute(heading,1,true));
    block.layers.enable(2);result.push(block);
  }
  if(trees.idx.length){
    const mesh=trees.mesh(leaves),g=mesh.geometry;
    const visibility=new T.BufferAttribute(new Uint8Array(g.attributes.position.count).fill(1),1);
    g.setAttribute('present',visibility);result.push(mesh);
    for(const point of q.plants)point.visibility=visibility;
  }
  if(glass.idx.length){
    const mesh=glass.mesh(glassMat);
    ground.windows.bind(q,glass,mesh);result.push(mesh);
  }
  return result;
}
function citySectors(world,mat,leaves,glassMat,ground){
  const nearby=avenue(world,mat.uniforms);
  const lamps=world.userData.lamps;
  const groups=new Map(),size=streetSectorSize,active=new Set();
  // Mesh lifetimes belong to this scene. The placement arrays are shared
  // with collision and remain unchanged when a district unloads.
  for(const [id,q] of streetPlan(streetMap).sectors)groups.set(id,{...q});
  let lastX,lastZ,lastQ;
  const pending=[];
  function build(q,p){
    q.items=makeSector(q,mat,leaves,glassMat,ground,lamps);
    active.add(q);
    for(const mesh of q.items){
      mesh.visible=mesh.material!==glassMat||dist(p,q)<147;
      world.add(mesh);
    }
  }
  const change=(p,quality)=>{
    const moved=Math.abs(lastX-p.x)+Math.abs(lastZ-p.z);
    if(lastQ===quality&&moved<13){
      if(pending.length)build(pending.pop(),p);
      return nearby(p,quality,active);
    }
    // Finish nearby meshes and checkpoint jumps synchronously. During a
    // drive, spread distant facade construction and uploads across frames.
    const streaming=lastQ===quality&&moved<55;
    pending.length=0;
    lastX=p.x;lastZ=p.z;lastQ=quality;
    const limit=[233,298,366][quality],cx=Math.floor(p.x/size),cz=Math.floor(p.z/size);
    for(const q of active){
      const d=dist(p,q);
      if(d>limit+190){
        lamps.release(q);
        ground.media.pool.delete(q);ground.windows.sectors.delete(q);
        if(q.rails)ground.rails.release(q.rails);
        for(const mesh of q.items){world.remove(mesh);mesh.geometry.dispose();}
        q.items=q.plants=null;active.delete(q);
      }else for(const mesh of q.items)mesh.visible=d<(mesh.material===glassMat?147:limit+68);
    }
    for(let i=cx-4;i<=cx+4;i++)for(let j=cz-4;j<=cz+4;j++){
      const q=groups.get(i*1000+j);
      if(!q||q.items||dist(p,q)>limit+68)continue;
      if(streaming&&dist(p,q)>limit-25)pending.push(q);
      else build(q,p);
    }
    pending.sort((a,b)=>dist(p,b)-dist(p,a));
    if(pending.length)build(pending.pop(),p);
    nearby(p,quality,active);
  };
  change.ready=()=>nearby.ready;
  return change;
}
// These pre-triangulated OSM polygons leave road crossings and bridge decks clear.
function land(world,surfaces,deck){
  for(const [k,y] of [['parks',.018],['water',.021],['sidewalks',.06]]){
    const v=[],uv=[],index=[];
    for(const [flat,tris] of surfaces[k]){
      const offset=v.length/3;
      for(let i=0;i<flat.length;i+=2){v.push(flat[i],y,flat[i+1]);uv.push(flat[i]/5,flat[i+1]/5);}
      for(const idx of tris)index.push(idx+offset);
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(v,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(index);
    const mat=deck(k==='water'?3:k==='parks'?2:1);
    world.add(new T.Mesh(g,mat));
  }
}
export async function createCity(renderer,scene){
  const [walls,shops,paving,asphalt,normal,asphaltARD,paverNormal,tree,skyline,sunrise,noon,rainSky,field,verges,parkMask,turf,trail,turfNormal,hotel,electronic,surfaces,ridges,distantLots]=await Promise.all([
    ...['windows','shops','concrete_pavement_diff','asphalt_02_diff','asphalt_02_nor_gl','asphalt_02_ard','paver-normal','trees','sky','sky-dawn','sky-day','sky-rain',...districtMaps(renderer.capabilities.maxTextureSize),'parkland','leafy_grass','grass_path_2','leaf-normal','coex-hotel','electronic'].map(load),
    ...['terrain','ridges','skyline'].map(name=>fetch(new URL('./'+name+'.json',import.meta.url)).then(r=>r.json()))]);
  const atlas=makeAtlas(walls,shops,paving);
  const pmrem=new T.PMREMGenerator(renderer),studio=new RoomEnvironment();
  scene.environment=pmrem.fromScene(studio,.035).texture;studio.dispose();pmrem.dispose();scene.environmentIntensity=.72;
  const world=new T.Group();scene.add(world);
  const ambient=new T.HemisphereLight(0xf3f8ff,0x938a93,1.15);
  const sun=new T.DirectionalLight(0xffdfbf,1.6);sun.position.set(-30,55,-22);scene.add(ambient,sun);
  const rim=new T.DirectionalLight(0x62c6ff,1.5);rim.position.set(40,18,23);scene.add(rim);
  const streetLight=new T.PointLight(0xffbf85,44,14);scene.add(streetLight);
  const fog=new T.FogExp2(0x203d50,.0049);
  scene.fog=fog;scene.background=fog.color;
  const hdr=renderer.extensions.has('EXT_color_buffer_float');
  const type=hdr?T.HalfFloatType:T.UnsignedByteType;
  const banks=streetMap.water.map(poly=>{
    const xs=poly.map(p=>p[0]),zs=poly.map(p=>p[1]);
    return [Math.min(...xs)-265,Math.max(...xs)+265,Math.min(...zs)-265,Math.max(...zs)+265];
  });
  const reflection=new T.WebGLRenderTarget(768,432,{type}),refCam=new T.PerspectiveCamera();
  const shadowTarget=new T.WebGLRenderTarget(1024,1024);
  shadowTarget.depthTexture=new T.DepthTexture(1024,1024,T.UnsignedIntType);
  const depthMat=new T.MeshDepthMaterial({side:T.DoubleSide});
  const shadows=exteriorShadows(renderer,scene,depthMat,world);
  const environment=new T.WebGLCubeRenderTarget(128,{type,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});
  const probe=new T.CubeCamera(.25,330,environment);
  const roomLight=makeRoomLight(renderer,scene,{depthMat,shadowTarget,reflection,environment,probe,refCam});
  let room=null;
  const toTex=(img,srgb)=>{const t=new T.Texture(img);t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4;if(srgb)t.colorSpace=T.SRGBColorSpace;t.needsUpdate=true;return t;};
  const lighting=toTex(field,false);lighting.wrapS=lighting.wrapT=T.ClampToEdgeWrapping;
  const vergeField=toTex(verges,false);
  vergeField.wrapS=vergeField.wrapT=T.ClampToEdgeWrapping;
  const entry=stationStairs;
  const windows=reflectors(streetMap.solids,T.Vector4);
  const paths=makeCarriageway(renderer,streetMap.roads),media=mediaLight(T);
  shadows.uniforms.displaySite.value=media.displaySite;
  shadows.uniforms.displayFlux.value=media.displayFlux;
  shadows.uniforms.displayCount.value=0;
  const {facade:mat,ground:deck,uniforms:u}=makeSurfaces({
    windowBounds:windows.bounds,windowAxes:windows.axes,windowCount:0,
    signs:toTex(lightboxSheet(electronic),true),
    wheelField:paths.wheelField,pathOrigin:paths.pathOrigin,
    ...meadowMaps(parkMask,toTex(turf,true),toTex(trail,true),toTex(turfNormal,false)),
    solarColor:new T.Vector3(1,1,1),atlas,hotelAtlas:toTex(hotel,true),vergeField,edgeAtlas:makeEdgeAtlas(),solarAxis:new T.Vector3(),sunrise:toTex(sunrise,true),overcast:0,wind:new T.Vector3(),noon:toTex(skyAtlas(noon,rainSky),true),stairwell:new T.Vector4(entry.x,entry.z,Math.cos(entry.yaw),-Math.sin(entry.yaw)),lightField:lighting,asphalt:toTex(asphalt,true),normalField:toTex(normal,false),asphaltARD:toTex(asphaltARD,false),paverNormal:toTex(paverNormal,false),paving:toTex(paving,true)
  },reflection,shadows.uniforms);
  const lens=makeLens(renderer,u);
  const movingLights=roadLighting(u),props=streetProps(world),spray=tireSpray(world,u);
  const leaves=makeFoliage(toTex(tree,true),u);
  const ground=wheelGround(surfaces);
  const lamps=world.userData.lamps=lampDamage(streetPlan(streetMap),streetMap.inside);
  ground.hitLamp=lamps.hit;
  ground.rails=railDamage();ground.media=media;
  ground.windows=safetyGlass(T);ground.hitGlass=ground.windows.hit;
  const shopView=shopMirror(T,u,ground.windows,type),glassMat=makeShopGlass(u);
  const update=citySectors(world,mat,leaves,glassMat,ground),showWires=utilityLines(world,streetSamples,lamps);
  const landGroup=new T.Group();world.add(landGroup);
  land(landGroup,surfaces,deck);
  const tallGrass=meadow(landGroup,u);
  const street=new T.Mesh(new T.PlaneGeometry(6800,5400),deck(0));street.rotation.x=-Math.PI/2;world.add(street);
  const shopLight=new T.PointLight(0x89ceff,28,11);scene.add(shopLight);
  const nightLamp=new T.Color(0xffb561),whiteLamp=new T.Color(0xb1e4ff);
  let lastX=Infinity,lastZ=Infinity,nearest,second;
  const lampPositions=lamps.lights;
  // The nearest lights also scatter in the air between the eye and visible surfaces.
  const airLights=Array.from({length:6},()=>new T.Vector4(0,-999,0,0));
  const neighbors=[];
  function lightPlayer(player,daylight,time){
    ground.rails.update(time);
    if(lamps.update(time)||Math.abs(lastX-player.x)+Math.abs(lastZ-player.z)>1.65){
      lastX=player.x;lastZ=player.z;neighbors.length=0;
      u.failedCount.value=lamps.outages(player,u.failedLamps.value);
      for(const light of lampPositions){
        if(!light.output)continue;
        const dx=light.x-lastX,dz=light.z-lastZ,dd=dx*dx+dz*dz;
        if(dd<4900){light.dist=dd;neighbors.push(light);}
      }
      if(neighbors.length<2){
        for(const light of lampPositions){
          if(!light.output)continue;
          const d=(light.x-lastX)**2+(light.z-lastZ)**2;
          if(d>=4900){light.dist=d;neighbors.push(light);}
        }
      }
      neighbors.sort((a,b)=>a.dist-b.dist);
      [nearest,second]=neighbors;
    }
    for(let i=0;i<airLights.length;i++){
      const l=neighbors[i];
      if(l)airLights[i].set(l.x,l.y,l.z,(l.wide?-1:1)*l.output*clamp((55-Math.sqrt(l.dist))/20,0,1));
      else airLights[i].w=0;
    }
    streetLight.position.set(nearest.x,nearest.y-.07,nearest.z);
    streetLight.color.copy(nearest.wide?whiteLamp:nightLamp);
    streetLight.distance=18;streetLight.intensity=95*(1-daylight*.96)*nearest.output;
    shopLight.position.set(second.x,second.y-.08,second.z);
    shopLight.color.copy(second.wide?whiteLamp:nightLamp);
    shopLight.distance=16;shopLight.intensity=81*(1-daylight*.96)*second.output;
  }
  function setInterior(inside){
    world.visible=!inside;streetLight.visible=shopLight.visible=!inside;
    if(inside){
      sun.color.set(0xffdfbf);ambient.color.set(0xf3f8ff);rim.color.set(0x62c6ff);
      sun.position.set(-30,55,-22);scene.fog=null;ambient.intensity=.51;sun.intensity=.42;rim.intensity=.23;scene.environmentIntensity=.28;
      u.displayCount.value=0;
      setVehicleEnvironment(null,0);setActorEnvironment(null,0);shadows.disable();
    }
  }
  const skyMat=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,uniforms:{overcast:u.overcast,wind:u.wind,solarColor:u.solarColor,sunrise:u.sunrise,noon:u.noon,solarAxis:u.solarAxis,wet:u.wet,daylight:{value:0},fullSun:{value:0},photo:{value:toTex(skyline,true)},horizon:{value:fog.color},zenith:{value:new T.Color('#071629')}},
    vertexShader:'varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w;}',
    fragmentShader:`${rainSkyGLSL}
    varying vec3 dir;uniform vec3 horizon,zenith;uniform sampler2D photo,noon,sunrise;uniform float daylight,fullSun,wet;uniform vec3 solarAxis,solarColor;void main(){
      vec3 v=normalize(dir);float a=max(v.y,0.);
      vec3 cover=vec3(0.);
      if(overcast>.0){
        vec2 tc=rainUV(v);
        vec2 ax=dFdx(tc),ay=dFdy(tc);
        ax.x-=floor(ax.x+.5);ay.x-=floor(ay.x+.5);
        cover=rainySky(textureGrad(noon,tc,ax,ay).rgb);
      }
      float azimuth=atan(v.z,v.x)/6.283185+.5;
      // The clouds stay fixed in azimuth. Landmarks have their own geometry.
      float skylineU=azimuth+.39;
      vec2 uv=vec2(skylineU,.436+asin(a)/3.14159+.053*(1.-exp(-a*12.)));
      // atan wraps by a full turn. Without wrapped gradients the sampler
      // selects the smallest mip along that meridian, leaving a dotted seam.
      vec2 dx=dFdx(uv),dy=dFdy(uv);
      dx.x-=floor(dx.x+.5);dy.x-=floor(dy.x+.5);
      vec3 sky=textureGrad(photo,uv,dx,dy).rgb;
      sky=mix(horizon,sky*vec3(.54,.674,.84),smoothstep(-.016,.092,a));
      vec3 mist=mix(horizon,zenith,smoothstep(.0,.58,a));
      // Below a low ceiling, city light scattered by droplets replaces
      // the clear blue view. The clouds receive more light toward town.
      vec3 nightCover=cover*vec3(.058,.065,.081);
      float cityGlow=exp(-3.6*a)*(.55+.45*max(0.,dot(v.xz,vec2(-.908,-.419))));
      nightCover+=cityGlow*(vec3(.018,.014,.012)+cover*vec3(.122,.085,.057));
      sky=mix(sky,nightCover,overcast*smoothstep(.01,.115,a)*.91);
      vec3 day=mist;
      if(daylight>.001){
        float u=azimuth-atan(solarAxis.z,solarAxis.x)/6.283185;
        float y=.501+asin(min(a,1.))/3.14159;
        dx.y=dFdx(y);dy.y=dFdy(y);
        vec3 gold=textureGrad(sunrise,vec2(u+.15,y),dx,dy).rgb;
        vec3 blue=textureGrad(noon,vec2(u+.132,clamp(y,.506,.994)),dx,dy).rgb;
        vec3 cloud=mix(gold*vec3(1.05,.74,.56),blue*vec3(1.45,1.64,2.02),fullSun);
        vec3 low=cover*mix(vec3(.743,.605,.542),vec3(1.13,1.12,1.14),fullSun);
        cloud=mix(cloud,low,overcast);
        // Forward scatter shares its direction with the specular lobes.
        float facing=max(0.,dot(solarAxis,v));
        float spread=pow(facing,9.);
        float core=pow(facing,420.);
        // The solar disc subtends just over half a degree. Anti-alias
        // the limb before the HDR highlight reaches the lens pass.
        float angle=length(v-solarAxis);
        float width=max(.00068,fwidth(angle));
        float disc=1.-smoothstep(.00464-width,.00464+width,angle);
        vec3 light=vec3(1.,.911,.744)*solarColor;
        cloud*=mix(vec3(.79,.894,1.03),vec3(1.12,1.05,.91),spread);
        cloud+=light*(1.-.947*overcast)*((.166*spread+1.77*core)*(1.-.87*wet)+
            (9.4*disc+.038/(.014+angle))*pow(1.-.98*wet,3.));
        day=mix(horizon,cloud,smoothstep(.0,.085,a));
      }
      gl_FragColor=vec4(mix(mix(mist,sky,smoothstep(-.028,.098,a)*.91+.08),day,daylight),1.);
      #include <colorspace_fragment>
    }`});
  const sky=new T.Mesh(new T.SphereGeometry(300,36,18),skyMat);world.add(sky);
  world.add(makeJamsil(u));
  const backdrop=makeSkyline(u,ridges,distantLots);world.add(backdrop);
  const rain=makeRain(lighting,u,ground);world.add(rain);
  const puddle=new T.Color('#172b39'),dawn=new T.Color('#c08772'),day=new T.Color('#9ab6cc');
  const sunPath={},white=new T.Color(0xffdfbf),cool=new T.Color(0xc8deff),warmSun=new T.Color(0xffc57c);
  const storm=new T.Color('#7d8e9c'),lowCloud=new T.Color('#2f3943');
  const high=new T.Color('#366b99'),dark=new T.Color('#061427');
  let ticks=0,screenRevision=-1,lastProbe=-100,lastTier=-1,probeDay=-1,probeWet=-1;
  const probeCenter=new T.Vector3(1e4,0,1e4);
  function render(camera,player,clock,wet,quality,time,police,indoor,cars=[],drivingDt=0){
    setInterior(!!indoor);
    if(indoor){
      if(room?.id==='garage'){
        ambient.intensity=.32;sun.intensity=.37;rim.intensity=.36;scene.environmentIntensity=.21;
      }
      roomLight.draw(room,camera,quality);
      lens(scene,camera,quality,true,0,null,0,room?.id==='garage');
      probeCenter.set(1e4,0,1e4);lastTier=-1;return;
    }
    scene.fog=fog;
    const solar=skyState(clock,wet,sunPath),morning=solar.sky,daylight=solar.day;
    sky.position.copy(camera.position);
    fog.color.copy(puddle).lerp(dawn,morning*.72).lerp(day,solar.high);
    u.overcast.value=solar.cloud;
    cloudWind(time,u.wind.value);
    fog.color.lerp(lowCloud,solar.cloud*(1-morning)*.41).lerp(storm,solar.haze);
    const axis=u.solarAxis.value;
    axis.set(solar.x,solar.y,solar.z);sun.position.copy(axis).multiplyScalar(64);
    u.solarColor.value.set(solar.red,solar.green,solar.blue);
    skyMat.uniforms.daylight.value=morning;
    skyMat.uniforms.fullSun.value=solar.high;
    skyMat.uniforms.zenith.value.copy(dark).lerp(high,morning);
    fog.density=.0041+wet*.00073-daylight*.00129*(1.-.56*wet);
    u.haze.value.copy(fog.color);
    u.day.value=.75*daylight+.25*morning;u.hour.value=clock;
    ambient.color.copy(cool).lerp(white,.27+.12*daylight);
    ambient.intensity=.47+morning*(.76+.416*solar.high)+.15*solar.haze;
    sun.color.copy(white).lerp(warmSun,solar.warm);
    sun.intensity=.65+solar.direct*(4.36-2.65*wet)*solar.beam;
    rim.intensity=.7+morning*.16;
    scene.environmentIntensity=.36+daylight*.62;
    paths.update(player,quality);
    update(player,quality);showWires(player);tallGrass(player,quality);lightPlayer(player,daylight,time);
    u.windowCount.value=windows.update(player,quality);
    u.displayCount.value=media.update(player,time,u.day.value);
    rain.update(time,wet,daylight,quality,renderer.domElement.height,camera);
    movingLights(player,cars,quality);props(player,quality);spray(player,cars,wet,time,quality);
    u.clock.value=time;u.wet.value=wet;u.lodDistance.value=[201,266,334][quality];
    u.head.value.set(player.x,player.z,player.car?Math.sin(player.yaw):0,player.car?Math.cos(player.yaw):0);
    if(police)u.blueLight.value.set(police.x,police.z,Math.sin(time*14)>.1?1:0,Math.sin(time*14)<-.1?1:0);
    else u.blueLight.value.set(0,0,0,0);
    if(lastTier!==quality){
      const w=[512,768,1152,1440][quality];reflection.setSize(w,Math.round(w*9/16));lastTier=quality;
    }
    shadows.render(player,quality,axis,u.day.value,wet,airLights);
    shadows.uniforms.solarWeight.value*=1-.54*solar.cloud;
    ticks++;
    const far=(probeCenter.x-player.x)**2+(probeCenter.z-player.z)**2;
    const weatherChanged=Math.abs(probeDay-u.day.value)>.035||Math.abs(probeWet-wet)>.07;
    const probeDue=far>49||weatherChanged||time-lastProbe>(quality===0?.6:.15)&&(far>1.2||media.revision!==screenRevision);
    // Capture only the city. The player's car never samples a texture while it is being written.
    if(probeDue){
      probeDay=u.day.value;probeWet=wet;screenRevision=media.revision;
      probeCenter.set(player.x,1.5,player.z);probe.position.copy(probeCenter);lastProbe=time;
      const hide=[];
      for(const o of scene.children)if(o!==world&&o.visible&&!o.isLight){hide.push(o);o.visible=false;}
      sky.position.copy(probeCenter);rain.visible=false;street.visible=false;landGroup.visible=false;
      u.mirrorPass.value=1;
      u.streetProbe.value=null;
      setActorEnvironment(null,0);
      probe.update(renderer,scene);
      u.streetProbe.value=environment.texture;u.probeOrigin.value.copy(probeCenter);
      u.mirrorPass.value=0;
      for(const o of hide)o.visible=true;
      sky.position.copy(camera.position);street.visible=true;landGroup.visible=true;rain.visible=wet>.45;
    }
    setVehicleEnvironment(environment.texture,wet);setActorEnvironment(environment.texture,wet);
    if(ticks===1||time===0||ticks%[3,2,1,1][quality]===0||far>49){
      refCam.copy(camera);refCam.position.y*=-1;refCam.rotation.x*=-1;refCam.rotation.z*=-1;
      // Give waves real sky and buildings beyond all four screen edges.
      // No additional render pass, just a slightly wider water reflection.
      const river=banks.some(([a,b,c,d])=>player.x>a&&player.x<b&&player.z>c&&player.z<d);
      backdrop.visible=river;
      if(river){
        refCam.projectionMatrix.elements[0]*=.84;refCam.projectionMatrix.elements[5]*=.84;
        refCam.projectionMatrixInverse.copy(refCam.projectionMatrix).invert();
      }
      refCam.updateMatrixWorld();u.mirrorVP.value.multiplyMatrices(refCam.projectionMatrix,refCam.matrixWorldInverse);
      street.visible=rain.visible=landGroup.visible=false;u.mirrorPass.value=1;
      // The facade and deck share uniforms. Unbind the color attachment during the mirror pass.
      u.mirror.value=null;
      renderer.setRenderTarget(reflection);renderer.render(scene,refCam);renderer.setRenderTarget(null);
      backdrop.visible=false;
      u.mirror.value=reflection.texture;u.mirrorPass.value=0;
      rain.visible=wet>.45;street.visible=landGroup.visible=true;
    }
    renderRearView(renderer,scene,camera,player,quality,time);
    shopView(renderer,scene,camera,quality,time,rain,glassMat);
    backdrop.visible=true;
    lens(scene,camera,quality,false,daylight,airLights,wet,false,drivingDt?player.car:null,drivingDt);
    backdrop.visible=false;
  }
  // Sample the opposite frontage at the venue when the door opens. The
  // panoramic render is shared by the two glass panes until the player exits.
  const outside=new T.WebGLRenderTarget(1280,512,{type,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});
  const eye=new T.PerspectiveCamera(66,2.5,.2,323);
  function streetView(site){
    if(!['cafe','shop','bank','print','clinic','hotel'].includes(site.id))return null;
    const side=offset(site,site.yaw,-.49);
    eye.position.set(side.x,1.83,side.z);
    eye.lookAt(side.x+Math.sin(site.yaw),1.89,side.z+Math.cos(site.yaw));
    eye.updateMatrixWorld();
    const restore=scene.children.filter(n=>n!==world&&n.visible&&!n.isLight);
    for(const n of restore)n.visible=false;
    const before=sky.position.clone(),drops=rain.visible;
    sky.position.copy(eye.position);rain.visible=false;
    const target=renderer.getRenderTarget();
    u.panePlane.value.w=0;
    renderer.setRenderTarget(outside);renderer.render(scene,eye);
    renderer.setRenderTarget(target);
    for(const n of restore)n.visible=true;
    sky.position.copy(before);rain.visible=drops;
    return outside.texture;
  }
  function prepareStreet(p,quality){
    update(p,quality);props(p,quality);
    return Promise.race([Promise.all([update.ready(),props.ready()]),new Promise(resolve=>setTimeout(resolve,450))]);
  }
  return {world,ground,footfall:makeFootfall(scene,u),render,atlas,mat,update,setInterior,roomLight,prepareStreet,streetView,
    setRoom(value){room=value;if(!room)roomLight.reset();}
  };
}
