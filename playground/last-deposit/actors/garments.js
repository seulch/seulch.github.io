import * as T from 'three';
import {shadeStandard} from '../street-shadows.js';

const {abs, sin, cos, PI, exp, min, max} = Math;
const step = T.MathUtils.smoothstep, tau = PI * 2;
const bell = t => exp(-t*t);

// The jacket texture is projected in the bind pose. Sculpt its panels here
// rather than displacing the animated skin, keeping the folds under the seams.
function shapeJacket(source) {
  const mesh = new T.BufferGeometry();
  for (const key in source.attributes) mesh.setAttribute(key, source.attributes[key]);
  mesh.setIndex(source.index);
  const {position:p, normal:n, _cloth} = source.attributes, posed = p.clone();
  for (let i=0; i<p.count; i++) {
    const x=p.getX(i), y=p.getY(i), z=p.getZ(i), ax=abs(x);
    // The scanned wrist ends underneath a separate articulated palm.
    // Tuck its cut triangles inside the cuff in both the rest and grip poses.
    if (y<.905 && y>.836 && _cloth.getX(i)>.5) {
      const f=.76+.24*step(y,.88,.905);
      posed.setXYZ(i,Math.sign(x)*(.265+(ax-.265)*f),y,.012+(z-.012)*f);
      continue;
    }
    if (y<.878 || y>1.496) continue;
    const sleeve=_cloth.getX(i) * (1-step(y,1.32,1.43)) + step(ax,.135,.198)*step(y,1.32,1.43);
    const outer=step(ax,.025,.15), back=1-step(z,-.104,-.01);
    // Leather pulls between shoulder blade and ribcage. The heavier folds
    // break diagonally above the elastic waistband and at the inner elbows.
    const pinch=y+.021*sin(21*x+1.8)+.04*ax;
    const gather=.009*bell((y-.967-.015*sin(30*x+25*z))/.037)
      +.004*sin(139*x+73*z+13*y)*bell((y-.98)/.059);
    const waist=.012*bell((pinch-1.028)/.024) - .006*bell((pinch-1.059)/.018)
      +.010*bell((y-1.135+.115*x-.037*sin(17*x))/.033) - .005*bell((y-1.098+.15*x-.033*sin(17*x))/.021);
    const shoulder=.007*bell((ax-.09-.018*sin(16*y))/.049)*bell((y-1.335)/.113)
      -.005*bell((ax-.127-.024*sin(12*y))/.016)*bell((y-1.273)/.115);
    const body=(gather+waist*(.6+.4*outer)+shoulder)*(.88*back+.65*outer*(1-back));
    const a=y+.175*z+.015*sin(z*34+x*14)+.016*sin(x*34-.62);
    const elbow=.012*bell((a-1.144)/.026)-.006*bell((a-1.119)/.016)
      +.011*bell((a-1.09)/.021)-.005*bell((y-.207*z-1.063)/.022)
      +.010*bell((y-.37*z-1.04-.009*cos(x*46))/.021);
    const arm=elbow+.009*bell((a-.981)/.024)+.006*bell((y-.941+z*.22)/.018)
      +.007*bell((y-1.38)/.094)+.003*sin(y*13+x*28+z*49);
    const h=(.69*body*(1-sleeve)+.67*arm*sleeve)*step(y,.888,.944)*(1-step(y,1.411,1.494));
    if(h) posed.setXYZ(i,x+h*n.getX(i),y+h*n.getY(i)*.55,z+h*n.getZ(i));
  }
  // Different normals meet on the mirrored scan and along the armholes.
  // Weld only the offsets there so no light can leak through during a reach.
  const weld = new Map();
  for(let i=0;i<p.count;i++){
    const y=p.getY(i);
    if(y<.836 || y>1.496)continue;
    const key=[p.getX(i),y,p.getZ(i)].map(v=>Math.round(v*1e5)).join(',');
    const seam=weld.get(key);
    if(seam)seam.push(i);
    else weld.set(key,[i]);
  }
  for(const seam of weld.values())if(seam.length>1){
    let x=0,y=0,z=0;
    for(const i of seam){x+=posed.getX(i);y+=posed.getY(i);z+=posed.getZ(i);}
    for(const i of seam)posed.setXYZ(i,x/seam.length,y/seam.length,z/seam.length);
  }
  // Use just the change in normal. This keeps the imported normals smooth
  // across split UV islands and leaves the head and the hands untouched.
  mesh.setAttribute('normal', new T.BufferAttribute(new Float32Array(p.count*3),3));
  mesh.computeVertexNormals();
  const rest=mesh.attributes.normal.clone();
  mesh.setAttribute('position',posed);
  mesh.computeVertexNormals();
  const out=mesh.attributes.normal;
  for (let i=0; i<p.count; i++) {
    out.setXYZ(i,n.getX(i)+.8*(out.getX(i)-rest.getX(i)),
      n.getY(i)+.8*(out.getY(i)-rest.getY(i)),n.getZ(i)+.8*(out.getZ(i)-rest.getZ(i)));
  }
  mesh.normalizeNormals();
  return mesh;
}

// Intersect a horizontal ray with a narrow slice of the sculpted body.
// Reuse barycentric skin weights at the hit so a cuff bends with the wrist,
// and a zip spanning several vertebrae follows a twist without rigid links.
function tailor(surface) {
  const {position:p, skinIndex:joints, skinWeight:weights}=surface.attributes;
  const ids=surface.index.array, bins=Array.from({length:72},()=>[]);
  const bin=y=>Math.floor((y-.82)*100);
  for(let i=0; i<ids.length; i+=3) {
    const a=p.getY(ids[i]), b=p.getY(ids[i+1]), c=p.getY(ids[i+2]);
    for(let j=max(0,bin(min(a,b,c)));j<=min(71,bin(max(a,b,c)));j++) bins[j].push(i);
  }
  const influences=new Float32Array(18);
  function add(i,weight){
    for(let k=0;k<4;k++) influences[joints.getComponent(i,k)]+=weights.getComponent(i,k)*weight;
  }
  return function cast(x,y,z,dx,dz,lift=0,outerLimit=0) {
    // Near the waist a ray can cross the trouser top, tee and zipped
    // coat. Take the outer layer but stop short of the neighbouring arm.
    let best=outerLimit?0:1, triangle, wA, wB;
    for(const i of bins[bin(y)]) {
      const a=ids[i],b=ids[i+1],c=ids[i+2];
      const u=(p.getX(a)-x)*dz-(p.getZ(a)-z)*dx;
      const v=(p.getX(b)-x)*dz-(p.getZ(b)-z)*dx;
      const w=(p.getX(c)-x)*dz-(p.getZ(c)-z)*dx;
      if((u>0&&v>0&&w>0)||(u<0&&v<0&&w<0)) continue;
      const ay=p.getY(a)-y, by=p.getY(b)-y, cy=p.getY(c)-y;
      const d0=v*cy-w*by, d1=w*ay-u*cy, d2=u*by-v*ay;
      const d=d0+d1+d2;
      if(!d || d0*d<0 || d1*d<0 || d2*d<0) continue;
      const dist=dx*((p.getX(a)*d0+p.getX(b)*d1+p.getX(c)*d2)/d-x)
        +dz*((p.getZ(a)*d0+p.getZ(b)*d1+p.getZ(c)*d2)/d-z);
      if(outerLimit?dist>best && dist<outerLimit:dist>0 && dist<best){best=dist;triangle=i;wA=d0/d;wB=d1/d;}
    }
    // A conservative fit if a future revision of the base mesh has an open edge.
    if(triangle===undefined){
      const wrist=abs(x)>.22, radius=wrist?.039:.134;
      const skin=wrist?[[x>0?7:13,.86],[x>0?6:12,.14]]:[[y>1.19?2:0,1]];
      return {x:x+dx*(radius+lift),y,z:z+dz*(radius+lift),skin};
    }
    influences.fill(0);
    add(ids[triangle],wA); add(ids[triangle+1],wB); add(ids[triangle+2],1-wA-wB);
    const skin=[];
    for(let i=0;i<influences.length;i++)if(influences[i]>.0001)skin.push([i,influences[i]]);
    skin.sort((a,b)=>b[1]-a[1]);
    return {x:x+dx*(best+lift),y,z:z+dz*(best+lift),skin};
  };
}

const HIDE=0, KNIT=1, TRACK=2, BRASS=3, STITCH=4;
function construct(surface) {
  const cast=tailor(surface), pos=[], indices=[], joints=[], weights=[], marks=[];
  // Each vertex carries distance along the binding, width, material and AO.
  function grid(n,m,kind,length,sample){
    const start=pos.length/3;
    for(let i=0;i<=n;i++) for(let j=0;j<=m;j++){
      const u=i/n,v=j/m, [point,shade]=sample(u,v,j);
      const {x,y,z,skin}=point;
      pos.push(x,y,z);
      marks.push(length*u,v,kind,shade);
      let total=0;
      for(let k=0;k<4;k++)total+=skin[k]?.[1]||0;
      for(let k=0;k<4;k++){
        joints.push(skin[k]?.[0]||0);
        weights.push((skin[k]?.[1]||0)/total);
      }
      if(i<n&&j<m) {
        const a=start+i*(m+1)+j,b=a+m+1;
        indices.push(a,b,a+1,a+1,b,b+1);
      }
    }
  }
  // A folded stand collar, opening into the shirt. The lining turns back
  // down inside so it is still closed when viewed from overhead.
  const bands=[
    [.113,.085,1.465,.61],[.113,.101,1.477,.82],[.108,.100,1.484,1.07],
    [.106,.095,1.489,.68],[.105,.095,1.495,1.09],[.091,.081,1.539,1.04],
    [.090,.080,1.544,1.42],[.087,.077,1.546,1.12],[.084,.074,1.543,.6],
    [.080,.070,1.535,.37],[.069,.062,1.495,.23]];
  function collar(u,j){
    const [rx,rz,h,shade]=bands[j],a=.554+(tau-1.108)*u;
    const front=step(cos(a),-.24,.96), shoulder=sin(a)**2,turn=step(h,1.448,1.54);
    const y=h-front*(.024+.032*turn)-.008*shoulder+.0016*sin(4*a+.7)
      +.009*(1-front)*turn;
    const neck=.18+.48*turn;
    const grain=turn*(.0014*sin(12*a+.27*j)+.00076*sin(18*a-.09*j));
    return [{x:(rx+grain)*sin(a),y,z:(rz+grain)*cos(a)-.036-.013*front*(1-turn)+.009*(1-front)*(1-turn),skin:[[2,1-neck],[3,neck]]},shade];
  }
  grid(64,bands.length-1,HIDE,.537,(u,v,j)=>collar(u,j));
  for (const end of [0,1]) grid(6,1,HIDE,.08,(u,v,j)=>{
    const [p]=collar(end,Math.round(6*u)),[q]=collar(end,10-Math.round(3*u));
    return [j?q:p,.53+.38*u];
  });
  // Cotton rib binding compresses the jacket at the hip and wrists.
  for(const side of [0,-1,1]){
    const loop=side?tau:tau-.94, length=side?.272:.95;
    const at=(u,y,depth)=>{
      const a=side?u*loop:.47+u*loop;
      if(!side)return cast(0,y,-.022,sin(a),cos(a),depth,.21);
      // A rounded sleeve lining bridges the tapered, open wrist to the
      // separate hand mesh. Blend to forearm skin just above the binding.
      const cx=side*(.265-.06*(y-.866)),cz=.015-.34*max(y-.875,0);
      const end=step(y,.86,.907), hand=.95-.76*end;
      const radius=.033+.005*end;
      const p={x:cx+sin(a)*(radius+depth),y,z:cz+cos(a)*(radius+.008+depth),
        skin:[[side>0?7:13,hand],[side>0?6:12,1-hand]]};
      if(y<=.878)return p;
      const q=cast(cx,y,cz,sin(a),cos(a),depth);
      const t=step(y,.878,.906);
      p.x+=(q.x-p.x)*t;p.z+=(q.z-p.z)*t;
      p.skin=q.skin;
      return p;
    };
    const edge=side?.921:.945,base=side?.842:.88;
    const relief=[-.009,.0005,.003,.004,.004,.004,.001];
    const shades=[.25,.57,.84,.80,.78,.69,.55];
    const uneven=u=>.0016*sin(u*tau*3)+.0011*cos(u*tau*5-.9);
    grid(side?26:64,6,KNIT,length,(u,v,j)=>{
      const y=base+(edge-base)*[0,.041,.13,.33,.67,.94,1][j]+uneven(u);
      return [at(u,y,relief[j]),shades[j]];
    });
    grid(side?26:64,4,HIDE,length,(u,v,j)=>{
      const y=edge+uneven(u)+[-.005,-.003,.001,.007,.014][j];
      return [at(u,y,[.002,.004,.005,.003,-.002][j]),[.5,.86,1.27,1.04,.73][j]];
    });
  }
  // A soft rolled welt, flanked by recessed thread and narrow rubbed edges.
  function seam(n,length,fn,scale=1){
    grid(n,6,STITCH,length,(u,v,j)=>{
      const depth=[-.001,.0008,.0018,.002,.0018,.0008,-.001][j]*scale;
      return [fn(u,(v-.5)*.0105*scale,depth),[.65,.87,1.19,.71,1.20,.95,.64][j]];
    });
  }
  const rear=(x,y,d)=>cast(x,y,-.052,0,-1,d);
  const yoke=x=>1.405-.027*(x/.19)**2+.0015*sin(34*x+.7);
  seam(52,.395,(u,v,d)=>{
    const x=(u-.5)*.383;
    return rear(x,yoke(x)+v,d-.004*step(abs(x),.178,.192));
  },.94);
  seam(50,.45,(u,v,d)=>rear(-.003+v,.947+u*.46,d),.80);
  for(const s of [-1,1]){
    seam(46,.438,(u,v,d)=>rear(s*(.130-.017*sin(u*PI)+.018*u)+v,.948+.432*u,d),.78);
    seam(45,.495,(u,v,d)=>{
      const y=.922+.522*u, z=-.065+.067*(1-step(y,.909,1.108))+v;
      return cast(s*(.257-.077*u),y,z,s,0,d-.007*step(u,.93,1));
    });
    // The centre zipper tapes meet the rolled collar and the lower hem.
    const front=(x,y,d)=>cast(x*s,y,-.032,0,1,d,x<.12?.225:0);
    const centre=y=>.049+.031*(1-step(y,.862,1.371))+.006*step(y,1.39,1.47);
    function zip(pocket) {
      const height=pocket?.147:.557;
      const along=(u,w,d)=>{
        const y=(pocket?1.01:.898)+u*height;
        const x=pocket?.167-.026*u:centre(y);
        return front(x+w,y,d);
      };
      grid(pocket?19:56,6,HIDE,height,(u,v,j)=>{
        const w=pocket?(v-.5)*.021:(v-.32)*.023;
        return [along(u,w,[.0002,.004,.006,.005,.006,.003,-.001][j]),[.63,.95,.8,.58,1.18,.98,.73][j]];
      });
      grid(pocket?19:56,3,TRACK,height,(u,v,j)=>{
        return [along(u,(v-.5)*(pocket?.006:.0045),[.004,.007,.007,.005][j]),.76];
      });
      if(!pocket && s<0)return;
      const t=pocket?.90:.037, tab=along(t,0,.006);
      // Chamfered slider and hinged rectangular pull, in darkened brass.
      const bar=(x0,h,w,l,offset)=>{
        grid(8,3,BRASS,.033,(u,v,j)=>{
          const a=u*tau+PI*.25, b=[.71,1,1,.71][j], k=[0,.18,.83,1][j];
          const x=x0+w*b*Math.sign(cos(a))*Math.pow(abs(cos(a)),.5)+.12*k*l;
          const z=offset+.002*b*sin(a)+.14*k*l;
          return [{x:tab.x+x*s,y:tab.y+h-k*l,z:tab.z+z,skin:tab.skin},.89-.22*k];
        });
      };
      bar(0,.008,.0056,.013,.0015);
      for(const i of [-1,1])bar(i*.0035,0,.00135,.024,.0033);
      bar(.0026,-.020,.0045,.005,.006);
    }
    zip(false);zip(true);
  }
  const trim=new T.BufferGeometry();
  trim.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  trim.setAttribute('skinIndex',new T.Uint8BufferAttribute(joints,4));
  trim.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
  trim.setAttribute('tailor',new T.Float32BufferAttribute(marks,4));
  trim.setIndex(indices);
  trim.computeVertexNormals();
  return trim;
}

const materials=[];
function finish(index,grain,style){
  const outfit=index%style.jackets.length;
  if(materials[outfit])return materials[outfit];
  const mat=new T.MeshStandardMaterial({side:T.DoubleSide});
  mat.name='Joon / leather trim / '+outfit;
  mat.customProgramCacheKey=()=>'tailoring-1';
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{
      leatherTone:{value:new T.Color(style.jackets[outfit][0])}, napMap:{value:grain()}, hideMap:{value:style.bomber},
      rainFilm:style.rainFilm,streetReflection:style.streetReflection
    });
    shader.vertexShader='attribute vec4 tailor; varying vec4 vCut; varying vec3 vHide;\n'+
      shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vCut=tailor;
        vHide=position;
      `);
    shader.fragmentShader=`
      uniform vec3 leatherTone;
      uniform float rainFilm;
      uniform sampler2D napMap,hideMap;
      uniform samplerCube streetReflection;
      varying vec4 vCut;
      varying vec3 vHide;
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      float knit=1.-step(.25,abs(vCut.z-1.));
      float track=1.-step(.25,abs(vCut.z-2.));
      float brass=1.-step(.25,abs(vCut.z-3.));
      float seam=step(3.5,vCut.z);
      vec3 grain=texture2D(napMap,(vHide.xy+vHide.z*vec2(.74,.185))*4.85).rgb;
      float cycle=vCut.x*244.;
      float filterThread=1.-smoothstep(.25,1.12,fwidth(cycle));
      float rib=sin(cycle*6.283)*filterThread;
      float stitch=smoothstep(.06,.32,abs(vCut.y-.5))*(1.-smoothstep(.33,.49,abs(vCut.y-.5)));
      // Topstitched leather at the base of the neck. Keep both stitch
      // rows measured in millimetres along the high band, not stretched
      // vertically from the sleeve photograph.
      float collar=step(1.454,vHide.y)*(1.-smoothstep(.112,.126,abs(vHide.x)))*(1.-seam);
      float mm=vCut.y*444.;
      float channel=min(abs(mm-211.),abs(mm-183.));
      float binding=collar*(1.-smoothstep(.76,2.29,channel));
      float edgeThread=binding*(.39+.61*smoothstep(.06,.21,abs(fract(cycle)-.46)))*filterThread;
      float thread=(stitch*seam+edgeThread)*(.66+.32*rib);
      float edge=1.-smoothstep(.05,.38,abs(vCut.y-.5));
      float metal=max(brass,track);
      float wet=rainFilm*(1.-.82*knit);
      vec3 patina=vec3(.264,.173,.09);
      vec3 dye=leatherTone*vec3(1.,.966,.923);
      float dry=.91+.28*(grain.r-.56)+.085*(grain.g-.5);
      // Match the original front, back and profile photography with the
      // same projection as the base coat. The trim inherits its wear.
      float back=1.-step(-.034,vHide.z);
      float hideV=.5+(vHide.y-.886)/2.235;
      vec2 fb=vec2((.5+back)/3.+(1.-2.*back)*vHide.x/2.235,hideV);
      vec2 side=vec2(5./6.+vHide.z/2.235,hideV);
      float profile=smoothstep(.184,.272,abs(vHide.x));
      vec3 photo=mix(texture2D(hideMap,fb).rgb,texture2D(hideMap,side).rgb,profile);
      float wear=clamp(dot(photo,vec3(7.4,23.6,3.)),.52,1.85);
      vec3 leather=mix(dye*mix(.99,wear,.82),dye*.69,knit)*dry*(1.+.21*rib*knit);
      leather=mix(leather,dye*(.77+.71*(grain.r-.54)+.24*(grain.g-.5)+.31*grain.b),collar);
      leather+=vec3(.071,.046,.031)*edgeThread;
      leather+=vec3(.035,.023,.016)*(thread+max(0.,vCut.w-.92)*(.47+grain.g));
      vec3 hardware=patina*(.79+.22*grain.g+track*(.24*rib+.17*edge));
      diffuseColor.rgb=mix(leather,hardware,metal)*vCut.w*(1.-.25*wet);
    `).replace('#include <roughnessmap_fragment>',`
      float roughnessFactor=mix(mix(.53,.8,knit),.35,metal)-.16*wet+.092*(grain.r-.5);
      roughnessFactor+=collar*(.18-.16*grain.b);
    `).replace('#include <metalnessmap_fragment>',`
      float metalnessFactor=metal*.75;
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      if(collar>.01){
        vec2 ripples=(grain.rg-.5)*.126+vec2(.08,-.12)*grain.b;
        normal=normalize(normal+vec3(ripples,0.)*collar);
      }
    `).replace('#include <opaque_fragment>',`
      vec3 eyeDir=normalize(vViewPosition);
      float edgeLight=pow(1.-clamp(dot(normal,eyeDir),0.,1.),3.);
      if(rainFilm>.001){
        vec3 ray=inverseTransformDirection(reflect(-eyeDir,normal),viewMatrix);
        vec3 sky=textureLod(streetReflection,ray,3.+1.92*collar-1.5*wet-1.3*grain.b).rgb;
        sky/=1.+max(0.,max(sky.r,max(sky.g,sky.b))-.27)*.81;
        outgoingLight+=sky*wet*(1.-.67*collar)*(.073+.125*wet+.31*edgeLight+.125*grain.b);
      }
      outgoingLight*=mix(.61,1.,smoothstep(.27,.90,vCut.w));
      #include <opaque_fragment>
    `);
    shadeStandard(shader);
  };
  return materials[outfit]=mat;
}

let tailored,trim;
export function dressActor(rig,low,surfaceGrain,style) {
  if(rig.role!=='player'||rig.model!=='joon'||!rig.details)return;
  if(low){
    if(rig.garment)rig.garment.visible=false;
    return;
  }
  const {body}=rig;
  const mat=finish(rig.index,surfaceGrain,style);
  if(!rig.garment){
    tailored ||= shapeJacket(rig.details.close);
    trim ||= construct(tailored);
    const mesh=new T.SkinnedMesh(trim,mat);
    mesh.name='Tailoring';
    mesh.bind(body.skeleton,body.bindMatrix);
    mesh.boundingSphere=body.boundingSphere;
    mesh.castShadow=mesh.receiveShadow=true;
    body.parent.add(mesh);
    rig.garment=mesh;
  }
  body.geometry=tailored;
  rig.garment.visible=true;
  rig.garment.material=mat;
}
