// One draw per umbrella, including the ferrule, stretcher assembly and crook.
// Coordinates are measured from the centre of the closed hand, in metres.
import * as T from 'three';
import {shadeStandard} from '../street-shadows.js';
import {clearShaft} from './pedestrians.js';

const {sin,cos,PI,exp,max,min,abs}=Math;
const {clamp,smoothstep}=T.MathUtils;
const V=T.Vector3, Q=T.Quaternion;
const dyes=[0x18212a,0xcad8dd,0x223248,0x5c263b,0x1d2327,0x32463f,
  0xb3ab96,0xc5d6dc,0xc9d5db,0x734142,0x34313b,0x202632];
const fabric=new Map(), frames=new Map(), grips=new WeakMap();
const crown=.792, rim=.554, drop=.239;
function construction(ribs,vinyl){
  const key=ribs+Number(vinyl);
  if(frames.has(key))return frames.get(key);
  const points=[],colors=[],kinds=[],indices=[],folded=[];
  const steel=0xb0bac2,frame=vinyl?0x697882:0x353b42,trim=vinyl?0xdfdfd7:0x161b20;
  const tint=new T.Color();
  function vertex(p,color,gain=1,kind=0,fold=0){
    points.push(p.x,p.y,p.z);
    tint.set(color).multiplyScalar(gain);
    colors.push(tint.r,tint.g,tint.b);
    kinds.push(kind);
    const l=Math.hypot(p.x,p.z),k=min(.072,max(.013,l*.07))/max(.005,l);
    folded.push(...(fold?[p.x*(k-1),crown-Math.hypot(l,crown-p.y)-p.y,p.z*(k-1)]:[0,0,0]));
    return kinds.length-1;
  }
  const quad=(a,b,c,d)=>indices.push(a,b,c,c,d,a);
  function pipe(path,radius,color,segments=6,kind=0,fold=0){
    const first=kinds.length,dir=new V(),right=new V(),up=new V();
    const bend=new V().subVectors(path.at(-1),path[0]);
    const axis=abs(bend.x)>.5*abs(bend.z)?new V(0,0,1):new V(1,0,0);
    for(let i=0;i<path.length;i++){
      dir.subVectors(path[min(path.length-1,i+1)],path[max(0,i-1)]).normalize();
      right.crossVectors(dir,axis).normalize();
      up.crossVectors(dir,right);
      const r=Array.isArray(radius)?radius[i]:radius;
      for(let j=0;j<segments;j++){
        const a=2*PI*j/segments;
        vertex(path[i].clone().addScaledVector(right,r*cos(a)).addScaledVector(up,r*sin(a)),color,1,kind,fold);
        if(i){
          const k=first+i*segments+j,h=first+i*segments+(j+1)%segments;
          quad(k-segments,h-segments,h,k);
        }
      }
    }
    for(let j=1;j<segments-1;j++){
      indices.push(first,first+j+1,first+j);
      const k=first+(path.length-1)*segments;
      indices.push(k,k+j,k+j+1);
    }
  }
  const shaft=(y1,y2,r,c,metal=0)=>pipe([new V(0,y1,0),new V(0,y2,0)],r,c,9,metal);
  shaft(.053,crown+.012,.0064,steel,2);
  shaft(.054,.084,.012,trim);
  shaft(.065,.072,.0127,steel,2);
  shaft(.512,.575,.013,frame);
  shaft(.566,.58,.021,frame);
  shaft(.542,.549,.0144,steel,2);
  shaft(crown-.038,crown-.004,.018,frame);
  shaft(crown-.005,crown+.012,[.028,.017],trim);
  shaft(crown+.011,crown+.054,[.009,.0058],trim);
  const hook=[new V(0,.06,0),new V(0,.037,0),new V(0,-.064,0)];
  for(let j=0;j<=10;j++){
    const a=j*PI/10;
    hook.push(new V(0,-.099-.042*sin(a),.042*(1-cos(a))));
  }
  hook.push(new V(0,-.074,.084),new V(0,-.07,.084));
  pipe(hook,hook.map((_,i)=>i===0?.011:i===hook.length-1?.008:.0136),trim,9);
  shaft(-.072,-.068,.0141,steel,2);

  function sheet(i,s,t=0){
    const a=2*PI*i/ribs,b=2*PI*(i+1)/ribs,mid=sin(PI*t);
    const radius=rim*s*(1-.022*mid*s);
    const y=crown-drop*(.104*s+.64*s*s+.256*s**4)+mid*(.011*s**4-.014*sin(PI*s));
    return new V(radius*(cos(a)*(1-t)+cos(b)*t),y,radius*(sin(a)*(1-t)+sin(b)*t));
  }
  for(let i=0;i<ribs;i++){
    const rail=Array.from({length:8},(_,j)=>sheet(i,j/7).add(new V(0,-.005,0)));
    pipe(rail,.0028,frame,4,2,1);
    pipe([new V(0,.572,0),sheet(i,.537).add(new V(0,-.009,0))],.0033,steel,4,2,1);
    pipe([sheet(i,.504).add(new V(0,-.008,0)),sheet(i,.55).add(new V(0,-.008,0))],.0052,frame,5,0,1);
    pipe([sheet(i,.983),sheet(i,1.018)],.0055,trim,5,0,1);
  }
  // Individual gores: taut along the ribs and slightly hollow in between.
  // Duplicate the seam vertices to preserve the normal break across each rib.
  for(let i=0;i<ribs;i++){
    const first=kinds.length;
    const cols=[0,.016,.195,.5,.805,.984,1],rows=[.008,.12,.265,.424,.58,.72,.84,.925,.98,.991,1];
    for(const [j,s] of rows.entries())for(const [k,t] of cols.entries()){
      const hem=s>=.991, joint=k===0||k===cols.length-1;
      const tone=joint?.52:1.+.036*cos(i*3.1);
      vertex(sheet(i,s,t),hem&&vinyl?trim:0xffffff,tone*(hem?.53:1),hem&&vinyl?0:1,1);
      if(j&&k){
        const p=first+j*cols.length+k;
        quad(p-cols.length-1,p-cols.length,p,p-1);
      }
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setAttribute('canopy',new T.Float32BufferAttribute(kinds,1));
  geo.morphAttributes.position=[new T.Float32BufferAttribute(folded,3)];
  geo.morphTargetsRelative=true;
  geo.setIndex(indices);geo.computeVertexNormals();geo.computeBoundingSphere();
  frames.set(key,geo);
  return geo;
}

function finish(id,vinyl,grain,probe,wet){
  if(fabric.has(id))return fabric.get(id);
  const m=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.51,
    envMapIntensity:.81,transparent:vinyl,forceSinglePass:true});
  const dye=new T.Color(dyes[id-1]);
  m.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{brollyDye:{value:dye},brollyClear:{value:Number(vinyl)},
      brollyWet:wet,brollySky:probe,brollyGrain:{value:grain()}});
    shader.vertexShader='attribute float canopy; varying vec3 shelter;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\n shelter=vec3(position.xz,canopy);');
    shader.fragmentShader=`
      varying vec3 shelter;
      uniform vec3 brollyDye;
      uniform float brollyWet,brollyClear;
      uniform sampler2D brollyGrain;
      uniform samplerCube brollySky;
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      bool rainSheet=abs(shelter.z-1.)<.45;
      float vinyl=rainSheet?brollyClear:0.;
      float bead=0.;
      if(rainSheet){
        vec3 woven=texture2D(brollyGrain,shelter.xy*2.63).rgb;
        bead=woven.b*brollyWet;
        diffuseColor.rgb*=brollyDye*(.938+.094*woven.g-.18*bead);
      }
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      if(rainSheet)roughnessFactor=.365-.09*brollyWet-.10*vinyl-.06*bead;
      if(shelter.z>1.5)roughnessFactor=.22;
    `).replace('#include <metalnessmap_fragment>',`
      #include <metalnessmap_fragment>
      if(shelter.z>1.5)metalnessFactor=.83;
    `).replace('#include <opaque_fragment>',`
      if(rainSheet){
        vec3 eye=normalize(vViewPosition);
        float rim=1.-abs(dot(normal,eye));rim*=rim;
        if(brollyWet>.005){
          vec3 ray=inverseTransformDirection(reflect(-eye,normal),viewMatrix);
          vec3 city=textureLod(brollySky,ray,2.85-1.87*vinyl-.67*bead).rgb;
          city/=1.+max(0.,max(city.r,max(city.g,city.b))-.32);
          outgoingLight+=city*(.04+.14*rim+.13*bead+.18*vinyl)*brollyWet;
        }
        outgoingLight+=vec3(.71,.81,1.)*(.026+.048*vinyl)*bead;
        diffuseColor.a=mix(1.,.19+.5*rim+.19*bead,vinyl);
      }
      #include <opaque_fragment>
    `);
    shadeStandard(shader);
  };
  fabric.set(id,m);
  return m;
}

// The stock grip morph closes both hands. Reuse its positions and indices,
// but restrict the finger curl to the carrying hand. Shared by rig and side.
export function curl(r,side,amount){
  if(!r.details)return;
  const {mesh}=r.details;
  const source=r.restHands??=mesh.geometry;
  if(amount<.01){
    mesh.geometry=source;
    return;
  }
  let pair=grips.get(source);
  if(!pair){pair=[];grips.set(source,pair);}
  const both=r.carryHand>=0&&side!==r.carryHand;
  const index=side+(both?2:0);
  if(!pair[index]){
    const g=new T.BufferGeometry();
    for(const [name,data] of Object.entries(source.attributes))g.setAttribute(name,data);
    g.setIndex(source.index);g.morphTargetsRelative=true;
    const keys=source.attributes.skinIndex,hand=r.body.skeleton.bones.indexOf(r.sides[side].hand);
    for(const key of ['position','normal']){
      const attr=source.morphAttributes[key][0].clone();
      if(!both)for(let i=0;i<attr.count;i++)if(keys.getX(i)!==hand)attr.setXYZ(i,0,0,0);
      g.morphAttributes[key]=[attr];
    }
    // The umbrella grip is rounder than the stock grip. Fit the inside of
    // the curled fingers to the handle, including the smaller hand on Mina's rig.
    const bind=new V().setFromMatrixPosition(r.body.skeleton.boneInverses[hand].clone().invert());
    const pos=g.attributes.position, shape=g.morphAttributes.position[0];
    const size=r.model==='mina'?.89:1,dx=r.sides[side].sign*.027*size,dy=.063*size;
    // Use the four finger strips already present in details.js. Their
    // opposite vertices give us each ring's actual diameter. Keep the
    // existing knuckle spacing and round each phalanx around the grip.
    const rings=[0,.13,.21,.41,.48,.54,.73,.79,.92,.975,1];
    const handStart=keys.array.indexOf(hand)/keys.itemSize;
    const start=handStart+11*32, d=r.sides[side].sign;
    const normal=g.attributes.normal, turn=g.morphAttributes.normal[0];
    const a=new V(),b=new V();
    for(let f=0;f<4;f++)for(const [row,t] of rings.entries()){
      const i=start+(f*rings.length+row)*10;
      if(keys.getX(i)!==hand)continue;
      a.fromBufferAttribute(pos,i);b.fromBufferAttribute(pos,i+5);
      const w=.5*a.distanceTo(b);
      const angle=(f===3?.094:.29)*(1-t)+[3.10,3.30,3.06,2.66][f]*t;
      const radius=.0132+.011*size+.004*(1-t)**4;
      for(let k=0;k<10;k++){
        const j=i+k, theta=PI*k/5;
        const distance=radius+w*cos(theta);
        shape.setX(j,bind.x-dx+d*distance*cos(angle)-pos.getX(j));
        shape.setY(j,bind.y-(dy+distance*sin(angle))/.94-pos.getY(j));
        turn.setXYZ(j,d*cos(theta)*cos(angle)-normal.getX(j),
          -cos(theta)*sin(angle)-normal.getY(j),sin(theta)-normal.getZ(j));
      }
    }
    // Bring the thumb pad over the first knuckle instead of letting the
    // widened index finger obscure it. The thumb follows the four fingers.
    const thumb=start+4*rings.length*10;
    for(let i=3;i<9;i++)for(let k=0;k<8;k++){
      const j=thumb+i*8+k;
      if(keys.getX(j)!==hand)continue;
      const t=(i-2)/6, bow=sin(t*PI), pad=max(0,i-6);
      shape.setX(j,shape.getX(j)+size*d*(.007*t-.006*bow));
      shape.setY(j,shape.getY(j)-size*(.020*t+.003*bow-.0018*pad));
      shape.setZ(j,shape.getZ(j)+size*(.009*bow+.003*t+.0036*pad));
    }
    pair[index]=g;
  }
  mesh.geometry=pair[index];mesh.morphTargetInfluences[0]=both?1:amount;
}

const gripPoint=new V(),carry=new V(),wanted=new V(),skull=new V(),away=new V();
const up=new V(0,1,0),pole=new V(),q=new Q(),palm=new Q(),bodyQ=new Q(),correction=new Q();
const point=new V(),offset=new V(),other=new V(),rot=new T.Euler();
function release(group,r,u,dt){
  const impact=group.userData.fallPose,b=impact?.cover;
  const mesh=u.mesh;
  if(!u.dropped){
    u.dropped=true;u.age=0;
    u.from.copy(mesh.position);u.turn.copy(mesh.quaternion);
    const d=r.sides[u.side].sign;
    pole.set(.74*d,.595,.30).normalize();
    u.finish.setFromUnitVectors(up,pole);
  }
  const t=u.age=min(1.05,impact?.time??u.age+dt),d=r.sides[u.side].sign;
  const dx=.59*(1-(1-t)**3);
  mesh.quaternion.slerpQuaternions(u.turn,u.finish,smoothstep(t,.035,.775));
  mesh.position.copy(u.from);
  if(b){
    const yaw=group.rotation.y,x=b.x-group.position.x,z=b.z-group.position.z;
    mesh.position.x=x*cos(yaw)-z*sin(yaw);mesh.position.z=x*sin(yaw)+z*cos(yaw);
    mesh.quaternion.premultiply(q.setFromAxisAngle(up,b.yaw-yaw+.42*d*dx));
  }else{
    mesh.position.x+=d*dx;mesh.position.z+=dx*.47;
  }
  // Two points of support: the heel of the hook and the lowest canopy tip.
  // Limit the ballistic arc to these contacts while the open frame tips over.
  pole.copy(up).applyQuaternion(mesh.quaternion);
  const bottom=max(.154*pole.y+.017,rim*Math.sqrt(max(0,1-pole.y*pole.y))-(crown-drop)*pole.y+.009);
  const bounce=t>.47?.061*abs(sin(15.8*(t-.47)))*exp(-6*(t-.47)):0;
  mesh.position.y=max(bottom*mesh.scale.y+bounce,u.from.y+(b?.vy??.43)*t-4.905*t*t);
  curl(r,u.side,max(0,1-9*t));
}

// Convert a point on the posed upper body to the walker's local space.
function fromChest(out,r){
  const {Chest,Spine,Pelvis}=r.bones;
  out.applyQuaternion(Chest.quaternion).add(Chest.position);
  out.applyQuaternion(Spine.quaternion).add(Spine.position);
  out.applyQuaternion(Pelvis.quaternion).add(Pelvis.position);
  return out.set(out.x*r.width,out.y*r.scale,out.z*r.scale);
}

function gripPosition(out,r,pivot,palm,d){
  out.copy(pivot).add(offset.set(-.027*d,-.063,.004).multiplyScalar(r.model==='mina'?.89:1).applyQuaternion(palm));
  return fromChest(out,r);
}

export function carryUmbrella(group,r,dt,reachHand,wristPose,grain,probe,wet){
  const data=group.userData;
  const id=clamp(data.umbrella|0,0,dyes.length);
  let u=r.rainGear;
  if(!id&&!u)return;
  if(r.pose==='down'&&u?.mesh.visible){
    release(group,r,u,dt);
    return;
  }
  if(r.pose!=='walk'||r.aim>.008||r.item?.visible){
    if(u){
      u.mesh.visible=false;u.open=0;u.dropped=false;
      curl(r,u.side,0);
    }
    return;
  }
  if(id&&id!==u?.id){
    const vinyl=id===2||id===8||id===9;
    const geometry=construction(id===3||id===7||id===10?10:8,vinyl);
    const material=finish(id,vinyl,grain,probe,wet);
    if(!u){
      const mesh=new T.Mesh(geometry,material);
      mesh.name='Rain umbrella';
      mesh.receiveShadow=true;
      group.add(mesh);
      u=r.rainGear={mesh,side:data.rainSide>0?0:1,open:0,panic:0,from:new V(),turn:new Q(),finish:new Q()};
    }else{
      u.mesh.geometry=geometry;
      u.mesh.updateMorphTargets();
      u.mesh.material=material;
    }
    u.id=id;
    u.mesh.castShadow=!vinyl;
    u.mesh.renderOrder=vinyl?4:0;
  }
  const mesh=u.mesh;
  if(u.dropped){u.open=0;u.dropped=false;}
  const change=dt?min(1,dt*2.14):1;
  u.open=clamp(u.open+(id?change:-change),0,1);
  mesh.visible=u.open>0;
  if(!mesh.visible){curl(r,u.side,0);return;}
  const lift=smoothstep(u.open,.02,.65),spread=smoothstep(u.open,.27,1);
  mesh.morphTargetInfluences[0]=1-spread;
  mesh.scale.setScalar((.998+.055*(r.style-.5))*r.scale*smoothstep(u.open,0,.25));
  u.panic+=((data.rainPanic||0)-u.panic)*(dt?1-exp(-dt*9):1);
  const panic=u.panic,arm=r.sides[u.side],d=arm.sign;
  const {Chest,Spine,Pelvis}=r.bones;
  const gait=r.cycle*2*PI, walk=smoothstep(r.speed,.02,1.16), sprint=smoothstep(r.speed,1.68,4.8);
  const sway=walk*sin(gait-.72),wind=sin(r.time*1.26+.57*u.id);
  const moving=.013+.014*sprint+.014*panic;
  // The arm follows the torso, but gravity and the wind determine the angle of
  // the shaft. Compensate chest yaw and flinching instead of waving the canopy.
  const x=d*(.229+.025*r.style+.013*panic+.008*wind)+.009*sway;
  const y=.011+.046*r.style+.016*panic+.007*sin(r.time*2.23)-.52*moving*walk*cos(gait*2-.28);
  const z=.187+.029*r.style+.052*sprint+.036*panic+moving*sway+.109*(1-spread);
  // The elbow absorbs part of the displacement. Keep the handle forward
  // of the face when the shaft has to cross to the other shoulder.
  const path=data.shelter||(!id?u.path:null);
  const dx=path?path.x-path.restX:0,dz=path?path.z-path.restZ:0;
  const c=cos(group.rotation.y),s=sin(group.rotation.y);
  const size=Math.hypot(dx,dz);
  const active=min(1,size*10);
  const targetX=path?path.x*c-path.z*s:.16*d;
  const targetZ=path?path.x*s+path.z*c:.16;
  // A recycled walker starts with the correct clearance for the new
  // location. Subsequent poses ease in and trail off more slowly.
  if(!u.path||u.path!==path){
    u.adjust=active;u.lift=path?.raise||0;u.x=targetX;u.z=targetZ;
  }else{
    const advance=dt?1-exp(-dt*(active>u.adjust?16:9)):1;
    u.adjust+=(active-u.adjust)*advance;
    u.lift+=((path?.raise||0)-u.lift)*advance;
    u.x+=(targetX-u.x)*advance;
    u.z+=(targetZ-u.z)*advance;
  }
  u.path=path;
  const shiftX=clamp(u.x-.16*d,-.48,.48)*u.adjust;
  const shiftZ=clamp(u.z-.16,-.4,.4)*u.adjust;
  const guard=max(smoothstep(-d*shiftX,.04,.34),.71*smoothstep(-shiftZ,.04,.23));
  const {armRest}=arm;
  if(lift<1){
    armRest[0].copy(arm.arm.quaternion);armRest[1].copy(arm.elbow.quaternion);armRest[2].copy(arm.hand.quaternion);
  }
  reachHand(arm,x+.38*shiftX,y+.072*u.adjust+.115*u.lift,
    z+.34*shiftZ+.116*guard,-1.52-.11*sprint);
  if(lift<1){
    arm.arm.quaternion.slerp(armRest[0],1-lift);
    arm.elbow.quaternion.slerp(armRest[1],1-lift);
    arm.hand.quaternion.slerp(armRest[2],1-lift);
  }
  // More pronounced lead into the wind at a run; keep the ferrule clear of
  // the face and allow the wrist and its curved handle to counter-rotate.
  const lean=-.188+.058*r.style+.018*wind+.021*sway+.087*sprint+.093*panic;
  const roll=d*(.092-.019*wind+.017*sway-.053*panic);
  q.setFromEuler(rot.set(lean,-d*.43+.058*wind,roll,'ZXY'));
  mesh.quaternion.copy(q);
  if(spread<1){
    other.set(.41*d,.17,.91).normalize();
    q.setFromUnitVectors(up,other);
    mesh.quaternion.slerp(q,1-spread);
  }
  wristPose(arm,point,palm);
  if(u.adjust>.001&&spread>.25){
    gripPosition(gripPoint,r,point,palm,d);
    const radius=(crown-drop)*r.scale;
    const nx=(u.x-gripPoint.x)/radius,nz=(u.z-gripPoint.z)/radius;
    const factor=.565/max(.565,Math.hypot(nx,nz));
    wanted.set(nx*factor,Math.sqrt(max(0,1-(nx*nx+nz*nz)*factor*factor)),nz*factor);
    const {Head,Neck}=r.bones;
    skull.set(0,.102,.02).applyQuaternion(Head.quaternion).add(Head.position);
    skull.applyQuaternion(Neck.quaternion).add(Neck.position);
    fromChest(skull,r).sub(gripPoint);
    clearShaft(wanted,skull,r.scale,away);
    carry.copy(up).applyQuaternion(mesh.quaternion);
    q.setFromUnitVectors(carry,wanted);
    correction.identity().slerp(q,u.adjust*spread);
    mesh.quaternion.premultiply(correction);
  }
  // The knuckles span local +Z. Align that axis with the real pole before
  // translating to the grip centre, including a turn and a non-uniform rig.
  if(lift>.01){
    bodyQ.copy(Pelvis.quaternion).multiply(Spine.quaternion).multiply(Chest.quaternion).invert();
    pole.copy(up).applyQuaternion(mesh.quaternion);
    pole.x*=r.scale/r.width;
    pole.normalize().applyQuaternion(bodyQ);
    correction.setFromUnitVectors(other.set(0,0,1).applyQuaternion(palm),pole);
    q.copy(arm.hand.quaternion).multiply(bodyQ.copy(palm).invert());
    palm.premultiply(correction);
    arm.hand.quaternion.slerp(q.multiply(palm),lift);
    if(lift<1)wristPose(arm,point,palm);
  }
  gripPosition(mesh.position,r,point,palm,d);
  curl(r,u.side,smoothstep(u.open,.015,.31));
}
