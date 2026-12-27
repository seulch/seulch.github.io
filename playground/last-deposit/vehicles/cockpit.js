import * as T from 'three';
export {windowOpticsGLSL,windscreenEdges,rearScreenEdges} from './window-optics.js';
import {driverSeat,mirrorInterval,driverEye} from './camera-modes.js';

const cabins=new WeakMap(), views=new WeakMap();
const aim=new T.Vector3(), origin=new T.Vector3(), turn=new T.Quaternion();
const {sin,cos,abs,min,max}=Math;

// The seat, instruments and column all use this same sprung body transform.
export function registerCabin(group,state){
  state.uniforms.filmMotion={value:new T.Vector4()};
  state.uniforms.cabinEye={value:new T.Vector3()};
  cabins.set(group,state);
}
export function clearCockpit(camera){
  const view=views.get(camera);
  if(!view?.car)return;
  const {uniforms}=cabins.get(view.car.model);
  uniforms.cockpitView.value=0;
  uniforms.rearView.value=null;uniforms.cabinMap.value=null;
  camera.near=view.near;
  camera.updateProjectionMatrix();
  view.car=null;
}
export function placeDriver(camera,car,look,pitch,reduced){
  const rig=cabins.get(car.model);
  if(!rig)return false;
  let view=views.get(camera);
  if(!view){
    view={near:camera.near,last:-Infinity,lastYaw:0};
    views.set(camera,view);
  }
  const {skin,spec,cabin,uniforms}=rig;
  if(view.car!==car){
    clearCockpit(camera);
    view.car=car;view.last=-Infinity;view.seat=driverSeat(cabin,spec.van);
    camera.near=.103;
    camera.updateProjectionMatrix();
  }
  uniforms.cockpitView.value=1;
  uniforms.filmMotion.value.set(rig.wipeTime,rig.time%256,min(abs(car.speed)/29,1),reduced?0:1);
  const seat=view.seat;
  // The near plane is just ahead of the seated head and behind the steering
  // rim at full lock. Rotate the gaze independently around the driver's eye.
  const eye=driverEye(origin,seat,car.collision,reduced);
  // A laminated reflection belongs to the glass, even when the spring,
  // seat belt or the driver's view moves the eye off the nominal position.
  uniforms.cabinEye.value.copy(eye);
  const inclination=seat.pitch+max(-.36,min(.48,pitch));
  aim.set(sin(look),-inclination,cos(look)).add(eye);
  skin.updateWorldMatrix(true,false);
  camera.position.copy(eye).applyMatrix4(skin.matrixWorld);
  aim.applyMatrix4(skin.matrixWorld);
  if(reduced){
    aim.y=camera.position.y-inclination;
  }
  camera.lookAt(aim);
  if(!reduced){
    skin.getWorldQuaternion(turn);
    const lateral=origin.set(1,0,0).applyQuaternion(turn);
    camera.rotateZ(-lateral.y*.63);
  }

  return true;
}

// Capture one rear-facing frustum shared by the centre and both door mirrors.
// The full city reflection and shadow passes run only for the main camera.
// In chase, hood and on-foot views this does no rendering or allocation.
export function renderRearView(renderer,scene,camera,player,quality,time){
  const view=views.get(camera),car=player.car;
  if(!car||view?.car!==car)return;
  const {uniforms,skin,spec}=cabins.get(car.model);
  if(time>=view.last && time-view.last<mirrorInterval(quality,car.speed) && abs(car.yaw-view.lastYaw)<.085)return;
  const width=[256,384,512,640][quality],height=Math.round(width/3);
  if(!view.target){
    view.target=new T.WebGLRenderTarget(width,height,{depthBuffer:true,stencilBuffer:false});
    view.eye=new T.PerspectiveCamera(42,3,.18,102);
  }else if(view.target.width!==width)view.target.setSize(width,height);
  const eye=view.eye;
  eye.position.set(0,spec.van?1.49:1.14,-.50).applyMatrix4(skin.matrixWorld);
  aim.set(0,spec.van?1.418:1.082,-1.5).applyMatrix4(skin.matrixWorld);
  eye.lookAt(aim);eye.updateMatrixWorld();
  const old=renderer.getRenderTarget(),visible=car.model.visible;
  car.model.visible=false;
  try{
    renderer.setRenderTarget(view.target);
    renderer.render(scene,eye);
  }finally{
    renderer.setRenderTarget(old);
    car.model.visible=visible;
  }
  uniforms.rearView.value=view.target.texture;
  uniforms.cabinMap.value=dashboard(view,car);
  view.last=time;view.lastYaw=car.yaw;
}

// A single shared display atlas for the active cockpit. Sample the same GPS
// canvas as the HUD so checkpoints, reroutes and selected places agree.
function dashboard(view,car) {
  if(!view.panel){
    const canvas=document.createElement('canvas');
    canvas.width=400;canvas.height=344;
    const context=canvas.getContext('2d',{alpha:false});
    const map=document.getElementById('minimap');
    const texture=new T.CanvasTexture(canvas);
    texture.generateMipmaps=false;texture.minFilter=T.LinearFilter;
    texture.colorSpace=T.SRGBColorSpace;
    view.panel={texture,context,map,street:document.getElementById('street-name'),
      place:document.getElementById('where'),clock:document.getElementById('clock')};
  }
  const {texture,context:g,map,street,place,clock}=view.panel;
  const speed=Math.round(abs(car.speed)*3.6),gear=speed<1?'P':car.speed<0?'R':'D';
  const van=car.type==='van';
  const ink='#e4f1f9',blue='#76d3f6',tint='#ff9247',gray='#7f98a7';
  const tach=min(.96,.094+abs(car.speed)%9*.072+abs(car.speed)*.004);
  g.fillStyle='#060b11';g.fillRect(0,0,400,344);
  g.textAlign='center';g.textBaseline='middle';g.lineCap='round';
  const text=(str,x,y,size,c,width=400)=>{
    g.font='600 '+size+'px system-ui, sans-serif';g.fillStyle=c;g.fillText(str,x,y,width);
  };
  const arc=(x,y,r,start,end,w,color)=>{
    g.strokeStyle=color;g.lineWidth=w;g.beginPath();g.arc(x,y,r,start,end);g.stroke();
  };
  for(const left of [true,false]){
    const x=left?82:318,y=76,t=left?min(speed/180,1):tach;
    const sweep=4.71,zero=2.355,a=zero+t*sweep;
    const accent=left?blue:tint,n=left?9:8;
    arc(x,y,62,0,2*Math.PI,1.5,'#394b58');
    arc(x,y,58,zero,zero+sweep,6,'#1c2e3b');
    if(!left)arc(x,y,58,zero+sweep*.79,zero+sweep,5,'#ce4936');
    arc(x,y,58,zero,a,3.4,accent);
    for(let i=0;i<=n*4;i++){
      const angle=zero+sweep*i/(n*4),major=i%4===0;
      arc(x,y,major?49:51,angle,angle+.014,major?5:1.5,ink);
      if(major)text(String(left?i*5:i/4),x+38*cos(angle),y+38*sin(angle),10,ink);
    }
    g.strokeStyle=accent;g.lineWidth=2.7;
    g.beginPath();g.moveTo(x+19*cos(a),y+19*sin(a));g.lineTo(x+55*cos(a),y+55*sin(a));g.stroke();
    text(left?gear:String(Math.round(tach*8)),x,y,21,ink);
    text(left?'SPEED':'RPM  ×1000',x,y+42,10,gray);
  }
  // The higher van column would otherwise mask the lower speed readout.
  text(String(speed),200,van?34:64,van?40:47,ink);
  text('km/h',200,van?64:101,14,blue);
  if(car.hp<55)text('CHECK',200,124,12,tint);
  g.fillStyle='#0b151e';g.fillRect(0,144,400,200);
  g.drawImage(map,124,144,276,200);
  text(clock.textContent,62,186,27,ink,109);
  text(place.textContent,62,231,15,blue,106);
  text(street.textContent,62,256,14,ink,106);
  text('GPS',62,309,13,gray);
  texture.needsUpdate=true;
  return texture;
}
