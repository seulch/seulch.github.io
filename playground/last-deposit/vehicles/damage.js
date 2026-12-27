import {dimensions} from '../collision.js';
import {canScuff} from '../crash-fx.js';

const {abs,min,max,cos,sin,sign}=Math;
const clamp=(x,a,b)=>min(b,max(a,x));
export const zones=4;
const bounded=(v,lo,hi)=>Number.isFinite(v)&&v>=lo&&v<=hi;

// One small, version-independent record per contact patch. Coordinates
// lie on the body perimeter in metres. The long axis is +Z toward the nose.
export function validDamage(car){
  if(car.damage===undefined)return true;
  const {W,L}=dimensions(car.type);
  return Array.isArray(car.damage)&&car.damage.length<=zones&&car.damage.every(d=>
    d&&bounded(d.x,-W,W)&&bounded(d.z,-L,L)&&(abs(d.x)===W||abs(d.z)===L)&&
    bounded(d.depth,.001,.48)&&bounded(d.span,.35,1.25)&&bounded(d.slide,0,1));
}

export function recordDamage(car,hit){
  const {loss,slide,material}=hit;
  if(!canScuff(material)||loss<3.2&&(slide<5||loss<1.25))return false;
  const {W,L}=dimensions(car.type),s=sin(car.yaw),c=cos(car.yaw);
  const dx=hit.x-car.x,dz=hit.z-car.z;
  let x=dx*c-dz*s,z=dx*s+dz*c;
  // At a corner both extents can be fully saturated. Resolve the face
  // from the contact normal, including a rear impact initiated by traffic.
  const lateral=abs(hit.nx*c-hit.nz*s),longitudinal=abs(hit.nx*s+hit.nz*c);
  const side=abs(x)>.8*W&&(abs(z)<.88*L||lateral>longitudinal);
  if(side){x=(sign(x)||1)*W;z=clamp(z,.18-L,L-.18);}
  else{z=(sign(z)||1)*L;x=clamp(x,-W+.03,W-.03);}
  const drag=clamp((slide-1)/max(9,loss+4),0,1);
  const narrow=/tree|pole|lamp|post|bollard|sign|signal|brace|hydrant/.test(material);
  // The impulse from a car-to-car collision is shared by both bodies.
  // At a high delta-v the rails yield and the bumper loads a much wider
  // section of the skin. A sliding contact still mostly removes paint.
  const base=clamp(.009+.0068*Math.pow(max(0,loss-3),1.29),.009,.48);
  const t=clamp((loss-5.8)/9.5,0,1),yielding=t*t*(3-2*t)*(1-.8*drag);
  const vehicle=material==='vehicle';
  const depth=base+(.48-base)*yielding*(vehicle?.49:.29);
  const center=side?1:1-min(1,abs(x)/W);
  const span=clamp((narrow?.33:vehicle?.58:.69)+depth*(narrow?.81:1.37)
    +.41*drag+(narrow?0:.199*center*yielding),.35,1.25);
  const marks=car.damage;
  let replace=-1,weakest=depth;
  for(let i=0;i<marks.length;i++){
    const d=marks[i];
    if((side?x===d.x:z===d.z)&&abs(x-d.x)+abs(z-d.z)<.47*max(span,d.span)){
      // Repeated impacts at the same spot gradually exhaust the crush zone.
      // A shallow scrape shouldn't pull a large existing dent along the car.
      const weight=depth<.16*d.depth?0:.62*depth/(depth+d.depth);
      const pressure=max(depth*(1-.33*drag),d.depth*(1-.33*d.slide));
      if(side)d.z+=(z-d.z)*weight;
      else d.x+=(x-d.x)*weight;
      d.depth=min(.48,max(depth,d.depth)+.31*min(depth,d.depth));
      d.span=max(span,d.span);
      // A subsequent graze cannot re-light broken lamps or heal a cracked
      // windscreen by replacing the stronger normal strike with abrasion.
      d.slide=min(max(drag,d.slide),clamp((1-pressure/d.depth)/.33,0,1));
      return true;
    }
    if(d.depth<weakest){weakest=d.depth;replace=i;}
  }
  if(marks.length===zones&&replace===-1)return false;
  marks[marks.length<zones?marks.length:replace]={x,z,depth,span,slide:drag};
  return true;
}

// Four circuits in road shader order (+X, -X front, then +X, -X rear).
// A broad impact may reach both reflectors, a pole may miss them entirely.
export function lampPower(marks,W,L,out){
  for(let i=0;i<4;i++){
    const side=i%2?-1:1,end=i<2?1:-1;
    let remaining=1;
    for(const d of marks){
      const u=(d.x-side*W*.675)/(d.span*.86+.17),v=(d.z-end*L)/.58;
      const energy=d.depth*(1-.81*min(1,u*u+v*v))*(1-d.slide*.33);
      const t=clamp((energy-.095)/.156,0,1);
      remaining=min(remaining,1-t*t*(3-2*t));
    }
    out.setComponent(i,remaining);
  }
}
