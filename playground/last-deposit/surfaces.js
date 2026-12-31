import {suiteGLSL} from './office-interiors.js';
import {reflectedBlockGLSL} from './window-cast.js';
import {rainSkyGLSL} from './sky-state.js';
import {displayGLSL,spillGLSL} from './shopfront-light.js';
import {roadWear} from './carriageway.js';
import {signalVertex} from './traffic.js';
import {skylineGLSL} from './skyline.js';
import {visibilityGLSL} from './street-shadows.js';
import * as T from 'three';
import {carUniforms,beams} from './road-light.js';
import {elevationBays} from './facades.js';
import {parkFloor} from './parkland.js';

// The textures store measured quantities. Light is encoded in square-root
// space and the alpha plane records visibility of the sky above each point.
const common=`
  uniform sampler2D lightField,asphalt,normalField,mirror;
  uniform float wet,day,hour,clock,mirrorPass;
  ${rainSkyGLSL}
  uniform mat4 mirrorVP;
  uniform vec4 head,blueLight;
  uniform vec4 failedLamps[4];
  uniform int failedCount;
  uniform vec3 haze,solarAxis,solarColor;
  varying vec3 wp;
  varying vec2 coord;
  ${spillGLSL}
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
    if(displayCount>0&&wp.y<14.)rgb+=reflectedSigns(p);
    return vec4(rgb,clamp((data.a-.125)/.875,0.,1.));
  }
  ${beams}
  ${roadWear}
  vec3 emergency(vec3 p){
    vec2 q=p.xz-blueLight.xy;
    return vec3(blueLight.z,blueLight.w*.16,blueLight.w)*exp(-.016*dot(q,q)-p.y*.17);
  }
  ${visibilityGLSL}
  vec3 atmosphere(vec3 c,float d){
    // Soft blue skylight in the distance, warmer aerosol glare into the sun.
    // Rain increases extinction and recovers the longer veil on wet roads.
    float weather=mix(.000011,.000022,wet);
    // A low layer of spray obscures the bases of buildings before the
    // floors above it. Preserve the density along the road itself.
    float height=1.-exp(-max(0.,wp.y-3.)*.054);
    float mist=1.-exp(-(weather*min(268.,d)+.00074+.00032*wet)*d*
        (1.-(.708-.194*wet)*day)*(1.-height*day*(.21+.32*overcast)));
    float forward=max(0.,dot(wp-cameraPosition,solarAxis)/max(.01,d));
    float scatter=forward*forward;
    scatter*=scatter;
    return mix(c,haze+solarColor*vec3(.39,.351,.29)*scatter*day*(1.-.74*wet)*(1.-.91*overcast),mist);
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
  uniform float clock;
  attribute float bearing;
  attribute vec3 color;
  varying vec3 tint;
  flat varying vec2 lotAxis;
  flat varying vec3 suiteSeed;
  flat varying vec2 pitch;
  const vec4 apertures[8]=vec4[8](${elevationBays});
  flat varying vec4 bay;
`+vertex.replace('coord=uv;',`
  coord=uv;tint=color;
  ${signalVertex}
  vec2 plate=floor(vec2(uv.x,1.-uv.y)*vec2(2048./416.,2048./208.));
  bay=apertures[int(clamp(plate.x+2.*plate.y,0.,7.))];
  suiteSeed=floor(color);pitch=vec2(0.);
  float angle=bearing*3.14159265;
  if(plate.x<2.&&plate.y<4.&&suiteSeed.r>0.){
    tint=fract(color);
    pitch=floor(suiteSeed.zy/vec2(512.,128.));
    suiteSeed.zy-=pitch*vec2(512.,128.);
    pitch*=1./32.;
    float turn=floor(suiteSeed.z/128.);
    suiteSeed.z-=128.*turn;
    // Exact 15, 45 and 75 degree bay normals avoid derivative shimmer.
    angle+=max(0.,2.*turn-1.)*.261799388;
  }
  lotAxis=vec2(cos(angle),-sin(angle));
`);
const blockFS=common+skylineGLSL+`
  uniform float lodDistance;
  varying vec3 tint;
  flat varying vec2 lotAxis;
  flat varying vec3 suiteSeed;
  flat varying vec2 pitch;
  flat varying vec4 bay;
  uniform sampler2D atlas,sunrise,noon,edgeAtlas,hotelAtlas;
  uniform samplerCube streetProbe;
  ${displayGLSL}
  ${suiteGLSL}
  ${reflectedBlockGLSL}
  uniform vec3 probeOrigin;
  vec3 skyInGlass(vec3 ray,vec2 uv,float mip){
    vec3 c=vec3(0.);
    if(overcast<1.){
      c=textureLod(noon,vec2(uv.x,clamp(uv.y,.506,.994)),mip).rgb;
      if(day<.92)c=mix(textureLod(sunrise,uv,2.2).rgb,c,smoothstep(.33,.92,day));
    }
    if(overcast>0.)c=mix(c,rainySky(textureLod(noon,rainUV(ray),mip).rgb),overcast);
    return c;
  }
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
    vec3 wallDx=dFdx(wp),wallDy=dFdy(wp);
    vec3 N=normalize(cross(wallDx,wallDy));
    if(suiteSeed.r<-.5){
      // The inset reflector and the rows of diodes resolve only near the
      // stop line. Blend to their mean as the pitch drops below a pixel.
      vec2 p=2.*coord-1.;
      float radius=length(p),pixel=clamp(fwidth(radius),.008,.33);
      float lens=1.-smoothstep(.736-pixel,.736+pixel,radius);
      float rim=smoothstep(.735,.814,radius)*(1.-smoothstep(.817,.891,radius));
      float focus=1.-smoothstep(.019,.083,pixel);
      vec2 tile=p*9.;
      tile.x+=.5*mod(floor(tile.y),2.);
      float led=1.-smoothstep(.23,.48,length(fract(tile)-.5));
      float flash=step(.6,max(tint.r,tint.g));
      vec3 steel=vec3(.011,.017,.021)+rim*(.041+.037*p.y)*vec3(.83,.94,1.);
      vec3 glass=tint*mix(.49,1.31,flash)*mix(1.,.36+1.62*led,focus);
      glass*=1.22-.46*radius;
      glass+=vec3(.056,.067,.079)*day*smoothstep(-.23,.66,p.y)*(.87+.13*led);
      glass+=vec3(.042,.049,.055)*day*pow(abs(p.x),3.);
      vec3 light=mix(steel*(.36+.77*day),glass,lens);
      gl_FragColor=vec4(atmosphere(light,d),1.);
      #include <colorspace_fragment>
      return;
    }
    if(coord.x<-.5){
      if(mirrorPass==1.)discard;
      // Cast iron tree well. Use dimensions in metres so the two halves,
      // concentric ribs and drain slots meet at the same radius.
      vec2 p=(coord+vec2(1.5,-.5))*vec2(.91,1.49);
      vec2 f=abs(p);
      float r=length(p),rim=min(.455-f.x,.745-f.y);
      float footprint=fwidth(r),aa=clamp(footprint,.0008,.019);
      float resolved=1.-smoothstep(.008,.026,footprint);
      float slot=abs(fract(r*22.2)-.5)*.045;
      float bar=abs(fract(atan(f.x,max(f.y,.0001))*10.186)-.5)*.098*r;
      float groove=min(min(slot,bar)-.008,min(rim-.021,abs(r-.319)-.018));
      float cut=smoothstep(-aa,aa,groove);
      float edge=(1.-smoothstep(.001,.004+aa,abs(groove)))*resolved;
      float gap=smoothstep(.0002,.003+aa,f.x);
      float iron=smoothstep(.292-aa,.299+aa,r)*gap;
      float dirt=texture2D(asphalt,wp.xz*.84).r;
      float grain=texture2D(asphalt,wp.xz*3.3).r;
      vec3 soil=vec3(.076,.044,.021)*(.23+3.41*dirt)*(.36+.64*smoothstep(.13,.322,r));
      vec3 metal=tint*(.76+.7*dirt+1.6*grain)*(1.-.4*wet);
      vec3 base=mix(soil,metal*(1.-.91*mix(.37,cut,resolved))+edge*.062,iron);
      vec4 field=irradiance(wp.xz);
      vec3 sky=vec3(.129,.187,.252)+day*vec3(.69,.82,1.12);
      vec3 light=sky*(.41+.73*field.a)+field.rgb*(.8-.78*day)+headlights(wp);
      float sh=shadeAt(wp,vec3(0.,1.,0.));
      light+=solarColor*max(0.,solarAxis.y)*day*2.21*(1.-.84*overcast);
      vec3 lid=base*light*(.18+.82*sh);
      float glint=pow(1.-abs(V.y),3.)*(.22+wet*.65)*iron*resolved;
      if(glint>.018)lid+=glazing(vec3(0.,1.,0.),V,d,1.8)*glint*(1.-cut);
      gl_FragColor=vec4(atmosphere(lid,d),1.);
      #include <colorspace_fragment>
      return;
    }
    if(coord.x>3.){
      vec3 light=citySign(coord,V,N);
      float fade=smoothstep(lodDistance-93.,lodDistance-10.,d);
      gl_FragColor=vec4(atmosphere(mix(light,vec3(.032,.044,.059),fade),d),1.);
      #include <colorspace_fragment>
      return;
    }
    vec2 px=vec2(coord.x,1.-coord.y)*2048.;
    bool hotel=coord.x>2.,streetEdge=coord.x>1.;
    // Keep projecting concrete, sill edges and condensers continuous. Only
    // the view through each pane changes. Original gradients keep mip levels
    // stable at the boundaries of two unrelated rooms and on long approaches.
    bool upper=px.y<832.&&px.x<832.;
    vec2 rooms=coord,cell=vec2(0.),suite=vec2(.5),moduleUV=vec2(0.);
    vec2 tenant=vec2(.5),roomSize=vec2(1.),start=vec2(.5),metrics=vec2(1.);
    float storey=1.,glassMask=0.,valance=0.,occupied=0.,warm=0.,coating=0.,business=0.,finishId=0.;
    vec2 ux=dFdx(coord),uy=dFdy(coord);
    if(upper){
      // Nearby pixels can be millimetres apart over kilometre-scale world
      // coordinates. Use the exact facade axis before projecting reflections.
      vec2 axis=lotAxis;
      if(abs(dot(N.xz,axis))<.707)axis=vec2(-axis.y,axis.x);
      N=vec3(axis.x,0.,axis.y)*sign(dot(N.xz,axis));
      vec2 page=floor(px/vec2(416.,208.));
      vec2 grid=vec2(bay.x,4.);
      vec2 pattern=(px-page*vec2(416.,208.)-2.)*grid/vec2(412.,204.);
      vec2 address=floor(pattern);
      vec2 f=fract(pattern);moduleUV=f;
      cell=(f-vec2(.5,bay.z))/vec2(bay.y,bay.w-bay.z)+vec2(.5,0.);
      vec2 mask=min(cell,1.-cell);
      float margin=min(mask.x,mask.y);
      glassMask=smoothstep(-.008,.034,margin);
      // Keep a continuous address across mirrored pieces of a wall. A
      // single tenant can occupy several bays, even across an atlas seam.
      float paneX=mix(address.x,grid.x-1.-address.x,mod(suiteSeed.z,2.));
      float lane=paneX+floor(suiteSeed.z*.5)*grid.x;
      float floorId=suiteSeed.y-address.y;
      float building=suiteSeed.x;
      vec2 level=hash2(vec2(building*.031,floorId+20.47));
      storey=floorId;
      float style=page.x+page.y*2.;
      float privateRoom=step(5.5,style)+float(style==2.);
      business=1.-privateRoom;
      finishId=mod(building,7.);
      float size=mix(2.+floor(3.*level.x),1.,privateRoom);
      vec2 lease=hash2(vec2(floor((lane+level.y*size)/size)+building*.087,floorId));
      tenant=lease;
      suite=hash2(vec2(lane+building*.731,floorId+building*.0123));
      metrics=pitch;
      float col=mod(lane+floor(level.y*size),size);
      float frac=mix(f.x,1.-f.x,mod(suiteSeed.z,2.));
      float top=max(.02,bay.z-.064);
      start=metrics*vec2(col+frac,f.y-top);
      roomSize=metrics*vec2(size,.995-top);
      float late=smoothstep(21.,27.,hour<8.?hour+24.:hour);
      // An occupied floor has a recognizable colour temperature and
      // opening hours. Cleaning shifts leave a small minority on overnight.
      float staff=mix(level.x*.59+lease.x*.41,lease.x,privateRoom);
      float threshold=mix(.514+.18*late,.47+.27*late,privateRoom);
      occupied=smoothstep(threshold-.071,threshold+.029,staff+suite.y*.09);
      warm=mix(lease.y*.31+level.y*.69,.72+.28*lease.y,privateRoom);
      coating=fract(building*.438632);
      if(margin>0.){
        vec2 unit=floor(vec2(fract(address.x/grid.x+level.x),suite.y)*grid);
        // In the office plates select the actually furnished photos,
        // keeping the exterior mullions, ledges and returns continuous.
        if(privateRoom<.5&&staff+suite.y*.09>.43){
          int choice=int(min(3.,floor(fract(suite.y+lane*.364)*4.)));
          vec4 offices=style==0.?vec4(3.,10.,19.,22.):
            style==1.?vec4(2.,4.,11.,18.):style==3.?vec4(1.,4.,6.,16.):
            style==4.?vec4(1.,4.,6.,10.):vec4(1.,4.,6.,7.);
          float index=offices[choice];
          unit=vec2(mod(index,grid.x),floor(index/grid.x));
        }else if(style==4.){
          // Unlit offices avoid baked-in neon from the source sheet.
          float index=suite.y<.36?7.:suite.y<.72?4.:8.;
          unit=vec2(mod(index,3.),floor(index/3.));
        }
        if(style==2.)unit.x=mod(unit.x,2.)+floor(address.x*.5)*2.;
        vec2 shift=(unit-address)*vec2(412.,204.)/grid;
        float slant=dot(V.xz,vec2(N.z,-N.x))*sign(ux.x);
        vec2 offset=vec2(-slant,V.y)*vec2(.046,.054)*(1.-smoothstep(22.,64.,d));
        if(style==7.)offset=vec2(0.);
        shift+=offset*min(1.,margin*9.)*vec2(412.,204.)/grid;
        rooms+=shift*vec2(1.,-1.)/2048.;
        if(privateRoom<.5){
          float drop=step(.64,lease.y*.47+.53*suite.x)*(.21+.66*lease.x);
          valance=1.-smoothstep(drop-.019,drop+.006,cell.y);
        }
      }
    }
    vec4 detail=hotel?texture2D(hotelAtlas,coord-vec2(2.,0.)):streetEdge?texture2D(edgeAtlas,coord-vec2(1.,0.)):textureGrad(atlas,rooms,ux,uy);
    vec3 base=detail.rgb*tint;
    bool painted=wp.y<.033;
    if(mirrorPass==1.&&wp.y<.13)discard;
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
    lighting+=day*((.48+.87*sky)*vec3(.79,.94,1.16)*(1.-.14*overcast)+lambert*(3.31-1.78*wet)*(1.-.84*overcast)*solarColor*vec3(1.,.875,.695));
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
      vec3 outside=mix(haze*.27,skyInGlass(ray,skyUV,2.1),smoothstep(-.05,.44,ray.y));
      c=base*(.62+.29*lobby)*(1.-day*.49)+base*base*(1.6+.9*lobby)*(1.-.94*day);
      c+=glazing(N,V,d,.74)*(.195+.31*fresnel)+day*outside*(.24+.38*fresnel)*(.65+.35*shadowing);
      c*=1.-.53*fresnel;
    }else if(streetEdge&&!(px.y>1536.&&px.x>3072.)){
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
      vec3 tirePath=wheelPathsAt(uv,d);
      float polish=tirePath.r+.28*tirePath.g;
      wear*=1.-.43*polish;
      if(chips+.051*track<.027+.031*polish)discard;
      float rubbed=smoothstep(.025,.131,.57*chips+.43*track);
      c=base*(.17+.65*wear)*(.29+lighting*.72)*shadowing*(.52+.56*rubbed);
      c+=reflection(wp,n*vec2(.021,.052),.005)*wet*.24;
    }else if(streetEdge&&px.x>3752.&&px.y>1792.){
      c=base*(.39+.32*lighting+.37*day)*(.75+.25*shadowing);
    }else if(px.x>1024.&&px.y>1024.){
      if(px.x>1758.&&px.y>1792.){
        // Printed menus are lit by the ceiling. Street signs have backlights.
        float signBox=1.-step(1969.,px.y);
        c=base*(.76+.14*lighting+(.68+.73*signBox)*smoothstep(.13,.84,high))*(1.-.41*day);
        c+=base*base*signBox*(1.19-.99*day);
      }else{
        float shelf=.57+.43*smoothstep(.09,.72,wp.y);
        c=base*(.89+.17*lighting+1.27*smoothstep(.1,.84,high))*(1.-.42*day)+.64*base*base*(1.-day);
        c*=shelf;
      }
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
      float porch=step(624.,px.y)*step(416.,px.x);
      float spec=pow(clamp(1.-abs(dot(N,V)),0.,1.),3.);
      float curtain=smoothstep(.82,.968,bay.y);
      vec3 masonry=base*(.14+.87*lighting)*variation*mix(1.,shadowing,.79);
      // Individual stone and enamel panels meet at the window grid. The
      // narrow joints lose contrast smoothly once they are subpixel.
      float close=1.-smoothstep(25.,86.,d);
      float sheet=finishId==1.||finishId==4.?1.:0.;
      float pale=finishId==0.||finishId==2.?1.:0.;
      float ceramic=max(sheet,pale)*business;
      if(ceramic>.5){
        vec3 pigment=finishId==1.?vec3(.369,.209,.133):finishId==4.?vec3(.204,.141,.091):
          finishId==0.?vec3(.457,.421,.353):vec3(.273,.302,.312);
        float joint=min(min(moduleUV.x,1.-moduleUV.x),min(moduleUV.y,1.-moduleUV.y));
        float seam=.54+.46*smoothstep(.001,.012,joint);
        float mottle=clamp(.62+.89*high+.17*micro+.099*suite.x,.49,1.17);
        vec3 panel=pigment*mottle*(.048+.67*lighting)*(.84+.16*sky)*mix(1.,shadowing,.86);
        panel*=mix(1.,seam,.22+.78*close);
        masonry=mix(masonry,panel,.67+.16*sheet);
      }
      float rim=min(min(cell.x,1.-cell.x),cell.y*.76);
      float inset=.43+.57*smoothstep(.009,.107,rim);
      float thread=.8+.2*cos(151.*cell.y)*(1.-smoothstep(.001,.018,fwidth(cell.y)));
      vec3 lightColour=mix(vec3(.71,.874,1.13),vec3(1.23,.92,.621),smoothstep(.21,.8,warm));
      vec3 room=mix(base,vec3(dot(base,vec3(.39,.43,.18))),.47)*lightColour;
      float lamps=smoothstep(.026,.225,high);
      // Ceiling panels, blind fabric and the deeper desks have distinct
      // luminance. The mullions remain dark when the office is occupied.
      vec3 blind=mix(vec3(.051,.065,.083),vec3(.17,.153,.13),warm)*thread;
      room*=.095+.37*day+occupied*(.83+lamps*2.33+.86*suite.x);
      room=mix(room,blind*(.11+day*.72+1.12*occupied),valance*.84);
      room*=mix(1.22,.45,day)*mix(1.,inset,close);
      // Interior ceiling strips move behind the fixed mullions when seen
      // obliquely. Only unobstructed occupied office bays catch this light.
      if(business>.5&&occupied>.17&&d<97.){
        float ceilingY=.143+.209*suite.y+.185*V.y;
        float fall=abs(cell.y-ceilingY);
        float ends=abs(cell.x-.5+.086*dot(V.xz,vec2(N.z,-N.x)));
        float strip=(1.-smoothstep(.009,.023,fall))*(1.-smoothstep(.116,.157,ends));
        strip*=smoothstep(.55,.67,suite.x)*occupied*(1.-valance)*inset*(1.-smoothstep(52.,97.,d));
        room+=lightColour*strip*(.84-.57*day);
      }
      float facing=clamp(dot(V,N),0.,1.);
      float range=lodDistance<224.?53.:lodDistance<300.?88.:119.;
      float resolved=roomDepth*step(.1,pitch.x)*(1.-porch)*(1.-smoothstep(range*.55,range,d));
      resolved*=smoothstep(.115,.41,facing);
      if(resolved>0.&&glassMask>0.&&mirrorPass<.5){
        float pixel=clamp(.5*(length(wallDx)+length(wallDy)),.002,.34);
        vec3 ray=vec3(-dot(V.xz,vec2(N.z,-N.x)),V.y,facing);
        vec3 inside=insideSuite(start,roomSize,ray,pixel,tenant,storey,business,lightColour,occupied);
        vec3 drape=blind*(.092+.54*day+1.05*occupied);
        float hem=1.-.48*roomBar(valance-.5,.28,.24);
        inside=mix(inside,drape*hem,.93*valance);
        room=mix(room,inside*inset,resolved);
      }else resolved=0.;
      vec3 view=mix(room,base*(.21+1.64*occupied+.52*day),porch);
      // Some facades have silver low-E glass, others bronze or sea green.
      // Small changes to each pane normal break up continuous reflections.
      vec3 coat=coating<.24?vec3(.51,1.01,.94):coating<.46?vec3(1.02,.852,.721):
        coating<.76?vec3(.62,.827,1.17):vec3(.93,.988,1.05);
      vec3 ray=reflect(-V,N);
      vec2 bow=(suite-.5)*.012+sin(6.283185*cell)*vec2(.0048,.0031);
      ray=normalize(ray+vec3(N.z*bow.x,bow.y,-N.x*bow.x)*(.42+.58*business));
      vec4 across=vec4(0.);
      if(windowCount>0&&d<139.&&mirrorPass<.5&&porch<.5){
        across=opposite(wp,ray,d);
        across.a*=1.-smoothstep(89.,139.,d);
      }
      if(day>.005){
        vec2 jitter=bow*.08;
        float angle=(atan(ray.z,ray.x)-atan(solarAxis.z,solarAxis.x))/6.283185;
        vec2 uv=vec2(angle+.638,.501+asin(clamp(ray.y,0.,1.))/3.14159)+jitter;
        vec3 outside=skyInGlass(ray,uv,1.94);
        float viewSky=smoothstep(-.04,.464,ray.y)*(.22+.78*sky);
        float shadow=mix(.55,1.,smoothstep(.0,.15,cell.y));
        vec3 fill=mix(haze*vec3(.113,.165,.184),outside*coat,viewSky);
        vec3 backing=finishId==3.?vec3(.44,.874,.831):
          finishId==5.?vec3(.471,.699,.939):finishId==6.?vec3(.986,.799,.61):vec3(.839,.903,.965);
        // The reflected wall replaces the sky even where the street probe
        // cannot see it. Keep a little transmission through the glass.
        fill=mix(fill,across.rgb*coat,.93*across.a);
        float pane=.88+.164*suite.x+.046*staining;
        // Spandrel glass behind the floor slab is darker and more diffuse
        // than a clear window but carries the same continuous skyline.
        vec3 skyGlass=day*fill*mix(vec3(1.),backing,business*.77)*pane;
        view+=skyGlass*(.43+.39*curtain+.51*spec+.17*business)*mix(shadow,1.,.47*curtain)*(.64+.36*inset)*(1.-.83*porch);
        float spandrel=business*(1.-ceramic)*(.37+.41*curtain);
        masonry+=skyGlass*spandrel*(.293+.258*spec);
        float sunSpot=max(dot(ray,solarAxis)+jitter.x*.073,0.);
        float gleam=(1.-across.a)*pow(min(1.,sunSpot),785.)*shadowing*(1.-wet*.79)*(1.-.94*overcast);
        view+=solarColor*gleam*day*(.66+1.22*business);
        masonry+=solarColor*gleam*day*.123*spandrel;
      }
      float darkOffice=(1.-day)*(.26+.56*curtain+.36*spec)*(1.-.58*occupied);
      view+=across.rgb*coat*across.a*darkOffice;
      view+=spec*vec3(.017,.039,.056)*(sky+.26);
      // Recesses catch a sliver of ceiling light on the cill beneath an
      // occupied room. Keep this attached to the unit across every view.
      float spillY=max(0.,cell.y-1.);
      masonry+=lightColour*(1.-day)*occupied*(.018+.032*lamps)*(1.-smoothstep(.0,.143,spillY))*step(1.,cell.y)*inset;
      view+=glazing(N,V,d,.58+micro*1.2)*(.24+.29*spec+.36*day)*(1.-.57*lamps*occupied)*(1.-.82*porch);
      if(resolved>.0){
        // Narrow glazing bars stay in front of both the room and reflection.
        float divisions=clamp(floor(metrics.x*bay.y*.73+.73),1.,4.);
        float seam=abs(fract(cell.x*divisions+.5)-.5)*metrics.x*bay.y/divisions;
        float frame=min(seam,min(cell.y,1.-cell.y)*metrics.y*(bay.w-bay.z));
        float aa=clamp(length(vec2(wallDx.y,wallDy.y))*.58,.005,.13);
        float rail=roomBar(frame,.026,aa);
        float bead=roomBar(frame-.028,.008,aa);
        float dim=1.-smoothstep(.02,.117,aa);
        vec3 metal=vec3(.018,.024,.031)*(.163+.61*day)+vec3(.029,.035,.038)*bead*(.37+day);
        view=mix(view,metal,rail*resolved*dim*.96);
      }
      c=mix(masonry,view,glassMask);
    }else if(px.y>1505.&&px.y<1636.&&px.x>256.&&px.x<512.){
      c=base*(.26+.46*day+smoothstep(.04,.66,high)*(1.62-.51*day));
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
      result=mix(result,highRise(wp,normal,d,atlas),smoothstep(lodDistance-79.,lodDistance,d)*smoothstep(.14,3.,wp.y));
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
  // Separate the slow variations of the road bed from millimetre-scale
  // grain. The grain changes the reflection, never the water level.
  float roadBed(vec2 p){
    vec2 i=floor(p),w=fract(p);
    w=w*w*(3.-2.*w);
    return mix(mix(hash2(i).x,hash2(i+vec2(1.,0.)).x,w.x),
               mix(hash2(i+vec2(0.,1.)).x,hash2(i+1.).x,w.x),w.y);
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
    vec3 tracks=kind==0.&&court<.01?wheelPathsAt(p,d):vec3(0.);
    // Use a second intact section of the scan at the long fracture. Choose
    // where to retain the fissure at metre scales, keeping the fine aggregate.
    vec2 st=p/6.2;
    vec2 other=st+vec2(.344,.297);
    vec2 stoneUV=fract(st);
    float crack=1.-smoothstep(.011,.074,abs(stoneUV.x-.126));
    float fissure=1.-smoothstep(.008,.036,abs(stoneUV.x-.768));
    float sectionAge=roadBed(mat2(.37,.22,-.22,.37)*p);
    float mixScan=clamp(crack+.85*fissure,0.,1.);
    float relief=smoothstep(.47,.93,sectionAge);
    vec3 ard=texture2D(asphaltARD,st).rgb;
    vec2 grain=texture2D(normalField,st).rg-.5;
    vec2 bumps=texture2D(normalField,p/21.9).rg-.5;
    float field=textureLod(asphalt,p/32.,4.65).r;
    float mottling=textureLod(asphalt,p/11.+.26,3.73).r;
    float age=smoothstep(.064,.127,mottling+.02*(field-.1));
    mixScan*=.97-.62*relief;
    vec3 coarse=texture2D(asphalt,st).rgb;
    if(kind==0.){
      coarse=mix(coarse,texture2D(asphalt,other).rgb,mixScan);
      ard=mix(ard,texture2D(asphaltARD,other).rgb,mixScan);
      grain=mix(grain,texture2D(normalField,other).rg-.5,mixScan);
    }
    float polished=tracks.r*(.65+.39*age);
    float rubber=tracks.g*(.89+.61*clamp(1.-age,0.,1.));
    float shoulder=tracks.b*(.62+.35*age);
    float gutter=1.-smoothstep(.006,.187,abs(plot.r-.469));
    // Fast traffic displaces water. Rain fills the wheel ruts beside the
    // polished track and collects along repairs and raised paint.
    float basin=.091+.35*(field-.093)+.13*(mottling-.093)+.052*(sectionAge-.5)+.016*gutter+.007*shoulder;
    basin+=.017*tracks.r*(.62-tracks.r)*3.2-.009*polished;
    float poolMask=smoothstep(.094,.136,basin+.086*(wet-.79)+.004*(.51-ard.b));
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
    float filmRough=mix(dryRough*(1.-.4*polished),.06,poolMask*wet);
    float varnish=mix(.08,.66+.34*poolMask,wet);
    float grazing=pow(1.-clamp(abs(V.y),0.,1.),3.7);
    vec3 base=coarse*clamp(ard.r*1.42,.33,1.18);
    base*=1.-.185*polished-.25*rubber-.122*shoulder;
    varnish*=1.-.22*polished+.19*shoulder;
    vec3 light=(.132+.39*L.a)*vec3(.44,.62,.94)+L.rgb*(.91-.857*day);
    // Separate skylight from the direct beam. A tower blocking the sun
    // leaves cool light from the strip of open sky and reflected buildings.
    vec3 skylight=day*(.72+1.53*L.a)*vec3(.65,.838,1.17);
    vec3 beam=day*vec3(1.,.882,.727)*solarColor*(3.01-1.77*wet)*(1.-.84*overcast);
    vec3 carLight=headlights(wp);
    light+=carLight*(1.-.83*day)+emergency(wp);
    float sh=shadeAt(wp,vec3(0.,1.,0.));
    float cover=clamp((1.-sh)/max(.02,solarWeight),0.,1.)*smoothstep(.001,.14,solarWeight);
    float indirect=1.-cover*(.40-.26*overcast);
    float bounce=1.-cover*(.26-.14*wet);
    vec2 n=grain*mix(.109,.012,poolMask)*(1.-.32*polished)+bumps*.021;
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
    if(kind==0.)spec*=(1.16-.45*filmRough)*(1.-.33*day*wet);
    // The measured normal field modulates the direct beam independently
    // of sky illumination. Fade fine relief toward the pixel footprint.
    vec3 microN=normalize(vec3(-n.x*4.5,1.,n.y*4.5));
    float cosine=mix(max(0.,solarAxis.y),max(0.,dot(microN,solarAxis)),.76*(1.-smoothstep(5.,29.,d)));
    light=light*sh+skylight*indirect+beam*cosine*(1.-cover);
    vec3 diffuse=base*(.39+.54*mottling)*light*(1.-.44*poolMask*wet);
    // Between streetlights the soaked stone reads darker than dry paving.
    if(kind==0.&&court<=.01)diffuse*=vec3(.46,.50,.551)*(1.-gutter*.23);
    diffuse*=contact;
    vec3 c=diffuse+.005*L.rgb*wet*sh+reflected*spec*mix(.28+sh*.72,bounce,day);
    c+=carLight*(.006+.007*wet)*(1.-.86*day);
    if(kind<1.1&&d<58.&&occluders>.001){
      float alpha=mix(.31+.22*filmRough,.055+.089*filmRough,wet);
      vec3 lights=lampSpec(lampA,V,microN,wp,alpha)+lampSpec(lampB,V,microN,wp,alpha);
      vec3 sunGlint=solarColor*vec3(1.,.886,.739)*lobe(microN,V,solarAxis,alpha);
      vec3 sparkle=lights*(1.-day)*1.16*sh+sunGlint*day*(2.41-.91*wet)*(1.-.961*overcast)*(1.-cover);
      c+=min(vec3(4.5),sparkle)*(.48+.75*wet)*(1.-smoothstep(26.,58.,d));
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
    vertexShader:vertex,fragmentShader:kind===2?common+parkFloor:deckFS,side:T.DoubleSide});
  return {facade,ground,uniforms};
}
