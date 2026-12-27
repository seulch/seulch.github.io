import * as T from 'three';
import {dippedLight} from './beam-field.js';

// Three additional light pairs are enough for traffic immediately around the player.
// Strength drops at the edge of the radius. No per-car mesh, light pass, or shadow map.
export function roadLighting(u) {
  const active=[],distance=[],intact=new T.Vector4(1,1,1,1);
  return (player,cars,quality)=>{
    const count=[0,2,3][quality];
    active.length=distance.length=0;
    if(count)for(const car of cars){
      if(!car.active||car===player.car||car.task==='parked'||car.foot)continue;
      const r=(car.x-player.x)**2+(car.z-player.z)**2;
      if(r>=1600||active.length===count&&r>=distance[count-1])continue;
      let i=0;
      while(i<distance.length&&distance[i]<r)i++;
      active.splice(i,0,car);distance.splice(i,0,r);
      if(active.length>count){active.pop();distance.pop();}
    }
    u.lightPower.value.set(player.car?.brake?3.88:1,0,0,0);
    u.lamps.value[0].copy(player.car?.model.userData.bulbs||intact);
    u.carCount.value=active.length;
    for(let i=0;i<active.length;i++){
      const car=active[i];
      u.lamps.value[i+1].copy(car.model.userData.bulbs);
      u.traffic.value[i].set(car.x,car.z,Math.sin(car.yaw),Math.cos(car.yaw));
      u.lightPower.value.setComponent(i+1,(car.brake?3.2:1)*Math.min(1,(1600-distance[i])/700));
    }
  };
}

export const carUniforms=()=>({
  lamps:Array.from({length:4},()=>new T.Vector4(1,1,1,1)),
  lightPower:new T.Vector4(),traffic:Array.from({length:3},()=>new T.Vector4()),carCount:0
});

export const beams=`
  ${dippedLight}
  uniform vec4 traffic[3],lightPower,lamps[4];
  uniform int carCount;
  // Two dipped headlights, with a low cut-off at eye level and a small
  // right-hand rise on the kerb side. Run and cross are in car coordinates.
  vec3 directLamps(vec3 p,vec4 car,float power,vec4 bulbs){
    vec2 d=p.xz-car.xy;
    float t=dot(d,car.zw);
    if(t< -7.||t>37.)return vec3(0.);
    float crossRoad=d.x*car.w-d.y*car.z;
    float side=abs(crossRoad);
    float beam=0.;
    if(t>1.9){
      float z=t-1.9;
      float aperture=.47+.196*z;
      vec2 s=(crossRoad+vec2(-.69,.69))/aperture;
      vec2 cones=exp(-s*s);
      float cutoff=.78-z*.01+.21*smoothstep(.35,2.7,-crossRoad);
      float height=1.-smoothstep(cutoff-.14,cutoff+.26+.013*z,p.y);
      beam=dot(cones,bulbs.xy*vec2(.78,.95))*height*smoothstep(.0,1.88,z)*
        (1.-smoothstep(14.,35.,z))/(1.+.0045*z*z);
    }
    float back=smoothstep(2.03,2.45,-t)*(1.-smoothstep(2.25,6.8,-t))*
      exp(-3.26*abs(side-.714)*abs(side-.714))*(1.-smoothstep(.35,1.26,p.y));
    return vec3(2.11,2.48,2.95)*beam*min(1.,power)+vec3(1.44,.012,.008)*back*power*(crossRoad>0.?bulbs.z:bulbs.w);
  }
  vec3 headlights(vec3 p){
    vec3 c;
    if(beamPower.w>.001&&dot(p.xz-head.xy,head.zw)>0.){
      float reach=lowBeams(p,1.);
      c=vec3(2.59,3.06,3.68)*reach;
      if(beamPower.w<.999)c=mix(directLamps(p,head,lightPower.x,lamps[0]),c,beamPower.w);
    }else c=directLamps(p,head,lightPower.x,lamps[0]);
    if(p.y<1.6)for(int i=0;i<3;i++){
      if(i==carCount)break;
      c+=directLamps(p,traffic[i],lightPower[i+1],lamps[i+1])*.8;
    }
    return c;
  }
  // Intersect a mirrored lamp with the road plane. Resolve individual reflectors,
  // then elongate the specular footprint in the eye direction on rough aggregate.
  vec3 wetLamps(vec2 pos,vec4 car,float power,vec2 ripple,float rough,vec4 bulbs){
    vec2 eyeDelta=cameraPosition.xz-car.xy;
    float side=dot(eyeDelta,car.zw);
    if(abs(side)<2.05||power<.01)return vec3(0.);
    bool front=side>0.;
    vec2 pair=car.xy+car.zw*(front?2.24:-2.335);
    float h=front?.605:.741;
    float k=h/(max(.31,cameraPosition.y)+h);
    vec2 axis=cameraPosition.xz-pair;
    float viewDistance=length(axis);
    vec2 dir=axis/max(.01,viewDistance);
    vec2 lateral=vec2(dir.y,-dir.x);
    vec2 base=mix(pair,cameraPosition.xz,k)-pos;
    float eye=clamp(viewDistance*.024,0.,1.);
    float width=.153+.14*rough+.097*eye;
    float span=.352+rough*.638+eye*1.41;
    if(dot(base,base)>16.+span*span*8.)return vec3(0.);
    vec2 stepSide=vec2(car.w,-car.z)*.693*(1.-k);
    vec2 perp=(dot(base,lateral)+ripple.x+vec2(-1.,1.)*dot(stepSide,lateral))/width;
    vec2 along=(dot(base,dir)+ripple.y+vec2(-1.,1.)*dot(stepSide,dir))/span;
    vec2 a=perp*perp+along*along;
    vec2 glint=1./(1.+a*2.3+a*a*.76);
    float facing=smoothstep(.06,.73,abs(dot(dir,car.zw)));
    vec3 lamp=front?vec3(.82,1.16,1.63)*min(1.,power):vec3(.592,.003,.002)*power;
    return lamp*dot(glint,front?bulbs.yx:bulbs.wz)*facing*(1.-smoothstep(13.,41.,viewDistance));
  }`;
