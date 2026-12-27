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

// The active street owns a single batch. Only the launch attributes change
// on contact. Drag, gravity, the first bounce and cooling run in the shader.
export function makeFragments(T){
  const n=40,geo=new T.InstancedBufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute([-.5,-.5,0,.5,-.5,0,-.5,.5,0,.5,.5,0],3));
  geo.setIndex([0,1,2,2,1,3]);
  const attr=name=>{
    const a=new T.InstancedBufferAttribute(new Float32Array(n*4),4).setUsage(T.DynamicDrawUsage);
    geo.setAttribute(name,a);return a;
  };
  const origin=attr('origin'),velocity=attr('velocity'),color=attr('tint');
  const age={value:0};
  const material=new T.ShaderMaterial({
    uniforms:{age},transparent:true,depthWrite:false,toneMapped:false,
    vertexShader:`
      uniform float age;
      attribute vec4 origin,velocity,tint;
      varying vec4 shade;
      varying vec2 local;
      void main(){
        float t=max(0.,age-origin.w),duration=velocity.w;
        float phase=t/duration;
        bool hot=tint.w<0.;
        float vy=velocity.y;
        float contact=sqrt(vy*vy+19.62*origin.y);
        float rebound=max(0.,t-(vy+contact)/9.81);
        vec3 p=origin.xyz+velocity.xyz*(t-.59*rebound);
        p.y=rebound>0.?max(0.,rebound*(contact*.29-4.905*rebound)):p.y-4.905*t*t;
        vec4 at=modelViewMatrix*vec4(p,1.);
        vec3 v=mat3(modelViewMatrix)*vec3(velocity.x,rebound>0.?contact*.29-9.81*rebound:vy-9.81*t,velocity.z);
        vec2 along=normalize(v.xy+vec2(.0001));
        if(!hot){
          float a=(24.+velocity.x*4.)*t+velocity.z*3.;
          along=vec2(cos(a),sin(a));
        }
        vec2 across=vec2(-along.y,along.x);
        float width=abs(tint.w),span=hot?min(.196,.039+length(v.xy)*.020):width*1.75;
        at.xy+=along*position.x*span+across*position.y*width;
        gl_Position=projectionMatrix*at;
        local=position.xy;
        float fade=step(origin.w,age)*(1.-smoothstep(.46,1.,phase));
        shade=vec4(tint.rgb*(hot?1.-.53*phase:.69+.31*sin(t*40.+velocity.x)),fade);
      }`,
    fragmentShader:`
      varying vec4 shade;
      varying vec2 local;
      void main(){
        float x=.5+local.x;
        bool hot=shade.r>1.25;
        float edge=hot?abs(local.y)*(1.8-1.11*x):abs(local.y+.12*local.x)+.58*abs(local.x);
        float taper=1.-smoothstep(.21,.5,edge);
        vec3 color=hot?shade.rgb*vec3(.62+x*.61,.19+x*.99,.09+x*x):shade.rgb;
        gl_FragColor=vec4(color,shade.a*taper*(hot?.17+x*.83:1.));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(geo,material);
  // Prepare the HDR program in the loading render without drawing sparks.
  geo.instanceCount=0;
  mesh.name='Contact fragments';mesh.frustumCulled=false;
  mesh.onAfterRender=()=>{
    if(!geo.instanceCount)mesh.visible=false;
    delete mesh.onAfterRender;
  };
  const rand=Math.random;
  return {
    mesh,owner:null,
    emit(group,hit,speed){
      const s=sat(hit.severity),drag=sat((hit.slide-2)/14),kind=hit.material;
      if(soft.has(kind)||s<.19&&drag<.2||!Number.isFinite(hit.x+hit.z))return;
      const yaw=group.rotation.y,c=cos(yaw),d=sin(yaw);
      const norm=max(.01,Math.hypot(hit.side,hit.forward));
      const nx=(hit.side*c+hit.forward*d)/norm,nz=(hit.forward*c-hit.side*d)/norm;
      const along=Math.sign((nx*c-nz*d)*speed)||1;
      const steel=metal.has(kind),glass=isGlass(kind,s);
      const sparks=steel?Math.floor(4*s+12*drag+7*s*drag):0;
      const chips=Math.floor(10*s+(glass?6:0)+3*drag);
      const count=min(n,sparks+chips);
      if(!count)return;
      this.owner=group;mesh.visible=true;age.value=0;this.duration=0;
      mesh.position.set(hit.x,group.position.y+.018,hit.z);
      geo.instanceCount=count;
      for(let i=0;i<count;i++){
        const hot=i<sparks,light=glass&&(i-sparks)%2===0;
        const offset=(rand()-.5)*(.12+.44*s),lift=light?.64:.28+rand()*.21;
        const push=.08+rand()*(.22+.64*s);
        const tangent=(rand()-.5)*(1.9+10.8*s)+along*drag*(1.4+3.7*rand());
        const delay=rand()*(.024+drag*.065),lifetime=hot?.145+.22*rand():.39+.44*rand();
        this.duration=max(this.duration,delay+lifetime);
        origin.setXYZW(i,-nz*offset+.024*nx,lift,nx*offset+.024*nz,delay);
        velocity.setXYZW(i,nx*push-nz*tangent,(rand()-.23)*(1.32+s*3.4),nz*push+nx*tangent,lifetime);
        if(hot)color.setXYZW(i,3.4+rand()*1.2,.51+rand()*.85,.057+rand()*.21,-.009-.011*rand());
        else if(light)color.setXYZW(i,.68,1.05,1.45,.014+.021*rand());
        else {
          const grey=.07+rand()*.3;
          color.setXYZW(i,grey,grey*(wood.has(kind)?.61:1.06),grey*(wood.has(kind)?.28:1.12),.014+.022*rand());
        }
      }
      origin.needsUpdate=velocity.needsUpdate=color.needsUpdate=true;
    },
    tick(group,dt){
      if(this.owner!==group)return;
      age.value+=dt;
      if(!dt||age.value>=this.duration){mesh.visible=false;this.owner=null;}
    }
  };
}
