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
  state.red=1+.55*warm-.08*wet;
  state.green=1-.188*warm-.035*wet;
  state.blue=1-.588*warm+.133*wet;
  return state;
}
