import * as T from 'three';
import {scatterPoint,sweepTire} from './scatter.js';
import {footHit} from '../street-physics.js';
import {dimensions} from '../collision.js';
import {rng} from '../map.js';
import {canScuff} from '../crash-fx.js';

const {sin,cos,abs,hypot,min,max,PI}=Math;
const matrix=new T.Matrix4(),position=new T.Vector3(),scale=new T.Vector3();
const rotation=new T.Quaternion(),angles=new T.Euler(0,0,0,'YXZ');

// Cross-sections have a bent top skin and a dark substrate. The stamped
// number field uses the very same texels as the plate still on the car.
function sheet(rect,glass=false){
  const geom=new T.BufferGeometry(),p=[],colors=[],uv=[],idx=[];
  function vertex(x,y,z,face){
    p.push(x,y,z);
    const tone=face?1:rect?.035:.24;
    colors.push(tone,tone,tone);
    if(rect&&face)uv.push((rect[0]+rect[2]*(x+.5))/1024,1-(rect[1]+rect[3]*(z+.5))/512);
    else uv.push(.035,.965);
  }
  const cut=rect?[-.5,-.29,-.17,-.108,.06,.21,.292,.43,.5]:[-.5,-.24,.14,.5];
  for(const [i,x] of cut.entries()){
    const edge=glass?(i===0?.42:i===3?.27:0):rect?0:i===0?.13:i===3?.08:0;
    const h=rect?[.095,.024,.002,.03,0,.012,0,.036,.049][i]:
      glass?[.32,.04,0,.11][i]:[.27,.06,0,.18][i];
    const back=-.5+edge,front=.5-edge*(i?.45:1.16);
    const n=p.length/3;
    vertex(x,h,back,true);vertex(x,h+(rect?.004:.032),front,true);
    vertex(x,h-.06,back,false);vertex(x,h-.059,front,false);
    if(!i)continue;
    idx.push(n-4,n-3,n,n,n-3,n+1, n-2,n+2,n-1,n-1,n+2,n+3,
      n-4,n,n-2,n,n+2,n-2, n-3,n-1,n+1,n-1,n+3,n+1);
  }
  geom.setAttribute('position',new T.Float32BufferAttribute(p,3));
  geom.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geom.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geom.setIndex(idx);geom.computeVertexNormals();
  return geom;
}

function batch(parent,name,geometry,material,count){
  const mesh=new T.InstancedMesh(geometry,material,count);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.name=name;mesh.count=0;mesh.frustumCulled=false;mesh.visible=false;
  parent.add(mesh);
  return mesh;
}

export function makeWreckage(parent,ground){
  const random=rng(82347),chips=[],frames=[],plates=new Map(),capacity=144;
  const metal=new T.MeshStandardMaterial({roughness:.48,metalness:.46,vertexColors:true,side:T.DoubleSide});
  const clear=new T.MeshStandardMaterial({roughness:.156,metalness:.64,vertexColors:true,side:T.DoubleSide});
  const trim=batch(parent,'Broken trim',sheet(null),metal,capacity);
  const lens=batch(parent,'Reflector fragments',sheet(null,true),clear,capacity);
  // Instancing colour is a compile-time switch. It must be present when
  // the visible street is prepared, not allocated on the first shard.
  const white=new T.Color(0xffffff);
  for(const mesh of [trim,lens]){
    mesh.setColorAt(0,white);
    mesh.instanceColor.setUsage(T.DynamicDrawUsage);
  }
  const batches=[trim,lens];
  const patch=batch(parent,'Fragment contact shadows',new T.PlaneGeometry(1,1).rotateX(-PI/2),
    new T.ShaderMaterial({
      transparent:true,depthWrite:false,
      vertexShader:`varying vec2 v;void main(){
        v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
      fragmentShader:`varying vec2 v;void main(){
        gl_FragColor=vec4(.002,.003,.005,.67*(1.-smoothstep(.39,1.,max(abs(v.x),abs(v.y)))));
      }`
    }),capacity);
  patch.renderOrder=2;
  function registration(c){
    const key=c.model.userData.fleet||c.type;
    if(!plates.has(key)){
      const {registration,atlas}=c.model.userData.finish;
      const mat=new T.MeshStandardMaterial({map:atlas,vertexColors:true,roughness:.49,metalness:.18,side:T.DoubleSide});
      const mesh=batch(parent,'Detached plate · '+c.type,sheet(registration),mat,capacity);
      plates.set(key,mesh);batches.push(mesh);
    }
    return plates.get(key);
  }
  // Discard the oldest small slivers before a recently shed number plate.
  function add(p){
    if(chips.length===capacity){
      const k=chips.findIndex(q=>!q.plate);chips.splice(max(0,k),1);
    }
    p.age=0;p.cool=.21;p.bounces=0;
    p.radius=p.plate?.216:min(.069,.39*p.w);
    p.half=p.d*.49;p.thickness=.066*p.d+.002;
    p.floor=ground.height(p.x,p.z,.018,1,0,.009);
    chips.push(p);
  }
  function emit(c,hit,missing){
    if(!canScuff(hit.material)||hit.loss<6.2&&!missing)return;
    const {across,along,forward,side}=c.collision;
    const cs=cos(c.yaw),sn=sin(c.yaw);
    const nx=cs*across+sn*along,nz=cs*along-sn*across;
    const s=min(1,hit.loss/22),slip=min(11,hit.slide);
    const {paint}=c.model.userData.finish;
    const deflect=Math.sign((nz*sn-nx*cs)*c.speed+(nz*cs+nx*sn)*(c.slip||0));
    // The solver has already applied both impulses. Keep the velocity
    // of the moving contact plane on a car-to-car strike. At a wall,
    // everything is released towards free space or along the surface.
    const carry=hit.material==='vehicle'?max(-8,min(8,c.speed*along+(c.slip||0)*across)):0;
    const broad=abs(forward)>.75;
    if(missing){
      const dir=missing&1?1:-1,depth=dimensions(c.type).L;
      const fling=side>.2?-1:side<-.2?1:random()<.5?-1:1;
      const v=(1.16+random()*1.18)*fling;
      add({batch:registration(c),plate:true,life:82,w:.524,d:.126,
        x:c.x+sn*dir*depth,z:c.z+cs*dir*depth,
        y:(dir<0?.494:c.type==='van'?.483:.397)+c.model.position.y,
        vx:cs*v-sn*.53*dir+nx*carry,vy:.45+random()*.67,vz:-sn*v-cs*.53*dir+nz*carry,
        yaw:c.yaw+(dir<0?PI:0),tilt:PI*.5,spin:fling*(1.77+random()*4),tumble:-2.6-random()*2.9});
    }
    const count=Math.floor((broad?17:9)*s*s+4*s+slip*.46);
    const lamps=broad&&hit.loss>11.5;
    for(let i=0;i<count;i++){
      const glass=lamps&&i%3===0;
      const tang=(random()-.5)*(3.8+12.1*s)+slip*deflect*(.17+random()*.49);
      const outward=carry-(.19+random()*(.49+1.86*s));
      const offset=(glass?.31:.24)*Math.sign(tang)+.22*(random()-.5);
      const w=glass?.021+random()*.07:.031+random()**2*(broad?.242:.123)*s;
      const tone=glass?(forward<0?0xc21e19:random()<.64?0x96adba:0xe1e7e8):
        i%5===1?paint:i%4===2?0x726f67:i%5===0?0x2e3438:0x16181a;
      add({batch:glass?lens:trim,tint:new T.Color(tone),life:30+random()*22,w,d:w*(.23+random()*.46),
        x:hit.x+offset*nz-.024*nx,z:hit.z-offset*nx-.024*nz,
        y:c.model.position.y+(glass?.66:.24+random()*.286),
        vx:nz*tang+nx*outward,vy:(random()-.24)*(1.3+s*2.17),vz:-nx*tang+nz*outward,
        yaw:c.yaw+random()*PI,tilt:random()*PI,spin:(random()-.5)*27,tumble:(random()-.5)*31});
    }
  }

  function draw(p){
    const mesh=p.batch,i=mesh.count++;
    const fade=min(1,(p.life-p.age)*.76);
    position.set(p.x,p.y,p.z);
    rotation.setFromEuler(angles.set(p.tilt,p.yaw,0));
    scale.set(p.w*fade,p.d*fade,p.d*fade);
    mesh.setMatrixAt(i,matrix.compose(position,rotation,scale));
    if(p.tint)mesh.setColorAt(i,p.tint);
    if(p.y>p.floor+.13)return;
    rotation.setFromEuler(angles.set(0,p.yaw,0));
    position.y=max(.023,p.floor)+.0017;
    scale.set(p.w*1.26*fade,1,(p.d*1.36+.012)*fade);
    patch.setMatrixAt(patch.count++,matrix.compose(position,rotation,scale));
  }
  let prepared=false;
  function tick(cars,point,dt){
    if(!dt&&!chips.length){
      if(prepared)return;
      prepared=true;
      // Prime one example of the textured plate shader. Every registration
      // uses this same program, so additional models can stay lazy.
      const car=cars.find(c=>c.model.userData.finish);
      if(car)registration(car);
      // Let WebGL prepare the actual street target with zero instances.
      // The first live tick hides all idle batches again.
      for(const mesh of batches)mesh.visible=true;
      patch.visible=true;
      return;
    }
    if(!chips.length&&!patch.visible)return;
    for(const m of batches)m.count=0;
    patch.count=0;
    frames.length=0;
    for(const c of cars){
      if(!c.active||abs(c.x-point.x)>41||abs(c.z-point.z)>41)continue;
      const {speed,yaw}=c,slip=c.slip||0,v=hypot(slip,speed);
      if(v<2.6)continue;
      const sn=sin(yaw),cs=cos(yaw),{track,axle,width}=c.model.userData.tread;
      const s=(speed*sn+slip*cs)/v,d=(speed*cs-slip*sn)/v,len=min(2,v*dt);
      for(let i=0;i<4;i++){
        const x=(i%2?-1:1)*track,z=(i<2?1:-1)*axle;
        frames.push({x:c.x+cs*x+sn*z-s*len,z:c.z-sn*x+cs*z-d*len,s,c:d,width,speed:v,length:len});
      }
    }
    for(let i=chips.length-1;i>=0;i--){
      const p=chips[i];
      p.age+=dt;p.cool-=dt;
      if(p.age>=p.life||abs(p.x-point.x)>86||abs(p.z-point.z)>86){chips.splice(i,1);continue;}
      if(p.rest&&p.cool<=0)for(const wheel of frames){
        if(sweepTire(p,wheel)){p.cool=.45;break;}
      }
      if(dt>0)scatterPoint(p,dt,ground.height,footHit);
      draw(p);
    }
    for(const mesh of [...batches,patch]){
      mesh.visible=mesh.count>0;
      if(mesh.count)mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    }
  }
  return {emit,tick};
}
