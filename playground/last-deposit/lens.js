import * as T from 'three';
import {shutterGLSL,shutterWeight} from './shutter.js';
import {incidentLight,resolveLight} from './incident.js';

// Keep light transport linear, including the mirror and the glow pyramid.
// Only the last full-screen pass performs the display transform.
const screenVS=`
  varying vec2 tex;
  void main(){tex=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}`;
const shrink=`
  varying vec2 tex;
  uniform sampler2D src;
  uniform vec2 radius;
  uniform float threshold;
  void main(){
    vec3 a=texture2D(src,tex+radius*vec2(-1.,1.)).rgb;
    vec3 b=texture2D(src,tex+radius).rgb;
    vec3 c=texture2D(src,tex-radius).rgb;
    vec3 d=texture2D(src,tex+radius*vec2(1.,-1.)).rgb;
    vec3 col=.25*(a+b+c+d);
    float intensity=max(col.r,max(col.g,col.b));
    col*=smoothstep(.0+threshold*.23,.001+threshold*1.5,intensity);
    gl_FragColor=vec4(min(col,vec3(12.)),1.);
  }`;
const blur=`
  varying vec2 tex;
  uniform sampler2D src;
  uniform vec2 stepSize;
  void main(){
    vec3 c=texture2D(src,tex).rgb*.227027;
    c+=(texture2D(src,tex+stepSize*1.384615).rgb+texture2D(src,tex-stepSize*1.384615).rgb)*.316216;
    c+=(texture2D(src,tex+stepSize*3.230769).rgb+texture2D(src,tex-stepSize*3.230769).rgb)*.070270;
    gl_FragColor=vec4(c,1.);
  }`;
// A six-blade aperture redistributes only intense, visible light. Work on
// the first HDR reduction before the gaussian removes the peaks. Each pair
// of opposing blades follows the same compact, tapered point spread.
const diffraction=`
  varying vec2 tex;
  uniform sampler2D src;
  uniform vec2 pitch;
  vec3 peak(vec2 p){
    vec3 e=texture2D(src,p).rgb;
    float level=dot(e,vec3(.26,.59,.15));
    float edge=min(min(p.x,p.y),min(1.-p.x,1.-p.y));
    return e*(smoothstep(1.37,3.54,level)*smoothstep(0.,.009,edge));
  }
  vec3 pairOfRays(vec2 axis){
    vec3 c=vec3(0.);
    for(int i=1;i<=7;i++){
      float r=float(i);
      vec2 d=axis*pitch*r;
      float w=1.-r*.121;
      c+=(peak(tex+d)+peak(tex-d))*(w*w);
    }
    return c;
  }
  void main(){
    vec3 spread=pairOfRays(vec2(.998,.062))+pairOfRays(vec2(.445,.895))+pairOfRays(vec2(-.553,.833));
    gl_FragColor=vec4(spread*.018,1.);
  }`;
const grade=`
  varying vec2 tex;
  uniform sampler2D src,nearGlow,farGlow,depthImage,aperture;
  uniform float spikes;
  uniform vec2 pixel,invProj;
  uniform float cameraNear,cameraFar,exposure,ao,grain,indoor,sun,atmosphere;
  uniform vec4 airLights[6];
  uniform float workshop;
  uniform mat4 eye;
  // Intersect each view ray with a soft ellipsoid under a real streetlamp.
  // Integrate only the chord in front of the depth buffer, including the
  // case in which the camera has already entered the light volume.
  vec3 inScatter(vec3 p){
    vec3 scatter=vec3(0.);
    vec3 scale=vec3(.324,.236,.324);
    vec3 ray=mat3(eye)*p*scale;
    float dst=length(ray);
    vec3 dir=ray/dst;
    for(int i=0;i<6;i++){
      vec4 source=airLights[i];
      vec3 origin=(source.xyz-eye[3].xyz-vec3(0.,2.35,0.))*scale;
      float t=dot(dir,origin);
      vec3 r=origin-dir*t;
      float radius2=1.-dot(r,r);
      if(radius2<=0.||t< -1.||t>dst+1.)continue;
      float v=sqrt(radius2);
      float low=max(-v,-t),high=min(v,dst-t);
      float density=max(0.,(high-low)*(radius2-(high*high+high*low+low*low)/3.));
      vec3 lamp=source.w<0.?vec3(.51,.76,1.):vec3(1.,.57,.235);
      scatter+=lamp*density*abs(source.w);
    }
    return scatter*atmosphere;
  }
  float linearZ(vec2 p){
    float depth=texture2D(depthImage,p).r;
    return cameraNear*cameraFar/(cameraFar-depth*(cameraFar-cameraNear));
  }
  vec3 viewPosition(vec2 uv) {return vec3((2.*uv-1.)*invProj,-1.)*linearZ(uv);}
  float hash(vec2 v){return fract(52.982*fract(dot(v,vec2(.06711056,.00583715))));}
  // Integrate the narrow bands of light from the garage clerestory.
  // The bounds in projected space correspond to the physical window frame.
  vec3 workshopAir(vec3 p){
    vec3 end=mat3(eye)*p;
    float lengthM=min(22.,length(end));
    vec3 stepRay=normalize(end)*(lengthM/18.);
    vec3 q=eye[3].xyz+stepRay*hash(gl_FragCoord.xy);
    float scatter=0.;
    for(int j=0;j<18;j++){
      vec2 win=vec2(q.z+.29*(q.x+5.95)-.64,q.y+.502*(q.x+5.95)-3.5);
      float lit=(1.-smoothstep(.47,.62,abs(win.y)))*(1.-smoothstep(2.15,2.36,abs(win.x)));
      float bar=smoothstep(.018,.094,abs(fract(win.x/.74)-.5));
      float rail=smoothstep(.022,.088,abs(win.y));
      scatter+=lit*bar*rail*(1.-smoothstep(-5.92,3.25,q.x));
      q+=stepRay;
    }
    return vec3(1.,.498,.21)*scatter*lengthM*(.061/18.);
  }
  ${resolveLight}
  ${shutterGLSL}
  vec3 film(vec3 x){
    // A gentle toe, near-linear midtones, then a soft shoulder for bare bulbs.
    vec3 c=max(vec3(0.),x-vec3(.0007));
    // Keep chroma in brake lights and signs as they approach clipping.
    // A small luminance-based toe leaves details visible in dark alleys.
    float Y=dot(c,vec3(.2126,.7152,.0722));
    float lift=mix(.755,1.063,smoothstep(.006,.145,Y));
    c*=mix(lift,1.,indoor);
    c=c*(1.52*c+.19)/(c*(1.46*c+.78)+.19);
    float l=dot(c,vec3(.2126,.7152,.0722));
    return mix(vec3(l),c,1.048-smoothstep(.58,1.,l)*.23);
  }
  void main(){
    vec3 p=viewPosition(tex);
    vec3 color=texture2D(src,tex).rgb;
    if(shutter>0.)color=expose(color,p);
    vec3 veil=texture2D(farGlow,tex).rgb;
    vec3 bloom=texture2D(nearGlow,tex).rgb*(.116-.031*sun)+veil*(.15-.06*sun);
    if(spikes>.0)bloom+=texture2D(aperture,tex).rgb*spikes;
    if(ao>.0){
      vec4 incident=localLight(-p.z);
      color=color*mix(1.,incident.a,ao)+incident.rgb;
    }
    if(atmosphere>.0001)color+=inScatter(p);
    if(workshop>.0)color+=workshopAir(p);
    // Local adaptation and restrained halation around overexposed emitters.
    float avg=dot(veil,vec3(.22,.66,.12));
    color=(color+bloom)*(exposure/(1.+.2*min(avg,1.7)));
    vec2 d=tex*2.-1.;
    color*=1.-.215*smoothstep(.2,1.85,dot(d,d));
    color=film(color);
    // Keep the shoulder for chrome and sunlit clouds while restoring local
    // contrast in open shade. No extra texture reads on mobile.
    float mid=dot(color,vec3(.2126,.7152,.0722));
    float outdoor=sun*(1.-indoor);
    color*=1.+outdoor*(.115*smoothstep(.046,.32,mid)-.064)*(1.-smoothstep(.52,.94,mid));
    color=mix(vec3(dot(color,vec3(.2126,.7152,.0722))),color,1.+outdoor*.084);
    float y=dot(color,vec3(.22,.70,.08));
    color+=vec3(-.0007,.0006,.0024)*(1.-smoothstep(.02,.24,y))*(1.-indoor);
    gl_FragColor=vec4(max(color,vec3(0.)),1.);
    #include <colorspace_fragment>
    gl_FragColor.rgb+=grain*(hash(gl_FragCoord.yx+.13)-.5);
  }`;
function target(type,depth=false){
  const rt=new T.WebGLRenderTarget(1,1,{type,depthBuffer:depth,stencilBuffer:false});
  if(depth)rt.depthTexture=new T.DepthTexture(1,1,T.UnsignedIntType);
  return rt;
}
export function makeLens(renderer,street){
  const hdr=renderer.extensions.has('EXT_color_buffer_float');
  const type=hdr?T.HalfFloatType:T.UnsignedByteType;
  const field=target(type),beauty=target(type,true),levels=[target(type),target(type)],temp=[target(type),target(type)];
  const scene=new T.Scene(),cam=new T.Camera(),tri=new T.BufferGeometry();
  tri.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  const plane=new T.Mesh(tri);plane.frustumCulled=false;scene.add(plane);
  const pass=(fragmentShader,data)=>new T.ShaderMaterial({vertexShader:screenVS,fragmentShader,
    uniforms:Object.fromEntries(Object.entries(data).map(([name,value])=>[name,{value}])),depthTest:false,depthWrite:false});
  const down=pass(shrink,{src:null,radius:new T.Vector2(),threshold:1});
  const gaussian=pass(blur,{src:null,stepSize:new T.Vector2()});
  const aperture=target(type),rays=pass(diffraction,{src:levels[0].texture,pitch:new T.Vector2()});
  const finish=pass(grade,{aperture:aperture.texture,spikes:0,src:beauty.texture,fieldSize:new T.Vector2(),irradianceImage:field.texture,nearGlow:levels[0].texture,farGlow:levels[1].texture,depthImage:beauty.depthTexture,
    pixel:new T.Vector2(),invProj:new T.Vector2(),cameraNear:.06,cameraFar:600,exposure:1,ao:1,grain:.011,indoor:0,sun:0,
    shutter:0,previousFromEye:new T.Matrix4(),subject:new T.Vector4(),
    eye:new T.Matrix4(),airLights:Array.from({length:6},()=>new T.Vector4()),atmosphere:0,workshop:0});
  const indirect=pass(incidentLight,{rays:16});
  for(const key of ['invProj','pixel','cameraNear','cameraFar','depthImage','src','indoor','eye'])
    indirect.uniforms[key]=finish.uniforms[key];
  for(const key of ['solarColor','solarAxis','nearVP','farVP','nearDepth','farDepth','solarWeight','day','wet',
    'lampA','lampB','beamDepth','beamDirection','beamVP','beamPower'])
    indirect.uniforms[key]=street[key];
  const draw=(material,output)=>{
    plane.material=material;renderer.setRenderTarget(output);renderer.render(scene,cam);
  };
  const size=new T.Vector2();
  const previous={view:new Float64Array(16),vp:new T.Matrix4()};
  let tier=-1;
  return function present(world,camera,quality,indoor,sun,lights,wet=0,workshop=false,car=null,dt=0){
    renderer.getDrawingBufferSize(size);
    const {x:w,y:h}=size;
    if(w!==beauty.width||h!==beauty.height||tier!==quality){
      previous.car=null;
      if(tier!==quality){beauty.dispose();beauty.samples=quality===0?0:Math.min(4,renderer.capabilities.maxSamples);}
      beauty.setSize(w,h);tier=quality;
      // Keep the lighting buffer within a predictable cost at 4K and
      // skip it altogether on the Performance preset.
      const scale=quality?Math.min(quality===2?.5:.4,1120/w,680/h):0;
      field.setSize(Math.max(1,Math.ceil(w*scale)),Math.max(1,Math.ceil(h*scale)));
      finish.uniforms.fieldSize.value.set(field.width,field.height);
      indirect.uniforms.rays.value=quality===2?18:12;
      for(let i=0;i<2;i++)for(const rt of [temp[i],levels[i]])rt.setSize(Math.ceil(w/(i?12:4)),Math.ceil(h/(i?12:4)));
      const active=hdr&&quality>0;
      aperture.setSize(active?levels[0].width:1,active?levels[0].height:1);
      rays.uniforms.pitch.value.set(1.29/aperture.width,1.29/aperture.height);
      finish.uniforms.spikes.value=active?1:0;
    }
    renderer.setRenderTarget(beauty);renderer.render(world,camera);
    for(let i=0;i<2;i++){
      const dst=levels[i],t=temp[i];
      down.uniforms.src.value=i?levels[0].texture:beauty.texture;
      down.uniforms.threshold.value=i?0:hdr?.72:.53;
      down.uniforms.radius.value.set(.245/dst.width,.245/dst.height);
      draw(down,dst);
      if(!i&&finish.uniforms.spikes.value)draw(rays,aperture);
      gaussian.uniforms.src.value=dst.texture;gaussian.uniforms.stepSize.value.set(1.4/dst.width,0);
      draw(gaussian,t);
      gaussian.uniforms.src.value=t.texture;gaussian.uniforms.stepSize.value.set(0,1.4/dst.height);
      draw(gaussian,dst);
    }
    const u=finish.uniforms,proj=camera.projectionMatrix.elements;
    u.invProj.value.set(1/proj[0],1/proj[5]);u.cameraNear.value=camera.near;u.cameraFar.value=camera.far;
    u.eye.value.copy(camera.matrixWorld);
    u.shutter.value=shutterWeight(previous,quality?car:null,camera.matrixWorld.elements,camera.fov,dt);
    if(u.shutter.value){
      u.previousFromEye.value.multiplyMatrices(previous.vp,camera.matrixWorld);
      u.subject.value.set(car.x,car.z,Math.sin(car.yaw),Math.cos(car.yaw));
    }
    if(quality&&car)previous.vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    if(lights)u.airLights.value=lights;
    u.workshop.value=workshop&&quality>0?1:0;
    u.atmosphere.value=indoor||quality===0?0:(1-sun)*(.003+wet*.009);
    u.ao.value=quality===0?0:.98;u.indoor.value=indoor?1:0;u.sun.value=sun;
    u.exposure.value=indoor?1.05:1.13-sun*.051;u.pixel.value.set(1/w,1/h);
    if(quality)draw(indirect,field);
    draw(finish,null);
  };
}
