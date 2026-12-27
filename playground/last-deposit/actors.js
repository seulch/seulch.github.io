// Last Deposit — character rigs, clothing and in-place locomotion. Units are metres.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

const { PI, sin, cos, min, max, acos, atan2, hypot, abs } = Math;
const TAU = 2 * PI;
const { lerp, clamp, smoothstep } = THREE.MathUtils;
const models = ['joon', 'mina', 'tae', 'patrol', 'elder', 'student'];
const assets = new Map(), wardrobes = new Map(), rigs = new WeakMap();
let preload, patches;

// All variants share geometry, textures, and shader programs. Only the joint transforms
// and animation clocks are per-instance. All imports are relative to this module.
export async function loadActors() {
  if (!preload) {
    const loader = new GLTFLoader();
    preload = Promise.all(models.map(async name => {
      const src = new URL('./actors/' + name + '.glb', import.meta.url).href;
      const { scene } = await loader.loadAsync(src);
      const body = scene.getObjectByName('Character');
      body.material.map.anisotropy = 4;
      // Avoid a full CPU skinning pass for bounding volumes when a pose changes.
      body.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .80, 0), 1.32);
      body.castShadow = body.receiveShadow = true;
      assets.set(name, scene);
    })).catch(e => { preload = null; throw e; });
  }
  await preload;
}

// The original jacket insignia and lettering use the rest-pose coordinates for UVs,
// so they flex with the fabric and never float in front of the character.
function patchAtlas() {
  if (patches) return patches;
  const c = document.createElement('canvas');
  c.width = 512; c.height = 1024;
  const ctx = c.getContext('2d');
  const amber = '#ff872c', cream = '#ffe7b5';
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = amber;
  ctx.fillStyle = amber;
  ctx.lineWidth = 8;
  ctx.beginPath(); ctx.arc(256,217,183,0,TAU); ctx.stroke();
  ctx.beginPath(); ctx.arc(256,217,161,0,TAU); ctx.fill();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.moveTo(74,239); ctx.lineTo(185,139); ctx.lineTo(216,167);
  ctx.lineTo(265,111); ctx.lineTo(397,241); ctx.lineTo(423,244);
  ctx.lineTo(423,302); ctx.lineTo(82,302); ctx.closePath(); ctx.fill();
  for (let y = 269; y < 388; y += 28) ctx.fillRect(67,y,380,11);
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = cream;
  ctx.beginPath(); ctx.moveTo(186,225); ctx.lineTo(265,132); ctx.lineTo(317,186);
  ctx.lineTo(275,163); ctx.lineTo(264,178); ctx.lineTo(252,167); ctx.fill();
  ctx.strokeStyle = amber; ctx.lineWidth = 11;
  ctx.beginPath(); ctx.moveTo(95,251); ctx.lineTo(410,251); ctx.stroke();
  ctx.font = 'bold 46px sans-serif';
  ctx.fillText('한  강',256,462);
  ctx.fillStyle = '#07172d'; ctx.fillRect(12,664,488,213);
  ctx.strokeStyle = '#bfd7f0'; ctx.lineWidth = 6; ctx.strokeRect(19,671,474,199);
  ctx.fillStyle = '#ebf9ff'; ctx.font = '900 87px sans-serif';
  ctx.fillText('경  찰',256,764);
  ctx.font = 'bold 84px sans-serif'; ctx.fillText('POLICE',256,851);
  patches = new THREE.CanvasTexture(c);
  patches.colorSpace = THREE.SRGBColorSpace;
  patches.anisotropy = 4;
  return patches;
}

// Garment tones are in sRGB. We retain the source weave, folds, shadows, and skin.
const jackets = [
  [0x283140,0x384c65], [0x9c3024,0x242737], [0x15686f,0x252e38],
  [0xd4d1c9,0x2e4661], [0x1b2130,0x1b1f27], [0xad6923,0x2b3443]
];
const street = [
  [0xcaa05e,0x373945], [0x85aaca,0x353846], [0xa46471,0x254663],
  [0x3d615c,0x545965], [0x8892a8,0x343849], [0x6c5343,0x34333a],
  [0xc9c1bd,0x345072], [0x425372,0x4b4241]
];

function clothing(model, role, index) {
  index %= role === 'civilian' ? street.length : role === 'player' ? jackets.length : 1;
  const key = [model,role,index].join('/');
  if (wardrobes.has(key)) return wardrobes.get(key);
  const material = assets.get(model).getObjectByName('Character').material.clone();
  material.name = key;
  const offDuty = role === 'civilian';
  const pair = offDuty ? street[index % street.length] : role === 'player' ? jackets[index % jackets.length]
    : role === 'mina' ? [0xa95736,0x314965] : role === 'tae' ? [0x273340,0x58606c]
    : [0x203350,0x202736];
  const patch = role === 'player' ? 1 : role === 'police' ? 2 : 0;
  const garment = {
    // original garment luminance, trouser luminance, cuff and hem heights
    joon:[.72,.016,.859,.868], mina:[.48,.258,.801,.811], tae:[.026,.30,.856,.855],
    patrol:[.027,.021,1.21,1.10], elder:[.28,.087,.884,.86], student:[.69,.02,.85,.797]
  }[model];
  material.roughness = role === 'player' ? .65 : .84;
  material.customProgramCacheKey = () => 'last-deposit-clothing';
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      jacket: {value:new THREE.Color(pair[0])}, denim: {value:new THREE.Color(pair[1])},
      fabric: {value:new THREE.Vector4(...garment)}, insignia:{value:patch},
      patchMap:{value:patchAtlas()}
    });
    shader.vertexShader = `
      varying vec3 restPoint;
      attribute vec2 _cloth;
      varying vec2 clothZone;
    ` + shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      restPoint = position;
      clothZone = _cloth;
    `);
    shader.fragmentShader = `
      varying vec3 restPoint;
      varying vec2 clothZone;
      uniform vec3 jacket, denim;
      uniform vec4 fabric;
      uniform sampler2D patchMap;
      uniform float insignia;
    ` + shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      vec3 base = diffuseColor.rgb;
      vec3 p = restPoint;
      float y = p.y;
      float lightness = dot(base, vec3(.2126, .7152, .0722));
      float sleeve = clothZone.x;
      float lining = clothZone.y;
      float rim = mix(fabric.w, fabric.z, sleeve);
      float jacketArea = smoothstep(rim-.008,rim+.013,y) * (1.-smoothstep(1.524,1.548,y));
      float trousers = (1.-sleeve) * (1.-smoothstep(rim-.02,rim+.004,y))*smoothstep(.101,.136,y);
      // Preserve the undershirt, exposed skin, and hair. Keep the police belt intact.
      float shirt = 0.;
      if (insignia < 1.5 && fabric.z > .83) {
        shirt = (1.-smoothstep(.045,.077,abs(p.x))) * smoothstep(-.015,.024,p.z)
          * smoothstep(.42,.79,lightness);
      }
      float skin = smoothstep(.019,.082,base.r-base.b) * smoothstep(.05,.17,base.r);
      if (sleeve>.5 && y<fabric.z+.04) jacketArea *= 1.-skin;
      if (y>1.408) {
        float neck = 1.-smoothstep(.055,.086,abs(p.x));
        jacketArea *= 1. - skin*neck*smoothstep(1.441,1.479,y);
      }
      float textile = clamp(lightness/fabric.x,.18,1.9);
      float twill = clamp(lightness/fabric.y,.18,1.9);
      vec3 top = jacket * textile * (.72 + .3 * textile);
      // Thin woven herringbone, attenuated in the distance.
      vec2 weaveUV = vec2(p.x+p.z, y) * 1600.;
      float weave = sin(weaveUV.x)*sin(weaveUV.y);
      top *= 1. + .045 * weave * (1.-smoothstep(.35,2.,fwidth(weaveUV.y)));
      if (insignia > 1.5) {
        jacketArea *= smoothstep(1.093,1.154,y) * (1.-skin);
        trousers *= 1.-smoothstep(.905,.945,y);
      }
      if (fabric.z < .83) {
        // Mina's hair and crossbody strap cross her jumper.
        jacketArea *= smoothstep(.035,.175,lightness);
      }
      diffuseColor.rgb = mix(base, top, jacketArea*(1.-shirt));
      diffuseColor.rgb = mix(diffuseColor.rgb, denim*twill, trousers);
      vec3 seamColor = mix(denim, jacket, smoothstep(rim-.028,rim+.005,y));
      if (insignia>1.5 && y>1.05 && y<1.3 && sleeve<.5 && abs(p.x)>.13) {
        diffuseColor.rgb = mix(diffuseColor.rgb,jacket*.67,skin);
      }
      diffuseColor.rgb = mix(diffuseColor.rgb,seamColor*.63,lining*(1.-smoothstep(1.27,1.33,y)));
      if (insignia>.5 && insignia<1.5) {
        // Knit cuffs, piping, and the stitched yoke follow the rest-pose garment.
        float ax = abs(p.x);
        float band = abs(y-mix(.901,.89,sleeve));
        float line = 1.-smoothstep(.001,.003,abs(band-.006));
        float upper = (1.-smoothstep(.022,.027,band));
        float knit = .67+.055*cos((p.x+p.z)*560.);
        diffuseColor.rgb = mix(diffuseColor.rgb,top*knit,upper*jacketArea);
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.81,.223,.03),line*jacketArea*.76);
        float shoulder = abs(y-1.415+.125*ax);
        float piping = 1.-smoothstep(.001,.0038,shoulder);
        float rib = 1.-smoothstep(.002,.004,abs(shoulder-.006));
        diffuseColor.rgb *= 1. + jacketArea*(.66*piping-.32*rib)*(1.-shirt);
        if (sleeve>.5 && ax>.218) {
          float sleeveBadge = (1.-smoothstep(.032,.037,abs(y-1.278))) * (1.-smoothstep(.034,.041,abs(p.z+.063)));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.028,.033,.042),sleeveBadge);
          float bar = 1.-smoothstep(.002,.005,abs(abs(y-1.277)-.009));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.76,.23,.04),sleeveBadge*bar);
        }
        if (p.z<-.031 && y<.865 && y>.70 && sleeve<.5) {
          vec2 pocket = vec2((ax-.096)*.95,y-.80+.095*(ax-.10));
          float edge = max(abs(pocket.x)-.055,max(pocket.y-.044,-pocket.y-.062+.31*abs(pocket.x)));
          diffuseColor.rgb *= 1.-.16*(1.-smoothstep(-.001,.003,edge));
          diffuseColor.rgb += vec3(.038,.029,.02)*(1.-smoothstep(.0008,.002,abs(edge)));
        }
        if (y<.13) {
          float sole = smoothstep(.022,.029,y);
          float heel = 1.-smoothstep(-.07,-.019,p.z);
          float edge = 1.-smoothstep(.001,.004,abs(y-.034));
          float stripe = 1.-smoothstep(.006,.011,abs(p.z-.032+1.04*(y-.061)));
          diffuseColor.rgb *= mix(vec3(.69,.72,.79),vec3(.36,.41,.5),sole);
          diffuseColor.rgb = mix(diffuseColor.rgb,jacket,sole*max(heel,stripe)*.91);
          diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.665,.206,.028),edge*.87);
        }
      }
      vec3 ink = vec3(0.);
      if (insignia>.5 && p.z<-.04 && sleeve<.5) {
        vec2 tuv = vec2(.5-p.x/.30, .5+(y-1.253)/.30);
        if (insignia>1.5) tuv = vec2(.5-p.x/.278, .5+(y-1.30)/.278);
        if(min(tuv.x,tuv.y)>=0. && max(tuv.x,tuv.y)<=1.) {
          tuv.y = (tuv.y + step(insignia,1.5))*.5;
          vec4 inkSample = texture2D(patchMap,tuv);
          ink = inkSample.rgb*inkSample.a;
          diffuseColor.rgb = mix(diffuseColor.rgb, inkSample.rgb*(.65+.35*textile),inkSample.a);
        }
      }
    `).replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      totalEmissiveRadiance += ink*.22;
    `);
  };
  wardrobes.set(key,material);
  return material;
}

export function setOutfit(group, index = 0) {
  const rig = rigs.get(group);
  if (!rig) return;
  rig.index = Math.abs(Math.trunc(index) || 0);
  rig.body.material = clothing(rig.model, rig.role, rig.index);
}

export function makeActor(role = 'player', variant = 0) {
  const v = Math.abs(variant|0);
  const model = role === 'civilian' ? ['elder','student','mina','tae','student','elder','mina','joon'][v%8]
    : role === 'police' ? 'patrol' : role === 'tae' ? 'tae' : role === 'mina' ? 'mina' : 'joon';
  if (!assets.has(model)) throw new Error('Call await loadActors() before makeActor().');
  const group = new THREE.Group();
  group.name = role;
  const person = clone(assets.get(model));
  group.add(person);
  const body = person.getObjectByName('Character');
  const bones = Object.fromEntries(body.skeleton.bones.map(b => [b.name,b]));
  const h = role === 'civilian' ? [.945,.979,.93,1.013,1.03,.98,.965,1.027][v%8]
    : model === 'mina' ? .944 : model === 'patrol' ? .972 : model === 'tae' ? 1.014 : 1;
  person.scale.set(h * (role === 'civilian' ? 1+(v%3-1)*.055 : 1),h,h);
  const sides = ['L','R'].map((s,i) => {
    const arm=bones['Arm'+s], elbow=bones['Forearm'+s], hand=bones['Hand'+s];
    const thigh=bones['Thigh'+s], calf=bones['Calf'+s], foot=bones['Foot'+s];
    const a=calf.position, b=foot.position;
    return {
      arm, elbow, hand, thigh, calf, foot, sign:i ? -1 : 1,
      armDir:elbow.position.clone().normalize(), foreDir:hand.position.clone().normalize(),
      armLen:elbow.position.length(), foreLen:hand.position.length(),
      upper:hypot(a.y,a.z), lower:hypot(b.y,b.z), first:atan2(a.z,-a.y), second:atan2(b.z,-b.y),
      drop:-a.y-b.y, offset:a.z+b.z
    };
  });
  const rig = {role, model, body, bones, sides, y:bones.Pelvis.position.y, z:bones.Pelvis.position.z,
    cycle:(v*.381966)%1, time:v*1.711, speed:0, pose:null};
  group.userData.weapon = 'pistol';
  rigs.set(group,rig);
  setOutfit(group,v);
  animateActor(group,0,0);
  return group;
}

// A contact phase moves the foot backwards at ground speed. A shorter contact and
// higher heel recovery turn the walk into a jog without swapping animation clips.
function stride(leg, phase, amount, running, reach, stance, bob) {
  const {upper:a,lower:b,sign} = leg;
  const contact = phase < stance;
  const t = contact ? phase/stance : (phase-stance)/(1-stance);
  const arc = sin(PI*t);
  const swing = contact ? 0 : arc;
  const toe = contact
    ? -.15 * (1-smoothstep(t,0,.22)) + (.49+.28*running)*smoothstep(t,.62,1)
    : (.49+.28*running)*(1-smoothstep(t,.10,.86)) - .15*smoothstep(t,.72,1);
  const rise = (contact ? 0 : (.076+.245*running)*swing*(1.35-.72*t))
    + .208*max(0,sin(toe)) + .049*max(0,-sin(toe));
  const z = leg.offset + reach*(contact ? 1-2*t : -cos(PI*t)) - .11*running*swing;
  const y = leg.drop + bob - rise;
  const dist = clamp(hypot(y,z),abs(a-b)+.001,a+b-.0001);
  const knee = acos(clamp((dist*dist-a*a-b*b)/(2*a*b),-1,1));
  const up = atan2(z,y)+atan2(b*sin(knee),a+b*cos(knee));
  const thighX = (leg.first-up)*amount;
  const calfX = (leg.second-leg.first+knee)*amount;
  leg.thigh.rotation.set(thighX,sign*amount*.03,-sign*amount*(.068+.045*running));
  leg.calf.rotation.set(calfX,0,0);
  leg.foot.rotation.set(toe*amount-thighX-calfX,-sign*amount*.155,sign*amount*.055);
}

export function animateActor(group, dt, speed, pose = 'walk') {
  const r = rigs.get(group);
  if (!r) return;
  const {Pelvis:hips,Spine:spine,Chest:chest,Neck:neck,Head:head} = r.bones;
  const seated = pose === 'sit', aiming = pose === 'aim', down = pose === 'down';
  const target = seated || down ? 0 : abs(speed || 0);
  const step = clamp(dt||0,0,.1);
  r.speed = r.pose !== pose || !step ? target : lerp(r.speed, target, 1-Math.exp(-step*15));
  if (pose !== r.pose) r.jab = 0;
  r.pose = pose;
  r.time += step;
  const amount = smoothstep(r.speed,.01,1.02);
  const running = smoothstep(r.speed,1.55,3.75);
  const hz = lerp(.81+.22*min(r.speed,1.9),1.34+.1*min(r.speed,6),running);
  const stance = lerp(.598,.35,running);
  const reach = min(.36+.04*running,r.speed*stance/(2*hz));
  r.cycle = (r.cycle+step*hz*min(1,r.speed*2))%1;
  const wave = TAU*r.cycle, lead = cos(wave)*amount, cross = sin(wave)*amount;
  const breath = sin(r.time*2.86), still = 1-amount;
  const bob = lerp(-.021-.031*cos(wave*2-.48),-.034-.047*sin(wave*2),running)*amount
    -.001*still;
  hips.position.set(.028*cross + .007*still*sin(r.time*1.12), r.y+bob,r.z);
  hips.rotation.set(0,-.083*lead,.034*cross);
  spine.rotation.set(.055+.155*running+.008*breath,.087*lead,-.047*cross);
  chest.rotation.set(-.023+.011*breath,.112*lead,.015*cross);
  neck.rotation.set(-.03-.08*running,-.062*lead,0);
  head.rotation.set(.014*sin(r.time*1.78)-.071*running,-.045*lead+.085*still*sin(r.time*.8),0);
  if (seated) {
    hips.position.set(0,.493,r.z);
    hips.rotation.set(-.075,0,0);
    spine.rotation.x = .131; chest.rotation.x = -.082;
  } else if (down) {
    hips.position.set(0,.171,-.01);
    hips.rotation.set(-PI*.5,.04,.015);
    spine.rotation.set(.035,0,.047); chest.rotation.set(.035,0,0);
    neck.rotation.set(0,.15,0); head.rotation.set(-.045,.5,0);
  }
  for (const leg of r.sides) {
    const {arm,elbow,hand,thigh,calf,foot,sign:d} = leg;
    hand.scale.y = 1;
    stride(leg,(r.cycle+(d===1 ? 0 : .5))%1,amount,running,reach,stance,bob);
    arm.rotation.set(.055+.21*running + d*(.392+.357*running)*lead,
      -d*(.075+.11*running), d*((r.model==='patrol'?-.12:.013)+.042*amount),'XYZ');
    elbow.rotation.set(-.087-.29*amount-.865*running-.09*d*lead,0,-d*.036);
    hand.rotation.set(.033+.065*amount,d*.035,0);
    if (seated) {
      thigh.rotation.set(-1.46,-d*.047,d*.08);
      calf.rotation.set(1.32,0,0); foot.rotation.set(.202,0,0);
      arm.rotation.set(-.855,-d*.13,d*.033,'YXZ');
      elbow.rotation.set(-.806,0,-d*.094); hand.rotation.x = .23;
    } else if (aiming) {
      head.rotation.x = .045;
    } else if (down) {
      thigh.rotation.set(-.055+d*.041,.04,d*.12);
      calf.rotation.set(.08,0,0); foot.rotation.set(.28,d*.36,0);
      arm.rotation.set(-.018,0,d*(d===1?.54:.87),'XYZ');
      elbow.rotation.set(-.135,0,d*.12); hand.rotation.set(.07,.12,0);
    }
  }
  r.crouch=lerp(r.crouch||0,group.userData.crouching?1:0,1-Math.exp(-step*14));
  if(r.crouch>.002){
    const k=r.crouch;
    hips.position.y-=.266*k;hips.position.z-=.095*k;spine.rotation.x+=.31*k;neck.rotation.x-=.24*k;
    for(const leg of r.sides){
      leg.thigh.rotation.x-=.91*k;leg.calf.rotation.x+=1.65*k;leg.foot.rotation.x-=.74*k;
    }
  }
  carry(group,r,pose,step);
}

// Props share a vertex-coloured mesh per silhouette. They track the upper body and
// can be equipped without loading another model or duplicating its geometry.
const props = new Map();
const gunmetal = 0x303a45, graphite = 0x181d24, alloy = 0x687584, grip = 0x4a3930;
const propMaterial = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.51,metalness:.46});
function equipment(kind) {
  if (!props.has(kind)) {
    const positions=[],normals=[],colors=[],indices=[];
    function piece(g, color, x,y,z, pitch=0) {
      g.rotateX(pitch);g.translate(x,y,z);
      const start=positions.length/3, tone=new THREE.Color(color);
      positions.push(...g.attributes.position.array);
      normals.push(...g.attributes.normal.array);
      for (let i=0;i<g.attributes.position.count;i++) colors.push(tone.r,tone.g,tone.b);
      for (const i of g.index.array) indices.push(i+start);
      g.dispose();
    }
    const box=(x,y,z,w,h,l,c,p)=>piece(new THREE.BoxGeometry(w,h,l),c,x,y,z,p);
    const tube=(y,z,a,b,l,c,p=PI/2)=>piece(new THREE.CylinderGeometry(a,b,l,10),c,0,y,z,p);
    if (kind==='bat') {
      tube(.19,0,.041,.016,.585,0x8d9ba9,0);
      tube(.539,0,.038,.041,.114,0xa9b9cb,0);
      tube(-.128,0,.018,.018,.224,graphite,0);
      tube(-.245,0,.025,.025,.019,grip,0);
      tube(-.03,0,.019,.019,.022,0xce7137,0);
    } else if (kind==='heavy') {
      box(0,.058,.018,.045,.091,.123,gunmetal);
      box(0,-.019,-.025,.045,.14,.054,grip,.242);
      tube(.061,.025,.043,.043,.081,alloy);
      tube(.079,.155,.017,.017,.196,gunmetal);
      box(0,.057,.151,.034,.028,.191,alloy);
      box(0,.099,.23,.012,.019,.023,graphite);
      box(0,.011,.027,.016,.014,.074,gunmetal);
    } else if (kind==='pistol') {
      box(0,.064,.067,.042,.046,.228,gunmetal);
      box(0,.033,.052,.036,.022,.168,graphite);
      box(0,-.008,-.01,.037,.12,.052,graphite,.2);
      box(0,.006,.035,.018,.014,.061,gunmetal);
      box(0,.016,.062,.015,.034,.012,gunmetal);
      box(0,.09,.16,.011,.012,.01,alloy);
      tube(.065,.184,.014,.014,.011,graphite);
      for(let k=0;k<4;k++) box(0,.068,-.031+k*.009,.043,.032,.003,graphite);
    } else {
      const compact=kind==='smg', pump=kind==='shotgun';
      const length=compact?.411:pump?.656:.56;
      const front=pump?grip:graphite;
      box(0,.035,.076,.065,.083,.278,gunmetal);
      box(0,.068,.028,.057,.038,.238,graphite);
      box(0,-.021,0,.048,.144,.061,graphite,.25);
      box(0,.046,-.123,.047,.051,.203,gunmetal);
      box(0,.021,-.227,.063,.091,.136,pump?grip:graphite);
      box(0,.007,-.292,.068,.128,.025,graphite);
      tube(.052,(length+.16)/2, .018, .018,length-.16,gunmetal);
      tube(.052,length,.024,.024,.056,graphite);
      if (pump) tube(.008,.344,.017,.017,.327,alloy);
      else {
        box(0,-.069,.106,.052,.184,.067,graphite,-.134);
        box(0,.105,.041,.038,.039,.078,gunmetal);
        tube(.121,.041,.028,.028,.119,graphite);
      }
      const fore=compact?.13:.204;
      box(0,.035,.181+fore*.5,.069,.07,fore,front);
      for(let i=0;i<6;i++) box(0,.029,.197+i*fore*.142,.073,.059,.006,gunmetal);
      box(0,.091,length-.081,.019,.047,.017,graphite);
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    g.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    g.setIndex(indices);
    props.set(kind,g);
  }
  const mesh = new THREE.Mesh(props.get(kind),propMaterial);
  mesh.name = kind;
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

const towards = new THREE.Vector3(), bend = new THREE.Vector3(), below = new THREE.Vector3();
const lowerQ = new THREE.Quaternion(), palmQ = new THREE.Quaternion();
const order = new THREE.Euler();
// Two-bone reach solved in the upper body's coordinates. The elbow pole is slightly
// out to the side, so differently proportioned sleeves still meet at one grip.
function reachHand(side,x,y,z,pitch=-.85) {
  const {arm,elbow,hand,sign,armDir,foreDir,armLen:a,foreLen:b} = side;
  towards.set(x,y,z).sub(arm.position);
  const len = clamp(towards.length(),abs(a-b)+.001,a+b-.002);
  towards.normalize();
  const axial = (len*len+a*a-b*b)/(2*len);
  bend.set(sign*.48,-1,-.16);
  bend.addScaledVector(towards,-bend.dot(towards)).normalize();
  bend.multiplyScalar(Math.sqrt(max(0,a*a-axial*axial))).addScaledVector(towards,axial);
  below.copy(towards).multiplyScalar(len).sub(bend);
  arm.quaternion.setFromUnitVectors(armDir,bend.normalize());
  lowerQ.setFromUnitVectors(foreDir,below.normalize());
  elbow.quaternion.copy(arm.quaternion).invert().multiply(lowerQ);
  palmQ.setFromEuler(order.set(pitch,-sign*.19,-sign*.28,'YXZ'));
  hand.quaternion.copy(lowerQ).invert().multiply(palmQ);
  hand.scale.y = .65;
}

function carry(group,rig,pose,dt) {
  const punch = pose==='punch', engaged = pose==='aim' || punch;
  const requested = group.userData.weapon || 'pistol';
  const kind = ['bat','smg','shotgun','rifle','heavy'].includes(requested) ? requested : 'pistol';
  const bat = kind==='bat';
  const holstered = !engaged || (punch&&!bat) || requested==='fists';
  if (rig.item) rig.item.visible = !holstered;
  if (!engaged) return;
  if (!holstered && rig.item?.name!==kind) {
    if (rig.item) rig.item.removeFromParent();
    rig.item = equipment(kind);
    rig.bones.Chest.add(rig.item);
  }
  const item = rig.item;
  if (punch || requested==='fists') {
    rig.jab += dt;
    const hit = punch ? sin(PI*clamp(rig.jab/.266,0,1)) : 0;
    const arm = -1;
    rig.bones.Chest.rotation.y = -.25*hit;
    rig.bones.Spine.rotation.x += hit*.09;
    if (!bat) {
      for (const a of rig.sides) {
        const ext = a.sign===arm ? hit : 0;
        reachHand(a,a.sign*(.129-.082*ext),.141+.031*ext,.229+.284*ext,-1.22);
      }
      return;
    }
  }
  if (bat) {
    const swing=punch?sin(PI*clamp(rig.jab/.32,0,1)):0;
    item.position.set(-.21+.258*swing,.096,.274+.168*swing);
    item.rotation.set(.23+1.38*swing,.57*swing,.25);
    for (const side of rig.sides) {
      const hand = side.sign>0 ? -.09 : -.16;
      towards.set(0,hand,0).applyQuaternion(item.quaternion).add(item.position);
      reachHand(side,towards.x+side.sign*.04,towards.y+.022,towards.z-.039);
    }
  } else if (kind==='pistol' || kind==='heavy') {
    item.position.set(0,.142,.51);
    for (const side of rig.sides) reachHand(side,side.sign*.039,.163,.454);
  } else {
    item.position.set(-.057,.151,.297);
    reachHand(rig.sides[1],-.084,.166,.245);
    reachHand(rig.sides[0],-.025,.144,.489,-1.25);
  }
}
