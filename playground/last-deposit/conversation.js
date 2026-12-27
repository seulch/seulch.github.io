import * as T from 'three';
import {animateActor,makeActor,setOutfit,storyPose} from './actors.js';
import {phrase,sayAt} from './actors/speech.js';
import {chapters} from './story.js';
import {nightTime} from './session.js';

const {sin,cos,min,max,exp}=Math;
const roles=new Map([['Joon','player'],['Mina','mina'],['Tae','tae']]);

// Cache the view at the pause point. Defocus it once at half resolution.
// Actors, wardrobe, props, expressions and camera are real-time 3D.
function backdrop(){
  const screen=new T.Scene(),camera=new T.Camera(),target=new T.WebGLRenderTarget(1,1);
  const source=new T.FramebufferTexture(1,1);
  source.minFilter=source.magFilter=T.LinearFilter;
  const blur=new T.ShaderMaterial({
    uniforms:{source:{value:source},radius:{value:new T.Vector2()}},
    vertexShader:`varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`uniform sampler2D source;uniform vec2 radius;varying vec2 v;
      void main(){
        float angle=6.283185*fract(52.982*sin(dot(gl_FragCoord.xy,vec2(.1769,.653))));
        vec2 d=vec2(cos(angle),sin(angle));
        vec3 light=vec3(0.);
        float weights=0.;
        for(int i=0;i<80;i++){
          float r=sqrt((float(i)+.5)/80.);
          vec3 c=texture2D(source,v+d*radius*r).rgb;
          c*=c;
          float w=1.+4.8*smoothstep(.24,.9,max(max(c.r,c.g),c.b));
          light+=c*w;
          weights+=w;
          d=mat2(-.737369,.67549,-.67549,-.737369)*d;
        }
        vec2 p=v-.5;
        gl_FragColor=vec4(light/weights*(.71-.84*dot(p,p))*vec3(.79,.89,1.),1.);
      }`
  });
  const plane=new T.Mesh(new T.PlaneGeometry(2,2),blur);
  plane.frustumCulled=false;screen.add(plane);
  return game=>{
    const {renderer,life,hud}=game;
    const hide=[life.p.model,life.footShadow,...life.crew.flatMap(w=>[w.model,w.shadow]),
      game.guest,hud.lane,hud.marker];
    if(life.p.car)hide.push(life.p.car.model);
    const visible=hide.map(obj=>obj.visible),clean=game.cleanView;
    hide.forEach(obj=>obj.visible=false);game.cleanView=true;
    try{
      game.render(0);
      const {width:w,height:h}=renderer.domElement;
      source.image.width=w;source.image.height=h;source.needsUpdate=true;
      renderer.copyFramebufferToTexture(source);
      const scale=min(.4,800/w,530/h);
      target.setSize(max(1,Math.round(w*scale)),max(1,Math.round(h*scale)));
      blur.uniforms.radius.value.set(.021*h/w,.021);
      renderer.setRenderTarget(target);renderer.render(screen,camera);
    }finally{
      renderer.setRenderTarget(null);game.cleanView=clean;
      hide.forEach((obj,i)=>obj.visible=visible[i]);source.dispose();
    }
    return target.texture;
  };
}

function phone(){
  const group=new T.Group(),edge=new T.MeshStandardMaterial({color:0x393c43,metalness:.81,roughness:.32});
  const back=new T.MeshStandardMaterial({color:0x172332,metalness:.49,roughness:.29});
  const lens=new T.MeshStandardMaterial({color:0x0c0d19,metalness:.66,roughness:.075});
  function part(geometry,material,x,y,z){
    const obj=new T.Mesh(geometry,material);obj.position.set(x,y,z);group.add(obj);return obj;
  }
  const hull=new T.Shape();
  const x=.035,y=.073,r=.009;
  hull.moveTo(-x+r,-y);hull.lineTo(x-r,-y);hull.quadraticCurveTo(x,-y,x,-y+r);
  hull.lineTo(x,y-r);hull.quadraticCurveTo(x,y,x-r,y);hull.lineTo(-x+r,y);
  hull.quadraticCurveTo(-x,y,-x,y-r);hull.lineTo(-x,-y+r);hull.quadraticCurveTo(-x,-y,-x+r,-y);
  part(new T.ExtrudeGeometry(hull,{depth:.006,bevelSegments:3,bevelSize:.0018,bevelThickness:.0017,curveSegments:6}),edge,0,0,-.003);
  part(new T.ShapeGeometry(hull),back,0,0,.0048);
  for(const height of [.058,.04]){
    part(new T.CylinderGeometry(.008,.008,.0021,24),edge,.021,height,.0056).rotation.x=Math.PI/2;
    part(new T.CylinderGeometry(.0062,.0062,.0024,24),lens,.021,height,.0061).rotation.x=Math.PI/2;
  }
  part(new T.BoxGeometry(.002,.019,.0035),edge,-.037,.022,0);
  return group;
}

export function conversation(game){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(28,1,.025,8);
  const photo=backdrop(),actors=new Map(),handset=phone();
  const sky=new T.HemisphereLight(0xa3c6ee,0xffb599,1);
  const key=new T.DirectionalLight(0xffd6b1,2.03);
  const rim=new T.DirectionalLight(0x8cdbff,3.21);
  const bounce=new T.DirectionalLight(0xff775c,.56);
  scene.add(sky,key,rim,bounce);scene.environment=game.scene.environment;
  let actor,role,line,side,speaking,call,prev=0,time=0,t=0,active=false;
  const play={};
  function resize(){
    if(!active)return;
    scene.background=photo(game);
    camera.aspect=game.camera.aspect;camera.updateProjectionMatrix();
  }
  function start(lines,idx){
    const [who,text]=lines[idx];
    const first=!active;
    active=true;
    if(first){time=prev=0;resize();}
    const prevRole=role;
    role=roles.get(who)||'player';
    speaking=roles.has(who);
    call=lines===chapters[0].intro&&idx<3;
    line=phrase(text);t=0;
    side=role==='player'?1:-1;
    if(actor)actor.visible=false;
    if(!actors.has(role)){
      const model=makeActor(role);model.userData.performance=play;
      model.position.y=(1-model.children[0].scale.y)*1.64;
      actors.set(role,model);scene.add(model);
    }
    actor=actors.get(role);actor.visible=true;
    if(role==='player'&&(first||prevRole!==role))setOutfit(actor,game.s.coat);
    handset.visible=call;
    const inside=!!game.indoor,day=nightTime(game.s)<19&&nightTime(game.s)>6;
    key.position.set(2.65*side,2.96,3.37);rim.position.set(-3.21*side,2.44,-2.05);
    bounce.position.set(-3*side,.35,1.16);
    sky.intensity=inside?1.03:day?1.82:.81;key.intensity=inside?2.16:day?2.6:1.92;
    scene.environmentIntensity=inside?.14:.21;
    rim.intensity=inside?1.71:day?1.57:3.68;
    key.color.set(inside?0xffdebd:day?0xffedda:0xffd2aa);
    frame(performance.now());
    return speaking;
  }
  function frame(ms){
    const dt=prev?max(0,min((ms-prev)/1000,.09)):0;
    prev=ms;t+=dt;time+=dt;
    const reduced=game.ui.prefs.reducedMotion,motion=reduced?.18:1;
    const respond=exp(-((t-.69)**2)/.24),thought=exp(-((t-2.23)**2)/.46);
    sayAt(line,t,play);
    if(!speaking)play.open=play.round=play.teeth=play.emphasis=0;
    play.focus=side*(.36-.38*thought);
    play.tension=call?.53:.26;
    play.tilt=-.21-(speaking?.12:.48)*thought+.25*play.emphasis;
    play.brow=.26*respond+.51*play.emphasis-.32*thought-(speaking?.09:.25);
    actor.rotation.y=side*(call?.46:.32);
    animateActor(actor,dt,0);
    const nod=(.051*respond+.094*thought-.072*play.emphasis+.009*sin(time*1.7))*motion;
    const turn=side*(.028*sin(time*.88)-.083*thought)*motion;
    storyPose(actor,nod,turn,call?handset:null);
    const tall=camera.aspect<.94;
    const f=(tall?.83:camera.aspect>1.98?.64:.59)+.032*cos(.45*time)*motion;
    const x=side*(tall?.023:min(.15,camera.aspect*.061));
    const y=1.64-f*(tall?.195:.154);
    camera.position.set(x,1.582,f/(2*Math.tan(14*Math.PI/180)));
    camera.lookAt(x,y,0);
    game.renderer.render(scene,camera);
  }
  function end(){
    active=false;prev=0;
    game.render(0);
  }
  return {get active(){return active;},start,frame,resize,end};
}
