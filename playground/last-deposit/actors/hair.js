// Groomed locks follow the original scalp, rather than an ellipsoid. The
// projection grid is temporary and built only when a new close rig is seen.
import {Vector3 as V, Ray, Triangle, Color, MathUtils} from 'three';
const {sin,cos,PI,max,min,abs,floor}=Math;
const {lerp,smoothstep}=MathUtils;

function scalp(source,center){
  const {position,normal}=source.attributes,ix=source.index.array;
  const size=12,bins=Array.from({length:6*size*size},()=>[]);
  const bin=t=>max(0,min(size-1,floor((t+1)*size*.5)));
  const verts=[],norms=[];
  function vertex(i){
    if(!verts[i]){
      verts[i]=new V().fromBufferAttribute(position,i).sub(center);
      norms[i]=new V().fromBufferAttribute(normal,i);
    }
    return verts[i];
  }
  // Six gnomonic views. The projection of a triangle is a triangle, so
  // each ray need only inspect the small list of faces under its own bin.
  for(let i=0;i<ix.length;i+=3){
    if(position.getY(ix[i])<1.427)continue;
    const a=vertex(ix[i]),b=vertex(ix[i+1]),c=vertex(ix[i+2]);
    for(let face=0;face<6;face++){
      const axis=face%3,d=face<3?1:-1,t=(axis+1)%3,s=(axis+2)%3;
      const A=d*a.getComponent(axis),B=d*b.getComponent(axis),C=d*c.getComponent(axis);
      if(min(A,B,C)<.008)continue;
      const ax=a.getComponent(t)/A,bx=b.getComponent(t)/B,cx=c.getComponent(t)/C;
      const ay=a.getComponent(s)/A,by=b.getComponent(s)/B,cy=c.getComponent(s)/C;
      const l=min(ax,bx,cx),r=max(ax,bx,cx),lo=min(ay,by,cy),hi=max(ay,by,cy);
      if(l>1||r< -1||lo>1||hi< -1)continue;
      for(let u=bin(l);u<=bin(r);u++)for(let w=bin(lo);w<=bin(hi);w++)bins[(face*size+u)*size+w].push(i);
    }
  }
  const ray=new Ray(),hit=new V(),bar=new V();
  return (dir,p,n)=>{
    const x=abs(dir.x),y=abs(dir.y),z=abs(dir.z),axis=x>y&&x>z?0:y>z?1:2;
    const face=axis+(dir.getComponent(axis)<0?3:0),w=max(x,y,z);
    const u=bin(dir.getComponent((axis+1)%3)/w),v=bin(dir.getComponent((axis+2)%3)/w);
    ray.direction.copy(dir).normalize();
    let closest=Infinity,best=-1;
    for(const i of bins[(face*size+u)*size+v]){
      if(!ray.intersectTriangle(verts[ix[i]],verts[ix[i+1]],verts[ix[i+2]],false,hit))continue;
      const dist=hit.lengthSq();
      if(dist<closest){p.copy(hit);closest=dist;best=i;}
    }
    if(best<0)return false;
    const a=ix[best],b=ix[best+1],c=ix[best+2];
    Triangle.getBarycoord(p,verts[a],verts[b],verts[c],bar);
    n.copy(norms[a]).multiplyScalar(bar.x).addScaledVector(norms[b],bar.y).addScaledVector(norms[c],bar.z).normalize();
    if(n.dot(p)<0)n.negate();
    p.add(center);
    return true;
  };
}

export function groom(source,model,head,emit,indices,start,random){
  const long=model==='mina',silver=model==='elder',cap=model==='patrol',hero=model==='joon';
  const center=new V(0,1.655,hero||long?-.021:-.007),project=scalp(source,center);
  const pigment=new Color(silver?0xb4aeaa:long?0x201e20:model==='student'?0x1e1b1a:0x262322);
  const flow=new Array(start*4).fill(0),fiber=new Array(start*2).fill(0);
  const p=Array.from({length:13},()=>new V()),n=p.map(()=>new V());
  const t=new V(),across=new V(),q=new V(),direction=new V(),normal=new V(),avg=new V();
  let vert=start;
  function lock(count,guide,width,rise,tone,loose=false){
    const phase=random()*PI*2,bias=(random()-.5)*.25;
    for(let j=0;j<=count;j++){
      const u=j/count;
      guide(u,direction);
      if(!project(direction,p[j],n[j]))return;
      if(!long&&abs(p[j].x)>.066&&p[j].y<1.683&&p[j].z>-.052&&p[j].z<.021){
        count=j-1;
        if(count<3)return;
        break;
      }
      // Never connect a strand across a gap to the ear, neck or shoulder.
      if(j&&p[j].distanceToSquared(p[j-1])>.00165)return;
    }
    const first=vert;
    for(let j=1;j<count;j++){
      // Fair over the corners of the low-poly scan without lifting the roots.
      const smooth=avg.addVectors(p[j-1],p[j+1]).multiplyScalar(.5);
      p[j].lerp(smooth,.205);
    }
    for(let j=0;j<=count;j++){
      const u=j/count,bow=sin(PI*u),swell=sin(PI*(u*.981+.009));
      const root=smoothstep(u,0,.32);
      // Set broad locks almost flush, reserving the higher silhouette
      // for a few much finer flyaways.
      const lift=rise*(loose?.79:.58)*bow*root*(1+.108*sin(phase+u*6.3))-.0012+.0011*u;
      t.subVectors(p[min(count,j+1)],p[max(0,j-1)]).normalize();
      avg.copy(n[j]).multiplyScalar(2).add(n[max(0,j-1)]).add(n[min(count,j+1)]).normalize();
      across.crossVectors(t,avg).normalize();
      t.crossVectors(avg,across).normalize();
      // Ease the root under the original hairline and split the tips.
      const w=width*(loose?.12+.68*bow:.10+.92*swell)*(.38+.62*root)*(1-.83*u**3);
      const curl=rise*((loose?.53:.26)*sin(u*5.6+phase)+bias)*bow;
      for(const side of [-1,1]){
        q.copy(p[j]).addScaledVector(avg,lift).addScaledVector(across,w*side+curl);
        normal.copy(avg).addScaledVector(across,side*(loose?.035:.105)+bias*.6)
          .addScaledVector(t,(u-.5)*.24).normalize();
        emit(q,normal,head,pigment,tone*(.66+.28*bow+.062*side));
        flow.push(Math.round(t.x*127),Math.round(t.y*127),Math.round(t.z*127),side*127);
        fiber.push(Math.round(u*65535),Math.round(phase*65535/(PI*2)));
        vert++;
      }
      if(j){
        const k=first+2*j;
        indices.push(k-2,k,k+1,k-2,k+1,k-1);
      }
    }
  }

  // Overlapping comb sections on the occipital ridge and the shorter
  // tapered undercut. The top row radiates from an off-centre crown.
  const offset=hero?.31:model==='tae'?-.26:model==='student'?.12:0;
  for(let row=cap?1:0;row<2;row++){
    const lower=row===1,locks=cap?41:lower?63:58;
    for(let i=0;i<locks;i++){
      const x=((i+random()*.79)/locks-.5)*2;
      const theta=x*(cap?1.03:lower?1.30:1.81);
      const top=cap?1.885+.088*random():lower?(long?.84:.89)+.48*random():.01+.40*random();
      const bottom=cap?2.226-.21*x*x:(lower?(long?2.31:2.19)-.52*x*x:1.42-.13*x*x)+random()*.12;
      if(bottom-top<.085)continue;
      const bend=.080*sin(theta*4.7+offset)+.050*(random()-.5);
      const path=(u,d)=>{
        const a=lerp(top,bottom,u),swirl=long?.033*sin(6*u+theta*3):
          lower?.04*x+.12*offset:.34*sin(2.8*x)+.76*offset;
        // The back of a swept cut folds in toward the nape. Match the
        // flow of the short hair underneath rather than radiating out.
        const gather=long||cap?0:(lower?.15:.32)*sin(x*2.7)*u;
        const b=theta+swirl*(1-u)+bend*sin(u*PI)-gather;
        d.set(sin(a)*sin(b),cos(a),-sin(a)*cos(b));
      };
      const w=(.00112+.00173*random())*(cap?.62:silver?.40:1);
      const lift=(lower?.0019:.0043)*(silver?.64:1)*(.81+.60*random());
      const tone=.67+.46*random();
      lock(cap?4:lower?6:8,path,w,lift,tone);
      if(!cap&&random()<.51)lock(6,path,.00022+.00026*random(),lift+.0018+random()*.0027,tone*1.06,true);
    }
  }
  // The part meanders towards the crown. At the temples the locks curl
  // back over the ear. Keep the front fringe above the authored hairline.
  if(!cap)for(const side of [-1,1]){
    const many=hero?63:long?44:46;
    const part=hero?.012:long?.003:model==='tae'?.028:model==='student'?-.019:0;
    for(let i=0;i<many;i++){
      const station=(i+random()*.72)/many;
      const front=smoothstep(station,.46,1);
      const z0=lerp(-.096,model==='tae'?.169:.193,station**1.18)+.024*(random()-.5),wave=.008*sin(11*station+side*.53);
      const root=part+.007*sin(station*3+.6)+.012*(random()-.5);
      const arc=(long?1.60:1.455)+.15*random()-.22*front;
      const path=(u,d)=>{
        const a=u*arc;
        const sweep=(long?.004:.022)*sin(PI*u);
        d.set(root*cos(a)+side*(.106*sin(a)+.38*wave*sin(PI*u)),
          .132*cos(a),z0*(1-.54*u*u)-sweep-.036*u*u+.53*wave);
      };
      const lift=(silver?.0027:long?.0047:.0053)*(.64+.87*random())*(1.-.32*front);
      const tint=.76+.40*random();
      // Along the forehead a wide ribbon reads as a dark hard-edged
      // strip against the bright part. Use tapered wisps across the part
      // and keep the heavier clumps underneath the swept-back hair.
      const fine=hero||model==='tae';
      const scale=fine?lerp(.59,.13,smoothstep(station,.19,.78)):silver?.40:.77;
      lock(10,path,(.00139+.00149*random())*scale*(1.-.45*front),lift*(fine?.92:1),tint);
      if(random()<.62)lock(9,path,.00014+.00019*random(),lift+.0013+.0035*random(),tint*1.07,true);
    }
  }
  // Run the front section from the actual part, back over the crown.
  // Its roots tuck into the silhouette. Separate tapers break up the
  // hard corner of the scan where the front and profile maps overlap.
  if(hero||model==='tae'||long)for(const side of [-1,1]){
    const count=long?28:hero?29:21;
    for(let i=0;i<count;i++){
      const u=(i+random()*.85)/count;
      const root=long?.003:hero?.012:.021;
      const bend=random()-.5;
      const path=(a,d)=>{
        const bow=sin(PI*a),v=a*a;
        if(long){
          // The temple section runs past the part and sweeps back over
          // the ear. Stop at the jaw so all strands share the head bone.
          d.set(root+side*(.019+.066*a+.015*u+.028*bow),
            .096-.182*a+.019*bow+.023*u,
            .119-.094*a-.068*u+.007*bow*bend);
        }else{
          const sweep=hero?.044:.019;
          d.set(root+side*(.066*u+.016*a)+sweep*bow*(1-u)+.018*bend-.024*v,
            (hero?.084:.073)+.059*a+.022*bow-.018*u+.038*bend,
            .107-.158*v-.058*u+.027*bend);
        }
      };
      const rise=(long?.0065:hero?.0052:.0058)*(.68+.63*random());
      const tone=(long?.72:.83)+random()*.49;
      lock(11,path,(long?.00094:.00043)+.00079*random(),rise,tone);
      if(i%2===0)lock(10,path,.00016+.00018*random(),rise+.0015,tone*1.05,true);
    }
  }
  return {flow,fiber};
}

// The vertex tangent travels with the skinned lock, independent of camera
// motion. Filter the fine fibres as their projected spacing becomes subpixel.
export function shadeLocks(shader,wet){
  shader.uniforms.hairMoisture=wet;
  const varying='varying vec4 vLock; varying vec2 vFiber;\n';
  shader.vertexShader=varying+'attribute vec4 lockDir; attribute vec2 fiberUV;\n'+shader.vertexShader
    .replace('#include <skinnormal_vertex>',`
      #include <skinnormal_vertex>
      vFiber=fiberUV;
      vLock=lockDir;
      #ifdef USE_SKINNING
        vLock.xyz=normalMatrix*mat3(skinMatrix)*lockDir.xyz;
      #endif
    `);
  shader.fragmentShader=varying+'uniform float hairMoisture;\n'+shader.fragmentShader
    .replace('#include <color_fragment>',`
      #include <color_fragment>
      bool isLock=bindPoint.y>1.4;
      float glintStrand=0., bendStrand=0.;
      if(isLock){
        float phase=vFiber.y*6.2831853;
        float wave=vLock.w*8.+phase+1.13*sin(vFiber.x*4.+phase);
        float attenuation=1.-smoothstep(1.1,3.5,fwidth(wave));
        vec2 coord=vec2(phase*31.2+wave*.543+vFiber.x*.65,phase*19.5+vFiber.x*2.4);
        float strandNoise=texture2D(skinGrain,coord/256.).g;
        float fine=texture2D(skinGrain,(coord*vec2(2.2,2.65)+12.)/256.).g;
        glintStrand=.40*attenuation*sin(wave+phase)+1.42*(strandNoise-.5)+1.4*(fine-.5);
        bendStrand=.139*glintStrand+.052*cos(phase+vFiber.x*5.);
        float split=.13+.41*abs(vLock.w)+.19*smoothstep(.54,1.,vFiber.x);
        float openFiber=strandNoise+.24*(fine-.5);
        if(openFiber<split*min(1.,.41+.66*attenuation))discard;
        diffuseColor.rgb*=max(.21,1.+.48*glintStrand-.12*abs(vLock.w))*(1.-.12*hairMoisture);
      }
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      if(isLock)roughnessFactor=.589+.043*glintStrand-.068*hairMoisture;
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      if(isLock)normal=normalize(normal+cross(normal,normalize(vLock.xyz))*bendStrand);
    `).replace('#include <opaque_fragment>',`
      if(isLock){
        vec3 strand=normalize(vLock.xyz),eye=normalize(vViewPosition);
        // Elongate the light along each bundle instead of scattering a
        // collection of unrelated round specular spots across the crown.
        float angle=dot(strand,eye);
        float streak=exp(-8.*angle*angle);
        outgoingLight*=.677+.146*streak+.084*glintStrand;
        outgoingLight+=reflectedLight.directSpecular*(.18+.095*hairMoisture)*streak;
      }
      #include <opaque_fragment>
    `);
}
