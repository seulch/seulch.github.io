import * as T from 'three';
import {sportsGround} from './jamsil.js';
import {solids,limits} from './map.js';
import {parcelSeed,officePlan} from './highrise.js';

// The streaming facades and the instanced city converge to the same material
// in world space. No re-roll of the windows as a building crosses a sector.
export const skylineGLSL=`
  float roomNoise(vec2 p){
    vec3 a=fract(p.xyx*.1031);
    a+=dot(a,a.yzx+33.33);
    return fract((a.x+a.y)*a.z);
  }
  vec3 highRise(vec3 p,vec3 n,float d,sampler2D facadeAtlas){
    vec2 side=normalize(n.xz+vec2(.00001));
    float facing=dot(n,solarAxis);
    float seed=roomNoise(floor(vec2(dot(p.xz,side)*.23+.1,side.x*21.)));
    float plane=dot(p.xz,vec2(side.y,-side.x));
    float floorH=mix(3.15,4.05,seed);
    vec2 uv=vec2(plane/(2.3+seed),p.y/floorH);
    vec2 delta=fwidth(uv);
    vec2 cell=floor(uv),unit=fract(uv);
    float bay=roomNoise(vec2(seed,floor(uv.x*.23)));
    float band=mod(cell.y,10.);
    float returnWall=step(.88,bay)*step(.28,seed);
    float level=roomNoise(vec2(seed*100.,cell.y));
    float lamp=roomNoise(vec2(floor(cell.x*.54)+seed,cell.y));
    float sill=mix(.11,.43,step(.54,seed))+.084*step(.83,level);
    float glass=smoothstep(.035,.075,min(unit.x,1.-unit.x))*smoothstep(sill,sill+.045,unit.y)
               *(1.-smoothstep(.89,.95,unit.y));
    float distant=smoothstep(.18,1.,max(delta.x,delta.y));
    glass=mix(glass,(.89-sill)*.9,distant);
    float pane=glass*(1.-smoothstep(.2,.84,abs(n.y)))*(1.-returnWall);
    pane*=1.-.69*step(.59,seed)*step(9.,band);
    float sky=.2+.8*smoothstep(0.,52.,p.y);
    // Preserve occupied wings and broken floor bands out to the horizon.
    float lit=smoothstep(.511,.707,lamp*.33+level*.52+bay*.15)*(.32+.68*lamp);
    float tint=roomNoise(vec2(seed*66.,floor(cell.y*.52)));
    vec3 lamps=mix(vec3(1.,.679,.39),vec3(.658,.84,1.),smoothstep(.26,.79,tint));
    lamps*=mix(lit,.132,distant)*(.187+.247*seed);
    lamps*=mix(.53,1.27,roomNoise(cell+seed*97.));
    vec3 stone=mix(vec3(.082,.119,.162),vec3(.394,.366,.312),seed*seed);
    vec3 diffuse=stone*(.35+.94*max(facing,0.)*(1.-wet*.76))*(.39+.61*sky);
    vec3 coat=mix(vec3(.64,.904,1.06),vec3(.98,.93,.848),smoothstep(.37,.82,seed));
    vec3 refl=mix(vec3(.034,.064,.083),haze*(.65+.46*seed)*coat,sky*.83);
    diffuse*=.81+.28*bay;
    float shade=.47+.37*lamp+.19*step(.64,level)+.11*bay;
    vec3 walls=mix(diffuse,refl*shade,pane);
    vec3 dark=vec3(.0027,.0064,.012)*(.56+seed)+lamps*pane;
    vec3 color=mix(dark,walls,day);
    // Beyond the streamed blocks, a tower at the far side of an open
    // square may still be 300 pixels tall. Use the same rectified cladding
    // and offices up to the point where a room becomes a few pixels wide.
    if(d<465.&&abs(n.y)<.35){
      bool bronze=seed<.45;
      vec2 panel=vec2(412./3.,51.);
      vec2 index=vec2(mod(cell.x+floor(level*3.),3.),mod(-cell.y,4.));
      float activeWing=smoothstep(.485,.713,lamp*.35+level*.51+bay*.14);
      if(activeWing>.35){
        float desk=roomNoise(cell+seed);
        index=bronze?vec2(desk>.61?0.:1.,desk>.61?2.:floor(desk*6.)):
          vec2(desk>.5?1.:0.,desk>.5?1.:2.);
      }
      vec2 photo=(vec2(bronze?2.:418.,418.)+(index+vec2(unit.x,1.-unit.y))*panel)/2048.;
      float mip=log2(max(1.,d*float(textureSize(facadeAtlas,0).x)*.000019));
      vec3 shot=textureLod(facadeAtlas,vec2(photo.x,1.-photo.y),min(mip,5.5)).rgb;
      float transom=smoothstep(.088,.117,unit.y)*(1.-smoothstep(.8,.848,unit.y));
      float inside=transom*smoothstep(.036,.071,min(unit.x,1.-unit.x));
      float fin=step(.91,fract(uv.x*.32));
      float head=1.-smoothstep(.013,.046,unit.y);
      vec3 fabric=shot*mix(vec3(.24,.31,.43),vec3(.78,.92,1.09)*(1.+max(0.,facing)*(1.-wet*.88)),day);
      vec3 room=shot*(.034+1.78*activeWing)*mix(vec3(1.05,.94,.84),vec3(.71,.91,1.22),tint);
      vec3 silver=mix(vec3(.017,.024,.038),stone*.94,day);
      vec3 offices=mix(fabric,mix(room,room*.31+refl*shade,.87*day),inside);
      offices=mix(offices,silver,max(head,fin*.5));
      color=mix(color,offices,(1.-smoothstep(241.,465.,d))*.93);
    }
    // Small shop lights and greater light pollution down in the street canyons.
    color+=vec3(.087,.056,.034)*(1.-day)*exp(-.114*max(0.,p.y))*(.2+lamp);
    float air=.46*(1.-exp(-d*.0021))+.51*(1.-exp(-d*.00031));
    air=mix(air,1.,wet*(1.-exp(-d*.00078))*.57);
    air*=1.-.28*day*wet*(1.-exp(-.036*max(0.,p.y-3.)))*(1.-smoothstep(400.,1400.,d));
    return mix(color,haze,air);
  }`;

// Reserve the back of the existing depth buffer. Keeping XY and W intact
// preserves perspective and parallax without moving the near camera clip,
// losing precision around the player or adding a second full-screen pass.
const depth=`
  vec4 distantPosition(vec3 v){
    vec4 p=projectionMatrix*modelViewMatrix*vec4(v,1.);
    p.z=p.w+projectionMatrix[3][2]*.32;
    return p;
  }`;
const common=`
  uniform float day,wet,clock;
  uniform vec3 haze,solarAxis;
  varying vec3 wp,face;
`;
const finish=`
    #include <colorspace_fragment>
  }`;

function mountains({heights,size,step}){
  const geom=new T.BufferGeometry(),idx=[],cells=new Float32Array(size*size*3);
  const mid=(size-1)/2;
  for(let z=0,i=0;z<size;z++)for(let x=0;x<size;x++,i++){
    cells[i*3]=(x-mid)*step;cells[i*3+1]=heights[i]-4;cells[i*3+2]=(z-mid)*step;
    if(z&&x)idx.push(i-size-1,i-1,i,i-size-1,i,i-size);
  }
  geom.setAttribute('position',new T.BufferAttribute(cells,3));geom.setIndex(idx);geom.computeVertexNormals();
  const height=(x,z)=>{
    const u=x/step+mid,v=z/step+mid,a=Math.floor(u),b=Math.floor(v),i=b*size+a;
    const h=j=>heights[j]+(u-a)*(heights[j+1]-heights[j]);
    return h(i)+(v-b)*(h(i+size)-h(i));
  };
  return {geom,height};
}

function districts(beyond,height){
  // Six floats per footprint in the external database. All the near positions
  // and dimensions come from the very same lots as rendering and collisions.
  const boxes=[],dims=[],cuts=[];
  function block(x,z,w,l,h,c,s,y,cut=0){
    cuts.push(cut);
    boxes.push(x,y,z,h);dims.push(w*c,w*s,l*s,l*c);
    // Setbacks, lift housings and rooftop plant break up uninterrupted
    // parapets. Negative heights encode rooftop equipment in the same draw.
    if(h<29||w<12||l<11)return;
    const seed=Math.abs(Math.sin(x*.9+z*.72)),k=w*(seed-.5)*.43;
    const roof=Math.min(7,h*.055+seed*1.65),wide=w*(.22+seed*.29),deep=l*.34;
    boxes.push(x+c*k,y+h,z-s*k,-roof);cuts.push(0);
    dims.push(wide*c,wide*s,deep*s,deep*c);
    if(seed>.57){
      boxes.push(x-c*w*.309,y+h,z+s*w*.309,-roof*.52);cuts.push(0);
      dims.push(w*c*.17,w*s*.17,l*s*.25,l*c*.25);
    }
  }
  for(const a of solids){
    if(a.h<4||a.concourse==='garden'||sportsGround(a))continue;
    const seed=parcelSeed(a.x,a.z,a.w,a.l,a.h);
    const shape=officePlan(a,(seed>>>0)%4093+1);
    block(a.x,a.z,a.w,a.l,a.h,Math.cos(a.yaw),Math.sin(a.yaw),0,
      shape?Math.ceil(16*shape.radius):0);
  }
  for(let i=0;i<beyond.length;i+=6){
    const x=beyond[i],z=beyond[i+1],angle=beyond[i+5]*Math.PI/180;
    block(x,z,beyond[i+2],beyond[i+3],beyond[i+4],Math.cos(angle),Math.sin(angle),height(x,z));
  }
  const base=new T.BoxGeometry(1,1,1);
  const geo=new T.InstancedBufferGeometry();
  geo.setIndex(base.index);
  for(const k of ['position','normal'])geo.setAttribute(k,base.attributes[k]);
  geo.setAttribute('lot',new T.InstancedBufferAttribute(new Float32Array(boxes),4));
  geo.setAttribute('axes',new T.InstancedBufferAttribute(new Float32Array(dims),4));
  geo.setAttribute('cut',new T.InstancedBufferAttribute(new Uint8Array(cuts),1));
  geo.instanceCount=boxes.length/4;
  return geo;
}

// Revolved sections are specified as [height, radius]. The divided crown
// and illuminated observation decks are silhouette geometry, visible at all
// bearings. No landmark pixels are baked into the terrain.
function landmarks(height){
  const coords=[],colors=[],idx=[],sides=24;
  function section(x,z,base,rings,kind,shift=0,aspect=1){
    const start=coords.length/3;
    for(const [y,r] of rings)for(let j=0;j<sides;j++){
      const a=j*2*Math.PI/sides;
      coords.push(x+r*Math.cos(a),base+y,z+shift+aspect*r*Math.sin(a));
      colors.push(kind);
    }
    for(let k=1;k<rings.length;k++)for(let j=0;j<sides;j++){
      const p=start+(k-1)*sides,q=p+j,r=p+(j+1)%sides;
      idx.push(q,q+sides,r,r,q+sides,r+sides);
    }
  }
  const lotte=(rings,kind,...rest)=>section(5100,-949,height(5100,-949),rings,kind,...rest);
  lotte([[-3,55],[80,53],[195,49],[295,42],[395,32],[458,25],[498,21],[504,20]],1);
  for(const side of [-1,1])lotte([[496,21],[530,18],[553,13],[555,.1]],2,side*12,.45);
  lotte([[474,23],[479,23]],3);
  lotte([[539,10],[542,10]],3,0,1.5);
  const namsan=(rings,kind)=>section(-5020,-5239,height(-5020,-5239),rings,kind);
  namsan([[-10,11],[98,7],[133,7],[143,3],[199,2.6],[236.7,1.5]],4);
  namsan([[99,7],[110,18],[122,18],[130,13],[134,7]],5);
  namsan([[114,18.5],[118,18.5]],3);
  namsan([[230,2.1],[236.7,2.1]],6);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(coords,3));
  geo.setAttribute('kind',new T.Float32BufferAttribute(colors,1));
  geo.setIndex(idx);geo.computeVertexNormals();
  return geo;
}

export function makeSkyline(u,terrain,beyond){
  const backdrop=new T.Group(),{geom,height}=mountains(terrain);
  backdrop.visible=false;
  function layer(geometry,vertex,fragment){
    const material=new T.ShaderMaterial({
      uniforms:{solarAxis:u.solarAxis,haze:u.haze,day:u.day,wet:u.wet,clock:u.clock,atlas:u.atlas,lodDistance:u.lodDistance},
      vertexShader:common+depth+vertex,fragmentShader:common+fragment+finish
    });
    const mesh=new T.Mesh(geometry,material);
    mesh.frustumCulled=false;mesh.renderOrder=18;
    backdrop.add(mesh);
  }
  layer(districts(beyond,height),`
    attribute vec4 lot,axes;varying float equipment;
    attribute float cut;uniform float lodDistance;
    void main(){
      float range=distance(lot.xz,cameraPosition.xz);
      equipment=step(lot.w,0.);
      bool local=lot.x>=${limits.x1}.&&lot.x<=${limits.x2}.&&lot.z>=${limits.z1}.&&lot.z<=${limits.z2}.;
      if((local&&range<117.)||abs(lot.w)<range*mix(.0045,.0016,equipment)){
        gl_Position=vec4(2.,2.,2.,1.);return;
      }
      float rise=abs(lot.w)*mix(1.,smoothstep(151.,269.,range),equipment);
      // An overlapping distant box must fit inside its detailed corner.
      // Open back out as the actual facade gives way to the horizon.
      vec4 span=axes;
      if(cut>0.){
        float bevel=(cut/16.)*(1.-smoothstep(lodDistance-93.,lodDistance-17.,range));
        span.xy-=normalize(axes.xy)*bevel;
        span.zw-=normalize(axes.zw)*bevel;
      }
      wp=lot.xyz+vec3(position.x*span.x+position.z*span.z,(position.y+.5)*(rise+2.)-2.,
                      position.z*span.w-position.x*span.y);
      vec2 unit=normalize(axes.xy);
      face=vec3(normal.x*unit.x+normal.z*unit.y,normal.y,normal.z*unit.x-normal.x*unit.y);
      gl_Position=distantPosition(wp);
      if(!local&&range<245.){
        vec4 actual=projectionMatrix*modelViewMatrix*vec4(wp,1.);
        gl_Position.z=mix(actual.z,gl_Position.z,smoothstep(126.,245.,range));
      }
    }`,skylineGLSL+`
    varying float equipment;
    uniform sampler2D atlas;
    void main(){
      float d=distance(wp,cameraPosition);
      vec3 wall=highRise(wp,normalize(face),d,atlas);
      if(equipment>.5){
        float light=.29+.53*max(0.,dot(face,solarAxis));
        wall=mix(vec3(.01,.016,.02)+day*light*vec3(.19,.223,.252),haze,1.-exp(-d*.001));
      }
      gl_FragColor=vec4(wall,1.);
    `);
  layer(geom,`
    void main(){wp=position;face=normal;gl_Position=distantPosition(wp);}`,`
    void main(){
      float d=distance(wp,cameraPosition);
      float sun=dot(normalize(face),solarAxis)*.5+.5;
      float transmission=(.76-.44*wet)*exp(-d*.000106);
      vec3 slope=mix(vec3(.003,.006,.013),vec3(.049,.093,.121)*(.4+sun*.81),day);
      gl_FragColor=vec4(mix(haze,slope,transmission),1.);
    `);
  layer(landmarks(height),`
    attribute float kind;varying float code;
    void main(){code=kind;wp=position;face=normal;gl_Position=distantPosition(wp);}`,`
    varying float code;
    void main(){
      float d=distance(wp,cameraPosition);
      vec3 n=normalize(face);
      float rim=1.-abs(dot(n,normalize(wp-cameraPosition)));
      float sky=.5+.5*dot(n,solarAxis);
      float band=sin(wp.y*1.472);
      float seam=abs(n.z);
      vec3 city=mix(vec3(.014,.03,.047),vec3(.053,.104,.17),smoothstep(.13,.87,seam));
      city+=vec3(.041,.059,.076)*band*(1.-smoothstep(1.,4.5,fwidth(wp.y)));
      city+=vec3(.14,.2,.3)*smoothstep(.82,.99,rim);
      if(code>1.5)city=vec3(.33,.55,.77);
      if(code>2.5)city=vec3(2.6,1.8,.97);
      if(code>3.5)city=vec3(.053,.31,.53);
      if(code>4.5)city=vec3(.39,.56,.78);
      if(code>5.5)city=vec3(2.,.05,.025)*(.58+.42*sin(clock*3.));
      vec3 glass=mix(vec3(.062,.123,.184),vec3(.48,.58,.69),sky*sky);
      glass+=vec3(.34,.35,.34)*pow(rim,4.);
      vec3 color=mix(city,glass,day);
      float air=1.-(.97-.39*wet)*exp(-d*.000213);
      gl_FragColor=vec4(mix(color,haze,air),1.);
    `);
  return backdrop;
}
