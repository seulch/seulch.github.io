// Plane-tree litter beside planted streets. Positions repeat when the block
// streams back in, without consuming the simulation's random sequence.
import {rng,offset,inside} from './map.js';
import {streetSectorSize} from './street-obstacles.js';
const {abs,sin,cos,max,min,floor,exp}=Math;
const capacity=384;
const level=(ground,x,z)=>ground.height(x,z,.015,1,0,.015)+.002;

export function scatter(site,ground){
  const {planting:p,side}=site,yaw=site.p.yaw;
  const random=rng(Math.imul(479,floor(p.x*100))+Math.imul(9109,floor(p.z*100)));
  const leaves=[];
  const count=12+floor(random()*17);
  for(let i=0;i<count;i++){
    const k=random(),across=k<.53?-.703-.31*random()**2:k<.76?-.97-1.52*random():-.23+random()*1.77;
    const along=(random()+random()-1)*6.7;
    const {x,z}=offset(p,yaw,along,side*across);
    const size=.047+.043*random(),angle=random()*6.283,seed=random();
    if(along*along+across*across<.24||inside(x,z,.085))continue;
    const y=level(ground,x,z);
    if(y>.098)continue;
    leaves.push({x,y,z,angle,seed,size,h:0,tilt:0,vx:0,vy:0,vz:0,rest:0});
  }
  return leaves;
}

// Tumble once per pass. Air pushes out from the bow, then trails the car.
// A wet leaf sticks to the street. A boot still nudges it along the ground.
export function displace(leaf,mover,wet){
  const {x,z,s,c,speed,boot}=mover;
  const dx=leaf.x-x,dz=leaf.z-z;
  if(abs(dx)>4||abs(dz)>4)return;
  const along=dx*s+dz*c,lateral=dx*c-dz*s;
  const distance=abs(lateral);
  if(boot){
    if(distance>.29||along<-.27||along>.41)return;
  }else if(distance>2.84||along< -2.34||along>2.58)return;
  const wake=boot?1-distance:1-.83*distance/2.84;
  const pressure=min(1,speed/(boot?5.6:21))*wake*(.66+.5*leaf.seed);
  const force=pressure*(1-wet*(boot?.48:.86));
  if(force<.079)return;
  const sideways=Math.sign(lateral||1)*force*(boot?.91:3.25),push=force*(boot?2.24:3.91);
  leaf.vx=s*push+c*sideways;leaf.vz=c*push-s*sideways;
  leaf.vy=(boot?1.66:3.42)*force*(1-.51*wet);
  leaf.rest=1.35;
}

export function tumble(q,ground,dt,wet){
  q.rest=max(0,q.rest-dt);
  const lift=q.vy;
  if(!lift&&!q.h)return;
  const decay=exp(-dt*(2.52+wet*2.3)),step=(1-decay)/(2.52+wet*2.3);
  const x=q.x+q.vx*step,z=q.z+q.vz*step;
  q.vx*=decay;q.vz*=decay;
  const h=q.y+q.h+(lift-3.54*dt)*dt;
  const newFloor=level(ground,x,z);
  if((newFloor>q.y+.035&&newFloor>h)||inside(x,z,.035)){
    q.vx*=-.26;q.vz*=-.26;
  }else{
    q.x=x;q.z=z;q.y=newFloor;
  }
  q.h=max(0,h-q.y);
  const spin=q.seed<.5?-1:1;
  q.angle+=spin*dt*(2+abs(lift)*2.27);
  q.vy=lift-7.08*dt;
  q.tilt=sin(q.angle*1.53)*min(1.39,q.h/q.size);
  if(!q.h){
    q.vy=q.vy< -1.32?-q.vy*.198*(1.-wet):0;
    q.vx*=.24;q.vz*=.24;
  }
}

function geometry(T){
  const g=new T.InstancedBufferGeometry(),pos=[],index=[];
  // A folded, lobed blade with a thin stem. The raised ridges run from
  // the petiole to each tip. The second layer is a contact shadow.
  const outline=[[0,1.04],[.19,.52],[.45,.63],[.38,.31],[.83,.49],[.65,.13],
    [.77,.08],[.48,-.18],[.64,-.41],[.29,-.38],[.18,-.51],[0,-.43]];
  outline.push(...outline.slice(1,-1).reverse().map(([x,z])=>[-x,z]));
  for(let layer=1;layer>=0;layer--){
    const start=pos.length/3;
    pos.push(0,layer?-1:.077,-.153);
    for(let i=0;i<outline.length;i++){
      const [x,z]=outline[i];
      pos.push(x,layer?-1:.016+abs(x)*.135+(i%2?.016:.066),z);
      index.push(start,start+i+1,start+1+(i+1)%outline.length);
    }
  }
  const n=pos.length/3;
  pos.push(-.026,.055,-.377,.026,.045,-.377,.049,.009,-.881,.007,.009,-.91);
  index.push(n,n+1,n+2,n,n+2,n+3);
  g.setIndex(index);
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  for(const key of ['site','state'])g.setAttribute(key,
    new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage));
  g.instanceCount=0;
  return g;
}

const vertexShader=`
  attribute vec4 site,state;
  uniform sampler2D lightField;
  uniform float wet,day;
  varying vec2 blade;
  varying vec3 tint,world;
  varying float shadow;
  void main(){
    float angle=state.x,h=state.z,size=site.w;
    shadow=position.y<0.?1.:0.;
    vec3 p=position;
    blade=p.xz;
    if(shadow>.5){
      p.y=0.;p.xz=p.xz*1.08+vec2(.034,.018);
    }else{
      float c=cos(state.y),s=sin(state.y);
      p.xy=mat2(c,s,-s,c)*p.xy;
      p.y+=h/max(.00001,size);
    }
    p.xz=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*p.xz;
    world=site.xyz+p*size;
    vec2 uv=(site.xz+vec2(2260.,1760.))/vec2(4860.,3330.);
    vec3 l=texture2D(lightField,vec2(uv.x,1.-uv.y)).rgb;
    vec3 pigment=mix(vec3(.154,.041,.011),vec3(.696,.376,.044),state.w);
    pigment=mix(pigment,vec3(.148,.189,.022),smoothstep(.65,1.,state.w));
    tint=pigment*(1.-.38*wet)*(vec3(.17,.24,.34)+2.9*l*l*(1.-day)+day*vec3(2.04,1.86,1.49));
    shadow*=1.-smoothstep(.015,.27,h)*.98;
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
  }`;

export function streetLeaves(T,parent,plan,ground,u,visibility){
  const g=geometry(T),mesh=new T.Mesh(g,new T.ShaderMaterial({
    uniforms:u,side:T.DoubleSide,forceSinglePass:true,transparent:true,depthWrite:false,
    vertexShader,fragmentShader:visibility+`
      varying vec2 blade;
      varying vec3 tint,world;
      varying float shadow;
      void main(){
        if(shadow>.0){gl_FragColor=vec4(.002,.001,.001,shadow*.53);return;}
        float ridge=abs(blade.x);
        float vein=abs(fract(2.74*(blade.y-ridge*.74))-.5);
        float veins=1.-smoothstep(.01,.056,min(ridge,vein));
        vec3 light=tint*(.79+.24*blade.x+veins*.23+.17*blade.y);
        gl_FragColor=vec4(light*(.21+.79*shadeAt(world,vec3(0.,1.,0.))),1.);
        #include <colorspace_fragment>
      }`
  }));
  mesh.name='Curbside leaves';mesh.frustumCulled=false;mesh.visible=false;parent.add(mesh);
  const clusters=new Map(),movers=[];
  const {site,state}=g.attributes;
  let lastTime,prevX,prevZ,anchorX=Infinity,anchorZ=Infinity;
  function refresh(x,z){
    if((x-anchorX)**2+(z-anchorZ)**2<9)return;
    anchorX=x;anchorZ=z;
    for(const key of clusters.keys()){
      if((key.planting.x-x)**2+(key.planting.z-z)**2>44**2)clusters.delete(key);
    }
    // The light anchor and its tree may lie in adjacent tiles.
    const key=floor(x/streetSectorSize)*1000+floor(z/streetSectorSize);
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      const sector=plan.sectors.get(key+i*1000+j);
      if(!sector)continue;
      for(const q of sector.lights){
        if(!q.planting||clusters.has(q)||(q.planting.x-x)**2+(q.planting.z-z)**2>38**2)continue;
        clusters.set(q,scatter(q,ground));
      }
    }
  }
  return (player,cars,wet,time,tier)=>{
    const {x,z}=player,dt=min(.077,max(0,time-lastTime||0));
    const dx=x-prevX,dz=z-prevZ;
    lastTime=time;prevX=x;prevZ=z;
    if(!tier){mesh.visible=false;return;}
    refresh(x,z);
    movers.length=0;
    const step=Math.hypot(dx,dz);
    if(!player.car&&dt&&step>.41*dt&&step<10*dt)
      movers.push({x,z,s:dx/step,c:dz/step,speed:step/dt,boot:true});
    for(const car of cars){
      if(!dt||!car.active||abs(car.speed)<3.5||abs(car.x-x)>34||abs(car.z-z)>34)continue;
      const dir=Math.sign(car.speed);
      movers.push({x:car.x,z:car.z,s:sin(car.yaw)*dir,c:cos(car.yaw)*dir,speed:abs(car.speed)});
    }
    let n=0;
    const radius=tier>=2?32:21;
    for(const leaves of clusters.values())for(const q of leaves){
      if(!q.rest&&!q.h&&!q.vy&&movers.length)for(const m of movers){
        displace(q,m,wet);
        if(q.rest)break;
      }
      if(dt&&(q.rest||q.h||q.vy))tumble(q,ground,dt,wet);
      const d2=(q.x-x)**2+(q.z-z)**2;
      if(n===capacity||d2>radius*radius)continue;
      const weight=min(1,(radius*radius-d2)/(.51*radius*radius));
      site.setXYZW(n,q.x,q.y,q.z,q.size*weight);
      state.setXYZW(n++,q.angle,q.tilt,q.h,q.seed);
    }
    mesh.visible=n>0;g.instanceCount=n;
    if(n)site.needsUpdate=state.needsUpdate=true;
  };
}
