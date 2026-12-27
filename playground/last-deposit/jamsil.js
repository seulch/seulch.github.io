import * as T from 'three';
import {solids} from './map.js';

// The two fitted OSM lots on the far bank of Tancheon. Only the seating
// bowl and canopy overhang. The plinths meet each corner of the solid that
// drivers and pedestrians collide with, including outside the near sectors.
export function sportsGround(p){
  if(Math.abs(p.x-2457.27)<1&&Math.abs(p.z+1315.92)<1)return 'olympic';
  if(Math.abs(p.x-2374.23)<1&&Math.abs(p.z+908.15)<1)return 'baseball';
}

export function makeJamsil({haze,day,wet,solarAxis,clock}){
  const pos=[],st=[],finish=[],tri=[];
  for(const lot of solids){
    const venue=sportsGround(lot);
    if(!venue)continue;
    const track=venue==='olympic',n=96,rx=lot.w*.5,rz=lot.l*.5;
    const c=Math.cos(lot.yaw),s=Math.sin(lot.yaw);
    function quad(a,b,d,e,type,span=1,gain=1){
      const i=pos.length/3;
      for(const [x,y,z] of [a,b,d,e]){
        pos.push(lot.x+c*x+s*z,y,lot.z+c*z-s*x);
        finish.push(type);
      }
      st.push(0,0,span,0,span,gain,0,gain);
      tri.push(i,i+1,i+2,i,i+2,i+3);
    }
    const rim=(i,r,h,slope=0)=>{
      const theta=i*2*Math.PI/n,flute=track?Math.cos(theta*2):Math.cos(theta-.16);
      return [rx*r*Math.cos(theta),h+flute*slope,rz*r*Math.sin(theta)];
    };
    const wall=(r,y,u,v,h,kind,tilt=0)=>{
      for(let i=0;i<n;i++){
        quad(rim(i,r,y,u),rim(i+1,r,y,u),rim(i+1,v,h,tilt),rim(i,v,h,tilt),kind);
      }
    };
    for(const hand of [-1,1]){
      for(const [w,d] of [[hand*rx,0],[0,hand*rz]]){
        const p=(a,y)=>[w+a*rx*Math.sign(d),y,d-a*rz*Math.sign(w)];
        for(let i=0;i<24;i++){
          const a=i/12-1,b=(i+1)/12-1;
          quad(p(a,0),p(b,0),p(b,9),p(a,9),1);
        }
        quad(p(-1,9),p(1,9),[0,9,0],[0,9,0],3);
      }
    }
    const top=track?35:24,wave=track?6.8:3.3;
    wall(.87,9,0,1.18,16,3,1.8);
    wall(1.18,16,1.8,1.21,17.25,2,1.8);
    wall(1.21,17.25,1.8,1.23,top-1.6,4,wave);
    wall(1.23,top-1.6,wave,1.27,top-.75,3,wave);
    wall(1.27,top-.75,wave,1.27,top,2,wave);
    wall(1.27,top,wave,.82,top+2.3,5,wave*.87);
    wall(.82,top+2.3,wave*.87,.82,top+.86,3,wave*.87);
    wall(.82,top+.86,wave*.87,.62,10,4);
    for(let i=0;i<n;i++){
      const a=rim(i,.95,9),b=rim(i+.26,.95,9);
      quad(a,b,rim(i+.26,1.278,top,wave),rim(i,1.278,top,wave),3);
      quad(rim(i,1.28,top+.09,wave),rim(i+.15,1.28,top+.09,wave),
        rim(i+.15,.82,top+2.45,wave*.87),rim(i,.82,top+2.45,wave*.87),6);
    }
    if(!track){
      for(let i=5;i<n;i+=16){
        const pt=(offset,h)=>rim(i+offset,1.045,h);
        for(const k of [-.52,.52]){
          quad(pt(k-.09,23),pt(k+.09,23),pt(k+.09,48),pt(k-.09,48),6);
          quad(pt(k,33),pt(k+.09,33),pt(-k+.09,43),pt(-k,43),6);
        }
        quad(pt(-1.5,44),pt(1.5,44),pt(1.5,49),pt(-1.5,49),7,10,4);
      }
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(st,2));
  g.setAttribute('finish',new T.Float32BufferAttribute(finish,1));g.setIndex(tri);
  const shader=new T.ShaderMaterial({
    side:T.DoubleSide,uniforms:{haze,day,wet,solarAxis,clock},
    vertexShader:`
      attribute float finish;
      varying vec2 st;varying vec3 wp;varying float style;
      void main(){
        st=uv;wp=position;style=finish;
        vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);
        // Use normal depth for all reachable architecture.
        p.z=mix(p.z,p.w+projectionMatrix[3][2]*.32,smoothstep(265.,405.,p.w));
        gl_Position=p;
      }`,
    fragmentShader:`
      varying vec2 st;varying vec3 wp;varying float style;
      uniform vec3 solarAxis,haze;uniform float day,wet;
      void main(){
        vec3 N=normalize(cross(dFdx(wp),dFdy(wp)));
        float sun=max(0.,dot(N,solarAxis));
        vec3 area=vec3(.045,.069,.097)+day*(vec3(.47,.57,.672)+sun*vec3(.75,.705,.61));
        vec3 paint=vec3(.31,.314,.299),light=vec3(0.);
        float col=abs(st.x-.5),row=fract(st.y*2.);
        float trim=smoothstep(.447,.475,col);
        if(style<1.5){
          float gate=(1.-step(.404,col))*step(.085,st.y)*(1.-step(.61,st.y));
          float mullion=step(.96,fract(st.x*4.));
          paint=mix(vec3(.256,.229,.211),vec3(.028,.062,.086),gate*(1.-mullion));
          paint*=.64+.23*step(.03,fract(wp.y*1.7))+.14*trim;
          light+=gate*(1.-mullion)*vec3(.034,.025,.02);
          light+=step(.42,st.y)*(1.-step(.45,st.y))*vec3(.47,.39,.24);
        }else if(style<2.5){
          paint=vec3(.32,.38,.46);light=vec3(.246,.432,.635);
        }else if(style<3.5){
          paint=vec3(.4,.396,.39)*(.82+.18*trim);
        }else if(style<4.5){
          float pane=(1.-trim)*smoothstep(.18,.27,row)*(1.-smoothstep(.86,.94,row));
          paint=mix(vec3(.19,.246,.27),vec3(.023,.041,.057),pane);
          light+=vec3(.38,.242,.128)*pane*(.55+.42*sin(dot(floor(wp.xz*.204),vec2(17.,6.))));
        }else if(style<5.5)paint=vec3(.47,.558,.59);
        else if(style<6.5)paint=vec3(.079,.103,.137);
        else{
          paint=vec3(.27,.23,.205);
          light=vec3(2.35,2.26,2.07)*(.54+.46*step(.24,fract(st.x))*step(.24,fract(st.y)));
        }
        vec3 color=paint*area+light*(1.-day*.96);
        float d=distance(cameraPosition,wp);
        float air=1.-exp(-d*(.00094+.00087*wet));
        gl_FragColor=vec4(mix(color,haze,air),1.);
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(g,shader);mesh.name='Jamsil stadiums';
  mesh.frustumCulled=false;
  return mesh;
}
