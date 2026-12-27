// The four world vertices of each ground-floor pane are the source of truth
// for both the glass damage and the reflected camera. No second map.
const {abs,min,max,hypot,sin,cos,PI}=Math;
export function panes(batch){
  const out=[],{v,colors}=batch;
  for(let i=0;i<v.length;i+=12){
    const x=(v[i]+v[i+3])*.5,z=(v[i+2]+v[i+5])*.5;
    const nx=colors[i],nz=colors[i+2],bottom=v[i+1],top=v[i+7];
    const radius=hypot(x-v[i],z-v[i+2]);
    if(radius<.03||top<bottom+.05)continue;
    out.push({x,z,nx,nz,radius,bottom,top,index:i/3});
  }
  return out;
}

// The crack must be confined to the struck leaf. Posts, solid spandrels,
// cabinets behind the glass and deeply recessed lobbies don't transmit a hit.
export function strike(p,event){
  if(event.material!=='wall'||event.approach<=5||p.bottom>.85||p.top<.42)return null;
  const {nx,nz}=p;
  if(event.nx*nx+event.nz*nz<.91)return null;
  const x=event.x-p.x,z=event.z-p.z,depth=x*nx+z*nz,u=x*nz-z*nx;
  if(depth<-.09||depth>.235||abs(u)>p.radius-.022)return null;
  const force=min(1,(event.approach-5)/18);
  const y=max(p.bottom+.02,min(p.top-.02,.56+.147*force));
  return {x:event.x,z:event.z,y,force,depth:abs(depth),u};
}
function writeCrack(p,hit){
  const data=p.crack;
  for(let i=0;i<4;i++){
    const x=(i===1||i===2?p.radius:-p.radius)-hit.u;
    data.setXYZW(p.index+i,x,(i>=2?p.top:p.bottom)-hit.y,.42+hit.force*1.54,hit.x*.42+hit.z*.36);
  }
  data.needsUpdate=true;
}
export function safetyGlass(T){
  const sectors=new Map(),marks=[];
  function bind(q,batch,mesh){
    const list=panes(batch);
    const data=new T.BufferAttribute(new Float32Array(batch.v.length/3*4),4);
    mesh.geometry.setAttribute('crack',data);
    for(const p of list){
      p.crack=data;
      for(const m of marks){
        if(abs(m.x-p.x)>p.radius+.3||abs(m.z-p.z)>p.radius+.3)continue;
        const hit=strike(p,m);
        if(hit)writeCrack(p,hit);
      }
    }
    sectors.set(q,list);
  }
  function hit(event){
    if(event.material!=='wall'||event.approach<=5)return false;
    let best,leaf;
    for(const list of sectors.values())for(const p of list){
      if(abs(p.x-event.x)>p.radius+.3||abs(p.z-event.z)>p.radius+.3)continue;
      const h=strike(p,event);
      if(h&&(!best||h.depth<best.depth)){best=h;leaf=p;}
    }
    if(!leaf)return false;
    if(leaf.crack.getZ(leaf.index)>=.42+best.force*1.54-.01)return false;
    writeCrack(leaf,best);
    marks.push({material:'wall',approach:event.approach,nx:event.nx,nz:event.nz,x:event.x,z:event.z});
    if(marks.length>64)marks.shift();
    return true;
  }
  return {sectors,bind,hit};
}

// A single fracture field is scaled in metres and rotated independently on
// each sheet. Fine splinters disappear into mip levels with distance.
export function fractureMap(T){
  const sheet=document.createElement('canvas');sheet.width=sheet.height=768;
  const c=sheet.getContext('2d');
  c.translate(384,384);c.lineJoin='round';
  let seed=10169;
  function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
  function line(x,y,a,len,w,bright,fork){
    const n=6+Math.floor(rand()*7);
    c.beginPath();c.moveTo(x,y);c.lineWidth=w;c.strokeStyle='rgba(255,255,255,'+bright+')';
    for(let i=0;i<n;i++){
      const b=a+(rand()-.5)*.37,r=len/n;
      x+=cos(b)*r;y+=sin(b)*r;
      c.lineTo(x,y);
    }
    c.stroke();
    if(fork)line(x,y,a+(rand()-.5)*1.7,len*.63,w*.59,.66,false);
  }
  for(let i=0;i<31;i++){
    const a=2*PI*(i+rand()*.77)/31,len=68+rand()**1.8*291;
    line(0,0,a,len,.8+rand()*1.91,.47+rand()*.52,len<180);
    for(let j=0;j<11;j++){
      const r=rand()**1.6*len;
      line(r*cos(a),r*sin(a),a+rand()*2.52-1.26,10+rand()*(13+r*.39),.56+rand()*1.07,.35+rand()*.48,false);
    }
  }
  for(let i=0;i<9;i++){
    const r=9+i*i*2.62;
    for(let j=0;j<29;j++){
      if(rand()<i*.062)continue;
      const a=j*2*PI/29;
      line(cos(a)*r,sin(a)*r,a+1.695+(rand()-.5)*.45,r*.24,1+rand(),.36+rand()*.6,false);
    }
  }
  return new T.CanvasTexture(sheet);
}

// Reflect the eye through the chosen sheet. The frustum starts on that
// plane, so objects inside the shop cannot appear outside in its reflection.
export function aimMirror(camera,eye,p,left,right,low,high){
  const {nx,nz,x,z}=p;
  const d=(eye.x-x)*nx+(eye.z-z)*nz;
  const u=(eye.x-x)*nz-(eye.z-z)*nx;
  camera.position.set(eye.x-2*d*nx,eye.y,eye.z-2*d*nz);
  camera.lookAt(camera.position.x+nx,eye.y,camera.position.z+nz);
  camera.near=d;camera.far=d+132;
  // Camera right is the negative of the facade's left-to-right axis.
  camera.projectionMatrix.makePerspective(u-right,u-left,high-eye.y,low-eye.y,d,camera.far);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  camera.updateMatrixWorld();
}

export function shopMirror(T,u,glass,type){
  const eye=new T.PerspectiveCamera(),pv=new T.Matrix4(),frustum=new T.Frustum();
  const target=new T.WebGLRenderTarget(512,224,{type});
  u.paneMirror={value:null};u.panePlane={value:new T.Vector4(0,0,0,0)};
  u.paneVP={value:new T.Matrix4()};u.stress={value:fractureMap(T)};
  let last,previous=-Infinity,tier;
  return function reflect(renderer,scene,camera,quality,time,rain,glassMat){
    const plane=u.panePlane.value;
    plane.w=0;
    if(!quality){last=null;return;}
    pv.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(pv);
    const e=camera.position,range=quality===1?10:16;
    let peak=.013,chosen,level;
    for(const [sector,list] of glass.sectors){
      if(abs(sector.x-e.x)>140||abs(sector.z-e.z)>140)continue;
      for(const p of list){
        const dx=e.x-p.x,dz=e.z-p.z;
        if(abs(dx)>range+p.radius||abs(dz)>range+p.radius)continue;
        const dist=dx*p.nx+dz*p.nz;
        if(dist<.15||dist>=range)continue;
        const edge=max(0,abs(dx*p.nz-dz*p.nx)-p.radius);
        const r2=dist*dist+edge*edge;
        if(r2>=range*range)continue;
        // Clip the horizontal span by the camera frustum, conservatively
        // retaining the top or bottom edge according to each plane's slope.
        let l=-p.radius,r=p.radius;
        for(const side of frustum.planes){
          const {x,y,z}=side.normal;
          const c=side.constant+x*p.x+z*p.z+y*(y<0?p.bottom:p.top);
          const m=x*p.nz-z*p.nx;
          if(m>.00001)l=max(l,-c/m);
          else if(m<-.00001)r=min(r,-c/m);
          else if(c<0){r=l;break;}
          if(l>=r)break;
        }
        if(l>=r)continue;
        const score=(r-l)*(p.top-p.bottom)*dist/(r2+.64)**1.5;
        const weighted=score*(last===p?1.27:1);
        if(weighted>peak){peak=weighted;chosen=p;level=score;}
      }
    }
    if(!chosen){last=null;return;}
    const {x,z,nx,nz}=chosen;
    plane.set(nx,nz,x*nx+z*nz,min(1,max(0,(level-.012)*15)));
    const cadence=quality===1?1/23:quality===2?1/38:1/59;
    if(last===chosen&&tier===quality&&time>previous&&time-previous<cadence)return;
    if(tier!==quality){
      tier=quality;
      const w=[0,352,544,704][tier];target.setSize(w,w*7/16);
    }
    last=chosen;previous=time;
    const span=max(5.35,chosen.radius+.23);
    aimMirror(eye,e,chosen,-span,span,.035,max(3.86,chosen.top+.15));
    u.paneVP.value.multiplyMatrices(eye.projectionMatrix,eye.matrixWorldInverse);
    const prev=renderer.getRenderTarget(),drops=rain.visible;
    glassMat.visible=rain.visible=false;
    u.mirrorPass.value=2;
    try{
      renderer.setRenderTarget(target);renderer.render(scene,eye);
    }finally{
      renderer.setRenderTarget(prev);u.mirrorPass.value=0;
      glassMat.visible=true;rain.visible=drops;
    }
    u.paneMirror.value=target.texture;
  };
}
