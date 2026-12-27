// Find a stable resting plane on three or more contacts. A two-point
// cross-section alone can leave both wheels hanging from a mirror stem.
// Setup is once per geometry. Only the folding hardware changes in play.
const {sin,cos,min,max,abs,tan}=Math;
const pavement=.062;
export const bendAmount=angle=>max(0,min(1,(angle-.86)/.51));

// In local coordinates X runs from tail to front, Z across the seat.
// Rotate about X, then Z, and finally into the street for the actual yaw.
function slope(angle,roll,sign){
  return [sin(roll),cos(roll)*cos(angle),-sign*cos(roll)*sin(angle)];
}
function clearance(points,tilt,roll,sign,fold){
  const [a,b,c]=slope(tilt,roll,sign);
  let bottom=Infinity;
  for(let k=0;k<points.length;k+=6){
    const y=a*(points[k]+points[k+3]*fold)+b*(points[k+1]+points[k+4]*fold)+c*(points[k+2]+points[k+5]*fold);
    if(y<bottom)bottom=y;
  }
  return pavement-bottom;
}

function resting(points,sign,lean){
  // Minimize the height of the engine and frame, allowing the rear case
  // and front apron to touch at different angles. Search only on this side.
  const height=(angle,roll)=>clearance(points,angle,roll,sign,1)
    -.14*sin(roll)+.555*cos(roll)*cos(angle+sign*lean);
  let angle=1.48-sign*lean,roll=0,low=height(angle,roll);
  for(let step=.096;step>.00008;step*=.5){
    const before=angle,pitch=roll;
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      const r=pitch+step*i,t=before+step*j;
      if(!i&&!j||abs(r)>.156||t<1.3||t>1.68)continue;
      const level=height(t,r);
      if(level<low){angle=t;roll=r;low=level;}
    }
  }
  // Interpolate support height in the physics loop without scanning a mesh.
  const heights=Array.from({length:25},(_,i)=>{
    const tilt=angle*i/24,fold=bendAmount(tilt);
    return clearance(points,tilt,roll*fold,sign,fold);
  });
  return {angle,roll,heights};
}

export function mountScooter(position,motion,lean){
  const sides=[];
  motion.rest=[-1,1].map(sign=>{
    const hardware=[],sample=[],known=new Set();
    for(let i=0;i<position.count;i++){
      const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
      // The handlebars bend back at their mounts. The foot of the stand
      // folds up toward the sill. Leave the far-side grip and mirror alone.
      const reach=sign*(z-(y-.064)*tan(lean));
      const steer=x>.18&&y>.98,stand=x<-.10&&x>-.30&&y<.31;
      const excess=steer?max(0,reach-.175):stand?max(0,reach-.135):0;
      const dx=(steer?-.41:-.31)*excess,dy=(steer?-.22:.93)*excess,dz=-sign*.79*excess;
      if(excess)hardware.push(i,x,y,z,dx,dy,dz);
      // Only the outer shell or tire contact band can support the machine.
      if(reach<.083&&y>.19)continue;
      const id=Math.round(x*500)+2048*(Math.round(y*500)+1024*Math.round(z*500));
      if(!known.has(id)){known.add(id);sample.push(x,y,z,dx,dy,dz);}
    }
    sides.push(hardware);
    return resting(sample,sign,lean);
  });
  let previous=0,side;
  function apply(items,f){
    for(let i=0;i<items.length;i+=7)
      position.setXYZ(items[i],items[i+1]+items[i+4]*f,items[i+2]+items[i+5]*f,items[i+3]+items[i+6]*f);
    position.needsUpdate=true;
  }
  return tilt=>{
    const next=sides[tilt>0?1:0],amount=bendAmount(abs(tilt));
    if(side!==next&&previous){apply(side,0);previous=0;}
    side=next;
    if(previous!==amount){apply(side,amount);previous=amount;}
  };
}
