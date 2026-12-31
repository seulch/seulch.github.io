// Last Deposit — character rigs, clothing and grounded locomotion. Units are metres.
import * as THREE from 'three';
import {shadeStandard} from './street-shadows.js';
import { characterDetail } from './actors/details.js';
import {articulate,expression,updateExpression,faceVertex,faceFragment,mouths} from './actors/expression.js';
import { dressActor } from './actors/garments.js';
import {followHair,portraits} from './actors/portrait.js';
import {captureFall,animateFall} from './actors/fall-pose.js';
import {impactMotion} from './actors/impact-pose.js';
import {updatePresence,doorReach,doorLook} from './actors/presence.js';
import {streetShape,streetPigment,streetPortrait,witnessPose} from './actors/pedestrians.js';
import {wearStreet,streetActivity,carryParcel} from './actors/streetwear.js';
import {carryUmbrella,curl} from './actors/umbrella.js';
import { moveBody, measureLeg, boardBody } from './actors/locomotion.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

const { PI, sin, max, abs } = Math;
const { clamp } = THREE.MathUtils;
const assets = new Map(), rigs = new WeakMap();
let preload, patches, twill, faces, haircuts, profiles, bomber;

const streetReflection={value:null},rainFilm={value:0};
let grain;
export function setActorEnvironment(texture,wet){
  streetReflection.value=texture;
  rainFilm.value=texture?clamp(wet,0,1):0;
}

// One small repeating height field in bind space. Grain, pores and rounded
// beads use distinct channels so water can dry without erasing the leather.
function surfaceGrain(){
  if(grain)return grain;
  const n=256,data=new Uint8Array(n*n*4),grid=32;
  let seed=47025;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const points=Array.from({length:grid*grid},()=>[rand(),rand()]);
  for(let j=0,k=0;j<n;j++)for(let i=0;i<n;i++,k+=4){
    const x=i*grid/n,y=j*grid/n;
    let first=9,second=9;
    for(let r=Math.floor(y)-1;r<=Math.floor(y)+1;r++)for(let c=Math.floor(x)-1;c<=Math.floor(x)+1;c++){
      const q=points[(r&(grid-1))*grid+(c&(grid-1))],dx=x-c-q[0],dy=y-r-q[1];
      const dist=dx*dx+dy*dy;
      if(dist<first){second=first;first=dist;}else if(dist<second)second=dist;
    }
    data[k]=255*(.35*rand()+.65*(1-Math.exp(-6*(second-first))));
    data[k+1]=255*rand();
    data[k+3]=255;
  }
  for(let count=0;count<610;count++){
    const x=rand()*n,y=rand()*n,r=.55+2.6*rand()**3,h=r*(1.03+rand()**6*2.1);
    for(let j=Math.floor(y-h);j<=y+h;j++)for(let i=Math.floor(x-r);i<=x+r;i++){
      const u=(x-i)/r,v=(y-j)/h,d=1-u*u-v*v;
      if(d<=0)continue;
      const k=4*((j&(n-1))*n+(i&(n-1)))+2;
      data[k]=max(data[k],255*Math.sqrt(d));
    }
  }
  grain=new THREE.DataTexture(data,n,n);
  grain.wrapS=grain.wrapT=THREE.RepeatWrapping;
  grain.minFilter=THREE.LinearMipmapLinearFilter;grain.magFilter=THREE.LinearFilter;
  grain.generateMipmaps=grain.needsUpdate=true;
  return grain;
}
// All variants share geometry, textures, and shader programs. Only the joint transforms
// and animation clocks are per-instance. All imports are relative to this module.
export async function loadActors({cloth,bodies}) {
  if (!preload) {
    const loader = new GLTFLoader();
    const texture = async name => {
      const map=new THREE.Texture(await cloth[name]);
      map.needsUpdate=true;
      if(name!=='twill')map.colorSpace=THREE.SRGBColorSpace;
      map.anisotropy=4;
      return map;
    };
    preload = Promise.all([texture('twill').then(m=>twill=m),texture('bomber').then(m=>bomber=m),
      texture('faces').then(m=>faces=m),texture('hair').then(m=>haircuts=m),texture('profiles').then(m=>profiles=m),
      ...bodies.map(async ([name,bytes]) => {
      const { scene } = await loader.parseAsync(await bytes,new URL('./actors/',import.meta.url).href);
      const body = scene.getObjectByName('Character');
      body.material.map.anisotropy = 4;
      articulate(body.geometry,name);
      // Avoid a full CPU skinning pass for bounding volumes when a pose changes.
      body.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .80, 0), 1.32);
      body.castShadow = body.receiveShadow = true;
      assets.set(name, scene);
    })]).catch(e => { preload = null; throw e; });
  }
  await preload;
}

// Uniform lettering is printed on the cloth in the rest pose.
function patchAtlas() {
  if (patches) return patches;
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.textAlign = 'center';
  ctx.fillStyle = '#101f37'; ctx.fillRect(10,16,492,223);
  ctx.strokeStyle = '#7899ad'; ctx.lineWidth = 5; ctx.strokeRect(19,25,474,204);
  ctx.fillStyle = '#e0e5df'; ctx.font = '900 87px sans-serif';
  ctx.fillText('경  찰',256,111);
  ctx.font = 'bold 84px sans-serif'; ctx.fillText('POLICE',256,201);
  patches = new THREE.CanvasTexture(c);
  patches.colorSpace = THREE.SRGBColorSpace;
  patches.anisotropy = 4;
  return patches;
}

// Garment tones are in sRGB. We retain the source weave, folds, shadows, and skin.
const jackets = [
  [0x302f2e,0x344863], [0x9c3024,0x242737], [0x15686f,0x252e38],
  [0xd4d1c9,0x2e4661], [0x1b2130,0x1b1f27], [0xad6923,0x2b3443]
];
const street = [
  [0x927750,0x34373d], [0x667b86,0x2e3238], [0x754449,0x2d4355],
  [0x3d615c,0x545965], [0x8892a8,0x343849], [0x6c5343,0x34333a],
  [0xa19786,0x395068], [0x425372,0x4b4241]
];

const garmentStyle={jackets,rainFilm,streetReflection,get bomber(){return bomber;}};
function clothing(model, role, index,face,look=null) {
  const wardrobes=face.wardrobes??=new Map();
  index %= role === 'civilian' ? street.length : role === 'player' ? jackets.length : 1;
  const key = [model,role,look?'walk-'+look.id:index].join('/');
  if (wardrobes.has(key)) return wardrobes.get(key);
  const material = assets.get(model).getObjectByName('Character').material.clone();
  material.name = key;
  const offDuty = role === 'civilian';
  const pair = look?[look.jacket,look.pants]:offDuty ? street[index % street.length] : role === 'player' ? jackets[index % jackets.length]
    : role === 'mina' ? [0xa95736,0x314965] : role === 'tae' ? [0x273340,0x58606c]
    : [0x203350,0x202736];
  const patch = role === 'player' ? 1 : role === 'police' ? 2 : 0;
  const garment = {
    // original garment luminance, trouser luminance, cuff and hem heights
    joon:[.72,.016,.859,.868], mina:[.48,.258,.801,.811], tae:[.026,.30,.856,.855],
    patrol:[.027,.021,1.21,1.10], elder:[.28,.087,.884,.86], student:[.69,.02,.85,.797]
  }[model];
  material.roughness = .78;
  material.metalness = 0;
  material.envMapIntensity = .61;
  material.customProgramCacheKey = () => 'last-deposit-clothing';
  material.onBeforeCompile = shader => {
    const secondary=look?.second??model;
    Object.assign(shader.uniforms, {
      otherHead:{value:new THREE.Vector4(...portraits[secondary])},
      otherMouth:{value:new THREE.Vector4(...mouths[secondary]).setW(portraits[secondary][4])},
      secondWeight:{value:look?.mix??0},
      person:{value:look?new THREE.Vector4(1+look.cut,look.complexion,look.shoes,look.jaw):new THREE.Vector4()},
      lookKey:{value:look?new THREE.Vector4(look.age,look.hair,look.build,look.code.includes('L')?1:0):new THREE.Vector4()},
      innerColor:{value:new THREE.Color(look?.tee??0)},lookAccent:{value:new THREE.Color(look?.trim??0)},
      jacket: {value:new THREE.Color(pair[0])}, denim: {value:new THREE.Color(pair[1])},
      fabric: {value:new THREE.Vector4(...garment)}, insignia:{value:patch},
      patchMap:{value:patchAtlas()}, twillMap:{value:twill},
      hairTravel:{value:face.hairTravel},mouth:{value:face.mouth},eyelids:{value:face.eyelids},jaw:{value:face.jaw},
      response:{value:face.response},
      grainMap:{value:surfaceGrain()},streetReflection,rainFilm,
      portrait:{value:new THREE.Vector4(...portraits[model])}, pupilCenter:{value:portraits[model][4]},
      portraitMap:{value:faces},haircutMap:{value:haircuts},profileMap:{value:profiles},outfitMap:{value:bomber}
    });
    shader.vertexShader = `
      uniform vec4 person,lookKey;
      varying vec3 restPoint;
      varying vec3 restNormal;
      ${faceVertex}
      attribute vec2 _cloth;
      attribute float _cavity;
      varying float cavity;
      varying vec2 clothZone;
    ` + shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      restPoint = position;
      flexFace(transformed);
      ${streetShape}
      restNormal = normal;
      clothZone = _cloth;
      cavity = _cavity;
    `).replace('#include <project_vertex>',`
      #include <project_vertex>
      faceSight=vec3(0.,0.,1.);
      #ifdef USE_SKINNING
        if(position.y>1.55&&position.z>.01)
          faceSight=(-mvPosition.xyz)*(normalMatrix*mat3(skinMatrix));
      #endif
    `);
    shader.fragmentShader = `
      uniform vec4 person,lookKey;
      varying vec3 restPoint;
      varying vec3 restNormal;
      varying vec2 clothZone;
      uniform vec3 jacket, denim,innerColor,lookAccent;
      uniform vec4 fabric, portrait;
      uniform float pupilCenter,secondWeight;
      uniform vec4 otherHead,otherMouth;
      uniform sampler2D portraitMap, haircutMap, profileMap, outfitMap;
      uniform sampler2D patchMap, twillMap;
      uniform sampler2D grainMap;
      uniform samplerCube streetReflection;
      uniform float rainFilm;
      varying float cavity;
      uniform float insignia;
      ${faceFragment.replace('vec3 skin=pigment(uv);','vec3 skin=pigment(uv);'+streetPortrait)}
    ` + shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      vec3 base = diffuseColor.rgb;
      vec3 p = restPoint;
      float y = p.y;
      float lightness = dot(base, vec3(.2126, .7152, .0722));
      float sleeve = clothZone.x;
      float lining = clothZone.y;
      float rim = mix(fabric.w, fabric.z, sleeve);
      float jacketArea = smoothstep(rim-.008,rim+.013,y) * (1.-smoothstep(1.524,1.548,y));
      float trousers = (1.-sleeve) * (1.-smoothstep(rim-.02,rim+.004,y))*smoothstep(.101,.136,y);
      // Preserve the undershirt, exposed skin, and hair. Keep the police belt intact.
      float shirt = 0.;
      if (insignia < 1.5 && fabric.z > .83) {
        shirt = (1.-smoothstep(.045,.077,abs(p.x))) * smoothstep(-.015,.024,p.z)
          * smoothstep(.42,.79,lightness);
      }
      float skin = smoothstep(.019,.082,base.r-base.b) * smoothstep(.05,.17,base.r);
      // The open collar exposes the throat well below the bottom of the
      // portrait atlas. A garment projection here used to emboss the zipper on skin.
      float neckMask=(1.-smoothstep(.061,.094,abs(p.x)))*smoothstep(1.328,1.402,y);
      float faceSkin = skin * max(max(smoothstep(1.435,1.515,y),neckMask),sleeve*(1.-smoothstep(fabric.z-.025,fabric.z+.01,y)));
      float hair = smoothstep(1.48,1.59,y)*(1.-smoothstep(.016,.086,lightness));
      if (sleeve>.5 && y<fabric.z+.04) jacketArea *= 1.-skin;
      jacketArea*=1.-neckMask*skin;
      float textile = clamp(lightness/fabric.x,.18,1.9);
      float twill = clamp(lightness/fabric.y,.18,1.9);
      vec3 top = jacket * textile * (.72 + .3 * textile);
      // Thin woven herringbone, attenuated in the distance.
      vec2 weaveUV = vec2(p.x+p.z, y) * 1600.;
      float weave = sin(weaveUV.x)*sin(weaveUV.y);
      top *= 1. + .045 * weave * (1.-smoothstep(.35,2.,fwidth(weaveUV.y)));
      if (insignia > 1.5) {
        jacketArea *= smoothstep(1.093,1.154,y) * (1.-skin);
        trousers *= 1.-smoothstep(.905,.945,y);
      }
      if (fabric.z < .83) {
        // Mina's hair and crossbody strap cross her jumper.
        jacketArea *= smoothstep(.035,.175,lightness);
      }
      diffuseColor.rgb = mix(base, top, jacketArea*(1.-shirt));
      diffuseColor.rgb = mix(diffuseColor.rgb, denim*twill, trousers);
      vec3 seamColor = mix(denim, jacket, smoothstep(rim-.028,rim+.005,y));
      if (insignia>1.5 && y>1.05 && y<1.3 && sleeve<.5 && abs(p.x)>.13) {
        diffuseColor.rgb = mix(diffuseColor.rgb,jacket*.67,skin);
      }
      diffuseColor.rgb = mix(diffuseColor.rgb,seamColor*.63,lining*(1.-smoothstep(1.27,1.33,y)));
      if (insignia>.5 && insignia<1.5) {
        // Knit cuffs, piping, and the stitched yoke follow the rest-pose garment.
        float ax = abs(p.x);
        float band = abs(y-mix(.901,.89,sleeve));
        float line = 1.-smoothstep(.001,.003,abs(band-.006));
        float upper = (1.-smoothstep(.022,.027,band));
        float knit = .67+.055*cos((p.x+p.z)*560.);
        diffuseColor.rgb = mix(diffuseColor.rgb,top*knit,upper*jacketArea);
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.125,.098,.074),line*jacketArea*.41);
        float shoulder = abs(y-1.415+.125*ax);
        float piping = 1.-smoothstep(.001,.0038,shoulder);
        float rib = 1.-smoothstep(.002,.004,abs(shoulder-.006));
        diffuseColor.rgb *= 1. + jacketArea*(.19*piping-.32*rib)*(1.-shirt);
        if (sleeve>.5 && ax>.218) {
          float sleeveBadge = (1.-smoothstep(.032,.037,abs(y-1.278))) * (1.-smoothstep(.034,.041,abs(p.z+.063)));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.028,.033,.042),sleeveBadge);
          float bar = 1.-smoothstep(.002,.005,abs(abs(y-1.277)-.009));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.26,.106,.037),sleeveBadge*bar*.62);
        }
        if (p.z<-.031 && y<.865 && y>.70 && sleeve<.5) {
          vec2 pocket = vec2((ax-.096)*.95,y-.80+.095*(ax-.10));
          float edge = max(abs(pocket.x)-.055,max(pocket.y-.044,-pocket.y-.062+.31*abs(pocket.x)));
          diffuseColor.rgb *= 1.-.16*(1.-smoothstep(-.001,.003,edge));
          diffuseColor.rgb += vec3(.038,.029,.02)*(1.-smoothstep(.0008,.002,abs(edge)));
        }
        if (y<.13) {
          float sole = smoothstep(.022,.029,y);
          float heel = 1.-smoothstep(-.07,-.019,p.z);
          float edge = 1.-smoothstep(.001,.004,abs(y-.034));
          float stripe = 1.-smoothstep(.006,.011,abs(p.z-.032+1.04*(y-.061)));
          diffuseColor.rgb *= mix(vec3(.69,.72,.79),vec3(.36,.41,.5),sole);
          diffuseColor.rgb = mix(diffuseColor.rgb,jacket,sole*max(heel,stripe)*.78);
          diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.22,.175,.132),edge*.45);
        }
      }
      // The garment atlas contains separate front, back, sleeve and leg panels.
      // Rest coordinates follow the rig. Preserve the original face and shirt maps.
      float cloth = clamp((jacketArea*(1.-shirt)+trousers)*(1.-faceSkin),0.,1.);
      float front = step(-.025,p.z);
      float ux = .5 + p.x * (front-.5) * 4.55;
      vec2 panel = vec2(ux,(y-.882)/.592);
      vec2 cell = vec2(front,1.);
      float normalizedGrey = .292;
      if (sleeve>.5) {
        cell = vec2(0.,0.);
        panel = vec2(.47+(p.z+.034)*3.9,(y-fabric.z)/.563);
        normalizedGrey=.372;
      } else if (y<rim) {
        cell = vec2(1.,0.);
        panel = vec2(.47+(abs(p.x)-.093)*3.91,(y-.107)/.763);
        normalizedGrey=.398;
      }
      vec2 fabricUV=(cell+.016+.968*clamp(panel,0.,1.))*.5;
      float relief=texture2D(twillMap,fabricUV).r;
      float detail=clamp(relief/normalizedGrey,.26,1.76);
      float strength=insignia>.5&&insignia<1.5?.93:.67;
      diffuseColor.rgb*=mix(1.,detail*detail*.62+detail*.38,cloth*strength);
      diffuseColor.rgb=mix(diffuseColor.rgb,base*vec3(.94,.78,.70),faceSkin*.42);
      if(sleeve>.5&&y<fabric.z&&faceSkin>.1) {
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.65,.389,.276),faceSkin*.79);
      }
      float skinValue=dot(diffuseColor.rgb,vec3(.299,.587,.114));
      diffuseColor.rgb*=1.+faceSkin*.19*(skinValue-.42);
      float eyeMask=0.,wetLip=0.;
      float glint=0.,lidRelief=0.;
      float surfaceDetail=0.,coveredEar=0.;
      float strands=0.;
      if(y>1.476) {
        float back=1.-step(-.024,p.z);
        vec2 panelXY=vec2(p.x*(1.-2.*back),y-1.638);
        vec2 sheetUV=panelXY/.312+.5;
        vec3 facePigment;
        if(back<.5)facePigment=portraitFront(p,sheetUV,eyeMask,glint,wetLip,lidRelief);
        else facePigment=texture2D(haircutMap,(sheetUV+portrait.xy)/vec2(3.,2.)).rgb;
        float sideArea=smoothstep(.024,.06,abs(p.x))*(1.-smoothstep(.018,.08,abs(p.z+.022)));
        vec2 profileUV=(vec2(p.z,y-1.638)/.312+.5+portrait.xy)/vec2(3.,2.);
        vec3 profilePigment=texture2D(profileMap,profileUV).rgb;
        facePigment=mix(facePigment,profilePigment,sideArea);
        if(portrait.x==1.&&portrait.y==1.){
          // The front scan contains a visible ear that is covered by the
          // side-swept hair in profile. Keep that lock continuous instead
          // of projecting the ear onto hair and stretching it over the jaw.
          float line=.023+clamp((y-1.588)*.426,-.021,.046);
          // The lock on her right temple sweeps past the ear towards the
          // chin. Do not let the cheek print project through the part.
          float overEar=smoothstep(.051,.073,p.x)*smoothstep(1.543,1.584,y)*
            (1.-smoothstep(1.619,1.669,y));
          line+=overEar*(.015+.0027*sin(y*93.));
          float curtain=smoothstep(.038,.067,abs(p.x))*(1.-smoothstep(line-.011,line+.007,p.z));
          float swept=overEar*(1.-smoothstep(line-.003,line+.003,p.z));
          curtain=max(curtain,swept);
          coveredEar=swept;
          vec2 wave=vec2(p.z*.71-.006+.023*(y-1.643),y-1.638);
          wave.x-=overEar*.009;
          vec3 temple=texture2D(profileMap,((wave/.312+.5)+portrait.xy)/vec2(3.,2.)).rgb;
          facePigment=mix(facePigment,temple,curtain);
          sideArea=max(sideArea,curtain);
        }
        float surfaceY=smoothstep(1.492,1.537,y);
        float side=smoothstep(.004,.042,abs(p.z+.024));
        float facing=smoothstep(.09,.52,abs(restNormal.z));
        float surfaceMask=surfaceY*max(side*mix(.45,1.,facing),sideArea);
        // Avoid projecting the neutral background over ears and temple seams.
        float ch=facePigment.r-facePigment.b;
        float grey=(1.-smoothstep(.006,.024,abs(ch)))*smoothstep(.108,.18,facePigment.r)*(1.-smoothstep(.14,.22,abs(facePigment.r-.216)));
        if(portrait.y>0.||portrait.x<1.5)surfaceMask*=1.-grey*smoothstep(.048,.072,abs(p.x));
        else surfaceMask*=1.-grey*smoothstep(.067,.087,abs(p.x))*(1.-smoothstep(1.631,1.662,y));
        float luminance=dot(facePigment,vec3(.25,.64,.11));
        float newHair=(1.-smoothstep(.041,.114,luminance))*(1.-eyeMask)*(1.-wetLip);
        if(oral.x>.5){surfaceMask=1.;newHair=0.;}
        // The atlas for the uniform cap shows its badge only on the front.
        if(insignia>1.5&&back>.5&&y>1.655)surfaceMask=1.;
        float headSkin=smoothstep(.019,.087,ch);
        float tone=1.0-.35*skin*(1.-surfaceMask);
        diffuseColor.rgb*=mix(1.,tone,surfaceY);
        diffuseColor.rgb=mix(diffuseColor.rgb,facePigment*vec3(.925,.858,.845),surfaceMask);
        faceSkin=mix(faceSkin,headSkin,surfaceMask);
        hair=mix(hair,newHair,surfaceMask);
        // Fine comb marks on the sidewalls where the two projections meet.
        float strand=p.x*1310.+sin(p.y*21.+p.z*12.)*14.+p.z*317.;
        strands=sin(strand)*sin(strand*.53)*(1.-smoothstep(1.,4.,fwidth(strand)))*hair;
        diffuseColor.rgb*=1.+strands*.29*hair*(1.-surfaceMask);
        // A painted lash or nostril is pigment rather than a deep
        // groove. Embossing its full contrast makes it sparkle in motion.
        float eyeBand=(1.-smoothstep(.044,.083,abs(y-portrait.z)))*smoothstep(.021,.062,p.z);
        surfaceDetail=surfaceMask*(sqrt(luminance)*(.19*faceSkin+hair*.86)+.022*strands)
          *(1.-.85*eyeBand)*(1.-eyeMask);
      }
      // Long hair continues over the sweater beyond the portrait crop.
      // Parameterize the front lock and back separately so the fine strands
      // follow the shoulder drape without stretching horizontally.
      if(portrait.x==1.&&portrait.y==1.&&y>1.215&&y<1.662){
        float behind=1.-smoothstep(-.108,-.054,p.z);
        float lock=smoothstep(.028,.07,-p.x)*smoothstep(-.02,.014,p.z);
        float curtain=max(behind,lock)*(1.-smoothstep(.036,.134,lightness))*
          smoothstep(1.222,1.302,y)*(1.-smoothstep(1.541,1.662,y));
        float across=mix(p.x-.56*p.z,p.x-.66*sign(p.x)*(p.z+.146),behind);
        across+=.007*sin(13.*y+across*22.)+.0021*sin(y*27.+across*37.);
        vec2 comb=vec2(across,y);
        vec2 filament=texture2D(grainMap,comb*vec2(6.75,.062)).rg-.5;
        vec2 wide=texture2D(grainMap,comb*vec2(1.78,.086)).rg-.5;
        float strand=.44*filament.x+.68*filament.y+.59*wide.x+.53*wide.y;
        vec3 umber=mix(vec3(.012,.009,.009),vec3(.039,.029,.027),clamp(lightness*12.,0.,1.));
        diffuseColor.rgb=mix(diffuseColor.rgb,umber*(1.+1.19*strand),curtain*.83);
        hair=max(hair,curtain);
        faceSkin*=1.-curtain;
        cloth*=1.-curtain;
        strands+=strand*curtain;
        surfaceDetail+=.102*strand*curtain;
      }
      ${streetPigment}
      if(insignia>1.5&&p.z<-.04&&sleeve<.5) {
        vec2 uvp=vec2(.5-p.x/.254,.5+(y-1.30)/.122);
        if(min(uvp.x,uvp.y)>0.&&max(uvp.x,uvp.y)<1.) {
          vec4 printInk=texture2D(patchMap,uvp);
          diffuseColor.rgb=mix(diffuseColor.rgb,printInk.rgb*(.58+.31*textile),printInk.a);
        }
      }
      if(insignia==1.&&p.z<-.03&&y>1.414&&y<1.55) {
        float collar=(1.-smoothstep(.072,.139,abs(p.x)))*(1.-smoothstep(.006,.042,base.r-base.b));
        diffuseColor.rgb=mix(diffuseColor.rgb,jacket*.75*(.92+.115*sin(p.x*991.)),collar);
      }
      // Orthographic panels on Joon's worn leather, selvedge jeans and
      // trainers. Blend by bind normal so the weave follows elbow flexion.
      float worn=0.;
      if(insignia==1.&&y<1.546) {
        float rear=1.-step(-.034,p.z);
        float v=.5+(y-.886)/2.235;
        vec2 fb=vec2((.5+rear)/3.+(1.-2.*rear)*p.x/2.235,v);
        vec2 profile=vec2(5./6.+p.z/2.235,v);
        vec3 swatch=texture2D(outfitMap,fb).rgb;
        vec3 flank=texture2D(outfitMap,profile).rgb;
        float sideMix=smoothstep(.45,.85,abs(restNormal.x));
        float waist=1.-smoothstep(.063,.116,abs(y-.792));
        sideMix*=1.-waist*(1.-sleeve);
        vec3 rgb=mix(swatch,flank,sideMix);
        float grey=1.-smoothstep(.008,.046,length(rgb-vec3(.215)));
        float shoe=1.-smoothstep(.099,.144,y);
        float upper=smoothstep(.862,.886,y);
        float chestSkin=faceSkin*smoothstep(1.30,1.368,y);
        float mark=(1.-sleeve*(1.-smoothstep(.851,.872,y)))*(1.-chestSkin);
        float shirtPrint=step(.29,rgb.g)*upper;
        vec3 coatTint=jacket/vec3(.02956,.02843,.02732);
        vec3 jeansTint=denim/vec3(.030,.051,.092);
        vec3 tinted=rgb*mix(mix(vec3(.84),jeansTint,1.-shoe),mix(coatTint,vec3(1.),shirtPrint),upper);
        float useMap=(1.-grey)*mark;
        diffuseColor.rgb=mix(diffuseColor.rgb,tinted,useMap*.945);
        worn=sqrt(dot(rgb,vec3(.2126,.7152,.0722)))*useMap;
      }
      float occlusion=mix(clamp(cavity,.0,1.),.93,coveredEar);
      // The inside panel on Mina's scan is in full shadow in the bind
      // pose. Bring its knit around the elbow when she raises an arm.
      if(fabric.z<.83&&sleeve>.22&&y>.803&&y<1.322){
        float panel=smoothstep(.22,.69,sleeve)*smoothstep(.803,.85,y)*(1.-smoothstep(1.247,1.322,y));
        vec2 stitch=vec2(p.x+p.z,y);
        float nap=texture2D(grainMap,stitch*vec2(3.1,1.429)).r-.5;
        float rib=sin(1222.*stitch.x+4.*sin(y*225.));
        float knit=.63+.22*nap+.044*rib+.13*min(textile,1.);
        float innerPanel=max(clothZone.y,1.-smoothstep(.084,.26,lightness));
        diffuseColor.rgb=mix(diffuseColor.rgb,jacket*knit,panel*.92*innerPanel);
        occlusion=mix(occlusion,max(.84,occlusion),panel);
      }
      float heightAO=smoothstep(.015,.45,y);
      float leather=insignia==1.?jacketArea*(1.-shirt)*(1.-faceSkin)*smoothstep(.92,.965,y):0.;
      float skyFacing=smoothstep(-.23,.74,restNormal.y);
      float wetHide=rainFilm*leather*(.36+.64*skyFacing);
      // A single projection stretches drops into lines over the shoulder.
      // Cross-fade front, flank and top so both hide and pores follow the contour.
      vec3 grain=texture2D(grainMap,p.xy*4.85).rgb;
      if((insignia==1.&&y>.895&&y<1.55)||(y>1.41&&faceSkin>.02)){
        vec3 sides=restNormal*restNormal;
        sides*=sides;
        sides/=max(.001,sides.x+sides.y+sides.z);
        grain=grain*sides.z+texture2D(grainMap,p.zy*4.85).rgb*sides.x+
          texture2D(grainMap,p.xz*4.85).rgb*sides.y;
      }
      float leatherNoise=grain.r-.57;
      float droplets=grain.b*wetHide;
      float pores=(grain.g-.5)*faceSkin*(1.-eyeMask);
      // Cooler shadows at the temples, warmer blood-rich tissue at the
      // nose, malar pads, ears and lip margin. Use the same face landmarks
      // as the moving lids, in metres rather than unwrapped texture space.
      float complexion=faceSkin*(1.-eyeMask)*(1.-hair);
      float sebum=0.;
      if(y>1.391&&complexion>.005){
        vec2 under=vec2(abs(p.x-pupilCenter)-portrait.w,y-portrait.z);
        float frontFace=smoothstep(.012,.073,p.z);
        vec2 malar=(under-vec2(.011,-.024))/vec2(.028,.023);
        vec2 nose=(p.xy-vec2(mouth.x,mouth.y+.024))/vec2(.018,.015);
        float blush=max(.82*exp(-dot(malar,malar)),exp(-dot(nose,nose)))*frontFace;
        float pinna=smoothstep(.062,.079,abs(p.x))*(1.-smoothstep(.024,.061,abs(p.z+.019)))*
          (1.-smoothstep(.022,.043,abs(y-1.614)));
        float soft=max(pinna,blush);
        // A wider, softer sheen on the forehead and cheekbones, stronger
        // at the nose. Keep the grain anchored to skin as the head turns.
        // Soft falloff at the temples and beneath the jaw. The original
        // projection is front-lit and its fill flattens these planes.
        float temple=smoothstep(.038,.071,abs(p.x))*smoothstep(1.548,1.623,y);
        float chin=1.-smoothstep(1.492,1.539,y);
        diffuseColor.rgb*=1.-complexion*max(.16*temple,.20*chin);
        float midline=1.-smoothstep(.009,.028,abs(p.x-mouth.x));
        float forehead=smoothstep(.006,.026,under.y)*(1.-smoothstep(.046,.07,under.y));
        float bridge=midline*smoothstep(-.061,-.04,under.y)*(1.-smoothstep(.003,.035,under.y));
        sebum=complexion*frontFace*max(max(bridge,.63*forehead),.55*blush);
        if(y>1.504&&p.z>.016){
          vec2 variation=texture2D(grainMap,vec2(p.x-.62*smoothstep(.009,.058,abs(p.x))*sign(p.x)*p.z,y)*1.19).rg-.5;
          diffuseColor.rgb*=1.+complexion*(.086*variation.x+.069*variation.y);
          pores+=.23*variation.y*complexion;
        }
        vec3 tint=mix(vec3(.958,.941,.936),vec3(1.006,.814,.774),soft);
        diffuseColor.rgb*=mix(vec3(1.),tint,complexion);
        float stubble=insignia==1.?frontFace*smoothstep(1.495,1.52,y)*
          (1.-smoothstep(1.554,1.599,y))*(1.-wetLip)*(1.-smoothstep(.048,.07,abs(p.x))):0.;
        diffuseColor.rgb*=1.-complexion*stubble*(.07+.23*smoothstep(.19,.41,pores));
      }
      diffuseColor.rgb*=1.+.125*leatherNoise*leather-.28*wetHide-.18*droplets+.079*pores;
      // Chin and collar both cut off light falling onto the throat.
      float shade=neckMask*faceSkin*(1.-smoothstep(1.48,1.561,y));
      float throat=shade*smoothstep(1.37,1.462,y);
      vec3 neckTone=mix(base*vec3(.9,.78,.71),vec3(.511,.272,.181)*
        (.79+.33*lightness+.055*pores),throat*.67);
      diffuseColor.rgb=mix(diffuseColor.rgb,neckTone,.84*shade);
      diffuseColor.rgb*=1.-shade*(.19+.14*smoothstep(-.01,.07,p.z));
      if(insignia==1.&&sleeve>.5&&y<.898){
        float cuff=smoothstep(.828,.847,y)*(1.-smoothstep(.872,.89,y));
        diffuseColor.rgb=mix(diffuseColor.rgb,jacket*(.56+.062*sin((p.x+p.z)*490.)),cuff);
        faceSkin*=1.-cuff;
      }
      vec2 dome=vec2(abs(p.x-pupilCenter)-portrait.w,p.y-portrait.z)/.013;
      // The scan's baked crevice shadows describe the old folded socket.
      // Keep contact darkness at the corners but carry a smooth cheek
      // across the old seam, including below a fully closed lid.
      float orbit=(1.-smoothstep(.85,1.79,length(dome*vec2(.76,1.04))))*smoothstep(.027,.063,p.z);
      occlusion=mix(occlusion,.935,smoothstep(.11,.84,orbit)*.83);
      float cornealDome=max(0.,1.-dot(dome,dome))*eyeMask;
      float fibreHeight=lidRelief+.047*cornealDome+relief*cloth*(1.-throat)*(1.-smoothstep(1.412,1.523,y))*(insignia==1.?.32:1.)
        +.72*worn + lightness*faceSkin*.032+surfaceDetail+.029*pores
        +.034*leather*leatherNoise+.149*droplets;
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=mix(.79, .66+.18*(.5-relief),cloth);
      roughnessFactor=mix(roughnessFactor,.575-.24*min(worn,.64)-.183*wetHide-.13*droplets+.086*leatherNoise,leather);
      roughnessFactor=mix(roughnessFactor,.549-.122*sebum+.088*pores-.05*rainFilm*skyFacing,faceSkin);
      roughnessFactor=mix(roughnessFactor,.61+.044*strands-.083*rainFilm,hair);
      roughnessFactor=mix(roughnessFactor,.406,wetLip);
      roughnessFactor=mix(roughnessFactor,.32,eyeMask);
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      // Derivatives in view space give folds a changing response to passing lights.
      vec3 pu=dFdx(-vViewPosition),pv=dFdy(-vViewPosition);
      vec3 ru=cross(pv,normal),rv=cross(normal,pu);
      float determinantUV=dot(pu,ru);
      vec3 grad=sign(determinantUV)*(dFdx(fibreHeight)*ru+dFdy(fibreHeight)*rv);
      normal=normalize(max(1.e-10,abs(determinantUV))*normal-grad*.0035);
    `).replace('#include <opaque_fragment>',`
      // Soft red transport on the skin, cavity shading in garment and hair folds.
      vec3 toEye=normalize(vViewPosition);
      float edge=1.-clamp(dot(normal,toEye),0.,1.);
      float sheen=edge*edge*edge;
      // Break up the broad plastic highlight of the scalp under the
      // groom. Black hair reflects less fill perpendicular to its fibres.
      float roots=hair*smoothstep(1.566,1.689,y);
      outgoingLight*=1.-(.22+.12*rainFilm)*hair;
      outgoingLight-=.23*roots*reflectedLight.indirectSpecular;
      vec3 skinBounce=diffuseColor.rgb*vec3(.118,.044,.026)*complexion*edge;
      // Incidence-dependent skin sheen. Diffuse skin retains colour in
      // bright sky fill while the oilier nose and lips keep a highlight.
      if(complexion>.001&&y>1.41){
        vec3 sheenLight=reflectedLight.indirectSpecular+reflectedLight.directSpecular;
        float dry=complexion*(1.-.59*sebum)*(1.-wetLip);
        outgoingLight-=sheenLight*dry*(.51-.25*sheen);
        float sunlit=smoothstep(.32,.98,outgoingLight.r);
        outgoingLight*=1.-dry*(.044+.138*sunlit);
      }
      float skinPeak=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b));
      outgoingLight/=1.+.44*max(0.,skinPeak-.34)*complexion;
      // Use the same scene-linear frontage reflection as parked cars. A
      // broad lobe on the hide becomes sharp only on the convex water beads.
      if(eyeMask>.04||(rainFilm>.001&&(leather+hair)>.08)){
        vec3 ray=inverseTransformDirection(reflect(-toEye,normal),viewMatrix);
        float mip=clamp(3.33-1.64*wetHide-1.36*droplets-2.8*eyeMask,.55,3.5);
        vec3 reflection=textureLod(streetReflection,ray,mip).rgb;
        reflection/=1.+max(0.,max(reflection.r,max(reflection.g,reflection.b))-.27)*.81;
        float intensity=leather*(.048+.148*wetHide+.37*sheen+.17*droplets)
          +hair*(.034+.135*sheen);
        outgoingLight+=reflection*(rainFilm*intensity+(.056+.068*sheen)*eyeMask);
      }
      outgoingLight+=vec3(.79,.89,1.)*(glint+.033*droplets);
      outgoingLight=(outgoingLight+skinBounce)*mix(.28,1.02,pow(occlusion,1.34))*mix(.53,1.,heightAO);
      #include <opaque_fragment>
    `);
    shadeStandard(shader);
  };
  wardrobes.set(key,material);
  return material;
}

export function setOutfit(group, index = 0) {
  const rig = rigs.get(group);
  if (!rig) return;
  rig.index = Math.abs(Math.trunc(index) || 0);
  rig.body.material = clothing(rig.model, rig.role, rig.index,rig.face);
}

export function makeActor(role = 'player', variant = 0) {
  const v = Math.abs(variant|0);
  const model = role === 'civilian' ? ['elder','student','mina','tae','student','elder','mina','joon'][v%8]
    : role === 'police' ? 'patrol' : role === 'tae' ? 'tae' : role === 'mina' ? 'mina' : 'joon';
  if (!assets.has(model)) throw new Error('Call await loadActors(assets) before makeActor().');
  const group = new THREE.Group();
  group.name = role;
  const person = clone(assets.get(model));
  group.add(person);
  const body = person.getObjectByName('Character');
  const bones = Object.fromEntries(body.skeleton.bones.map(b => [b.name,b]));
  const h = role === 'civilian' ? [.945,.979,.93,1.013,1.03,.98,.965,1.027][v%8]
    : model === 'mina' ? .944 : model === 'patrol' ? .972 : model === 'tae' ? 1.014 : 1;
  person.scale.set(h * (role === 'civilian' ? 1+(v%3-1)*.055 : 1),h,h);
  const sides = ['L','R'].map((s,i) => {
    const arm=bones['Arm'+s], elbow=bones['Forearm'+s], hand=bones['Hand'+s];
    const thigh=bones['Thigh'+s], calf=bones['Calf'+s], foot=bones['Foot'+s];
    const leg = {
      arm, elbow, hand, thigh, calf, foot, sign:i ? -1 : 1,
      armDir:elbow.position.clone().normalize(), foreDir:hand.position.clone().normalize(),
      armLen:elbow.position.length(), foreLen:hand.position.length(),
    };
    measureLeg(leg,model,bones.Pelvis);
    return leg;
  });
  const rig = {role, model, scale:h, width:person.scale.x, body, bones, sides, y:bones.Pelvis.position.y, z:bones.Pelvis.position.z,
    face:expression(model),cycle:(v*.381966)%1, style:(v*.75487767)%1,
    time:v*1.711+(role==='mina'?4.61:role==='tae'?7.42:0), speed:0, pose:null};
  rig.playable=role==='player'||role==='mina'||role==='tae';
  group.userData.weapon = 'pistol';
  group.userData.footstrike=0;
  rigs.set(group,rig);
  setOutfit(group,v);
  animateActor(group,0,0);
  return group;
}

// Cabin poses have their own shoulder and steering solve. Animate the face
// independently so a glance cannot reset the driver's hands or lap belt.
export function seatedFace(group,time,angle,hit){
  const r=rigs.get(group);if(!r)return;
  const dt=Math.max(0,Math.min(.082,time-(r.seatTime??time)));
  const shock=hit?hit.severity*Math.max(0,1-hit.age*3.8):0;
  let focus=angle;
  if(r.playable&&(!hit||hit.age>.87)){
    // Keep the wheel grip and belt constraints untouched. Passengers glance
    // towards the driver. Joon checks the mirrors during a quieter stretch.
    const driver=r.role==='player';
    const glance=THREE.MathUtils.smoothstep(sin(time*(driver?.72:.56)+r.face.seed*6),.74,.99);
    const look=glance*(driver?-.121:.243)*(1-Math.min(1,abs(angle)*2.6));
    r.bones.Neck.rotation.set(-.02+.017*sin(time*1.82+r.face.seed)+look*.045,look,-look*.115);
    focus+=look*2.4;
  }
  updateExpression(r,group.userData,time,dt,focus,shock);
  r.seatTime=time;
}

export function trackFootContacts(contacts,group) {
  const r=rigs.get(group);
  if(r.playable)r.surface=contacts.surface;
  return contacts.register(group,r.sides,r.bones);
}

export function animateActor(group, dt, speed, pose = 'walk') {
  const r = rigs.get(group);
  if (!r) return;
  const step=clamp(dt||0,0,.1);
  const target=pose==='sit'||pose==='down'?0:abs(speed||0);
  const look=group.userData.pedestrian;
  if(look){
    if(look!==r.look){
      r.look=look;r.resetFeet=true;r.sway=undefined;r.strap=0;
      r.scale=look.height;r.width=look.height*look.width;
      r.body.parent.scale.set(r.width,look.height,look.height*look.depth);
      r.body.material=clothing(r.model,r.role,r.index,r.face,look);
    }
    wearStreet(r,group.userData,pose,surfaceGrain);
  }
  if (pose!==r.pose) {
    r.jab=0;
    if(pose==='punch')r.jabSide=-(r.jabSide||1);
    r.fall=pose==='down'?captureFall(r):null;
  }
  r.pose=pose;
  if(!r.fall)group.userData.fallen=false;
  const hit=group.userData.struck;
  const impact=hit&&!r.fall&&pose!=='sit'&&hit.age<1.35?impactMotion(hit):null;
  if(impact){
    if(r.hitTime==null||hit.age<r.hitTime)r.beforeImpact=captureFall(r);
    r.hitTime=hit.age;
  }else if(r.hitTime!=null)r.beforeImpact=r.hitTime=null;
  r.time+=step;
  const event=look&&pose==='walk'&&group.userData.witness;
  r.witness=event?witnessPose(event,r.witnessCache??={}):null;
  updatePresence(r,group.userData,step,target,group.rotation.y,impact);
  updateExpression(r,group.userData,r.time,step,0,impact?.blink);
  if(r.model==='mina')followHair(r.face.hairTravel,r,step,group.userData.lowDetail);
  if(r.fall){
    if(!r.fall.done)animateFall(group,r,step);
    r.resetFeet=true;r.speed=r.aim=0;
  }else moveBody(group,r,step,impact?0:target,pose,impact);
  if(impact&&impact.blend<1){
    // Start with the actual running stride or aim pose at the moment of contact.
    const joints=r.body.skeleton.bones;
    r.bones.Pelvis.position.lerp(r.beforeImpact.hips,1-impact.blend);
    for(let i=0;i<joints.length;i++)joints[i].quaternion.slerp(r.beforeImpact.start[i],1-impact.blend);
  }
  if(r.presence?.cuff>.003)checkCuff(r);
  if(r.aim>.008&&pose!=='sit'&&pose!=='down') {
    // Keep the normal arm swing as the other end of the draw/holster blend.
    for(const s of r.sides) {
      s.armRest[0].copy(s.arm.quaternion);
      s.armRest[1].copy(s.elbow.quaternion);
      s.armRest[2].copy(s.hand.quaternion);
    }
    carry(group,r,pose,step);
    const blend=1-r.aim;
    const holding=r.item?.visible&&blend>0;
    if(holding)wristPose(r.sides[1],gripOrigin,gripTurn);
    for(const s of r.sides) {
      s.arm.quaternion.slerp(s.armRest[0],blend);
      s.elbow.quaternion.slerp(s.armRest[1],blend);
      s.hand.quaternion.slerp(s.armRest[2],blend);
    }
    if(holding) {
      // Prop follows the blended wrist rigidly, even in the frames before
      // the support hand has finished coming up to the forward grip.
      wristPose(r.sides[1],gripHere,gripNow);
      gripNow.multiply(gripTurn.invert());
      r.item.position.sub(gripOrigin).applyQuaternion(gripNow).add(gripHere);
      r.item.quaternion.premultiply(gripNow);
    }
  } else if(r.item)r.item.visible=false;
  characterDetail(r,group.userData.lowDetail||(step===0&&r.role==='civilian'&&!r.details),surfaceGrain,rainFilm);
  if(r.details&&r.presence&&r.aim<.01){
    const grip=r.details.mesh.morphTargetInfluences;
    grip[0]=max(grip[0],.135+.044*sin(1.17*r.time)+.184*r.presence.cuff);
  }
  if(r.role==='player')dressActor(r,group.userData.lowDetail,surfaceGrain,garmentStyle);
  if(r.restHands)r.details.mesh.geometry=r.restHands;
  if(look)streetActivity(r,group.userData,step,reachHand);
  if(r.witness)protectFace(r,group.userData);
  if(r.carryHand>=0)carryParcel(r,step,reachHand);
  if(r.role==='civilian'&&(group.userData.umbrella||r.rainGear))
    carryUmbrella(group,r,step,reachHand,wristPose,surfaceGrain,streetReflection,rainFilm);
  if(r.carryHand>=0&&!r.rainGear?.open)curl(r,r.carryHand,1);
  else if(r.strap>.015&&!r.witness)curl(r,r.look.drift<0?0:1,.63*r.strap);
}

const gripOrigin=new THREE.Vector3(),gripHere=new THREE.Vector3();
const gripTurn=new THREE.Quaternion(),gripNow=new THREE.Quaternion();
const wristOffset=new THREE.Vector3();
function wristPose({arm,elbow,hand},point,turn) {
  point.copy(elbow.position).applyQuaternion(arm.quaternion).add(arm.position);
  turn.copy(arm.quaternion).multiply(elbow.quaternion);
  point.add(wristOffset.copy(hand.position).applyQuaternion(turn));
  turn.multiply(hand.quaternion);
}

const handlePoint=new THREE.Vector3();
// The root path and door position come from the car's actual geometry.
// At either end the corresponding walk/drive controller can take over.
export function boardActor(group,dt,t,side,handle) {
  const r=rigs.get(group);
  if(!r)return;
  const progress=clamp(t,0,1),d=side<0?-1:1;
  r.time+=clamp(dt||0,0,.1);
  r.presence=null;
  r.pose='board';r.speed=r.aim=r.pitch=r.crouch=r.bend=r.intent=0;
  r.resetFeet=true;
  group.userData.fallen=false;
  if(r.item)r.item.visible=false;
  const look=doorLook(progress,d);
  updateExpression(r,group.userData,r.time,dt,look.yaw*2);
  r.face.eyelids.y-=.00153*look.latch+.00076*look.seat;
  r.face.eyelids.w+=.16*look.seat;
  boardBody(r,progress,d);
  const {Spine,Chest,Neck,Head}=r.bones;
  Spine.rotation.y-=d*.164*look.seat;
  Chest.rotation.y-=d*.173*look.seat;
  Neck.rotation.x+=look.pitch*.4;
  Head.rotation.x+=look.pitch*.6;
  Head.rotation.y+=look.yaw*.72;
  Neck.rotation.y+=look.yaw*.28;
  let switching=0;
  if(handle) {
    const weight=THREE.MathUtils.smoothstep(progress,0,.12)*(1-THREE.MathUtils.smoothstep(progress,.82,1));
    const s=r.sides[d===1?0:1];
    const {arm,elbow,hand,armRest}=s;
    armRest[0].copy(arm.quaternion);armRest[1].copy(elbow.quaternion);armRest[2].copy(hand.quaternion);
    r.bones.Chest.worldToLocal(handlePoint.copy(handle));
    switching=doorReach(handlePoint,d,progress);
    reachHand(s,handlePoint.x,handlePoint.y,handlePoint.z,-.98-.43*switching);
    arm.quaternion.slerp(armRest[0],1-weight);
    elbow.quaternion.slerp(armRest[1],1-weight);
    hand.quaternion.slerp(armRest[2],1-weight);
  }
  characterDetail(r,group.userData.lowDetail,surfaceGrain,rainFilm);
  if(r.role==='player')dressActor(r,group.userData.lowDetail,surfaceGrain,garmentStyle);
  if(r.details)r.details.mesh.morphTargetInfluences[0]=.26+.42*look.latch+.31*look.release-.138*switching;
}

// Props share a vertex-coloured mesh per silhouette. They track the upper body and
// can be equipped without loading another model or duplicating its geometry.
const props = new Map();
const gunmetal = 0x303a45, graphite = 0x181d24, alloy = 0x687584, grip = 0x4a3930;
const propMaterial = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.51,metalness:.46});
function equipment(kind) {
  if (!props.has(kind)) {
    const positions=[],normals=[],colors=[],indices=[];
    function piece(g, color, x,y,z, pitch=0) {
      g.rotateX(pitch);g.translate(x,y,z);
      const start=positions.length/3, tone=new THREE.Color(color);
      positions.push(...g.attributes.position.array);
      normals.push(...g.attributes.normal.array);
      for (let i=0;i<g.attributes.position.count;i++) colors.push(tone.r,tone.g,tone.b);
      for (const i of g.index.array) indices.push(i+start);
      g.dispose();
    }
    const box=(x,y,z,w,h,l,c,p)=>piece(new THREE.BoxGeometry(w,h,l),c,x,y,z,p);
    const tube=(y,z,a,b,l,c,p=PI/2)=>piece(new THREE.CylinderGeometry(a,b,l,10),c,0,y,z,p);
    if (kind==='bat') {
      tube(.19,0,.041,.016,.585,0x8d9ba9,0);
      tube(.539,0,.038,.041,.114,0xa9b9cb,0);
      tube(-.128,0,.018,.018,.224,graphite,0);
      tube(-.245,0,.025,.025,.019,grip,0);
      tube(-.03,0,.019,.019,.022,0xce7137,0);
    } else if (kind==='heavy') {
      box(0,.058,.018,.045,.091,.123,gunmetal);
      box(0,-.019,-.025,.045,.14,.054,grip,.242);
      tube(.061,.025,.043,.043,.081,alloy);
      tube(.079,.155,.017,.017,.196,gunmetal);
      box(0,.057,.151,.034,.028,.191,alloy);
      box(0,.099,.23,.012,.019,.023,graphite);
      box(0,.011,.027,.016,.014,.074,gunmetal);
    } else if (kind==='pistol') {
      box(0,.064,.067,.042,.046,.228,gunmetal);
      box(0,.033,.052,.036,.022,.168,graphite);
      box(0,-.008,-.01,.037,.12,.052,graphite,.2);
      box(0,.006,.035,.018,.014,.061,gunmetal);
      box(0,.016,.062,.015,.034,.012,gunmetal);
      box(0,.09,.16,.011,.012,.01,alloy);
      tube(.065,.184,.014,.014,.011,graphite);
      for(let k=0;k<4;k++) box(0,.068,-.031+k*.009,.043,.032,.003,graphite);
    } else {
      const compact=kind==='smg', pump=kind==='shotgun';
      const length=compact?.411:pump?.656:.56;
      const front=pump?grip:graphite;
      box(0,.035,.076,.065,.083,.278,gunmetal);
      box(0,.068,.028,.057,.038,.238,graphite);
      box(0,-.021,0,.048,.144,.061,graphite,.25);
      box(0,.046,-.123,.047,.051,.203,gunmetal);
      box(0,.021,-.227,.063,.091,.136,pump?grip:graphite);
      box(0,.007,-.292,.068,.128,.025,graphite);
      tube(.052,(length+.16)/2, .018, .018,length-.16,gunmetal);
      tube(.052,length,.024,.024,.056,graphite);
      if (pump) tube(.008,.344,.017,.017,.327,alloy);
      else {
        box(0,-.069,.106,.052,.184,.067,graphite,-.134);
        box(0,.105,.041,.038,.039,.078,gunmetal);
        tube(.121,.041,.028,.028,.119,graphite);
      }
      const fore=compact?.13:.204;
      box(0,.035,.181+fore*.5,.069,.07,fore,front);
      for(let i=0;i<6;i++) box(0,.029,.197+i*fore*.142,.073,.059,.006,gunmetal);
      box(0,.091,length-.081,.019,.047,.017,graphite);
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    g.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    g.setIndex(indices);
    props.set(kind,g);
  }
  const mesh = new THREE.Mesh(props.get(kind),propMaterial);
  mesh.name = kind;
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

const towards = new THREE.Vector3(), bend = new THREE.Vector3(), below = new THREE.Vector3();
const lowerQ = new THREE.Quaternion(), palmQ = new THREE.Quaternion();
const order = new THREE.Euler();
// Two-bone reach solved in the upper body's coordinates. The elbow pole is slightly
// out to the side, so differently proportioned sleeves still meet at one grip.
function reachHand(side,x,y,z,pitch=-1.36,rotation=null,pole=.48) {
  const {arm,elbow,hand,sign,armDir,foreDir,armLen:a,foreLen:b} = side;
  towards.set(x,y,z).sub(arm.position);
  const len = clamp(towards.length(),abs(a-b)+.001,a+b-.002);
  towards.normalize();
  const axial = (len*len+a*a-b*b)/(2*len);
  bend.set(sign*pole,-1,-.16);
  bend.addScaledVector(towards,-bend.dot(towards)).normalize();
  bend.multiplyScalar(Math.sqrt(max(0,a*a-axial*axial))).addScaledVector(towards,axial);
  below.copy(towards).multiplyScalar(len).sub(bend);
  arm.quaternion.setFromUnitVectors(armDir,bend.normalize());
  lowerQ.setFromUnitVectors(foreDir,below.normalize());
  elbow.quaternion.copy(arm.quaternion).invert().multiply(lowerQ);
  palmQ.setFromEuler(order.set(pitch,-sign*.072,-sign*.165,'YXZ'));
  if(rotation)palmQ.premultiply(rotation);
  hand.quaternion.copy(lowerQ).invert().multiply(palmQ);
  hand.scale.y = .94;
}

// Lift one forearm between the eyes and the impact. The other hand
// counterbalances the turn, or retains its grip on the rain umbrella.
const guardTurn=new THREE.Quaternion();
function protectFace(r,data){
  const {shield,high,palms,variation,duck,recoil,flare,gasp}=r.witness;
  const {Neck,Head,Chest,Spine}=r.bones;
  Spine.rotation.x+=duck*.45;
  Chest.rotation.y-=.129*recoil;
  Chest.rotation.z+=.11*recoil;
  Neck.rotation.x+=duck*.55;
  Head.rotation.z-=.089*recoil;
  r.face.jaw.x=Math.max(r.face.jaw.x,.34*gasp);
  r.face.jaw.y+=.39*gasp;
  r.face.jaw.w+=.29*flare;
  r.face.response.x=.79*flare;
  if(shield<.001)return;
  const rain=data.umbrella,grip=rain?(r.rainGear?.side??(r.style>.73?0:1)):-1;
  for(const [i,s] of r.sides.entries()){
    if(i===grip||i===r.carryHand)continue;
    const {sign:d,arm,elbow,hand,armRest}=s;
    const leading=rain||r.carryHand>=0||d===high;
    const w=shield*(leading?1:palms?.96:.49+.28*variation);
    armRest[0].copy(arm.quaternion);armRest[1].copy(elbow.quaternion);armRest[2].copy(hand.quaternion);
    const spread=palms?.221+.034*variation:leading?.111+.064*variation:.19;
    const y=(palms?.166+.024*d:leading?.148:.067)+.082*variation;
    guardTurn.setFromEuler(order.set(0,d*(palms?1.39:-.83),d*(palms?-.14:.18),'YXZ'));
    reachHand(s,d*spread,y,leading?.209:.239,palms?-2.995:-2.57,guardTurn,.28);
    arm.quaternion.slerp(armRest[0],1-w);elbow.quaternion.slerp(armRest[1],1-w);
    hand.quaternion.slerp(armRest[2],1-w);
  }
  if(r.details&&!rain&&!r.phone?.visible)r.details.mesh.morphTargetInfluences[0]=palms?.028:.21;
}

const cuffTurn=new THREE.Quaternion();
function checkCuff(r){
  const p=r.presence;
  for(const side of r.sides){
    const {arm,elbow,hand,sign:d,armRest}=side;
    const up=THREE.MathUtils.smoothstep(p.cuff,d>0?0:.22,d>0?.87:1);
    if(!up)continue;
    armRest[0].copy(arm.quaternion);armRest[1].copy(elbow.quaternion);armRest[2].copy(hand.quaternion);
    const tap=.013*sin(17*(p.idle-4.79));
    cuffTurn.setFromEuler(order.set(0,d>0?-1.26:1.13,d>0?.31:-.16,'YXZ'));
    if(d>0)reachHand(side,.062,-.071,.288,-1.56,cuffTurn);
    else reachHand(side,.003+tap,-.047,.328+tap*.42,-1.57,cuffTurn);
    arm.quaternion.slerp(armRest[0],1-up);
    elbow.quaternion.slerp(armRest[1],1-up);
    hand.quaternion.slerp(armRest[2],1-up);
  }
}

const chestInverse=new THREE.Quaternion(),aimQ=new THREE.Quaternion();
function gripAt(side,item,x,y,z,pitch=-1.38) {
  towards.set(x,y,z).applyQuaternion(item.quaternion).add(item.position);
  reachHand(side,towards.x,towards.y,towards.z,pitch,item.quaternion);
}

function carry(group,rig,pose,dt) {
  const punch = pose==='punch', engaged = pose==='aim' || punch;
  if(engaged)rig.equipped=group.userData.weapon||'pistol';
  const requested=rig.equipped||'pistol';
  const kind = ['bat','smg','shotgun','rifle','heavy'].includes(requested) ? requested : 'pistol';
  const bat = kind==='bat';
  const holstered = (punch&&!bat) || requested==='fists'||(!engaged&&!rig.item);
  if(!engaged&&holstered&&requested!=='fists') {
    if(rig.item)rig.item.visible=false;
    return;
  }
  if (!holstered && rig.item?.name!==kind) {
    if (rig.item) rig.item.removeFromParent();
    rig.item = equipment(kind);
    rig.bones.Chest.add(rig.item);
  }
  const item = rig.item;
  if(item)item.visible=!holstered&&rig.aim>.21;
  if (punch || requested==='fists') {
    rig.jab+=dt;
    if(punch&&!bat&&rig.jab>.36) {
      rig.jab-=.36;
      rig.jabSide=-(rig.jabSide||-1);
    }
    const hit = punch ? sin(PI*clamp(rig.jab/.266,0,1)) : 0;
    const arm=rig.jabSide||-1;
    rig.bones.Chest.rotation.y-=arm*.25*hit;
    rig.bones.Spine.rotation.x += hit*.09;
    if (!bat) {
      for (const a of rig.sides) {
        const ext = a.sign===arm ? hit : 0;
        reachHand(a,a.sign*(.129-.082*ext),.141+.031*ext,.229+.284*ext,-1.22);
      }
      return;
    }
  }
  if (bat) {
    const swing=punch?sin(PI*clamp(rig.jab/.32,0,1)):0;
    item.position.set(-.21+.258*swing,.096,.274+.168*swing);
    item.rotation.set(.23+1.38*swing,.57*swing,.25);
    for (const side of rig.sides) {
      const hand = side.sign>0 ? -.09 : -.16;
      towards.set(0,hand,0).applyQuaternion(item.quaternion).add(item.position);
      reachHand(side,towards.x+side.sign*.04,towards.y+.022,towards.z-.039);
    }
  } else {
    // Hold the sights on the camera elevation, independent of running lean
    // and upper-body sway. Recoil is an impulse keyed to confirmed shots.
    const {Pelvis,Spine,Chest}=rig.bones;
    chestInverse.copy(Pelvis.quaternion).multiply(Spine.quaternion).multiply(Chest.quaternion).invert();
    const serial=group.userData.shot||0;
    if(serial!==rig.shot) {
      rig.sinceShot=serial>0?0:1;
      rig.shot=serial;
    }
    rig.sinceShot=(rig.sinceShot??1)+dt;
    const t=rig.sinceShot;
    const kick=t<.24?Math.exp(-16*t)*sin(PI*clamp(t/.119,0,1)):0;
    const sidearm=kind==='pistol'||kind==='heavy';
    const drop=1-THREE.MathUtils.smoothstep(rig.aim,.08,.92);
    const angle=-rig.pitch+drop*.98-kick*(sidearm?.38:.21);
    aimQ.setFromEuler(order.set(angle,0,0));
    item.quaternion.copy(chestInverse).multiply(aimQ);
    item.position.set(sidearm?-.015:-.055,sidearm?.034:.026,
      (sidearm?.498:.308)-kick*.056-.16*drop).applyQuaternion(aimQ);
    item.position.y+=.144;
    item.position.applyQuaternion(chestInverse);
    if(sidearm) {
      gripAt(rig.sides[1],item,-.033,-.012,-.083);
      gripAt(rig.sides[0],item,.036,-.034,-.061);
    } else {
      gripAt(rig.sides[1],item,-.03,-.018,-.071);
      gripAt(rig.sides[0],item,.035,-.024,.152,-1.52);
    }
  }
}

// Dialogue uses its own instance of each actor, leaving the player's pose,
// equipment and locomotion untouched. The right wrist follows the handset
// in head space while the elbow solves against the breathing chest.
const phoneGrip=new THREE.Vector3(),phoneAngle=new THREE.Quaternion(),phoneRoll=new THREE.Quaternion();
export function storyPose(group,play,phone){
  const rig=rigs.get(group),{Head,Neck,Chest,Spine}=rig.bones;
  const {nod,turn,lean,gesture,press}=play,mina=rig.role==='mina';
  const tilt=phone?.062+.058*press:-.013;
  if(mina)rig.storyTurn=turn;
  Spine.rotation.x+=lean*.59;
  Chest.rotation.x+=lean*.41;
  Chest.rotation.y+=turn*.36-.094*gesture;
  Chest.rotation.z+=tilt*.18+.033*gesture;
  Neck.rotation.y=turn*.27;
  Neck.rotation.x+=nod*.38-lean*.45;
  Head.rotation.y=turn*.62;
  Head.rotation.x+=nod*.62;
  Head.rotation.z+=tilt+turn*.22;
  if(rig.details)rig.details.mesh.morphTargetInfluences[0]=phone?.27+.064*press:.14+.062*gesture;
  // Reach from the regular relaxed arm. Mina offers to cover the fare
  // with a hand at her chest. A question opens the palm towards the listener.
  if(gesture>.0001){
    const left=rig.sides[0],{arm,elbow,hand,armRest}=left;
    armRest[0].copy(arm.quaternion);armRest[1].copy(elbow.quaternion);armRest[2].copy(hand.quaternion);
    phoneAngle.setFromEuler(order.set(0,mina?-1.46:-.52,mina?-.14:-1.07,'YXZ'));
    if(mina)reachHand(left,.07,.077+.058*gesture,.163,-2.03,phoneAngle,.18);
    else reachHand(left,play.narrow?.093:.211,.082+.067*gesture,play.narrow?.171:.231,-2.27,phoneAngle);
    arm.quaternion.slerp(armRest[0],1-gesture);
    elbow.quaternion.slerp(armRest[1],1-gesture);
    hand.quaternion.slerp(armRest[2],1-gesture);
  }
  if(!phone)return;
  if(phone.parent!==Head)Head.add(phone);
  phone.position.set(-.096+.003*press,.051+.008*press,.014-.005*press);
  phone.rotation.set(-.371+.059*press,-1.238-.048*press,-.019,'YXZ');
  phoneAngle.copy(Neck.quaternion).multiply(Head.quaternion);
  // Rotate the palm around the back plate. This keeps the elbow down
  // and the thumb opposed while the four fingers spread across the case.
  phoneAngle.multiply(phone.quaternion);
  phoneAngle.multiply(phoneRoll.setFromEuler(order.set(0,0,.61-.02*press,'YXZ')));
  phoneAngle.multiply(phoneRoll.copy(phone.quaternion).invert());
  // Express the wrist position in the receiver's moving frame.
  phoneGrip.set(.027,-.088+.003*press,.015+.002*press);
  phone.localToWorld(phoneGrip);Chest.worldToLocal(phoneGrip);
  reachHand(rig.sides[1],phoneGrip.x,phoneGrip.y,phoneGrip.z,-2.733-.054*press,phoneAngle);
}
