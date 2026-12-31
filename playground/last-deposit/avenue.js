// Close foliage follows the measured branching pattern of a CC0 tree.
// The original leaf distribution is sampled offline into 8-bit 3D points.
import * as T from 'three';
import {rng,dist} from './map.js';
import {propSource} from './props.js';
const root=new URL('./art/canopy/',import.meta.url);
const slots=7,secondRing=44;

// The field scan is a wide, low-forked tree. At urban scale its first
// crotch was waist high, with solid limbs extending through the sidewalk.
// Train a clear stem under the old crown. Work in the scan's metre frame,
// before applying the individual trees' height, rotation and width.
const blend=(lo,hi,x)=>{const t=Math.max(0,Math.min(1,(x-lo)/(hi-lo)));return t*t*(3-2*t);};
function crownHeight(y){
  return 7.48+(y-2.34)*.695;
}
function trainStreetTree(v,leaves=false){
  const {y}=v;
  if(leaves){
    // Some hanging fronds extend below their branch by over a metre.
    v.y=crownHeight(Math.max(2.31,y));
    return v;
  }
  if(y<4.85){
    // Remove the lean at chest height without losing the root flare.
    // Blend back into the unmodified branches above the first fork.
    const stem=(1-blend(2.17,4.85,y))*(1-blend(2.5,3.97,Math.hypot(v.x,v.z)));
    const x=v.x-Math.max(0,Math.min(.50,y*.256));
    const z=v.z+.39+.175*Math.max(0,Math.min(1,y));
    const r=Math.hypot(x,z),root=1-blend(.01,.092,y);
    const scale=Math.min(1.05,.78/Math.max(.01,r))+.16*root;
    v.x+=stem*(x*scale-v.x);
    v.z+=stem*(z*scale-v.z);
  }
  v.y=y<2.34?y*(7.48/2.34):crownHeight(y);
  return v;
}

// Decode the original packed positions once. The detailed tree and the
// reduced triangle list share the result, including the shadow pass.
export function streetWood(source,matrix){
  const geometry=new T.BufferGeometry(),v=new T.Vector3();
  for(const [k,a] of Object.entries(source.attributes))geometry.setAttribute(k,a);
  geometry.setIndex(source.index);
  const pos=source.attributes.position,trained=new T.BufferAttribute(new Float32Array(pos.count*3),3);
  for(let i=0;i<pos.count;i++){
    v.fromBufferAttribute(pos,i).applyMatrix4(matrix);
    trainStreetTree(v);
    trained.setXYZ(i,v.x,v.y,v.z);
  }
  geometry.setAttribute('position',trained);
  geometry.deleteAttribute('normal');geometry.computeVertexNormals();
  return geometry;
}

function crownGeometry(data,reduced=false){
  const pos=[],uv=[],weights=[],index=[],v=new T.Vector3(),dir=new T.Vector3(),axis=new T.Vector3();
  const rand=rng(36980),pi=Math.PI;
  const strips=[[.154,.008,.996,.497],[.15,.54,.998,.997],[.003,.374,.46,.707]];
  for(let i=0;i<data.length;i+=3){
    const x=-12.92+24.417*data[i]/255,y=2.103+17.22*data[i+1]/255,z=-9.95+19.154*data[i+2]/255;
    const angle=rand()*pi*2,size=(1.12+rand()*1.64)*(reduced?2.24:1),height=.25+rand()*.5;
    dir.set(Math.cos(angle),rand()*.66-.37,Math.sin(angle)).normalize().multiplyScalar(size);
    axis.set(-Math.sin(angle)*height,rand()-.375,Math.cos(angle)*height).normalize().multiplyScalar(size*.54);
    const first=pos.length/3,[sx,sy,ex,ey]=strips[Math.floor(rand()*3)],shade=.47+rand()*.53;
    if(reduced&&i%18)continue;
    for(let j=0;j<=2;j++)for(const side of [0,1]){
      const u=j/2;
      v.set(x,y,z).addScaledVector(dir,u-.5).addScaledVector(axis,side-.5);
      v.y-=.38*size*Math.pow(u-.31,2);
      trainStreetTree(v,true);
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
  const [tree,leaf,alpha,bytes,branches]=await Promise.all([propSource('jacaranda_tree'),get('leaf'),get('alpha'),
    fetch(new URL('clusters.bin',root)).then(r=>{if(!r.ok)throw Error('Missing canopy');return r.arrayBuffer()}),
    fetch(new URL('branches.bin',root)).then(r=>{if(!r.ok)throw Error('Missing branches');return r.arrayBuffer()})]);
  leaf.colorSpace=T.SRGBColorSpace;
  const mat=new T.ShaderMaterial({
    uniforms:{leaf:{value:leaf},alpha:{value:alpha},day:u.day,lightField:u.lightField,clock:u.clock,solarAxis:u.solarAxis,wet:u.wet,haze:u.haze},
    side:T.DoubleSide,alphaToCoverage:true,
    vertexShader:`
      attribute vec2 sprig;
      varying vec2 st;
      varying vec3 radiance;
      uniform sampler2D lightField;
      uniform float day,clock,wet;
      uniform vec3 haze;
      varying float mist;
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
        float tone=fract(dot(instanceMatrix[3].xz,vec2(.47513,.7171)));
        float lit=max(.0,dot(outward,solarAxis))*(.29+.71*field.a);
        radiance=(.24+.76*sprig.x)*(.46+.78*h+.41*edge)*
          (vec3(.106,.178,.254)+light*light*(1.52-1.39*day)+
           day*(vec3(.64,.79,1.04)+lit*vec3(2.61,2.18,1.47)));
        mist=1.-exp(-(.00149+.00094*wet)*length(point-cameraPosition));
        radiance*=mix(vec3(.63,.84,.71),vec3(1.36,1.12,.79),tone)*(1.-.23*wet);
        st=uv;
        gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
      }`,
    fragmentShader:`
      uniform sampler2D leaf,alpha;
      uniform vec3 haze;
      varying float mist;
      varying vec2 st;
      varying vec3 radiance;
      void main(){
        float a=texture2D(alpha,st).r;
        if(a<.28)discard;
        vec3 color=texture2D(leaf,st).rgb;
        gl_FragColor=vec4(mix((color*vec3(.54,.64,.52)+vec3(.008,.014,.011))*radiance,haze,mist),smoothstep(.28,.54,a));
        #include <colorspace_fragment>
      }`
  });
  // Preserve alpha-tested silhouettes in the depth pass. The default
  // surface override would turn every sprig into an opaque rectangle.
  mat.allowOverride=false;
  const objects=[[],[]];
  function append(g,m,matrix,ring){
    const object=new T.InstancedMesh(g,m,ring?secondRing:slots);
    object.count=0;object.frustumCulled=false;
    object.instanceMatrix.setUsage(T.DynamicDrawUsage);
    object.layers.enable(2);
    world.add(object);objects[ring].push({object,matrix});
  }
  tree.updateMatrixWorld(true);
  const list=new Uint16Array(branches);
  let start=2;
  tree.traverse(o=>{
    if(!o.isMesh)return;
    const wood=streetWood(o.geometry,o.matrixWorld),g=new T.BufferGeometry();
    const size=list[objects[0].length];
    for(const [k,v] of Object.entries(wood.attributes))g.setAttribute(k,v);
    g.setIndex(new T.BufferAttribute(list.subarray(start,start+size),1));start+=size;
    append(wood,o.material,new T.Matrix4(),0);append(g,o.material,new T.Matrix4(),1);
  });
  for(const ring of [0,1])append(crownGeometry(new Uint8Array(bytes),!!ring),mat,new T.Matrix4(),ring);
  return objects;
}
export function avenue(world,u){
  let items=null,loading=false,x=1e5,z=1e5,lastTier=-1;
  let previous=[];
  const transform=new T.Object3D(),matrix=new T.Matrix4();
  const refresh=(p,quality,active)=>{
    if(!loading){
      loading=true;
      refresh.ready=buildTrees(world,u).then(group=>{items=group;}).catch(e=>console.warn('Using distant foliage',e.message));
    }
    if(!items||lastTier===quality&&Math.abs(x-p.x)+Math.abs(z-p.z)<1.24)return;
    lastTier=quality;x=p.x;z=p.z;
    const close=[],full=[2,5,slots][quality],cap=full+[10,28,secondRing][quality];
    const radius=[23,43,57][quality];
    for(const q of active){
      if(!q.plants||dist(p,q)>radius+82)continue;
      for(const point of q.plants){
        const d=dist(point,p);
        // Keep an incumbent slightly longer at the boundary so the two
        // nearest rings don't exchange trees whenever the driver sways.
        point.distance=d-(point.ring===0?2.5:point.ring===1?1.2:0);
        if(point.distance<radius)close.push(point);
      }
    }
    close.sort((a,b)=>a.distance-b.distance);
    close.length=Math.min(cap,close.length);
    // Only touch the old and new trees. The rest stay in the static sector mesh.
    function setFar(o,n){
      const attr=o.visibility;
      attr.array.fill(n,o.first,o.first+12);attr.needsUpdate=true;
    }
    for(const point of previous)if(!close.includes(point)){setFar(point,1);point.ring=undefined;}
    let near=0,mid=0;
    for(const o of close){
      if(o.ring===undefined)setFar(o,0);
      o.ring=near<full&&o.distance<[8,14,19][quality]?0:1;
      if(o.ring&&mid===cap-full){o.ring=undefined;setFar(o,1);continue;}
      const i=o.ring?mid++:near++;
      transform.position.set(o.x,o.bed+.009,o.z);
      transform.rotation.y=o.h*1.65+o.variation;
      const k=o.h/19.25,width=.48+.17*o.variation;
      transform.scale.set(k*width,k*1.01,k*(width+.045));
      transform.updateMatrix();
      for(const {object,matrix:parent} of items[o.ring])object.setMatrixAt(i,matrix.multiplyMatrices(transform.matrix,parent));
    }
    for(const ring of [0,1])for(const {object} of items[ring]){
      object.count=ring?mid:near;
      object.instanceMatrix.needsUpdate=true;
    }
    previous=close;
  };
  return refresh;
}
