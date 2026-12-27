import {dippedLight} from './beam-field.js';

// One reduced-resolution transport pass. RGB is radiance that reaches the
// eye by scattering or a short bounce, A is local ambient visibility.
// Everything comes from this frame's geometry, so moving cars leave no trail.
export const incidentLight=`
  varying vec2 tex;
  uniform sampler2D src,depthImage;
  uniform vec2 pixel,invProj;
  uniform mat4 eye,nearVP,farVP;
  uniform highp sampler2DShadow nearDepth,farDepth;
  uniform vec3 solarAxis,solarColor;
  uniform vec4 lampA,lampB;
  uniform float cameraNear,cameraFar,wet,solarWeight,indoor,day;
  uniform int rays;
  ${dippedLight}

  vec3 positionAt(vec2 uv){
    float d=texture2D(depthImage,uv).r;
    float z=(cameraNear*cameraFar)/(cameraFar-d*(cameraFar-cameraNear));
    return vec3((2.*uv-1.)*invProj,-1.)*z;
  }
  vec3 slope(vec3 p,vec2 uv,vec2 stepUV){
    vec3 a=p-positionAt(uv-stepUV),b=positionAt(uv+stepUV)-p;
    return abs(a.z)<abs(b.z)?a:b;
  }
  // Use the less discontinuous derivative on each axis. The silhouette
  // of a nearby head must never share a normal with a window across the road.
  vec4 gather(vec3 p,vec2 uv,float seed){
    if(-p.z>68.)return vec4(0.,0.,0.,1.);
    vec3 dx=slope(p,uv,vec2(pixel.x,0.));
    vec3 dy=slope(p,uv,vec2(0.,pixel.y));
    vec3 n=cross(dx,dy);
    n*=inversesqrt(max(1.e-21,dot(n,n)));
    float R=clamp(.31-.062*p.z,.36,2.13);
    vec2 radius=min(vec2(.16),.51*R/(-p.z*invProj));
    float a=seed*6.2831853;
    vec2 v=vec2(cos(a),sin(a));
    float sum=0.;
    vec3 incoming=vec3(0.);
    for(int i=0;i<20;i++){
      if(i>=rays)break;
      float k=(float(i)+.51)/float(rays);
      vec2 at=uv+radius*v*(.004+k*k);
      v=mat2(-.737369,.67549,-.67549,-.737369)*v;
      if(min(at.x,at.y)<=.001||max(at.x,at.y)>=.999)continue;
      vec3 ray=positionAt(at)-p;
      float lengthM=max(.00001,length(ray));
      float cosIn=max(0.,dot(ray,n)/lengthM-.082);
      float vis=cosIn*(1.-smoothstep(.08*R,R,lengthM))*smoothstep(.003,.021,lengthM);
      sum+=vis;
      vec3 lit=texture2D(src,at).rgb;
      // Bright signs and sky are bounded so a single sample can never
      // light up a whole kerb. Fold the diffuse lobe into the estimator.
      incoming+=vis*min(lit,vec3(1.85))*smoothstep(.015,.12,lengthM);
    }
    float falloff=(1.-smoothstep(32.,68.,-p.z))/float(rays);
    float ao=exp2(-4.32*sum*falloff);
    vec3 base=min(texture2D(src,uv).rgb,vec3(.86));
    vec3 bounced=incoming*falloff*(.064+.46*sqrt(max(vec3(0.),base)));
    return vec4(bounced,max(.34,ao));
  }

  float sunAt(vec3 world){
    vec3 tc=(nearVP*vec4(world,1.)).xyz;
    bool close=max(abs(tc.x),abs(tc.y))<.997;
    if(!close)tc=(farVP*vec4(world,1.)).xyz;
    if(max(abs(tc.x),max(abs(tc.y),abs(tc.z)))>=.998)return 0.;
    tc=tc*.5+.5;
    return close?texture(nearDepth,tc):texture(farDepth,tc);
  }
  // Integrate sunlit intervals only up to the first surface. The same
  // near and far projections cast the shadows on the actual street.
  vec3 daylight(vec3 ray,float len,float seed){
    float distanceM=min(94.,len);
    float forward=max(0.,dot(ray,solarAxis));
    float grazing=1.-smoothstep(.2,.81,solarAxis.y);
    float energy=(.00026+.00023*wet)*(1.+2.2*grazing)*
                 (1.+pow(forward,8.)*3.08+pow(forward,26.)*3.1);
    float section=distanceM/float(rays);
    vec3 dp=section*ray;
    vec3 p=eye[3].xyz+dp*seed;
    float visible=0.;
    for(int i=0;i<20;i++){
      if(i>=rays)break;
      float density=1.-smoothstep(4.,38.,p.y);
      visible+=sunAt(p)*density;
      p+=dp;
    }
    return solarColor*vec3(1.,.912,.773)*energy*visible*section*solarWeight*(1.-.71*wet);
  }
  float poolAt(vec3 p,vec4 lamp,mat4 vp,highp sampler2DShadow map){
    vec3 d=p-lamp.xyz;
    float r2=dot(d.xz,d.xz);
    if(-d.y<.045||r2>29.||lamp.w==0.)return 0.;
    vec4 clip=vp*vec4(p,1.);
    vec3 at=clip.xyz/max(.00001,clip.w);
    if(max(abs(at.x),max(abs(at.y),abs(at.z)))>.999)return 0.;
    float penumbra=1.-smoothstep(0.,.53+.73*d.y*d.y,r2);
    return abs(lamp.w)*penumbra*texture(map,at*.5+.5)/(1.+.075*dot(d,d));
  }
  vec3 tint(vec4 lamp){
    return lamp.w<0.?vec3(.515,.751,1.):vec3(1.,.562,.231);
  }
  vec3 streetMist(vec3 ray,float len,float seed){
    float section=min(35.,len)/float(rays);
    vec3 dp=section*ray,p=eye[3].xyz+dp*seed;
    float beam=0.,a=0.,b=0.;
    for(int i=0;i<20;i++){
      if(i>=rays)break;
      if(p.y<7.05){
        float path=smoothstep(.38,4.8,section*(float(i)+seed));
        a+=poolAt(p,lampA,nearVP,nearDepth)*path;
        b+=poolAt(p,lampB,farVP,farDepth)*path;
        if(beamPower.w>.01&&p.y<2.25)beam+=lowBeams(p,0.);
      }
      p+=dp;
    }
    float scatter=.45+1.79*pow(max(.0,-dot(beamDirection,ray)),6.);
    vec3 shafts=(tint(lampA)*a+tint(lampB)*b)*.0093;
    vec3 lamps=vec3(.51,.71,1.)*beamPower.w*scatter*beam*.0067;
    return (shafts+lamps)*(.14+.86*wet)*section*(1.-day);
  }
  void main(){
    vec2 uv=(floor(tex/pixel)+.5)*pixel;
    vec3 p=positionAt(uv);
    float seed=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    vec4 light=gather(p,uv,seed);
    if(indoor<.5){
      vec3 ray=mat3(eye)*normalize(p);
      if(solarWeight>.001)light.rgb+=daylight(ray,length(p),seed);
      else light.rgb+=streetMist(ray,length(p),seed);
    }
    gl_FragColor=light;
  }
`;

// Depth-weighted reconstruction keeps the high-contrast edge of an
// occluder sharp even at a small internal lighting resolution.
export const resolveLight=`
  uniform sampler2D irradianceImage;
  uniform vec2 fieldSize;
  vec4 localLight(float z){
    vec2 f=tex*fieldSize-.5,uv=(floor(f)+.5)/fieldSize;
    vec2 t=fract(f);
    vec4 sum=vec4(0.);
    float total=0.;
    for(int i=0;i<4;i++){
      vec2 offset=vec2(float(i&1),float(i>>1));
      vec2 weight=mix(1.-t,t,offset);
      vec2 at=uv+offset/fieldSize;
      float gap=abs(linearZ(at)-z)/(.112+.092*z);
      float w=weight.x*weight.y/(1.+gap*gap);
      sum+=texture2D(irradianceImage,at)*w;
      total+=w;
    }
    return mix(vec4(0.,0.,0.,1.),sum/max(.0001,total),smoothstep(.01,.16,total));
  }`;
