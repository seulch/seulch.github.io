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
    // A wrapped scarf crosses itself under the chin. The shorter end
    // sits against the coat. The hanging end has a folded selvedge and
    // a few loose tassels rather than a rigid square cut.
    const d=look.drift<0?-1:1,deep=code.includes('L');
    const bottom=1.003+.167*look.hair,width=.046+.015*look.build;
    const tip=d*(.043+.038*look.build),depth=deep?.192:.179;
    shell([[1.358,.094,.12,-.026,.54],[1.382,.141,.164,-.039,.75],
      [1.402,.149,.17,-.038,1.08],[1.421,.15,.164,-.036,.93],
      [1.438,.136,.15,-.032,.76],[1.45,.11,.122,-.03,.57]],trim,'Chest',.9,20,-d*.025);
    shell([[1.399,.137,.15,-.032,.57],[1.429,.141,.166,-.025,.86],
      [1.448,.135,.16,-.028,1.19],[1.462,.132,.141,-.029,.98],
      [1.475,.107,.125,-.032,.81],[1.469,.069,.097,-.037,.61]],trim,'Chest',.91,20,d*.026);
    if(look.id%3!==0)shell([[bottom+.084,.049,.012,depth-.01,.74,-.043*d],
      [bottom+.117,.053,.016,depth-.012,.98,-.046*d],[1.297,.053,.02,depth-.01,.91,-.021*d],
      [1.409,.044,.018,.126,.76,.019*d]],trim,'Coat',.62,12,-.009*d);
    const rows=[[0,.94,.61],[.009,.97,1.04],[.019,1,.91],[.03,1,.56],[.039,.99,.99],
      [.046,.985,.72],[.053,.99,1.13],[.082,.98,.9],[.13,.99,1.04]];
    shell([...rows.map(([v,w,t])=>[bottom+v,width*w,.016,depth+.014-.05*v,t,tip-.04*d*v]),
      [1.315,width,.021,depth+.004,.94,.059*d],[1.371,.054,.023,.157,.81,.048*d],
      [1.414,.05,.022,.14,1.11,.025*d],[1.449,.045,.018,.098,.64,.012*d]],
      trim,'Coat',.68,14,.012*d);
    for(let k=-4;k<=4;k++){
      const a=tip+k*width*.192,b=bottom+.002+d*k*.0023;
      pipe([[a,b+.006,depth+.014],[a+.004*sin(k),b-.024-.008*cos(13*k),depth+.013]],.0037,trim,'Coat',1,.63);
    }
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
  // Keep both arched handles and the bag in the existing clothing
  // mesh. All points are in the wrist's bind frame, including the grip.
  if(r.carryHand>=0){
    const arm=r.sides[r.carryHand],bone=arm.hand.name,d=arm.sign;
    const wrist=new V().setFromMatrixPosition(body.skeleton.boneInverses[bind(bone)].clone().invert());
    const size=long?.89:1;
    const x=wrist.x-d*.027*size,y=wrist.y-.063*size/.94,z=wrist.z+.004;
    const work=look.parcel==='case',canvas=look.parcel==='canvas';
    const tan=look.id%2?0xb89364:0xc9b48f;
    const cloth=work?(look.id%2?0x332825:0x232a34):canvas?(look.id%2?0x728070:0xd6cdb4):tan;
    const edge=work?0x1d1816:canvas?trim:0x715037;
    const top=y-(work?.085:canvas?.142:.118),h=work?.289:canvas?.309:.278;
    const w=work?.059:canvas?.084:.077,l=work?.202:canvas?.169:.152;
    const panel=(rows,c,shape=.32,n=16)=>shell(rows.map(([b,u,v,t,dx=0,dz=0])=>
      [top-b,w*u,l*v,z+dz,t,x+d*dx]),c,bone,shape,n);
    panel([[h+.002,0,0,.4],[h,.89,.938,.62],[h-.014,1,1,.94],[h*.48,canvas?1.09:1,1,1.06],
      [.017,work?1:canvas?.66:.87,.99,.83],[.003,work?.92:canvas?.56:.84,.98,1.03],
      [0,work?.83:canvas?.47:.76,.945,.76],[.032,.66,.932,.33],[.04,0,0,.21]],cloth,canvas?.56:.25);
    // Looped tape straps, or rolled leather handles with brass keepers.
    for(const side of [-1,1]){
      const at=x+side*w*(work?.79:canvas?.69:.87);
      for(const end of [-1,1]){
        const v=z+end*l*.53;
        pipe([[at,top-.034,v],[at,top+.01,v],[x+side*.02,y-.021,z+end*.057],
          [x+side*.005,y,z+end*.031],[x+side*.004,y,z]],work?.0076:canvas?.008:.0043,edge,bone,7,canvas?.43:1);
        if(work)pipe([[at,top-.014,v],[at,top-.025,v]],.009,metal,bone,1);
      }
    }
    if(work){
      panel([[.179,.02,.81,.5,w+.005],[.167,.112,.88,.9,w+.005],[.071,.078,.87,1.18,w+.005],
        [.062,.02,.81,.75,w+.005]],cloth);
      pipe([[x+d*(w+.013),top-.112,z-.019],[x+d*(w+.013),top-.112,z+.019]],.009,metal,bone,2);
    }else{
      // Folded base and contrasting sewn strip break up the flat panels.
      panel([[h-.061,canvas?1.056:1.018,1.013,.94],[h-.018,1.027,1.013,.73]],edge,canvas?.56:.25);
      if(canvas)panel([[.073,.035,.154,1,w*.885],[.044,.035,.154,.89,w*.806]],0xe0d1b6);
    }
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
  r.carryHand=-1;
  if(!near||pose==='sit')return;
  // The canopy uses the other hand, even as it opens or folds.
  if(r.look.parcel&&pose==='walk')r.carryHand=data.rainSide>0?1:0;
  const key=3*r.look.id+r.carryHand+1;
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

const bodyQ=new T.Quaternion(),swingQ=new T.Quaternion(),turn=new T.Euler();
export function carryParcel(r,dt,reachHand){
  const side=r.sides[r.carryHand],d=side.sign;
  const stride=Math.min(1,r.speed/1.3),work=r.look.parcel==='case';
  const phase=r.cycle*PI*2-1.7;
  const swing=d*sin(phase)*stride;
  // Weight shortens the swing. The bag lags the direction change rather
  // than following the elbow's rotation above the waist.
  const goal=swing*(work?.135:.231)-.066*r.accel;
  r.sway=T.MathUtils.lerp(r.sway??goal,goal,dt?1-Math.exp(-dt*9):1);
  const {Pelvis,Spine,Chest}=r.bones;
  Chest.rotation.z-=d*.031;
  reachHand(side,d*(work?.323:.354),-.349+.023*swing*swing,.025+.104*swing,0,null,.32);
  bodyQ.copy(Pelvis.quaternion).multiply(Spine.quaternion).multiply(Chest.quaternion)
    .multiply(side.arm.quaternion).multiply(side.elbow.quaternion).invert();
  swingQ.setFromEuler(turn.set(r.sway,-.086*d,d*(.049+.032*stride*cos(phase-.45)),'YXZ'));
  side.hand.quaternion.copy(bodyQ).multiply(swingQ);
}
export function streetActivity(r,data,step,reachHand){
  // A hand occasionally catches the backpack strap on a walking beat.
  // Release it before a startle or sprint so the protective pose can lead.
  const backpack=r.look.code.includes('B')&&!data.umbrella&&!r.rainGear?.open&&r.pose==='walk';
  if(backpack){
    const ease=T.MathUtils.smoothstep;
    const t=r.time+r.look.gesture,hold=ease(sin(t*.64),-.41,.095);
    const room=(1-ease(data.streetDistance||0,21,29))*(1-ease(r.speed,1.9,3.3));
    const goal=hold*room*(1-min(1,(data.flinch||0)+abs(data.glance||0)));
    const up=r.strap=T.MathUtils.lerp(r.strap??goal,goal,step?1-Math.exp(-step*(goal>0?11:23)):1);
    if(up>.002){
      const side=r.sides[r.look.drift<0?0:1],{arm,elbow,hand,armRest}=side;
      armRest[0].copy(arm.quaternion);armRest[1].copy(elbow.quaternion);armRest[2].copy(hand.quaternion);
      reachHand(side,side.sign*.162,.001+.011*sin(t*2.1),.152,-3.32,null,.89);
      arm.quaternion.slerp(armRest[0],1-up);elbow.quaternion.slerp(armRest[1],1-up);
      hand.quaternion.slerp(armRest[2],1-up);
    }
  }else r.strap=0;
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
