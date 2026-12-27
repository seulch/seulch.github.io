import * as T from 'three';
import {inside,rng} from './map.js';
import {beams} from './road-light.js';

// Preintegrate a few sprays in one monochrome sheet. The low crown collapses
// first. Isolated beads follow ballistic arcs and break up the silhouettes
// above the pavement. All colour comes from the lights at the water's surface.
function splashSheet(){
  const frames=12,variants=8,w=64,h=32,W=w*frames,H=h*variants;
  const pixels=new Uint8Array(W*H),rand=rng(94170);
  const {max,min,ceil,floor,sin,cos,PI}=Math;
  for(let row=0;row<variants;row++){
    const amount=12+row;
    for(let bead=0;bead<amount;bead++){
      const a=(bead+rand()*.82)*2*PI/amount,jet=bead%4===0;
      const vx=(.106+rand()*.286)*sin(a),vy=jet?.69+rand()*.39:.218+rand()*.531;
      const reach=.47+rand()*.56,birth=rand()*.016;
      for(let frame=0;frame<frames;frame++){
        const t=(frame+.41)/frames*.226-birth;
        if(t<0)continue;
        const height=t*(vy-4.905*t);
        if(height<0)continue;
        const x=w*(.5+t*(vx+.039)/.176),y=1.38+height*h/.083;
        const rx=reach*(jet?1.68:1.33),ry=rx*(1.11+max(0,vy-9.81*t)*1.48);
        const peak=(.86-.28*cos(a))*(1.-max(0,t-.129)*8.);
        for(let j=max(1,floor(y-ry));j<=min(h-2,ceil(y+ry));j++)
          for(let i=max(1,floor(x-rx));i<=min(w-2,ceil(x+rx));i++){
            const alpha=max(0,1-((x-i)/rx)**2-((y-j)/ry)**2)*peak;
            const k=(j+row*h)*W+i+frame*w;
            pixels[k]=min(255,pixels[k]+alpha*255);
          }
      }
    }
  }
  const tex=new T.DataTexture(pixels,W,H,T.RedFormat);
  tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;
  tex.generateMipmaps=true;tex.needsUpdate=true;
  return tex;
}

const vertex=`
  uniform sampler2D lightField,vergeField;
  uniform float elapsed,sun,amount,scale;
  uniform vec4 head,lampA,lampB;
  ${beams}
  attribute vec4 birth;
  attribute vec4 bead;
  varying vec2 uvDrop;
  varying vec3 spill;
  varying float trail;
  varying vec2 contact;
  vec3 pool(vec3 p,vec4 lamp){
    vec3 q=p-lamp.xyz;
    float r=dot(q.xz,q.xz);
    float reach=max(0.,1.-r/235.);
    return (lamp.w<0.?vec3(.47,.77,1.):vec3(1.,.65,.341))*abs(lamp.w)*reach*reach*
           (24./(4.+dot(q,q)));
  }
  void main(){
    float age=(elapsed-birth.w)*bead.x;
    if(age>1.||age<-.22){gl_Position=vec4(3.,0.,0.,1.);return;}
    vec3 p=birth.xyz;
    vec2 st=(p.xz+vec2(2260.,1760.))/vec2(4860.,3330.);
    st.y=1.-st.y;
    vec4 field=texture2D(lightField,st);
    vec3 wall=texture2D(vergeField,st).rgb;
    vec3 warm=field.rgb*field.rgb*1.73+pool(p,lampA)+pool(p,lampB);
    vec3 light=vec3(.123,.176,.245)+sun*vec3(.645,.669,.693)+
               (1.-sun*.83)*(warm+.39*headlights(p));
    float d=distance(p,cameraPosition);
    float att=smoothstep(.64,1.6,d)*(1.-smoothstep(9.,17.,d))*smoothstep(.117,.283,wall.g);
    float canopy=mix(.35,1.,smoothstep(.025,.266,wall.b));
    spill=min(vec3(2.55),light)*bead.w*att*amount*canopy;
    contact=vec2(0.);
    if(position.z>.5){
      if(age<=0.){gl_Position=vec4(3.,0.,0.,1.);return;}
      // Oblique highlights on the broken wave just below the splash.
      // This quad lies flat on the road, independent of the camera.
      float width=.108*bead.y;
      p.xz+=position.xy*width;
      p.y+=.004;
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      uvDrop=position.xy;
      contact=vec2(.094+age*(1.16-.415*age),3.88*bead.z);
      trail=-1.;
      spill*=(1.-age)*(.22+.26*smoothstep(.14,.34,wall.b));
      return;
    }
    trail=step(age,0.);
    if(age<=0.){
      // For the heavier drops, show the end of the incoming trajectory.
      if(bead.y<.98){gl_Position=vec4(3.,0.,0.,1.);return;}
      float y=-age*2.22+position.y*.121;
      vec4 v=viewMatrix*vec4(p+vec3(-.092*y,y,.041*y),1.);
      v.x+=position.x*(.0025+scale*d*.74);
      gl_Position=projectionMatrix*v;
      uvDrop=position.xy;
      spill*=.124*smoothstep(-.22,-.066,age);
    }else{
      float frame=floor(age*11.999);
      uvDrop=vec2((.5*position.x+.5+frame)/12.,(position.y+bead.z)/8.);
      // Upright at the contact point, including when looking steeply down.
      p+=vec3(viewMatrix[0].x,0.,viewMatrix[2].x)*position.x*.088*bead.y;
      p.y+=position.y*.083*bead.y;
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      spill*=1.-smoothstep(.62,1.,age);
    }
  }`;
const fragment=`
  uniform sampler2D spray;
  varying vec2 uvDrop;
  varying vec3 spill;
  varying float trail;
  varying vec2 contact;
  void main(){
    float a;
    if(trail<-.5){
      float r=length(uvDrop);
      float w=max(.048,.49*fwidth(r));
      float crest=1.-smoothstep(.0,w,abs(r-contact.x));
      float side=dot(uvDrop,vec2(cos(contact.y),sin(contact.y)))/max(.03,r);
      float glint=smoothstep(.38,.975,abs(side+.105));
      a=crest*(.018+.387*glint)*min(1.,.075/w);
    }else if(trail>.5){
      a=(1.-abs(uvDrop.x))*sin(3.14159*uvDrop.y);
    }else a=texture2D(spray,uvDrop).r;
    gl_FragColor=vec4(spill*a,1.);
  }`;

// A single world-space batch with a short, fixed-size ring buffer. The
// contact position never follows the camera once a droplet has landed.
export function makeImpacts(rain,u,shared,ground){
  const cap=728,rnd=rng(9301),g=new T.InstancedBufferGeometry();
  const birth=new T.InstancedBufferAttribute(new Float32Array(cap*4),4);
  birth.setUsage(T.DynamicDrawUsage);
  const bead=new T.InstancedBufferAttribute(new Float32Array(cap*4),4);
  for(let i=0;i<cap;i++){
    const k=rnd(),size=.582+.694*k*k;
    bead.setXYZW(i,1/(.142+.065*size),size,Math.floor(rnd()*8),.371+.552*k);
  }
  g.setAttribute('position',new T.Float32BufferAttribute([
    -1,0,0,1,0,0,1,1,0,-1,1,0,-1,-1,1,-1,1,1,1,1,1,1,-1,1
  ],3));
  g.setIndex([0,1,2,0,2,3,4,5,6,4,6,7]);g.setAttribute('birth',birth);g.setAttribute('bead',bead);g.instanceCount=0;
  const uniforms={...u,spray:{value:splashSheet()}};
  for(const key of ['vergeField','lampA','lampB','head','lamps','lightPower','carCount','traffic','beamDepth','beamVP','beamPower','beamDirection'])uniforms[key]=shared[key];
  const material=new T.ShaderMaterial({uniforms,vertexShader:vertex,fragmentShader:fragment,
    transparent:true,depthWrite:false,blending:T.AdditiveBlending});
  const drops=new T.Mesh(g,material);
  drops.frustumCulled=false;drops.renderOrder=4;drops.name='Rain impacts';rain.add(drops);
  let last=-1,carry=0,slot=0,previous=-1;
  return (time,wet,tier,camera)=>{
    const dt=time-last;
    last=time;
    if(!camera||wet<=.45){slot=g.instanceCount=0;return;}
    if(dt===0)return;
    const density=T.MathUtils.smoothstep(wet,.45,1);
    const limit=[188,454,cap][tier];
    const change=previous!==tier;
    if(change){
      g.setDrawRange(0,tier?12:6);
      previous=tier;
    }
    const e=camera.matrixWorld.elements,origin=camera.position;
    const yaw=Math.atan2(-e[8],-e[10]),radius=[11,14,17][tier];
    const rate=[585,1380,2210][tier]*(.11+.89*density);
    const reset=change||dt<0||dt>.25;
    if(reset)slot=g.instanceCount=0;
    const duration=reset?.226:dt;
    carry+=duration*rate;
    const count=Math.floor(carry);
    carry-=count;
    for(let i=0;i<count;i++){
      const a=yaw+(rnd()-.5)*2.61,r=.45+radius*Math.pow(rnd(),.652);
      const x=origin.x+r*Math.sin(a),z=origin.z+r*Math.cos(a);
      if(inside(x,z,.045))continue;
      const y=ground.height(x,z,.012,1,0,.009);
      if(y===.025)continue;
      birth.setXYZW(slot,x,y,z,time+.043-rnd()*duration);
      slot=(slot+1)%limit;
      g.instanceCount=Math.min(limit,g.instanceCount+1);
    }
    if(count)birth.needsUpdate=true;
  };
}
