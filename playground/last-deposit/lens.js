import * as T from 'three';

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
const grade=`
  varying vec2 tex;
  uniform sampler2D src,nearGlow,farGlow,depthImage;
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
  // Camera-space horizon samples. Drop samples beyond the local radius to
  // avoid projecting the outline of a nearby car onto a distant facade.
  float occlusion(vec3 p,vec3 n){
    float z=-p.z;
    float R=min(1.42,.28+z*.036);
    float screenR=clamp(R/(2.*invProj.y*z),.001,.128);
    float a=hash(floor(gl_FragCoord.xy*.5))*6.2831853;
    vec2 v=vec2(cos(a),sin(a));
    float amount=0.;
    for(int i=0;i<12;i++){
      float frac=(float(i)+.64)/12.;
      vec2 dir=vec2(v.x*invProj.y/invProj.x,v.y);
      vec3 d=viewPosition(tex+dir*screenR*frac*frac)-p;
      float l=max(.0005,length(d));
      amount+=max(dot(d,n)/l-.125,0.)*(1.-smoothstep(.08*R,R,l))*smoothstep(.002,.013,l);
      v=mat2(-.737369,.67549,-.67549,-.737369)*v;
    }
    return clamp(1.-amount*.182,.39,1.);
  }
  vec3 film(vec3 x){
    // A gentle toe, near-linear midtones, then a soft shoulder for bare bulbs.
    vec3 c=max(vec3(0.),x-vec3(.001));
    c=c*(1.52*c+.19)/(c*(1.46*c+.78)+.19);
    float l=dot(c,vec3(.2126,.7152,.0722));
    return mix(vec3(l),c,1.03-smoothstep(.52,1.,l)*.25);
  }
  void main(){
    vec3 p=viewPosition(tex);
    vec3 n=normalize(cross(dFdx(p),dFdy(p)));
    if(n.z<0.)n=-n;
    vec3 color=texture2D(src,tex).rgb;
    vec3 bloom=texture2D(nearGlow,tex).rgb*.118+texture2D(farGlow,tex).rgb*.162;
    if(ao>.0&&p.z> -56.)color*=mix(1.,occlusion(p,n),ao*(1.-smoothstep(26.,56.,-p.z)));
    if(atmosphere>.0001)color+=inScatter(p);
    if(workshop>.0)color+=workshopAir(p);
    // Local adaptation and restrained halation around overexposed emitters.
    float avg=dot(texture2D(farGlow,tex).rgb,vec3(.22,.66,.12));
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
    color+=vec3(-.002,.002,.004)*(1.-smoothstep(.02,.24,y))*(1.-indoor);
    gl_FragColor=vec4(max(color,vec3(0.)),1.);
    #include <colorspace_fragment>
    gl_FragColor.rgb+=grain*(hash(gl_FragCoord.yx+.13)-.5);
  }`;
function target(type,depth=false){
  const rt=new T.WebGLRenderTarget(1,1,{type,depthBuffer:depth,stencilBuffer:false});
  if(depth)rt.depthTexture=new T.DepthTexture(1,1,T.UnsignedIntType);
  return rt;
}
export function makeLens(renderer){
  const hdr=renderer.extensions.has('EXT_color_buffer_float');
  const type=hdr?T.HalfFloatType:T.UnsignedByteType;
  const beauty=target(type,true),levels=[target(type),target(type)],temp=[target(type),target(type)];
  const scene=new T.Scene(),cam=new T.Camera(),tri=new T.BufferGeometry();
  tri.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  const plane=new T.Mesh(tri);plane.frustumCulled=false;scene.add(plane);
  const pass=(fragmentShader,data)=>new T.ShaderMaterial({vertexShader:screenVS,fragmentShader,
    uniforms:Object.fromEntries(Object.entries(data).map(([name,value])=>[name,{value}])),depthTest:false,depthWrite:false});
  const down=pass(shrink,{src:null,radius:new T.Vector2(),threshold:1});
  const gaussian=pass(blur,{src:null,stepSize:new T.Vector2()});
  const finish=pass(grade,{src:beauty.texture,nearGlow:levels[0].texture,farGlow:levels[1].texture,depthImage:beauty.depthTexture,
    pixel:new T.Vector2(),invProj:new T.Vector2(),cameraNear:.06,cameraFar:600,exposure:1,ao:1,grain:.011,indoor:0,sun:0,
    eye:new T.Matrix4(),airLights:Array.from({length:6},()=>new T.Vector4()),atmosphere:0,workshop:0});
  const draw=(material,output)=>{
    plane.material=material;renderer.setRenderTarget(output);renderer.render(scene,cam);
  };
  const size=new T.Vector2();
  let tier=-1;
  return function present(world,camera,quality,indoor,sun,lights,wet=0,workshop=false){
    renderer.getDrawingBufferSize(size);
    const {x:w,y:h}=size;
    if(w!==beauty.width||h!==beauty.height||tier!==quality){
      if(tier!==quality){beauty.dispose();beauty.samples=quality===0?0:Math.min(4,renderer.capabilities.maxSamples);}
      beauty.setSize(w,h);tier=quality;
      for(let i=0;i<2;i++)for(const rt of [temp[i],levels[i]])rt.setSize(Math.ceil(w/(i?12:4)),Math.ceil(h/(i?12:4)));
    }
    renderer.setRenderTarget(beauty);renderer.render(world,camera);
    for(let i=0;i<2;i++){
      const dst=levels[i],t=temp[i];
      down.uniforms.src.value=i?levels[0].texture:beauty.texture;
      down.uniforms.threshold.value=i?0:hdr?.72:.53;
      down.uniforms.radius.value.set(.245/dst.width,.245/dst.height);
      draw(down,dst);
      gaussian.uniforms.src.value=dst.texture;gaussian.uniforms.stepSize.value.set(1.4/dst.width,0);
      draw(gaussian,t);
      gaussian.uniforms.src.value=t.texture;gaussian.uniforms.stepSize.value.set(0,1.4/dst.height);
      draw(gaussian,dst);
    }
    const u=finish.uniforms,proj=camera.projectionMatrix.elements;
    u.invProj.value.set(1/proj[0],1/proj[5]);u.cameraNear.value=camera.near;u.cameraFar.value=camera.far;
    u.eye.value.copy(camera.matrixWorld);
    if(lights)u.airLights.value=lights;
    u.workshop.value=workshop&&quality>0?1:0;
    u.atmosphere.value=indoor||quality===0?0:(1-sun)*(.004+wet*.018);
    u.ao.value=quality===0?0:.98;u.indoor.value=indoor?1:0;u.sun.value=sun;
    u.exposure.value=indoor?1.05:1.13-sun*.051;u.pixel.value.set(1/w,1/h);
    draw(finish,null);
  };
}
