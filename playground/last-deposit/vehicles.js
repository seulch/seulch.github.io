import {dimensions} from './collision.js';
import {coachwork,fleetNose,validFleet,fleetStyle,fleetBody,fleetPaint,fleetTrim,fleetLabels,fleetPlate,deliverySide,cabLight} from './vehicles/fleet.js';
import {support} from './vehicles/ground.js';
import {contact as tireContact} from './vehicles/scrub.js';
import {registerCabin,windowOpticsGLSL,windscreenEdges,rearScreenEdges} from './vehicles/cockpit.js';
import {zones} from './vehicles/damage.js';
import {parts as panel,recoil} from './vehicles/crumple.js';
import {setBodywork,measureHeadlamps,prepareImpact} from './vehicles/bodywork.js';
import {fractureGLSL} from './vehicles/fracture.js';
import {makeFragments} from './crash-fx.js';
import {shadeStandard} from './street-shadows.js';
// Original, metre-scale bodywork for Last Deposit. Local +Z is the nose.
// Static panels and details share a single indexed mesh. Four wheels are instanced.
import * as THREE from 'three';
import {board,passenger,unboard} from './vehicles/boarding.js';
import {cabinLayout, instruments, trimCabin, steeringMesh, populate, steerCabin} from './vehicles/cabin.js';

const { sin, cos, PI, sqrt, abs, max, min } = Math;
const lerp = THREE.MathUtils.lerp;
const trim = (n, a, b) => max(a, min(b, n));
const V = THREE.Vector3;
const cache = new Map();
const motion = new WeakMap();
const fragments = new WeakMap();
const vehicleDay={value:1};
const streetCube = {value:null}, streetStrength = {value:0}, rainFilm = {value:1};
// A live, scene-linear cube from the street camera. All cars sample the same
// texture directly. Passing null restores the static environment (interiors).
export function setVehicleEnvironment(texture=null,wetness=1,daylight=1) {
  vehicleDay.value=trim(daylight,0,1);
  streetCube.value=texture;
  streetStrength.value=texture?1:0;
  rainFilm.value=trim(wetness,0,1);
}
const finishes = (color, roughness = .46, metal = .2, paint = 0, light = 0) =>
  ({ color: new THREE.Color(color), data: [roughness, metal, paint, light] });

const paint = finishes(0xffffff, .218, .59, 1);
const glass = finishes(0x071522, .132, .31, -1);
const farScreen=finishes(0x0b171d,.098,.14,-.81);
const backlight = finishes(0x0d1c1d,.112,.26,-1.25);
const windscreen = finishes(0x0b1921,.083,.15,-2);
const doorGlass = finishes(0x081820,.108,.23,-3);
const privacy = finishes(0x07151f,.124,.27,-4);
const black = finishes(0x0a0e13, .47, .19, .1);
const rubber = finishes(0x121419, .735, .02, .3);
const gap = finishes(0x090a0c, .8, 0);
const satin = finishes(0x35404b, .31, .77, .2);
const chrome = finishes(0x909ca7, .17, .9, .2);
const alloy = finishes(0x89929b, .245, .81, .2);
const plate = finishes(0xf7f7f2, .55, .02);
const cobalt = finishes(0x0d54ad, .27, .27);
const ochre = finishes(0xffb61d, .24, .33);
const cyan = finishes(0x0c89a3, .25, .57, 0, 7);
const projector=finishes(0x92c4e7,.076,.37,.21,16);
const mirrorGlass=finishes(0x263544,.047,.89,.237);
const optic=finishes(0x2d4556,.103,.65,.19);
const prism=finishes(0x98d1f2,.12,.55,.21,17);
const lensCap=finishes(0x182e42,.085,.24,-5);
const led = finishes(0xc9e1ff, .19, .23, 0, 1);
const lamp = finishes(0xff0911, .17, .27, 0, 2);
const stop = finishes(0x92000a, .17, .19, 0, 3);
const strobeRed = finishes(0xf40711, .16, .21, 0, 4);
const strobeBlue = finishes(0x0053ff, .16, .19, 0, 5);
const taxiLamp = finishes(0xffedba, .39, .08, 0, 6);
const darkRed = finishes(0x44020c, .16, .35, .4);
const reverse = finishes(0x526170, .24, .35, 0, 8);
const brushed = finishes(0x74808b, .34, .73, .2);
const smoked = finishes(0x100b11, .166, .56, .2);
const carbon = finishes(0x0c1117, .345, .35, .1);
const jewel = finishes(0xff3a23, .15, .17, 0, 9);
const reflector = finishes(0xb1070c, .19, .31, .4, 10);
const graphite = finishes(0x1e2730, .29, .65, .2);
const caliper = finishes(0x8c1618, .36, .49);
const steel = finishes(0x626c77, .37, .81, .46);
const forged = finishes(0x63707c, .243, .84, .2);

const cube = new THREE.BoxGeometry(1, 1, 1);
const bar = new THREE.BoxGeometry(1, 1, 1, 16, 1, 1);
const plateMount = new THREE.BoxGeometry(1,1,1,14,4,1);
const lensBulb = new THREE.SphereGeometry(1, 16, 8);
const rod = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true);
const up = new V(0, 1, 0);
const transform = new THREE.Matrix4();
const rotation = new THREE.Quaternion();
const point = new V();

// Linear paint and atlas coordinates are immutable normalized channels.
// 16-bit storage resolves even the dark trims and is within 0.008 atlas
// pixels. Positions, normals and shader control values retain full precision.
function packedChannel(values,size){
  const data=new Uint16Array(values.length);
  for(let i=0;i<data.length;i++)data[i]=Math.round(values[i]*65535);
  return new THREE.BufferAttribute(data,size,true);
}

class Shell {
  pos = []; color = []; parts = []; uv = []; indices = [];

  // Keep both front doors in the ordinary body draw. Their index ranges
  // separate only while one is swinging, sharing all vertex buffers.
  panels = [];
  sections = [];
  section(id){this.sections.push([this.pos.length/3,id]);}
  hinged(side,build) {
    const start=this.indices.length;
    build();
    this.panels.push({side,start,end:this.indices.length});
  }

  sideStrip(rows,mat,reverse,spec,side) {
    const {rear,front}=spec.door;
    const start=this.indices.length, stride=(rows[0].length-1)*6;
    this.grid(rows,mat,reverse);
    const a=rows.findIndex(r=>r[0][2]===rear), b=rows.findIndex(r=>r[0][2]===front);
    if(spec.door.back!==undefined) {
      const back=rows.findIndex(r=>r[0][2]===spec.door.back);
      this.panels.push({side:2*side,start:start+back*stride,end:start+a*stride});
    }
    this.panels.push({side,start:start+a*stride,end:start+b*stride});
  }

  vertex(x, y, z, mat, u = .035, v = .965) {
    this.pos.push(x, y, z);
    this.color.push(mat.color.r, mat.color.g, mat.color.b);
    this.parts.push(...mat.data);
    this.uv.push(u, v);
  }

  // Rows and columns define the two axes of a surface. Independent grids keep
  // hard edges crisp without splitting the smooth highlights across each panel.
  grid(rows, mat, reverse = false, rect) {
    const n = rows[0].length;
    const first = this.pos.length / 3;
    rows.forEach((row, i) => row.forEach(([x, y, z], j) => {
      if (rect) {
        const [left, top, width, height] = rect;
        this.vertex(x, y, z, mat, (left + width * j / (n-1)) / 1024,
          1 - (top + height * (1 - i / (rows.length-1))) / 512);
      } else this.vertex(x, y, z, mat);
      if (!i || !j) return;
      const d = first + i * n + j, c = d-1, b = d-n, a = b-1;
      if (reverse) this.indices.push(a,b,c, c,b,d);
      else this.indices.push(a,c,b, c,d,b);
    }));
  }

  primitive(geo, center, size, mat, q) {
    const first = this.pos.length / 3, attr = geo.attributes.position;
    transform.compose(center, q, size);
    for (let i = 0; i < attr.count; i++) {
      point.fromBufferAttribute(attr,i).applyMatrix4(transform);
      this.vertex(point.x, point.y, point.z, mat);
    }
    for (const index of geo.index.array) this.indices.push(first + index);
  }

  box(x,y,z, w,h,d, mat, rx=0, ry=0, rz=0) {
    rotation.setFromEuler(new THREE.Euler(rx, ry, rz));
    this.primitive(w>.52 && abs(z)>2 ? bar : cube, new V(x,y,z), new V(w,h,d), mat, rotation);
  }

  line(points, r, mat) {
    for (let i=1; i<points.length; i++) {
      const from = new V(...points[i-1]), to = new V(...points[i]);
      const dir = to.clone().sub(from), len = dir.length();
      if (len < .0001) continue;
      rotation.setFromUnitVectors(up, dir.normalize());
      // Overlap LED segments at bends to keep a continuous light guide.
      const length=mat===led||mat===lamp?len+r*.9:len;
      this.primitive(rod, from.lerp(to,.5), new V(r,length,r), mat, rotation);
    }
  }

  bake(spec) {
    if (spec) {
      // Form both bumpers and their trim on the same curved surface, keeping
      // the plate recess flat and rolling the lenses around the corners.
      const {L,W,sill,van} = spec;
      const rear = [[sill,-.077],[.222,-.034],[.286,.002],[.343,.015],[.365,.022],
        [.398,.024],[.433,.004],[.592,-.017],[.626,.002],[.753,.017],[.807,.002],[.843,-.013],[1,-.023]];
      const front = [[sill,-.017],[.265,.011],[.485,.011],[.565,-.008],[.712,-.034],[.86,-.07]];
      for(let i=0;i<this.pos.length;i+=3) {
        if(i>=this.pipesStart && i<this.pipesEnd)continue;
        const x=this.pos[i], y=this.pos[i+1], z=this.pos[i+2];
        // Roll the flared wheel arches and trim into the measured body
        // width. Keep the independently folding mirror pods outside it.
        const d=abs(x)-(W-.065);
        if(d>0&&this.parts[i/3*4+3]>-2.5){
          this.pos[i]=Math.sign(x)*(W-.065+d/Math.sqrt(1+(d/.065)**2));
        }
        const t=trim((abs(z)-L+.39)/.35,0,1);
        if (!t) continue;
        const lower=trim((.43-y)/.34,0,1);
        const flat=trim((.395-abs(x))/.087,0,1)*trim((.139-abs(y-.494))/.051,0,1);
        const inset=z>0?profile(front,y):lerp(profile(rear,y),-.01,flat);
        const depth=inset-(van?.195:.32)*max(0,abs(x)-.19)**2;
        // Tuck the bumper cheeks in towards the corner. The return is
        // shared by lamp strips, trim and paint, so their edges stay flush.
        const cheek=trim((abs(x)-.641)/.29,0,1);
        this.pos[i] *= 1.-t*lower*lower*(van?.019:.064)-.026*t*t*cheek*cheek;
        this.pos[i+2] += Math.sign(z)*t*t*(3-2*t)*depth;
        // Keep the curved cover within the same projection used by the
        // dampers and plates, including the centre of the broad tail lamps.
        if(this.parts[i/3*4+2]===lensCap.data[2])this.pos[i+2]=trim(this.pos[i+2],-L-.074,L+.069);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos,3));
    // Door views and unstruck cars share one buffer for rest and current positions.
    g.setAttribute('restPanel',g.attributes.position);
    g.setAttribute('color',packedChannel(this.color,3));
    g.setAttribute('part', new THREE.Float32BufferAttribute(this.parts,4));
    g.setAttribute('uv',packedChannel(this.uv,2));
    g.setIndex(this.indices);
    g.computeVertexNormals();
    // The two mirrored halves meet at the bonnet and the middle of each pane.
    // At that join the tangent runs straight across the car.
    if (spec) {
      const n = g.attributes.normal;
      for (let i=0;i<n.count;i++) {
        if(this.parts[i*4+2]===mirrorGlass.data[2]){
          const side=Math.sign(this.pos[i*3]);
          const x=this.pos[i*3]-side*(spec.W+.047);
          const y=this.pos[i*3+1]-spec.top(spec.van?1.46:.814)-.076;
          point.set(side*.195+x*.39,y*.84,-1).normalize();
          n.setXYZ(i,point.x,point.y,point.z);
          continue;
        }
        if (this.pos[i*3]!==0 || !this.parts[i*4+2] || n.getY(i)<.55) continue;
        const a=Math.atan2(n.getZ(i),n.getY(i));
        n.setXYZ(i,0,cos(a),sin(a));
      }
    }
    if(spec?.type==='hero'&&this.panels.length)deckNormals(this.pos,this.parts,g.attributes.normal,spec.L);
    g.computeBoundingSphere();
    const kinds=new Uint8Array(this.pos.length/3);
    if(this.sections.length){
      this.sections.forEach(([first,id],k)=>kinds.fill(id,first,this.sections[k+1]?.[0]??kinds.length));
    }
    g.setAttribute('panelKind',new THREE.BufferAttribute(kinds,1));
    if(this.panels.length)this.indexDoors(g);
    return g;
  }

  indexDoors(g) {
    // Pack the doors around the fixed shell, with both front doors at
    // the ends. A single range then covers every part that stays still.
    const length=this.indices.length;
    const count={[-2]:0,[-1]:0,1:0,2:0};
    for(const p of this.panels)count[p.side]+=p.end-p.start;
    const left=length-count[1];
    const cursor={[-1]:0,[-2]:count[-1],0:count[-1]+count[-2],2:left-count[2],1:left};
    const copy=(key,start,end)=>{
      let pos=cursor[key];
      for(let i=start;i<end;i++)g.index.array[pos++]=this.indices[i];
      cursor[key]=pos;
    };
    let last=0;
    for(const {start,end,side} of this.panels){
      copy(0,last,start);
      copy(side,start,end);
      last=end;
    }
    copy(0,last,length);
    const range=(start,size)=>{
      const part=new THREE.BufferGeometry();
      for(const [key,attr] of Object.entries(g.attributes))part.setAttribute(key,attr);
      part.setIndex(g.index);
      part.setDrawRange(start,size);
      part.boundingSphere=g.boundingSphere;
      return part;
    };
    const middle=length-count[1]-count[-1];
    g.doors={both:range(count[-1],middle)};
    for(const side of [-1,1]){
      const size=count[side],back=count[side*2];
      g.doors[side]={moving:range(side>0?length-size:0,size),
        fixed:range(side>0?0:size,length-size)};
      if(back)g.doors[side*2]={moving:range(side>0?left-back:count[-1],back),
        fixed:range(count[-1]+(side<0?back:0),middle-back)};
    }
  }
}

// One atlas for plates, door lettering, luggage badges and taxi signs.
const numbers = { hero:'107하 4728', sedan:'29서 8162', taxi:'서울32바 5726',
  police:'15경 3817', van:'83노 1236', tuner:'312우 8027' };
const badges = { hero:'D U S K   G T', sedan:'M I R A E   S', taxi:'M I R A E   S',
  police:'경  찰', van:'D A W O N', tuner:'D U S K   R S' };
const carNames = Object.keys(numbers);
const plateRect = name => [128, 5 + carNames.indexOf(name) * 83, 353, 76];
const badgeRect = name => [505, 5 + carNames.indexOf(name) * 43, 300, 40];
const policeRect = [509,270,490,95], taxiRect = [510,386,125,92],cityCabRect=[641,386,125,92];
let atlas, waterMap;

// Packed, repeatable surface relief. R/G store normals, B a droplet mask,
// A the much finer metallic substrate. Mip filtering suppresses sparkle in motion.
function rainTexture() {
  const n=512, data=new Uint8Array(n*n*4);
  let seed=5246;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for (let i=0;i<data.length;i+=4) {
    data[i]=data[i+1]=128;
    data[i+3]=random()*255;
  }
  for (let k=0;k<3200;k++) {
    const x=random()*n, y=random()*n;
    const r=.52+random()**3*3.95, tail=random()<.065?random()*8:.15;
    const h=r*(1.15+tail);
    for(let j=Math.floor(y-h);j<=y+h;j++)for(let i=Math.floor(x-r);i<=x+r;i++){
      const v=(j-y)/h, u=(i-x)/r*(1+tail*.135*max(v,0));
      const d=u*u+v*v;
      if(d>=1)continue;
      const a=(((j+n)%n)*n+(i+n)%n)*4, w=min(1,(1-d)*3.1);
      data[a]=128+u*w*126;
      data[a+1]=128+v*w*126;
      data[a+2]=w*251;
    }
  }
  const texture=new THREE.DataTexture(data,n,n);
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.minFilter=THREE.LinearMipmapLinearFilter;
  texture.magFilter=THREE.LinearFilter;
  texture.anisotropy=4;
  texture.generateMipmaps=texture.needsUpdate=true;
  return texture;
}

// A low-frequency reflection map of the upper cabin. Kept in a free
// 112-pixel atlas tile, alongside the registrations. +Z points down here.
function dashImprint(ctx){
  ctx.save();
  ctx.translate(6,390);ctx.scale(110,109);
  const tone=ctx.createLinearGradient(0,0,.02,1);
  for(const [v,c] of [[0,'#30343c'],[.2,'#788290'],[.58,'#65717a'],[1,'#1e2632']])tone.addColorStop(v,c);
  ctx.fillStyle=tone;ctx.fillRect(-.015,-.015,1.03,1.03);
  const pad=(x,z,w,h,r)=>{
    ctx.beginPath();ctx.roundRect(x-w/2,z-h/2,w,h,r);
    ctx.fillStyle='#232932';ctx.fill();ctx.strokeStyle='#a3abb0';ctx.lineWidth=.009;ctx.stroke();
  };
  pad(.5,.464,.179,.264,.038);
  for(const s of [-1,1]){
    pad(.5+s*.415,.31,.07,.19,.034);
    pad(.5+s*.207,.749,.325,.071,.022);
    for(let i=1;i<=11;i++){
      ctx.fillStyle='#646872';ctx.fillRect(.5+s*(.051+.025*i),.72,.004,.06);
    }
  }
  ctx.fillStyle='#353943';ctx.beginPath();ctx.ellipse(.731,.015,.113,.261,0,0,2*PI);ctx.fill();
  ctx.restore();
}

function carAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0,0,1024,512);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  function label(rect, text, color, background, fontSize, margin = 0) {
    const [x,y,w,h] = rect;
    ctx.fillStyle = background;
    ctx.fillRect(x,y,w,h);
    ctx.fillStyle = color;
    ctx.font = '900 ' + fontSize + 'px Arial, "Apple SD Gothic Neo", sans-serif';
    ctx.fillText(text,x + (w+margin)/2, y+h*.55,w-12-margin);
  }
  carNames.forEach((name,i) => {
    const commercial = name === 'taxi';
    const rect = plateRect(name);
    label(rect,numbers[name],'#060911',commercial ? '#ffbc1f' : '#fbfbf3',66,commercial?0:21);
    if (!commercial) {
      ctx.fillStyle = '#0049a2';
      ctx.fillRect(rect[0],rect[1],21,rect[3]);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText('KR',rect[0]+10,rect[1]+61);
    }
    const [x,y,w,h]=rect;
    const recess=ctx.createLinearGradient(x,y,x,y+h);
    recess.addColorStop(0,'rgba(21,24,32,.44)');
    recess.addColorStop(.23,'rgba(19,24,37,.04)');
    recess.addColorStop(.55,'rgba(23,27,32,.015)');
    recess.addColorStop(1,'rgba(38,38,48,.23)');
    ctx.fillStyle=recess;ctx.fillRect(x,y,w,h);
    ctx.strokeStyle='#566271';ctx.lineWidth=2;ctx.strokeRect(x+1,y+1,w-2,h-2);
    for(const dx of [31,w-8]){
      ctx.fillStyle='#272c31';ctx.beginPath();ctx.arc(x+dx,y+10,3,0,2*PI);ctx.fill();
      ctx.fillStyle='#c3cad0';ctx.fillRect(x+dx-1,y+8,2,2);
    }
    label(badgeRect(name),badges[name],'#eeeef3','#10141b',31);
  });
  label(policeRect,'경 찰   POLICE','#fff','#0d54ad',72);
  label(taxiRect,'택시','#152030','#ffe7a4',66);
  const [tx,ty,tw,th]=cityCabRect;
  ctx.save();
  ctx.translate(tx,ty);ctx.scale(1,2);
  ctx.fillStyle='#20232a';ctx.fillRect(0,0,tw,th/2);
  ctx.fillStyle='#f5f1e7';ctx.font='900 25px "Apple SD Gothic Neo",sans-serif';
  ctx.fillText('서울택시',tw/2,17,107);
  ctx.fillStyle='#ffb72e';ctx.font='bold 10px Arial,sans-serif';
  ctx.fillText('S E O U L   T A X I',tw/2,35,103);
  ctx.restore();
  fleetLabels(ctx,label);
  dashImprint(ctx);
  instruments(ctx);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function carMaterial(uniforms,sport,glazing=false) {
  const finish = {map:atlas,vertexColors:true,metalness:1,roughness:1,envMapIntensity:.78};
  const m = sport&&!glazing ? new THREE.MeshPhysicalMaterial({...finish,clearcoat:.7,clearcoatRoughness:.092}) :
    new THREE.MeshStandardMaterial(finish);
  if(glazing) {
    m.transparent=true;
    m.side=THREE.DoubleSide;
    m.depthWrite=false;
    m.name='Laminated solar glass';
  }
  // Share the standard PBR lighting and fog code. Per-vertex channels select
  // paint, surface finish, or a lamp circuit without adding material groups.
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms,{vehicleDay,streetCube,streetStrength,rainFilm,waterMap:{value:waterMap}});
    const panel = 'varying vec4 vBend; varying vec4 vPart; varying vec3 vPanel; varying vec3 localSurface; varying float vWheelAO;\n';
    shader.vertexShader = panel + 'attribute float panelKind; attribute vec3 restPanel; attribute vec4 part; uniform vec4 bladePitch,mirrorFold; uniform vec2 sweep,buckle;\n' +
      shader.vertexShader.replace('#include <beginnormal_vertex>', `
        #include <beginnormal_vertex>
        float wing=position.x>0.?mirrorFold.x:-mirrorFold.y;
        mat2 hinge=mat2(cos(wing),-sin(wing),sin(wing),cos(wing));
        if(part.w< -2.5)objectNormal.xz=hinge*objectNormal.xz;
      `).replace('#include <begin_vertex>', `
        #include <begin_vertex>
        localSurface=normal;
        vBend=vec4(position-restPanel,panelKind);
        // Both sprung arms pivot in the raked plane of the windscreen. Keep
        // their mounting bushes fixed and wrap the blade tips around the glass.
        if(part.w< -2.5){
          vec2 hingePoint=vec2(sign(position.x)*mirrorFold.z,mirrorFold.w);
          transformed.xz=hingePoint+hinge*(position.xz-hingePoint);
          localSurface.xz=hinge*localSurface.xz;
        }else if(part.w<-.5) {
          float pivot=part.w> -1.5?.638:-.036;
          float dx=position.x-pivot;
          float uphill=(bladePitch.z-position.z)/bladePitch.x;
          float lift=uphill*(sweep.x-1.)-dx*sweep.y;
          transformed.x=pivot+dx*sweep.x+uphill*sweep.y;
          transformed.z-=lift*bladePitch.x;
          transformed.y+=lift*bladePitch.y+
            bladePitch.w*(position.x*position.x-transformed.x*transformed.x);
        }
        vPart=part;
        vPanel=transformed;
        #ifndef USE_INSTANCING
          if(part.w>-.5)vPanel=restPanel;
          // A released bonnet rises over several frames. Its cross members
          // already touch the obstacle at the shortened contact plane.
          float rise=max(0.,position.y-restPanel.y);
          float rebound=position.z>0.?buckle.x:buckle.y;
          transformed.y+=rise*smoothstep(.013,.047,rise)*rebound;
          // The loosened tray oscillates about its clips, with less travel
          // than a released lid. Keep the bumper contact plane stationary.
          if(panelKind==6.)transformed.y+=.48*min(0.,vBend.y)*rebound;
        #endif
        vWheelAO=1.;
        #ifdef USE_INSTANCING
          float h=(instanceMatrix*vec4(position,1.)).y;
          // A slight bulge below the rim and a flat contact patch.
          if(h<.076){
            vec3 vertical=vec3(instanceMatrix[0].y,instanceMatrix[1].y,instanceMatrix[2].y);
            transformed+=vertical*(max(.003,h-.008*(1.-smoothstep(.023,.076,h)))-h);
            transformed.x*=1.+.047*(1.-smoothstep(.015,.076,h));
          }
          vWheelAO=(.38+.62*smoothstep(.008,.125,h))*(1.-.65*smoothstep(.455,.676,h));
        #endif
      `);
    shader.fragmentShader = panel + `
      uniform vec3 bodyColor;
      uniform vec4 signals,rupture;
      uniform vec2 halfSize;
      uniform vec4 hits[${zones}],abrasion,bulbs;
      uniform int hitCount;
      uniform vec4 interior;
      uniform float driveLights,hazardFlash,vehicleDay;
      uniform vec4 bladePitch;
      uniform vec2 sweep;
      uniform float streetStrength, rainFilm;
      uniform samplerCube streetCube;
      uniform sampler2D waterMap,rearView,cabinMap;
      uniform float cockpitView;
      uniform vec4 mirrorFold;
      ${fractureGLSL}
      ${windowOpticsGLSL}
    ` +
      shader.fragmentShader
        .replace('#include <map_fragment>', `
          // These UVs carry windscreen edge distances instead of paint.
          if(abs(vPart.z+2.)>.1&&abs(vPart.z+1.25)>.04&&abs(vPart.z+.81)>.02){
            #include <map_fragment>
          }
        `)
        .replace('#include <color_fragment>', `
          #include <color_fragment>
          bool windowPane=vPart.z<-.5, body=vPart.z>.5;
          bool rearPane=abs(vPart.z+1.25)<.04;
          float tyre=1.-step(.025,abs(vPart.z-.3));
          float coating=float(body||windowPane);
          float up=smoothstep(.14,.98,vPanel.y);
          if(body) diffuseColor.rgb *= bodyColor * mix(.32,1.02,up);
          // Project the clear coat in body space so the rain stays on each moving panel.
          vec2 rainUV = vec2(vPanel.x+.52*vPanel.z,vPanel.y-.81*sqrt(vPanel.z*vPanel.z+.012));
          if(windowPane) {
            // Project side panes in their own plane to preserve round droplets.
            rainUV=vPart.z< -2.5 ? vec2(vPanel.z,vPanel.y) :
              vec2(vPanel.x,vPanel.y*.63-abs(vPanel.z)*.775);
          }
          vec4 film=texture2D(waterMap,rainUV*1.44);
          if(body){
            vec3 weights=pow(abs(localSurface),vec3(5.));
            weights/=max(.001,dot(weights,vec3(1.)));
            film=texture2D(waterMap,vPanel.zy*1.55)*weights.x+
                 texture2D(waterMap,vPanel.xz*1.55)*weights.y+
                 texture2D(waterMap,vPanel.xy*1.55)*weights.z;
          }
          float wet=rainFilm*coating;
          if(abs(vPart.z+2.)<.1){
            float uphill=(bladePitch.z-vPanel.z)/bladePitch.x;
            vec2 armA=vec2(.638-vPanel.x,uphill);
            vec2 armB=vec2(-.036-vPanel.x,uphill);
            vec2 bladeAxis=vec2(sweep.x,sweep.y);
            float edgeA=dot(armA,vec2(.967,.255));
            float edgeB=dot(armB,vec2(.967,.255));
            float sweepRadius=min(length(armA),length(armB));
            float wiped=max(smoothstep(.034,.07,edgeA)*step(length(armA),.692),
                            smoothstep(.034,.07,edgeB)*step(length(armB),.692));
            float beadOnBlade=min(distance(armA,clamp(dot(armA,bladeAxis),.08,.681)*bladeAxis),
                                  distance(armB,clamp(dot(armB,bladeAxis),.08,.681)*bladeAxis));
            float wipedEdge=smoothstep(.625,.7,sweepRadius);
            wet*=mix(1.,.13+.69*wipedEdge+.5*(1.-smoothstep(.018,.07,beadOnBlade)),wiped*interior.x);
          }
          vec2 slope=(film.rg-vec2(.502))*wet*.83;
          float flake=(film.a-.5);
          // The lower lacquer is roughened by road spray. Project the
          // metallic flake in panel space so it follows the moving body.
          float skirt=body?1.-smoothstep(.17,.60,vPanel.y+.071*flake):0.;
          if(body){
            diffuseColor.rgb*=1.+flake*.4;
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.06,.056,.051),skirt*(.042+.07*wet));
          }
          // Pigment transfer on exposed ridges, primer along the torn edges
          // and a comb of gouges in the direction the surfaces slid.
          float scuff=0.;
          if(body&&hitCount>0){
            for(int i=0;i<${zones};i++){
              if(i>=hitCount)break;
              vec4 hit=hits[i];
              vec2 offset=vPanel.xz-hit.xy;
              if(abs(hit.x)>=halfSize.x-.002)offset=offset.yx;
              float drag=abrasion[i],stress=min(1.,hit.z);
              float lengthwise=abs(offset.x)/hit.w;
              if(lengthwise>1.||abs(offset.y)>.38)continue;
              float y=vPanel.y-.523+offset.x*(.032-.091*drag)+.009*flake;
              vec2 q=vec2(offset.x,y);
              vec2 patina=ldfNoise(floor(q*vec2(31.,61.)));
              vec2 peel=ldfNoise(floor(q*vec2(109.,196.)));
              float ridge=abs(y)/(.071+.184*stress+.024*drag);
              float mask=1.-smoothstep(.16,1.,lengthwise*lengthwise+ridge*ridge+
                5.*offset.y*offset.y+.41*flake+.33*patina.x);
              vec2 streak=ldfNoise(floor(q*vec2(3.8,151.)));
              float cuts=drag*smoothstep(.64,.94,streak.x+.3*flake+.15*patina.y);
              float wear=.45*patina.y+.33*peel.x+flake*.85+.16*streak.y*drag;
              float torn=smoothstep(.62,.85,wear);
              float wipe=mask*min(1.,.19+stress*.92+.74*drag);
              vec3 primer=mix(vec3(.012,.013,.016),vec3(.328,.305,.278),torn);
              vec3 pigment=mix(primer,vec3(.37,.384,.40),cuts);
              scuff=max(scuff,wipe*(.52+.46*max(cuts,torn)));
              diffuseColor.rgb=mix(diffuseColor.rgb,pigment,wipe*(.36+.59*max(cuts,torn)));
              slope+=vec2(.16*flake,.18*(wear-.41))*wipe;
              applyPanelCrease(vPanel,hit,halfSize,drag,flake,diffuseColor.rgb,slope,scuff);
            }
          }
          if(hitCount>0)finishImpact(vPanel,vBend,vPart,halfSize,flake,diffuseColor.rgb,scuff,slope);
          if(cockpitView>.5&&vPart.z>.03&&vPart.z<.046&&vPart.w<.5){
            vec2 leatherUV=vec2(vPanel.x+.42*vPanel.y,vPanel.z+.49*vPanel.y);
            vec4 hide=texture2D(waterMap,leatherUV*2.14);
            float nap=hide.a-.5;
            diffuseColor.rgb*=1.+.28*flake+.39*nap;
            slope+=vec2(nap,flake)*.16;
          }
          if(abs(vPart.z-.037)<.004) {
            vec2 panelUV=vec2(vPanel.x,vPanel.y-vPanel.z*.49)*197.;
            float hole=1.-smoothstep(.09,.21,length(fract(panelUV)-.5));
            diffuseColor.rgb*=(.94+.31*flake-.6*hole*(1.-smoothstep(.23,.84,fwidth(panelUV.y))));
          }
          if(cockpitView>.5&&abs(vPart.z-.043)<.001){
            // Staggered perforations in the centre and corner speaker grilles.
            vec2 at=vPanel.xz*244.;
            at.x+=.5*mod(floor(at.y),2.);
            float radius=length(fract(at)-.5);
            float resolvable=1.-smoothstep(.36,1.3,max(fwidth(at.y),fwidth(at.x)));
            diffuseColor.rgb*=mix(.72,.23+.77*smoothstep(.21,.38,radius),resolvable);
          }
          if(tyre>.5) {
            float r=length(vPanel.yz);
            float angle=atan(vPanel.z,vPanel.y);
            float radial=cos(angle*81.+vPanel.x*108.);
            float thread=cos(vPanel.x*137.)+radial*.14;
            float score=smoothstep(.61,.96,thread)*smoothstep(.325,.34,r);
            float sidewall=smoothstep(.086,.105,abs(vPanel.x));
            float bevel=cos(r*450.)*.12;
            diffuseColor.rgb*=(.75+.3*flake-.65*score+(.17*radial+bevel)*sidewall);
          }
          if(abs(vPart.z-.46)<.012) {
            // Turned steel rotors with alternating bands of cross-drilling.
            float r=length(vPanel.yz);
            float turn=atan(vPanel.z,vPanel.y)*4.775;
            float band=fract(r*57.5);
            float holes=distance(vec2(fract(turn+.35*floor(r*57.5)),band),vec2(.5));
            float drilled=1.-smoothstep(.082,.182,holes);
            diffuseColor.rgb*=.78+.09*sin(r*1580.)-.64*drilled;
          }
        `)
        .replace('#include <roughnessmap_fragment>', `
          float roughnessFactor = max(.062,vPart.x-.047*wet+.021*flake-.13*rainFilm*tyre);
          roughnessFactor+=.49*scuff+.113*skirt;
        `)
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vPart.y;')
        .replace('#include <normal_fragment_maps>', `
          #include <normal_fragment_maps>
          vec3 rainNormal=normalize(normal+vec3(slope,0.)*.46);
          normal=rainNormal;
        `)
        .replace('#include <clearcoat_normal_fragment_maps>', `
          #include <clearcoat_normal_fragment_maps>
          #ifdef USE_CLEARCOAT
            clearcoatNormal=rainNormal;
          #endif
        `)
        .replace('#include <lights_physical_fragment>', `
          #include <lights_physical_fragment>
          #ifdef USE_CLEARCOAT
            material.clearcoat *= float(body)*(.7+.3*wet)*(1.-scuff);
          #endif
        `)
        .replace('#include <emissivemap_fragment>', `
          float id = vPart.w;
          float e = 0.0;
          if(id>0.5) {
            if(id<1.5) e=.15+1.95*driveLights;
            else if(id<2.5) e=.052+(.806-.574*vehicleDay)*driveLights+signals.x*(1.18-.345*vehicleDay);
            else if(id<3.5) e=.023+signals.x*(8.61-2.81*vehicleDay);
            else if(id<4.5) e=signals.y*9.0;
            else if(id<5.5) e=signals.z*10.0;
            else if(id<6.5) e=0.68;
            else if(id<7.5) e=.095;
            else if(id<8.5) e=signals.w*12.;
            else if(id<9.5) e=.142+(1.43-1.04*vehicleDay)*driveLights+signals.x*2.2;
            else if(id<10.5) e=.16+.08*cos(vPanel.x*365.)*cos(vPanel.y*345.);
            else if(id<11.5) e=interior.x*.43;
            else if(id>15.5){
              float facing=max(0.,dot(normal,normalize(vViewPosition)));
              e=driveLights*(id<16.5?3.4+16.*pow(facing,6.):.24+.72*pow(facing,3.));
            }
            else if(id>12.5) {
              float buckled=id<13.5?interior.x:id<14.5?interior.z:interior.w;
              if(buckled<.5) discard;
            }
            else {
              e=interior.x*2.3;
              diffuseColor.rgb*=mix(.036,1.,interior.x);
              #ifdef USE_MAP
                vec2 pos=vMapUv*vec2(1024.,-512.)+vec2(0.,512.);
                if(pos.y<94.) {
                  float dial=step(917.,pos.x);
                  vec2 delta=pos-vec2(mix(865.,973.,dial),51.);
                  float sweep=mix(interior.y*.058,mod(interior.y,9.5)*.29+.65,dial);
                  float angle=2.36+sweep;
                  vec2 axis=vec2(cos(angle),sin(angle));
                  float needle=length(delta-axis*clamp(dot(delta,axis),0.,31.));
                  diffuseColor.rgb+=vec3(1.,.11,.025)*(1.-smoothstep(.7,1.72,needle))*interior.x;
                }
              #endif
            }
          }
          // The optical guide is a moulded red light pipe. A narrow
          // internal line remains visible above the segmented brake array.
          if(vPanel.z< -1.86&&id>1.5&&id<3.5){
            float row=vPanel.x*82.;
            float cover=1.-smoothstep(.36,.94,fwidth(row));
            float facet=1.-smoothstep(.28,.49,abs(fract(row)-.5));
            e*=mix(1.,.58+.56*facet,cover);
          }
          // An LCD aimed at the driver has little output towards an
          // outside camera looking through two layers of tinted glass.
          if(cockpitView<.5&&id>10.5&&id<12.5){
            e*=.056;
            diffuseColor.rgb*=.28;
          }
          totalEmissiveRadiance += diffuseColor.rgb * e;
        `)
        .replace('#include <lights_fragment_end>', `
          #include <lights_fragment_end>
          // The studio fallback fills shadows. A live street probe replaces
          // its sharp reflections on the clear coat, glass and brushed trim.
          float fill=1.-streetStrength*mix(.34,.82,coating);
          reflectedLight.indirectSpecular*=fill;
          #ifdef USE_CLEARCOAT
            clearcoatSpecularIndirect*=fill;
          #endif
        `)
        .replace('#include <opaque_fragment>', `
          vec3 viewDir=normalize(vViewPosition);
          float incidence=clamp(dot(viewDir,normal),0.,1.);
          float fresnel=pow(1.-incidence,4.);
          if(coating>.5){
            outgoingLight*=windowPane?.47:mix(.43,.95,up);
            // Small bright rims on each bead and a dark, refractive underside.
            float rim=max(0.,slope.x*.52+slope.y);
            outgoingLight+=vec3(.63,.81,1.)*rim*(.135+.24*fresnel);
            outgoingLight *= 1.-wet*film.b*.25;
          }
          if(streetStrength>.5 && abs(vPart.z)>.05 && tyre<.5 && !(cockpitView>.5&&windowPane)) {
            // The broad door pressing has a crown above the concave lower
            // swage. Resolve that curvature in the lacquer instead of a
            // flat reflection across the low vertex-count upper door.
            vec3 coatNormal=normal;
            bool mirrorFace=abs(vPart.z-.237)<.002;
            if(body){
              vec3 upAxis=viewMatrix[1].xyz;
              float shoulder=vPanel.y-.016*abs(vPanel.z)+.023*vPanel.z;
              float roll=mix(-.196,.154,smoothstep(.28,.723,shoulder));
              roll+=.046*smoothstep(.709,.774,shoulder)-.025*smoothstep(.753,.804,shoulder);
              float side=smoothstep(.73,.94,abs(localSurface.x))*
                (1.-smoothstep(.145,.43,abs(localSurface.y)));
              float intact=1.-smoothstep(.004,.102,length(vBend.xyz));
              float curve=(roll-dot(normal,upAxis))*.92*side*intact;
              coatNormal=normalize(normal+upAxis*curve);
            }
            vec3 ray=inverseTransformDirection(reflect(-viewDir,coatNormal),viewMatrix);
            // The street probe deliberately omits the road. Below its
            // horizon, use rough, attenuated reflected street colours.
            // Otherwise the sky leaks into every downward-facing door.
            // A convex mirror looks slightly down the carriageway. Its
            // lower half should not show an identical, unbroken sky field.
            if(mirrorFace)ray.y=ray.y*.68+.17;
            float road=body||mirrorFace?1.-smoothstep(-.158,.034,ray.y):0.;
            vec3 lookup=ray;
            if(body||mirrorFace)lookup.y=max(.019,abs(ray.y)*mix(1.,.5,road));
            float mip=windowPane?.11:body?mix(.56,.21,wet)+1.75*road+.71*skirt:roughnessFactor*7.;
            vec3 reflected=textureLod(streetCube,lookup,mip).rgb;
            reflected=mix(reflected,reflected*(.181+.211*wet)+vec3(.013,.016,.018),road);
            // Billboards in the HDR probe can exceed display white by an order of
            // magnitude. Roll off those peaks before mixing in the pane's Fresnel.
            float strength=max(max(reflected.r,reflected.g),reflected.b);
            reflected/=1.+max(0.,strength-.16)*(windowPane?1.85:.67);
            vec3 metalTint=mix(vec3(1.),diffuseColor.rgb*.57+.43,vPart.y);
            float intensity=windowPane?.211+.46*fresnel:vPart.y*.22+.1*fresnel;
            if(body){
              // Separate the neutral air/lacquer interface from the
              // coloured metallic base. Grazing panels catch the skyline,
              // while vertical doors retain pigment on a bright street.
              float clear=.065+.048*wet+fresnel*(.64+.15*wet);
              float pigment=.265*(1.-fresnel);
              metalTint=clear+pigment*sqrt(max(diffuseColor.rgb,vec3(0.)));
              intensity=mix(.36,1.,up)*(1.-.54*skirt);
            }
            if(mirrorFace) {
              // A convex wing mirror reflects the local street, including shop lettering.
              outgoingLight*=.17;
              intensity=.79;
              metalTint=vec3(.76,.89,.97);
            }
            outgoingLight += reflected*intensity*metalTint*(1.-.82*scuff);
          }
          if(coating>.5) {
            float peak=max(max(outgoingLight.r,outgoingLight.g),outgoingLight.b);
            float knee=windowPane?.066:.215;
            float span=windowPane?.188:.61;
            float soft=knee+span*(1.-exp(-max(0.,peak-knee)/span));
            outgoingLight*=min(1.,soft/max(.0001,peak));
          }
          // Smoked red lenses transmit the LED colour. A lamp directly overhead
          // must not make an unpowered central stop lamp look switched on.
          if(id>2.5 && id<3.5) {
            outgoingLight=totalEmissiveRadiance+min(outgoingLight-totalEmissiveRadiance,vec3(.086,.006,.009));
          } else if(id<.5 && vPart.z>.065 && vPart.z<.5) {
            float peak=max(max(outgoingLight.r,outgoingLight.g),outgoingLight.b);
            outgoingLight/=1.+max(0.,peak-.185)*1.72;
          }
          if(vPart.z< -4.5&&vPanel.z<0.){
            // Reflector facets are behind a common lens. Retain the sky
            // highlight on its curved top edge instead of a flat red decal.
            float strip=vPanel.x*103.+vPanel.y*7.;
            float ridges=(1.-smoothstep(.26,.83,fwidth(strip)))*cos(strip*6.283);
            float topLip=smoothstep(.698,.756,vPanel.y);
            outgoingLight+=vec3(.215,.008,.007)*(.533+.28*ridges)*(.46+.54*driveLights);
            outgoingLight*=.83+.14*ridges+.23*topLip;
          }
          if(vPart.z<-.7&&vPart.z> -1.1) {
            // Dark interior under a reflected skyline. The headrests and
            // sun band stay visible after the occupants are beyond range.
            outgoingLight*=.53;
            if(vPart.z>-.9){
              float x=abs(vPanel.x),y=vMapUv.y;
              float driver=step(0.,vPanel.x)*interior.x;
              float back=abs(x-.378);
              float head=length(vec2(back*1.29,(y-.64+.056*driver)*.63));
              float seat=1.-smoothstep(.115,.19,head);
              seat=max(seat,smoothstep(.60,.79,y)*(1.-smoothstep(.167,.266,back)));
              float post=smoothstep(.87,.996,vMapUv.x);
              float shade=1.-smoothstep(.03,.28,y);
              float dash=smoothstep(.76,.97,y);
              float rearView=1.-smoothstep(.085,.14,max(x,abs(y-.208)*1.55));
              outgoingLight*=.98-.155*seat;
              outgoingLight*=1.-.55*max(max(post,rearView),max(shade,dash));
              outgoingLight+=vec3(.004,.006,.007)*(1.-seat)*(1.-post)*vehicleDay;
            }
          }
          if(windowPane) {
            float clearPane=1.-step(.14,abs(vPart.z+2.));
            float sidePane=1.-step(.14,abs(vPart.z+3.));
            float tint=.66-.25*clearPane-.155*sidePane;
            float edge=smoothstep(.43,.97,1.-incidence);
            // Keep transmission readable at normal incidence while protecting the
            // highlights on raked glass. The inside pane carries only a subtle dye.
            if(gl_FrontFacing) {
              diffuseColor.a=clamp(tint+.23*edge+.22*wet*film.b,.24,.93);
              outgoingLight=outgoingLight*1.41+vec3(.0008,.002,.003);
              float shade=clearPane*smoothstep(1.211,1.382,vPanel.y);
              if(vPart.z< -4.5){
                diffuseColor.a=.105+.23*edge+.08*film.b*wet;
                if(vPanel.z<0.)diffuseColor.a+=.083+.116*abs(localSurface.y);
              }
              diffuseColor.a+=shade*(1.-diffuseColor.a)*.61;
              outgoingLight*=1.-shade*.21;
              if(clearPane>.5){
                float frit=ldBond(vMapUv,vPanel);
                diffuseColor.a=mix(diffuseColor.a,.945,frit);
                outgoingLight*=1.-.65*frit;
              }
              if(rearPane)ldRearPane(vMapUv,vPanel,incidence,vehicleDay,wet,outgoingLight,diffuseColor.a);
              if(abs(vPart.z+4.)<.02) {
                diffuseColor.a=max(.79,diffuseColor.a);
                outgoingLight*=vec3(.759,.868,.819);
              }
              // Hide the occupants' LOD switch through the cabin panes only.
              // A headlamp or brake-light lens stays clear at every distance.
              if(vPart.z> -4.5){
                float distanceFade=smoothstep(11.5,16.6,length(vViewPosition));
                diffuseColor.a=mix(diffuseColor.a,.94,distanceFade);
              }
            } else {
              diffuseColor.a=.20+.08*edge;
              outgoingLight=vec3(.003,.009,.013);
            }
          }
          if(cockpitView>.5&&windowPane&&vPart.z> -4.5) {
            float sideGlass=step(vPart.z,-2.5);
            float glancing=1.-smoothstep(.06,.58,incidence);
            diffuseColor.a=.061+.055*sideGlass+.045*glancing+.43*wet*film.b;
            outgoingLight=vec3(.005,.012,.019)+vec3(.31,.39,.44)*wet*max(0.,slope.y+.33*slope.x);
            float daylight=.52;
            #ifdef USE_ENVMAP
              daylight=smoothstep(.32,.91,envMapIntensity);
            #endif
            vec3 through=inverseTransformDirection(-viewDir,viewMatrix);
            interiorOptics(vPanel,vPart,rainUV,film,vMapUv,localSurface,through,map,daylight,outgoingLight,diffuseColor.a);
          }
          if(body) {
            // Ambient occlusion beneath the swept lamps, at the plate
            // recess, and along the lower valance. Use the original shell
            // coordinates so these shadows remain fixed on the sheet.
            if(vPanel.z<.23-halfSize.y){
              vec2 pocket=abs(vec2(vPanel.x,vPanel.y-.494))-vec2(.269,.062);
              float lip=length(max(pocket,vec2(0.)));
              float shadow=1.-smoothstep(.004,.053,lip);
              float lampEdge=.623+.016*abs(vPanel.x);
              float under=(1.-smoothstep(.001,.057,abs(vPanel.y-lampEdge)))*
                smoothstep(.312,.423,abs(vPanel.x));
              float underbody=1.-smoothstep(.227,.441,vPanel.y);
              outgoingLight*=1.-.57*shadow-.33*under-.39*underbody;
              // Short-range occlusion on the upper fold, under the spoiler.
              if(vBend.w==1.&&halfSize.x>.94&&halfSize.y<2.45){
                float line=vPanel.z+halfSize.y-.133-.13*vPanel.x*vPanel.x;
                float edge=1.-smoothstep(.0,.05,abs(line));
                outgoingLight*=1.-edge*.52;
              }
            }
            // A little of the tail-lamp energy reflects off the adjacent lacquer.
            // Restrict the spill to its local surround rather than the entire body.
            vec2 diff=vec2(max(0.,abs(abs(vPanel.x)-.548)-.194),vPanel.y-.707);
            float spill=exp(-dot(diff,diff)*136.)*smoothstep(1.99,2.282,-vPanel.z);
            outgoingLight+=vec3(.185,.005,.002)*spill*(vPanel.x>0.?bulbs.z:bulbs.w)*(.018+.114*driveLights+.53*signals.x)*(1.-.57*vehicleDay);
          }
          if(vPart.z>0. && vPart.z<.045 && id<.5) {
            // Roof overhang and the lower door cards occlude direct street light.
            outgoingLight*=mix(.14,.49,smoothstep(.42,1.23,vPanel.y));
            outgoingLight+=interior.x*vec3(.001,.003,.004)*smoothstep(.47,1.03,vPanel.y);
            if(cockpitView>.5){
              // Occlusion falls off from the window seal, outer door and
              // instrument brow. A low strip of footwell light grazes the
              // moulded lower edge without bleaching out the top pad.
              bool tall=halfSize.y>2.45;
              float shelf=tall?.954:.81;
              float start=tall?1.284:.559;
              float u=(vPanel.z-start)/(tall?.783:.663);
              float pad=smoothstep(.0,.044,vPanel.y-shelf)*smoothstep(-.112,.061,u);
              float side=1.-smoothstep(.567,.794,abs(vPanel.x));
              float slot=smoothstep(.61,.98,u);
              vec2 brow=(vPanel.xz-vec2(tall?.41:.374,start+.018))*vec2(4.43,5.8);
              float scoop=1.-smoothstep(.75,1.26,length(brow));
              float form=(.83+.48*side)*(1.-.66*slot)*(1.-.6*scoop);
              outgoingLight*=mix(1.,form,pad);
              vec2 strip=vec2(vPanel.y-shelf+.049,vPanel.z-start+.018);
              outgoingLight+=vec3(.004,.026,.037)*interior.x*exp(-620.*dot(strip,strip));
            }
          }
          #ifdef USE_INSTANCING
            // The wheel well shadows the upper part of each wheel.
            // Occlude the recessed brake pack beneath the machined wheel
            // lip. A small reflected streak follows the turned edge.
            float radius=length(vPanel.yz);
            float castShadow=abs(vPart.z-.46)<.012?.265:.91;
            float reach=smoothstep(.067,.113,abs(vPanel.x));
            float relief=mix(.43,1.,reach)*castShadow;
            outgoingLight*=vWheelAO*(tyre>.5?.61:relief);
            if(tyre<.5&&vPart.y>.62&&reach>.3){
              float bevel=1.-smoothstep(.001,.007,abs(radius-.218));
              float shoulder=clamp(normal.y*.59+.37,0.,1.);
              float shoulderLight=smoothstep(.56,.87,incidence);
              outgoingLight+=vec3(.24,.252,.26)*shoulder*reach*(.075+.16*shoulderLight+.59*bevel)*vehicleDay;
            }
          #endif
          if(vPart.z>.065 && vPart.z<.12) {
            float weave=sin((vPanel.x+vPanel.y)*442.)*sin((vPanel.x-vPanel.y)*442.);
            outgoingLight*=.74+weave*.075;
          }
          #ifdef USE_MAP
            if(cockpitView>.5&&id>11.5&&id<12.5){
              vec2 at=vMapUv*vec2(1024.,-512.)+vec2(-824.,512.);
              vec2 screen=at.y<96.?vec2(at.x/193.,(at.y-7.)/87.*144.):
                vec2(at.x/191.,144.+(at.y-113.)/127.*200.);
              vec3 pixels=texture2D(cabinMap,vec2(screen.x,1.-screen.y/344.)).rgb;
              float strength=at.y<96.?.96:.76;
              outgoingLight=vec3(.002,.005,.009)+pixels*strength;
            }
          #endif
          if(cockpitView>.5&&abs(vPart.z-.2375)<.0009){
            bool centerGlass=vPart.z>.2375;
            float mirrorSide=sign(vPanel.x);
            float fold=mirrorSide>0.?mirrorFold.x:mirrorFold.y;
            if(centerGlass||fold<.65){
              bool tall=halfSize.y>2.45;
              vec2 st;
              if(centerGlass){
                float mirrorY=tall?1.623:halfSize.x>.94?1.245:1.321;
                st=vec2(.5+(vPanel.x-.104)*2.17,.51+(vPanel.y-mirrorY)*6.47);
              }else{
                float dx=vPanel.x-mirrorSide*(halfSize.x+.047);
                float dy=vPanel.y-(tall?1.096:.984)-.069*dx*mirrorSide;
                st=vec2(.5+.218*mirrorSide+dx*1.55,.49+dy*4.35);
              }
              vec3 rearColor=texture2D(rearView,clamp(st,vec2(.002),vec2(.998))).rgb;
              outgoingLight=rearColor*vec3(.78,.88,.94)+vec3(.007,.012,.014);
            }
          }
          #ifndef USE_INSTANCING
          if(vPanel.z<.32-halfSize.y){
            float kind=vBend.w;
            float across=abs(vPanel.x);
            float h=vPanel.y;
            float live=vPanel.x>0.?bulbs.z:bulbs.w;
            if(kind>3.5&&kind<4.5&&vPart.z<.02){
              // Recessed registration. The two downward-facing lenses cast
              // overlapping pools of light with a dark line under the lip.
              vec2 lens=vec2(across-.156,.573-h);
              float beam=.046+.58*lens.y;
              float beam2=beam*beam;
              float spread=beam2/(beam2+lens.x*lens.x);
              float farX=across+.156;
              spread+=beam2/(beam2+farX*farX);
              float cone=spread/(1.+37.*lens.y*lens.y);
              float lip=1.-.39*smoothstep(.532,.553,h);
              float illumination=mix(.27,.676,vehicleDay);
              outgoingLight*=illumination*lip;
              outgoingLight+=diffuseColor.rgb*vec3(.90,.889,.846)*cone*lip*
                driveLights*mix(.762,.14,vehicleDay)*mix(.24,1.,live);
            }else if(kind>5.5&&kind<7.5&&h<.35){
              // The lip occludes the sky. The polished edge of each pipe
              // reflects the road, but light cannot reach its inner wall.
              float ledge=smoothstep(.144,.333,h);
              float reach=halfSize.y+vPanel.z;
              if(kind<6.5){
                float rib=1.-smoothstep(.0,.017,abs(h-.268));
                outgoingLight*=.15+.29*ledge+.11*rib;
              }else{
                float cavity=1.-smoothstep(-.027,.045,reach);
                float rim=smoothstep(.699,.767,vPart.y);
                float facing=.52+.48*smoothstep(.14,.82,incidence);
                outgoingLight*=mix(.113+.32*cavity,.53+.42*cavity,rim)*facing;
                outgoingLight+=vec3(.036,.034,.031)*rim*cavity*(.18+.82*vehicleDay);
              }
            }else if(kind>4.5&&kind<5.5&&h>.595){
              // The smoked carrier is darker along the return, the prisms
              // reflect a small part of their neighbours' output into it.
              float guide=.717+.027*smoothstep(.286,.745,across);
              float coupling=1.-smoothstep(.003,.047,abs(h-guide));
              if(id<.5&&vPart.z>=0.&&vPart.y<.82){
                outgoingLight*=.47+.19*coupling;
                outgoingLight+=vec3(.087,.002,.001)*coupling*live*(driveLights+.82*signals.x);
              }
              if(id>1.5&&id<2.5){
                float lobe=smoothstep(.17,.92,incidence);
                // The centre guide is fed from both ends of the lid.
                float bridge=1.-smoothstep(.234,.326,across);
                float flux=.79+.39*lobe;
                outgoingLight*=flux*(1.-bridge*(.58-.24*smoothstep(.012,.29,across)));
                outgoingLight+=vec3(.234,.017,.008)*live*driveLights*lobe*lobe*(1.-bridge*.79);
              }
            }
          }
          #endif
          // Outer strips double as hazard indicators. Apply the broken
          // lens and LED circuitry afterwards, including at traffic LOD.
          if(hazardFlash>.0&&id>.5&&id<2.5&&abs(vPanel.x)>.538&&abs(vPanel.z)>halfSize.y-.43){
            vec2 pair=vPanel.z>0.?bulbs.xy:bulbs.zw;
            float flash=hazardFlash*(vPanel.x>0.?pair.x:pair.y);
            outgoingLight=mix(outgoingLight,vec3(5.8,1.13,.017),flash);
          }
          if(hitCount>0&&(windowPane||id>.5)){
            for(int i=0;i<${zones};i++){
              if(i>=hitCount)break;
              applyFracture(vPanel,vPart,hits[i],halfSize,outgoingLight,diffuseColor.a,cockpitView);
            }
          }
          #include <opaque_fragment>
        `);
    shadeStandard(shader);
  };
  return m;
}

function profile(keys,z) {
  for (let i=1; i<keys.length; i++) {
    const [a,low] = keys[i-1], [b,high] = keys[i];
    if (z<=b) return lerp(low,high,trim((z-a)/(b-a),0,1));
  }
  return keys.at(-1)[1];
}

function blueprint(type) {
  const van = type === 'van', sport = type==='hero' || type==='tuner';
  const {L,W,roof}=dimensions(type);
  const axle = van ? 1.535 : sport ? 1.406 : 1.38;
  const radius = van ? .36 : sport ? .344 : .335;
  const width = z => W - .108 * max(0,1-(L-abs(z))/(van?.273:.43))**2 +
    (sport?.029:.015) * Math.exp(-((abs(z)-axle)**2)/.235);
  const sill = van ? .216 : sport ? .135 : .169;
  const top = z => profile(van ? [
    [-L,.937],[-L+.11,1.015],[-1.75,1.035],[1.5,1.02],[2.15,.996],[L-.1,.922],[L,.827]
  ] : [
    [-L,.843],[-L+.045,.895],[-L+.15,.945],[-1.87,.963],[-1.42,.944],
    [-.5,.932],[.58,.916],[1.35,.89],[1.875,.858],[L-.14,.82],[L-.047,.774],[L,.719]
  ],z);
  const door={rear:van?.063:type==='tuner'?-.546:-.176,front:van?1.119:.932};
  if(type!=='tuner')door.back=van?-1.068:-.926;
  return { type, van, sport, L, W, axle, radius, roof, width, sill, top, door };
}

// Softly rolled upper boot edge. The apron and deck use independent
// buffers so the lid can peel away in a crash. Match their factory normals
// on the intact seam without welding those buffers or moving a vertex.
function deckNormals(positions,parts,normal,L){
  for(let i=0;i<normal.count;i++){
    const x=positions[i*3],y=positions[i*3+1],z=positions[i*3+2]+L;
    if(z>.43||y<.764||abs(x)>.766||parts[4*i+2]!==1||normal.getY(i)<-.06)continue;
    const smooth=THREE.MathUtils.smoothstep;
    const shoulder=max(0,abs(x)-.19);
    const reach=z-.32*shoulder*shoulder;
    const along=.196+.42*smooth(y,.759,.844)+.371*smooth(reach,.014,.196);
    const edge=sqrt(max(.001,1-along*along));
    const weight=(1-smooth(abs(x),.598,.765))*(1-smooth(z,.284,.43))*smooth(y,.764,.806);
    point.set(x*.078+Math.sign(x)*shoulder*.64*edge,along,-edge).normalize();
    point.set(lerp(normal.getX(i),point.x,weight),lerp(normal.getY(i),point.y,weight),
      lerp(normal.getZ(i),point.z,weight)).normalize();
    normal.setXYZ(i,point.x,point.y,point.z);
  }
}

// A rolled rectangular exhaust reveal supports each pair of circular
// sleeves. Both move with the same rigid pipe mount on a rear impact.
function exhaustPod(b,s,L,y){
  const cut=t=>Math.sign(t)*abs(t)**.58;
  const lip=(w,h,d)=>Array.from({length:25},(_,i)=>{
    const t=i*PI/12,dx=w*cut(cos(t)),dy=h*cut(sin(t));
    return [s*(.562+dx),y+dy+.029*dx,-L+d+.26*dx-.10*dy];
  });
  const row=[lip(.184,.093,.111),lip(.173,.09,.029),lip(.163,.084,.011),
    lip(.156,.082,.009),lip(.151,.075,.014),lip(.143,.07,.05),lip(.001,.001,.061)];
  b.grid(row.slice(0,3),carbon,s<0);
  b.grid(row.slice(2,4),satin,s<0);
  b.grid(row.slice(3),gap,s<0);
}

// At three centimetres high these letters still catch separate highlights
// under the running light. The name is read from behind the car (−Z).
function deckBadge(b,L){
  const strokes=[
    [[0,0],[0,1],[.64,1],[1,.76],[1,.24],[.64,0],[0,0]],
    [[0,1],[0,.2],[.2,0],[.8,0],[1,.2],[1,1]],
    [[1,1],[.19,1],[0,.84],[0,.66],[1,.33],[1,.16],[.81,0],[0,0]],
    [[0,1],[0,0],[0,.44],[1,1],[.25,.58],[1,0]],
    [[1,1],[.17,1],[0,.83],[0,.18],[.18,0],[1,0],[1,.455],[.55,.455]],
    [[0,1],[1,1],[.5,1],[.5,0]]
  ];
  for(const [i,stroke] of strokes.entries()){
    const x=.131-.046*i-(i>3?.014:0);
    b.line(stroke.map(([u,v])=>[x-.022*u-.004*v,.661+v*.026,-L-.034]),.00255,chrome);
  }
}

function lowerBody(b, spec) {
  const { type,van,sport,L,W,axle,radius:r,width,sill,top } = spec;
  const arch = r+.041;
  const deckJoin=[];
  const stations = [-L,-L+.022,-L+.045,-L+.078,-L+.107,-L+.17,-L+.226,-L+.28,
    -L+.366,-1.85,-.83,-.5,-.23,.08,.39,.58,.85,1.88,L-.39,L-.28,L-.208,L-.15,L-.091,L-.055,L];
  for (const sign of [-1,1]) {
    const z = sign*axle;
    stations.push(z-arch-.012,z+arch+.012);
    for(let i=1;i<=14;i++)stations.push(sign*(L-.055*i));
    for(let i=0;i<=18;i++) stations.push(z+arch*cos(PI*i/18));
  }
  const deck=spec.deck??(van?-2.35:-1.55), cowl=van?1.89:1.06;
  const door=spec.door;
  stations.push(deck,cowl,door.rear,door.front);
  if(door.back!==undefined)stations.push(door.back);
  // Door skins have a closer station spacing than the structural jambs.
  for(let k=-9;k<=9;k++)stations.push(k*.094);
  const zs = [...new Set(stations)].sort((a,c)=>a-c);
  const edge = z => {
    const dz = abs(abs(z)-axle);
    return dz > arch+.0001 ? sill : r + sqrt(max(0, arch**2 - dz**2));
  };
  for (const s of [-1,1]) {
    // Broad crown, pronounced shoulder crease and recessed rocker panel.
    const rows = zs.map(z => {
      const w = width(z), t = top(z), low = edge(z);
      const side = max(t-.14,low+.012);
      const flare = max(0,1-abs(abs(z)-axle)/.51);
      // Two pressed swages with a shallow concave door between them.
      // Fade the scallop into each wheel opening and the bumper returns.
      const draw=(sport?.039:van?.014:.024)*(1-flare)*trim((L-abs(z))/.6,0,1);
      const crease=trim(.53-.088*z,.38,.68);
      return [
        [0,t,z],[s*w*.36,t-.004,z],[s*w*.804,t-.02,z],
        [s*w*.867,t-.023,z],[s*w*.94,t-.039,z],[s*w*.97,t-.052,z],[s*w*.984,t-.073,z],
        [s*w,t-.1,z],[s*w,t-.114,z],[s*(w-.008),side,z],
        [s*(w-.014+.012*flare-draw*.73),lerp(side,low,.205),z],
        [s*(w-.025+.024*flare-draw*.87),lerp(side,low,crease),z],
        [s*(w-.052+.046*flare-draw),lerp(side,low,.742),z],
        [s*(w-.055+.052*flare-draw*.41),lerp(side,low,.785),z],
        [s*(w-.032+.029*flare+draw*.12),lerp(side,low,.88),z],
        [s*(w-.027+.016*flare),lerp(side,low,.925),z],
        [s*(w-.041+.034*flare),low,z]
      ];
    });
    // Open the beltline between the parcel shelf and cowl. Keeping the full
    // bonnet panel here would slice through the occupants at shoulder level.
    b.sideStrip(rows.map(r=>r.slice(2,15)),paint,s<0,spec,s);
    b.grid(rows.map(r=>r.slice(14)),paint,s<0);
    for(const section of [rows.slice(0,zs.indexOf(deck)+1),rows.slice(zs.indexOf(cowl))]){
      const nose=section[0][0][2]>0;
      if(van&&!nose)b.section(panel.frame);
      else b.section(panel.lid);
      // The lid is a folded two-sided sheet. It can separate from the
      // fender without exposing the road through a single-sided triangle.
      const lid=section.map(r=>Array.from({length:21},(_,i)=>{
        const k=i<9?0:1,t=k?(i-9)/11:i/9;
        return [lerp(r[k][0],r[k+1][0],t),lerp(r[k][1],r[k+1][1],t),r[0][2]];
      }));
      if(type==='hero'&&!nose)deckJoin.push([...lid[0],...section[0].slice(3,7)]);
      b.grid(lid,paint,s<0);
      if(van&&!nose)continue;
      const underside=lid.map(r=>r.map(([x,y,z])=>[x,y-.023,z]));
      const k=nose?lid.length-1:0;
      // Roll the edge underneath the lid. A flush return shares the
      // exact fascia plane and causes a broken stripe as the camera moves.
      for(const p of underside[k])p[2]+=nose?-.018:.018;
      b.grid(underside,black,s>0);
      b.grid([lid[k],underside[k]],nose?satin:paint,nose?s<0:s>0);
      b.grid(lid.map((r,i)=>[r.at(-1),underside[i].at(-1)]),paint,s<0);
    }
    b.section(panel.frame);
    const lining=rows.slice(zs.indexOf(deck),zs.indexOf(cowl)+1).map(r=>{
      const [x,y,z]=r[2];
      return [[x,y,z],[x*.962,y-.031,z],[x*.94,.347,z]];
    });
    b.sideStrip(lining,black,s<0,spec,s);
    b.sideStrip(lining,black,s>0,spec,s);
    const edgeRows=rows.slice(zs.indexOf(door.rear),zs.indexOf(door.front)+1);
    const inset=s*(W*.822);
    // Folded steel returns and dark rubber seals on the open jamb.
    for(const [index,d] of [[0,-1],[edgeRows.length-1,1]]) {
      const row=edgeRows[index],z=row[0][2];
      const rim=row.slice(2,15), inner=rim.map(([,y])=>[inset,y,z]);
      b.grid([rim,inner],black,s*d>0);
      b.line([[inset,.269,z],[inset,.655,z],[inset,top(z)-.054,z]],.017,black);
      b.hinged(s,()=>{
        b.grid([rim,inner],paint,s*d<0);
        b.line([[inset,.306,z],[inset,.702,z],[inset,top(z)-.056,z]],.012,rubber);
        if(d<0){
          b.box(s*(W-.095),.581,z,.057,.109,.008,black);
          b.box(s*(W-.095),.59,z-.004,.023,.044,.007,satin);
          b.box(s*(W-.103),.371,z,.048,.049,.009,reflector);
        }
      });
    }
    const lip=edgeRows.map(r=>[r[14],[inset,.29,r[14][2]]]);
    b.grid(lip,black,s<0);
    b.box(s*(W-.145),.276,(door.rear+door.front)*.5,.094,.034,door.front-door.rear,black);
    b.box(s*(W-.127),.296,(door.rear+door.front)*.5,.049,.007,(door.front-door.rear)*.57,satin);
    b.hinged(s,()=>b.grid(lip,black,s>0));
    if(door.back!==undefined) {
      const rim=rows[zs.indexOf(door.back)].slice(2,15);
      const inner=rim.map(([,y,z])=>[inset,y,z]);
      b.grid([rim,inner],black,s<0);
      b.hinged(2*s,()=>{
        b.grid([rim,inner],paint,s>0);
        b.line([[inset,.294,door.back],[inset,top(door.back)-.057,door.back]],.015,rubber);
        b.box(s*(W-.095),.582,door.back,.055,.094,.009,black);
        b.box(s*(W-.095),.37,door.back,.054,.038,.011,reflector);
      });
    }
    const wheelWells = rows.map(row => {
      const [x,y,z] = row.at(-1);
      return [[x,y,z],[s*(W-.34),y-.014,z],[s*(W-.35),sill,z]];
    });
    b.grid(wheelWells,gap,s<0);
    for (const end of [-1,1]) {
      const points = [];
      for (let k=0;k<=16;k++) {
        const a = k*PI/16, z = end*axle+arch*cos(a);
        points.push([s*(width(z)-.005),r+arch*sin(a),z]);
      }
      b.line(points, sport?.011:.015,black);
      for (const i of [0,16]) {
        const [x,y,z] = points[i];
        b.line([[x,y,z],[x-.012*s,sill,z]],.013,black);
      }
    }
    const rockerLength = 2*(axle-arch-.03);
    b.box(s*(W-.052),sill+.03,0,.094,.084,rockerLength,black);
    b.box(s*(W-.002),sill+.05,0,.013,.011,rockerLength,
      type==='hero'?satin:type==='police'?cobalt:chrome);
    if(type==='hero')b.box(s*(W+.002),sill+.05,-.699,.014,.013,.473,cyan);
    // Door seams, flush pull handles and window-level trim.
    const doors=type==='tuner'?[door.rear,door.front]:[door.back,door.rear,door.front];
    for (const z of doors) {
      const rim=rows[zs.indexOf(z)].slice(3,15).map(([x,y])=>[x+s*.002,y,z]);
      const seam=()=>b.line(rim,.0047,black);
      if(z===door.front)seam();else b.hinged(z===door.rear?s:2*s,seam);
    }
    for (const rear of doors.slice(0,-1)) {
      const z=rear+.17, h=top(z)-.172;
      const handle=()=>{
        const seat=width(z)-(sport?.014:van?.007:.01);
        b.box(s*(seat-.004),h-.004,z,.032,.035,.177,black);
        b.box(s*(seat+.004),h+.005,z,.033,.023,.156,sport?paint:chrome);
        if(sport)b.box(s*(seat+.021),h+.011,z,.004,.004,.147,satin);
      };
      b.hinged(rear===door.rear?s:2*s,handle);
    }
  }
  b.box(0,sill+.06,0,2*(W-.178),.115,2*L-.1,gap);
  b.section(panel.apron);
  // Fascia end faces close the two mirrored, swept panels.
  for (const sign of [-1,1]) {
    const z = sign*L, t = top(z), w = width(z);
    const rows = [[sill,w-.041],[sill+.045,w-.031],[sill+.08,w-.03],[.314,w-.026],
      [.343,w-.022],[.365,w-.02],[.398,w-.019],[.433,w-.02],
      [.502,w-.018],[.56,w-.012],[t-.172,w-.007],
      [t-.14,w-.004],[t-.114,w],[t-.073,w*.984],[t-.039,w*.94],[t-.023,w*.867],
      [t-.014,w*.714],[t-.004,w*.36],[t,.002]];
    rows.sort((a,b)=>a[0]-b[0]);
    const join=sign<0&&deckJoin.length;
    const apron=join?rows.filter(([v])=>v<=t-.114):rows;
    b.grid(apron.map(([y,x])=>Array.from({length:17},(_,i)=>[(i/8-1)*x,y,z])),paint,sign>0);
    if(join){
      // Meet the folded edge at its actual stations. A single triangular
      // crown used to leave a hairline of exposed backing under the lid.
      const lip=[...deckJoin[0].slice(1).reverse(),...deckJoin[1]];
      const station=f=>lip.map(([x,y])=>[x*lerp(1/.984,1,f),lerp(t-.114,y,f),z]);
      b.grid([station(0),station(.38),station(.7),lip],paint);
    }
    // Bridge the cut line to the quarter-panels beside the bumper moulding.
    for(const s of [-1,1]) {
      const bridge = rows.slice(0,11).map(([y,x])=>[[s*x,y,z],[s*(x+.022),y,z-sign*.082]]);
      b.grid(bridge,paint,s*sign>0);
    }
  }
  b.section(panel.lid);
  // Stamped bonnet creases taper toward the windscreen.
  for (const s of [-1,1]) {
    const hood = [van?1.92:1.16,van?2.07:1.47,1.95,L-.16,L-.077];
    b.line(hood.sort((a,c)=>a-c).map(z=>[s*(width(z)*.705),top(z)-.012,z]),.006,satin);
  }
}

function greenhouse(b,spec,panes) {
  const { type,van,sport,L,W,crown:h,width,top } = spec;
  const start = spec.rearBase??(van ? -L+.032 : sport ? -1.842 : -1.757);
  const end = van ? 2.04 : sport ? 1.207 : 1.192;
  const back = spec.rearCrown??(van ? start+.18 : sport ? -.764 : -.923);
  const front = van ? 1.128 : sport ? .257 : .347;
  const baseY = z => top(z)-.028;
  const rearHeight = baseY(start), frontHeight = baseY(end);
  const shape = [[start,rearHeight+.004],[lerp(start,back,.14),lerp(rearHeight,h,.164)],
    [lerp(start,back,.43),lerp(rearHeight,h,.54)],[lerp(start,back,.7),h-(h-rearHeight)*.226],
    [lerp(start,back,.88),h-(h-rearHeight)*.117],[back,h-.031],
    [lerp(back,front,.24),h-.005],[lerp(back,front,.5),h],[lerp(back,front,.78),h-.009],
    [front,h-.037],[lerp(front,end,.21),h-(h-frontHeight)*.216],
    [lerp(front,end,.78),lerp(frontHeight,h,.224)],[end,frontHeight+.004]];
  const height = z => profile(shape,z);
  const roofEdge = z => {
    const rise = max(0,height(z)-baseY(z));
    return [width(z)*.906-rise*(van?.107:spec.crossover?.173:spec.estate?.246:spec.liftback?.286:.35),height(z)-min(rise*.36,.069),z];
  };
  const pillarThickness = sport ? .081 : .059;
  const headlining=finishes(0x343941,.72,.018,.028);
  const piping=finishes(0x48464a,.62,.12,.025);
  const sideAt = (z,t,offset=0) => {
    const [x,y] = roofEdge(z);
    return [lerp(width(z)*.904,x,t)+offset,lerp(baseY(z),y,t),z];
  };
  for (const s of [-1,1]) {
    const mirror = ([x,y,z]) => [s*x,y,z];
    // Continuous roof arc with two curved panes and painted A/C pillars.
    for (const [a,c,mat] of [[start,back,spec.delivery?paint:glass],[back,front,spec.hatch?graphite:paint],[front,end,glass]]) {
      const stations = shape.filter(([z])=>z>=a&&z<=c).map(([z])=>z);
      const strips = stations.map(z=>{
        const [w,y]=roofEdge(z), t=height(z);
        return [[0,t,z],[s*w*.39,t-.004,z],[s*w*.72,t-.015,z],
          [s*(w-pillarThickness),lerp(t,y,.48),z],[s*(w-.021),lerp(t,y,.69),z],[s*w,y,z]];
      });
      const centre=strips.map(r=>r.slice(0,4));
      if(mat===glass){
        const first=panes.uv.length;
        panes.grid(centre,a===front?windscreen:backlight,s<0);
        if(a===start)rearScreenEdges(panes.uv,first,centre);
        if(a===front){
          windscreenEdges(panes.uv,first,centre,end);
          // A padded, folded return follows the glass to its lower seal.
          // The inside of the pillar is wider than the painted outside.
          const lining=strips.map((r,i)=>{
            const [x,y,z]=r[3],t=i/(strips.length-1);
            const w=abs(x),outer=abs(r[5][0]);
            return [[s*w,y-.007,z-.006],[s*(w-.002),y-.021,z-.016],
              [s*(w+.009),y-.037,z-.037],[s*(outer-.029),r[5][1]-.041,z-.053],
              [s*(outer-.009),r[5][1]-.033-t*.023,z-.049],[s*outer,r[5][1]-.014,z-.023]];
          });
          b.grid(lining,headlining,s>0);
          b.line(lining.map(r=>r[1]),.004,black);
          b.line(lining.map(r=>r[2]),.0013,piping);
          b.line(lining.map(r=>r[4]),.005,black);
          const foot=lining.at(-1);
          b.grid([foot,foot.map(([x,y,z])=>[x-s*.024,y-.042,z-.063])],black,s>0);
          const cowl=centre.at(-1).map(([x,y,z])=>[x,y-.012,z-.016]);
          b.line(cowl,.013,black);
          b.line(cowl.map(([x,y,z])=>[x,y-.004,z-.018]),.005,graphite);
        }
      }
      else {
        b.grid(centre,mat,s<0);
        b.grid(centre.map(r=>r.map(([x,y,z])=>[x,y-.028,z])),black,s>0);
      }
      b.grid(strips.map(r=>r.slice(3)),paint,s<0);
      b.grid(strips.map(r=>r.slice(3)),black,s>0);
      if (mat === glass) {
        b.line(strips.map(r=>r[3]),.013,black);
        b.line(strips.map(r=>[r[3][0]-s*.013,r[3][1]+.002,r[3][2]]),.0055,smoked);
        b.line(strips[a===front ? 0 : strips.length-1].slice(0,4),.011,black);
      }
    }
    const post=[spec.door.rear-.05,spec.door.rear+.045];
    const pillars=type==='tuner'?[post]:[van?[-1.18,-1.08]:spec.crossover?[-1.163,-1.035]:spec.estate?[-1.114,-1.038]:[-1.092,-1.055],post];
    const sideStart = start+(van?.098:spec.crossover?.317:spec.estate?.185:sport?.318:.262);
    const sideEnd = end-(van?.202:.129);
    const zcuts = [start,sideStart,...pillars.flat(),sideEnd,end];
    for (let k=1;k<zcuts.length;k++) {
      const a=zcuts[k-1], c=zcuts[k];
      const opening=k===zcuts.length-2;
      const zs = [a,...shape.map(([z])=>z).filter(z=>a<z&&z<c),c];
      if(opening){zs.push(spec.door.front);zs.sort((a,b)=>a-b);}
      if((spec.hatch||spec.crossover||spec.liftback)&&k===2){
        for(let i=1;i<9;i++)zs.push(lerp(a,c,i/9));
        zs.sort((a,b)=>a-b);
      }
      const pane = zs.map(z=>[0,.068,.46,.93,1].map(t=>{
        // A deep, rising quarter panel on the three-door liftback.
        if((spec.hatch||spec.crossover||spec.liftback)&&k===2&&t>0){
          const kick=spec.crossover?.225:spec.liftback?.39:.447;
          t+=kick*(1-t)*max(0,(z+1.051)/(sideStart+1.051))**2;
        }
        const xcurv=.025*sin(t*PI);
        return mirror(sideAt(z,t,xcurv));
      }));
      if (k===1 || k===zcuts.length-1) {
        b.grid(pane,spec.crossover&&k===1?graphite:paint,s>0); b.grid(pane,black,s<0);
      }
      else if(spec.delivery&&k===2){
        b.grid(pane,paint,s>0);b.grid(pane,black,s<0);
        deliverySide(b,sideAt,s,plate,satin);
      }
      else if(opening) {
        const cut=zs.indexOf(spec.door.front);
        const window=pane.slice(0,cut+1), quarter=pane.slice(cut);
        const frame=rows=>{
          b.grid(rows.map(r=>r.slice(0,2)),black,s>0);
          b.grid(rows.map(r=>r.slice(3)),black,s>0);
          b.line(rows.map(r=>r[0]),.011,sport?satin:chrome);
          b.line(rows.map(r=>r[4]),.011,sport?black:chrome);
        };
        panes.hinged(s,()=>panes.grid(window.map(r=>r.slice(1,4)),doorGlass,s>0));
        panes.grid(quarter.map(r=>r.slice(1,4)),doorGlass,s>0);
        frame(quarter);
        b.hinged(s,()=>{
          frame(window);
          const [x,y,z]=window[0][0];
          b.line([[x,y-.028,z],...window[0]],.019,black);
          b.line([[x,y,z],mirror(sideAt(spec.door.rear,0)),
            [s*spec.W*.865,baseY(spec.door.rear)-.048,spec.door.rear]],.015,black);
          b.line(window.at(-1),.013,black);
          b.line(window.map(r=>r[3]),.008,rubber);
        });
      }
      else if(k===zcuts.length-4&&spec.door.back!==undefined){
        panes.hinged(2*s,()=>panes.grid(pane.map(r=>r.slice(1,4)),privacy,s>0));
        b.hinged(2*s,()=>{
          b.grid(pane.map(r=>r.slice(0,2)),black,s>0);
          b.grid(pane.map(r=>r.slice(3)),black,s>0);
          b.line(pane.map(r=>r[0]),.011,sport?satin:chrome);
          b.line(pane.map(r=>r[4]),.014,sport?black:chrome);
          b.line(pane[0],.017,black);
          b.line(pane.at(-1),.016,black);
        });
      }
      else {
        if(k%2===0) panes.grid(pane.map(r=>r.slice(1,4)),privacy,s>0);
        else { b.grid(pane,black,s<0); b.grid(pane.map(r=>r.slice(1,4)),smoked,s>0); }
        const kick=(spec.hatch||spec.crossover||spec.liftback)&&k===2;
        b.grid(pane.map(r=>r.slice(0,2)),kick?paint:black,s>0);
        if(kick)b.grid(pane.map(r=>r.slice(0,2)),black,s<0);
        b.grid(pane.map(r=>r.slice(3)),black,s>0);
        b.line(pane.map(r=>r[kick?1:0]),.011,sport?satin:chrome);
        b.line(pane.map(r=>r[4]),.011,sport?black:chrome);
      }
    }
    // Side mirrors with supports, indicator strips and rear-facing glass.
    const z = van ? 1.46 : .814, y = baseY(z)+.104, x = W+.047;
    const mirrorStart=b.indices.length,mirrorTag=b.parts.length;
    b.line([[s*(W-.119),y-.071,z+.03],[s*x,y,z]],.029,black);
    // Tapered body-colour shell, black gasket, curved glass and LED repeater.
    const pod=(a,radius,d)=>{
      const curve=t=>Math.sign(t)*abs(t)**.72;
      const u=curve(cos(a)),v=curve(sin(a));
      return [s*(x+.131*u*radius),y+(.063*v+.009*u)*radius,z+.027*u*radius+d];
    };
    const band=(scale,d)=>Array.from({length:21},(_,i)=>pod(PI*i/10,scale,d));
    const profile=[band(0,.106),band(.42,.098),band(.75,.079),band(.93,.049),
      band(1,.017),band(1,-.023),band(.94,-.054),band(.83,-.055),band(.78,-.047),band(.01,-.049)];
    b.grid(profile.slice(0,5),sport?graphite:paint,s<0);
    b.grid(profile.slice(4,9),black,s<0);
    b.grid([profile[8],band(.493,-.051),band(.017,-.056)],mirrorGlass,s<0);
    b.line([pod(-.11,.354,.102),pod(-.12,.73,.082),pod(-.13,.938,.052),
      pod(-.147,1,.019),pod(-.153,1,-.021)],.005,brushed);
    for(let i=mirrorTag+3;i<b.parts.length;i+=4)b.parts[i]=-3;
    if(z<spec.door.front)b.panels.push({side:s,start:mirrorStart,end:b.indices.length});
  }
  // Sprung wiper arms and silicone blades. Follow the double curvature
  // of the windscreen rather than bridging the glass with a straight bar.
  const onScreen=(x,z,clearance)=>{
    const half=roofEdge(z)[0];
    return [x,height(z)-.039*(x/half)**2+clearance,z];
  };
  for(const s of [-1,1]) {
    const pivot=s>0?.638:-.036;
    const z=end-(s>0?.117:.104);
    const arm=finishes(0x13191e,.57,.11,.1,s>0?-1:-2);
    const blade=finishes(0x070b0d,.64,.07,.1,s>0?-1:-2);
    const joint=finishes(0x252f39,.38,.53,.2,s>0?-1:-2);
    const line=(t,above)=>onScreen(pivot-.378+t*.296,z+t*.023-t*t*.013,above);
    b.line([-1,-.69,-.33,0,.33,.69,1].map(t=>line(t,.012)),.007,blade);
    b.line([-.83,-.49,-.24,0,.26,.57,.83].map(t=>line(t,.021)),.0053,arm);
    b.line([onScreen(pivot,end-.025,.02),line(.405,.022),line(0,.025)],.009,arm);
    b.line([line(-.074,.024),line(.071,.024)],.012,joint);
    b.line([line(-.62,.013),line(-.43,.021),line(-.067,.025),line(.31,.021),line(.56,.013)],.0037,arm);
    b.box(...line(0,.022),.032,.011,.017,joint);
    b.box(...onScreen(pivot,end-.022,.017),.052,.024,.039,black);
  }
  // Roof antenna and the low strip inside the rear glass.
  if (!van&&!spec.longRoof&&!spec.liftback) {
    const fin = [[-.106,.004],[-.074,.063],[-.052,.078],[.063,.015],[.113,.003]];
    const antenna = x=>fin.map(([dz,y])=>[x,h+y-.006,back+.218+dz]);
    b.grid([antenna(-.021),antenna(.021)],paint,true);
    for(const s of [-1,1]) {
      b.grid([antenna(s*.034).map(([x,y,z])=>[x,h-.018,z]),antenna(s*.021)],paint,s<0);
    }
    const z=lerp(start,back,.117);
    const y=height(z);
    // Shrouded high mount on the parcel shelf, inside the back glass.
    b.box(0,y-.024,z+.015,.469,.036,.093,black,-.38);
    b.box(0,y-.012,z-.009,.423,.017,.025,stop,-.38);
  }
}

// Carrier, reinforcement, hoses and inner boot opening. The fins and
// brackets sit below the intact lid and become visible when it buckles.
// These sections are part of the existing opaque shell, including its LOD.
function engineBay(b,{L,W,van,top,width}){
  b.section(panel.core);
  const front=L-.197,cap=top(front)-.072,low=cap-.194;
  const blackSteel=finishes(0x182029,.49,.57,.15);
  const pressed=finishes(0x48505a,.42,.64,.15);
  const zinc=finishes(0x737573,.34,.7,.16);
  // An opaque boot channel is exposed where the tailgate lifts off
  // its weatherstrip, especially on a corner strike.
  if(!van)for(const s of [-1,1]){
    const seam=[.01,.078,.129,.266,.41].map(d=>{
      const z=d-L,h=top(z),w=width(z);
      return [[s*w*.84,h-.042,z],[s*w*.739,h-.066,z],
        [s*w*.642,h-.074,z],[s*w*.61,h-.24,z]];
    });
    b.grid(seam,blackSteel,s>0);
    b.grid(seam,blackSteel,s<0);
  }
  // Turn the wing returns down and in behind the headlamps. The pressed
  // inner wings occlude the road and arch through the popped hood gap.
  for(const s of [-1,1]){
    const wing=[.022,.076,.158,.23,.365,.508,.677].map(d=>{
      const z=L-d,w=width(z),h=top(z);
      return [[s*w*.836,h-.036,z],[s*w*.764,h-.042,z],
        [s*w*.736,h-.079,z],[s*w*.644,h-.093,z],[s*w*.638,.44,z]];
    });
    b.grid(wing,blackSteel,s>0);
    b.grid(wing,blackSteel,s<0);
    b.line(wing.map(r=>r[1]),.008,rubber);
  }
  // A folded impact beam sits ahead of the lower condenser. Corrosion
  // and the heat exchanger's fine cores are shaded on these actual surfaces.
  b.section(panel.radiator);
  const course=(y,depth,w)=>Array.from({length:17},(_,i)=>[(i-8)*w/8,y,L-depth]);
  const levels=[.152,.251,.336,.399,.507,.579,van?.778:.684];
  b.grid(levels.map(y=>course(y,.154,.699)),gap,true);
  b.grid(levels.slice(1,6).map(y=>course(y,.121,.558)),pressed,true);
  b.section(panel.core);
  b.grid([[.319,.092],[.331,.065],[.347,.067],[.369,.085],[.391,.068],[.412,.068],[.424,.1]]
    .map(([y,d])=>course(y,d,.607)),blackSteel,true);
  for(const s of [-1,1]){
    b.box(s*.406,.361,L-.076,.032,.259,.027,pressed);
    b.box(s*.406,.387,L-.051,.044,.036,.025,graphite);
    b.box(s*.406,.387,L-.036,.016,.013,.009,zinc);
    b.line([[s*.464,.498,L-.085],[s*.391,.45,L-.064],[s*.327,.423,L-.049],
      [s*.212,.413,L-.051],[s*.124,.475,L-.093]],.008,rubber);
  }
  b.box(0,cap-.146,front-.175,1.24,.214,.367,black);
  b.box(0,cap-.119,front-.011,1.117,.18,.038,gap);
  // A recessed row of cooling fins, with straps over the core.
  for(let k=0;k<11;k++)b.box(0,low+.014*k,front+.013,1.052,.005,.009,blackSteel);
  for(const s of [-1,1]){
    b.box(s*.553,cap-.099,front,.062,.2,.06,graphite);
    b.box(s*.364,cap-.12,front+.024,.024,.171,.019,pressed);
    b.box(s*.617,cap-.062,front-.155,.097,.103,.35,blackSteel,.074);
    b.box(s*.438,cap-.032,front-.223,.198,.079,.238,graphite);
    for(let k=0;k<5;k++)b.box(s*.443,cap+.011,front-.152-.035*k,.177,.011,.017,blackSteel);
    for(const x of [.29,.486]){
      b.box(s*x,cap-.015,front+.009,.048,.041,.083,satin);
      b.box(s*x,cap+.009,front+.008,.014,.006,.018,zinc);
    }
    b.line([[s*.596,cap-.098,front-.011],[s*.537,cap-.012,front-.064],
      [s*.356,cap+.009,front-.12],[s*.311,cap+.019,front-.232]],.023,rubber);
    b.line([[s*.473,cap-.002,front-.084],[s*.456,cap,front-.089]],.026,pressed);
  }
  b.box(0,cap-.025,front-.013,1.09,.041,.048,graphite);
  b.box(0,cap-.009,front-.034,.209,.067,.073,blackSteel);
  b.box(0,cap+.016,front-.001,.08,.023,.026,pressed);
  b.box(0,cap-.025,front-.214,.526,.105,.269,carbon);
  for(let i=-3;i<=3;i++)b.box(i*.064,cap+.032,front-.232,.036,.012,.182,blackSteel);
  b.box(.212,cap+.044,front-.162,.078,.014,.037,ochre);
  if(!van){
    const back=-L+.159,h=top(back)-.061;
    b.box(0,h-.159,back+.131,1.425,.244,.405,gap);
    b.box(0,h-.029,back+.003,1.33,.036,.047,graphite);
    b.box(0,h-.004,back+.006,1.303,.016,.014,rubber);
    b.box(0,h-.017,back-.022,.139,.055,.018,brushed);
    for(const s of [-1,1]){
      b.box(s*.641,h-.077,back+.159,.089,.105,.32,blackSteel);
      b.line([[s*.613,h-.048,back+.018],[s*.626,h+.003,back+.222],
        [s*.571,h-.016,back+.378]],.018,rubber);
    }
  }
  b.section(panel.frame);
}

function details(b,spec,panes) {
  const { type,van,sport,L,W,sill,width,top,roof } = spec;
  const hero = type==='hero', tuned = type==='tuner';
  spec.emitters=[];
  const {crossover,liftback,hatch}=spec;
  const outlineBack=()=>crossover?[[.55,.465],[.766,.49],[.803,.826],[.516,.799]]:
    hatch?[[.328,.602],[.768,.609],[.79,.796],[.345,.783]]:
    liftback?[[.282,.67],[.79,.66],[.804,.785],[.282,.781]]:[[.321,.623],[.748,.64],[.825,.768],[.298,.747]];
  // A sign of +1 is the front bumper, -1 is the rear.
  function decal(sign,x,y,z,w,h,mat,region) {
    // Subdivide the printed face along with its mounting bracket. A single
    // quad would cut through the backing when the bumper bends.
    const rows=Array.from({length:5},(_,i)=>Array.from({length:15},(_,j)=>
      [x+sign*w*(j/14-.5),y+h*(i/4-.5),z]));
    b.grid(rows,mat,true,region);
  }
  function fascia(sign, corners, depth, mat) {
    const z = sign*(L+depth);
    const [[x1,y1],[x2,y2],[x3,y3],[x4,y4]] = corners;
    const n=abs(x2-x1)>.84?10:3;
    const row = (a,b,c,d)=>Array.from({length:n+1},(_,i)=>[lerp(a,c,i/n),lerp(b,d,i/n),z]);
    b.grid([row(x1,y1,x2,y2),row(x4,y4,x3,y3)],mat,sign>0);
  }
  b.section(panel.grille);
  // A graphite grille surround, nested intakes and body-coloured splitter.
  const signature=fleetNose(spec);
  const {g,base:bottom,top:grilleH,h,corners:front,path:day,bulbs}=signature;
  for (const [d,mat,pad] of [[.009,sport?satin:chrome,.022],[.012,gap,0]]) {
    fascia(1,[[-g*.83-pad,bottom-pad],[g*.83+pad,bottom-pad],
      [g+pad,grilleH+pad],[-g-pad,grilleH+pad]],d,mat);
  }
  b.section(panel.slat);
  if(crossover){
    // Staggered dark blocks over a deeply recessed mouth.
    for(let k=-5;k<=5;k++)for(let j=0;j<3;j++){
      const x=k*.094+(j===1?.032:0),y=.315+j*.095;
      b.box(x,y,L+.021,.074,.061,.016,graphite);
      b.box(x,y+.024,L+.032,.064,.007,.006,brushed);
    }
  }else if(liftback){
    b.box(0,.306,L+.021,.802,.01,.012,graphite);
    b.box(0,.657,L+.018,.696,.051,.019,smoked);
    b.box(0,.674,L+.033,.694,.012,.008,led);
  }else if(spec.estate){
    // Strong shoulder spanning both pockets. Bright leading bevels on
    // a recessed matrix of short vanes catch the sky, not the road.
    for(let i=-7;i<=7;i++){
      const x=i*.051;
      b.box(x,.508,L+.018,.019,.256,.012,graphite);
      b.box(x+.004,.507,L+.027,.005,.252,.005,brushed);
    }
    b.box(0,.655,L+.022,.861,.017,.017,chrome);
    b.box(0,.546,L+.028,.184,.058,.013,satin);
    decal(1,0,.544,L+.04,.154,.028,plate,badgeRect(type));
    fascia(1,[[-.626,.213],[.626,.213],[.581,.306],[-.581,.306]],.019,black);
    b.box(0,.234,L+.022,1.21,.015,.013,brushed);
  }else if(van){
    for(let k=0;k<4;k++){
      const y=.437+k*.091;
      b.box(0,y,L+.018,.703+k*.031,.039,.013,graphite);
      b.box(0,y+.01,L+.029,.703+k*.031,.009,.012,brushed);
    }
    fascia(1,[[-.74,.253],[.74,.253],[.78,.424],[-.78,.424]],.012,graphite);
    b.box(0,.347,L+.021,1.081,.071,.013,black);
    b.box(0,.768,L+.031,.793,.017,.016,brushed);
  }else if(hatch){
    for(let i=0;i<4;i++){
      const w=lerp(.477,.551,i/3);
      b.box(0,.266+i*.071,L+.021,w*1.916,.027,.012,black);
      b.box(0,.275+i*.071,L+.028,w*1.911,.004,.006,brushed);
    }
    b.box(0,.248,L+.034,.909,.015,.012,reflector);
  }else if(spec.cab){
    for(let i=-8;i<=8;i++)b.box(i*.038,(bottom+grilleH)/2,L+.016,.009,grilleH-bottom-.005,.014,chrome);
  }else for(let i=1;i<7;i++) {
    const w=lerp(g*.83,g,i/7);
    b.box(0,lerp(bottom,grilleH,i/7),L+.014,w*1.934,.012,.008,satin);
  }
  for (const s of [-1,1]) {
    b.section(panel.trim);
    const intake = van?[[.584,.459],[.773,.459],[.772,.607],[.584,.607]]:
      spec.estate?[[.532,.257],[.782,.267],[.749,.456],[.65,.432]]:
      spec.cab?[[.491,.273],[.776,.273],[.76,.467],[.563,.404]]:
      crossover?[[.583,bottom],[.781,bottom+.012],[.783,.552],[.666,.552]]:
      liftback?[[.634,.306],[.77,.322],[.78,.532],[.733,.528]]:[[.571,bottom],[.771,bottom+.009],[.787,.468],[.639,.455]];
    const orient = points => s>0 ? points : points.map(([x,y])=>[-x,y]).reverse();
    fascia(1,orient(intake),.012,black);
    if(spec.estate||van||spec.cab){
      const y=van?.512:spec.estate?.317:.338;
      b.box(s*.683,y,L+.028,van?.132:.145,.045,.018,optic);
      b.box(s*.683,y+.013,L+.042,.123,.009,.008,van?brushed:led);
      if(spec.estate)b.line([[s*.553,.315,L+.029],[s*.658,.454,L+.026],[s*.764,.479,L+.024]],.011,brushed);
      if(spec.cab)b.line([[s*.514,.279,L+.024],[s*.752,.279,L+.024],[s*.764,.453,L+.024]],.009,chrome);
    }else if(crossover||liftback){
      const x=crossover?.744:.762;
      b.line([[s*x,.351,L+.028],[s*x,.515,L+.028],[s*(x-.025),.539,L+.028]],crossover?.014:.006,crossover?led:satin);
      b.line([[s*(x-.039),.351,L+.025],[s*(x-.039),.501,L+.025]],.008,brushed);
    }else for(let i=0;i<3;i++)b.box(s*(.694+.008*i),bottom+.043+i*.057,L+.019,.134-.016*i,.012,.014,satin);
    if (sport) {
      b.line([[s*.315,.708,L+.006],[s*.796,.709,L+.009],
        [s*.838,.538,L+.012],[s*.724,.499,L+.009]],.005,black);
      b.line([[s*.586,bottom-.018,L+.026],[s*.795,bottom-.02,L+.029],
        [s*.836,.491,L+.009]],.012,satin);
    }
    b.section(panel.lamp);
    panes.section(panel.lamp);
    fascia(1,orient(front),.019,smoked);
    const guide=(points,r,material,depth,end=-1)=>
      b.line(points.map(([x,y])=>[s*x,y,end*(L+depth)]),r,material);
    if(van){
      guide([[.691,h-.029],[.746,h-.029]],.024,ochre,.035,1);
      guide([[.487,h-.08],[.662,h-.08]],.009,brushed,.042,1);
    }
    if(spec.estate)guide([[.608,h-.019],[.677,h-.013]],.009,prism,.042,1);
    guide(day,.017,graphite,.031,1);
    guide(day,.0095,led,.043,1);
    // Recessed, concentric projector bowls. Thin glass over the entire
    // aperture catches long building highlights without washing out the dark gaps.
    b.section(panel.bowl);
    for(let i=0;i<bulbs.length;i++){
      const [centre,y]=bulbs[i],x=s*centre;
      const ring=(w,r,d)=>Array.from({length:15},(_,k)=>{
        const a=k*PI/7;
        return [x+w*cos(a),y+r*sin(a),L+d];
      });
      b.grid([ring(.049,.033,.026),ring(.042,.031,.04),ring(.039,.027,.043)],brushed,true);
      b.grid([ring(.039,.027,.043),ring(.034,.022,.029),ring(.018,.014,.031)],optic,true);
      b.grid([ring(.032,.022,.041),ring(.028,.019,.044)],prism,true);
      if(i===1){
        const start=b.pos.length/3;
        spec.emitters[s>0?0:1]=[start,start+lensBulb.attributes.position.count-1];
      }
      b.primitive(lensBulb,new V(x,y,L+.039),new V(.023,.014,.016),projector,rotation.identity());
      b.box(x,y+.03,L+.039,.066,.003,.008,chrome);
    }
    b.section(panel.lamp);
    for(const rear of [false,true]){
      const corners=orient(rear?outlineBack():front);
      const row=(q,r)=>Array.from({length:9},(_,k)=>{
        const t=k/8;
        return [lerp(q[0],r[0],t),lerp(q[1],r[1],t),(rear?-1:1)*(L+(rear?.069:.059)+.004*sin(PI*t))];
      });
      const bottom=row(corners[0],corners[1]),top=row(corners[3],corners[2]);
      if(hero&&rear){
        // A folded optic. Rounded upper and lower returns can pick up the
        // skyline even when the central lens faces directly down the road.
        const arc=(t,inset)=>bottom.map(([x,y,z],i)=>[
          lerp(x,top[i][0],t),lerp(y,top[i][1],t),z+inset]);
        panes.grid([arc(0,.019),arc(.055,.005),arc(.166,.001),arc(.69,0),
          arc(.887,.003),arc(.975,.009),arc(1,.025)],lensCap);
      }else panes.grid([bottom,top],lensCap,!rear);
    }
    // A smoked housing with a curved inner reflector and individual
    // light pipes. Their stepped profile remains readable from the chase camera.
    const outline=outlineBack();
    fascia(-1,orient(outline),.025,smoked);
    if(crossover){
      // Twin, deep U-shaped light guides moulded into a tall outer housing.
      for(const x of [.605,.714]){
        const u=[[x-.042,.782],[x-.041,.578],[x-.027,.548],[x+.021,.548],[x+.036,.568],[x+.042,.782]];
        guide(u,.028,darkRed,.036);
        guide(u,.013,lamp,.051);
        guide([[x,.762],[x,.607]],.017,stop,.051);
        guide([[x-.032,.522],[x+.032,.522]],.009,reverse,.048);
      }
      guide([[.54,.791],[.756,.805],[.781,.787],[.787,.733]],.012,lamp,.047);
    }else if(liftback){
      for(let i=0;i<12;i++){
        const x=.327+i*.039;
        b.box(s*x,.747,-L-.044,.031,.027,.015,lamp);
        b.box(s*x,.711,-L-.037,.031,.018,.014,i<8?stop:reverse);
      }
      guide([[.317,.774],[.694,.774],[.784,.762],[.795,.709]],.006,jewel,.049);
    }else if(hatch){
      // Round reflectors make this three-door legible at night in traffic.
      for(const x of [.452,.665]){
        const ring=(r,d)=>Array.from({length:17},(_,i)=>[s*(x+r*cos(i*PI/8)),.699+r*sin(i*PI/8),-L-d]);
        b.grid([ring(.092,.029),ring(.081,.048),ring(.05,.053),ring(.023,.034)],darkRed,s<0);
        b.line(ring(.069,.055),.011,lamp);
        b.line(ring(.044,.048),.01,stop);
        b.line(ring(.024,.046),.009,x<.5?reverse:stop);
      }
    }else{
      fascia(-1,orient([[.341,.64],[.739,.651],[.797,.752],[.312,.737]]),.032,darkRed);
      const upper=[[.304,.72],[.418,.724],[.54,.734],[.683,.744],[.776,.743],[.799,.735]];
      const blade=[[.799,.735],[.754,.675],[.728,.66],[.641,.658],[.553,.655]];
      guide(upper,.017,darkRed,.044);
      guide(upper,.011,lamp,.053);
      // The van's flatter rear panel has less recess at the inner lens.
      guide(upper.map(([x,y])=>[x,y+.004]),.0038,jewel,van||hero?.059:.061);
      guide(blade,.0115,lamp,.052);
      guide([[.311,.624],[.556,.63],[.747,.636],[.814,.742]],.005,graphite,.026);
      if(hero){
        // Reflector cups extend back to the dark carrier between LEDs.
        guide([[.311,.64],[.442,.643],[.54,.649],[.59,.655]],.005,smoked,.045);
        guide([[.312,.69],[.523,.698],[.591,.701]],.019,darkRed,.039);
        guide([[.33,.653],[.327,.698],[.326,.714]],.005,brushed,.043);
        for(let i=0;i<8;i++){
          const x=.6+i*.017;
          guide([[x,.687],[x+.003,.706]],.004,optic,.044);
        }
      }
      // Segmented optical prisms behind a clear reverse strip.
      const count=sport?10:6;
      for(let i=0;i<count;i++){
        const f=i/(count-1),x=.354+f*.222;
        const t=.653+f*.016;
        guide([[x,t],[x+.013,.706+f*.006]],.0085,stop,.043);
        guide([[x+.003,.705+f*.006],[x+.013,.708+f*.006]],.0036,lamp,.047);
      }
      guide([[.588,.696],[.657,.701],[.732,.705]],.011,graphite,.045);
      guide([[.591,.698],[.657,.703],[.729,.707]],.0068,reverse,.052);
    }
    if (sport) {
      for (const z of [-spec.axle,spec.axle]) {
        b.box(s*(W-.034),spec.radius+.003,z-.152,.028,.162,.064,caliper,-.015);
        b.box(s*(W-.018),spec.radius+.025,z-.168,.006,.077,.009,chrome,-.014);
      }
    }
    // Wraparound side markers recessed into each rear quarter.
    for(const end of [-1,1]) {
      const y = end<0?.714:h-.006;
      const outer = [0,.045,.11,.21,.303].map((d,i)=>{
        const z=end*(L-d);
        return [s*(width(z)-.008),y+i*.008,z];
      });
      outer.unshift(end<0?[s*.784,.726,-L-.047]:[s*.75,h+.015,L+.037]);
      b.line(outer,.024,end<0?darkRed:black);
      b.line(outer.map(([x,v,z])=>[x+s*.015,v+.009,z+end*.006]),.009,end<0?lamp:led);
    }
  }
  b.section(panel.splitter);
  // The outer chin clips bridge the moving lip to the valance. Their
  // height leaves the broken lower pieces attached even at maximum droop.
  for(const s of [-1,1]){
    const tabs=[.248,.381,.598,.661,.721,.777].map(x=>{
      const z=L-.024-.108*(x-.24);
      return [[s*x,sill+.021,z],[s*x,sill+.056,z+.003],[s*x,sill+.14,z-.014]];
    });
    b.grid(tabs,graphite,s<0);
    b.grid(tabs,graphite,s>0);
  }
  b.box(0,sill+.028,L-.009,1.61,.048,.114,black);
  b.box(0,sill+.027,L+.052,1.52,.014,.014,hero?cyan:satin);
  b.section(panel.frame);
  if (sport&&!hatch) {
    fascia(1,[[-.275,.572],[.275,.572],[.326,.671],[-.326,.671]],.012,black);
    b.box(0,.647,L+.021,.577,.008,.012,satin);
    decal(1,0,.613,L+.025,.206,.034,plate,badgeRect(type));
  }
  b.section(panel.lamp);
  // Rear light bridge, polished lower deck and recessed plate pocket.
  if(crossover||liftback){
    if(liftback){
      fascia(-1,[[-.324,.668],[.324,.668],[.323,.781],[-.323,.781]],.024,smoked);
      for(let i=-7;i<=7;i++)b.box(i*.039,.747,-L-.044,.031,.027,.015,lamp);
    }
    const y=crossover?.739:.631;
    b.box(0,y,-L-.024,.364,.052,.019,graphite);
    decal(-1,0,y,-L-.036,.342,.041,plate,crossover?[505,482,240,26]:[762,482,240,26]);
    if(crossover)b.box(0,.811,-L-.027,.831,.018,.025,brushed);
  }else{
    fascia(-1,[[-.316,.635],[.316,.635],[.343,.746],[-.343,.746]],.021,smoked);
    b.box(0,.72,-L-.041,.619,.023,.013,sport?darkRed:graphite);
    b.box(0,.719,-L-.051,.619,.011,.008,sport&&!hatch?lamp:brushed);
    if(hero)deckBadge(b,L);
    else decal(-1,0,.677,-L-.032,.311,.04,plate,badgeRect(type));
  }
  b.section(panel.frame);
  fascia(-1,[[-.345,.405],[.345,.405],[.305,.597],[-.305,.597]],.013,graphite);
  fascia(-1,[[-.317,.411],[.317,.411],[.294,.59],[-.294,.59]],.018,black);
  for (const s of [-1,1]) {
    b.line([[s*.325,.625,-L-.007],[s*.343,.565,-L-.009],
      [s*.404,.433,-L-.012],[s*.446,.407,-L-.012],[s*.637,.391,-L-.014]],.004,graphite);
    // Recessed plate illuminator with a dark weather seal and an
    // aluminium lip. The warm lens sits under the lip, facing down.
    b.box(s*.156,.58,-L-.036,.079,.019,.023,black);
    b.box(s*.156,.583,-L-.046,.079,.006,.009,graphite);
    b.box(s*.156,.574,-L-.046,.056,.006,.011,plate);
    if(sport){
      // Fold the outer edge of each intake back into the rear quarter.
      // The stepped lip and recessed louvres break up the wide rear face.
      const inset=(dx,dy,d)=>[
        [s*(.557+dx),.411+dy,-L-d],[s*(.718-dx),.416+dy,-L-d],
        [s*(.765-dx),.449+dy,-L-d],[s*(.783-dx),.562-dy,-L-d],
        [s*(.695+dx),.519-dy,-L-d],[s*(.557+dx),.411+dy,-L-d]
      ];
      b.grid([inset(0,0,.005),inset(.007,.006,.021),inset(.017,.013,.017)],graphite,s<0);
      const holes=inset(.017,.013,.014);
      b.grid([holes,holes.map(()=>[s*.699,.461,-L-.014])],gap,s<0);
      for(let i=0;i<3;i++){
        const x=.625+i*.032,y=.433+i*.029;
        b.line([[s*x,y,-L-.019],[s*.741,y+.009,-L-.022]],.005,satin);
      }
    }
    // Flush bumper sonar discs and polished trim below the bumper crease.
    for(const x of [.412,.68]) {
      rotation.identity();
      b.primitive(lensBulb,new V(s*x,.412,-L-.004),new V(.014,.014,.003),graphite,rotation);
    }
    b.line([[s*.337,.398,-L-.007],[s*.52,.392,-L-.012],[s*.759,.387,-L-.011]],.0045,satin);
    if (sport) {
      b.line([[s*.805,.745,-L-.017],[s*.79,.838,-L-.01],[s*.724,.898,-L+.048],
        [s*.688,.932,-L+.176],[s*.646,.948,-L+.419]],.005,black);
    }
  }
  b.section(panel.plate);
  for(const end of [-1,1]) {
    const y=end<0?.494:van?.483:.397;
    b.primitive(plateMount,new V(0,y,end*(L+.041)),new V(.548,.136,.022),black,rotation.identity());
    decal(end,0,y,end*(L+.058),.516,.111,plate,spec.registration);
    if(end<0)for(const s of [-1,1]){
      b.box(s*.222,y+.043,end*(L+.06),.012,.011,.003,brushed);
      b.box(s*.222,y+.043,end*(L+.062),.007,.003,.002,graphite);
    }
  }
  b.section(panel.splitter);
  // Rear diffuser and twin rolled tailpipes.
  fascia(-1,[[-.79,sill],[.79,sill],[.688,sill+.18],[-.688,sill+.18]],.019,carbon);
  for (const sign of [-1,1]) {
    const line=(points,r,d,mat)=>b.line(points.map(([x,h])=>[sign*x,h+sill,-L-d]),r,mat);
    line([[.566,.208],[.677,.213],[.745,.227],[.772,.254]],.024,.021,black);
    line([[.568,.207],[.677,.213],[.744,.227],[.769,.251]],.013,.039,reflector);
    if(!sport)line([[.435,.165],[.504,.153],[.697,.155],[.788,.099]],.014,.035,graphite);
  }
  // The metallic exhausts are rigid tubes and stay circular where they pass
  // through the curved rear valance. A dark inner sleeve gives them real depth.
  b.section(panel.pipe);
  b.pipesStart=b.pos.length;
  for (const sign of [-1,1]) {
    if (crossover||liftback||van&&sign>0)continue;
    if(sport)exhaustPod(b,sign,L,sill+.085);
    for (let i=0;i<(sport?2:1);i++) {
      const x=sign*(.506+i*.113), y=sill+.084;
      const hoop = (radius,z) => Array.from({length:21},(_,k)=>
        [x+cos(k*PI/10)*radius*1.04,y+sin(k*PI/10)*radius,z-.12*sin(k*PI/10)*radius]);
      const z = -L-.045+.032*i;
      // A heat-darkened inner barrel returns behind the rolled edge.
      if(sport)b.grid([hoop(.058,z+.108),hoop(.056,z+.028),hoop(.055,z+.012)],black);
      b.grid([hoop(.054,z+.114),hoop(.053,z+.008),hoop(.052,z+.002)],graphite);
      b.grid([hoop(.052,z+.002),hoop(.051,z),hoop(.048,z),hoop(.047,z+.002)],brushed);
      b.grid([hoop(.047,z+.002),hoop(.046,z+.022),hoop(.041,z+.034),hoop(0,z+.035)],gap);
    }
  }
  b.pipesEnd=b.pos.length;
  b.section(panel.splitter);
  if (sport) {
    // Sculpted black diffuser with restrained ribs and a woven sill.
    const arch=(lift,d,w)=>Array.from({length:15},(_,i)=>{
      const t=i/7-1;
      return [t*w,sill+lift-.033*t*t,-L-d];
    });
    b.grid([arch(.024,.021,.467),arch(.033,.061,.441),arch(.131,.058,.394),
      arch(.151,.05,.401),arch(.165,.025,.429)],carbon);
    b.line(arch(.157,.047,.427),.006,carbon);
    b.grid([arch(.135,.059,.396),arch(.142,.057,.398)],satin);
    // The horizontal lip returns underneath. The middle stays behind the
    // tip surrounds, leaving a narrow air gap at each side.
    b.grid([arch(.029,.061,.441),arch(.012,.055,.452),arch(.017,-.06,.438)],black,true);
    for (const sign of [-1,1]) for(const x of [.094,.236,.369]){
      const fin=d=>[[sign*x+d,sill+.011,-L+.034],[sign*x+d,sill+.025,-L-.071],
        [sign*x+d,sill+.077,-L-.074],[sign*x*.96+d,sill+.131,-L-.061]];
      const left=fin(-.009),right=fin(.009);
      b.grid([left,right],graphite);
      for(const face of [left,right])b.grid([face,face.map(([u,v])=>[u,v,-L+.038])],black,face===left);
    }
    b.section(panel.lid);
    // Boot lip for the hero, adjustable wing with endplates for the tuner.
    const z = -L+.166;
    if (tuned&&!spec.hatch) {
      for(const s of [-1,1]) {
        b.box(s*.524,1.011,z,.047,.152,.076,graphite,.18);
        b.box(s*.819,1.09,z,.019,.094,.252,carbon,.136);
      }
      b.box(0,1.082,z,1.642,.033,.231,carbon,.165);
      b.box(0,1.097,z-.113,1.625,.011,.018,paint);
    } else if(!spec.hatch) {
      const arc=(y,d,w)=>Array.from({length:15},(_,i)=>{
        const t=(i-7)/7;
        return [t*w,top(z)+y-.019*t*t,z+d+.082*t*t];
      });
      b.grid([arc(-.014,-.028,.777),arc(.021,-.066,.766),arc(.032,-.061,.764),
        arc(.029,-.041,.759),arc(.004,.071,.724),arc(-.014,.079,.714)],carbon);
      b.line(arc(.031,-.059,.764),.003,satin);
    }
  }
  b.section(panel.frame);
  if (van) {
    for(const s of [-1,1]) {
      if(!spec.delivery)b.box(s*.653,roof+.011,-.246,.045,.066,2.757,satin);
      b.box(s*(W-.011),.709,-1.364,.027,.029,1.539,black);
      b.box(s*.777,.682,-L-.021,.07,.373,.051,darkRed);
      b.box(s*.777,.734,-L-.052,.041,.211,.022,lamp);
    }
    b.box(0,roof-.043,-L+.113,1.504,.066,.122,black);
    b.box(0,roof-.059,-L+.043,.574,.02,.02,stop);
    b.box(0,.881,-L-.009,.009,.194,.009,black);
    if(spec.delivery)return;
    b.primitive(lensBulb,new V(.021,1.046,-L+.027),new V(.038,.034,.022),graphite,rotation.identity());
    b.line([[.021,1.046,-L+.017],[.143,1.082,-L+.013],[.312,1.102,-L+.029]],.013,black);
    b.line([[.073,1.091,-L+.028],[.329,1.099,-L+.031],[.593,1.128,-L+.041]],.009,black);
    for(let k=0;k<9;k++){
      const height=1.15+.073*k,depth=-L+.035+(height-.939)*.162;
      b.line([[-.659,height,depth+.037],[0,height,depth],[.659,height,depth+.037]],.0016,satin);
    }
  }
}

function service(b,spec) {
  const { type,W,width,roof,top } = spec;
  if (type!=='taxi' && type!=='police') return;
  const patrol = type==='police';
  // Slightly domed, radiused polycarbonate housings on low rubber mounts.
  const housing=(x,y,w,h,d,mat,taper=.96)=>{
    const arc=(dy,scale)=>Array.from({length:25},(_,i)=>{
      const a=i*PI/12;
      const curve=t=>Math.sign(t)*abs(t)**.412;
      return [x+curve(sin(a))*w*.5*scale,y+dy*h,-.219+curve(cos(a))*d*.5*scale];
    });
    b.grid([arc(0,.93),arc(.14,1),arc(.78,taper),arc(.94,taper*.94),arc(.99,taper*.8),arc(1,0)],mat,true);
  };
  if (patrol) {
    housing(0,roof+.035,1.157,.033,.307,graphite);
    housing(0,roof+.066,.492,.086,.291,plate);
    for(const s of [-1,1]) {
      const mat=s<0?strobeBlue:strobeRed;
      b.box(s*.418,roof+.013,-.219,.106,.067,.228,black);
      housing(s*.387,roof+.062,.354,.083,.294,mat);
      for(const end of [-1,1])for(let i=0;i<5;i++){
        b.box(s*(.263+.052*i),roof+.104,-.219+end*.146,.038,.046,.014,mat);
        b.box(s*(.281+.052*i),roof+.104,-.219+end*.151,.004,.058,.009,graphite);
      }
      b.box(s*.212,.492,spec.L+.032,.146,.037,.028,mat);
      b.box(s*.407,.84,-spec.L+.108,.196,.04,.024,mat);
    }
    housing(0,roof+.142,1.119,.016,.29,graphite);
    b.box(0,roof+.107,-.37,.315,.036,.009,smoked);
    b.box(0,roof+.107,-.069,.315,.036,.009,smoked);
  } else {
    housing(0,roof-.006,.577,.051,.276,black);
    housing(0,roof+.036,spec.cab?.465:.533,spec.cab?.132:.158,.238,taxiLamp,.84);
    if(spec.cab)return cabLight(b,roof,taxiLamp);
    for(const s of [-1,1]) {
      b.grid([0,1].map(t=>[[-s*.19,roof+.058+t*.103,-.219+s*(.119-.014*t)],
        [s*.19,roof+.058+t*.103,-.219+s*(.119-.014*t)]]),
        taxiLamp,true,taxiRect);
    }
  }
  for (const s of [-1,1]) {
    // Side stripe and door graphics follow the shoulder line.
    const side = (z,y) => [s*(width(z)+.009),top(z)-y,z];
    const zs = [-2.184,-1.96,-1.48,-1.04,spec.door.back,-.88,-.39,spec.door.rear,.14,.67,spec.door.front,.966,1.37,1.83,2.14];
    if (patrol) {
      b.sideStrip(zs.map(z=>[side(z,.082),side(z,.163)]),cobalt,s<0,spec,s);
      b.sideStrip(zs.map(z=>[side(z,.166),side(z,.195)]),ochre,s<0,spec,s);
      b.hinged(s,()=>b.grid([.449,.198].map(y=>[side(.348+s*.509,y),side(.348-s*.509,y)]),plate,true,policeRect));
    } else {
      b.sideStrip(zs.map(z=>[side(z,.099),side(z,.127)]),black,s<0,spec,s);
      b.sideStrip(zs.map(z=>[side(z,.132),side(z,.14)]),plate,s<0,spec,s);
      b.hinged(s,()=>b.grid([.444,.511,.595,.666].map((y,i)=>
        [1,.5,0,-.5,-1].map(t=>[s*(W-([.025,.021,.012,.006][i])),y,.38+s*t*.286])),plate,true,cityCabRect));
    }
  }
}

function wheel(spec) {
  const b = new Shell(), { sport, radius:r, type } = spec;
  const w = sport?.118:.107, rim = sport?.746:.686, seg = sport?32:24;
  const lathe = (profile, mat) => {
    b.grid(profile.map(([x,h])=>Array.from({length:seg+1},(_,i)=>{
      const a=i*2*PI/seg;
      return [x*w,h*r*cos(a),h*r*sin(a)];
    })),mat,true);
  };
  lathe([[-.96,.64],[-1,.809],[-.908,.967],[-.76,1],[.75,1],[.869,.982],[.962,.944],[1.014,.873],[1.006,.814],[.972,rim]],rubber);
  lathe([[.976,rim+.008],[.992,rim-.01],[1.006,rim-.023],[.931,rim-.044]],sport?forged:alloy);
  lathe([[.931,rim-.044],[.266,rim-.044],[.266,0]],black);
  lathe([[.62,.577],[.662,.564],[.673,.254]],steel);
  lathe([[.684,.248],[.717,.224],[.911,.188],[.954,.089],[.967,0]],graphite);
  if (sport) {
    lathe([[.997,.904],[1.012,.899],[1.013,.891]],black);
    lathe([[.664,.552],[.678,.544],[.68,.532]],brushed);
    lathe([[.97,.091],[.99,.085],[.997,.073],[.997,0]],black);
    lathe([[.98,.086],[1.002,.083],[1.002,.076]],brushed);
    b.box(w,.002,0,.004,.015,.032,brushed,.44);
  }
  const count = spec.crossover?5:spec.liftback?8:spec.delivery?12:spec.estate?5:spec.cab?11:spec.hatch?6:sport?5:7;
  if(spec.delivery)lathe([[.883,.473],[.904,.437],[.941,.364],[.966,.184],[.972,0]],brushed);
  if(!sport){
    lathe([[.977,.133],[1.009,.112],[1.011,.064]],satin);
    lathe([[1.014,.062],[1.015,0]],alloy);
    for(let i=0;i<5;i++){
      const y=.047*cos(i*PI*.4),z=.047*sin(i*PI*.4);
      b.box(w,y,z,.009,.018,.018,black,i*PI*.4);
      b.box(w+.005,y,z,.005,.009,.009,brushed,i*PI*.4);
    }
  }
  for (let k=0;k<count;k++) {
    const a = PI*2*k/count;
    const inner = r*.155, outer = (rim-.03)*r;
    const vertex=(x,h,t)=>[x*w,h*cos(a)-t*sin(a),h*sin(a)+t*cos(a)];
    if (sport) {
      b.box(...vertex(.97,.043,0),.011,.014,.014,black,a);
      b.box(...vertex(1.02,.043,0),.004,.009,.009,alloy,a);
    }
    if(spec.liftback){
      // Swept aluminium faces over a dark aero insert, alternating chamfers.
      const face=(offset)=>[vertex(.97+offset,.031,-.009),vertex(.988+offset,.101,-.02),
        vertex(.998+offset,.199,-.059),vertex(.98+offset,.217,-.051)];
      const end=[vertex(.971,.031,.011),vertex(.995,.108,.05),vertex(.974,.2,.078),vertex(.973,.207,.082)];
      b.grid([face(-.02),end],graphite,true);
      b.grid([face(.004),face(.009).map(([x,y,z])=>[x,y-.021*sin(a),z+.021*cos(a)])],brushed,true);
      continue;
    }
    for(const d of sport||spec.crossover?[-1,1]:[0]) {
      const edge=(x,h,t,half)=>[vertex(x-.211,h,t-half),vertex(x-.027,h,t-half*.95),
        vertex(x,h,t-half*.62),vertex(x,h,t+half*.62),vertex(x-.027,h,t+half*.95),vertex(x-.193,h,t+half)];
      const faces=[edge(.924,inner-.004,d*.012,sport?.014:.022),
        edge(.998,r*.318,d*.016,sport?.015:spec.estate?.033:.023),
        edge(1.027,r*.516,d*.03,sport?.014:spec.estate?.028:spec.cab?.014:.022),
        edge(.984,outer,d*.064,sport?.019:spec.estate?.042:spec.cab?.019:.033)];
      b.grid(faces.map(f=>f.slice(0,2)),graphite);
      b.grid(faces.map(f=>f.slice(1,5)),spec.hatch?graphite:spec.crossover?(d===1?alloy:graphite):type==='tuner'?alloy:sport?forged:brushed);
      b.grid(faces.map(f=>f.slice(4)),graphite);
    }
  }
  return b.bake();
}

// A little light scatters in the wet air immediately around each lens.
// Draw the four soft quads together. View-angle falloff hides the edges in profile.
function lensGlow({L,van}) {
  const g=new THREE.BufferGeometry(), positions=[], uvs=[], indices=[];
  for (const end of [-1,1]) for (const s of [-1,1]) {
    const i=positions.length/3;
    const h=end<0?.703:van?.758:.633;
    for(const y of [-1,1]) for(const x of [-1,1]) {
      positions.push(s*.558+end*x*.537,h+y*.205,end*(L+.063));
      uvs.push(x,y);
    }
    indices.push(i,i+1,i+2,i+2,i+1,i+3);
  }
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  g.setIndex(indices);
  return g;
}

function glowMaterial({signals,driveLights,bulbs,hazardFlash}) {
  return new THREE.ShaderMaterial({
    uniforms:{signals,driveLights,bulbs,hazardFlash,vehicleDay},transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    vertexShader:`
      varying vec2 lens;
      varying vec4 tint;
      uniform vec4 signals,bulbs;
      uniform float driveLights,hazardFlash,vehicleDay;
      void main() {
        vec4 p = modelViewMatrix * vec4(position,1.);
        vec3 normalView = normalMatrix * vec3(0.,0.,sign(position.z));
        float facing = smoothstep(.13,.85,dot(normalView,normalize(-p.xyz)));
        lens = uv;
        tint = position.z>0. ? vec4(.63,.83,1.,.30) : vec4(1.,.044,.017,.29+.45*signals.x);
        vec2 pair=position.z>0.?bulbs.xy:bulbs.zw;
        tint=mix(tint,vec4(1.,.218,.009,.47),hazardFlash);
        tint.a *= facing*max(hazardFlash,.09+.91*driveLights)*(position.x>0.?pair.x:pair.y);
        tint.a*=mix(1.,mix(.18,.47,signals.x),vehicleDay);
        gl_Position = projectionMatrix*p;
      }
    `,
    fragmentShader:`
      varying vec2 lens;
      varying vec4 tint;
      void main() {
        vec2 d = lens * lens;
        float scatter = .39*exp(-5.3*(d.x+d.y))+.31*exp(-5.1*d.x-38.*d.y);
        scatter+=.26*exp(-3.2*d.x-338.*d.y);
        gl_FragColor = vec4(tint.rgb,tint.a*scatter);
      }
    `
  });
}

function contactPatch({W,L,axle}) {
  const canvas = document.createElement('canvas');
  canvas.width=192; canvas.height=384;
  const ctx=canvas.getContext('2d');
  const sx=canvas.width/(W*3.38), sy=canvas.height/(L*2.72);
  const shade=(x,z,w,l,soft,alpha)=>{
    ctx.filter='blur('+soft+'px)';
    ctx.fillStyle='rgba(0,0,0,'+alpha+')';
    ctx.fillRect(96+(x-w/2)*sx,192+(z-l/2)*sy,w*sx,l*sy);
  };
  shade(0,0,2.18*W,2.085*L,15,.72);
  shade(0,0,2.03*W,2.005*L,7,.93);
  shade(0,0,1.85*W,1.92*L,3,.91);
  for(const side of [-1,1]) for(const end of [-1,1]) {
    shade((W-.07)*side,axle*end,.51,.91,6,.88);
    shade((W-.06)*side,axle*end,.388,.54,2,.99);
  }
  return new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(canvas),
    color:0x020309,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
}

// A single draw for distant traffic. Keep the silhouettes, lamp circuits,
// livery and wheel positions, but omit the moving parts and fine chrome.
const tireProxy = new THREE.CylinderGeometry(1,1,1,12);
const hubProxy = new THREE.CircleGeometry(1,10);
function distant(spec) {
  const b = new Shell(),signature=fleetNose(spec);
  const {L,W,sill,top,crown:h,sport,van,width,radius:r,axle,type} = spec;
  const rear=spec.rearBase??(van?-L+.06:sport?-1.95:-1.77), front=van?2.03:1.2;
  const a=spec.rearCrown??(van?rear+.16:sport?-.764:-.92), c=van?1.13:sport?.26:.35;
  const edge=van?.819:spec.crossover?.731:.714;
  // At this distance a curved facing replaces the boxed, subdivided
  // housing. Retain a vertex at the midpoint for bumper deformation.
  const facing=(end,x,y,w,height,d,mat)=>{
    const row=v=>(w>.27?[-.5,0,.5]:[-.5,.5]).map(k=>[x+k*w,v,end*(L+d)]);
    b.grid([row(y-height*.5),row(y+height*.5)],mat,end>0);
  };
  for(const s of [-1,1]) {
    const stations=[-L,-L+.092,-L+.2,rear,a,c,front,L-.19,L-.086,L];
    for(const z of [-axle,axle])for(const k of [-1.09,-1.05,-.771,0,.771,1.05,1.09])stations.push(z+k*r);
    stations.sort((x,y)=>x-y);
    b.grid(stations.map(z=>{
      const w=width(z), y=top(z);
      const delta=(abs(z)-axle)/r;
      const base=abs(delta)>1.06?sill:r*(1+sqrt(max(0,1.137-delta*delta)));
      return [[0,y,z],[s*w*.905,y-.028,z],[s*w,y-.109,z],[s*(w-.034),base,z]];
    }),paint,s<0);
    const ring=(z,rise)=>[[0,rise?h:top(z),z],
      [s*(rise?edge:width(z)*.905),rise?h-.064:top(z)-.028,z]];
    // One crown between the centre line and each A-pillar rounds the
    // reflected skyline while sharing the exact seam at the roof edge.
    const ringArc=(z,rise)=>{
      const [mid,end]=ring(z,rise);
      return [mid,[end[0]*.74,lerp(mid[1],end[1],.54),z],end];
    };
    b.grid([ringArc(rear,false),ringArc(a,true)],spec.delivery?paint:glass,s<0);
    b.grid([ringArc(a,true),ringArc(c,true)],spec.hatch?graphite:paint,s<0);
    b.grid([ringArc(c,true),ringArc(front,false)],farScreen,s<0,[0,0,1024,512]);
    if(spec.delivery){
      b.grid([[ring(rear,false)[1],ring(a,true)[1]],[ring(-1.115,false)[1],ring(-1.115,true)[1]]],paint,s>0);
      b.box(s*(W-.112),1.345,-1.734,.044,.296,.819,graphite);
      b.box(s*W,.892,0,.025,.079,4.265,graphite);
    }
    const boundary=(base,high)=>[ring(base,false)[1],ring(high,true)[1]];
    const post=spec.door.rear;
    let last=boundary(spec.delivery?-1.115:rear,spec.delivery?-1.115:a);
    for(const z of spec.longRoof&&type!=='tuner'?[-1.09,post]:[post]){
      const left=boundary(z-.048,z-.048),right=boundary(z+.048,z+.048);
      b.grid([last,left],glass,s>0);
      b.grid([left,right],graphite,s>0);
      last=right;
    }
    b.grid([last,boundary(front,c)],glass,s>0);
    b.line([ring(a,true)[1],ring(rear,false)[1]],.06,spec.crossover?graphite:paint);
    b.line([ring(c,true)[1],ring(front,false)[1]],.04,paint);
    for (const z of [-axle,axle]) {
      rotation.setFromAxisAngle(new V(0,0,1),PI/2);
      // Keep the tyre wall behind the hub even after baking the shoulder
      // taper. A millimetre of separation vanished in the far depth buffer.
      b.primitive(tireProxy,new V(s*(W-.148),r,z),new V(r,.218,r),rubber,rotation);
      rotation.setFromAxisAngle(up,s*PI/2);
      b.primitive(hubProxy,new V(s*(W-.007),r,z),new V(.67*r,.67*r,1),brushed,rotation);
    }
    // Carry the shoulder bevel and the recessed number-plate area across
    // the distance switch. The same curved end profile is baked below.
    const face=(y,d,w)=>[-1,-.59,0,.59,1].map(u=>[s*u*w,y,s*(L+d)]);
    const w=width(s*L),cap=top(s*L);
    b.grid([face(sill,0,w-.034),face(.36,0,w-.021),face(.626,0,w),
      face(cap-.038,-.004,w*.964),face(cap,-.013,w*.879)],paint,true);
    // The folded-mirror shader uses the same tag on both bodies.
    const zPod=van?1.46:.814,yPod=top(zPod)+.054;
    const tag=b.parts.length;
    b.box(s*(W+.016),yPod,zPod,.283,.089,.13,graphite,0,0,s*.14);
    b.box(s*(W+.054),yPod+.037,zPod+.018,.212,.059,.117,sport?graphite:paint);
    for(let k=tag+3;k<b.parts.length;k+=4)b.parts[k]=-3;
    b.line([[s*(W-.02),top(-.86)-.102,-.86],[s*(W-.022),top(.88)-.095,.88]],.014,brushed);
    const pocket=(corners,d,mat)=>{
      const [[x0,y0],[x1,y1],[x2,y2],[x3,y3]]=corners;
      const row=(x,y,u,v)=>[0,.5,1].map(t=>[s*lerp(x,u,t),lerp(y,v,t),L+d]);
      b.grid([row(x0,y0,x1,y1),row(x3,y3,x2,y2)],mat,s>0);
    };
    const {corners,path,bulbs}=signature;
    pocket(corners,.029,smoked);
    // Coarse light guides remain physically separate from the bright bulbs.
    const edgeRow=path.map(([x,y],i)=>{
      const [x0,y0]=path[i-1]??path[i],[x1,y1]=path[i+1]??path[i];
      const amount=.012/Math.hypot(x1-x0,y1-y0);
      return [-1,1].map(u=>[s*(x+(y0-y1)*amount*u),y+(x1-x0)*amount*u,L+.044]);
    });
    b.grid(edgeRow,led,s<0);
    for(const [x,y] of bulbs)facing(1,s*x,y,.059,.038,.051,projector);
    pocket(van?[[.547,.423],[.783,.427],[.79,.601],[.567,.601]]:
      [[.572,.259],[.771,.281],[.771,.492],[.658,.425]],.022,graphite);
    if(spec.estate||van||spec.cab)facing(1,s*.681,van?.515:.331,.135,.019,.035,van?brushed:led);
    if(spec.estate)b.box(s*.579,h-.024,-.631,.044,.034,1.677,brushed);
    if(spec.crossover)facing(1,s*.742,.485,.032,.23,.032,led);
    if(spec.crossover){
      facing(-1,s*.663,.666,.241,.302,.032,smoked);
      for(const x of [.604,.717])facing(-1,s*x,.672,.046,.245,.045,lamp);
      b.box(s*(W-.03),.273,0,.065,.169,1.971,black);
      b.box(s*.579,h-.024,-.631,.044,.034,1.677,brushed);
    }else if(spec.liftback)facing(-1,s*.386,.744,.771,.031,.041,lamp);
    else if(spec.hatch){
      for(const x of [.449,.658])facing(-1,s*x,.699,.131,.128,.034,lamp);
    }else{
      facing(-1,s*.561,.697,.446,.083,.039,lamp);
      if(spec.estate||van)facing(-1,s*.741,.784,.054,.23,.048,lamp);
    }
    if(type==='police') {
      b.box(s*W,.71,0,.041,.231,3.878,cobalt);
      b.box(s*.29,h+.089,-.218,.508,.143,.26,s<0?strobeBlue:strobeRed);
    }
  }
  // Give the distant car the same registration and tail-lamp mask.
  // A plain white patch here used to flash as it changed detail levels.
  facing(-1,0,.507,.64,.169,.019,black);
  facing(-1,0,.591,.628,.016,.029,brushed);
  if(!spec.crossover){
    facing(-1,0,.693,spec.liftback?1.496:.673,.102,.016,smoked);
    facing(-1,0,.723,.618,.013,.027,brushed);
  }
  b.section(panel.plate);
  for(const side of [-1,1]){
    const y=side<0?.494:van?.483:.397;
    const row=v=>[-1,0,1].map(u=>[u*side*.257,v,side*(L+.054)]);
    b.grid([row(y-.055),row(y+.055)],plate,true,spec.registration);
  }
  b.section(panel.frame);
  if(spec.liftback){
    facing(1,0,.309,.921,.101,.027,black);
    facing(1,0,.674,.715,.017,.029,led);
  }else{
    const {base,top:y,g}=signature;
    const row=(h,w,d)=>[-1,-.57,0,.57,1].map(k=>[k*w,h,L+d]);
    b.grid([row(base-.013,g*.83+.016,.012),row(y+.013,g+.016,.012)],sport?graphite:brushed,true);
    b.grid([row(base,g*.83,.019),row(y,g,.019)],gap,true);
    if(spec.estate||spec.cab){
      for(let i=-4;i<=4;i++)facing(1,i*g*.193,(base+y)/2,.014,y-base,.027,brushed);
    }else for(let i=1;i<=3;i++)facing(1,0,lerp(base,y,i*.25),g*1.72,.011,.03,satin);
  }
  // Shadowed road beneath the axles closes the visible slit under the
  // simplified undertray without reintroducing a transparent decal draw.
  const shadowRow=(z,w)=>[[-w,.022,z],[w,.022,z]];
  b.grid([shadowRow(-L*.91,W*.749),shadowRow(-axle,W*.967),
    shadowRow(axle,W*.967),shadowRow(.91*L,W*.749)],gap);
  facing(1,0,sill+.037,1.522,.052,.019,graphite);
  // Keep the shaded turn-under of the rear valance and the inner tyre
  // contact edges visible in the one-draw silhouette at long range.
  const valance=(y,d,w)=>[-1,-.78,0,.78,1].map(t=>[w*t,y+.027*t*t,-L-d]);
  b.grid([valance(sill-.011,-.044,.748),valance(sill+.047,.034,.76),
    valance(sill+.109,.033,.709),valance(sill+.159,.013,.663)],graphite);
  for(const s of [-1,1]){
    facing(-1,s*.624,sill+.177,.173,.019,.033,reflector);
    for(const end of [-1,1]){
      const x=s*(W-.105),z=end*axle;
      b.grid([-.151,0,.151].map(d=>[[-s*.182+x,.012,z+d],[x,.019,z+d],[x+s*.092,.012,z+d]]),
        gap,s<0);
    }
  }
  b.box(0,sill+.021,0,1.65,.101,L*1.94,gap);
  if (sport&&!spec.hatch)facing(-1,0,.717,.809,.03,.035,lamp);
  if (type==='taxi') b.box(0,h+.097,-.219,.512,.163,.268,taxiLamp);
  if (type==='tuner'&&!spec.hatch) b.box(0,1.082,-L+.166,1.642,.036,.231,carbon,.165);
  return b.bake(spec);
}

function model(type,style='') {
  const key=style||type;
  if (!cache.has(key)) {
    atlas ||= carAtlas();
    waterMap ||= rainTexture();
    const base=style?model(type):null;
    const spec=fleetBody(blueprint(type),style),b=new Shell(),panes=new Shell();
    spec.registration=style?fleetPlate(style):plateRect(type);
    lowerBody(b,spec);
    engineBay(b,spec);
    b.section(panel.frame);
    greenhouse(b,spec,panes);
    trimCabin(b,spec);
    details(b,spec,panes);
    service(b,spec);
    if(style){
      b.section(panel.frame);
      fleetTrim(b,spec,{black,satin,brushed,paint,plate,lamp,stop,darkRed,graphite,finishes});
    }
    let hardware=base;
    if(!hardware){
      const steering=new Shell();
      steeringMesh(steering);
      hardware={shadow:new THREE.PlaneGeometry(spec.W*3.38,spec.L*2.72).rotateX(-PI/2),
        glow:lensGlow(spec),shadowMaterial:contactPatch(spec),steering:steering.bake()};
    }
    cache.set(key,{...hardware,spec,body:b.bake(spec),wheels:wheel(spec),
      far:distant(spec),windows:spec.cab?base.windows:panes.bake(spec)});
  }
  return cache.get(key);
}

export async function loadCars() {
  carNames.forEach(type=>model(type));
  // Bake shared variants while city art is loading. Return control between
  // shells to keep input and the loading indicator responsive on phones.
  for(const [type,styles] of Object.entries(coachwork))for(const style of styles){
    await new Promise(resolve=>setTimeout(resolve,0));
    model(type,style);
  }
  await new Promise(resolve=>setTimeout(resolve,0));
  prepareImpact(model('hero'));
}

const colors = {hero:0x34404d,van:0xbabcc2,taxi:0xff9d1f,police:0xfafafa,tuner:0xa4112b};

export function makeCar(type='sedan',color=0x415477,fleetIndex,savedTrim) {
  if (!carNames.includes(type)) type='sedan';
  const restored=validFleet(type,savedTrim)?savedTrim:undefined;
  const style=restored?.style??fleetStyle(type,fleetIndex);
  const {spec,body,wheels,glow,shadow,shadowMaterial,far,windows,steering:rim} = model(type,style);
  const group = new THREE.Group();
  group.name = type;
  group.userData.roof=spec.crown;
  if(style)group.userData.fleet=style;
  const uniforms = {
    bodyColor: { value:new THREE.Color(restored?.color ?? fleetPaint(style,fleetIndex) ?? arguments[1] ?? colors[type] ?? color) },
    signals: { value:new THREE.Vector4() },
    rupture: { value:new THREE.Vector4() },
    halfSize:{value:new THREE.Vector2(spec.W,spec.L)},
    hits:{value:Array.from({length:zones},()=>new THREE.Vector4())},
    abrasion:{value:new THREE.Vector4()},
    hitCount:{value:0},
    buckle:{value:new THREE.Vector2()},
    bulbs:{value:new THREE.Vector4(1,1,1,1)},
    interior: { value:new THREE.Vector4() },
    driveLights: { value:1 },
    hazardFlash: { value:0 },
    sweep: {value:new THREE.Vector2(1,0)},
    cockpitView:{value:0},rearView:{value:null},cabinMap:{value:null},
    mirrorFold:{value:new THREE.Vector4(0,0,spec.W-.116,spec.van?1.49:.844)},
    bladePitch: {value:spec.van?new THREE.Vector4(.687,.727,2.015,.052):
      spec.sport?new THREE.Vector4(.874,.486,1.182,.062):spec.crossover?new THREE.Vector4(.752,.659,1.167,.065):new THREE.Vector4(.815,.579,1.167,.065)}
  };
  group.userData.bulbs=uniforms.bulbs.value;
  group.userData.finish={paint:uniforms.bodyColor.value,registration:spec.registration,atlas};
  group.userData.tread={contacts:Array.from({length:4},()=>({angle:0})),track:spec.W-(spec.sport?.134:.127),axle:spec.axle,width:spec.sport?.118:.107};
  const material = carMaterial(uniforms,spec.sport);
  const skin = new THREE.Mesh(body,material);
  skin.name='Coachwork';
  skin.castShadow=true;
  skin.receiveShadow=true;
  const halo = new THREE.Mesh(glow,glowMaterial(uniforms));
  halo.name='Lens glow';
  const panes=new THREE.Mesh(windows,carMaterial(uniforms,false,true));
  panes.name='Tinted safety glass';
  panes.renderOrder=3;
  const cabin=cabinLayout(spec),steering=new THREE.Mesh(rim,material);
  steering.rotation.order='XYZ';
  steering.rotation.x=.302;
  steering.position.set(cabin.track,cabin.wheelY,cabin.wheelZ);
  steering.name='Steering wheel';
  const seated=new THREE.Group(), passengerLOD=new THREE.LOD();
  seated.name='Occupants';
  passengerLOD.addLevel(seated,0).addLevel(new THREE.Group(),17,.16);
  skin.add(halo,panes,steering,passengerLOD);
  // Rubber and machined rims never use body clearcoat. Share one wheel
  // program across sport and traffic cars, including the initial render.
  const wheelFinish=spec.sport?carMaterial(uniforms,false):material;
  const tires = new THREE.InstancedMesh(wheels,wheelFinish,4);
  tires.name='Wheels';
  tires.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const patch = new THREE.Mesh(shadow,shadowMaterial);
  patch.name='Contact shadow';
  patch.position.y=.019;
  const near = new THREE.Group(), lod = new THREE.LOD();
  near.add(skin,tires,patch);
  const distant=new THREE.Mesh(far,material);
  lod.addLevel(near,0).addLevel(distant,34,.12);
  group.add(lod);
  const bumper=group.userData.bumper={active:false};
  const headlamps=group.userData.headlamps=[new V(),new V()];
  motion.set(group, {spec,uniforms,tires,skin,panes,distant,near,bumper,headlamps,rotating:false,time:0,angle:NaN,lastSpeed:0,
    occupants:[],cabin,seated,steering,lastTurn:0,variant:group.id%8,wipeTime:1.25+(group.id%8)*.113,pitchRate:0,heaveRate:0,leanRate:0,travel:0,accel:0});
  measureHeadlamps(motion.get(group));
  updateCar(group,0,0,0,false);
  registerCabin(group,motion.get(group));
  return group;
}

export function groundCar(group,ground,car,dt){
  const state=motion.get(group),{spec,skin}=state;
  state.drive=car;
  const wing=state.uniforms.mirrorFold.value;
  // Fold quickly on impact, open again when the car is repaired.
  const f=dt?1-Math.exp(-dt*47):1;
  wing.x+=((car.folded&1?1.47:0)-wing.x)*f;
  wing.y+=((car.folded&2?1.47:0)-wing.y)*f;
  const seat=state.support??={y:.012,pitch:0,lean:0,twist:0};
  const {x,z,yaw,y,pitch,lean,twist}=seat;
  const turn=state.angle||0;
  const moved=car.x!==x||car.z!==z||car.yaw!==yaw||seat.turn!==turn;
  if(moved){
    const tread=group.userData.tread;
    support(ground,car,car.yaw,tread.track,tread.axle,spec.radius,seat,turn,tread.width);
    tread.plane=seat;
    seat.turn=turn;
    seat.x=car.x;seat.z=car.z;seat.yaw=car.yaw;
    if(seat.twist!==twist)state.angle=NaN;
    // The wheel follows the step while the sprung body lags and settles.
    // Ignore the first placement and any checkpoint or fleet relocation.
    if(dt>0&&abs(x-car.x)+abs(z-car.z)<2.5&&!state.boarding&&car.task!=='parked'){
      skin.position.y=trim(skin.position.y+.68*(y-seat.y),-.047,.047);
      skin.rotation.x=trim(skin.rotation.x+.68*(pitch-seat.pitch),-.064,.064);
      skin.rotation.z=trim(skin.rotation.z+.68*(lean-seat.lean),-.065,.065);
    }
  }
  // On a curb the plate should rotate around bumper height, not swing
  // beyond the collision plane as the chassis pitches about the asphalt.
  skin.position.z=-sin(seat.pitch+skin.rotation.x)*(spec.van?.53:.475);
  group.position.y=seat.y;
  group.rotation.set(seat.pitch,car.yaw,seat.lean+(car.roll||0),'YXZ');
  return moved&&seat.twist!==twist;
}

export function setCarDamage(group,marks){
  const state=motion.get(group);
  if(!marks.length&&state.cloud?.owner===group)state.cloud.tick(group,0);
  if(state.boarding)state.pendingDamage=marks;
  else setBodywork(state,marks);
}

export function setCarColor(group,hex) {
  motion.get(group).uniforms.bodyColor.value.set(hex);
}

// Tyres and their shadows remain on the road as the sprung chassis rolls.
// Convert the gameplay roll into a target lean so steering never lifts a wheel.
// Integrate each degree of freedom in small steps even on a dropped frame.
function suspend(group,state,dt,speed,acceleration){
  const {spec,skin,near}=state;
  if(dt<=0){
    state.pitchRate=state.leanRate=state.heaveRate=state.accel=0;
    near.rotation.z=skin.rotation.x=skin.rotation.z=skin.position.y=0;
    return;
  }
  near.rotation.z=(state.support?.lean||0)-group.rotation.z;
  state.travel+=speed*dt;
  const stiffness=spec.sport?15.4:spec.van?10.2:12.7;
  const load=spec.sport?.00116:spec.van?.00183:.00147;
  const phase=state.travel+state.variant*8;
  const energy=min(abs(speed)*.096,1);
  const bridge=sin(phase*1.12)+.48*sin(phase*3.65+.162);
  const bounce=energy*(.0051*bridge+.0016*sin(phase*.41));
  const roll=trim(-near.rotation.z*(spec.sport?.91:1.14),-.029,.029);
  const span=max(1,Math.ceil(dt*100)),h=dt/span,k=stiffness*stiffness,c=1.24*stiffness;
  for(let n=0;n<span;n++){
    state.accel+=min(1,26*h)*(trim(acceleration,-27,16)-state.accel);
    const pitch=trim(-state.accel*load,-.014,.019)+.0018*energy*sin(phase*1.37);
    const lean=roll*(1-.45*abs(pitch)/.022);
    state.pitchRate+=h*((pitch-skin.rotation.x)*k-state.pitchRate*c);
    state.leanRate+=h*((lean-skin.rotation.z)*k-state.leanRate*c);
    state.heaveRate+=h*((bounce-skin.position.y)*k*1.28-state.heaveRate*c);
    skin.rotation.x+=h*state.pitchRate;
    skin.rotation.z+=h*state.leanRate;
    skin.position.y+=h*state.heaveRate;
  }
}

const wheelEuler = new THREE.Euler(0,0,0,'YXZ');
const unit = new V(1,1,1);
export function updateCar(group,dt,speed,steer,braking,siren=false,collision=null) {
  const state = motion.get(group);
  const {spec,uniforms,tires} = state;
  state.time += dt;
  const spring=collision&&collision.age<.69&&abs(collision.forward)>.42?
    recoil(collision.age)*min(1,collision.severity*1.4):0;
  uniforms.buckle.value.set(spring&&collision.forward>0?spring:0,spring&&collision.forward<0?spring:0);
  uniforms.hazardFlash.value=group.userData.hazards===true&&(state.time*1.4)%1<.49?1:0;
  const pulse = (state.time*2.9)%1;
  const flash = siren && (pulse%.5 < .136 || (pulse%.5 > .201 && pulse%.5 < .339));
  uniforms.signals.value.set(braking?1:0,flash && pulse<.5?1:0,flash && pulse>=.5?1:0,speed<-.55?1:0);
  const acceleration = dt>0 ? (speed-state.lastSpeed)/dt : 0;
  if(state.cloud?.owner===group)state.cloud.tick(group,dt);
  if(collision&&collision!==state.contact&&dt>0&&collision.age<.15){
    const {severity,side,forward}=collision;
    // Apply the shock as velocity to the existing dampers, once per
    // contact. Wheels and contact patches stay on the ground throughout.
    const energy=trim((severity-.063)/.937,0,1);
    const shock=energy*(spec.sport?15.4:spec.van?10.2:12.7);
    state.pitchRate=trim(state.pitchRate+.071*shock*forward,-1.12,1.12);
    state.leanRate=trim(state.leanRate-.099*shock*side,-1.49,1.49);
    state.heaveRate=trim(state.heaveRate-.034*shock,-.54,.4);
    if(state.role==='player')state.cloud?.emit(group,collision,speed,rainFilm.value,vehicleDay.value);
  }
  state.contact=collision;
  state.lastSpeed=speed;
  if (dt>0 && !state.near.visible) return;
  // An intermittent wipe at low rain intensity, continuous in a downpour.
  if(state.role && (rainFilm.value>.41 || state.wipeTime<1.21)) {
    state.wipeTime+=dt;
    if(state.wipeTime>1.34+(1.-rainFilm.value)*4.2)state.wipeTime=0;
    const f=state.wipeTime;
    const a=f<1.21?.552*(1.-cos(f*2*PI/1.21)):0;
    uniforms.sweep.value.set(cos(a),sin(a));
  } else uniforms.sweep.value.set(1,0);
  suspend(group,state,dt,speed,acceleration);
  // Match the car's turn-rate curve. The inner wheel follows the tighter arc.
  const base=2*spec.axle, track=group.userData.tread.track;
  const rate=max(.68,1.92-abs(speed)*.022);
  const car=state.drive;
  const angle=car?.task==='driver'&&Number.isFinite(car.steerAngle)?
    car.steerAngle:trim(steer,-1,1)*min(.495,Math.atan2(base*rate,max(5,abs(speed))));
  steerCabin(state,angle,speed);
  const contacts=group.userData.tread.contacts;
  if(angle===state.angle&&abs(speed)<.001&&!car?.slip&&!car?.spin&&!state.rotating)return;
  state.rotating=!!(speed||car?.slip||car?.spin);
  state.angle=angle;
  for(let i=0;i<4;i++) {
    const side = i%2===0 ? 1 : -1, front=i<2;
    const travel=side*(front?1:-1)*(state.support?.twist||0);
    point.set(side*track,spec.radius+travel,(front?1:-1)*spec.axle);
    const turn=front?Math.atan2(sin(angle),cos(angle)-side*track/base*sin(angle)):0;
    const w=tireContact(car,speed,side*track,(front?1:-1)*spec.axle,turn,contacts[i]);
    w.angle=(w.angle+w.roll*dt/spec.radius)%(PI*2);
    wheelEuler.set(w.angle*side, (side<0?PI:0)+turn,0,'YXZ');
    transform.compose(point,rotation.setFromEuler(wheelEuler),unit);
    tires.setMatrixAt(i,transform);
  }
  tires.instanceMatrix.needsUpdate=true;
}

// Called by StreetLife for player, traffic, patrol and unoccupied parked cars.
export function setCarOccupants(group,role,coat=0,mina=false,tae=false) {
  const state=motion.get(group);
  if(!state)return;
  // Include the shared (hidden) mesh in the garage's initial shader warm-up.
  if((role==='player'||group.name==='hero')&&!state.cloud&&group.parent){
    if(!fragments.has(group.parent)){
      const cloud=makeFragments(THREE);
      fragments.set(group.parent,cloud);group.parent.add(cloud.mesh);
    }
    state.cloud=fragments.get(group.parent);
  }
  if(role==='player'&&state.cloud?.owner&&state.cloud.owner!==group)state.cloud.tick(state.cloud.owner,0);
  if(!role&&state.cloud?.owner===group)state.cloud.tick(group,0);
  state.uniforms.driveLights.value=role?1:0;
  if(!role)state.uniforms.sweep.value.set(1,0);
  populate(state,role,coat,mina,tae);
}

// The street simulation commits the transfer immediately. For the short
// join between the two poses, show exactly one driver and keep the active
// character in its usual world parent for shadows and camera tracking.
export function poseBoarding(group,actor,foot,progress,entering=true,dt=0) {
  const state=motion.get(group);
  if(state)board(state,group,actor,foot,progress,entering,dt);
}

export function finishBoarding(group,actor,entering) {
  const state=motion.get(group);
  if(state)unboard(state,actor,entering);
  if(state?.pendingDamage){
    setBodywork(state,state.pendingDamage);
    state.pendingDamage=null;
  }
}

export function posePassenger(group,actor,index,foot,progress,entering=true,dt=0) {
  const state=motion.get(group);
  if(state?.boarding)passenger(state,group,actor,index,foot,progress,entering,dt);
}
