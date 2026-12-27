import * as T from 'three';
import {rng} from './map.js';
import {tireMarks} from './vehicles/tire-marks.js';

const {abs,cos,sin,min,max,hypot,floor}=Math;

function batch(world,name,maxCount,names,uniforms,vertexShader,fragmentShader){
  const g=new T.InstancedBufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
  g.setIndex([0,1,2,0,2,3]);
  const fields=names.map(name=>{
    const a=new T.InstancedBufferAttribute(new Float32Array(4*maxCount),4).setUsage(T.DynamicDrawUsage);
    g.setAttribute(name,a);return a;
  });
  const mat=new T.ShaderMaterial({depthWrite:false,transparent:true,uniforms,vertexShader,fragmentShader,
    side:T.DoubleSide,forceSinglePass:true});
  const mesh=new T.Mesh(g,mat);
  mesh.name=name;mesh.frustumCulled=false;mesh.renderOrder=3;mesh.visible=false;
  world.add(mesh);g.instanceCount=0;
  let cursor=0,last=-100,changed=false;
  return {
    fields,
    next(t){
      const i=cursor;
      cursor=(cursor+1)%maxCount;g.instanceCount=min(maxCount,g.instanceCount+1);
      changed=true;last=t;return i;
    },
    flush(t,lifetime){
      if(!lifetime||t<last||t-last>lifetime)cursor=g.instanceCount=0;
      mesh.visible=g.instanceCount>0;
      if(changed)for(const a of fields)a.needsUpdate=true;
      changed=false;
    }
  };
}

// The spray stays in world space after a turn. Dense mist slows rapidly
// while individual drops keep the sideways momentum of a sliding tire.
export function tireSpray(world,lighting){
  const rnd=rng(84734),history=new WeakMap();
  const uniforms={now:{value:0},day:lighting.day,lightField:lighting.lightField,mirrorPass:lighting.mirrorPass};
  const rubber=tireMarks(batch,world,uniforms,rng(34667));
  const spray=batch(world,'Tire mist',1056,['origin','velocity','wash'],uniforms,`
    uniform float now,day,mirrorPass;
    uniform sampler2D lightField;
    attribute vec4 origin,velocity,wash;
    varying vec2 st;
    varying vec4 shade;
    varying float mist,seed;
    void main(){
      float t=now-origin.w;
      mist=step(0.,velocity.w);
      float life=mix(.51,.81,mist);
      if(t<0.||t>=life||mirrorPass>.5){gl_Position=vec4(3.,3.,3.,1.);return;}
      vec3 p=origin.xyz;
      p.xz+=velocity.xz*t/(1.+t*(.44+1.29*mist));
      p.y+=t*(velocity.y-t*mix(5.63,2.72,mist));
      if(p.y<origin.y-.04){gl_Position=vec4(3.,3.,3.,1.);return;}
      vec2 uv=(p.xz+vec2(2260.,1760.))/vec2(4860.,3330.);
      vec3 field=texture2D(lightField,vec2(uv.x,1.-uv.y)).rgb;
      vec3 light=vec3(.19,.234,.293)+field*field*1.8+.47*day;
      light+=vec3(.87,.037,.012)*wash.x*exp(-5.65*t)*(1.-day*.85);
      vec4 v=viewMatrix*vec4(p,1.);
      // Do not stretch a billboard across the lens as the chase camera
      // passes through the wake, particularly at a low viewing angle.
      if(v.z>-.68){gl_Position=vec4(3.,3.,3.,1.);return;}
      float size=abs(velocity.w);
      float fade=1.-t/life;
      seed=wash.y;
      st=position.xy;
      if(mist>.5){
        float r=size*(.5+3.99*t);
        vec2 ext=vec2(r,r*(.7+.2*t));
        vec3 travel=mat3(viewMatrix)*vec3(sin(wash.w),0.,cos(wash.w));
        vec2 axis=travel.xy-v.xy*travel.z/min(-.35,v.z);
        vec2 stretch=axis*dot(position.xy,axis)/max(1.,dot(axis,axis));
        v.xy+=ext*position.xy+stretch*(.073+.44*r)*smoothstep(.37,1.,wash.z);
        v.y+=position.x*r*(seed-.5)*.89;
        fade*=.154*smoothstep(.0,.052,t);
      }else{
        vec3 speed=velocity.xyz;
        speed.y-=11.26*t;
        vec2 axis=(mat3(viewMatrix)*speed).xy;
        float len=length(axis);
        axis=len>.001?axis/len:vec2(0.,1.);
        v.xy+=position.x*vec2(axis.y,-axis.x)*size+position.y*axis*(size+.0057*len);
        light*=1.27;fade*=.68;
      }
      shade=vec4(light,fade*fade*mix(1.,5.4,mist)*wash.z*smoothstep(.68,2.65,-v.z));
      gl_Position=projectionMatrix*v;
    }`,`
    varying vec2 st;
    varying vec4 shade;
    varying float mist,seed;
    void main(){
      float q=1.-dot(st,st);
      if(q<=0.)discard;
      if(mist>.5){
        float a=sin(10.*st.x+5.*st.y+seed*32.)*sin(st.y*11.-st.x*6.);
        float b=sin(26.*st.y+17.*st.x+7.*seed)*sin(18.*st.x-27.*st.y);
        q*=.86+.19*a+.105*b;
      }
      gl_FragColor=vec4(shade.rgb,shade.a*q*q);
      #include <colorspace_fragment>
    }`);
  // Join the previous and current tread edges exactly. The dark strip
  // closes as water runs back over the displaced patch of asphalt.
  const wake=batch(world,'Wet tire tracks',704,['startPatch','endPatch','trail'],uniforms,`
    uniform float now,mirrorPass;
    attribute vec4 startPatch,endPatch,trail;
    varying vec2 uvPath;
    varying float amount;
    void main(){
      float v=position.y*.5+.5;
      float t=now-mix(trail.x,trail.y,v);
      if(now-trail.y>2.63||mirrorPass>.5){gl_Position=vec4(3.,3.,3.,1.);return;}
      vec4 patchAt=mix(startPatch,endPatch,v);
      vec2 normal=mix(vec2(cos(startPatch.w),-sin(startPatch.w)),vec2(cos(endPatch.w),-sin(endPatch.w)),v);
      vec3 q=patchAt.xyz;
      q.xz+=normal*position.x*trail.z;
      uvPath=vec2(position.x,dot(q.xz,vec2(5.5,6.3)));
      amount=trail.w*pow(max(0.,1.-t/2.63),1.76);
      gl_Position=projectionMatrix*viewMatrix*vec4(q,1.);
    }`,`
    varying vec2 uvPath;
    varying float amount;
    void main(){
      float s=abs(uvPath.x),v=uvPath.y;
      float shoulder=1.-smoothstep(.52,1.,s+.063*sin(v*1.4)+.041*sin(v*2.8));
      float groove=smoothstep(.01,.074,abs(s-.34))*smoothstep(.0,.05,abs(s-.095));
      float glint=pow(.5+.5*sin(v*2.1+uvPath.x*3.2)*cos(v*.324),3.);
      float edge=(1.-smoothstep(.0,.19,abs(s-.77)))*glint;
      vec3 c=mix(vec3(.003,.006,.01),vec3(.145,.179,.201),edge);
      gl_FragColor=vec4(c,amount*(shoulder*(.49+.26*groove)+.12*edge));
      #include <colorspace_fragment>
    }`);
  const [origin,velocity,wash]=spray.fields,[a,b,trail]=wake.fields;
  function wheels(c,primary,t,wet,tier,frame){
    const {track,axle,plane,width}=c.model.userData.tread;
    if(!plane)return;
    let prev=history.get(c);
    if(!prev){
      prev={frame:-1,tires:[{seq:0},{seq:2}],carry:0};
      history.set(c,prev);
    }
    const {x,z,yaw,speed}=c,dx=x-prev.x,dz=z-prev.z;
    const v=hypot(speed,c.slip||0),dt=t-prev.t,moved=hypot(dx,dz);
    const direction=abs(speed)<.85&&prev.dir?prev.dir:speed<0?-1:1,along=-direction*axle;
    const contiguous=prev.frame===frame-1&&dt>0&&dt<.15&&moved<6&&prev.dir===direction;
    const pumping=contiguous&&v>2.5&&moved>.001;
    const drive=min(1,v*.046),cs=cos(yaw),sn=sin(yaw);
    const flow=primary?[201,437,670,670][tier]:[0,76,137,137][tier];
    if(pumping)prev.carry+=dt*flow*wet*min(1,(v-2.5)*.068);
    else prev.carry=0;
    const pairs=floor(prev.carry*.5);prev.carry-=2*pairs;
    for(let k=0;k<2;k++){
      const side=k?-1:1,o=prev.tires[k];
      const px=x+side*track*cs+along*sn,pz=z-side*track*sn+along*cs;
      const h=plane.y-along*plane.pitch+side*(track*plane.lean-direction*plane.twist);
      const py=max(.029,h+.005);
      if(primary&&contiguous&&abs(speed)>1.9&&moved>.001){
        const i=wake.next(t);
        a.setXYZW(i,o.x,o.y,o.z,prev.yaw);b.setXYZW(i,px,py,pz,yaw);
        trail.setXYZW(i,prev.t,t,width*1.42,wet*(.155+.217*drive));
      }
      for(let j=0;j<pairs;j++){
        const u=(j+rnd())/pairs,i=spray.next(t);
        // Distribute mist evenly along each path to avoid isolated puffs at speed.
        const mist=(o.seq++*3)%5<3,scatter=side*(.25+2.55*rnd())*(.43+drive*.68)+(c.slip||0)*.42;
        const drift=speed*(rnd()*.155-.048),rise=(mist?.78+1.61*rnd():.71+2.54*rnd())*(.24+.84*drive);
        const spread=side*(rnd()-.26)*.165,rear=-(.07+.28*rnd())*direction;
        origin.setXYZW(i,o.x+(px-o.x)*u+spread*cs+rear*sn,py+.084,o.z+(pz-o.z)*u-spread*sn+rear*cs,prev.t+dt*u);
        velocity.setXYZW(i,cs*scatter+sn*drift,rise,cs*drift-sn*scatter,mist?.097+.169*rnd():-.003-.0078*rnd());
        wash.setXYZW(i,direction>0?(c.brake?1:.31):0,rnd(),(.51+drive*.61)*(primary?1:1.36),yaw);
      }
      o.x=px;o.y=py;o.z=pz;
    }
    prev.frame=frame;prev.t=t;prev.x=x;prev.z=z;prev.yaw=yaw;prev.dir=direction;
  }
  let frame=0;
  return (player,cars,wet,time,tier)=>{
    frame++;
    uniforms.now.value=time;
    rubber(player,cars,wet,time,tier,frame);
    const water=max(0,(wet-.29)/.71);
    if(water){
      let traffic=tier===0?0:tier===1?2:4;
      for(const c of cars){
        if(!c.active||!c.model.visible)continue;
        const primary=c===player.car;
        if(!primary){
          if(!traffic||hypot(c.speed,c.slip||0)<2.5||hypot(c.x-player.x,c.z-player.z)>29)continue;
          traffic--;
        }
        wheels(c,primary,time,water,tier,frame);
      }
    }
    spray.flush(time,water&&.81);wake.flush(time,water&&2.63);
  };
}
