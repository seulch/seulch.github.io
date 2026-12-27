// One skinned batch per nearby passerby. Each profile is trimmed to its own
// model's bind-pose measurements, and the whole batch reuses its skeleton.
import * as T from 'three';
import {shadeStandard} from '../street-shadows.js';

const {PI,sin,cos,max,min,abs,sign}=Math;
const V=T.Vector3,cache=new Map();
const grain={value:null};
const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.77,metalness:0,envMapIntensity:.55,side:T.DoubleSide});
material.onBeforeCompile=s=>{
  s.uniforms.streetGrain=grain;
  s.vertexShader='varying vec3 panelPoint;\n'+s.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    panelPoint=position;
  `);
  s.fragmentShader='varying vec3 panelPoint; uniform sampler2D streetGrain;\n'+s.fragmentShader
    .replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 panelUV=vec2(panelPoint.x+.78*panelPoint.z,panelPoint.y);
      vec2 weave=texture2D(streetGrain,panelUV*2.65).rg-.5;
      float fold=.067*sin(panelPoint.y*84.+sin(panelPoint.x*39.)+panelPoint.z*16.);
      diffuseColor.rgb*=1.+.24*weave.x+.18*weave.y+fold;
    `);
  shadeStandard(s);
};
const power=(x,k)=>sign(x)*abs(x)**k;
function makeTrim(r){
  const {body,model,look}=r,{code,jacket,trim}=look;
  const joints=body.skeleton.bones.map(b=>b.name);
  const pos=[],colors=[],joint=[],weight=[],ix=[];
  const bind=name=>joints.indexOf(name);
  const dye=new T.Color();
  function vertex(x,y,z,tone,bone,c){
    pos.push(x,y,z);
    dye.setHex(c);colors.push(dye.r*tone,dye.g*tone,dye.b*tone);
    if(bone==='Coat'){
      const lower=min(1,max(0,(.915-y)/.33));
      const upper=min(1,max(0,(y-.97)/.32));
      const mid=(1-upper)*(1-lower),b=min(1,max(0,.5+5*x));
      joint.push(bind('Chest'),bind('Pelvis'),bind('ThighL'),bind('ThighR'));
      weight.push(upper,mid,lower*b,lower*(1-b));
    }else{
      joint.push(bind(bone),0,0,0);weight.push(1,0,0,0);
    }
  }
  function link(i,n){
    for(let k=0;k<n;k++){
      const a=i+k,b=i+(k+1)%n;
      ix.push(a,b,a+n,b,b+n,a+n);
    }
  }
  // y, width and depth radii, forward offset, edge shade, centre x.
  function shell(rows,c,bone='Head',shape=1,n=20,tilt=0){
    for(let i=0;i<rows.length;i++){
      const [y,w,d,z,tone=1,x=0]=rows[i],first=pos.length/3;
      for(let k=0;k<n;k++){
        const a=k*2*PI/n,u=power(sin(a),shape),v=power(cos(a),shape);
        const seam=.982+.018*sin(6*a+i*.26);
        vertex(x+w*u*seam,y+tilt*u,z+d*v*seam,tone*(.91+.09*v),bone,c);
      }
      if(i)link(first-n,n);
    }
  }
  function pipe(path,size,c,bone='Head',segments=10,flat=1){
    const line=new T.CatmullRomCurve3(path.map(p=>new V(...p)));
    const {normals,binormals}=line.computeFrenetFrames(segments,false);
    const n=6,p=new V();
    for(let i=0;i<=segments;i++){
      const first=pos.length/3,center=line.getPointAt(i/segments);
      for(let j=0;j<n;j++){
        const angle=j*2*PI/n;
        p.copy(center).addScaledVector(normals[i],size*cos(angle)).addScaledVector(binormals[i],size*flat*sin(angle));
        vertex(p.x,p.y,p.z,.94+.06*cos(angle),bone,c);
      }
      if(i)link(first-n,n);
    }
  }
  const long=model==='mina',old=model==='elder',w=long?.117:old?.114:.104,z=long?-.026:-.009;
  const black=0x25272a,metal=0x978779,ink=0x22232a;
  if(code.includes('K')){
    // Ribbed fold, rolled edge and gathered crown.
    const wool=look.id%3===0?0x414042:trim;
    shell([[1.667,w-.007,.126,z,.45],[1.668,w+.005,.137,z,.74],[1.711,w+.008,.137,z,1.11],
      [1.717,w+.007,.136,z,.8],[1.718,w,.129,z,.62],[1.755,w-.006,.119,z,1.05],
      [1.79,.073,.091,z-.014,1],[1.808,.032,.042,z-.031,.86],[1.811,0,0,z-.034,.67]],wool,'Head',.91,24,.005);
    shell([[1.673,w+.006,.139,z,.77],[1.678,w+.007,.14,z,.94]],wool,'Head',.91,24,.005);
    shell([[1.69,.015,.003,z+.134,.6,.024],[1.706,.015,.003,z+.133,.91,.024]],0xb6a990,'Head',.51,8);
  }else if(code.includes('C')){
    const cap=look.id%3===0?trim:0x2f3540;
    shell([[1.672,w,.127,z,.51],[1.68,w+.005,.128,z,.95],[1.716,w+.003,.128,z,1.03],
      [1.766,.088,.099,z-.002],[1.79,.05,.062,z,.98],[1.798,.01,.014,z],[1.801,0,0,z]],cap,'Head',.87,24);
    // Curved bill with a narrow lighter sandwich edge.
    const first=pos.length;
    shell([[1.666,0,0,.154,.42],[1.671,.095,.087,.128,.7],[1.675,.096,.088,.128,.98],
      [1.688,.089,.059,.117,1.15],[1.689,0,0,.113,1]],cap,'Head',.81,20);
    // The bill curves down at the temples. Stitched cap panels converge
    // just in front of the fabric-covered button.
    for(let i=first;i<pos.length;i+=3)pos[i+1]+=.009-1.74*pos[i]*pos[i];
    for(const d of [-1,1])pipe([[d*.061,1.684,z+.106],[d*.057,1.731,z+.106],
      [d*.032,1.778,z+.076],[0,1.798,z]],.0012,0x5b5d60,'Head',7);
    shell([[1.795,.01,.01,z,.71],[1.801,.009,.008,z,1],[1.803,0,0,z,1]],cap,'Head',1,8);
    pipe([[-.015,1.731,z+.124],[0,1.743,z+.122],[.015,1.73,z+.125]],.0023,0xc4bbaa,'Head',4);
  }else if(code.includes('U')){
    shell([[1.683,.027,.025,-.132],[1.727,.062,.053,-.139,.7],[1.769,.066,.061,-.126],
      [1.806,.044,.047,-.118,.86],[1.82,0,0,-.112]],0x30201b,'Head',1,15,.008);
    pipe([[-.049,1.718,-.148],[0,1.708,-.181],[.053,1.723,-.148]],.005,black);
  }
  if(code.includes('G')){
    const y=old?1.646:model==='joon'?1.648:long?1.641:1.649;
    const depth=old?.119:long?.104:.111;
    const color=look.id%2?metal:0x292425;
    for(const d of [-1,1]){
      const frame=[];
      for(let i=0;i<=14;i++){
        const a=PI*2*i/14,x=.038+.028*power(cos(a),.77);
        frame.push([d*x,y+.019*power(sin(a),.85),depth-.012*(x/.069)**2]);
      }
      pipe(frame,.0023,color,'Head',16);
      pipe([[d*.065,y+.007,depth-.011],[d*.084,y+.009,.052],[d*.097,y+.002,-.024]],.0021,color,'Head',5);
    }
    pipe([[-.009,y+.005,depth],[0,y+.008,depth+.002],[.009,y+.005,depth]],.002,metal,'Head',4);
  }
  if(code.includes('M')){
    shell([[1.526,.026,.026,.065,.67],[1.54,.054,.04,.071,.98],[1.587,.077,.057,.066,.89],
      [1.597,.078,.056,.065,1.03],[1.607,.072,.059,.065,.97],[1.618,.061,.058,.062,.86]],0xb7b9b5,'Head',.91);
    for(const d of [-1,1])pipe([[d*.068,1.604,.068],[d*.094,1.642,-.017],[d*.097,1.594,-.025],[d*.065,1.553,.068]],.0017,0xc4c0af,'Head',9);
  }
  if(code.includes('L')){
    const color=jacket;
    // Below the belt the two halves follow their respective thigh.
    shell([[.612,.225,.167,-.018,.66],[.619,.233,.179,-.017,.82],[.742,.225,.185,-.011,1.01],
      [.904,.232,.194,-.012,.9],[1.035,.221,.19,-.011,.97],[1.189,.211,.183,-.016,1.02],
      [1.334,.201,.174,-.022,.98],[1.432,.185,.147,-.035,1.08],[1.486,.108,.113,-.044,.87],
      [1.489,.068,.086,-.042,.75]],color,'Coat',.78,24);
    for(const d of [-1,1]){
      pipe([[d*.104,1.462,.087],[d*.09,1.385,.125],[d*.052,1.263,.166],[0,1.14,.168]],.015,color,'Coat',8,.5);
      pipe([[d*.193,.988,.133],[d*.135,.88,.17]],.009,color,'Coat',3,.57);
    }
    pipe([[0,1.15,.169],[0,.93,.185],[0,.74,.178],[0,.621,.166]],.0028,black,'Coat',7);
    for(const y of [1.138,1.034,.93,.825])pipe([[.015,y,.169],[.015,y,.193]],.0063,black,'Coat',1);
  }
  if(code.includes('H')){
    shell([[1.195,.062,.028,-.174,.47],[1.279,.149,.064,-.171,.76],[1.393,.187,.098,-.132,1.09],
      [1.463,.162,.129,-.079,1.08],[1.499,.129,.116,-.059,.86],[1.471,.096,.099,-.059,.52]],jacket,'Chest',.85);
    for(const d of [-1,1])pipe([[d*.087,1.477,.051],[d*.085,1.418,.087],[d*.073,1.281,.143]],.0035,ink,'Chest',6);
  }
  if(code.includes('S')||code.includes('L')){
    shell([[1.356,.121,.127,-.028,.56],[1.395,.146,.158,-.036,1.01],[1.433,.131,.154,-.034,.86],
      [1.455,.138,.152,-.028,1.13],[1.49,.102,.139,-.031,.94],[1.488,.068,.093,-.031,.69]],trim,'Chest',.87,20,.019);
    shell([[1.052,.048,.011,.192,.8,.057],[1.071,.05,.013,.192,1,.055],[1.273,.048,.019,.176,1,.057],
      [1.392,.052,.018,.135,.87,.042],[1.444,.046,.023,.111,1,.046]],trim,'Coat',.67,12,.005);
  }
  if(code.includes('T')){
    shell([[1.125,0,0,.17],[1.164,.022,.006,.168],[1.265,.017,.007,.147],[1.409,.012,.008,.105],
      [1.435,.019,.009,.085],[1.454,.014,.008,.076]],trim,'Chest',.74,10);
  }
  if(code.includes('B')){
    const fabric=look.id%2?0x31343b:0x665341;
    for(const d of [-1,1]){
      pipe([[d*.119,1.324,-.244],[d*.127,1.456,-.154],[d*.125,1.509,-.066],[d*.118,1.465,.064],
        [d*.128,1.342,.116],[d*.16,1.176,.132],[d*.198,1.072,.023],[d*.169,1.04,-.18]],.019,fabric,'Chest',16,.43);
    }
    shell([[.884,0,0,-.213],[.895,.136,.08,-.214,.61],[.941,.154,.103,-.22,.96],
      [1.266,.149,.105,-.207,1],[1.362,.128,.088,-.194],[1.415,.072,.044,-.183,1.12],[1.42,0,0,-.187]],
      fabric,'Chest',.59,18);
    shell([[.932,.12,.022,-.309,.49],[.957,.127,.035,-.313,.8],[1.083,.121,.03,-.31,.98],
      [1.105,.12,.026,-.309,.47],[1.113,.117,.022,-.301,1.01]],fabric,'Chest',.38,16);
    pipe([[-.141,1.083,-.272],[-.13,1.297,-.281],[0,1.376,-.273],[.13,1.297,-.281],[.141,1.083,-.272]],.003,ink,'Chest',14);
    pipe([[-.052,1.378,-.206],[0,1.449,-.213],[.052,1.378,-.206]],.009,ink,'Chest',9);
    pipe([[-.021,1.238,-.317],[.021,1.238,-.317]],.011,metal,'Chest',2,.37);
  }
  if(!ix.length)return null;
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setAttribute('skinIndex',new T.Uint16BufferAttribute(joint,4));
  g.setAttribute('skinWeight',new T.Float32BufferAttribute(weight,4));
  g.setIndex(ix);g.computeVertexNormals();
  return g;
}

export function wearStreet(r,data,pose,surfaceGrain){
  const near=data.streetDistance<32||data.streetDistance===undefined;
  let mesh=r.streetMesh;
  if(mesh)mesh.visible=false;
  if(!near||pose==='sit')return;
  const key=r.look.id;
  if(!cache.has(key))cache.set(key,makeTrim(r));
  const geo=cache.get(key);
  if(!geo){mesh?.removeFromParent();return;}
  if(!mesh){
    grain.value??=surfaceGrain();
    mesh=r.streetMesh=new T.SkinnedMesh(geo,material);
    mesh.name='Street layers';
    mesh.bind(r.body.skeleton,r.body.bindMatrix);
    mesh.castShadow=mesh.receiveShadow=true;
    mesh.boundingSphere=r.body.boundingSphere;
  }
  if(!mesh.parent)r.body.parent.add(mesh);
  mesh.geometry=geo;mesh.visible=true;
}

let phone;
function handset(){
  if(!phone){
    const geometry=new T.BoxGeometry(.074,.147,.011);
    const color=geometry.attributes.normal.clone();
    const tone=new T.Color();
    for(let i=0;i<color.count;i++){
      tone.setHex(color.getZ(i)<-.5?0x7299a6:0x191d24);
      color.setXYZ(i,tone.r,tone.g,tone.b);
    }
    geometry.setAttribute('color',color);
    phone=new T.Mesh(geometry,new T.MeshStandardMaterial({vertexColors:true,roughness:.3,metalness:.29}));
    phone.name='Handset';phone.position.set(.038,-.090,.003);
    phone.rotation.set(2.23,.22,.14);
  }
  return phone.clone();
}

export function streetActivity(r,data,step,reachHand){
  const use=r.look.code.includes('P')&&!data.umbrella&&!data.fallPose&&r.pose==='walk'&&
    (data.streetDistance??0)<32;
  if(r.phone)r.phone.visible=false;
  if(!use){r.phoneUp=0;return;}
  const side=r.sides[1],t=r.time+r.look.gesture;
  if(!r.phone){r.phone=handset();side.hand.add(r.phone);}
  r.phone.visible=true;
  // Keep the device in the palm even when the person drops their gaze
  // back to the street, starts hurrying, or ducks away from a car.
  const study=T.MathUtils.smoothstep(sin(t*.85),-.78,.23);
  const goal=(.31+.69*study)*(1-min(1,abs(data.glance||0)+(data.flinch||0)+(data.rainPanic||0)));
  const up=r.phoneUp=T.MathUtils.lerp(r.phoneUp??goal,goal,1-Math.exp(-step*7));
  const {Head,Neck,Chest}=r.bones;
  Head.rotation.x+=.319*up;
  Neck.rotation.x+=.165*up;
  Head.rotation.y-=.106*up;
  Chest.rotation.x+=.058*up;
  const {armRest,arm,elbow,hand}=side;
  armRest[0].copy(arm.quaternion);armRest[1].copy(elbow.quaternion);armRest[2].copy(hand.quaternion);
  reachHand(side,-.174+.051*up,-.19+.259*up+.008*sin(t*4),.173+.085*up,-1.52-.485*up);
  const lower=(1-up)*.6;
  arm.quaternion.slerp(armRest[0],lower);elbow.quaternion.slerp(armRest[1],lower);
  hand.quaternion.slerp(armRest[2],lower);
  if(r.details)r.details.mesh.morphTargetInfluences[0]=.49;
}
