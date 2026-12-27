import * as T from 'three';
import {rng} from './map.js';
import {makeImpacts} from './weather-impacts.js';

// A fixed world-space distribution wraps beyond the view. Each streak has
// independent speed and length, with a soft, pixel-sized cross section.
export function makeRain(lightField,shared,ground) {
  const geometry=new T.InstancedBufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute([-1,0,0, 1,0,0, 1,1,0, -1,1,0],3));
  geometry.setIndex([0,1,2,0,2,3]);
  const random=rng(42549),samples=[];
  for(let i=0;i<4650;i++)samples.push(random()*54,random()*14,random()*54,random());
  geometry.setAttribute('seed',new T.InstancedBufferAttribute(new Float32Array(samples),4));
  const material=new T.ShaderMaterial({
    uniforms:{elapsed:{value:0},amount:{value:0},lightField:{value:lightField},sun:{value:0},scale:{value:1}},
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      uniform float elapsed,amount,sun,scale;
      uniform sampler2D lightField;
      attribute vec4 seed;
      varying vec3 light;
      varying vec2 patchUV;
      void main(){
        float speed=9.4+seed.w*5.;
        vec2 wind=vec2(.092,-.041);
        vec2 xz=mod(seed.xz-cameraPosition.xz+wind*elapsed*speed,54.)-27.;
        float d=length(xz);
        float y=mod(seed.y-elapsed*speed,14.);
        vec3 world=vec3(cameraPosition.x+xz.x,y,cameraPosition.z+xz.y);
        vec2 uv=(world.xz+vec2(2260.,1760.))/vec2(4860.,3330.);
        vec3 lamps=texture2D(lightField,vec2(uv.x,1.-uv.y)).rgb;
        vec3 tint=vec3(.12,.19,.28)+lamps*lamps*1.6+sun*.18;
        light=tint*amount*(.038+.099*seed.w)*smoothstep(1.1,4.2,d)*(1.-smoothstep(15.,26.,d))*smoothstep(.0,.29,y);
        float tail=position.y*(.092+.28*seed.w);
        world+=vec3(-wind.x,1.,-wind.y)*tail;
        vec4 point=viewMatrix*vec4(world,1.);
        point.x+=position.x*(.0032+max(0.,-point.z)*scale);
        gl_Position=projectionMatrix*point;
        patchUV=position.xy;
      }`,
    fragmentShader:`
      varying vec3 light;
      varying vec2 patchUV;
      void main(){
        float edge=1.-abs(patchUV.x);
        float taper=smoothstep(.0,.17,patchUV.y)*(1.-smoothstep(.21,1.,patchUV.y));
        gl_FragColor=vec4(light*edge*taper,1.);
      }`
  });
  const object=new T.Mesh(geometry,material);
  object.frustumCulled=false;
  object.renderOrder=4;
  const impacts=shared&&ground?makeImpacts(object,material.uniforms,shared,ground):null;
  object.update=(time,wet,sun,quality,h,camera)=>{
    const u=material.uniforms;
    object.visible=wet>.45;geometry.instanceCount=[1650,3500,4650][quality];
    u.elapsed.value=time;u.amount.value=wet*T.MathUtils.smoothstep(wet,.45,.66);
    u.sun.value=sun;u.scale.value=.92/h;
    impacts?.(time,wet,quality,camera);
  };
  return object;
}
