import * as T from 'three';
import {rng} from '../map.js';

// One short-lived set of beads, a pressure wave and a damp tread impression
// for each real heel strike. All contacts share a single instanced draw.
export function makeFootfall(scene,lighting){
  const capacity=48,random=rng(89244);
  const g=new T.InstancedBufferGeometry();
  const origin=new T.InstancedBufferAttribute(new Float32Array(capacity*4).fill(-200),4);
  const gait=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4);
  origin.setUsage(T.DynamicDrawUsage);gait.setUsage(T.DynamicDrawUsage);
  g.setAttribute('origin',origin);g.setAttribute('gait',gait);
  const position=[],key=[],index=[];
  function quad(kind,x=0,z=0,r=0){
    const start=position.length/3;
    for(const v of [-1,1])for(const u of [-1,1]){
      position.push(u,v,0);key.push(x,z,r,kind);
    }
    index.push(start,start+1,start+2,start+2,start+1,start+3);
  }
  quad(0);quad(1);
  for(let i=0;i<19;i++){
    const t=i*2.39996+random()*.69;
    quad(2,Math.cos(t),Math.sin(t),random());
  }
  g.setAttribute('position',new T.Float32BufferAttribute(position,3));
  g.setAttribute('scatter',new T.Float32BufferAttribute(key,4));
  g.setIndex(index);g.instanceCount=0;
  const uniforms={clock:{value:0},day:lighting.day,lightField:lighting.lightField,mirrorPass:lighting.mirrorPass};
  const mat=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`
      uniform float clock,day,mirrorPass;
      uniform sampler2D lightField;
      attribute vec4 origin,gait,scatter;
      varying vec2 uvSole;
      varying vec4 tint;
      varying float kind,phase,drive;
      void main(){
        float t=clock-origin.w;
        kind=scatter.w;
        float life=kind<.5?2.75:(kind<1.5?.59:.41);
        if(t<0.||t>=life||mirrorPass>.5){gl_Position=vec4(3.,3.,3.,1.);return;}
        vec2 toe=gait.xy,across=vec2(toe.y,-toe.x);
        vec3 q=origin.xyz;
        uvSole=position.xy;
        phase=t/life;drive=gait.z;
        vec2 uv=(q.xz+vec2(2260.,1760.))/vec2(4860.,3330.);
        vec3 field=texture2D(lightField,vec2(uv.x,1.-uv.y)).rgb;
        vec3 light=vec3(.18,.232,.32)+field*field*1.46+day*.48;
        if(kind<.5){
          q.xz+=across*position.x*.068+toe*position.y*.151;
          tint=vec4(.005,.008,.011,.31*gait.w*(1.-phase)*(1.-phase));
        }else if(kind<1.5){
          q.xz+=across*position.x*.42+toe*position.y*.48;
          tint=vec4(light,gait.w*(1.-phase)*(.19+.24*drive));
        }else{
          float scatterSpeed=.46+scatter.z*1.31;
          float v=(.64+1.52*scatter.z)*(.52+.48*drive);
          q.y+=.008+t*(v-5.51*t);
          if(q.y<origin.y){gl_Position=vec4(3.,3.,3.,1.);return;}
          q.xz+=across*scatter.x*(.054+t*scatterSpeed)+toe*(scatter.y*(.102+t*scatterSpeed*.61)-t*.53*drive);
          vec4 pos=viewMatrix*vec4(q,1.);
          pos.xy+=position.xy*vec2(.006,.007+abs(v-11.02*t)*.006)*(.67+.73*drive);
          gl_Position=projectionMatrix*pos;
          tint=vec4(light*1.72,gait.w*(1.-phase)*.78);
          return;
        }
        gl_Position=projectionMatrix*viewMatrix*vec4(q,1.);
      }`,
    fragmentShader:`
      varying vec2 uvSole;
      varying vec4 tint;
      varying float kind,phase,drive;
      void main(){
        vec2 p=uvSole;
        float opacity;
        if(kind<.5){
          float toe=length((p-vec2(.03,.356))*vec2(1.14,1.57));
          float heel=length((p+vec2(0.,.622))*vec2(1.47,2.88));
          float edge=min(toe,heel);
          float groove=abs(fract(p.y*5.31+.44*abs(p.x))-.5);
          opacity=(1.-smoothstep(.69,1.,edge))*(.49+.51*smoothstep(.04,.21,groove));
        }else if(kind<1.5){
          float d=length(p)+.016*sin(12.*p.x+9.*p.y)+.022*sin(18.*p.y-15.*p.x);
          float r=.18+(.59+.18*drive)*sqrt(phase);
          float width=clamp(fwidth(d),.017,.091);
          float ring=1.-smoothstep(0.,width+.022,abs(d-r));
          float second=1.-smoothstep(0.,width+.028,abs(d-r+.144));
          // Pavement joints and small changes in depth interrupt the wave.
          float broken=smoothstep(-.71,.21,sin(16.*p.x+8.*p.y+phase)+.72*sin(9.*p.x-15.*p.y));
          opacity=(ring+.41*second)*min(1.,.035/width)*(.24+.76*broken)*(.37+.63*abs(p.x));
        }else opacity=1.-smoothstep(.03,1.,dot(p,p));
        gl_FragColor=vec4(tint.rgb,opacity*tint.a);
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(g,mat);
  mesh.name='Rain on footsteps';mesh.visible=false;mesh.renderOrder=1;mesh.frustumCulled=false;
  scene.add(mesh);
  let next=0,clock=0,last=-10,wrote=false,wet=0;
  return {
    begin(dt,water,tier,inside){
      clock+=dt;wet=inside?0:Math.max(0,(water-.31)/.69);
      g.setDrawRange(0,6*(tier===0?9:tier===1?15:21));
      if(!wet||clock-last>2.75){next=0;g.instanceCount=0;}
    },
    strike(heel,ball,deck,u,v,speed){
      if(!wet)return;
      origin.setXYZW(next,(heel.x+ball.x)*.5,deck+.001,(heel.z+ball.z)*.5,clock-.013);
      gait.setXYZW(next,u,v,Math.min(1,Math.max(.21,speed/6)),wet);
      next=(next+1)%capacity;g.instanceCount=Math.min(g.instanceCount+1,capacity);
      last=clock;wrote=true;
    },
    finish(){
      mesh.visible=g.instanceCount>0;
      if(wrote)origin.needsUpdate=gait.needsUpdate=true;
      uniforms.clock.value=clock;wrote=false;
    }
  };
}
