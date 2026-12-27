import * as T from 'three';
import {setVehicleEnvironment} from './vehicles.js';

// Local reflection and shadow cameras reuse the exterior render targets.
// A room and its surrounding streets are never on screen at the same time.
export function makeRoomLight(renderer,scene,targets){
  const {depthMat,shadowTarget,reflection,environment,probe,refCam}=targets;
  const lamp=new T.PerspectiveCamera(131,1,.18,16);lamp.layers.set(2);
  const uniforms={
    floorImage:{value:null},floorVP:{value:new T.Matrix4()},roomShadow:{value:shadowTarget.depthTexture},
    roomVP:{value:new T.Matrix4()},roomPass:{value:0},roomDetail:{value:0},workshop:{value:0}
  };
  let capture,ready=false,tick=0;
  function draw(room,camera,quality){
    if(!room)return;
    const garage=room.id==='garage',u=uniforms;
    const fresh=room!==capture||room.ready!==ready;
    u.workshop.value=garage?1:0;
    u.roomDetail.value=quality;
    u.roomPass.value=-1;
    u.floorImage.value=null;
    if(quality>0){
      // Shadow of the player, room props and lift under the principal overhead fixture.
      lamp.position.set(garage?-2.54:.3,garage?4.26:room.H-.47,garage?.71:-2.77);
      lamp.lookAt(garage?.05:0,0,garage?-.33:1.26);lamp.updateMatrixWorld();
      u.roomVP.value.multiplyMatrices(lamp.projectionMatrix,lamp.matrixWorldInverse);
      scene.traverseVisible(o=>{if(o.isMesh&&(o.castShadow||o.name==='Wheels'))o.layers.enable(2);});
      scene.overrideMaterial=depthMat;
      renderer.setRenderTarget(shadowTarget);renderer.render(scene,lamp);
      scene.overrideMaterial=null;renderer.setRenderTarget(null);
    }
    if(garage&&fresh){
      setVehicleEnvironment(null,0);
      const car=room.root.getObjectByName('Service lift vehicle');
      const hidden=scene.children.filter(n=>n!==room.root&&n.visible&&!n.isLight);
      for(const obj of hidden)obj.visible=false;
      if(car)car.visible=false;
      probe.position.set(3.67,1.79,-.44);probe.update(renderer,scene);
      if(car)car.visible=true;
      for(const obj of hidden)obj.visible=true;
    }
    setVehicleEnvironment(garage?environment.texture:null,0);
    if(quality>0){
      // Reflect from the stone or wood plane with an independent projection.
      if(fresh||quality===2||tick++%2===0||reflection.width<700){
        const w=quality===2?1152:768;
        reflection.setSize(w,Math.round(w*9/16));
        refCam.copy(camera);refCam.position.y*=-1;refCam.rotation.x*=-1;refCam.rotation.z*=-1;
        refCam.updateMatrixWorld();
        u.floorVP.value.multiplyMatrices(refCam.projectionMatrix,refCam.matrixWorldInverse);
        renderer.setRenderTarget(reflection);renderer.render(scene,refCam);renderer.setRenderTarget(null);
      }
      u.floorImage.value=reflection.texture;
    }
    u.roomPass.value=1;
    capture=room;ready=room.ready;
  }
  return {draw,uniforms,reset(){capture=null;uniforms.floorImage.value=null;}};
}
