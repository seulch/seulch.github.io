// Short, contact-local effects. No scene post-process or per-vehicle particle systems.
const {sin,cos,abs,min,max,sqrt,PI}=Math;
const sat=n=>min(1,max(0,n));
const metal=new Set(['vehicle','lamp','bollard','post','signal','utility','shelter','kiosk','rail','fence','metal',
  'streetlamp','utility pole','gantry','shelter post','timetable','delivery scooter','scooter wheel','handlebars',
  'payphone','utility cabinet','stair railing','canopy post','screen support','screen brace','station sign',
  'river sign','ticket dispenser','barrier arm','parking sign','loading bay jamb']);
const soft=new Set(['cone','bin','water','plastic','cardboard','recycling bin','refuse']);
const pane=new Set(['shelter','kiosk','glass','timetable','payphone','menu board']);
const wood=new Set(['tree','bench','wood']);
export const canScuff=kind=>!soft.has(kind);
const isGlass=(kind,s)=>pane.has(kind)&&s>.28||kind==='vehicle'&&s>.59||!soft.has(kind)&&s>.82;

// Reusable mono transients. Vary the onset spacing and playback rate at each
// contact so scraping a rail doesn't retrigger an identical explosion.
export function makeImpactSounds(ac){
  const rate=ac.sampleRate,tau=2*PI;
  const sample=(duration,fill)=>{
    const b=ac.createBuffer(1,Math.ceil(duration*rate),rate);
    const a=b.getChannelData(0);
    for(let i=0;i<a.length;i++)a[i]=fill(i/rate,i);
    return b;
  };
  const noise=()=>Math.random()*2-1;
  let low=0,mid=0;
  const thud=sample(.34,t=>{
    low+=(noise()-low)*min(1,1020/rate);
    const hit=sin(tau*(49*t+1.42*(1-Math.exp(-82*t))));
    return (.64*hit+1.24*low)*Math.exp(-19*t)*sat(t*720);
  });
  const crumple=sample(.35,t=>{
    mid+=(noise()-mid)*min(1,11900/rate);
    const pop=.48+.44*sin(312*t+2.2*sin(162*t))**4;
    return Math.tanh(3.1*mid)*Math.exp(-15*t)*pop;
  });
  const ring=sample(.43,t=>{
    const bend=.985*t+.0011*(1-Math.exp(-69*t));
    return (.42*sin(tau*351*bend)+.25*sin(tau*593*t)+.19*sin(tau*1168*bend)+
      .11*sin(tau*1805*t))*Math.exp(-17*t)*sat(t*610);
  });
  const scrape=sample(.53,t=>{
    const n=noise();mid+=(n-mid)*min(1,17300/rate);low+=(n-low)*min(1,3710/rate);
    const friction=.55+.29*sin(127*t+sin(74*t)*2.8)+.16*sin(359*t);
    return ((mid-low)*1.9+.17*sin(tau*1070*t+sin(133*t)*7))*friction*sat(t*105)*Math.exp(-5.5*t)*sat((.53-t)*20);
  });
  const scatter=ac.createBuffer(1,Math.ceil(.79*rate),rate);
  const shards=scatter.getChannelData(0);
  for(let i=0;i<29;i++){
    const start=Math.floor(rate*(.008+Math.random()**2*.535));
    const f=tau*(1560+Math.random()*4600),amplitude=(.09+Math.random()*.13)*(1-start/shards.length);
    for(let j=0;j<rate*.19;j++){
      const t=j/rate;
      shards[start+j]+=amplitude*(sin(f*t)+.48*sin(1.619*f*t)+noise()*.46)*Math.exp(-47*t);
    }
  }
  return {thud,crumple,ring,scrape,scatter};
}

export function impactSound(sound,severity=.46,kind='vehicle',slide=0){
  const s=sat(severity),speed=sat((slide-1.7)/14);
  const ac=sound.ctx,t=ac.currentTime;
  if(s<.022&&speed<.07||t<(sound.nextContact||0)&&s<.56)return;
  sound.nextContact=t+.066;
  const play=(sample,delay,volume,pitch)=>{
    if(volume<.003)return;
    const src=ac.createBufferSource(),gain=ac.createGain();
    src.buffer=sample;
    src.playbackRate.value=pitch*(.95+Math.random()*.10);gain.gain.value=volume;
    src.connect(gain);gain.connect(sound.effects);src.start(t+delay);
  };
  const {thud,crumple,ring,scrape,scatter}=sound.impacts;
  const muffled=soft.has(kind),steel=metal.has(kind),mass=muffled?.071+.44*s:s;
  const hollow=kind==='bin'||kind==='recycling bin';
  play(thud,0,mass*.69,hollow?.89:1.39-.59*s+(muffled?.33:0));
  play(crumple,.002,mass*(steel?.59:.46),wood.has(kind)?.70:muffled?1.56:1.04-.17*s);
  if(hollow)play(thud,.091,mass*.31,1.23);
  if(steel)play(ring,.005,mass*.212,kind==='vehicle'?.79:1.09);
  if(s>.42&&!muffled)play(crumple,.03+.021*Math.random(),mass*.32,.64+.15*Math.random());
  if(isGlass(kind,s))play(scatter,.026,.62*s,.96);
  if(speed>0&&!muffled)play(scrape,.012,sqrt(speed)*(.15+.31*s),steel?1.16:wood.has(kind)?.53:.81);
}

// The active street owns one batch. Origin, velocity and tint are uploaded
// only on contact. Fine spray, body chips and hot grains have distinct drag,
// exposed area and lifetimes. Permanent pieces use the separate street solver.
export function makeFragments(T){
  const capacity=80,geo=new T.InstancedBufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute([-.5,-.5,0,.5,-.5,0,-.5,.5,0,.5,.5,0],3));
  geo.setIndex([0,1,2,2,1,3]);
  const attr=name=>{
    const a=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage);
    geo.setAttribute(name,a);return a;
  };
  const origin=attr('origin'),velocity=attr('velocity'),color=attr('tint'),shape=attr('shape');
  const age={value:0};
  const material=new T.ShaderMaterial({
    uniforms:{age},transparent:true,depthWrite:false,toneMapped:false,
    vertexShader:`
      uniform float age;
      attribute vec4 origin,velocity,tint,shape;
      varying vec4 shade;
      varying vec2 local;
      varying vec3 fragmentType;
      void main(){
        float t=max(0.,age-origin.w),phase=t/velocity.w;
        float id=shape.x,seed=shape.y;
        bool powder=id>2.5,hot=id<.5;
        float vy=velocity.y;
        float contact=sqrt(vy*vy+19.62*origin.y);
        float rebound=max(0.,t-(vy+contact)/9.81);
        float travel=t-.64*rebound;
        float drag=shape.z;
        vec3 p=origin.xyz+velocity.xyz*((1.-exp(-drag*travel))/drag);
        if(powder){
          p.y=max(.105,p.y-.38*t*t);
        }else{
          p.y=rebound>0.?max(.005,rebound*(contact*.286-4.905*rebound)):origin.y+vy*t-4.905*t*t;
        }
        vec4 at=modelViewMatrix*vec4(p,1.);
        vec3 v=velocity.xyz*exp(-drag*travel)*(rebound>0.?.36:1.);
        v.y=rebound>0.?contact*.286-9.81*rebound:vy-9.81*t;
        v=mat3(modelViewMatrix)*v;
        vec2 along=normalize(v.xy+vec2(.0001));
        float width=tint.w,span,glint=1.;
        float fade=step(origin.w,age)*(1.-smoothstep(.42,1.,phase));
        if(powder){
          width*=.34+.93*smoothstep(0.,1.,phase);
          span=width*(1.29+.47*seed);
          along=vec2(cos(seed*3.14+.47*t),sin(seed*3.14+.47*t));
          fade*=shape.w*(.26+.74*smoothstep(0.,.119,phase));
        }else if(hot){
          span=min(.236,.009+length(v.xy)*.019);
          glint=1.-.81*phase;
          fade*=1.-smoothstep(.0,.15,rebound);
        }else{
          // An edge-on fragment foreshortens during its tumble and briefly
          // flashes the sky. It lies still after its rebound has decayed.
          float spin=min(t,(vy+1.5*contact)/9.81);
          float a=seed*16.37+shape.w*spin;
          float plane=sin(1.29*a+seed);
          glint=.36+.31*abs(plane)+(id>1.5?1.36:.4)*pow(abs(plane),16.);
          along=vec2(cos(a),sin(a));
          span=width*(1.23+1.2*seed);
          width*=.16+.84*abs(plane);
          fade*=1.-smoothstep(.086,.255,rebound);
        }
        vec2 across=vec2(-along.y,along.x);
        at.xy+=along*position.x*span+across*position.y*width;
        gl_Position=projectionMatrix*at;
        local=position.xy;fragmentType=vec3(id,seed,phase);
        shade=vec4(tint.rgb*glint,fade);
      }`,
    fragmentShader:`
      varying vec4 shade;
      varying vec2 local;
      varying vec3 fragmentType;
      float hash(vec2 p){
        vec3 j=fract(vec3(p.xyx)*vec3(.1251,.1137,.1397));
        j+=dot(j,j.yzx+15.43);
        return fract((j.x+j.y)*j.z);
      }
      float cloudNoise(vec2 p){
        vec2 a=floor(p),b=fract(p);b*=b*(3.-2.*b);
        return mix(mix(hash(a),hash(a+vec2(1.,0.)),b.x),
          mix(hash(a+vec2(0.,1.)),hash(a+1.),b.x),b.y);
      }
      void main(){
        float id=fragmentType.x,seed=fragmentType.y,phase=fragmentType.z;
        float x=local.x+.5;
        float alpha=shade.a;
        vec3 color=shade.rgb;
        if(id>2.5){
          vec2 p=local*(5.2-phase*1.3)+vec2(17.*seed,phase*.56);
          float curl=cloudNoise(p)*.71+cloudNoise(p*2.53+seed)*.34;
          float r=length(local);
          alpha*=(1.-smoothstep(.07,.49,r))*(.19+.98*curl)*smoothstep(.055,.53,curl);
        }else if(id<.5){
          float taper=1.-smoothstep(.09,.47,abs(local.y)*(1.65-.89*x));
          color*=vec3(.46+x*.68,.22+x*.89,.11+x*x);
          alpha*=taper*(.15+x*.85);
        }else{
          float edge=abs(local.y+(.47*seed-.21)*local.x)+.51*abs(local.x-.18*seed);
          alpha*=1.-smoothstep(.27,.45,edge);
        }
        gl_FragColor=vec4(color,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(geo,material);
  geo.instanceCount=0;
  mesh.name='Contact fragments';mesh.frustumCulled=false;
  mesh.onAfterRender=()=>{
    if(!geo.instanceCount)mesh.visible=false;
    delete mesh.onAfterRender;
  };
  // Keep visual detail independent of the random stream used by traffic.
  let seedState=2903;
  const rand=()=>((seedState=Math.imul(seedState,1664525)+1013904223>>>0)/4294967296);
  return {
    mesh,owner:null,
    emit(group,hit,speed,wetness=0,daylight=1){
      const s=sat(hit.severity),drag=sat(((hit.slide||0)-2)/14),kind=hit.material;
      if(soft.has(kind)||s<.19&&drag<.2||!Number.isFinite(hit.x+hit.z))return;
      const yaw=group.rotation.y,c=cos(yaw),d=sin(yaw);
      // across/along point from the moving body towards the obstacle.
      // side/forward are the *position* of the hit on that body. Using
      // them as a normal sends an oblique burst through the struck wall.
      const across=hit.across??hit.side,along=hit.along??hit.forward;
      const norm=max(.01,Math.hypot(across,along));
      const nx=(across*c+along*d)/norm,nz=(along*c-across*d)/norm;
      const skim=Math.sign(across*speed)||1;
      const steel=metal.has(kind),glass=isGlass(kind,s),car=kind==='vehicle';
      const wet=sat(wetness),sun=sat(daylight);
      const spray=Math.floor(17*sat((s-.31)/.62)+drag*3);
      const sparks=steel?Math.floor((14*s*s+15*drag+7*s*drag)*(1-.29*wet)):0;
      const chips=Math.floor(18*s+(glass?10:0)+4*drag+8*s*wet);
      const count=min(capacity,spray+sparks+chips);
      if(!count)return;
      // A moving collision plane carries both windscreens' fragments
      // forward. Static impacts rebound wholly on the free side.
      const carry=car?max(-8,min(8,speed*along)):0;
      const dust=wood.has(kind)?[.274,.178,.086]:car?[.198,.213,.216]:[.396,.341,.272];
      this.owner=group;mesh.visible=true;this.duration=0;
      age.value=min(.05,max(.012,hit.age||0));
      mesh.position.set(hit.x,group.position.y+.018,hit.z);
      geo.instanceCount=count;
      for(let i=0;i<count;i++){
        const powder=i<spray,hot=!powder&&i<spray+sparks;
        const light=!hot&&!powder&&(glass&&i%2===0||wet>.4&&i%3===0);
        const wing=i%2?1:-1,seed=rand();
        const offset=wing*(.062+(.17+.28*s)*rand());
        const lift=powder?.18+rand()*.438:light?.53+rand()*.205:.19+rand()*.275;
        const push=carry-(.34+rand()*(.51+2.27*s));
        const tangent=wing*(.45+s*(1.96+rand()*(hot?14.2:powder?8.9:9.25)))+skim*drag*(2.54+5.78*rand());
        const delay=i<2?0:rand()*(.028+drag*.061);
        const life=powder?.419+rand()*.362:hot?.162+.221*rand():.349+.431*rand();
        const vy=powder?.26+rand()*(1.65+s*2.7):(rand()-(hot?.37:.29))*(1.45+s*4.6);
        const dragRate=powder?4.48+rand()*1.51:hot?1.43:.548;
        this.duration=max(this.duration,delay+life);
        origin.setXYZW(i,-nz*offset-.086*nx,lift,nx*offset-.086*nz,delay);
        velocity.setXYZW(i,nx*push-nz*tangent,vy,nz*push+nx*tangent,life);
        if(powder){
          const tint=(.31+.69*sun)*(.74+rand()*.44);
          color.setXYZW(i,(dust[0]*(1.-wet)+.41*wet)*tint,(dust[1]*(1.-wet)+.502*wet)*tint,
            (dust[2]*(1.-wet)+.56*wet)*tint,.51+rand()*.87);
        }else if(hot)color.setXYZW(i,4.7+rand()*1.8,.94+rand()*.87,.084+rand()*.29,.011+.014*rand());
        else if(light)color.setXYZW(i,.526,.777,.984,.014+.031*rand());
        else {
          const grey=.079+rand()*.253;
          color.setXYZW(i,grey,grey*(wood.has(kind)?.61:1.06),grey*(wood.has(kind)?.28:1.12),.016+.033*rand());
        }
        shape.setXYZW(i,powder?3:hot?0:light?2:1,seed,dragRate,powder?.268*s:(rand()-.44)*67);
      }
      origin.needsUpdate=velocity.needsUpdate=color.needsUpdate=shape.needsUpdate=true;
    },
    tick(group,dt){
      if(this.owner!==group)return;
      age.value+=dt;
      if(!dt||age.value>=this.duration){mesh.visible=false;this.owner=null;geo.instanceCount=0;}
    }
  };
}
