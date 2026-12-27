// A single late-spring day for the thriller. The local frame is east, up,
// south. Longitude 127° E places solar noon about 32 minutes after noon KST.
// The same direction drives direct light, cascades, clouds and the cameras.
const {sin,cos,PI,max,min,hypot}=Math;
const rad=PI/180,lat=37.504*rad,declination=14.75*rad;
const smooth=(lo,hi,x)=>{
  const v=max(0,min(1,(x-lo)/(hi-lo)));
  return v*v*(3-2*v);
};
export function skyState(clock,wet,state={}){
  const angle=(clock-(12+32/60))*PI/12;
  const x=-sin(angle)*cos(declination);
  const z=sin(lat)*cos(angle)*cos(declination)-cos(lat)*sin(declination);
  const y=sin(lat)*sin(declination)+cos(lat)*cos(declination)*cos(angle);
  const morning=smooth(-.176,.059,y);
  const day=smooth(-.036,.225,y);
  const high=smooth(.055,.428,y);
  const warm=morning*(1-high)*(1.-.74*wet);
  const direct=smooth(-.009,.113,y);
  // Below civil twilight, the key light is a dim, fixed blue sky fill.
  // Keep it above the ground on the transition through the horizon.
  const k=smooth(-.16,-.015,y);
  const u=x*k-(1-k)*.399,v=max(.039,y)*k+(1-k)*.88,w=z*k-(1-k)*.28;
  const scale=1/hypot(u,v,w);
  state.x=u*scale;state.y=v*scale;state.z=w*scale;
  state.altitude=y;state.day=day;state.sky=morning;state.high=high;
  state.direct=direct;state.warm=warm;
  // The cloud deck arrives before visible streaks start at .45. Wet
  // asphalt can remain after a shower when direct light has returned.
  state.cloud=smooth(.19,.77,wet);
  state.beam=1-.84*state.cloud;
  state.haze=state.cloud*high;
  state.red=1+.55*warm-.08*wet;
  state.green=1-.188*warm-.035*wet;
  state.blue=1-.588*warm+.133*wet;
  return state;
}

// Store only the visible hemispheres. With flipped WebGL UVs the top
// half holds fair weather and the bottom half holds the cloud deck.
export function skyAtlas(fair,rain,canvas=document.createElement('canvas')){
  canvas.width=2048;canvas.height=1024;
  const ctx=canvas.getContext('2d',{alpha:false});
  for(const [image,y] of [[fair,0],[rain||fair,512]]){
    ctx.drawImage(image,0,0,image.width,image.height/2,0,y,2048,512);
  }
  return canvas;
}

// Cloud drift does not follow a camera pan. Upper air circulates gradually
// while the lower layer moves east-southeast with the street-level rain.
export function cloudWind(time,out){
  const phase=time*.0087;
  return out.set(time*.00027%1,.294*sin(phase),.129*sin(phase+.42));
}

export const rainSkyGLSL=`
  uniform float overcast;
  uniform vec3 wind;
  vec2 rainUV(vec3 ray){
    float h=max(0.,ray.y);
    vec2 span=ray.xz-vec2(wind.y,-wind.z)*h;
    float turn=atan(span.y,span.x)/6.2831853+.23+wind.x;
    float latitude=atan(h,max(length(span),.001))*.318309886;
    return vec2(turn,clamp(latitude,.006,.494));
  }
  vec3 rainySky(vec3 sampleColor){
    // Recover local contrast in the darker body of the cloud while
    // preserving the warm, translucent edge around a break in the deck.
    float y=dot(sampleColor,vec3(.2126,.7152,.0722));
    return mix(sampleColor,vec3(y),.54)*vec3(.79,.938,1.055)*(.52+1.28*y);
  }
`;

// Streaks follow the relative path through the camera shutter. Ignore cuts,
// sector preloads and long pauses, which are not physical acceleration.
export function rainMotion(){
  let stamp=-1,x=0,y=0,z=0;
  return (time,p,v)=>{
    const dt=time-stamp,dx=p.x-x,dy=p.y-y,dz=p.z-z;
    if(dt===0)return v;
    const cut=stamp<0||dt<=0||dt>.18||dx*dx+dy*dy+dz*dz>(57*dt)**2;
    stamp=time;x=p.x;y=p.y;z=p.z;
    if(cut)return v.set(0,0,0);
    const k=1-Math.exp(-14*dt);
    return v.set(v.x+(dx/dt-v.x)*k,v.y+(dy/dt-v.y)*k,v.z+(dz/dt-v.z)*k);
  };
}
