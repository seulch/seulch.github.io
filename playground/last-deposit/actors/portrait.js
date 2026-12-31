// Near heads use curved edge midpoints. Keep the original UV islands, skin
// weights and mouth topology. The source mesh stays intact for the far LOD.
const {abs,min,max}=Math;

// Orthographic pigment projections share the six original head silhouettes.
// Column, row (bottom up), pupil height and half-spacing, then center offset.
export const portraits={
  joon:[0,1,1.6483,.0323,.0023],mina:[1,1,1.6411,.035,.00065],tae:[2,1,1.6408,.0325,.0002],
  patrol:[0,0,1.6268,.0337,0],student:[1,0,1.6506,.0323,.0007],elder:[2,0,1.648,.0348,.0015]
};

// Depth at the pupil on each close scan. The source socket contains deep
// folds from the photographed eyelash line. A projected iris would otherwise
// bend sharply over them, especially when viewed past the nose in profile.
const corneaDepth={joon:.0756,mina:.07893,tae:.0846};
function modelEyes(model,pos,norm,near,count,smoothstep,Vector3){
  const [,,height,half,axis]=portraits[model],peak=corneaDepth[model];
  const n=new Vector3(),tangent=new Vector3();
  for(let i=0;i<pos.count;i++){
    if(i<count&&!near.has(i))continue;
    const x=pos.getX(i)-axis,y=pos.getY(i)-height,u=abs(x)-half;
    if(abs(u)>.021||y<-.018||y>.013||pos.getZ(i)<.04)continue;
    const fade=(1-smoothstep(abs(u),.009,.021))*(1-smoothstep(abs(y),.0048,y<0?.018:.013));
    // A round sclera and a tighter central corneal cap. Flatten the curve
    // approaching each canthus so it flows into the bridge and cheek.
    const bulge=Math.exp(-10500*(u*u+y*y));
    const lid=y<0?7:13;
    const z=peak-.0014+.0014*bulge-.104*u+.05*y-19*u*u-lid*y*y;
    pos.setZ(i,pos.getZ(i)*(1-fade)+z*fade);
    tangent.set(Math.sign(x)*(.104+38*u+29.4*u*bulge),-.05+2*lid*y+29.4*y*bulge,1).normalize();
    n.fromBufferAttribute(norm,i).lerp(tangent,fade).normalize();
    norm.setXYZ(i,n.x,n.y,n.z);
  }
}

export function refineHead(source,model,{Vector3,BufferAttribute,BufferGeometry,MathUtils}){
  const {smoothstep}=MathUtils;
  if(model!=='mina'&&model!=='joon'&&model!=='tae')return source;
  const {position:p,normal:n,lipEdge}=source.attributes,index=source.index.array;
  const welded=new Map(),points=[],ids=[],count=p.count;
  // A separate vertex can exist on either side of a texture seam. Share
  // their tangent estimates or subdivision can produce a hairline opening.
  for(let i=0;i<count;i++){
    if(p.getY(i)<1.482)continue;
    const a=new Vector3().fromBufferAttribute(p,i);
    const key=a.toArray().join('/');
    let node=welded.get(key);
    if(!node){
      node={p:a,n:new Vector3(),links:new Set()};
      welded.set(key,node);
    }
    node.n.add(new Vector3().fromBufferAttribute(n,i));
    points[i]=node;ids.push(i);
  }
  for(let i=0;i<index.length;i+=3){
    const a=points[index[i]],b=points[index[i+1]],c=points[index[i+2]];
    if(!a||!b||!c)continue;
    a.links.add(b).add(c);b.links.add(a).add(c);c.links.add(a).add(b);
  }
  // Fair the crown and the outer jaw contour. A light pass keeps
  // the artist's part, hairline and cheekbones, without planar highlights.
  for(const a of welded.values()){
    a.n.normalize();
    const {x,y,z}=a.p;
    // Mina's combed-back side is textured as an unbroken lock. The ear
    // underneath still has a deep concha and a sharp rim on the scan.
    // Lay the lock over that relief so it catches one continuous highlight.
    if(model==='mina'&&x>.059&&z>-.058&&z<.046&&y>1.546&&y<1.686){
      const cover=smoothstep(x,.059,.081)*smoothstep(y,1.546,1.589)*
        (1-smoothstep(y,1.647,1.686))*smoothstep(z,-.058,-.027)*(1-smoothstep(z,.022,.046));
      const curtain=new Vector3(1,1.9*(y-1.644)-.051,.43+4.5*(z+.006)).normalize();
      a.n.lerp(curtain,cover).normalize();
    }
    const skull=smoothstep(y,1.67,1.728);
    const jaw=(1-smoothstep(y,1.526,1.57))*smoothstep(y,1.48,1.512);
    const cheek=smoothstep(abs(x),.047,.074)*(1-smoothstep(abs(z+.02),.058,.107));
    const w=max(skull*.68,jaw*.39,cheek*.13);
    a.fair=a.p.clone();
    if(w&&a.links.size>=3){
      const v=new Vector3();
      for(const q of a.links)v.add(q.p);
      v.multiplyScalar(1/a.links.size).sub(a.p);
      a.fair.addScaledVector(a.n,MathUtils.clamp(w*v.dot(a.n),-.0035,.0024));
    }
  }

  const [,,height,half,axis]=portraits[model];
  const splits=new Map(),cuts=[];
  const faces=[],near=new Set();
  for(const i of ids){
    const {x,y,z}=points[i].p;
    if(z>.04&&abs(abs(x-axis)-half)<.021&&y>height-.018&&y<height+.013)near.add(i);
  }
  const edge=(i,j)=>{
    const a=points[i],b=points[j];
    if(!a||!b||lipEdge.getX(i)||lipEdge.getX(j))return 0;
    const fine=near.has(i)||near.has(j);
    const len=a.p.distanceToSquared(b.p);
    if(len<=(fine?.0032:.0115)**2)return 0;
    const key=min(i,j)*count+max(i,j);
    if(splits.has(key))return splits.get(key);
    const mid=count+cuts.length;
    cuts.push([i,j]);
    splits.set(key,mid);
    return mid;
  };
  // Split long edges only. A short, unsplit neighbour then still sees a
  // complete triangle edge. This also avoids retessellating the lip bands.
  const one=(a,b,c,d)=>faces.push(a,d,c,d,b,c);
  const two=(a,b,c,d,e)=>faces.push(a,d,c,d,b,e,d,e,c);
  for(let k=0;k<index.length;k+=3){
    const a=index[k],b=index[k+1],c=index[k+2];
    const d=edge(a,b),e=edge(b,c),f=edge(c,a);
    if(d&&e&&f)faces.push(a,d,f,b,e,d,c,f,e,d,e,f);
    else if(d&&e)two(a,b,c,d,e);
    else if(e&&f)two(b,c,a,e,f);
    else if(f&&d)two(c,a,b,f,d);
    else if(d)one(a,b,c,d);
    else if(e)one(b,c,a,e);
    else if(f)one(c,a,b,f);
    else faces.push(a,b,c);
  }

  const geo=new BufferGeometry();
  for(const [key,src] of Object.entries(source.attributes)){
    const size=src.itemSize,arr=new src.array.constructor((count+cuts.length)*size);
    // articulate() has unpacked these three actors into separate attributes.
    arr.set(src.array);
    const rigid=key==='skinIndex'||key==='skinWeight';
    if(!rigid)for(let i=0;i<cuts.length;i++){
      const [a,b]=cuts[i];
      for(let k=0;k<size;k++){
        const u=arr[size*a+k],v=arr[size*b+k];
        arr[size*(count+i)+k]=(u+v)*.5;
      }
    }
    geo.setAttribute(key,new BufferAttribute(arr,size,src.normalized));
  }
  const {position:pos,normal:norm,skinWeight,skinIndex}=geo.attributes;
  // A neck edge can interpolate different palettes (and even different
  // orders of the same joints). Coalesce them before quantizing weights.
  const blend=new Map();
  function skin(i,j,k){
    blend.clear();
    for(const v of [i,j])for(let lane=0;lane<4;lane++){
      const id=skinIndex.getComponent(v,lane),w=skinWeight.getComponent(v,lane);
      if(w)blend.set(id,(blend.get(id)||0)+w);
    }
    const entries=[...blend].sort((a,b)=>b[1]-a[1]||a[0]-b[0]).slice(0,4);
    const sum=entries.reduce((s,v)=>s+v[1],0);
    let assigned=0;
    for(let lane=3;lane>=0;lane--){
      const v=entries[lane],weight=v?v[1]/sum:0;
      skinIndex.setComponent(k,lane,v?v[0]:0);
      skinWeight.setComponent(k,lane,lane?weight:1-assigned);
      assigned+=skinWeight.getComponent(k,lane);
    }
  }
  const set=(attr,i,v)=>attr.setXYZ(i,v.x,v.y,v.z);
  const d=new Vector3(),v=new Vector3(),normal=new Vector3();
  for(const i of ids){
    const {fair,n}=points[i];
    set(pos,i,fair);
    if(n.lengthSq()>.8)set(norm,i,n);
  }
  for(let k=0;k<cuts.length;k++){
    const [i,j]=cuts[k],a=points[i],b=points[j];
    skin(i,j,count+k);
    d.subVectors(b.fair,a.fair);
    v.lerpVectors(a.fair,b.fair,.5);
    normal.addVectors(a.n,b.n).normalize();
    // Endpoint tangents determine the sagitta, bounded around creases.
    const rise=MathUtils.clamp((b.n.dot(d)-a.n.dot(d))*.125,-.0015,.0019);
    v.addScaledVector(normal,rise);
    set(pos,count+k,v);set(norm,count+k,normal);
  }
  modelEyes(model,pos,norm,near,count,smoothstep,Vector3);
  geo.setIndex(faces);
  return geo;
}

// Shoulder-length hair follows the preceding step with a small delay. No
// motion is generated at rest. The near and far poses agree at the roots.
export function followHair(flow,rig,dt,low){
  if(low||rig.pose!=='walk'||!dt){flow.x=flow.y=0;return;}
  const pace=Math.min(1,rig.speed/4.4);
  const phase=rig.cycle*2*Math.PI;
  const sway=Math.sin(phase-.88)*pace*.0056;
  // The lower sweep trails a head turn, even when the feet have stopped.
  const turn=signedUnit(rig.heading||0)*.0052-.009*signedUnit((rig.turn||0)/3.5)
    -.0052*(rig.presence?.look||0)-.024*(rig.storyTurn||0);
  const lift=.0047*signedUnit(rig.accel||0)+.0029*pace*Math.cos(phase*2);
  const w=1-Math.exp(-dt*13);
  flow.x+=(sway+turn-flow.x)*w;
  flow.y+=(lift-flow.y)*w;
}
const signedUnit=t=>max(-1,min(t,1));
