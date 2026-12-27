import {trace} from './scrub.js';

const {cos,sin,abs,max,min}=Math;
const grain=`
  float rubberHash(vec2 p){
    vec3 r=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    r+=dot(r,r.yzx+33.33);
    return fract((r.x+r.y)*r.z);
  }
  float rubberNoise(vec2 p){
    vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(rubberHash(i),rubberHash(i+vec2(1,0)),f.x),
               mix(rubberHash(i+vec2(0,1)),rubberHash(i+1.),f.x),f.y);
  }
`;

// A rolling queue of wheel-to-wheel segments survives long enough to read
// a skid on the drive back. Rain washes rubber away more quickly.
export function tireMarks(batch,world,u,random){
  const road=batch(world,'Skid marks',2048,['beginTread','endTread','ends','loadAge'],u,`
    uniform float now,mirrorPass;
    attribute vec4 beginTread,endTread,ends,loadAge;
    varying vec3 strip;
    varying vec2 floorXZ;
    void main(){
      float t=position.y*.5+.5;
      float age=(now-loadAge.z)/loadAge.w;
      if(age>1.||mirrorPass>.5){gl_Position=vec4(3.,3.,3.,1.);return;}
      vec4 center=mix(beginTread,endTread,t);
      vec2 span=mix(ends.xy,ends.zw,t);
      floorXZ=center.xz+position.x*span;
      vec3 p=vec3(floorXZ.x,center.y,floorXZ.y);
      float fade=(1.-smoothstep(.53,1.,age))*(1.-smoothstep(42.,64.,length(cameraPosition-p)));
      strip=vec3(position.x,center.w,mix(loadAge.x,loadAge.y,t)*fade);
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`,grain+`
    uniform float day;
    varying vec3 strip;
    varying vec2 floorXZ;
    void main(){
      float x=strip.x;
      float sand=rubberNoise(floorXZ*67.);
      float run=rubberNoise(vec2(x*24.,strip.y*.8));
      float rough=abs(x)+.09*(sand-.5)+.085*(run-.5);
      float land=1.-smoothstep(.79,1.,rough);
      float gap=min(abs(rough-.24),abs(rough-.663));
      float groove=smoothstep(.014,.057+min(.065,.36*fwidth(x)),gap);
      float scuff=.61+.22*run+.28*sand;
      float ragged=1.-smoothstep(.61,1.,rubberNoise(vec2(x*6.,strip.y*4.))) * .32;
      vec3 pigment=mix(vec3(.0018,.0025,.0032),vec3(.008,.009,.011),day);
      gl_FragColor=vec4(pigment,land*strip.z*mix(.57,1.,groove)*scuff*ragged);
      #include <colorspace_fragment>
    }`);
  const vapor=batch(world,'Brake smoke',230,['birth','drift','density'],u,`
    uniform float now,mirrorPass,day;
    attribute vec4 birth,drift,density;
    varying vec2 local;
    varying vec3 plume;
    varying vec3 tint;
    void main(){
      float t=now-birth.w,f=t/drift.w;
      if(f>1.||mirrorPass>.5){gl_Position=vec4(3.,3.,3.,1.);return;}
      vec3 p=birth.xyz+drift.xyz*t/(1.+t*1.85);
      p.y+=t*(.17+.33*density.x);
      vec4 at=viewMatrix*vec4(p,1.);
      float size=(.143+f*(1.43+.39*density.x))*(.83+.41*density.z);
      float a=density.x*19.+t*(density.x*2.-1.);
      local=position.xy;
      at.xy+=mat2(cos(a),sin(a),-sin(a),cos(a))*local*size;
      float h=(p.y-birth.y)+at.y-(viewMatrix*vec4(p,1.)).y;
      plume=vec3(density.x,f,density.y*pow(1.-f,1.48)*smoothstep(-.07,.19,h)*smoothstep(.46,1.9,-at.z));
      tint=vec3(.12,.14,.163)+day*vec3(.37,.373,.363)+max(0.,density.w)*vec3(.215,.021,.008);
      if(density.w<0.)tint=mix(vec3(.046,.038,.029),vec3(.56,.405,.227),day);
      gl_Position=projectionMatrix*at;
    }`,grain+`
    varying vec2 local;
    varying vec3 plume;
    varying vec3 tint;
    void main(){
      vec2 q=local+vec2(32.*plume.x,plume.y*.49);
      float eddy=rubberNoise(q*2.75)+.42*rubberNoise(q*5.9+plume.y)+.2*rubberNoise(q*14.);
      float fade=1.-smoothstep(.03,1.,dot(local,local)+.44*(eddy-.72));
      gl_FragColor=vec4(tint,plume.z*fade*(.57+.5*eddy));
      #include <colorspace_fragment>
    }`);
  const [a,b,ends,load]=road.fields,[birth,drift,density]=vapor.fields;
  const history=new WeakMap();
  return (player,cars,wet,time,tier,frame)=>{
    for(const c of cars){
      if(!c.active||!c.model.visible||abs(player.x-c.x)>46||abs(player.z-c.z)>46)continue;
      const {contacts,plane,track,axle,width}=c.model.userData.tread;
      if(!plane||!contacts||(!c.speed&&!c.spin&&!c.slip))continue;
      let tires=history.get(c);
      if(!tires){
        tires=contacts.map(()=>({frame:-3,carry:random()}));
        history.set(c,tires);
      }
      const sn=sin(c.yaw),cs=cos(c.yaw);
      for(let k=0;k<4;k++){
        const wheel=contacts[k],o=tires[k],side=k&1?-1:1,front=k<2?1:-1;
        const x=c.x+sn*front*axle+cs*side*track,z=c.z+cs*front*axle-sn*side*track;
        const y=max(.028,plane.y-front*axle*plane.pitch+side*(track*plane.lean+front*plane.twist)+.005);
        const dt=time-o.t,prev=o.length;
        const soil=(c.softWheels&(1<<k))!==0;
        const intensity=soil?.2+.13*wet+(wheel.scrub||0)*.34:(wheel.scrub||0)*(.83-.39*wet);
        trace(o,x,y,z,time,frame,intensity,width*1.07);
        if(!o.write)continue;
        const i=road.next(time);
        a.setXYZW(i,o.x0,o.y0,o.z0,prev);b.setXYZW(i,x,y,z,o.length);
        ends.setXYZW(i,o.dx0,o.dz0,o.dx1,o.dz1);
        load.setXYZW(i,o.p0,o.p1,time,soil?19:66-43*wet);
        const heat=soil?(1-wet)*min(.52,max(0,(wheel.speed-4)*.017+wheel.slip*.062)):
          intensity*(1-wet*.91)*min(1,max(0,(wheel.slip-3.2)/8));
        if(heat<.025)continue;
        o.carry+=dt*heat*(tier===0?15:tier===1?27:42);
        while(o.carry>=1){
          o.carry--;
          const j=vapor.next(time),u=random(),roll=random(),speed=1/dt;
          birth.setXYZW(j,o.x0+(x-o.x0)*u,y+.07,o.z0+(z-o.z0)*u,time-(1-u)*dt);
          drift.setXYZW(j,.11*(x-o.x0)*speed+(random()-.5)*.87,.54+random()*.64,
            .11*(z-o.z0)*speed+(random()-.5)*1.3,1.1+random()*.76);
          density.setXYZW(j,roll,(tier===0?.35:.21)*(.47+heat*.67),random(),soil?-1:front<0&&c.brake?.8:0);
        }
      }
    }
    road.flush(time,66);vapor.flush(time,1.87);
  };
}
