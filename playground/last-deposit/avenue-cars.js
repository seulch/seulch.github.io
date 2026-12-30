// Two batches for the whole avenue, including the opposing lanes. Body
// dimensions and paint come from the fleet. The additive pass carries
// both the lamp apertures and the rain streaks cast by the same bulbs.
import {dimensions} from './collision.js';
import {vehicleRange} from './traffic.js';

const {sin,cos,min,max,hypot}=Math;
const capacity=242;
function base(T,lamps){
  const g=new T.InstancedBufferGeometry(),coords=[],mats=[],indices=[];
  function panel(a,b,c,d,mat){
    const n=coords.length/3;
    coords.push(...a,...b,...c,...d);
    mats.push(mat,mat,mat,mat);indices.push(n,n+1,n+2,n,n+2,n+3);
  }
  if(lamps){
    // Local x and y are distances from a lamp centre and z selects the
    // housing. A second card lies flat on the road under the reflected ray.
    for(const end of [-1,1])for(const side of [-1,1])for(const deck of [0,1]){
      const id=end*(1.5+.5*side);
      panel([-1,-1,id],[1,-1,id],[1,1,id],[-1,1,id],deck);
    }
  }else{
    // Cross sections of the stamping from rear valance to nose. The top
    // line bends to the individual roof height and length in the shader.
    const stations=[[-1,.76,.89],[-.93,.861,.991],[-.72,.915,1],[-.34,1.41,.812],
      [.16,1.408,.81],[.58,.886,.982],[.93,.78,.96],[1,.624,.899]];
    for(const s of [-1,1]){
      let prev;
      for(const [z,h,w] of stations){
        const row=[[0,h+.042,z],[s*w,h,z],[s*(.993-.11*z**8),min(h-.055,.809),z],[s*w*.98,.185,z]];
        if(prev){
          panel(prev[0],prev[1],row[1],row[0],z===-.34||z===.58?1:0);
          panel(prev[1],prev[2],row[2],row[1],z>=-.34&&z<=.58?1:0);
          panel(prev[2],prev[3],row[3],row[2],0);
        }
        prev=row;
      }
      for(const z of [-.603,.63]){
        const x=s*1.002;
        panel([x,.01,z-.134],[x,.49,z-.134],[x,.49,z+.134],[x,.01,z+.134],2);
        panel([s*.65,.028,z-.126],[x,.01,z-.126],[x,.01,z+.126],[s*.65,.028,z+.126],2);
      }
      const y=s<0?.76:.624;
      panel([-.903,.17,s],[.903,.17,s],[.899,y,s],[-.899,y,s],0);
      panel([-.64,.203,s*1.003],[.64,.203,s*1.003],[.64,.453,s*1.003],[-.64,.453,s*1.003],2);
      panel([-.22,.38,s*1.006],[.22,.38,s*1.006],[.22,.501,s*1.006],[-.22,.501,s*1.006],3);
    }
    panel([-.94,.022,-.978],[.94,.022,-.978],[.94,.022,.978],[-.94,.022,.978],4);
    panel([-.26,1.44,-.162],[.26,1.44,-.162],[.226,1.62,-.162],[-.226,1.62,-.162],5);
  }
  g.setIndex(indices);
  g.setAttribute('position',new T.Float32BufferAttribute(coords,3));
  g.setAttribute('part',new T.Float32BufferAttribute(mats,1));
  for(const name of ['axle','shape','finish',...(lamps?['power']:[])]){
    g.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage));
  }
  return g;
}

const common=`
  attribute vec4 axle,shape,finish;
  attribute float part;
  uniform float day,wet;
  uniform vec3 haze,solarAxis,solarColor;
  varying vec3 shade;
  varying float fade;
  vec2 orient(vec2 p){return axle.xy+vec2(axle.w,-axle.z)*p.x+axle.zw*p.y;}
  float visibility(float d){
    return exp(-(mix(.000011,.000022,wet)*min(268.,d)+.00074+.00032*wet)*d*(1.-(.708-.194*wet)*day));
  }
`;
const bodyVS=common+`
  uniform sampler2D lightField;
  void main(){
    vec3 local=position;
    if(part>4.5&&shape.w<.5){gl_Position=vec4(2.,2.,2.,1.);return;}
    if(local.y>1.){
      local.y+=shape.z-1.445;
      if(local.z<-.25)local.z-=min(.46,max(0.,shape.z-1.48)*1.01);
    }
    local.xz*=shape.xy;
    vec2 p=orient(local.xz);
    vec3 world=vec3(p.x,local.y+.012,p.y);
    float d=length(world-cameraPosition);
    vec2 uv=(axle.xy+vec2(2260.,1760.))/vec2(4860.,3330.);
    vec4 L=texture2D(lightField,vec2(uv.x,1.-uv.y));
    float sky=smoothstep(.12,.95,L.a);
    vec3 light=vec3(.132,.204,.28)+L.rgb*L.rgb*(2.3-2.15*day)+day*(.57+1.78*sky)*vec3(.75,.893,1.13);
    float crown=smoothstep(.35,1.4,local.y);
    vec3 col=finish.rgb*light*(.23+.77*crown)+haze*(.014+.147*crown);
    if(part>.5)col=part<1.5?haze*(.042+.266*crown)+vec3(.007,.016,.027):part<2.5?vec3(.009):part<3.5?vec3(.076+.31*day):part<4.5?vec3(.006):vec3(1.6,.82,.23);
    shade=mix(haze,col,visibility(d));fade=abs(finish.w);
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
  }`;

const lampVS=common+`
  attribute vec4 power;
  varying vec2 st,road;
  varying float reflected;
  void main(){
    bool front=position.z>0.,right=abs(position.z)>1.5;
    float side=right?1.:-1.,end=front?1.:-1.;
    vec2 pos=orient(vec2(side*shape.x*.665,end*(shape.y+.061)));
    vec2 ray=cameraPosition.xz-pos;
    float d=max(.1,length(ray));
    vec2 dir=ray/d;
    float aim=dot(dir,axle.zw)*end;
    float level=front?(right?power.y:power.x):(right?power.z:power.w);
    reflected=part;st=position.xy;
    float angle=smoothstep(.015,.78,aim);
    float fog=visibility(d);
    float rain=wet*(1.-.78*day);
    float coverage=abs(finish.w);
    if(aim<=.015||level<.01||coverage<.003||d<8.||part>.5&&(wet<.14||d<19.||cameraPosition.y<=.21)){
      gl_Position=vec4(2.,2.,2.,1.);return;
    }
    float h=front?.641:.705;
    float strength=front?1.:finish.w<0.?1.83:.64;
    vec3 tone=front?mix(vec3(1.,.805,.599),vec3(.677,.832,1.),shape.w<.5?.87:.38):vec3(1.,.032,.012);
    shade=tone*(strength*level*coverage*angle);
    fade=fog;
    if(part<.5){
      // The angular size of the bare bulb bottoms out at the diffraction
      // limit. Its energy still falls as it recedes into the city haze.
      vec4 v=viewMatrix*vec4(pos.x,h,pos.y,1.);
      float radius=.316+min(d,240.)*.0056;
      v.xy+=st*radius*vec2(1.14,.83);
      shade*=mix(1.,.12,day)*(.39+1.36*smoothstep(18.,47.,d))*(1.+.27*rain);
      shade*=.61+.39*pow(aim,7.);
      gl_Position=projectionMatrix*v;
      road=vec2(0.);
    }else{
      // Intersect the ray from the reflected lamp to the eye with the
      // road, then integrate over a longer footprint at grazing incidence.
      float t=h/(cameraPosition.y+h);
      vec2 peak=mix(pos,cameraPosition.xz,t);
      float width=min(2.,.633+d*.0057);
      float extent=min(35.,1.7+d*.135);
      road=peak+vec2(dir.y,-dir.x)*st.x*width+dir*st.y*extent;
      gl_Position=projectionMatrix*viewMatrix*vec4(road.x,.026,road.y,1.);
      shade*=rain*wet*(1.-.71*day)*smoothstep(19.,51.,d);
    }
  }`;

const lampFS=`
  uniform sampler2D normalField,asphaltARD;
  varying vec3 shade;
  varying float fade,reflected;
  varying vec2 road,st;
  void main(){
    float emit;
    if(reflected>.5){
      vec2 grain=texture2D(normalField,road*.42).rg-.5;
      vec2 ripples=texture2D(normalField,road*.093).rg-.5;
      vec2 q=st+grain*vec2(.68,.88)+ripples*.37;
      float rock=texture2D(asphaltARD,road*.29).r;
      float r=dot(q,q*vec2(1.33,.84));
      emit=(.27+.58*rock)*exp(-6.5*r)*(.65+.35*fade)*fade;
      emit*=1.-smoothstep(.62,1.,max(abs(st.x),abs(st.y)));
    }else{
      float r=dot(st,st);
      emit=(5.84*exp(-71.*r)+.606*exp(-12.*r)+.042*exp(-3.3*r))*fade;
    }
    gl_FragColor=vec4(shade*emit,1.);
  }`;

export function avenueCars(T,parent,u){
  function mesh(name,lights,vertexShader,fragmentShader){
    const geometry=base(T,lights),material=new T.ShaderMaterial({
      uniforms:u,vertexShader,fragmentShader,side:T.DoubleSide,forceSinglePass:true,
      transparent:lights,blending:lights?T.AdditiveBlending:T.NoBlending,
      depthWrite:!lights,polygonOffset:lights,polygonOffsetFactor:lights?-.16:0,polygonOffsetUnits:lights?-1:0
    });
    const object=new T.Mesh(geometry,material);
    object.name=name;object.frustumCulled=false;object.visible=false;parent.add(object);
    return object;
  }
  const bodyMesh=mesh('Avenue traffic',false,bodyVS,`
    varying vec3 shade;
    varying float fade;
    void main(){
      if(fade<.999&&fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>fade)discard;
      gl_FragColor=vec4(shade,1.);
    }`);
  const lampMesh=mesh('Traffic lights on wet asphalt',true,lampVS,lampFS);
  const full=new T.Vector4(1,1,1,1);
  function add(g,n,source,x,z,yaw,fade,brake,bulbs){
    const {type,model}=source,{W,L,roof}=dimensions(type);
    const attrs=g.attributes,col=model.userData.finish.paint;
    const taxi=type==='taxi';
    attrs.axle.setXYZW(n,x,z,sin(yaw),cos(yaw));
    attrs.shape.setXYZW(n,W,L,model.userData.roof||roof,taxi?1:0);
    attrs.finish.setXYZW(n,col.r,col.g,col.b,brake?-fade:fade);
    if(bulbs)attrs.power.setXYZW(n,bulbs.x,bulbs.y,bulbs.z,bulbs.w);
  }
  function flush(g,n){
    g.instanceCount=n;
    for(const name of ['axle','shape','finish','power'])if(g.attributes[name])g.attributes[name].needsUpdate=true;
  }
  const fleet=bodyMesh.geometry,lamps=lampMesh.geometry;
  return (life,quality)=>{
    const stream=life.distant,p=life.p,inner=vehicleRange[quality];
    let bodies=0,lights=0;
    for(const car of life.cars){
      if(!car.active||car===p.car||car.task==='parked'||car.foot)continue;
      const d=hypot(car.x-p.x,car.z-p.z);
      if(d<10||d>inner+34)continue;
      const fade=min(1,(inner+34-d)/16);
      if(d>=inner)add(fleet,bodies++,car,car.x,car.z,car.yaw,fade,car.brake);
      add(lamps,lights++,car,car.x,car.z,car.yaw,fade*min(1,(d-10)/18),car.brake,car.model.userData.bulbs);
    }
    const t=stream.blend;
    for(const q of stream.cars){
      const x=q.oldX+(q.x-q.oldX)*t,z=q.oldZ+(q.z-q.oldZ)*t,d=hypot(x-p.x,z-p.z);
      const fade=min(1,q.age*1.82,(d-inner+25)/24,(stream.radius-d)/58);
      if(fade<=0||lights>=capacity)continue;
      add(fleet,bodies++,q.source,x,z,q.yaw,fade,q.brake);
      add(lamps,lights++,q.source,x,z,q.yaw,fade,q.brake,full);
    }
    flush(fleet,bodies);flush(lamps,lights);
    bodyMesh.visible=bodies>0;lampMesh.visible=lights>0;
  };
}
