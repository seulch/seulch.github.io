// A close LOD, generated once from each rig's rest pose. Tapered hair clumps
// and the articulated grip share a single skinned mesh and one morph channel.
// Traffic and distant pedestrians retain the original low-detail hands.
import * as T from 'three';
import {shadeStandard} from '../street-shadows.js';

const cache=new Map();
const detailMaterial=new T.MeshStandardMaterial({
  vertexColors:true,roughness:.59,metalness:0,envMapIntensity:.46,side:T.DoubleSide
});
const skinGrain={value:null};
detailMaterial.onBeforeCompile=shader=>{
  shader.uniforms.skinGrain=skinGrain;
  shader.vertexShader='varying vec3 bindPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    bindPoint=position;
  `);
  shader.fragmentShader='varying vec3 bindPoint; uniform sampler2D skinGrain;\n'+
    shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      if(bindPoint.y<1.2){
        vec2 st=vec2(bindPoint.z+.38*bindPoint.x,bindPoint.y);
        vec2 pores=texture2D(skinGrain,st*5.42).rg-.5;
        diffuseColor.rgb*=vec3(.94,.84,.82)*(1.+.107*pores.x+.078*pores.y);
      }
    `);
  shadeStandard(shader);
};
const skinColors={joon:0xd9a78e,tae:0xd2a088,mina:0xe4b49d,patrol:0xd6a083,elder:0xbc886b,student:0xd49c80};
const {sin,cos,PI,min,max,abs}=Math;
const V=T.Vector3;

function closeGeometry(body,model) {
  const source=body.geometry;
  const {position,normal,_cloth}=source.attributes;
  const positions=[],colors=[],normals=[],joints=[],weights=[],indices=[],grip=[],flexNormal=[];
  const wrist=body.skeleton.bones.map(b=>b.name);
  const origin=j=>new V().setFromMatrixPosition(body.skeleton.boneInverses[j].clone().invert());
  let seed=1317+model.charCodeAt(0);
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const pig=new T.Color(skinColors[model]);
  function emit(p,n,bone,col,tint,other=p,turn=n) {
    positions.push(p.x,p.y,p.z);
    normals.push(n.x,n.y,n.z);
    joints.push(bone,0,0,0);
    weights.push(255,0,0,0);
    colors.push(col.r*tint,col.g*tint,col.b*tint);
    grip.push(other.x-p.x,other.y-p.y,other.z-p.z);
    flexNormal.push(turn.x-n.x,turn.y-n.y,turn.z-n.z);
  }
  function bridge(start,count,sides) {
    for(let i=0;i<count-1;i++)for(let j=0;j<sides;j++) {
      const a=start+i*sides+j,b=start+i*sides+(j+1)%sides;
      indices.push(a,b,b+sides,a,b+sides,a+sides);
    }
  }

  for(const d of [1,-1]) {
    const bone=wrist.indexOf(d===1?'HandL':'HandR');
    const base=origin(bone);
    const scale=model==='mina'||model==='patrol'?.89:1;
    const point=(x,y,z)=>new V(d*x,y,z).multiplyScalar(scale).add(base);
    const width=.029;
    const section=[
      [.035,.021,.025,-.002,-.004,.27],[.01,width*.94,.033,0,0,.48],
      [-.009,width,.035,0,.004,.61],[-.018,width*.95,.037,0,.004,.72],
      [-.037,width*.83,.041,-.001,.004,.85],[-.055,.021,.044,0,.005,.81],
      [-.066,.018,.044,0,.005,.83],[-.073,.016,.043,.001,.005,.90],
      [-.078,.012,.041,.001,.005,.69],[-.083,.006,.037,0,.005,.49],
      [-.085,.002,.024,0,.004,.41]
    ];
    const start=positions.length/3;
    // Four shallow tendons run toward the knuckles on the back of each hand.
    for(const [y,rx,rz,x,z,tint] of section)for(let k=0;k<32;k++) {
      const a=2*PI*k/32,u=cos(a),v=sin(a),tz=z+rz*v;
      const ridge=max(0,u)*T.MathUtils.smoothstep(-y,.013,.061),phase=(tz-.034)*330;
      const knuckle=T.MathUtils.smoothstep(-y,.058,.074);
      const n=new V(d*u,-knuckle*.31,v*rx/rz+.21*ridge*sin(phase)).normalize();
      const bump=ridge*cos(phase);
      emit(point(x+rx*u+bump*(.00085+.00063*knuckle),y,tz),n,bone,pig,tint*(.94+.04*u+.046*bump));
    }
    bridge(start,section.length,32);

    // Four three-segment fingers. Rest and grip have the same phalanx
    // lengths. Crease rings and knuckles catch highlights on flexion.
    for(let f=0;f<4;f++) {
      const length=[.069,.078,.071,.058][f];
      const root=-.073+[0,-.002,.001,.008][f];
      const spread=.03-.019*f;
      const radius=[.0107,.011,.0103,.0094][f];
      const rows=[[0,.78,.62],[.13,1.08,.78],[.21,1.02,.87],[.41,.88,.76],[.48,.99,.91],
        [.54,.91,.77],[.73,.84,.85],[.79,.88,.87],[.92,.78,.91],[.975,.54,.83],[1,.07,.70]];
      const start=positions.length/3;
      let ax=.004,ay=root,bx=.004,by=root,last=0;
      for(const [u,r,tint] of rows) {
        const a=.1+.092*f+.24*u+.29*T.MathUtils.smoothstep(u,.36,.78);
        const b=.48+1.44*T.MathUtils.smoothstep(u,.23,.49)+1.18*T.MathUtils.smoothstep(u,.65,.87);
        const segment=length*(u-last);
        ax-=segment*sin(a);ay-=segment*cos(a);
        bx-=segment*sin(b);by-=segment*cos(b);last=u;
        for(let k=0;k<10;k++) {
          const angle=PI*k/5,w=radius*r,rx=cos(angle),rz=sin(angle);
          const z=spread+w*rz+.004;
          const p=point(ax+w*cos(a)*rx,ay-w*sin(a)*rx,z+.129*spread*u);
          const q=point(bx+w*cos(b)*rx,by-w*sin(b)*rx,z);
          const n=new V(d*cos(a)*rx,-sin(a)*rx,rz);
          const m=new V(d*cos(b)*rx,-sin(b)*rx,rz);
          const nail=u>.76&&u<.98&&rx>.7;
          emit(p,n,bone,pig,tint*(nail?1.14:.86+.086*rx-.058*abs(rz)),q,m);
        }
      }
      bridge(start,rows.length,10);
    }
    const thumb=positions.length/3;
    const rows=[
      [-.002,-.014,.009,.008],[-.009,-.025,.019,.018],[-.016,-.041,.030,.019],
      [-.025,-.052,.040,.015],[-.03,-.065,.046,.0125],
      [-.033,-.074,.049,.0129],[-.035,-.085,.05,.0113],[-.035,-.09,.049,.007],
      [-.035,-.092,.049,.002]
    ];
    for(const [i,[x,y,z,w]] of rows.entries())for(let k=0;k<8;k++) {
      const a=k*PI/4,dx=w*cos(a),dz=w*sin(a),bend=i/(rows.length-1);
      const n=new V(d*cos(a),-.42*cos(a)+.35*sin(a),sin(a)).normalize();
      const p=point(x+dx,y-.4*dx+.36*dz,z+dz);
      const q=point(x+dx-.008*bend,y-.4*dx+.36*dz-.004*bend,z+dz-.033*bend*bend);
      emit(p,n,bone,pig,.76+.056*sin(a),q,n);
    }
    bridge(thumb,rows.length,8);
  }

  // Use the actual crown triangles as roots, including their smoothed normals.
  // Small curved ribbons are sufficient to break the hard polygon silhouette.
  const head=wrist.indexOf('Head');
  if(model!=='patrol') {
    const silver=model==='elder',long=model==='mina';
    const color=new T.Color(silver?0xbcb7b2:0x292526);
    const p=new V(),n=new V(),t=new V(),v=new V(),bitangent=new V(),q=new V();
    const idx=source.index.array;
    for(let i=0;i<idx.length;i+=3) {
      const a=idx[i],b=idx[i+1],c=idx[i+2];
      if(position.getY(a)<1.56)continue;
      p.fromBufferAttribute(position,a).add(v.fromBufferAttribute(position,b))
        .add(v.fromBufferAttribute(position,c)).multiplyScalar(1/3);
      const high=p.y>1.707+.009*sin(p.x*23);
      const back=p.z<-.063&&p.y>(long?1.56:1.605);
      if(!high&&!back&&!(p.y>1.661&&p.z<.006))continue;
      if(random()>.83||p.z>.046&&p.y<1.737)continue;
      n.fromBufferAttribute(normal,a).add(v.fromBufferAttribute(normal,b))
        .add(v.fromBufferAttribute(normal,c)).normalize();
      const length=(.012+random()*.018)*(silver?.62:1);
      const main=sin(36*p.x+13*p.z+19*p.y);
      const swept=high?-.68:.24;
      t.set(main*.46+swept+.21*(random()-.5),-1,high?-.88:-.13);
      t.addScaledVector(n,-t.dot(n)).normalize();
      bitangent.crossVectors(t,n).normalize();
      const rise=.0022+random()*.0046;
      const width=(.00016+random()*.00056)*(silver?.72:1);
      const tint=.38+random()*.48+.12*main;
      const first=positions.length/3;
      for(let j=0;j<4;j++) {
        const u=j/3,arc=sin(PI*u);
        const lift=rise*(.85*arc+u*.53)-u*u*length*length*3.15-.00065;
        q.copy(p).addScaledVector(t,u*length).addScaledVector(n,lift);
        for(const side of [-1,1]) {
          const nn=v.copy(n).addScaledVector(bitangent,.13*side).addScaledVector(t,u*.24).normalize();
          const pt=offset.copy(q).addScaledVector(bitangent,width*side*(1-u*.98)+main*.002*arc);
          emit(pt,nn,head,color,tint*(.86+.21*arc));
        }
        if(j) {
          const k=first+2*j;
          indices.push(k-2,k,k+1,k-2,k+1,k-1);
        }
      }
    }
  }
  // Ring winding reverses across the mirrored hand. Align triangle normals
  // to the authored surface normals before Three applies its backface flip.
  const u=new V(),v=new V(),w=new V(),nn=new V();
  for(let i=0;i<indices.length;i+=3) {
    const a=indices[i],b=indices[i+1],c=indices[i+2];
    u.fromArray(positions,3*a);v.fromArray(positions,3*b).sub(u);
    w.fromArray(positions,3*c).sub(u);
    if(v.cross(w).dot(nn.fromArray(normals,3*a))<0) {
      indices[i+1]=c;indices[i+2]=b;
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setAttribute('skinIndex',new T.Uint8BufferAttribute(joints,4));
  geometry.setAttribute('skinWeight',new T.Uint8BufferAttribute(weights,4,true));
  geometry.morphAttributes.position=[new T.Float32BufferAttribute(grip,3)];
  geometry.morphAttributes.normal=[new T.Float32BufferAttribute(flexNormal,3)];
  geometry.morphTargetsRelative=true;
  geometry.setIndex(indices);
  const close=new T.BufferGeometry();
  for(const key of Object.keys(source.attributes))close.setAttribute(key,source.attributes[key]);
  const filtered=[],index=source.index.array;
  // Tuck the cut edge inside the new wrist. The low-detail scanned hand is
  // wider than the posed palm and otherwise leaves a jagged band of skin.
  const taper=position.clone();
  close.setAttribute('position',taper);
  const left=origin(wrist.indexOf('HandL')),right=origin(wrist.indexOf('HandR'));
  const end=left.y-.034;
  for(let i=0;i<position.count;i++){
    if(_cloth.getX(i)<.5)continue;
    const y=position.getY(i),x=position.getX(i),j=x<0?right:left;
    if(y>=j.y+.011||y<end)continue;
    const weight=.30+.70*T.MathUtils.smoothstep(y-j.y,-.013,.011);
    taper.setX(i,j.x+weight*(x-j.x));
    taper.setZ(i,j.z+weight*(position.getZ(i)-j.z));
  }
  const remove=k=>position.getY(k)<end&&_cloth.getX(k)>.5;
  for(let i=0;i<index.length;i+=3) {
    if(!remove(index[i])&&!remove(index[i+1])&&!remove(index[i+2]))filtered.push(index[i],index[i+1],index[i+2]);
  }
  close.setIndex(filtered);
  return {geometry,close,far:source};
}
const offset=new V();

export function characterDetail(rig,low,surfaceGrain) {
  if(!rig.details&&!low) {
    skinGrain.value ||= surfaceGrain();
    const {model,body}=rig;
    if(!cache.has(model))cache.set(model,closeGeometry(body,model));
    const {geometry,close,far}=cache.get(model);
    const mesh=new T.SkinnedMesh(geometry,detailMaterial);
    mesh.name='Strands and hands';
    mesh.bind(body.skeleton,body.bindMatrix);
    mesh.castShadow=mesh.receiveShadow=true;
    mesh.boundingSphere=body.boundingSphere;
    body.parent.add(mesh);
    rig.details={mesh,close,far};
  }
  if(!rig.details)return;
  const {mesh,close,far}=rig.details;
  rig.body.geometry=low?far:close;
  mesh.visible=!low;
  const curl=T.MathUtils.smoothstep(rig.speed,.8,4)*.42;
  mesh.morphTargetInfluences[0]=max(curl,rig.aim,rig.pose==='sit'?.41:0);
}
