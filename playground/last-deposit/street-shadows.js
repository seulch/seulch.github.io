import * as T from 'three';
import {spillGLSL} from './shopfront-light.js';
import {beamUniforms,dippedLight,dippedProjectors} from './beam-field.js';

// The same pair of depth maps follows the two overhead lights at night and
// resolves fine and distant sunlight in the morning. Depth comparisons are
// bilinear in hardware. Four offsets soften the penumbra without a blur pass.
export const visibilityGLSL=`
  uniform highp sampler2DShadow nearDepth,farDepth;
  uniform mat4 nearVP,farVP;
  uniform vec4 lampA,lampB;
  uniform float occluders,solarWeight,staticSun;
  // Return both the fraction in shadow and the usable area of the projection.
  vec2 blockers(highp sampler2DShadow tex,mat4 vp,vec3 world,float radius){
    vec4 q=vp*vec4(world,1.);
    if(q.w<=0.)return vec2(0.);
    vec3 ndc=q.xyz/q.w;
    float border=max(abs(ndc.x),abs(ndc.y));
    if(border>.998||abs(ndc.z)>.9999)return vec2(0.);
    vec3 uv=ndc*.5+.5;
    vec2 x=vec2(.921,.392)*radius;
    vec2 y=vec2(-x.y,x.x);
    float hit=texture(tex,uv+vec3(x,0.))+texture(tex,uv-vec3(x,0.))
      +texture(tex,uv+vec3(y,0.))+texture(tex,uv-vec3(y,0.));
    return vec2(1.-hit*.25,1.-smoothstep(.75,.995,border));
  }
  float lampEnergy(vec3 p,vec4 lamp){
    vec2 v=p.xz-lamp.xz;
    float r2=dot(v,v);
    float d2=r2+max(4.,(p.y-lamp.y)*(p.y-lamp.y));
    return abs(lamp.w)*pow(max(0.,1.-r2/356.),2.)*47./d2;
  }
  float shadeAt(vec3 p,vec3 n){
    if(occluders<.001)return 1.;
    if(solarWeight>.0){
      if(staticSun>.5){
        vec2 wide=blockers(farDepth,farVP,p+n*.127+vec3(0.,.054,0.),.00155);
        return 1.-wide.x*wide.y*solarWeight;
      }
      // The wider footprint at distance softens the long shadows of the
      // towers without adding texture reads or blurring tire contact.
      vec3 ray=cameraPosition-p;
      float distant=smoothstep(81.,3025.,dot(ray,ray));
      vec2 close=blockers(nearDepth,nearVP,p+n*.057+vec3(0.,.025,0.),.00092+.0012*distant);
      float occ=close.x;
      if(close.y<.999){
        vec2 wide=blockers(farDepth,farVP,p+n*.237+vec3(0.,.085,0.),.00079+.00081*distant);
        occ=mix(wide.x*wide.y,occ,close.y);
      }
      return 1.-occ*solarWeight*occluders;
    }
    if(p.y>6.48)return 1.;
    vec2 e=vec2(lampEnergy(p,lampA),lampEnergy(p,lampB));
    if(e.x+e.y<.005)return 1.;
    vec3 test=p+n*.049+vec3(0.,.021,0.);
    vec2 a=blockers(nearDepth,nearVP,test,.00143);
    vec2 b=blockers(farDepth,farVP,test,.00143);
    float total=dot(e,vec2(a.x*a.y,b.x*b.y));
    return 1.-occluders*.89*total/(e.x+e.y+.133);
  }
`;

function depthBuffer(){
  const size=1,depth=new T.DepthTexture(size,size,T.UnsignedIntType);
  depth.compareFunction=T.LessEqualCompare;
  depth.magFilter=depth.minFilter=T.LinearFilter;
  const rt=new T.WebGLRenderTarget(size,size,{depthTexture:depth,depthBuffer:true,stencilBuffer:false});
  return rt;
}
const shadowUniforms={...beamUniforms,staticSun:{value:0},
  displayCount:{value:0},displaySite:{value:[]},displayFlux:{value:[]},
  nearDepth:{value:null},farDepth:{value:null},nearVP:{value:new T.Matrix4()},farVP:{value:new T.Matrix4()},
  lampA:{value:new T.Vector4()},lampB:{value:new T.Vector4()},occluders:{value:0},solarWeight:{value:0}
};

// Share the actual street occluders with skinned characters and painted cars.
// Only direct light is affected. Reflected signs, sky light and headlamps remain.
export function shadeStandard(shader){
  Object.assign(shader.uniforms,shadowUniforms);
  shader.fragmentShader=visibilityGLSL+dippedLight+spillGLSL+shader.fragmentShader.replace('#include <lights_fragment_end>',`
    #include <lights_fragment_end>
    vec3 streetNormal=normalize(normal*mat3(viewMatrix));
    vec3 streetPoint=cameraPosition-vViewPosition*mat3(viewMatrix);
    float cover=shadeAt(streetPoint,streetNormal);
    reflectedLight.directDiffuse*=cover;
    reflectedLight.directSpecular*=cover;
    // A panel is several metres wide. Use the closest point along its
    // face as the source, then broaden the reflected lobe across its width.
    if(displayCount>0&&streetPoint.y<3.8){
      vec3 eyeDir=normalize(cameraPosition-streetPoint);
      vec3 bounceDir=reflect(-eyeDir,streetNormal);
      for(int i=0;i<displayCount;i++){
        vec4 site=displaySite[i],flux=displayFlux[i];
        vec2 offset=streetPoint.xz-site.xy;
        float depth=dot(offset,site.zw);
        if(depth<=0.||depth>=28.)continue;
        vec2 edge=vec2(site.w,-site.z);
        float along=dot(offset,edge);
        float halfSpan=flux.w*.5;
        float y=5.6+flux.w*.328-streetPoint.y;
        vec2 lightXZ=edge*clamp(along,-halfSpan,halfSpan)-offset;
        vec3 delta=vec3(lightXZ.x,y,lightXZ.y);
        float falloff=(1.-smoothstep(160.,835.,dot(delta,delta)))*smoothstep(.15,3.,depth);
        float face=max(0.,dot(streetNormal,normalize(delta)));
        vec3 c=flux.rgb*falloff;
        reflectedLight.directDiffuse+=diffuseColor.rgb*c*(.021+.366*face);
        float facing=-dot(site.zw,bounceDir.xz);
        if(facing>.03){
          float reach=depth/facing;
          vec2 toEdge=abs(vec2(along+dot(bounceDir.xz,edge)*reach,bounceDir.y*reach-y))-vec2(halfSpan,halfSpan*.654);
          float blur=1.1+reach*.08;
          vec2 inside=vec2(1.)-smoothstep(vec2(-blur),vec2(blur),toEdge);
          reflectedLight.directSpecular+=c*inside.x*inside.y*(.026+.116*pow(1.-abs(dot(streetNormal,eyeDir)),3.));
        }
      }
    }
    if(beamPower.w>.001&&streetPoint.y<3.){
      float direct=lowBeams(streetPoint,1.);
      float facing=max(.0,dot(streetNormal,-beamDirection));
      vec3 incident=vec3(1.53,1.84,2.32)*direct*beamPower.w;
      reflectedLight.directDiffuse+=diffuseColor.rgb*incident*(.046+.954*facing);
      // Head-on, coated paint and reflectors return a small achromatic
      // highlight even on a very dark rear panel.
      vec3 viewToEye=normalize(cameraPosition-streetPoint);
      float back=pow(max(0.,dot(viewToEye,-beamDirection)),19.);
      reflectedLight.directSpecular+=incident*facing*(.009+.082*back);
    }
    #ifdef USE_CLEARCOAT
      clearcoatSpecularDirect*=cover;
    #endif
  `);
}
export function exteriorShadows(renderer,scene,depthMat,world){
  const u=shadowUniforms;
  const project=dippedProjectors(renderer,scene,depthMat,depthBuffer);
  const near=depthBuffer(),far=depthBuffer();
  renderer.initRenderTarget(near);renderer.initRenderTarget(far);
  u.nearDepth.value=near.depthTexture;u.farDepth.value=far.depthTexture;
  const spot=new T.PerspectiveCamera(137,1,.42,14);
  spot.up.set(0,0,-1);spot.layers.set(2);
  const sun=new T.OrthographicCamera(-1,1,1,-1,.2,370);
  sun.layers.set(2);
  const center=new T.Vector3(),snap=new T.Vector3(),lastSun=new T.Vector3();
  let previousDay=false,lastX=1e5,lastZ=1e5,cycle=0;
  const enable=o=>{if(o.isMesh&&(o.castShadow||o.name==='Wheels'))o.layers.enable(2);};
  function draw(target,cam,vp){
    cam.updateMatrixWorld();
    vp.value.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
    renderer.setRenderTarget(target);
    scene.overrideMaterial=depthMat;
    renderer.render(scene,cam);
  }
  function overhead(lamp,target,vp){
    spot.position.set(lamp.x,6.845,lamp.z);
    spot.lookAt(lamp.x,0,lamp.z);
    draw(target,spot,vp);
  }
  function solar(p,axis,width,target,vp){
    const r=width*.5;
    sun.left=sun.bottom=-r;sun.right=sun.top=r;sun.updateProjectionMatrix();
    center.set(p.x,0,p.z);sun.position.copy(center).addScaledVector(axis,186);
    sun.lookAt(center);sun.updateMatrixWorld();
    // Quantise the translation in light space so static edges stay still
    // when the player advances by less than one shadow texel.
    const step=width/target.width;
    snap.set(0,0,0).applyMatrix4(sun.matrixWorldInverse);
    sun.translateX(snap.x-Math.round(snap.x/step)*step);
    sun.translateY(snap.y-Math.round(snap.y/step)*step);
    draw(target,sun,vp);
  }
  function disable(){
    u.beamPower.value.set(0,0,0,0);u.occluders.value=u.staticSun.value=0;
    lastX=1e5;previousDay=false;
  }
  // Moving vehicles and pedestrians keep their live contact patches. Only
  // the fixed architecture and trees may cast into this reusable sun map.
  function mobile(p,axis,day,wet){
    if(day<=.29){disable();return;}
    u.beamPower.value.set(0,0,0,0);
    const stale=!u.staticSun.value||Math.abs(p.x-lastX)+Math.abs(p.z-lastZ)>9||
      lastSun.distanceToSquared(axis)>.000032;
    u.staticSun.value=u.occluders.value=1;
    u.solarWeight.value=(.736-.28*wet)*T.MathUtils.smoothstep(day,.29,.74);
    previousDay=false;
    if(!stale)return;
    if(far.width===1){
      far.setSize(768,768);
      renderer.initRenderTarget(far);
    }
    const save=renderer.getRenderTarget(),override=scene.overrideMaterial;
    const hidden=[];
    for(const o of scene.children)if(o!==world&&o.visible&&!o.isLight){hidden.push(o);o.visible=false;}
    world.traverseVisible(enable);
    solar(p,axis,132,far,u.farVP);
    for(const o of hidden)o.visible=true;
    scene.overrideMaterial=override;renderer.setRenderTarget(save);
    lastX=p.x;lastZ=p.z;lastSun.copy(axis);
  }
  function render(p,quality,axis,day,wet,lights){
    u.lampA.value.copy(lights[0]);u.lampB.value.copy(lights[1]);
    if(!quality)return mobile(p,axis,day,wet);
    u.staticSun.value=0;
    if(near.width===1){
      for(const target of [near,far]){
        target.setSize(1024,1024);
        renderer.initRenderTarget(target);
      }
    }
    const dayPass=day>.28;
    u.solarWeight.value=dayPass?(.81-.25*wet)*T.MathUtils.smoothstep(day,.28,.70):0;
    u.occluders.value=dayPass?1:1-T.MathUtils.smoothstep(day,.12,.28);
    scene.traverseVisible(enable);
    const save=renderer.getRenderTarget(),override=scene.overrideMaterial;
    if(dayPass){
      solar(p,axis,43,near,u.nearVP);
      if(!previousDay||Math.abs(p.x-lastX)+Math.abs(p.z-lastZ)>11||
        lastSun.distanceToSquared(axis)>.000004||++cycle%12===0){
        solar(p,axis,216,far,u.farVP);
        lastSun.copy(axis);lastX=p.x;lastZ=p.z;
      }
    }else{
      if(lights[0].w)overhead(lights[0],near,u.nearVP);
      if(lights[1].w)overhead(lights[1],far,u.farVP);
    }
    project(p.car,quality,day);
    previousDay=dayPass;scene.overrideMaterial=override;renderer.setRenderTarget(save);
  }
  return {render,disable,uniforms:u};
}
