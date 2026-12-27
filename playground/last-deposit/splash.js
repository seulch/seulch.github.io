import * as T from 'three';
import {rng} from './map.js';

// Track the actual wheel paths. Mist stays where the tread left the water
// during turns, with a small residual velocity in the travel direction.
export function tireSpray(scene){
  const count=340,life=.61,rnd=rng(84734);
  const g=new T.InstancedBufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
  g.setIndex([0,1,2,0,2,3]);
  const points=new T.InstancedBufferAttribute(new Float32Array(count*4).fill(-100),4).setUsage(T.DynamicDrawUsage);
  const speed=new T.InstancedBufferAttribute(new Float32Array(count*4),4).setUsage(T.DynamicDrawUsage);
  g.setAttribute('origin',points);g.setAttribute('velocity',speed);g.instanceCount=count;
  const material=new T.ShaderMaterial({
    depthWrite:false,transparent:true,uniforms:{time:{value:0},tint:{value:new T.Vector3()}},
    vertexShader:`
      uniform float time;
      attribute vec4 origin,velocity;
      varying vec2 uv2d;
      varying float fade;
      void main(){
        float t=time-origin.w;
        if(t<0.||t>.61){gl_Position=vec4(4.,0.,0.,1.);return;}
        float mist=step(0.,velocity.w);
        vec3 q=origin.xyz+t*velocity.xyz;
        q.y-=t*t*mix(5.26,2.87,mist);
        float size=abs(velocity.w)*(.56+3.28*t);
        vec4 v=viewMatrix*vec4(q,1.);
        v.xy+=position.xy*size;
        v.y+=position.x*size*.26;
        gl_Position=projectionMatrix*v;
        fade=pow(1.-t/.61,1.6)*smoothstep(.0,size*.9,q.y)*mix(.58,.101,mist);
        uv2d=position.xy;
      }`,
    fragmentShader:`
      varying vec2 uv2d;
      varying float fade;
      uniform vec3 tint;
      void main(){
        float q=max(0.,1.-dot(uv2d,uv2d));
        gl_FragColor=vec4(tint,fade*q*q);
        #include <colorspace_fragment>
      }`
  });
  const mist=new T.Mesh(g,material);mist.name='Tire mist';mist.frustumCulled=false;mist.renderOrder=3;scene.add(mist);
  let x=0,z=0,angle=0,last=-200,accum=0,index=0,lastDrop=-1,previous;
  return (car,wet,time,sun,tier)=>{
    const dt=time-last,v=Math.abs(car?.speed||0);
    mist.visible=!!(car&&tier&&wet>.35);
    if(!mist.visible){previous=null;return;}
    const moved=Math.hypot(car.x-x,car.z-z);
    if(previous===car&&dt>0&&dt<.17&&v>5&&moved<8&&moved>.001){
      accum+=dt*Math.min(520,(v-5)*(tier===2?31:20))*wet;
      const n=Math.floor(accum);accum-=n;
      for(let j=0;j<n;j++){
        const a=(j+rnd())/n,side=index%2===0?1:-1;
        const yaw=angle+a*Math.atan2(Math.sin(car.yaw-angle),Math.cos(car.yaw-angle));
        const sn=Math.sin(yaw),cs=Math.cos(yaw);
        const scatter=(.37+rnd()*1.77)*side,along=car.speed*(rnd()*.16-.035);
        const left=side*(.788+rnd()*.145),back=(car.speed>0?-1:1)*(1.593+rnd()*.37);
        const dust=rnd()<.69;
        points.setXYZW(index,x+a*(car.x-x)+cs*left+sn*back,.094,z+a*(car.z-z)+cs*back-sn*left,last+dt*a);
        speed.setXYZW(index,cs*scatter+sn*along,(.51+rnd()*1.47)*Math.min(1,v*.051),cs*along-sn*scatter,dust?.07+rnd()*.193:-.007-rnd()*.022);
        index=(index+1)%count;
      }
      if(n){points.needsUpdate=speed.needsUpdate=true;lastDrop=time;}
    }
    last=time;x=car.x;z=car.z;angle=car.yaw;previous=car;
    mist.visible=time-lastDrop<life;
    material.uniforms.time.value=time;
    material.uniforms.tint.value.set(car.brake?.52:.24,.275,.328).addScalar(.47*sun);
  };
}
