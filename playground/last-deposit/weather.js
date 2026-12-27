import * as T from 'three';
import {beams} from './road-light.js';
import {rainMotion} from './sky-state.js';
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
  const velocity=rainMotion();
  const uniforms={elapsed:{value:0},amount:{value:0},lightField:{value:lightField},sun:{value:0},
    scale:{value:1},viewSpeed:{value:new T.Vector3()},gust:{value:new T.Vector4()}};
  for(const key of ['head','lampA','lampB','traffic','carCount','lamps','lightPower',
    'beamDepth','beamVP','beamPower','beamDirection'])uniforms[key]=shared[key];
  const material=new T.ShaderMaterial({
    uniforms,
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      uniform float elapsed,amount,sun,scale;
      uniform sampler2D lightField;
      uniform vec3 viewSpeed;
      uniform vec4 head,lampA,lampB,gust;
      ${beams}
      vec3 scattering(vec3 pos,vec4 lamp){
        vec3 d=pos-lamp.xyz;
        float a=1.-smoothstep(0.,86.,dot(d,d));
        return (lamp.w<0.?vec3(.34,.55,.76):vec3(.95,.644,.347))*abs(lamp.w)*a*a;
      }
      attribute vec4 seed;
      varying vec3 light;
      varying vec2 patchUV;
      void main(){
        float speed=9.4+seed.w*5.;
        vec2 wind=vec2(.092,-.041)*speed;
        vec2 xz=mod(seed.xz-cameraPosition.xz+wind*elapsed+gust.xy,54.)-27.;
        float d=length(xz);
        float y=mod(seed.y-elapsed*speed,14.);
        vec3 world=vec3(cameraPosition.x+xz.x,y,cameraPosition.z+xz.y);
        vec2 uv=(world.xz+vec2(2260.,1760.))/vec2(4860.,3330.);
        vec3 spill=texture2D(lightField,vec2(uv.x,1.-uv.y)).rgb;
        vec3 night=spill*spill*1.39+scattering(world,lampA)+scattering(world,lampB);
        if(world.y<1.67&&d<20.)night+=min(headlights(world),vec3(3.))*.64;
        vec3 tint=vec3(.122,.166,.233)+night*(1.-sun*.823)+sun*.299;
        vec2 flow=wind+gust.zw;
        vec3 drift=vec3(-flow.x,speed,-flow.y)+viewSpeed;
        float shutter=(.009+.012*seed.w)/(1.+.011*length(viewSpeed));
        vec3 blur=mat3(viewMatrix)*drift*shutter;
        float span=length(blur.xy);
        float brightness=.144/(.078+span);
        light=tint*amount*(.067+.169*seed.w)*brightness*smoothstep(.74,3.48,d)*
          (1.-smoothstep(15.,26.,d))*smoothstep(.0,.29,y);
        vec4 point=viewMatrix*vec4(world,1.);
        point.xyz+=position.y*blur;
        vec2 across=vec2(blur.y,-blur.x)/max(.003,span);
        point.xy+=across*position.x*(.0026+max(0.,-point.z)*scale);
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
    if(camera)velocity(time,camera.position,u.viewSpeed.value);
    // Position and its analytic derivative keep the breeze continuous.
    u.gust.value.set(.54*Math.sin(time*.91),.347*Math.sin(time*1.27),
      .54*.91*Math.cos(time*.91),.347*1.27*Math.cos(time*1.27));
    u.elapsed.value=time;u.amount.value=wet*T.MathUtils.smoothstep(wet,.45,.66);
    u.sun.value=sun;u.scale.value=.92/h;
    impacts?.(time,wet,quality,camera);
  };
  return object;
}
