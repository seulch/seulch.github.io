import * as T from './vendor/three.module.min.js';

// Both projectors share a depth atlas. The lower edge of each cone follows
// the nose under braking and the asymmetric cut-off lifts on the curb side.
export const dippedLight=`
  uniform highp sampler2DShadow beamDepth;
  uniform mat4 beamVP[2];
  uniform vec4 beamPower;
  uniform vec3 beamDirection;
  float beamAt(vec3 p,int side,float blur){
    if(beamPower[side]<.004)return 0.;
    vec4 v=beamVP[side]*vec4(p,1.);
    float z=v.w;
    if(z<=.06||z>=36.)return 0.;
    vec3 ndc=v.xyz/z;
    if(max(abs(ndc.x),abs(ndc.y))>=.995)return 0.;
    // Recover lateral and vertical offsets from this lens, in metres.
    vec2 q=v.xy*vec2(1.041134,.520567);
    float aperture=.33+.204*z;
    float band=q.x/aperture;
    float cut=.095-.012*z+.203*smoothstep(.35,2.75,q.x);
    float cutoff=1.-smoothstep(cut-.138,cut+.116+.014*z,q.y);
    float edge=1.-smoothstep(.72,.995,max(abs(ndc.x),abs(ndc.y)));
    float cone=edge*exp(-band*band)*cutoff*smoothstep(.045,.68,z)*
      (1.-smoothstep(14.,35.9,z))/(1.+.0045*z*z);
    if(cone<.001)return 0.;
    // The depth bias is measured in metres before the perspective divide.
    vec3 at=vec3(.25+.5*float(side)+ndc.x*.25,.5+.5*ndc.y,
      .5+.5*ndc.z-.061*(.017+.006*z)/(z*z));
    float lit=texture(beamDepth,at);
    if(blur>.5){
      vec2 offset=vec2(.48,.71)*beamPower.z;
      lit=.34*lit+.33*(texture(beamDepth,at+vec3(offset,0.))+texture(beamDepth,at-vec3(offset,0.)));
    }
    return cone*beamPower[side]*lit;
  }
  float lowBeams(vec3 p,float blur){
    return beamAt(p,0,blur)+beamAt(p,1,blur);
  }
`;

export const beamUniforms={
  beamPower:{value:new T.Vector4()},beamDepth:{value:null},
  beamVP:{value:[new T.Matrix4(),new T.Matrix4()]},
  beamDirection:{value:new T.Vector3()}
};

export function dippedProjectors(renderer,scene,depthMat,createDepth){
  const {beamPower,beamDepth,beamVP,beamDirection}=beamUniforms;
  const atlas=createDepth(),camera=new T.PerspectiveCamera(55,2,.06,36);
  camera.layers.set(2);
  renderer.initRenderTarget(atlas);
  beamDepth.value=atlas.depthTexture;
  let last,body;
  const end=new T.Vector3();
  return (car,tier,day)=>{
    const power=beamPower.value;
    power.set(0,0,0,0);
    const group=car?.model,data=group?.userData;
    if(!data?.headlamps||!tier||day>.987)return;
    const mask=data.bulbs;
    if(mask.x+mask.y<.001)return;
    if(group!==last){last=group;body=group.getObjectByName('Coachwork');}
    if(!body)return;
    const w=tier===2?512:320,h=w/2;
    if(atlas.width!==2*w)atlas.setSize(2*w,h);
    const visible=group.visible,auto=renderer.autoClear,background=scene.background;
    const override=scene.overrideMaterial;
    body.updateWorldMatrix(true,false);
    const axis=beamDirection.value.set(0,0,1).transformDirection(body.matrixWorld);
    camera.up.set(0,1,0).transformDirection(body.matrixWorld);
    group.visible=false;
    scene.overrideMaterial=depthMat;
    // A scene background color forces a GL clear even with autoClear off.
    // Clearing on the second projection would erase the first lens' depth.
    scene.background=null;
    renderer.autoClear=false;
    try{
      atlas.viewport.set(0,0,2*w,h);
      renderer.setRenderTarget(atlas);renderer.clear();
      for(let side=0;side<2;side++){
        if(mask.getComponent(side)<.001)continue;
        camera.position.copy(data.headlamps[side]).applyMatrix4(body.matrixWorld);
        camera.lookAt(end.copy(camera.position).add(axis));camera.updateMatrixWorld();
        beamVP.value[side].multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
        atlas.viewport.set(w*side,0,w,h);
        renderer.setRenderTarget(atlas);renderer.render(scene,camera);
      }
    }finally{
      renderer.autoClear=auto;group.visible=visible;
      scene.overrideMaterial=override;scene.background=background;
    }
    const fade=1.-T.MathUtils.smoothstep(day,.57,.987);
    power.set(.81*mask.x,.96*mask.y,1/h,fade);
  };
}
