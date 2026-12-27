import * as T from 'three';
import {parkIndex,parkLayout} from './parkways.js';
import {visibilityGLSL} from './street-shadows.js';
import {rng} from './map.js';

const {columns,inner,tile,origin}=parkLayout;
const cells=parkIndex();

// Each park square has a one-texel guard with samples from its actual
// neighbour. Bilinear filtering therefore never crosses an atlas seam.
const lookup=`
  uniform sampler2D parkPlan,parkIndex;
  vec3 parkField(vec2 p){
    vec2 coord=(p-vec2(${origin[0]}.,${origin[1]}.))/${tile}.;
    vec2 cell=round(texelFetch(parkIndex,ivec2(floor(coord)),0).rg*255.);
    vec2 pixel=cell*${inner+2}.+1.+fract(coord)*${inner}.;
    return textureLod(parkPlan,pixel/${columns*(inner+2)}.,0.).rgb;
  }`;

export function meadowMaps(plan,grass,path,normal){
  const parkIndex=new T.DataTexture(cells,256,144,T.RGFormat);
  parkIndex.needsUpdate=true;
  const parkPlan=new T.Texture(plan);
  parkPlan.flipY=false;parkPlan.generateMipmaps=false;
  parkPlan.minFilter=parkPlan.magFilter=T.LinearFilter;
  parkPlan.needsUpdate=true;
  return {parkPlan,parkIndex,meadow:grass,trail:path,meadowNormal:normal};
}

// Slope detail comes from the measured leaf-litter normal. Sample a second
// scale at a different angle so large stretches have no square repeat.
export const parkFloor=lookup+`
  uniform sampler2D meadow,trail,meadowNormal;
  void main(){
    vec2 p=wp.xz;
    float d=distance(wp,cameraPosition);
    vec3 field=parkField(p);
    vec2 small=p*.244;
    vec2 large=mat2(.6,.8,-.8,.6)*p*.139;
    vec3 soil=texture2D(trail,small*.96).rgb;
    vec3 leaf=texture2D(meadow,small).rgb;
    vec3 rough=texture2D(meadow,large).rgb;
    vec2 grain=texture2D(meadowNormal,small).rg-.5;
    float mottling=texture2D(meadow,p*.021).g;
    float grit=clamp((rough.r+.5*soil.g-.28)*1.9,-.36,.29);
    float bare=1.-smoothstep(.436,.582,field.g+grit*.194);
    float floorShade=field.b;
    float roots=smoothstep(.58,.91,floorShade+grit*.23);
    float edge=smoothstep(.03,.34,field.g)*(1.-smoothstep(.34,.74,field.g));
    float lawn=smoothstep(.08,.32,mottling-.09*floorShade);
    float patchiness=smoothstep(.032,.25,mottling+grit*.12-.09*floorShade);
    vec3 turf=mix(leaf,rough,.27)*mix(vec3(.37,.41,.28),vec3(.25,.73,.51),lawn);
    turf*=mix(.56,1.16,patchiness);
    turf=mix(turf,rough*vec3(.67,.49,.28),roots*.95);
    vec3 earth=soil*mix(vec3(1.12,.96,.79),vec3(.81,.66,.51),edge);
    vec3 albedo=mix(turf,earth,bare)*(1.-wet*mix(.27,.46,bare));
    vec4 L=irradiance(p);
    float detail=1.-smoothstep(9.,36.,d);
    vec3 N=normalize(vec3(grain.x,1.,-grain.y)*vec3(.91*detail,1.,.91*detail));
    float shadow=shadeAt(wp,vec3(0.,1.,0.));
    float farShade=smoothstep(10.,35.,d);
    float crown=parkField(p+solarAxis.xz*6.35).b;
    float canopy=1.-floorShade*(.44+.41*farShade);
    canopy*=1.-(.37+.59*max(farShade,1.-occluders))*smoothstep(.16,.56,crown+.18*grit);
    float diffuse=max(0.,dot(N,solarAxis));
    vec3 skylight=vec3(.077,.128,.201)*(.54+.46*L.a)+day*vec3(.54,.62,.81)*(.42+.58*L.a);
    vec3 direct=day*vec3(1.98,1.71,1.24)*diffuse*(1.-.61*wet)+L.rgb*(1.06-.93*day);
    vec3 c=albedo*(skylight+direct*shadow*canopy+headlights(wp)+emergency(wp));
    c*=1.-.41*roots;
    c+=day*wet*bare*shadow*vec3(.028,.04,.057)*smoothstep(.42,.8,1.-normalize(cameraPosition-wp).y);
    gl_FragColor=vec4(atmosphere(c,d),1.);
    #include <colorspace_fragment>
  }`;

// Four curved blades per tuft. They are instanced in a world-locked grid,
// pruned in the vertex shader at park boundaries and along pedestrian paths.
const vertex=lookup+`
  uniform float patchSide,clock,stepSize;
  uniform vec4 head;
  uniform vec4 pressure[5];
  attribute vec3 profile;
  varying vec3 bladeWorld;
  varying vec3 color;
  varying float lightness;
  vec3 tuftHash(vec2 p){
    vec3 v=fract(p.xyx*vec3(.1031,.1379,.1297));
    v+=dot(v,v.yzx+19.19);
    return fract((v.xxy+v.yzz)*v.zyx);
  }
  void main(){
    float id=float(gl_InstanceID);
    vec2 cell=vec2(mod(id,patchSide),floor(id/patchSide))+floor(head.xy/stepSize)-patchSide*.5;
    vec3 random=tuftHash(cell);
    vec2 root=(cell+random.xy)*stepSize;
    vec2 toRoot=root-head.xy;
    float fade=1.-smoothstep(.29,.485,length(toRoot)/(patchSide*stepSize));
    vec3 grove=parkField(root);
    float clear=smoothstep(.51,.62,grove.g+random.x*.052)*smoothstep(.84,.98,grove.r);
    if(fade*clear<.04||grove.b>.9){gl_Position=vec4(3.,0.,0.,1.);return;}
    float height=(.052+.13*random.z)*(.65+.53*grove.b+.42*sin(root.x*1.6+root.y*1.2));
    float angle=6.283185*random.y;
    float co=cos(angle),si=sin(angle);
    vec2 local=mat2(co,si,-si,co)*position.xz;
    float t=position.y;
    float wind=sin(dot(root,vec2(.79,.49))+clock*1.56)+.46*sin(root.x*2.35-clock*2.39);
    vec2 sweep=vec2(0.);
    float bend=0.;
    for(int i=0;i<5;i++){
      vec2 delta=root-pressure[i].xy;
      float q=dot(delta,delta);
      float factor=max(0.,1.-q*pressure[i].z)*pressure[i].w;
      bend=max(bend,factor);
      sweep+=factor*delta*inversesqrt(q+.0002);
    }
    vec2 xz=root+local+height*t*t*(vec2(.168,.047)*wind+.76*sweep);
    float y=.017+t*height*profile.x*clear*fade*(1.-.86*bend);
    bladeWorld=vec3(xz.x,y,xz.y);
    float age=clamp(.62*random.x+.24*profile.y+.17*sin(.79*root.x-1.69*root.y),0.,1.);
    color=mix(vec3(.031,.083,.026),vec3(.143,.162,.048),age)*(.23+.94*t);
    lightness=(1.-.58*grove.b)*(1.-.37*bend)*(.69+.56*random.z);
    gl_Position=projectionMatrix*viewMatrix*vec4(bladeWorld,1.);
  }`;
const fragment=visibilityGLSL+`
  uniform sampler2D lightField;
  uniform vec3 solarAxis;
  uniform float day,wet;
  varying vec3 bladeWorld,color;
  varying float lightness;
  void main(){
    vec2 uv=(bladeWorld.xz+vec2(2260.,1760.))/vec2(4860.,3330.);
    vec4 f=texture2D(lightField,vec2(uv.x,1.-uv.y));
    float shade=shadeAt(bladeWorld,vec3(0.,1.,0.));
    float back=max(0.,dot(normalize(bladeWorld-cameraPosition),solarAxis));
    vec3 sun=day*vec3(1.62,1.47,1.08)*(1.-.67*wet)*(1.+.9*back);
    vec3 direct=sun+f.rgb*f.rgb*(1.08-.94*day);
    vec3 sky=vec3(.066,.112,.181)+day*vec3(.46,.55,.69)*(.59+.41*f.a);
    gl_FragColor=vec4(color*lightness*(sky+direct*shade),1.);
    #include <colorspace_fragment>
  }`;

export function meadow(world,u){
  const geo=new T.InstancedBufferGeometry(),pos=[],shape=[],index=[],rand=rng(19173);
  for(let j=0;j<4;j++){
    const a=j*2.39996,x=Math.cos(a),z=Math.sin(a),h=.59+.57*rand(),tone=rand();
    const width=.006+.006*rand(),length=.054+.061*rand(),root=.016+.042*rand();
    const k=pos.length/3;
    for(const [t,side] of [[0,-1],[0,1],[.61,-1],[.61,1],[1,0]]){
      const v=width*(1.-.54*t)*side,w=root+length*t*t;
      pos.push(x*w-z*v,t,z*w+x*v);shape.push(h,tone,0);
    }
    index.push(k,k+1,k+2,k+2,k+1,k+3,k+2,k+3,k+4);
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('profile',new T.Float32BufferAttribute(shape,3));geo.setIndex(index);
  const pressure=Array.from({length:5},()=>new T.Vector4());
  const stepSize={value:.16},patchSide={value:100};
  const mat=new T.ShaderMaterial({uniforms:{...u,pressure:{value:pressure},patchSide,stepSize},
    side:T.DoubleSide,vertexShader:vertex,fragmentShader:fragment});
  const grass=new T.Mesh(geo,mat);
  grass.name='Wind in park grass';grass.visible=false;grass.frustumCulled=false;
  world.add(grass);
  return (p,tier)=>{
    grass.visible=false;
    const x=Math.floor((p.x-origin[0])/tile),z=Math.floor((p.z-origin[1])/tile);
    for(let i=x-1;i<=x+1;i++)for(let j=z-1;j<=z+1;j++){
      const k=(i+256*j)*2;
      if(cells[k]||cells[k+1])grass.visible=true;
    }
    if(!grass.visible)return;
    patchSide.value=[54,104,144][tier];stepSize.value=[.22,.169,.143][tier];
    geo.instanceCount=patchSide.value**2;
    pressure[0].set(p.x,p.z,4.6,p.car||p.y>.18?0:1.);
    const tread=p.car?.model.userData.tread;
    const sx=Math.sin(p.yaw),sz=Math.cos(p.yaw);
    for(let i=1;i<5;i++){
      if(!tread){pressure[i].w=0;continue;}
      const side=i%2?tread.track:-tread.track,along=i<3?tread.axle:-tread.axle;
      pressure[i].set(p.x+along*sx+side*sz,p.z+along*sz-side*sx,5.7,1.);
    }
  };
}
