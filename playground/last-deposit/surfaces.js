import * as T from 'three';

// The textures store measured quantities. Light is encoded in square-root
// space and the alpha plane records visibility of the sky above each point.
const common=`
  uniform sampler2D lightField,asphalt,normalField,mirror,shadeMap;
  uniform float wet,day,hour,clock,mirrorPass,shadowStrength;
  uniform mat4 mirrorVP,lightVP;
  uniform vec4 head,blueLight;
  uniform vec3 haze;
  varying vec3 wp;
  varying vec2 coord;
  vec4 irradiance(vec2 p){
    vec2 uv=(p+vec2(2260.,1760.))/vec2(4860.,3330.);
    vec4 data=texture2D(lightField,vec2(uv.x,1.-uv.y));
    return vec4(data.rgb*data.rgb*2.605,clamp((data.a-.125)/.875,0.,1.));
  }
  vec3 headlights(vec3 p){
    vec2 d=p.xz-head.xy;
    float run=dot(d,head.zw);
    float side=abs(d.x*head.w-d.y*head.z);
    float f=1.-smoothstep(.55,1.95+max(run,0.)*.20,side);
    float ht=1.-smoothstep(.58,1.36+max(0.,run)*.056,p.y);
    float beam=smoothstep(1.65,3.4,run)*(1.-smoothstep(4.,32.,run))*ht*f;
    float back=smoothstep(1.95,2.55,-run)*(1.-smoothstep(2.,5.,-run))*
      (1.-smoothstep(.1,1.2,abs(side-.71)))*(1.-smoothstep(.1,1.2,p.y));
    return vec3(1.65,2.05,2.25)*beam+vec3(.86,.014,.006)*back;
  }
  vec3 emergency(vec3 p){
    vec2 q=p.xz-blueLight.xy;
    return vec3(blueLight.z,blueLight.w*.16,blueLight.w)*exp(-.016*dot(q,q)-p.y*.17);
  }
  float shadow(vec3 p){
    if(shadowStrength<.01)return 1.;
    vec4 coord=lightVP*vec4(p,1.);
    vec3 s=coord.xyz/coord.w*.5+.5;
    float border=max(abs(s.x-.5),abs(s.y-.5));
    if(border>.498||s.z>1.||s.z<0.)return 1.;
    float bias=.00085;
    vec2 px=vec2(.00084,.00042);
    float amount=step(texture2D(shadeMap,s.xy+px).r+bias,s.z)
      +step(texture2D(shadeMap,s.xy-px).r+bias,s.z)
      +step(texture2D(shadeMap,s.xy+vec2(px.y,-px.x)).r+bias,s.z)
      +step(texture2D(shadeMap,s.xy+vec2(-px.y,px.x)).r+bias,s.z);
    return 1.-amount*.25*shadowStrength*(1.-smoothstep(.35,.495,border));
  }
  vec3 atmosphere(vec3 c,float d){
    float mist=1.-exp(-(.000018+.000009*wet)*d*d-.0014*d);
    return mix(c,haze,mist);
  }
  vec2 hash2(vec2 p){
    vec3 a=fract(vec3(p.xyx)*vec3(.1031,.11369,.13787));
    a+=dot(a,a.yzx+19.19);
    return fract((a.xx+a.yz)*a.zy);
  }
  vec2 drops(vec2 uv){
    vec2 id=floor(uv),v=fract(uv)-.5;
    vec2 j=hash2(id);
    v-=(j-.5)*.54;
    float r=length(v)+.001;
    float age=fract(.88*clock+j.x*8.);
    float band=age*.34-r;
    float wave=cos(band*147.)*(1.-smoothstep(.0,.055,abs(band)))*(1.-age);
    return v*wave/r;
  }
  vec3 reflection(vec3 p,vec2 distortion,float blur){
    vec4 q=mirrorVP*vec4(p.x,0.,p.z,1.);
    vec2 uv=q.xy/max(.01,q.w)*.5+.5;
    vec2 edge=smoothstep(vec2(.0),vec2(.05),min(uv,1.-uv));
    if(q.w<.0)return vec3(0.);
    uv=clamp(uv+distortion,.002,.998);
    vec2 off=vec2(blur*.26,blur);
    vec3 c=texture2D(mirror,uv).rgb*.42;
    c+=(texture2D(mirror,uv-off).rgb+texture2D(mirror,uv+off).rgb)*.21;
    c+=(texture2D(mirror,uv-off*2.36).rgb+texture2D(mirror,uv+off*2.36).rgb)*.08;
    return min(c,vec3(7.))*edge.x*edge.y;
  }
`;
const vertex=`
  varying vec3 wp;
  varying vec2 coord;
  void main(){
    wp=(modelMatrix*vec4(position,1.)).xyz;
    coord=uv;
    gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
  }`;
const blockVS='attribute vec3 color;varying vec3 tint;'+vertex.replace('coord=uv;','coord=uv;tint=color;');
const blockFS=common+`
  varying vec3 tint;
  uniform sampler2D atlas;
  uniform samplerCube streetProbe;
  uniform vec3 probeOrigin;
  vec3 glazing(vec3 N,vec3 V,float distanceToEye,float mip){
    if(distanceToEye>55.||mirrorPass>.5)return vec3(0.);
    // Approximate the reflected ray hitting the building across the street.
    // Project this point into the local street capture to avoid an infinite skybox.
    vec3 ray=reflect(-V,N);
    float span=16./max(.57,abs(dot(ray,N)));
    vec3 projected=wp+ray*span-probeOrigin;
    vec3 c=textureLod(streetProbe,projected,mip).rgb;
    return (c/(1.+1.8*c))*(1.-smoothstep(17.,55.,distanceToEye));
  }
  void main(){
    vec3 V=cameraPosition-wp;
    float d=length(V);V/=d;
    vec3 N=normalize(cross(dFdx(wp),dFdy(wp)));
    vec2 px=vec2(coord.x,1.-coord.y)*2048.;
    vec4 detail=texture2D(atlas,coord);
    vec3 base=detail.rgb*tint;
    bool painted=wp.y<.033;
    if(mirrorPass>.5&&wp.y<.13)discard;
    if(detail.a<.33)discard;
    vec2 st=vec2(abs(N.x)>.64?wp.z:wp.x,wp.y);
    if(abs(N.y)>.5)st=wp.xz;
    vec4 L=irradiance(wp.xz+N.xz*.82);
    float sky=mix(L.a,1.,smoothstep(3.,32.,wp.y));
    float contact=smoothstep(.0,.67,wp.y);
    float lambert=max(0.,dot(N,normalize(vec3(-.55,.85,-.36))));
    float groundFalloff=exp(-.115*max(wp.y-2.25,0.));
    float micro=texture2D(asphalt,st/3.5).r;
    float staining=texture2D(asphalt,st*vec2(.18,.039)).r;
    float variation=clamp(.8+.66*micro+.7*staining,.60,1.18);
    vec3 spill=L.rgb*(.72+.43*contact)*groundFalloff;
    vec3 skyFill=(.075+.31*sky)*vec3(.56,.73,1.12);
    vec3 lighting=skyFill+spill+.055+day*(.33+lambert*1.25)*vec3(1.,.87,.68);
    lighting+=headlights(wp)+emergency(wp)*.8;
    float shadowing=wp.y<3.?shadow(wp):1.;
    float ambient=.55+.45*contact;
    vec3 c=base*lighting*ambient*variation*shadowing;
    float high=max(base.r,max(base.g,base.b));
    if(painted){
      vec2 uv=wp.xz;
      vec2 n=texture2D(normalField,uv*.24).rg-.5;
      float wear=smoothstep(.028,.22,micro+staining*.39);
      if(wear<.16)discard;
      c=base*(.32+.73*wear)*(.38+lighting*.8)*shadowing;
      c+=reflection(wp,n*vec2(.021,.052),.005)*wet*.24;
    }else if(px.y<1026.&&px.x>832.){
      // Shop windows. Preserve the interior visible behind the glass and
      // add street reflections only at grazing angles and in dark panes.
      float glass=pow(clamp(1.-abs(dot(N,V)),0.,1.),3.);
      c=base*(.68+.21*lighting+.94*smoothstep(.13,.86,high));
      c+=glass*vec3(.025,.052,.083)*(.6+L.r);
      c+=glazing(N,V,d,.46+staining*2.)*(.073+.32*glass)*(1.-smoothstep(.25,.65,high));
      c*=.72+.28*smoothstep(.0,.39,wp.y);
      c+=base*base*(.88+.88*wet);
    }else if(px.y<833.&&px.x<833.){
      // Upper-floor windows vary by floor and street frontage.
      float shade=hash2(floor(vec2((wp.x+wp.z)*.275,wp.y/3.38))).r;
      float spec=pow(clamp(1.-abs(dot(N,V)),0.,1.),3.);
      float window=smoothstep(.105,.36,high);
      c=base*(.36+lighting*.73)*variation;
      c+=window*base*(.38+1.82*shade);
      c+=spec*vec3(.012,.032,.051)*(sky+.26);
      c+=glazing(N,V,d,1.27+micro*2.)*(.029+.16*spec)*(.98-.56*window);
    }else if((px.y>1050.&&px.x<1024.&&(px.y<1504.||px.y>1635.))){
      c=base*(1.23+smoothstep(.17,.76,high)*1.68+.085*lighting);
    }else if(px.x<12.&&px.y>1026.&&px.y<1042.){
      // Bare light tubes, light boxes and incandescent traffic lamps.
      if(high>.68&&wp.y>1.5){
        float glow=wp.y>6.86&&wp.y<7.055?3.7:1.8;
        c+=base*glow*(1.-day*.68);
      }
    }
    gl_FragColor=vec4(atmosphere(c,d),1.);
    #include <colorspace_fragment>
  }`;
const deckFS=common+`
  uniform sampler2D paving;
  uniform vec4 stairwell;
  uniform float kind;
  void main(){
    vec2 p=wp.xz;
    vec2 ds=p-stairwell.xy;
    if(abs(dot(ds,stairwell.zw))<3.24&&abs(dot(ds,vec2(-stairwell.w,stairwell.z)))<1.344)discard;
    vec3 V=cameraPosition-wp;
    float d=length(V);V/=d;
    vec4 L=irradiance(p);
    vec2 grain=texture2D(normalField,p/5.3).rg-.5;
    vec2 bumps=texture2D(normalField,p/21.9).rg-.5;
    float closeUp=1.-smoothstep(8.,38.,d);
    float field=texture2D(asphalt,p/32.).r;
    float mottling=texture2D(asphalt,p/11.+.26).r;
    float basin=.67*field+.33*mottling;
    float poolMask=smoothstep(.088,.165,basin+.064*(wet-.72));
    float varnish=mix(.08,.66+.34*poolMask,wet);
    float grazing=pow(1.-clamp(abs(V.y),0.,1.),3.7);
    vec3 base=texture2D(asphalt,p/6.2).rgb;
    vec3 light=(.145+.39*L.a)*vec3(.44,.62,.94)+L.rgb*(.88-.23*day);
    light+=vec3(1.12,.99,.84)*day*(.36+.74*L.a);
    light+=headlights(wp)+emergency(wp);
    float sh=shadow(wp);
    vec2 n=grain*mix(.074,.012,poolMask)+bumps*.018;
    vec3 reflected=vec3(0.);
    float rough=mix(.010,.0009,poolMask);
    if(kind==1.){
      base=texture2D(paving,coord).rgb;
      float joint=smoothstep(.048,.13,base.r);
      n=(grain*.019+bumps*.013)*(.27+.73*joint);
      base*=vec3(.53,.60,.69)*(.48+.7*mottling);
      rough=.009;varnish*=.38;
    }else if(kind==2.){
      base=vec3(.063,.12,.074)*(.46+2.8*field+1.8*mottling);
      varnish=.016;
    }else if(kind==3.){
      base=vec3(.008,.034,.043);varnish=.96;
      n=(texture2D(normalField,p*vec2(.065,.31)+clock*.018).rg-.5)*.17;
    }
    if(closeUp>.0&&wet>.53&&kind!=2.)n+=.0048*wet*closeUp*drops(p*1.9)*poolMask;
    if(mirrorPass<.5&&kind!=2.)reflected=reflection(wp,n*vec2(.58,1.42),rough);
    float spec=varnish*(.101+grazing*.82+.48*poolMask);
    vec3 diffuse=base*(.39+.54*mottling)*light*(1.-.44*poolMask*wet);
    // Between streetlights the soaked stone reads darker than dry paving.
    if(kind==0.)diffuse*=vec3(.49,.54,.59);
    vec3 c=(diffuse+.005*L.rgb*wet)*sh+reflected*spec*(.28+sh*.72);
    c+=headlights(wp)*(.006+.007*wet);
    gl_FragColor=vec4(atmosphere(c,d),1.);
    #include <colorspace_fragment>
  }`;
export function makeSurfaces(textures,mirror,shadeMap){
  const uniforms={};
  for(const [k,value] of Object.entries({...textures,mirror:mirror.texture,shadeMap,wet:1,day:0,hour:0,clock:0,
    streetProbe:null,probeOrigin:new T.Vector3(),shadowStrength:0,mirrorPass:0,lightVP:new T.Matrix4(),mirrorVP:new T.Matrix4(),head:new T.Vector4(),
    blueLight:new T.Vector4(),haze:new T.Color('#16293a')}))uniforms[k]={value};
  const facade=new T.ShaderMaterial({uniforms,vertexShader:blockVS,fragmentShader:blockFS,side:T.DoubleSide});
  const ground=kind=>new T.ShaderMaterial({uniforms:{...uniforms,kind:{value:kind}},
    vertexShader:vertex,fragmentShader:deckFS,side:T.DoubleSide});
  return {facade,ground,uniforms};
}
