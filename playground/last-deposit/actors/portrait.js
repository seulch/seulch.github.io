// Near heads use curved edge midpoints. Keep the original UV islands, skin
// weights and mouth topology. The source mesh stays intact for the far LOD.
const {abs,min,max}=Math;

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
  // Fair only the crown and the outer jaw contour. A light pass keeps
  // the artist's part, hairline and cheekbones, without planar highlights.
  for(const a of welded.values()){
    a.n.normalize();
    const {x,y,z}=a.p;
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

  const splits=new Map(),cuts=[],faces=[];
  const edge=(i,j)=>{
    const a=points[i],b=points[j];
    if(!a||!b||lipEdge.getX(i)||lipEdge.getX(j))return 0;
    const key=min(i,j)*count+max(i,j);
    if(splits.has(key))return splits.get(key);
    const len=a.p.distanceToSquared(b.p);
    const mid=len>.0115**2?count+cuts.length:0;
    if(mid)cuts.push([i,j]);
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
