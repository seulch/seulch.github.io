// The handoff between a street rig and its matching seated rig. Both
// characters share a skeleton and clothing, including the driver's outfit.
import {Group,Mesh,Vector3,MathUtils} from 'three';
import {boardActor} from '../actors.js';

const {smoothstep:ease,lerp}=MathUtils;
const {sin,cos,atan2,PI}=Math;
const point=new Vector3(),handle=new Vector3();
const shortest=(a,b,t)=>a+t*atan2(sin(b-a),cos(b-a));

// Reuse the closed mesh buffers. The main body and windows always use two
// draws. Each animated door adds just its panel and a pane during boarding.
function hingeDoor(transfer,side,front,kind){
  const hinge=new Group(),rear=kind==='rear';
  hinge.name=rear?'Rear door':kind==='driver'?'Front door':'Passenger door';
  hinge.position.set(side*(transfer.spec.W-.056),0,front);
  for(const {source,closed} of transfer.parts){
    const {fixed,moving}=closed.doors[rear?2*side:side];
    const mesh=new Mesh(moving,source.material);
    mesh.position.copy(hinge.position).negate();
    mesh.renderOrder=source.renderOrder;
    mesh.castShadow=source.castShadow;
    mesh.receiveShadow=source.receiveShadow;
    hinge.add(mesh);
    source.geometry=kind==='passenger'?closed.doors.both:fixed;
  }
  transfer.skin.add(hinge);
  return hinge;
}

function participant(actor,seat){
  const bones=actor.getObjectByName('Character').skeleton.bones;
  const seated=seat.getObjectByName('Character').skeleton;
  const blend=bones.map(b=>[b,seated.getBoneByName(b.name)]);
  return {actor,seat,blend};
}

function start(state,side,actor,driver){
  const {skin,panes,spec}=state;
  const parts=[skin,panes].map(source=>({source,closed:source.geometry}));
  const transfer={parts,spec,skin,side,riders:[participant(actor,driver)]};
  transfer.hinge=hingeDoor(transfer,side,spec.door.front,'driver');
  return transfer;
}

function swing(hinge,side,limit,t){
  const amount=ease(t,.114,.417)*(1-ease(t,.565,.961));
  hinge.rotation.y=-side*(limit*amount+.022*sin(PI*ease(t,.399,.542)));
}

function seatVisible(state,i,visible){
  if(state.occupants[i])state.occupants[i].model.visible=visible;
  // The three shoulder belts share the instrument-light uniform.
  state.uniforms.interior.value.setComponent(i?i+1:0,visible?1:0);
}

export function board(state,group,actor,foot,progress,entering,dt){
  const driver=state.occupants[0]?.model;
  if(!driver)return;
  const {skin,spec}=state;
  const t=entering?progress:1-progress;
  if(!state.boarding){
    const side=skin.worldToLocal(point.set(foot.x,0,foot.z)).x<0?-1:1;
    state.boarding=start(state,side,actor,driver);
  }
  const {hinge,side}=state.boarding;
  swing(hinge,side,spec.type==='tuner'?.847:spec.van?1.167:1.098,t);
  // A brief suspension response as the hips transfer weight to the seat.
  // Use absolute offsets: parked cars do not run the suspension integrator.
  const load=sin(PI*ease(t,.425,.909));
  skin.position.y=-.012*load;
  skin.rotation.z=-side*.007*load;
  if(side<0&&state.mina)seatVisible(state,1,t>=.899);
  moveRider(state,group,foot,0,t,side,hinge,dt);
}

export function passenger(state,group,actor,index,foot,progress,entering,dt){
  const transfer=state.boarding,i=index+1;
  const target=state.occupants[i]?.model;
  if(!target||!(index?state.tae:state.mina))return;
  const side=-transfer.side,phase=entering?progress:1-progress;
  const t=phase+(index?-.038:.021)*sin(PI*ease(phase,0,.895));
  const {spec}=state,door=spec.door;
  transfer.riders[i]??=participant(actor,target);
  transfer.other??=hingeDoor(transfer,side,door.front,'passenger');
  let hinge=transfer.other;
  if(index&&door.back!==undefined){
    hinge=transfer.rear??=hingeDoor(transfer,side,door.rear,'rear');
    swing(hinge,side,spec.van?1.21:1.095,t);
  }else if(!index||!transfer.riders[1]){
    swing(hinge,side,spec.type==='tuner'?.847:1.106,t);
  }
  // The walking controller still owns this actor until they reach the latch.
  if(entering&&t===0){
    seatVisible(state,i,false);
    actor.visible=true;
    return;
  }
  moveRider(state,group,foot,i,t,side,hinge,dt);
}

function moveRider(state,group,foot,i,t,side,hinge,dt){
  const {skin,spec,cabin}=state;
  const {actor,seat,blend}=state.boarding.riders[i];
  seatVisible(state,i,t>=.899);
  actor.visible=!seat.visible;
  if(!actor.visible)return;
  const yaw=group.rotation.y,back=i===2,high=spec.van&&!back;
  const offset=skin.worldToLocal(point.set(foot.x,foot.y??group.position.y,foot.z));
  const crossing=side*seat.position.x<0;
  // Take a short step back as the door opens, turn the hips beneath the
  // header, then move in over the sill. A van has a taller and deeper step.
  const turn=ease(t,.131,.412),pivot=ease(t,.416,.818);
  const sit=ease(t,.324,.851);
  // The rear passenger plants the outboard foot until the knee clears the
  // lower door rail, then shuffles across the bench to the assigned seat.
  const toward=back?ease(t,crossing?.419:.36,.86):
    crossing?ease(t,i===1?.45:.28,.868):ease(t,.305,.809);
  const clearance=sin(PI*ease(t,.123,.477));
  const reach=sin(PI*ease(t,0,.276));
  const cross=crossing?(back?.031:.079)*sin(PI*ease(t,.53,.887)):0;
  const stride=sin(PI*ease(t,.354,.856));
  point.x=lerp(offset.x,seat.position.x,toward)+side*(.043*clearance-.164*reach);
  point.z=high
    ?lerp(offset.z,cabin.front,ease(t,.363,.812))-.201*clearance-.049*stride
    :lerp(offset.z,seat.position.z,ease(t,.217,.601))-.088*clearance+.069*stride;
  // The coupe has a single long door per side. Slip through the rear of
  // the opening and slide back onto the bench behind the bucket seat.
  if(back&&spec.type==='tuner')point.z+=.282*stride;
  point.y=lerp(offset.y,seat.position.y,sit)+cross+.023*stride;
  actor.position.copy(skin.localToWorld(point));
  const facing=shortest(foot.yaw,yaw+side*.824,turn);
  actor.rotation.y=shortest(facing,yaw,pivot);
  actor.scale.setScalar(lerp(1,seat.scale.x,sit));

  // Transfer the hand from the outside latch to the inside pull rail.
  const grip=ease(t,.239,.365);
  const tail=back?(spec.door.back??spec.door.rear):spec.door.rear;
  handle.set(side*lerp(spec.W+.011,spec.W*.822-.067,grip),
    lerp(spec.top(tail)-.165,spec.van?.869:.747,grip),
    lerp(tail+.17,back?cabin.rear+.095:high?.666:.248,grip));
  hinge.localToWorld(handle.sub(hinge.position));
  boardActor(actor,dt,Math.min(1,t/.89),side,back&&!spec.door.back?null:handle);

  // Preserve the exact steered wrist angles and the passengers' resting
  // poses rather than jumping to the seated skeleton at the last frame.
  const grasp=ease(t,.691,.893);
  const tuck=back?ease(t,.42,.664):ease(t,.485,.775);
  if(tuck>0)for(const [bone,target] of blend){
    const weight=bone.name.startsWith('Calf')||bone.name.startsWith('Foot')?tuck:grasp;
    bone.quaternion.slerp(target.quaternion,weight);
    bone.position.lerp(target.position,grasp);
    bone.scale.lerp(target.scale,grasp);
  }
}

export function unboard(state,actor,entering){
  const transfer=state.boarding;
  if(transfer){
    for(const {source,closed} of transfer.parts)source.geometry=closed;
    for(const door of [transfer.hinge,transfer.other,transfer.rear])door?.removeFromParent();
    state.skin.position.y=state.skin.rotation.z=0;
    for(const rider of transfer.riders)if(rider){
      rider.actor.visible=!entering;
      rider.actor.scale.setScalar(1);
    }
    seatVisible(state,0,!!entering);
    seatVisible(state,1,!!(entering&&state.mina));
    seatVisible(state,2,!!(entering&&state.tae));
    state.boarding=null;
  } else {
    actor.visible=!entering;
    actor.scale.setScalar(1);
  }
}
