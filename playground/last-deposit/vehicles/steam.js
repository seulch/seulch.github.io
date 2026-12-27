import * as T from 'three';
import {dimensions} from '../collision.js';

const {abs,sin,cos,min,max}=Math;
const saturate=x=>min(1,max(0,x));

// A small seamless field of eddies. All three channels use different phases,
// so a rolling wisp can distort its edge without moving the entire sprite.
function turbulence(){
  const n=64,texels=new Uint8Array(n*n*4);
  let seed=713;
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)>>>8)/16777216;
  for(let channel=0;channel<3;channel++){
    for(let period=4,amp=127;period<=32;period*=2,amp*=.55){
      const grid=Float32Array.from({length:period*period},random);
      for(let j=0;j<n;j++)for(let i=0;i<n;i++){
        const x=i*period/n,y=j*period/n,a=x|0,b=y|0,c=(a+1)%period,d=(b+1)%period;
        const u=(x-a)**2*(3-2*(x-a)),v=(y-b)**2*(3-2*(y-b));
        const lo=grid[a+b*period]*(1-u)+grid[c+b*period]*u;
        const hi=grid[a+d*period]*(1-u)+grid[c+d*period]*u;
        const k=(i+j*n)*4;
        texels[k+channel]+=amp*(lo*(1-v)+hi*v);
        texels[k+3]=255;
      }
    }
  }
  const field=new T.DataTexture(texels,n,n);
  field.wrapS=field.wrapT=T.RepeatWrapping;
  field.magFilter=T.LinearFilter;field.minFilter=T.LinearMipmapLinearFilter;
  field.generateMipmaps=true;field.needsUpdate=true;
  return field;
}

// One draw for every leaking car. A puff retains the velocity and position
// it had when it escaped, then loses momentum to the surrounding air.
function batch(parent){
  const capacity=96,g=new T.InstancedBufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
  g.setIndex([0,1,2,0,2,3]);g.instanceCount=0;
  function attribute(name){
    const a=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4);
    g.setAttribute(name,a.setUsage(T.DynamicDrawUsage));return a;
  }
  const birth=attribute('birth'),carried=attribute('carried'),curl=attribute('curl');
  const uniforms={clock:{value:0},day:{value:0},field:{value:turbulence()}};
  const material=new T.ShaderMaterial({
    uniforms,depthWrite:false,transparent:true,
    vertexShader:`
      uniform float clock;
      attribute vec4 birth,carried,curl;
      varying vec2 q,phase;
      varying float strength;
      void main(){
        float t=clock-birth.w,life=t/carried.w;
        if(life>=1.||life<0.){gl_Position=vec4(3.,0.,0.,1.);return;}
        float seed=curl.x;
        vec3 center=birth.xyz;
        center.xz+=carried.xz*(.24*(1.-exp(-t*4.17)));
        center.xz+=t*(curl.yz+vec2(.132*sin(3.65*t+seed),.11*cos(2.18*t+seed)));
        center.y+=t*(carried.y-.13*life)+.055*t*sin(seed+4.2*t);
        vec4 eye=viewMatrix*vec4(center,1.);
        float radius=.127+t*(.58+.09*sin(seed))+.12*life*life;
        // Avoid a screen-filling quad when the wind carries a wisp past
        // the hood camera. Its opacity is already near zero at this range.
        if(eye.z>-.31){gl_Position=vec4(3.,0.,0.,1.);return;}
        radius=min(radius,-eye.z*.79);
        eye.xy+=position.xy*vec2(radius,radius*(1.18+.19*cos(seed+2.*t)));
        float spin=seed+t*(.38+.59*sin(seed*1.6));
        q=mat2(cos(spin),sin(spin),-sin(spin),cos(spin))*position.xy;
        phase=vec2(seed*.11,seed*.24)+t*vec2(.077,-.14);
        float fade=smoothstep(.0,.079,t)*(1.-smoothstep(.05,1.,life));
        strength=curl.w*fade*smoothstep(.3,1.46,-eye.z);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      uniform sampler2D field;
      uniform float day;
      varying vec2 q,phase;
      varying float strength;
      void main(){
        vec3 eddy=texture2D(field,.37*q+phase).rgb;
        vec2 flow=q+(eddy.rg-.5)*.69;
        float detail=texture2D(field,.64*flow-phase.yx).b;
        float body=1.-smoothstep(.045,.82,dot(flow,flow));
        float cloud=smoothstep(.21,.79,.54*eddy.b+.46*detail);
        float alpha=strength*body*(.18+1.27*cloud)*(1.-smoothstep(.58,1.,dot(q,q)));
        vec3 vapor=mix(vec3(.31,.364,.419),vec3(.88,.935,.975),day);
        gl_FragColor=vec4(vapor*(.82+.37*detail),alpha);
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(g,material);
  mesh.name='Coolant vapor';mesh.frustumCulled=false;mesh.renderOrder=3;
  mesh.onBeforeRender=(_,scene)=>{uniforms.day.value=saturate((scene.environmentIntensity-.38)/.62);};
  parent.add(mesh);
  return {g,mesh,birth,carried,curl,uniforms,capacity,next:0};
}

export function makeSteam(parent){
  const sources=new WeakMap();
  let particles,clock=0,expires=0;
  function hide(){
    if(!particles)return;
    particles.mesh.visible=false;
    particles.g.instanceCount=particles.next=0;
    expires=0;
  }
  function update(cars,player,dt,quality){
    if(parent.visible===false)return hide();
    if(!(dt>0)){
      // Zero instances in the loading render upload the small noise field
      // and compile the street shader before the first radiator rupture.
      particles??=batch(parent);
      return;
    }
    dt=min(.125,dt);clock+=dt;
    const mobile=quality===0,range=mobile?28:quality===1?42:58;
    let wrote=false;
    for(const car of cars){
      if(!car.damage?.length||car.hp>=100||car.active===false||car.model?.visible===false)continue;
      const dist2=(player.x-car.x)**2+(player.z-car.z)**2;
      if(dist2>range*range)continue;
      const {W,L}=dimensions(car.type),wear=saturate((88-(car.hp??100))/57);
      let hit=null,crush=.318-.082*wear;
      for(const d of car.damage){
        // A long grazing scrape across a fender doesn't burst the radiator.
        // The damage model clamps side contacts at least .18 m aft.
        if(d.z<L-.07||d.slide>.77)continue;
        const corner=saturate((abs(d.x)-.28*d.span)/W);
        const depth=d.depth*(1-.38*corner*corner)*(1-.33*d.slide);
        if(depth>crush){hit=d;crush=depth;}
      }
      if(!hit)continue;
      let source=sources.get(car);
      if(!source||source.hit!==hit){
        // A fresh rupture vents right at the crushed seam. A vehicle loaded
        // with an older dent should resume leaking without a second burst.
        const burst=car.collision?.age<.17&&car.collision.forward>.83;
        source={hit,phase:Math.random()*6.28,pending:burst?2:1,start:burst?clock:clock-1};
        sources.set(car,source);
      }
      const jet=max(0,1-(clock-source.start)/.53);
      const intensity=saturate((crush-.215)*3.74+.19*wear);
      const pulse=.76+.16*sin(clock*2.7+source.phase)+.08*cos(clock*6.1+source.phase);
      const distance=saturate(1.84-1.84*dist2/(range*range));
      source.pending+=dt*(mobile?9:15)*(.68+intensity*.47)*(pulse+.46*jet);
      if(source.pending<1)continue;
      const sn=sin(car.yaw),cs=cos(car.yaw),speed=car.speed||0,side=car.slip||0;
      const vx=sn*speed+cs*side,vz=cs*speed-sn*side;
      const wind=.24+.11*sin(clock*.91),wash=min(1,abs(speed)/12);
      // As the hood folds upward the open seam rises with it. At speed
      // air entering the grille lifts the escaping jet over the ridge.
      const y=(car.model?.position.y??.012)+(car.type==='van'?.948:.811)
        +hit.depth*(.146+.157*wash);
      const pool=particles??=batch(parent);
      while(source.pending>=1){
        source.pending-=1;
        const x=hit.x*(.76+.21*jet)+(Math.random()-.5)*min(.32,hit.span*.34)*(1-.68*jet);
        const z=L-.178-.81*hit.depth+.075*jet+Math.random()*.062;
        const lifetime=(1.28+Math.random()*.81)*(1-.43*wash);
        const born=clock-min(dt,source.pending*.062),i=pool.next;
        pool.birth.setXYZW(i,car.x+x*cs+z*sn-vx*(clock-born),y,car.z+z*cs-x*sn-vz*(clock-born),born);
        pool.carried.setXYZW(i,vx*.94,.91+Math.random()*.39+intensity*.165+.39*jet+.21*wash,vz*.94,lifetime);
        const opacity=(mobile?.37:.24)*(.44+intensity*.64)*distance*(pulse+.19*jet)*(1-.38*wash);
        pool.curl.setXYZW(i,Math.random()*37,wind+(Math.random()-.5)*.38,-.09+(Math.random()-.5)*.39,opacity);
        pool.next=(i+1)%pool.capacity;
        pool.g.instanceCount=min(pool.capacity,pool.g.instanceCount+1);
        expires=max(expires,born+lifetime);wrote=true;
      }
    }
    if(!particles)return;
    const {mesh,uniforms,birth,carried,curl}=particles;
    if(clock>=expires){if(mesh.visible)hide();return;}
    mesh.visible=true;
    if(wrote)birth.needsUpdate=carried.needsUpdate=curl.needsUpdate=true;
    uniforms.clock.value=clock;
  }
  update.hide=hide;
  return update;
}
