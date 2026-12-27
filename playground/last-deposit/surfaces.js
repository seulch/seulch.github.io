import {skylineGLSL} from './skyline.js';
import {visibilityGLSL} from './street-shadows.js';
import * as T from 'three';
import {carUniforms,beams} from './road-light.js';
import {elevationBays} from './facades.js';

// The textures store measured quantities. Light is encoded in square-root
// space and the alpha plane records visibility of the sky above each point.
const common=`
  uniform sampler2D lightField,asphalt,normalField,mirror;
  uniform float wet,day,hour,clock,mirrorPass;
  uniform mat4 mirrorVP;
  uniform vec4 head,blueLight;
  uniform vec4 failedLamps[4];
  uniform int failedCount;
  uniform vec3 haze,solarAxis;
  varying vec3 wp;
  varying vec2 coord;
  vec4 irradiance(vec2 p){
    vec2 uv=(p+vec2(2260.,1760.))/vec2(4860.,3330.);
    vec4 data=texture2D(lightField,vec2(uv.x,1.-uv.y));
    vec3 rgb=data.rgb*data.rgb*2.605;
    if(failedCount>0){
      // Subtract the same 6.91 m, 72-unit emitter used by street-probes
      // and the 21 m falloff in irradiance.cpp. Keep indirect shop spill.
      vec3 direct=vec3(0.);
      for(int i=0;i<failedCount;i++){
        vec4 bulb=failedLamps[i];
        vec2 delta=p-bulb.xy;
        float r2=dot(delta,delta);
        if(r2>=441.)continue;
        float k=1.-r2/441.,range=r2+47.7481;
        vec3 light=bulb.z<0.?vec3(.53,.78,1.):vec3(1.,.63,.29);
        direct+=light*(bulb.w*k*k*497.52*inversesqrt(range)/range);
      }
      rgb=max(.072*rgb,rgb-direct);
    }
    return vec4(rgb,clamp((data.a-.125)/.875,0.,1.));
  }
  ${beams}
  vec3 emergency(vec3 p){
    vec2 q=p.xz-blueLight.xy;
    return vec3(blueLight.z,blueLight.w*.16,blueLight.w)*exp(-.016*dot(q,q)-p.y*.17);
  }
  ${visibilityGLSL}
  vec3 atmosphere(vec3 c,float d){
    float mist=1.-exp(-((.000018+.000009*wet)*d+.00112)*d*(1.-.49*day));
    return mix(c,haze,mist);
  }
  vec2 hash2(vec2 p){
    vec3 a=fract(vec3(p.xyx)*vec3(.1031,.11369,.13787));
    a+=dot(a,a.yzx+19.19);
    return fract((a.xx+a.yz)*a.zy);
  }
  // One short capillary packet, perturbed in reflected light, never a
  // painted ring. The strike moves to a new point on every local cycle.
  vec2 drops(vec2 uv){
    vec2 id=floor(uv),seed=hash2(id);
    float t=clock*(.86+.97*seed.y)+seed.x;
    vec2 hit=fract(seed+floor(t)*vec2(.618,.414));
    vec2 v=fract(uv)-.5-(hit-.5)*.458;
    float age=fract(t),r=length(v);
    float band=r-(.245+.12*hit.x)*age*(1.79-.79*age);
    float x=clamp(band*14.,-1.,1.);
    float crest=x*(1.-abs(x))*(1.-abs(x))*6.75;
    float pulse=crest*(1.-smoothstep(.045,.94,age))*smoothstep(0.,.052,age);
    return v*(pulse/max(.007,r));
  }

  // The local frame follows the curb. Crossfade two short stretches of
  // advected water so the texture never snaps back at the end of a run.
  vec2 current(vec2 p,vec2 tangent,float bank){
    vec2 dir=tangent*inversesqrt(max(1e-22,dot(tangent,tangent)));
    vec2 uv=p*.344+vec2(.783,-.622)*bank;
    float a=fract(clock*.418);
    vec2 first=texture2D(normalField,uv-.284*dir*a).rg;
    vec2 next=texture2D(normalField,uv-.284*dir*fract(a+.5)).rg;
    return mix(first,next,smoothstep(.02,.5,abs(a-.5)))-.5;
  }
  vec3 reflection(vec3 p,vec2 distortion,float blur){
    vec4 q=mirrorVP*vec4(p,1.);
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
const blockVS=`
  attribute float bearing;
  attribute vec3 color;
  varying vec3 tint;
  flat varying vec2 lotAxis;
  flat varying vec2 suiteSeed;
  const vec4 apertures[8]=vec4[8](${elevationBays});
  flat varying vec4 bay;
`+vertex.replace('coord=uv;',`
  coord=uv;tint=color;
  lotAxis=vec2(cos(bearing*3.14159265),-sin(bearing*3.14159265));
  vec2 plate=floor(vec2(uv.x,1.-uv.y)*vec2(2048./416.,2048./208.));
  bay=apertures[int(clamp(plate.x+2.*plate.y,0.,7.))];
  suiteSeed=floor(color.rb*vec2(3931.,1777.)+.5);
`);
const blockFS=common+skylineGLSL+`
  uniform float lodDistance;
  varying vec3 tint;
  flat varying vec2 lotAxis;
  flat varying vec2 suiteSeed;
  flat varying vec4 bay;
  uniform sampler2D atlas,sunrise,noon,edgeAtlas,hotelAtlas;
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
    bool hotel=coord.x>2.,streetEdge=coord.x>1.;
    // Keep projecting concrete, sill edges and condensers continuous. Only
    // the view through each pane changes. Original gradients keep mip levels
    // stable at the boundaries of two unrelated rooms and on long approaches.
    bool upper=px.y<832.&&px.x<832.;
    vec2 rooms=coord,cell=vec2(0.),suite=vec2(.5);
    float glassMask=0.,valance=0.;
    vec2 ux=dFdx(coord),uy=dFdy(coord);
    if(upper){
      vec2 page=floor(px/vec2(416.,208.));
      vec2 grid=vec2(bay.x,4.);
      vec2 pattern=(px-page*vec2(416.,208.)-2.)*grid/vec2(412.,204.);
      vec2 address=floor(pattern);
      vec2 f=fract(pattern);
      cell=(f-vec2(.5,bay.z))/vec2(bay.y,bay.w-bay.z)+vec2(.5,0.);
      vec2 mask=min(cell,1.-cell);
      float margin=min(mask.x,mask.y);
      glassMask=smoothstep(-.008,.034,margin);
      suite=hash2(suiteSeed+address);
      if(margin>0.){
        // The four room photographs with fixed city reflections in the
        // steel sheet face exactly the same way. Prefer furnished offices
        // and let the actual sky and the street probe supply reflections.
        // Cycle through a row before reusing a room. Adjacent offices
        // never inherit the same pendant lamp, printer or hanging coat.
        vec2 unit=floor(vec2(fract(address.x/grid.x+hash2(suiteSeed+address.y).x),suite.y)*grid);
        if(page.y==2.&&page.x==0.){
          float pick=unit.x+unit.y*3.;
          if(pick==0.||pick==5.||pick==9.||pick==11.)unit.y=2.;
        }
        if(page.y==1.&&page.x==0.)unit.x=mod(unit.x,2.)+floor(address.x*.5)*2.;
        vec2 shift=(unit-address)*vec2(412.,204.)/grid;
        // A short recess gives the contents parallax without moving trim.
        float slant=dot(V.xz,vec2(N.z,-N.x))*sign(ux.x);
        vec2 offset=vec2(-slant,V.y)*vec2(.027,.03)*(1.-smoothstep(15.,39.,d));
        if(page.y==3.&&page.x==1.)offset=vec2(0.);
        shift+=offset*min(1.,margin*9.)*vec2(412.,204.)/grid;
        rooms+=shift*vec2(1.,-1.)/2048.;
        if(page.y<3.)valance=step(.779,suite.x)*smoothstep(-.013,.008,.112+(.61*suite.y)-cell.y);
      }
    }
    vec4 detail=hotel?texture2D(hotelAtlas,coord-vec2(2.,0.)):streetEdge?texture2D(edgeAtlas,coord-vec2(1.,0.)):textureGrad(atlas,rooms,ux,uy);
    vec3 base=detail.rgb*tint;
    bool painted=wp.y<.033;
    if(mirrorPass>.5&&wp.y<.13)discard;
    if(detail.a<.33)discard;
    vec2 st=vec2(abs(N.x)>.64?wp.z:wp.x,wp.y);
    if(abs(N.y)>.5)st=wp.xz;
    vec4 L=irradiance(wp.xz+N.xz*.82);
    float sky=mix(L.a,1.,smoothstep(3.,32.,wp.y));
    float contact=smoothstep(.0,.67,wp.y);
    float lambert=max(0.,dot(N,solarAxis));
    float groundFalloff=exp(-.115*max(wp.y-2.25,0.));
    float micro=texture2D(asphalt,st/3.5).r;
    float staining=texture2D(asphalt,st*vec2(.18,.039)).r;
    float variation=clamp(.8+.66*micro+.7*staining,.60,1.18);
    vec3 spill=L.rgb*(.72+.43*contact)*groundFalloff;
    vec3 skyFill=(.075+.31*sky)*vec3(.56,.73,1.12);
    vec3 lighting=skyFill+spill*(1.-.953*day)+.043;
    lighting+=day*((.48+.87*sky)*vec3(.79,.94,1.16)+lambert*(3.31-1.78*wet)*vec3(1.,.875,.695));
    lighting+=headlights(wp)+emergency(wp)*.8;
    float shadowing=shadeAt(wp,N);
    float ambient=.43+.57*contact;
    vec3 c=base*lighting*ambient*variation*shadowing;
    float high=max(base.r,max(base.g,base.b));
    if(hotel){
      float lobby=step(1128.,px.y);
      float fresnel=pow(1.-min(1.,abs(dot(N,V))),3.);
      vec3 ray=reflect(-V,N);
      vec2 skyUV=vec2(.638+(atan(ray.z,ray.x)-atan(solarAxis.z,solarAxis.x))/6.283185,
        .501+asin(clamp(ray.y,-1.,1.))/3.14159);
      vec3 outside=mix(haze*.27,textureLod(noon,skyUV,2.1).rgb,smoothstep(-.05,.44,ray.y));
      c=base*(.62+.29*lobby)*(1.-day*.49)+base*base*(1.6+.9*lobby)*(1.-.94*day);
      c+=glazing(N,V,d,.74)*(.195+.31*fresnel)+day*outside*(.24+.38*fresnel)*(.65+.35*shadowing);
      c*=1.-.53*fresnel;
    }else if(streetEdge){
      // Continuous wetness across gutter joints, granite kerbs and the ironwork
      // set flush with the roadway. Metals keep a sharper reflected highlight.
      float metal=step(512.,px.y)*(1.-step(1024.,px.y));
      float repair=step(1536.,px.y);
      vec2 slope=texture2D(normalField,wp.xz*.49).rg-.5;
      float grit=texture2D(asphalt,st*1.14).r;
      float skySpec=pow(1.-clamp(abs(dot(V,N)),0.,1.),3.);
      float damp=wet*(.48+.4*metal+.31*repair)*(1.-smoothstep(.16,.34,grit));
      c=base*lighting*shadowing*(.64+micro*1.24+grit*.56)*(1.-.24*damp);
      if(mirrorPass<.5&&N.y>.12){
        // Only the recessed gutter strip uses this atlas row. The underside
        // of projecting signs and vertical curb faces never pick up flow.
        float run=0.;
        if(px.y>208.&&px.y<384.&&wp.y<.024&&wet>.52&&d<24.){
          vec2 along=dFdx(wp.xz)*dFdy(px.y)-dFdy(wp.xz)*dFdx(px.y);
          vec2 water=current(wp.xz,along,(px.y-208.)*.00314);
          run=smoothstep(.52,.95,wet)*(1.-smoothstep(12.,24.,d));
          slope=mix(slope,water*.69,run);
          c*=1.-.42*run;
        }
        vec3 r=reflection(wp,slope*vec2(.051,.131),mix(.013-metal*.01,.002,run));
        c+=r*((.04+.42*skySpec+.068*metal)*damp+.41*run)*mix(1.,smoothstep(.003,.066,high),metal);
      }
    }else if(painted){
      vec2 uv=wp.xz;
      vec2 n=texture2D(normalField,uv*.24).rg-.5;
      float wear=smoothstep(.029,.157,micro+staining*.28);
      float chips=texture2D(asphalt,uv*.869).r;
      wear*=mix(.24,1.,smoothstep(.032,.077,chips+.17*staining));
      if(wear<.16)discard;
      float track=texture2D(asphalt,uv/6.2).r;
      float rubbed=smoothstep(.025,.131,.57*chips+.43*track);
      c=base*(.17+.65*wear)*(.29+lighting*.72)*shadowing*(.52+.56*rubbed);
      c+=reflection(wp,n*vec2(.021,.052),.005)*wet*.24;
    }else if(px.x>1024.&&px.y>1024.){
      c=base*(.91+.20*lighting+1.3*smoothstep(.1,.84,high))*(1.-.47*day)+.67*base*base*(1.-day);
    }else if(px.y<1026.&&px.x>832.){
      // Shop windows. Preserve the interior visible behind the glass and
      // add street reflections only at grazing angles and in dark panes.
      float glass=pow(clamp(1.-abs(dot(N,V)),0.,1.),3.);
      c=base*(.68+.21*lighting+.94*smoothstep(.13,.86,high));
      c+=glass*vec3(.025,.052,.083)*(.6+L.r);
      c+=glazing(N,V,d,.46+staining*2.)*(.073+.32*glass)*(1.-smoothstep(.25,.65,high));
      c*=.72+.28*smoothstep(.0,.39,wp.y);
      c+=base*base*(.88+.88*wet);
      c*=1.-.57*day;
      c+=glazing(N,V,d,1.4)*day*(.18+.36*glass);
    }else if(upper){
      // Occupancy follows the exact opening even on diagonal roads, so a
      // warm office never casts a rectangular patch across its neighbours.
      float shade=fract(suite.x*7.19+suite.y*3.745);
      float porch=step(624.,px.y)*step(416.,px.x);
      float spec=pow(clamp(1.-abs(dot(N,V)),0.,1.),3.);
      vec3 masonry=base*(.14+.87*lighting)*variation*mix(1.,shadowing,.79);
      float lit=smoothstep(.183,.475,shade);
      float close=1.-smoothstep(17.,59.,d);
      float rim=min(min(cell.x,1.-cell.x),cell.y*.76);
      float inset=.46+.54*smoothstep(.006,.095,rim);
      float thread=.83+.17*cos(151.*cell.y)*(1.-smoothstep(.001,.018,fwidth(cell.y)));
      vec3 blind=vec3(.12,.128,.133)*(.041+.71*day+lit*.167)*thread;
      vec3 room=mix(base,blind,valance*.63);
      room*=mix(vec3(.79,.89,1.),vec3(1.14,1.,.81),suite.y);
      float lamps=smoothstep(.037,.31,high);
      room*=.27+.84*lit+lamps*(.54+1.28*shade)*lit;
      room*=mix(1.03,.61,day)*mix(1.,inset,close);
      vec3 view=mix(room,base*(.65+.51*lit+.45*day),porch);
      if(day>.005){
        vec3 ray=reflect(-V,N);
        float angle=(atan(ray.z,ray.x)-atan(solarAxis.z,solarAxis.x))/6.283185;
        vec2 uv=vec2(angle+.638,.501+asin(clamp(ray.y,0.,1.))/3.14159);
        vec3 outside=mix(textureLod(sunrise,uv,2.6).rgb,textureLod(noon,uv,2.3).rgb,smoothstep(.32,.92,day));
        float viewSky=smoothstep(-.072,.348,ray.y)*(.41+.59*sky);
        // Laminate tint and specularity differ by construction. Much less
        // of the sky is visible in a recessed apartment sash than on an
        // exposed curtain wall, and the top edge lies under the slab.
        float curtain=smoothstep(.82,.968,bay.y);
        float shadow=mix(.56,1.,smoothstep(.0,.195,cell.y));
        vec3 coating=normalize(tint+.045)*vec3(1.34,1.55,1.65);
        vec3 fill=mix(haze*.235,outside*coating,viewSky);
        view+=day*fill*(.245+.249*curtain+.5*spec)*(.61+.48*shade)*mix(shadow,1.,.55*curtain)*(.64+.36*inset)*(1.-.84*porch);
      }
      view+=spec*vec3(.012,.032,.051)*(sky+.26);
      view+=glazing(N,V,d,.9+micro*2.)*(.16+.25*spec+.265*day)*(1.-.49*lamps*lit)*(1.-.82*porch);
      c=mix(masonry,view,glassMask);
    }else if((px.y>1050.&&px.x<1024.&&(px.y<1504.||px.y>1635.))){
      c=base*(1.23+smoothstep(.17,.76,high)*1.68+.085*lighting)*(1.-day*.51);
    }else if(px.x<12.&&px.y>1026.&&px.y<1042.){
      // Bare light tubes, light boxes and incandescent traffic lamps.
      if(high>.68&&wp.y>1.5){
        float glow=wp.y>6.86&&wp.y<7.055?3.7:1.8;
        c+=base*glow*(1.-day*.976);
      }
    }
    vec3 result=atmosphere(c,d);
    // Match the two representations before the first facade sector retires.
    if(d>lodDistance-79.&&wp.y>.14){
      vec2 axis=lotAxis;
      if(abs(dot(N.xz,axis))<.707)axis=vec2(-axis.y,axis.x);
      axis*=dot(axis,N.xz)<0.?-1.:1.;
      vec3 normal=abs(N.y)>.7?vec3(0.,1.,0.):vec3(axis.x,0.,axis.y);
      result=mix(result,highRise(wp,normal,d),smoothstep(lodDistance-79.,lodDistance,d)*smoothstep(.14,3.,wp.y));
    }
    gl_FragColor=vec4(result,1.);
    #include <colorspace_fragment>
  }`;
const deckFS=common+`
  uniform sampler2D paving,asphaltARD,paverNormal,vergeField;
  // Cook-Torrance GGX specular lobe for a dielectric air/water boundary.
  // Small highlights break up on the scanned grain. Puddles are much smoother.
  float lobe(vec3 N,vec3 V,vec3 L,float a){
    float nl=max(0.,dot(N,L)),nv=max(.025,dot(N,V));
    vec3 H=normalize(V+L);
    float nh=clamp(dot(N,H),0.,1.);
    float f=.024+.976*pow(1.-clamp(dot(V,H),0.,1.),5.);
    float a2=a*a,k=a*.5;
    float d=nh*nh*(a2-1.)+1.;
    float g=nl/(nl*(1.-k)+k);
    return a2*f*g/max(.000012,12.566*d*d*(nv*(1.-k)+k));
  }
  vec3 lampSpec(vec4 lamp,vec3 V,vec3 N,vec3 point,float roughness){
    float energy=lampEnergy(point,lamp);
    if(energy<.013)return vec3(0.);
    vec3 light=lamp.w<0.?vec3(.53,.79,1.):vec3(1.,.59,.288);
    return light*energy*lobe(N,V,normalize(lamp.xyz-point),roughness);
  }
  uniform vec4 stairwell;
  uniform float kind;
  void main(){
    vec2 p=wp.xz;
    vec2 ds=p-stairwell.xy;
    if(abs(dot(ds,stairwell.zw))<3.24&&abs(dot(ds,vec2(-stairwell.w,stairwell.z)))<1.344)discard;
    vec3 V=cameraPosition-wp;
    float d=length(V);V/=d;
    vec4 L=irradiance(p);
    vec2 district=(p+vec2(2260.,1760.))/vec2(4860.,3330.);
    vec3 plot=texture2D(vergeField,vec2(district.x,1.-district.y)).rgb;
    float court=kind==0.?smoothstep(.536,.639,plot.r):0.;
    float contact=.52+.48*smoothstep(.035,.397,plot.g);
    float shelter=smoothstep(.048,.463,plot.b);
    vec2 st=p/6.2;
    vec3 ard=texture2D(asphaltARD,st).rgb;
    vec2 grain=texture2D(normalField,st).rg-.5;
    vec2 bumps=texture2D(normalField,p/21.9).rg-.5;
    float field=texture2D(asphalt,p/32.).r;
    float mottling=texture2D(asphalt,p/11.+.26).r;
    float gutter=1.-smoothstep(.006,.187,abs(plot.r-.469));
    float basin=.61*field+.39*mottling+.011*gutter;
    float poolMask=smoothstep(.109,.142,basin+.095*(wet-.79)+.052*(.51-ard.b));
    poolMask*=smoothstep(.04,.68,wet)*(.41+.59*shelter);
    // Red is signed distance from the asphalt boundary in the street map.
    // Differentiate its isolines to follow angled streets and curb returns.
    vec2 along=dFdx(p)*dFdy(plot.r)-dFdy(p)*dFdx(plot.r);
    float runoff=0.;
    if(kind==0.&&wet>.45&&d<27.){
      float edge=abs(plot.r-.478+.016*(mottling-.085)+.007*grain.x);
      runoff=(1.-smoothstep(.012,.052,edge))*smoothstep(.45,.93,wet)*
             (1.-smoothstep(14.,27.,d))*smoothstep(.056,.137,field+.032);
      poolMask=max(poolMask,.87*runoff);
    }
    float dryRough=smoothstep(.58,.874,ard.g);
    float filmRough=mix(dryRough,.06,poolMask*wet);
    float varnish=mix(.08,.66+.34*poolMask,wet);
    float grazing=pow(1.-clamp(abs(V.y),0.,1.),3.7);
    vec3 base=texture2D(asphalt,st).rgb*clamp(ard.r*1.42,.33,1.18);
    vec3 light=(.132+.39*L.a)*vec3(.44,.62,.94)+L.rgb*(.91-.857*day);
    light+=day*((.79+1.54*L.a)*vec3(.76,.887,1.14)+vec3(1.,.865,.688)*solarAxis.y*(2.21-1.14*wet));
    vec3 carLight=headlights(wp);
    light+=carLight*(1.-.83*day)+emergency(wp);
    float sh=shadeAt(wp,vec3(0.,1.,0.));
    vec2 n=grain*mix(.109,.012,poolMask)+bumps*.021;
    vec3 reflected=vec3(0.);
    float rough=.001+.016*filmRough;
    if(kind==1.||court>.01){
      // Offset course joints are aligned to the scanned paving. A surface with
      // more sky exposure stays wet, while areas by the shopfronts dry first.
      vec2 tiles=coord*1.288;
      // Larger stone courses in the public squares and building forecourts.
      if(kind==0.)tiles=mat2(.92395,.38253,-.38253,.92395)*p*.173;
      vec3 stone=texture2D(paverNormal,tiles).rgb;
      vec2 slab=tiles*vec2(3.,6.);
      slab.x+=.5*mod(floor(slab.y),2.);
      vec2 gap=abs(fract(slab)-.5);
      vec2 joint=smoothstep(vec2(.488,.477),vec2(.499),gap);
      float grout=max(joint.x,joint.y)*(1.-smoothstep(8.,22.,d));
      float exposure=clamp(.14+L.a*1.01+field*.78-.23*stone.b,.11,1.);
      float slabTint=hash2(floor(slab)).y;
      base=texture2D(paving,tiles).rgb*(.86+.24*slabTint)*(1.-.48*grout);
      vec2 perturbed=(stone.rg-.5);
      n=(perturbed*.148+bumps*.035+grain*.012)*(.63+.52*stone.b);
      base*=vec3(.67,.72,.76)*(.54+1.03*mottling)*clamp(1.+1.2*perturbed.x-.73*perturbed.y,.26,1.68);
      rough=.002+.018*stone.b;
      poolMask*=.54*exposure;
      varnish*=(.36+.32*exposure)*(1.-grout*.78);
      sh*=1.-.11*grout;
      if(kind==0.){
        vec2 band=abs(fract(tiles*vec2(.75,1.5)+.025)-.5);
        float stripe=smoothstep(.451,.464,max(band.x,band.y))*(1.-smoothstep(28.,78.,d));
        base*=mix(vec3(1.39,1.46,1.52),vec3(.41,.55,.68),stripe);
      }
    }else if(kind==2.){
      base=vec3(.063,.12,.074)*(.46+2.8*field+1.8*mottling);
      varnish=.016;
    }else if(kind==3.){
      base=vec3(.008,.034,.043);varnish=.96;
      vec2 swell=texture2D(normalField,p*vec2(.065,.31)+clock*.018).rg-.5;
      vec2 chop=texture2D(normalField,p.yx*vec2(.31,.14)-clock*vec2(.021,.037)).rg-.5;
      n=swell*.162+chop*.088;
      rough=.0018+.006*smoothstep(6.,40.,d);
    }
    if(runoff>.014){
      vec2 flow=current(p,along,(plot.r-.5)*34.);
      n=mix(n,.081*flow+.016*grain,runoff*.9);
    }
    if(d<21.&&wet>.45&&kind!=2.){
      float depth=.08+.67*poolMask+.22*runoff;
      float rain=smoothstep(.45,.903,wet)*(1.-smoothstep(6.,21.,d));
      vec2 ripple=drops(mat2(1.71,.94,-.94,1.71)*p);
      n+=ripple*(.019*depth*rain*(.25+.75*shelter));
    }
    if(mirrorPass<.5&&kind!=2.)reflected=reflection(wp,n*vec2(.58,1.42),rough);
    float spec=varnish*(.07+grazing*.78+.52*poolMask)*(.76+.24*shelter);
    if(kind==0.)spec*=1.16-.45*filmRough;
    vec3 diffuse=base*(.39+.54*mottling)*light*(1.-.44*poolMask*wet);
    // Between streetlights the soaked stone reads darker than dry paving.
    if(kind==0.&&court<=.01)diffuse*=vec3(.46,.50,.551)*(1.-gutter*.23);
    diffuse*=contact;
    vec3 c=(diffuse+.005*L.rgb*wet)*sh+reflected*spec*(.28+sh*.72);
    c+=carLight*(.006+.007*wet)*(1.-.86*day);
    if(kind<1.1&&d<58.&&occluders>.001){
      vec3 microN=normalize(vec3(-n.x*4.5,1.,n.y*4.5));
      float alpha=mix(.31+.22*filmRough,.055+.089*filmRough,wet);
      vec3 lights=lampSpec(lampA,V,microN,wp,alpha)+lampSpec(lampB,V,microN,wp,alpha);
      vec3 sunGlint=vec3(1.,.886,.739)*lobe(microN,V,solarAxis,alpha);
      vec3 sparkle=lights*(1.-day)*1.16+sunGlint*day*(1.82-.75*wet);
      c+=min(vec3(3.2),sparkle)*sh*(.48+.75*wet)*(1.-smoothstep(26.,58.,d));
    }
    if(kind<1.1&&wet>.12&&d<43.){
      vec2 breakup=n*vec2(5.2,24.);
      vec3 glints=wetLamps(p,head,lightPower.x,breakup,filmRough,lamps[0]);
      for(int i=0;i<3;i++){
        if(i==carCount)break;
        glints+=wetLamps(p,traffic[i],lightPower[i+1],breakup,filmRough,lamps[i+1]);
      }
      c+=glints*wet*(.24+poolMask*.59+.13*ard.r)*(1.-day*.71)*sh;
    }
    gl_FragColor=vec4(atmosphere(c,d),1.);
    #include <colorspace_fragment>
  }`;
export function makeSurfaces(textures,mirror,shadows){
  const uniforms={};
  for(const [k,value] of Object.entries({...carUniforms(),...textures,lodDistance:201,mirror:mirror.texture,wet:1,day:0,hour:0,clock:0,
    failedLamps:Array.from({length:4},()=>new T.Vector4()),failedCount:0,
    streetProbe:null,probeOrigin:new T.Vector3(),mirrorPass:0,mirrorVP:new T.Matrix4(),head:new T.Vector4(),
    blueLight:new T.Vector4(),haze:new T.Color('#16293a')}))uniforms[k]={value};
  Object.assign(uniforms,shadows);
  const facade=new T.ShaderMaterial({uniforms,vertexShader:blockVS,fragmentShader:blockFS,side:T.DoubleSide});
  const ground=kind=>new T.ShaderMaterial({uniforms:{...uniforms,kind:{value:kind}},
    vertexShader:vertex,fragmentShader:deckFS,side:T.DoubleSide});
  return {facade,ground,uniforms};
}
