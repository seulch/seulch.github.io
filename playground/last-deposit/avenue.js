// Close foliage follows the measured branching pattern of a CC0 tree.
// The original leaf distribution is sampled offline into 8-bit 3D points.
import * as T from 'three';
import {rng,dist} from './map.js';
import {propSource} from './props.js';
const root=new URL('./art/canopy/',import.meta.url);
const slots=10;
function crownGeometry(data){
  const pos=[],uv=[],weights=[],index=[],v=new T.Vector3(),dir=new T.Vector3(),axis=new T.Vector3();
  const rand=rng(36980),pi=Math.PI;
  const strips=[[.154,.008,.996,.497],[.15,.54,.998,.997],[.003,.374,.46,.707]];
  for(let i=0;i<data.length;i+=3){
    const x=-12.92+24.417*data[i]/255,y=2.103+17.22*data[i+1]/255,z=-9.95+19.154*data[i+2]/255;
    const angle=rand()*pi*2,size=(1.12+rand()*1.64),height=.25+rand()*.5;
    dir.set(Math.cos(angle),rand()*.66-.37,Math.sin(angle)).normalize().multiplyScalar(size);
    axis.set(-Math.sin(angle)*height,rand()-.375,Math.cos(angle)*height).normalize().multiplyScalar(size*.54);
    const first=pos.length/3,[sx,sy,ex,ey]=strips[Math.floor(rand()*3)],shade=.47+rand()*.53;
    for(let j=0;j<=2;j++)for(const side of [0,1]){
      const u=j/2;
      v.set(x,y,z).addScaledVector(dir,u-.5).addScaledVector(axis,side-.5);
      v.y-=.38*size*Math.pow(u-.31,2);
      pos.push(v.x,v.y,v.z);uv.push(sx+(ex-sx)*u,1-(sy+(ey-sy)*side));
      weights.push(shade,u);
    }
    for(const j of [first,first+2])index.push(j,j+1,j+2,j+2,j+1,j+3);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setAttribute('sprig',new T.Float32BufferAttribute(weights,2));g.setIndex(index);
  return g;
}
async function buildTrees(world,u){
  const get=file=>new T.TextureLoader().loadAsync(new URL(file+'.webp',root).href);
  const [tree,leaf,alpha,bytes]=await Promise.all([propSource('jacaranda_tree'),get('leaf'),get('alpha'),
    fetch(new URL('clusters.bin',root)).then(r=>{if(!r.ok)throw Error('Missing canopy');return r.arrayBuffer()})]);
  leaf.colorSpace=T.SRGBColorSpace;
  const mat=new T.ShaderMaterial({
    uniforms:{leaf:{value:leaf},alpha:{value:alpha},day:u.day,lightField:u.lightField,clock:u.clock,solarAxis:u.solarAxis},
    side:T.DoubleSide,alphaToCoverage:true,
    vertexShader:`
      attribute vec2 sprig;
      varying vec2 st;
      varying vec3 radiance;
      uniform sampler2D lightField;
      uniform float day,clock;
      uniform vec3 solarAxis;
      void main(){
        vec3 point=(instanceMatrix*vec4(position,1.)).xyz;
        float wind=sin(point.x*.81+clock*1.84)+.56*sin(point.z*1.4+clock*2.92);
        point.x+=wind*sprig.y*sprig.y*.074;
        point.y+=sin(clock*4.27+point.x*3.26)*.018*sprig.y;
        vec2 q=(point.xz+vec2(2260.,1760.))/vec2(4860.,3330.);
        vec4 field=texture2D(lightField,vec2(q.x,1.-q.y));
        vec3 light=field.rgb;
        float h=smoothstep(5.,19.,position.y);
        float edge=smoothstep(3.1,10.,length(position.xz));
        vec3 outward=normalize(mat3(instanceMatrix)*(position-vec3(0.,10.,0.)));
        float lit=max(.0,dot(outward,solarAxis))*(.29+.71*field.a);
        radiance=(.24+.76*sprig.x)*(.37+.74*h+.48*edge)*
          (vec3(.106,.178,.254)+light*light*(1.52-1.39*day)+
           day*(vec3(.64,.79,1.04)+lit*vec3(2.61,2.18,1.47)));
        st=uv;
        gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
      }`,
    fragmentShader:`
      uniform sampler2D leaf,alpha;
      varying vec2 st;
      varying vec3 radiance;
      void main(){
        float a=texture2D(alpha,st).r;
        if(a<.28)discard;
        vec3 color=texture2D(leaf,st).rgb;
        gl_FragColor=vec4((color*vec3(.45,.59,.54)+vec3(.008,.014,.011))*radiance,smoothstep(.28,.54,a));
        #include <colorspace_fragment>
      }`
  });
  // Preserve alpha-tested silhouettes in the depth pass. The default
  // surface override would turn every sprig into an opaque rectangle.
  mat.allowOverride=false;
  const objects=[];
  function append(g,m,matrix){
    const object=new T.InstancedMesh(g,m,slots);
    object.count=0;object.frustumCulled=false;
    object.instanceMatrix.setUsage(T.DynamicDrawUsage);
    object.layers.enable(2);
    world.add(object);objects.push({object,matrix});
  }
  tree.updateMatrixWorld(true);
  tree.traverse(o=>{if(o.isMesh)append(o.geometry,o.material,o.matrixWorld.clone());});
  append(crownGeometry(new Uint8Array(bytes)),mat,new T.Matrix4());
  return objects;
}
export function avenue(world,u){
  let items=null,loading=false,x=1e5,z=1e5,lastTier=-1;
  let previous=[];
  const transform=new T.Object3D(),matrix=new T.Matrix4();
  const refresh=(p,quality,active)=>{
    if(quality&&!loading){
      loading=true;
      refresh.ready=buildTrees(world,u).then(group=>{items=group;}).catch(e=>console.warn('Using distant foliage',e.message));
    }
    if(!items||lastTier===quality&&Math.abs(x-p.x)+Math.abs(z-p.z)<1.24)return;
    lastTier=quality;x=p.x;z=p.z;
    const close=[],cap=[0,6,slots][quality];
    if(cap)for(const q of active){
      if(!q.plants||dist(p,q)>133)continue;
      for(const point of q.plants){
        point.distance=dist(point,p);
        if(point.distance<(quality===2?37:29))close.push(point);
      }
    }
    close.sort((a,b)=>a.distance-b.distance);
    close.length=Math.min(cap,close.length);
    // Only touch the old and new trees. The rest stay in the static sector mesh.
    function setFar(o,n){
      const attr=o.visibility;
      attr.array.fill(n,o.first,o.first+12);attr.needsUpdate=true;
    }
    for(const point of previous)if(!close.includes(point))setFar(point,1);
    for(let i=0;i<close.length;i++){
      const o=close[i];if(!previous.includes(o))setFar(o,0);
      transform.position.set(o.x,.035,o.z);transform.rotation.y=o.h*1.65;
      const k=o.h/19.25;transform.scale.set(k*.532,k*1.01,k*.58);
      transform.updateMatrix();
      for(const {object,matrix:parent} of items)object.setMatrixAt(i,matrix.multiplyMatrices(transform.matrix,parent));
    }
    for(const {object} of items){object.count=close.length;object.instanceMatrix.needsUpdate=true;}
    previous=close;
  };
  return refresh;
}
