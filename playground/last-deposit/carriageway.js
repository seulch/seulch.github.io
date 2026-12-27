import * as T from './vendor/three.module.min.js';
import {roadLanes,signalFor} from './traffic.js';

// The visible neighbourhood is rasterized in plan view. One strip per
// travel lane, tapered at splits and clipped to the actual lane edges.
// This is a material field only. It cannot change a route or collider.
export function wheelPaths(roads){
  const points=[],data=[],indices=[];
  function strip(r,dir,lo,hi,line,usage){
    const s=Math.sin(r.yaw),c=Math.cos(r.yaw);
    let initial=points.length/3;
    const cuts=roadLanes(r).cuts||[];
    for(const z of [0,...cuts,r.len]){
      const a=lo(z),b=hi(z),half=(b-a)*.5;
      const along=dir>0?z:r.len-z;
      for(const side of [-1,1]){
        const x=dir*((a+b)*.5+half*side);
        points.push(r.a.x+c*x+s*z,r.a.z-s*x+c*z,side*half);
        data.push(half,along,r.len-along,line===undefined?-500:r.len-along-line,usage);
      }
      if(z>0){
        indices.push(initial,initial+1,initial+2,initial+1,initial+3,initial+2);
        initial+=2;
      }
    }
  }
  for(const r of roads){
    if(r.len<.25||r.width<3.6)continue;
    const {lane,count,bus,busWidth,left}=roadLanes(r);
    const use=r.width>=12?.95:r.width>=8?.8:.53;
    for(const dir of r.oneway?[1]:[1,-1]){
      const stop=signalFor(r,dir)?.line;
      for(let j=0;j<count;j++)strip(r,dir,z=>lane(j,z),z=>lane(j+1,z),stop,use);
      if(bus)strip(r,dir,z=>left(z)-busWidth,left,stop,1);
    }
  }
  return {points:new Float32Array(points),data:new Float32Array(data),indices};
}

// A 24 m step is an exact number of texels at every preset. Recentring
// cannot move a groove relative to its road. The last 8 m remain unused.
export const coverage=192;
export const snapPath=q=>Math.round(q/24)*24;
const vertexShader=`
  uniform vec2 pathOrigin;
  attribute vec4 lane;
  attribute float useLevel;
  varying vec4 run;
  varying vec2 widthUse;
  varying vec2 world;
  void main(){
    world=position.xy;
    run=vec4(position.z,lane.yzw);
    widthUse=vec2(lane.x,useLevel);
    gl_Position=vec4((world-pathOrigin)*(2./${coverage}.),0.,1.);
  }`;
const fragmentShader=`
  varying vec4 run;
  varying vec2 widthUse;
  varying vec2 world;
  void main(){
    float halfWidth=widthUse.x;
    float end=min(run.y,run.z);
    float fade=smoothstep(.0,min(2.8,.33*(run.y+run.z)),end);
    float strength=widthUse.y*(.51+.49*fade);
    float wander=.069*sin(dot(world,vec2(.181,-.107)))+.021*cos(dot(world,vec2(.401,.43)));
    float delta=abs(run.x-wander);
    float track=min(.781,halfWidth*.681);
    float rubber=abs(delta-track);
    float brake=smoothstep(-1.,2.5,run.w)*(1.-smoothstep(4.8,23.,run.w));
    float tire=exp(-9.6*rubber*rubber)*.55+exp(-32.*rubber*rubber)*.45;
    float margin=halfWidth-abs(run.x);
    float oil=(.35+.6*brake)*exp(-3.55*delta*delta);
    float joint=1.-smoothstep(.01,.158,margin);
    float gutter=.43*(1.-smoothstep(.05,.45,margin));
    gl_FragColor=vec4(strength*vec3(tire*(.73+.32*brake),oil,
                                  (joint*.57+gutter)*fade),1.);
  }`;

export function makeCarriageway(renderer,roads){
  const {points,data,indices}=wheelPaths(roads);
  const scene=new T.Scene(),camera=new T.Camera();
  const atlas=new T.WebGLRenderTarget(1,1,{depthBuffer:false,stencilBuffer:false});
  const pathOrigin=new T.Vector2(1e5,1e5);
  const geometry=new T.BufferGeometry();
  const a=new T.InterleavedBuffer(data,5);
  geometry.setAttribute('position',new T.BufferAttribute(points,3));
  geometry.setAttribute('lane',new T.InterleavedBufferAttribute(a,4,0));
  geometry.setAttribute('useLevel',new T.InterleavedBufferAttribute(a,1,4));
  geometry.setIndex(indices);
  // At lane merges, preserve the busier track. Repeated overlapping map
  // ways should never accumulate a white patch or erase an adjacent lane.
  const material=new T.ShaderMaterial({vertexShader,fragmentShader,uniforms:{pathOrigin:{value:pathOrigin}},
    side:T.DoubleSide,depthTest:false,depthWrite:false,blending:T.CustomBlending,
    blendEquation:T.MaxEquation,blendSrc:T.OneFactor,blendDst:T.OneFactor});
  const mesh=new T.Mesh(geometry,material);
  mesh.frustumCulled=false;
  scene.background=new T.Color(0);scene.add(mesh);
  return {wheelField:atlas.texture,pathOrigin,update(p,quality){
    const size=[768,1152,1536][quality];
    if(atlas.width===size&&Math.max(Math.abs(p.x-pathOrigin.x),Math.abs(p.z-pathOrigin.y))<30)return;
    if(atlas.width!==size)atlas.setSize(size,size);
    pathOrigin.set(snapPath(p.x),snapPath(p.z));
    const target=renderer.getRenderTarget();
    renderer.setRenderTarget(atlas);renderer.render(scene,camera);renderer.setRenderTarget(target);
  }};
}

export const roadWear=`
  uniform sampler2D wheelField;
  uniform vec2 pathOrigin;
  vec3 wheelPathsAt(vec2 p,float d){
    if(d>=57.)return vec3(0.);
    vec2 at=(p-pathOrigin)/${coverage}.;
    // 30 m of travel + the 57 m far fade fits inside the live 96 m
    // half extent. Only suppress edge clamping for detached cameras.
    float cutoff=max(abs(at.x),abs(at.y));
    return texture2D(wheelField,.5+at).rgb*
      (1.-smoothstep(32.,57.,d))*(1.-smoothstep(.465,.50,cutoff));
  }`;
