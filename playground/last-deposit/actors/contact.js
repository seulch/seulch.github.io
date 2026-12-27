// One translucent batch for all outdoor body and shoe contacts. The real,
// animated character is already in the planar reflection. Only attenuate
// the light close to the shoe, leaving room for that reflected silhouette.
import * as T from 'three';
import {footHeight} from '../vehicles/ground.js';

const {sin,cos,max,min,hypot}=Math;
const heel=new T.Vector3(),ball=new T.Vector3();
const centre=new T.Vector3();

export function makeContacts(scene,footfall,terrain) {
  const plane=new T.PlaneGeometry(1,1);
  const geometry=new T.InstancedBufferGeometry();
  geometry.setAttribute('position',plane.getAttribute('position'));
  geometry.setIndex(plane.getIndex());
  // Each contact stores its world centre, opacity and two oriented axes.
  // One body and up to four foot pads per actor, including the player.
  const capacity=56*5;
  function attr(name) {
    const a=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4);
    a.setUsage(T.DynamicDrawUsage);
    geometry.setAttribute(name,a);
    return a;
  }
  const pad=attr('pad'),axis=attr('axis');
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`
      attribute vec4 pad,axis;
      varying vec2 radial;
      varying float strength;
      void main(){
        radial=position.xy*2.;
        strength=pad.w;
        vec3 p=pad.xyz;
        p.xz+=axis.xy*position.x-axis.zw*position.y;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec2 radial;
      varying float strength;
      void main(){
        float r2=dot(radial,radial);
        float a=exp2(-4.65*r2)*(1.-smoothstep(.61,1.,r2));
        gl_FragColor=vec4(.001,.0015,.0023,a*strength);
      }`
  });
  const mesh=new T.Mesh(geometry,material);
  mesh.name='Shoe contacts';
  mesh.frustumCulled=false;
  mesh.renderOrder=-1;
  scene.add(mesh);
  const actors=[];
  let interior=false;
  function surface(x,z,u,v){
    if(terrain&&!interior)return terrain.height(x,z,.104,u,v,.053);
  }
  let n=0;
  function stamp(p,y,u,v,width,length,amount) {
    if(amount<.015||n>=capacity)return;
    pad.setXYZW(n,p.x,y,p.z,amount);
    axis.setXYZW(n,v*width,-u*width,u*length,v*length);
    n++;
  }
  function sole(p,floor,deck,u,v,width,length,strength) {
    const lift=max(0,p.y-floor-.004);
    if(lift>.23)return;
    const spread=lift*1.54;
    const amount=strength/(1+lift*27)**2;
    stamp(p,deck,u,v,width+spread,length+spread,amount);
  }

  // Lane markings sit above the asphalt. Elsewhere stay just above the
  // sampled deck, including the sloping ends of raised stone curbs.
  const padHeight=y=>y<.02?.030:y+.006;
  function register(model,legs,bones) {
    // Existing camera and encounter code can hide a companion's shadow.
    const handle={model,legs,bones,visible:true};
    actors.push(handle);
    return handle;
  }
  function update(indoor,dt=0,wet=0,tier=0) {
    interior=indoor;
    n=0;
    footfall?.begin(dt,wet,tier,indoor);
    for(const actor of actors) {
      const {model,legs,bones,visible}=actor;
      if(!visible||!model.visible||(indoor&&actor!==actors[0]))continue;
      const jump=model.userData.jumpHeight||0;
      const ground=model.position.y-jump;
      // The road is at zero, lane paint at .026 and paving at .06.
      const deck=indoor?.012:padHeight(ground);
      const a=model.rotation.y;
      const down=model.userData.fallen,fall=model.userData.fallPose;
      if(fall&&!indoor){
        // The heels, hands and head arrive at different times. Fade each
        // projected contact by height, including the drop from the hand.
        const u=sin(a),v=cos(a);
        const part=(bone,r,w,h,k)=>{
          bone.getWorldPosition(centre);
          const gap=max(0,centre.y-ground-r);
          stamp(centre,deck,u,v,w+gap*.47,h+gap*.4,k/(1+gap*8)**2);
        };
        part(bones.Pelvis,.159,.9,.94,.74);
        part(bones.Chest,.144,1,.85,.69);
        part(bones.Head,.127,.61,.64,.66);
        for(const leg of legs){
          part(leg.foot,.087,.38,.59,.72);
          part(leg.calf,.091,.43,.69,.57);
          part(leg.hand,.063,.46,.47,.68);
          part(leg.elbow,.078,.49,.52,.55);
        }
        if(fall.cover){
          const b=fall.cover;
          stamp(b,deck,u,v,1.28,1.16,.42*min(1,fall.time*1.8));
        }
        continue;
      }
      if(!indoor) {
        centre.copy(model.position);
        stamp(centre,deck,sin(a),cos(a),down?.95:1.16+jump*.22,
          down?2.45:.93+jump*.28,down?.69:.39/(1+1.97*jump));
      }
      const data=model.userData,landed=actor.strike!==data.footstrike&&data.footstrike>0;
      actor.strike=data.footstrike;
      if(down||data.lowDetail)continue;
      for(const {foot,ankle,profile,sign} of legs) {
        // Resolve the sole in the posed foot's basis, not the root heading.
        // The two pads roll independently during heel strike and toe-off.
        foot.updateWorldMatrix(true,false);
        const yaw=sign*profile[2],x=sin(yaw),z=cos(yaw);
        const back=-profile[0]*.21,front=profile[1]*.82;
        heel.set(back*x,-ankle.y,back*z).applyMatrix4(foot.matrixWorld);
        ball.set(front*x,-ankle.y,front*z).applyMatrix4(foot.matrixWorld);
        const dx=ball.x-heel.x,dz=ball.z-heel.z;
        const len=max(.001,hypot(dx,dz)),u=dx/len,v=dz/len;
        const sample=terrain&&!indoor;
        const backY=sample?footHeight(terrain,heel,u,v):ground;
        const frontY=sample?footHeight(terrain,ball,u,v):ground;
        const heelDeck=sample?padHeight(backY):deck;
        const toeDeck=sample?padHeight(frontY):deck;
        if(landed&&!jump&&(!data.strikeSide||sign===data.strikeSide)){
          footfall?.strike(heel,ball,max(heelDeck,toeDeck),u,v,data.strikeSpeed);
        }
        const alpha=indoor?.59:.86;
        sole(heel,backY,heelDeck,u,v,.251,.302,alpha);
        sole(ball,frontY,toeDeck,u,v,.269,.345,alpha);
      }
    }
    footfall?.finish();
    mesh.visible=n>0;
    geometry.instanceCount=n;
    for(const a of [pad,axis]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0,n*4);
      a.needsUpdate=true;
    }
  }
  return {register,update,mesh,surface};
}
