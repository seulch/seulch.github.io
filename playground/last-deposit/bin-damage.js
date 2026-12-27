// Narrow HDPE walls fold in alternating directions under a wheel. Preserve
// the shoe, rim and lid as different layers. Use local coordinates, including
// the 6 cm pavement lip, so the result remains below the sill of the coupe.
const {sin,cos,max,min,abs}=Math;
export function collapsePoint(out,x,y,z,phase,side){
  const h=max(0,min(1,(y-.062)/.92));
  const shell=sin(h*Math.PI);
  const kink=sin(21*h+phase*.54+1.6*x)*shell;
  const dent=cos(18*h+z*2.7-phase*.58)*shell;
  const lid=min(1,max(0,(h-.81)*7.2));
  const skew=side*(.025*h+.015*lid);
  out.x=x*(.905+.17*kink)+.029*dent*phase+.017*lid*phase;
  out.z=z*(.829+.24*dent)+skew+.035*side*kink;
  out.y=.063+max(.001,.069*h+.013*kink+.017*dent+.014*lid+lid*(.069*x*phase-.044*z*side));
  out.wear=abs(kink)*.79+lid*.085;
  return out;
}

// The rest copy is needed only for a bin actually trapped beneath a vehicle.
// Completing a fold and clearing a block both stop all further buffer writes.
export function binDeformer(geo,motion){
  let strength=0,saved;
  const {position,color,normal}=geo.attributes;
  const phase=sin(motion.x*31.232+motion.z*7.877);
  const q={};
  return amount=>{
    if(strength===amount)return;
    strength=amount;
    if(!amount){
      position.array.set(saved.p);color.array.set(saved.c);normal.array.set(saved.n);
      saved=null;normal.needsUpdate=true;
    }else{
      saved??={p:position.array.slice(),c:color.array.slice(),n:normal.array.slice()};
      const {p,c}=saved;
      for(let i=0;i<p.length;i+=3){
        collapsePoint(q,p[i],p[i+1],p[i+2],phase,motion.hit.sign);
        position.setXYZ(i/3,p[i]+(q.x-p[i])*amount,p[i+1]+(q.y-p[i+1])*amount,
          p[i+2]+(q.z-p[i+2])*amount);
        const wear=q.wear*amount;
        for(let j=i;j<i+3;j++)color.array[j]=c[j]*(1-.53*wear)+wear*.094;
      }
      geo.computeVertexNormals();
    }
    position.needsUpdate=color.needsUpdate=true;
  };
}
