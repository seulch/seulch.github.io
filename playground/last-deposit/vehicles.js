// Original, metre-scale bodywork for Last Deposit. Local +Z is the nose.
// Static panels and details share a single indexed mesh. Four wheels are instanced.
import * as THREE from 'three';

const { sin, cos, PI, sqrt, abs, max, min } = Math;
const lerp = THREE.MathUtils.lerp;
const trim = (n, a, b) => max(a, min(b, n));
const V = THREE.Vector3;
const cache = new Map();
const motion = new WeakMap();
const finishes = (color, roughness = .46, metal = .2, paint = 0, light = 0) =>
  ({ color: new THREE.Color(color), data: [roughness, metal, paint, light] });

const paint = finishes(0xffffff, .265, .58, 1);
const glass = finishes(0x0b1b2b, .148, .43, -1);
const black = finishes(0x10141b, .51, .16);
const rubber = finishes(0x15171b, .82, .02);
const gap = finishes(0x090a0c, .8, 0);
const satin = finishes(0x454f5a, .31, .77);
const chrome = finishes(0xb7c3cf, .20, .84);
const alloy = finishes(0x89929b, .29, .79);
const plate = finishes(0xf7f7f2, .55, .02);
const cobalt = finishes(0x0d54ad, .27, .27);
const ochre = finishes(0xffb61d, .24, .33);
const cyan = finishes(0x0d9ebd, .26, .51, 0, 7);
const led = finishes(0xdeeeff, .19, .23, 0, 1);
const lamp = finishes(0xf80c14, .19, .31, 0, 2);
const stop = finishes(0x880311, .21, .28, 0, 3);
const strobeRed = finishes(0xf40711, .16, .21, 0, 4);
const strobeBlue = finishes(0x0053ff, .16, .19, 0, 5);
const taxiLamp = finishes(0xffedba, .39, .08, 0, 6);
const darkRed = finishes(0x620915, .18, .34);
const reverse = finishes(0x93aabd, .24, .35, 0, 8);
const brushed = finishes(0x74808b, .34, .73);
const caliper = finishes(0xad252b, .34, .43);

const cube = new THREE.BoxGeometry(1, 1, 1);
const bar = new THREE.BoxGeometry(1, 1, 1, 8, 1, 1);
const mirrorCase = new THREE.SphereGeometry(1, 12, 6);
const rod = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true);
const up = new V(0, 1, 0);
const transform = new THREE.Matrix4();
const rotation = new THREE.Quaternion();
const point = new V();

class Shell {
  pos = []; color = []; parts = []; uv = []; indices = [];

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
      this.primitive(rod, from.lerp(to,.5), new V(r,len,r), mat, rotation);
    }
  }

  bake(spec) {
    if (spec) {
      // Form both bumpers and their trim on the same curved surface, keeping
      // the plate recess flat and rolling the lenses around the corners.
      const {L,sill,van} = spec;
      const rear = [[sill,.01],[.343,.012],[.365,.01],
        [.398,-.01],[.592,-.01],[.626,.006],[.753,.015],[.843,-.012],[1,-.025]];
      const front = [[sill,-.017],[.265,.011],[.485,.011],[.565,-.008],[.712,-.034],[.86,-.07]];
      for(let i=0;i<this.pos.length;i+=3) {
        const x=this.pos[i], y=this.pos[i+1], z=this.pos[i+2];
        const t=trim((abs(z)-L+.39)/.35,0,1);
        if (!t) continue;
        const depth=profile(z>0?front:rear,y)-(van?.186:.24)*max(0,abs(x)-.233)**2;
        this.pos[i+2] += Math.sign(z)*t*t*(3-2*t)*depth;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos,3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.color,3));
    g.setAttribute('part', new THREE.Float32BufferAttribute(this.parts,4));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv,2));
    g.setIndex(this.indices);
    g.computeVertexNormals();
    // The two mirrored halves meet at the bonnet and the middle of each pane.
    // At that join the tangent runs straight across the car.
    if (spec) {
      const n = g.attributes.normal;
      for (let i=0;i<n.count;i++) {
        if (this.pos[i*3]!==0 || !this.parts[i*4+2] || n.getY(i)<.55) continue;
        const a=Math.atan2(n.getZ(i),n.getY(i));
        n.setXYZ(i,0,cos(a),sin(a));
      }
    }
    g.computeBoundingSphere();
    return g;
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
const policeRect = [509,270,490,95], taxiRect = [510,386,256,92];
let atlas, shadowMaterial;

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
    label(badgeRect(name),badges[name],'#eeeef3','#10141b',31);
  });
  label(policeRect,'경 찰   POLICE','#fff','#0d54ad',72);
  label(taxiRect,'TAXI','#152030','#ffe7a4',84);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function carMaterial(uniforms,sport) {
  const finish = {map:atlas,vertexColors:true,metalness:1,roughness:1,envMapIntensity:.99};
  const m = sport ? new THREE.MeshPhysicalMaterial({...finish,clearcoat:.54,clearcoatRoughness:.13}) :
    new THREE.MeshStandardMaterial(finish);
  // Share the standard PBR lighting and fog code. Per-vertex channels select
  // paint, surface finish, or a lamp circuit without adding material groups.
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    const panel = 'varying vec4 vPart; varying vec3 vPanel;\n';
    shader.vertexShader = panel + 'attribute vec4 part;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPart=part; vPanel=position;');
    shader.fragmentShader = panel + 'uniform vec3 bodyColor; uniform vec4 signals;\n' +
      shader.fragmentShader
        .replace('#include <color_fragment>', `
          #include <color_fragment>
          if(vPart.z>.5) diffuseColor.rgb *= bodyColor * mix(.48,1.,smoothstep(.12,.87,vPanel.y));
        `)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vPart.x;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vPart.y;')
        .replace('#include <lights_physical_fragment>', `
          #include <lights_physical_fragment>
          #ifdef USE_CLEARCOAT
            material.clearcoat *= max(0.,vPart.z);
          #endif
        `)
        .replace('#include <emissivemap_fragment>', `
          float id = vPart.w;
          float e = 0.0;
          if(id>0.5) {
            if(id<1.5) e=2.65;
            else if(id<2.5) e=.93+signals.x*3.8;
            else if(id<3.5) e=.03+signals.x*11.0;
            else if(id<4.5) e=signals.y*9.0;
            else if(id<5.5) e=signals.z*10.0;
            else if(id<6.5) e=0.68;
            else if(id<7.5) e=.095;
            else e=signals.w*3.8;
          }
          totalEmissiveRadiance += diffuseColor.rgb * e;
        `)
        .replace('#include <opaque_fragment>', `
          // Keep the shape and colour of reflected streetlights in bright conditions.
          if(abs(vPart.z)>.5) {
            float peak=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b));
            outgoingLight *= (vPart.z<0.?.74:.94) / (1.+max(0.,peak-.07)*(vPart.z<0.?2.85:1.21));
            #ifdef USE_CLEARCOAT
              // Fine metallic flecks are fixed to the panel. Fade below a pixel.
              vec3 tile = fract(floor(vPanel*116.) * vec3(.1031,.103,.0973));
              tile += dot(tile,tile.yzx+33.33);
              float grain = fract((tile.x+tile.y)*tile.z)-.5;
              float weight = 1.-smoothstep(.005,.017,length(fwidth(vPanel)));
              outgoingLight *= 1.+grain*weight*.21;
            #endif
          }
          #include <opaque_fragment>
        `);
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
  const L = van ? 2.52 : sport ? 2.35 : 2.315;
  const W = van ? .985 : sport ? .954 : .913;
  const axle = van ? 1.535 : sport ? 1.406 : 1.38;
  const radius = van ? .36 : sport ? .344 : .335;
  const roof = van ? 1.942 : sport ? 1.397 : 1.475;
  const width = z => W - .104 * max(0,1-(L-abs(z))/.27)**2 +
    (sport?.021:.013) * Math.exp(-((abs(z)-axle)**2)/.22);
  const sill = van ? .216 : sport ? .135 : .169;
  const top = z => profile(van ? [
    [-L,.937],[-L+.11,1.015],[-1.75,1.035],[1.5,1.02],[2.15,.996],[L-.1,.922],[L,.827]
  ] : [
    [-L,.843],[-L+.045,.895],[-L+.15,.945],[-1.87,.963],[-1.42,.944],
    [-.5,.932],[.58,.916],[1.35,.89],[1.875,.858],[L-.14,.82],[L-.047,.774],[L,.719]
  ],z);
  return { type, van, sport, L, W, axle, radius, roof, width, sill, top };
}

function lowerBody(b, spec) {
  const { type,van,sport,L,W,axle,radius:r,width,sill,top } = spec;
  const arch = r+.041;
  const stations = [-L,-L+.045,-L+.107,-L+.17,-L+.28,-1.85,-.83,-.5,0,.58,.85,
    1.88,L-.28,L-.15,L-.055,L];
  for (const sign of [-1,1]) {
    const z = sign*axle;
    stations.push(z-arch-.012,z+arch+.012);
    for(let i=0;i<=18;i++) stations.push(z+arch*cos(PI*i/18));
  }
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
      return [
        [0,t,z],[s*w*.36,t-.004,z],[s*w*.714,t-.014,z],
        [s*w*.867,t-.023,z],[s*w*.94,t-.039,z],[s*w*.984,t-.073,z],
        [s*w,t-.114,z],[s*(w-.004),side,z],
        [s*(w-.016+.016*flare),lerp(side,low,.38),z],
        [s*(w-.042+.036*flare),lerp(side,low,.72),z],
        [s*(w-.03+.027*flare),lerp(side,low,.88),z],
        [s*(w-.041+.034*flare),low,z]
      ];
    });
    b.grid(rows,paint,s<0);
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
    b.box(s*(W-.002),sill+.05,0,.013,.016,rockerLength,
      type==='hero'?cyan:type==='police'?cobalt:chrome);
    // Door seams, flush pull handles and window-level trim.
    const doors = type==='tuner' ? [-.83,.97] : van ? [-1.068,-.05,1.06] : [-.926,-.182,.937];
    for (const z of doors) {
      const t = top(z), w=width(z);
      b.line([[s*(w*.903),t-.028,z],[s*(w*.945),t-.038,z],[s*(w*.99),t-.072,z],
        [s*(w+.002),t-.119,z],[s*(w-.007),.545,z-.035],
        [s*(w-.021),sill+.114,z-.024],[s*(w-.03),sill+.080,z-.071]],.005,black);
    }
    for (const rear of doors.slice(0,-1)) {
      const z=rear+.17, h=top(z)-.172;
      b.box(s*(width(z)-.001),h,z,.024,.031,.171,black);
      b.box(s*(width(z)+.006),h+.005,z,.025,.021,.147,sport?paint:chrome);
    }
  }
  b.box(0,sill+.06,0,2*(W-.178),.115,2*L-.1,gap);
  // Fascia end faces close the two mirrored, swept panels.
  for (const sign of [-1,1]) {
    const z = sign*L, t = top(z), w = width(z);
    const rows = [[sill,w-.041],[sill+.08,w-.031],[.343,w-.022],[.365,w-.02],
      [.398,w-.019],[(t+sill)*.5,w-.017],[t-.172,w-.007],
      [t-.14,w-.004],[t-.114,w],[t-.073,w*.984],[t-.039,w*.94],[t-.023,w*.867],
      [t-.014,w*.714],[t-.004,w*.36],[t,.002]];
    b.grid(rows.map(([y,x])=>Array.from({length:11},(_,i)=>[(i/5-1)*x,y,z])),paint,sign>0);
    // Bridge the cut line to the quarter-panels beside the bumper moulding.
    for(const s of [-1,1]) {
      const bridge = rows.slice(0,7).map(([y,x])=>[[s*x,y,z],[s*(x+.022),y,z-sign*.082]]);
      b.grid(bridge,paint,s*sign>0);
    }
  }
  // Stamped bonnet creases taper toward the windscreen.
  for (const s of [-1,1]) {
    const hood = [van?1.92:1.16,van?2.07:1.47,1.95,L-.16,L-.077];
    b.line(hood.sort((a,c)=>a-c).map(z=>[s*(width(z)*.705),top(z)-.012,z]),.006,satin);
  }
}

function greenhouse(b,spec) {
  const { type,van,sport,L,W,roof:h,width,top } = spec;
  const start = van ? -L+.032 : sport ? -1.951 : -1.773;
  const end = van ? 2.04 : sport ? 1.207 : 1.192;
  const back = van ? start+.18 : sport ? -.764 : -.923;
  const front = van ? 1.128 : sport ? .257 : .347;
  const baseY = z => top(z)-.028;
  const rearHeight = baseY(start), frontHeight = baseY(end);
  const shape = [[start,rearHeight+.004],[lerp(start,back,.20),lerp(rearHeight,h,.22)],
    [lerp(start,back,.7),h-(h-rearHeight)*.226],[back,h-.031],
    [lerp(back,front,.24),h-.005],[lerp(back,front,.5),h],[lerp(back,front,.78),h-.009],
    [front,h-.037],[lerp(front,end,.21),h-(h-frontHeight)*.216],
    [lerp(front,end,.78),lerp(frontHeight,h,.224)],[end,frontHeight+.004]];
  const height = z => profile(shape,z);
  const roofEdge = z => {
    const rise = max(0,height(z)-baseY(z));
    return [width(z)*.906-rise*(van?.107:.35),height(z)-min(rise*.36,.069),z];
  };
  const pillarThickness = sport ? .049 : .055;
  const sideAt = (z,t,offset=0) => {
    const [x,y] = roofEdge(z);
    return [lerp(width(z)*.904,x,t)+offset,lerp(baseY(z),y,t),z];
  };
  for (const s of [-1,1]) {
    const mirror = ([x,y,z]) => [s*x,y,z];
    // Continuous roof arc with two curved panes and painted A/C pillars.
    for (const [a,c,mat] of [[start,back,glass],[back,front,paint],[front,end,glass]]) {
      const stations = shape.filter(([z])=>z>=a&&z<=c).map(([z])=>z);
      const strips = stations.map(z=>{
        const [w,y]=roofEdge(z), t=height(z);
        return [[0,t,z],[s*w*.39,t-.003,z],[s*w*.72,t-.011,z],
          [s*(w-pillarThickness),lerp(t,y,.42),z],[s*(w-.017),lerp(t,y,.71),z],[s*w,y,z]];
      });
      b.grid(strips.map(r=>r.slice(0,4)),mat,s<0);
      b.grid(strips.map(r=>r.slice(3)),paint,s<0);
      if (mat === glass) {
        b.line(strips.map(r=>r[3]),.009,black);
        b.line(strips[a===front ? 0 : strips.length-1].slice(0,4),.011,black);
        if (sport && a===start) {
          // Recessed edge frit and narrow demister traces across the backlight.
          for (let k=1;k<11;k++) {
            const z=lerp(start,back,k/11), h=height(z), w=roofEdge(z)[0];
            b.line([[0,h+.001,z],[s*w*.39,h-.002,z],[s*w*.717,h-.01,z],
              [s*(w-.069),h-.024,z]],.00145,black);
          }
        }
      }
    }
    const pillars = type==='tuner' ? [[-.62,-.52]] :
      van ? [[-1.18,-1.08],[-.114,.006]] : [[-.20,-.10]];
    const sideStart = start+(van?.098:sport?.318:.262);
    const sideEnd = end-(van?.202:.129);
    const zcuts = [start,sideStart,...pillars.flat(),sideEnd,end];
    for (let k=1;k<zcuts.length;k++) {
      const a=zcuts[k-1], c=zcuts[k];
      const zs = [a,...shape.map(([z])=>z).filter(z=>a<z&&z<c),c];
      const pane = zs.map(z=>[0,.055,.931,1].map(t=>mirror(sideAt(z,t))));
      if (k===1 || k===zcuts.length-1) b.grid(pane,paint,s>0);
      else {
        b.grid(pane.map(r=>r.slice(1,3)),k%2===0?glass:black,s>0);
        b.grid(pane.map(r=>r.slice(0,2)),black,s>0);
        b.grid(pane.map(r=>r.slice(2)),black,s>0);
        b.line(pane.map(r=>r[0]),.011,sport?satin:chrome);
        b.line(pane.map(r=>r[3]),.011,sport?black:chrome);
      }
    }
    // Side mirrors with supports, indicator strips and rear-facing glass.
    const z = van ? 1.46 : .814, y = baseY(z)+.104, x = W+.047;
    b.line([[s*(W-.119),y-.071,z+.03],[s*x,y,z]],.029,black);
    rotation.setFromEuler(new THREE.Euler(0,s*.18,0));
    b.primitive(mirrorCase,new V(s*x,y,z),new V(.124,.061,.085),sport?black:paint,rotation);
    b.primitive(mirrorCase,new V(s*x,y,z-.051),new V(.105,.047,.023),alloy,rotation);
    b.line([[s*(x-.03),y,z+.081],[s*(x+.061),y,z+.066],[s*(x+.104),y,z+.026]],.007,chrome);
  }
  // Roof antenna and the low strip inside the rear glass.
  if (!van) {
    const fin = [[-.106,.004],[-.074,.063],[-.052,.078],[.063,.015],[.113,.003]];
    const antenna = x=>fin.map(([dz,y])=>[x,h+y-.006,back+.218+dz]);
    b.grid([antenna(-.021),antenna(.021)],paint,true);
    for(const s of [-1,1]) {
      b.grid([antenna(s*.034).map(([x,y,z])=>[x,h-.018,z]),antenna(s*.021)],paint,s<0);
    }
    const z=lerp(start,back,.187);
    b.box(0,height(z)+.007,z,.46,.014,.031,stop,-.38);
  }
}

function details(b,spec) {
  const { type,van,sport,L,W,sill,width,top,roof } = spec;
  const hero = type==='hero', tuned = type==='tuner';
  // A sign of +1 is the front bumper, -1 is the rear.
  function decal(sign,x,y,z,w,h,mat,region) {
    const row = v => [[x-sign*w/2,v,z],[x+sign*w/2,v,z]];
    b.grid([row(y-h/2),row(y+h/2)],mat,true,region);
  }
  function fascia(sign, corners, depth, mat) {
    const z = sign*(L+depth);
    const [[x1,y1],[x2,y2],[x3,y3],[x4,y4]] = corners;
    const n=abs(x2-x1)>.84?10:3;
    const row = (a,b,c,d)=>Array.from({length:n+1},(_,i)=>[lerp(a,c,i/n),lerp(b,d,i/n),z]);
    b.grid([row(x1,y1,x2,y2),row(x4,y4,x3,y3)],mat,sign>0);
  }
  // A graphite grille surround, nested intakes and body-coloured splitter.
  const g = van?.62:sport?.572:.521, bottom = sill+.092;
  const grilleH = van?.726:sport?.521:.56;
  for (const [d,mat,pad] of [[.009,sport?satin:chrome,.022],[.012,gap,0]]) {
    fascia(1,[[-g*.83-pad,bottom-pad],[g*.83+pad,bottom-pad],
      [g+pad,grilleH+pad],[-g-pad,grilleH+pad]],d,mat);
  }
  for(let i=1;i<7;i++) {
    const w=lerp(g*.83,g,i/7);
    b.box(0,lerp(bottom,grilleH,i/7),L+.014,w*1.934,.012,.008,satin);
  }
  for (const s of [-1,1]) {
    const intake = [[.571,bottom],[.771,bottom+.009],[.787,.468],[.639,.455]];
    const orient = points => s>0 ? points : points.map(([x,y])=>[-x,y]).reverse();
    fascia(1,orient(intake),.012,black);
    for(let i=0;i<3;i++)b.box(s*(.694+.008*i),bottom+.043+i*.057,L+.019,.134-.016*i,.012,.014,satin);
    if (sport) {
      b.line([[s*.315,.708,L+.006],[s*.796,.709,L+.009],
        [s*.838,.538,L+.012],[s*.724,.499,L+.009]],.005,black);
      b.line([[s*.586,bottom-.018,L+.026],[s*.795,bottom-.02,L+.029],
        [s*.836,.491,L+.009]],.012,satin);
    }
    const h = van?.758:.633;
    const front = [[.30,h-.046],[.725,h-.072],[.793,h+.047],[.399,h+.043]];
    const rear = [[.341,.624],[.767,.629],[.803,.765],[.305,.752]];
    fascia(1,orient(front),.019,black);
    fascia(-1,orient(rear),.017,darkRed);
    // Light guides follow the outer corner of each lens.
    const day = [[.346,h-.023],[.697,h-.039],[.765,h+.024]];
    const tail = [[.34,.722],[.775,.731],[.731,.656],[.561,.658]];
    b.line(day.map(([x,y])=>[s*x,y,L+.026]),.016,led);
    b.line(tail.map(([x,y])=>[s*x,y,-L-.029]),.017,lamp);
    b.box(s*.61,.69,-L-.027,.145,.013,.012,reverse);
    if (sport) {
      b.line([[s*.36,.748,-L-.033],[s*.776,.754,-L-.034],[s*.81,.743,-L-.035]],.006,lamp);
      b.line([[s*.345,.613,-L-.008],[s*.756,.618,-L-.009],[s*.82,.75,-L-.016]],.007,black);
      for (const z of [-spec.axle,spec.axle]) {
        b.box(s*(W-.034),spec.radius+.003,z-.152,.028,.162,.064,caliper,-.015);
      }
    }
    for (let i=0;i<3;i++) {
      b.box(s*(.484+i*.076),h+.004,L+.023,.052,.032,.013,led);
      b.box(s*(.376+i*.054),.678,-L-.027,.033,.039,.011,stop,0,0,s*.19);
    }
    // Wraparound side markers recessed into each rear quarter.
    for(const end of [-1,1]) {
      const y = end<0?.714:h-.006;
      const outer = [0,.045,.11,.21,.303].map((d,i)=>{
        const z=end*(L-d);
        return [s*(width(z)-.008),y+i*.008,z];
      });
      outer.unshift(end<0?[s*.773,.724,-L-.022]:[s*.757,h+.018,L+.024]);
      b.line(outer,.024,end<0?darkRed:black);
      b.line(outer.map(([x,v,z])=>[x+s*.015,v+.009,z+end*.006]),.009,end<0?lamp:led);
    }
  }
  b.box(0,sill+.028,L-.009,1.61,.048,.114,black);
  b.box(0,sill+.027,L+.052,1.52,.014,.014,hero?cyan:satin);
  if (sport) {
    fascia(1,[[-.275,.572],[.275,.572],[.326,.671],[-.326,.671]],.012,black);
    b.box(0,.647,L+.021,.577,.008,.012,satin);
    decal(1,0,.613,L+.025,.206,.034,plate,badgeRect(type));
  }
  // Rear light bridge, polished lower deck and recessed plate pocket.
  b.box(0,.704,-L-.009,.766,.103,.018,black);
  b.box(0,.723,-L-.026,.736,.017,.012,sport?lamp:chrome);
  decal(-1,0,.681,-L-.027,.307,.041,plate,badgeRect(type));
  b.box(0,.498,-L-.005,.622,.193,.02,satin);
  b.box(0,.494,-L-.018,.582,.166,.023,black);
  for (const s of [-1,1]) {
    b.line([[s*.33,.629,-L-.005],[s*.373,.536,-L-.008],
      [s*.467,.413,-L-.009],[s*.637,.391,-L-.014]],.005,satin);
    b.box(s*.156,.578,-L-.044,.074,.008,.017,plate);
    if (sport) {
      b.line([[s*.805,.745,-L-.017],[s*.79,.838,-L-.01],[s*.724,.898,-L+.048],
        [s*.688,.932,-L+.176],[s*.646,.948,-L+.419]],.005,black);
    }
  }
  for(const end of [-1,1]) {
    const y=end<0?.494:van?.483:.397;
    b.box(0,y,end*(L+.035),.548,.136,.022,black);
    decal(end,0,y,end*(L+.048),.516,.111,plate,plateRect(type));
  }
  // Rear diffuser and twin rolled tailpipes.
  fascia(-1,[[-.763,sill],[.763,sill],[.683,sill+.177],[-.683,sill+.177]],.016,black);
  for (const sign of [-1,1]) {
    b.box(sign*.693,sill+.207,-L-.015,.164,.026,.016,darkRed);
    if (van && sign>0) continue;
    for (let i=0;i<(sport?2:1);i++) {
      const x=sign*(.524+i*.116), y=sill+.079;
      const hoop = (radius,z) => Array.from({length:17},(_,k)=>
        [x+cos(k*PI/8)*radius,y+sin(k*PI/8)*radius,z]);
      const z = -L-.056;
      b.grid([hoop(.056,z+.054),hoop(.055,z),hoop(.048,z-.002)],brushed);
      b.grid([hoop(.048,z-.002),hoop(.045,z+.019),hoop(0,z+.019)],gap);
    }
  }
  if (sport) {
    for (let i=-2;i<=2;i++) b.box(.154*i,sill+.053,-L-.031,.015,.119,.078,satin,-.215);
    b.box(0,sill+.16,-L-.021,.866,.011,.012,hero?cyan:satin);
    for (const s of [-1,1]) {
      b.line([[s*.421,sill+.16,-L-.025],[s*.465,sill+.146,-L-.027],
        [s*.701,sill+.148,-L-.026],[s*.775,sill+.062,-L-.025]],.007,hero?cyan:satin);
    }
    // Boot lip for the hero, adjustable wing with endplates for the tuner.
    const z = -L+.166;
    if (tuned) {
      for(const s of [-1,1]) {
        b.box(s*.524,1.027,z,.047,.219,.076,satin,.18);
        b.box(s*.85,1.156,z,.024,.133,.297,black,.136);
      }
      b.box(0,1.148,z,1.708,.048,.261,black,.165);
      b.box(0,1.166,z-.13,1.69,.018,.022,paint);
    } else {
      const arc=(y,d,w)=>Array.from({length:15},(_,i)=>{
        const t=(i-7)/7;
        return [t*w,top(z)+y-.019*t*t,z+d+.082*t*t];
      });
      b.grid([arc(-.014,-.028,.787),arc(.033,-.066,.776),arc(.045,-.061,.774),
        arc(.039,-.041,.769),arc(.005,.071,.724),arc(-.014,.079,.714)],black);
      b.line(arc(.044,-.059,.774),.004,satin);
    }
  }
  if (van) {
    for(const s of [-1,1]) {
      b.box(s*.653,roof+.011,-.246,.045,.066,2.757,satin);
      b.box(s*(W-.011),.709,-1.364,.027,.029,1.539,black);
      b.box(s*.777,.682,-L-.021,.07,.373,.051,darkRed);
      b.box(s*.777,.734,-L-.052,.041,.211,.022,lamp);
    }
    b.box(0,roof-.043,-L+.113,1.504,.066,.122,black);
    b.box(0,roof-.059,-L+.043,.574,.02,.02,stop);
    b.box(0,.881,-L-.009,.009,.194,.009,black);
    b.line([[0,1.082,-L+.034],[.483,1.129,-L+.038]],.014,black);
  }
}

function service(b,spec) {
  const { type,W,width,roof,top } = spec;
  if (type!=='taxi' && type!=='police') return;
  const patrol = type==='police';
  b.box(0,roof+.025,-.219,patrol?1.118:.581,.065,.289,black);
  if (patrol) {
    for(const s of [-1,1]) {
      const mat=s<0?strobeBlue:strobeRed;
      b.box(s*.392,roof+.106,-.219,.351,.112,.279,mat);
      b.box(s*.391,roof+.165,-.219,.354,.013,.282,satin);
      b.box(s*.212,.492,spec.L+.032,.146,.037,.028,mat);
      b.box(s*.407,.84,-spec.L+.108,.196,.04,.024,mat);
    }
    b.box(0,roof+.106,-.219,.422,.111,.263,plate);
  } else {
    b.box(0,roof+.11,-.219,.536,.156,.212,taxiLamp);
    for(const s of [-1,1]) {
      b.grid([roof+.049,roof+.173].map(y=>[[-s*.196,y,-.219+s*.11],[s*.196,y,-.219+s*.11]]),
        taxiLamp,true,taxiRect);
    }
  }
  for (const s of [-1,1]) {
    // Side stripe and door graphics follow the shoulder line.
    const side = (z,y) => [s*(width(z)+.009),top(z)-y,z];
    const zs = [-2.184,-1.96,-1.48,-1.04,-.88,-.39,.14,.67,.966,1.37,1.83,2.14];
    if (patrol) {
      b.grid(zs.map(z=>[side(z,.082),side(z,.163)]),cobalt,s<0);
      b.grid(zs.map(z=>[side(z,.166),side(z,.195)]),ochre,s<0);
      b.grid([.449,.198].map(y=>[side(.348+s*.523,y),side(.348-s*.523,y)]),plate,true,policeRect);
    } else {
      b.grid(zs.map(z=>[side(z,.096),side(z,.152)]),black,s<0);
      for (let i=-10;i<11;i++) {
        b.box(s*(W+.015),.794,i*.088,.009,.041,.044,plate);
      }
    }
  }
}

function wheel(spec) {
  const b = new Shell(), { sport, radius:r, type } = spec;
  const w = sport?.118:.107, rim = sport?.758:.68, seg = sport?32:24;
  const lathe = (profile, mat) => {
    b.grid(profile.map(([x,h])=>Array.from({length:seg+1},(_,i)=>{
      const a=i*2*PI/seg;
      return [x*w,h*r*cos(a),h*r*sin(a)];
    })),mat,true);
  };
  lathe([[-.96,.64],[-1,.809],[-.909,.97],[-.746,1],[.748,1],[.92,.967],[1,.86],[1,rim]],rubber);
  lathe([[1,rim],[1.01,rim-.026],[.951,rim-.045]],sport?brushed:alloy);
  lathe([[.951,rim-.045],[.26,rim-.045],[.26,0]],black);
  lathe([[.64,.568],[.684,.532],[.684,.217]],satin);
  lathe([[.71,.212],[.91,.185],[.951,.092],[.965,0]],satin);
  if (sport) {
    lathe([[.987,.895],[1.005,.869],[1.008,.863]],black);
    lathe([[.682,.546],[.688,.538],[.688,.522]],brushed);
    lathe([[.962,.082],[.98,.072],[.98,0]],black);
  }
  const count = sport?5:7;
  for (let k=0;k<count;k++) {
    const a = PI*2*k/count;
    const inner = r*.155, outer = (rim-.03)*r;
    const vertex=(x,h,t)=>[x*w,h*cos(a)-t*sin(a),h*sin(a)+t*cos(a)];
    if (sport) b.box(...vertex(.956,.047,0),.014,.012,.012,alloy,a);
    for(const d of sport?[-1,1]:[0]) {
      const edge=(x,h,t,half)=>[vertex(x-.085,h,t-half),vertex(x,h,t-half*.54),
        vertex(x,h,t+half*.54),vertex(x-.085,h,t+half)];
      b.grid([edge(.926,inner,d*.009,sport?.011:.019),
        edge(1.024,r*.38,d*.024,sport?.012:.02),edge(.977,outer,d*.062,sport?.017:.028)],
        type==='tuner'?alloy:brushed);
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

function glowMaterial(signals) {
  return new THREE.ShaderMaterial({
    uniforms:{signals},transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    vertexShader:`
      varying vec2 lens;
      varying vec4 tint;
      uniform vec4 signals;
      void main() {
        vec4 p = modelViewMatrix * vec4(position,1.);
        vec3 normalView = normalMatrix * vec3(0.,0.,sign(position.z));
        float facing = smoothstep(.13,.85,dot(normalView,normalize(-p.xyz)));
        lens = uv;
        tint = position.z>0. ? vec4(.63,.83,1.,.30) : vec4(1.,.044,.017,.29+.45*signals.x);
        tint.a *= facing;
        gl_Position = projectionMatrix*p;
      }
    `,
    fragmentShader:`
      varying vec2 lens;
      varying vec4 tint;
      void main() {
        vec2 d = lens * lens;
        float scatter = .56*exp(-4.9*(d.x+d.y))+.44*exp(-4.9*d.x-28.*d.y);
        gl_FragColor = vec4(tint.rgb,tint.a*scatter);
      }
    `
  });
}

function contactPatch() {
  const canvas = document.createElement('canvas');
  canvas.width=128; canvas.height=256;
  const ctx=canvas.getContext('2d');
  ctx.filter='blur(9px)';
  ctx.fillStyle='rgba(0,0,0,.89)';
  ctx.fillRect(17,19,94,218);
  return new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(canvas),
    color:0x06070d,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
}

// A single draw for distant traffic. Keep the silhouettes, lamp circuits,
// livery and wheel positions, but omit the moving parts and fine chrome.
const tireProxy = new THREE.CylinderGeometry(1,1,1,12);
const hubProxy = new THREE.CircleGeometry(1,10);
function distant(spec) {
  const b = new Shell();
  const {L,W,sill,top,roof:h,sport,van,width,radius:r,axle,type} = spec;
  const rear=van?-L+.06:sport?-1.95:-1.77, front=van?2.03:1.2;
  const a=van?rear+.16:sport?-.764:-.92, c=van?1.13:sport?.26:.35;
  const edge=van?.819:.714;
  for(const s of [-1,1]) {
    const stations=[-L,-L+.2,rear,a,c,front,L-.19,L].sort((x,y)=>x-y);
    b.grid(stations.map(z=>{
      const w=width(z), y=top(z);
      return [[0,y,z],[s*w*.905,y-.028,z],[s*w,y-.109,z],[s*(w-.034),sill,z]];
    }),paint,s<0);
    const ring=(z,rise)=>[[0,rise?h:top(z),z],
      [s*(rise?edge:width(z)*.905),rise?h-.064:top(z)-.028,z]];
    b.grid([ring(rear,false),ring(a,true)],glass,s<0);
    b.grid([ring(a,true),ring(c,true)],paint,s<0);
    b.grid([ring(c,true),ring(front,false)],glass,s<0);
    b.grid([[ring(rear,false)[1],ring(a,true)[1]],
      [ring(front,false)[1],ring(c,true)[1]]],glass,s>0);
    b.line([ring(a,true)[1],ring(rear,false)[1]],.06,paint);
    b.line([ring(c,true)[1],ring(front,false)[1]],.04,paint);
    for (const z of [-axle,axle]) {
      rotation.setFromAxisAngle(new V(0,0,1),PI/2);
      b.primitive(tireProxy,new V(s*(W-.07),r,z),new V(r,.24,r),rubber,rotation);
      rotation.setFromAxisAngle(up,s*PI/2);
      b.primitive(hubProxy,new V(s*(W+.051),r,z),new V(.68*r,.68*r,1),alloy,rotation);
    }
    b.grid([[[-s*(width(s*L)-.034),sill,s*L],[s*(width(s*L)-.034),sill,s*L]],
      [[-s*width(s*L),top(s*L)-.018,s*L],[s*width(s*L),top(s*L)-.018,s*L]]],paint,true);
    b.box(s*.555,.638,L+.021,.405,.066,.04,led);
    b.box(s*.561,.697,-L-.021,.446,.081,.04,lamp);
    if(type==='police') {
      b.box(s*W,.71,0,.041,.231,3.878,cobalt);
      b.box(s*.29,h+.089,-.218,.508,.143,.26,s<0?strobeBlue:strobeRed);
    }
  }
  b.box(0,.49,-L-.02,.478,.108,.038,plate);
  b.box(0,.389,L+.012,1,.22,.046,black);
  b.box(0,sill+.021,0,1.65,.101,L*1.94,gap);
  if (sport) b.box(0,.717,-L-.021,.809,.03,.036,lamp);
  if (type==='taxi') b.box(0,h+.097,-.219,.512,.163,.268,taxiLamp);
  if (type==='tuner') b.box(0,1.148,-L+.166,1.708,.065,.261,black,.165);
  return b.bake(spec);
}

function model(type) {
  if (!cache.has(type)) {
    atlas ||= carAtlas();
    shadowMaterial ||= contactPatch();
    const spec = blueprint(type), b = new Shell();
    lowerBody(b,spec);
    greenhouse(b,spec);
    details(b,spec);
    service(b,spec);
    const shadow = new THREE.PlaneGeometry(spec.W*2.84,spec.L*2.34).rotateX(-PI/2);
    cache.set(type,{spec,body:b.bake(spec),wheels:wheel(spec),glow:lensGlow(spec),shadow,far:distant(spec)});
  }
  return cache.get(type);
}

export async function loadCars() {
  carNames.forEach(model);
}

const colors = {hero:0x34404d,van:0xbabcc2,taxi:0xff9d1f,police:0xfafafa,tuner:0xa4112b};

export function makeCar(type='sedan',color=0x415477) {
  if (!carNames.includes(type)) type='sedan';
  const {spec,body,wheels,glow,shadow,far} = model(type);
  const group = new THREE.Group();
  group.name = type;
  const uniforms = {
    bodyColor: { value:new THREE.Color(arguments[1] ?? colors[type] ?? color) },
    signals: { value:new THREE.Vector4() }
  };
  const material = carMaterial(uniforms,spec.sport);
  const skin = new THREE.Mesh(body,material);
  skin.name='Coachwork';
  skin.castShadow=true;
  skin.receiveShadow=true;
  const halo = new THREE.Mesh(glow,glowMaterial(uniforms.signals));
  halo.name='Lens glow';
  skin.add(halo);
  const tires = new THREE.InstancedMesh(wheels,material,4);
  tires.name='Wheels';
  tires.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const patch = new THREE.Mesh(shadow,shadowMaterial);
  patch.name='Contact shadow';
  patch.position.y=.019;
  const near = new THREE.Group(), lod = new THREE.LOD();
  near.add(skin,tires,patch);
  lod.addLevel(near,0).addLevel(new THREE.Mesh(far,material),34,.12);
  group.add(lod);
  motion.set(group, {spec,uniforms,tires,skin,near,roll:0,time:0,angle:NaN,lastSpeed:0});
  updateCar(group,0,0,0,false);
  return group;
}

export function setCarColor(group,hex) {
  motion.get(group).uniforms.bodyColor.value.set(hex);
}

const wheelEuler = new THREE.Euler(0,0,0,'YXZ');
const unit = new V(1,1,1);
export function updateCar(group,dt,speed,steer,braking,siren=false) {
  const state = motion.get(group);
  const {spec,uniforms,tires} = state;
  state.time += dt;
  const pulse = (state.time*2.9)%1;
  const flash = siren && (pulse%.5 < .136 || (pulse%.5 > .201 && pulse%.5 < .339));
  uniforms.signals.value.set(braking?1:0,flash && pulse<.5?1:0,flash && pulse>=.5?1:0,speed<-.55?1:0);
  const acceleration = dt>0 ? (speed-state.lastSpeed)/dt : 0;
  state.lastSpeed=speed;
  if (dt>0 && !state.near.visible) return;
  const pitch = trim(-acceleration*.0015,-.016,.027);
  state.skin.rotation.x=dt>0?lerp(state.skin.rotation.x,pitch,1-Math.exp(-8.2*dt)):0;
  // Match the car's turn-rate curve. The inner wheel follows the tighter arc.
  const base=2*spec.axle, track=spec.W-(spec.sport?.118:.115);
  const rate=max(.68,1.92-abs(speed)*.022);
  const angle=trim(steer,-1,1)*min(.495,Math.atan2(base*rate,max(5,abs(speed))));
  if (angle===state.angle && abs(speed)<.001) return;
  state.angle=angle;
  state.roll=(state.roll+speed*dt/spec.radius)%(PI*2);
  for(let i=0;i<4;i++) {
    const side = i%2===0 ? 1 : -1, front=i<2;
    point.set(side*track,spec.radius,(front?1:-1)*spec.axle);
    const turn=front?Math.atan2(sin(angle),cos(angle)-side*track/base*sin(angle)):0;
    wheelEuler.set(state.roll*side, (side<0?PI:0)+turn,0,'YXZ');
    transform.compose(point,rotation.setFromEuler(wheelEuler),unit);
    tires.setMatrixAt(i,transform);
  }
  tires.instanceMatrix.needsUpdate=true;
}
