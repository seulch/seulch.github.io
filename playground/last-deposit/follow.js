import * as T from 'three';
import {blend,clamp,delta,dist,inside,mix} from './map.js';
import {smooth} from './transfer.js';
import {near} from './street-physics.js';
import {ChaseClearance,carClearance} from './sightline.js';
import {heightAfterLanding} from './movement.js';
import {clearCockpit,placeDriver} from './vehicles/cockpit.js';

const {sin,cos,min,max,abs,PI}=Math;
// The boom is pulled in immediately on obstruction. Ease it out again more
// slowly than the player's head, to avoid pumping in narrow alleys.
export class FollowCamera{
  constructor(){
    this.aimAt=new T.Vector3();
    this.boom=new ChaseClearance(near);
    this.reset();
  }
  reset(){this.fresh=true;this.clearance=1;this.zoom=this.boom.offset=0;}
  place(g,dt,instant=false){
    const {camera,life,foot,indoor,eyeLevel}=g,p=life.p,vehicle=p.car,boarding=life.boarding;
    const reduced=g.ui.prefs.reducedMotion,aim=p.aim&&!vehicle&&!indoor&&!boarding;
    const snap=instant||this.fresh||dt<=0;
    const damp=(a,b,k)=>snap?b:blend(a,b,k,dt);
    const speed=abs(p.speed),stance=foot.crouch,land=reduced?0:heightAfterLanding(foot.landing);
    let yaw=g.view,pitch=g.pitch,px=p.x,pz=p.z,ride=vehicle?1:0;
    const van=(boarding?.car||vehicle)?.type==='van';
    this.zoom=damp(this.zoom,aim?1:0,aim?19:14);
    const zoom=this.zoom;
    if(eyeLevel&&vehicle&&!boarding&&!g.hoodView&&!indoor){
      const look=clamp(delta(p.yaw,g.view),-1.205,1.205);
      if(placeDriver(camera,vehicle,look,pitch,reduced)){
        g.view=p.yaw+look;p.model.visible=false;
        this.setFov(camera,74+(reduced?0:min(speed*.123,4)),dt,snap);
        camera.updateMatrixWorld();this.fresh=false;
        return;
      }
    }
    clearCockpit(camera);
    if(boarding){
      const b=boarding,overall=clamp(b.elapsed/(b.walk+b.duration),0,1);
      const q=smooth(overall),c=b.car;
      // Frame the opening from the side of the car. The transition's start
      // and end share the normal on-foot and chase camera transforms.
      const end=b.entering?c.yaw:b.foot.yaw;
      const pan=(b.startView??yaw);
      yaw=pan+delta(pan,end)*q;
      if(!eyeLevel&&!reduced){
        // Hold the door in frame until the driver ducks under the roof.
        const arc=b.entering?smooth(b.elapsed/(b.walk+.29))*(1-smooth((b.progress-.40)/.60)):sin(PI*overall)**2;
        yaw-=b.side*.88*arc;
      }
      pitch=(b.startPitch||0)*(1-q);
      const seat=smooth((b.progress-.12)/.75);
      ride=b.entering?seat:1-seat;
      const a=b.elapsed<b.walk?b.actor:b.foot;
      px=mix(a.x,c.x,ride);pz=mix(a.z,c.z,ride);
      if(!eyeLevel){
        const pre=b.entering?smooth(overall):1-smooth(overall);
        ride=pre;
      }
    }
    const s=sin(yaw),c=cos(yaw);
    const target=this.aimAt,pos=camera.position;
    if(eyeLevel){
      const look=vehicle&&!boarding?clamp(delta(p.yaw,g.view),-1.06,1.06):0;
      if(vehicle&&!boarding){g.view=p.yaw+look;yaw=g.view;}
      const lead=ride*(van?1.81:.88),carYaw=boarding?.car.yaw??p.yaw;
      // The van has a high, nearly vertical windshield. Go over its header
      // as the eye-level view moves between the sidewalk and the hood.
      const phase=boarding?(boarding.entering?boarding.progress:1-boarding.progress):0;
      const lift=(van?.665:.095)*smooth((phase-.035)/.235)*(1-smooth((phase-.51)/.4));
      const motion=reduced||vehicle||p.y||boarding?0:min(1,speed/3.25);
      const bob=motion*.013*sin(foot.stride*2);
      const lateral=motion*.011*cos(foot.stride);
      const height=1.64+p.y+bob-.417*stance-.081*land;
      const hood=(van?1.37:1.348)+(vehicle?.model.position.y??.012)-.012+.24*look*look;
      pos.set(px+lead*sin(carYaw)+lateral*c,mix(height,hood,ride)+lift,pz+lead*cos(carYaw)-lateral*s);
      if(indoor)g.rooms.camera(p,camera);
      target.set(pos.x+sin(yaw),pos.y-pitch-mix(.018,van?.163:.046,ride),pos.z+cos(yaw));
      p.model.visible=false;
      this.setFov(camera,mix(mix(68,46,zoom),65+(reduced?0:min(speed*.22,7)),ride),dt,snap);
    }else{
      const f=indoor?3.15:mix(3.62,2.33,zoom);
      const len=mix(f,6.95+(reduced?0:speed*.051),ride);
      const shoulder=mix(.44,.68,zoom)*(1-ride);
      const lift=mix(indoor?2.23:mix(1.91,1.68,zoom),2.42+(reduced?0:min(.72,speed*.032)),ride);
      const base=1.6+p.y*.55-.34*stance-.072*land;
      let x=-s*len-c*shoulder,z=-c*len+s*shoulder;
      let space=1;
      if(!indoor){
        space=this.boom.resolve(px,pz,s,c,len,lift+pitch*len,shoulder,ride,dt,snap,speed,reduced);
        x=this.boom.x;z=this.boom.z;
        if(!vehicle&&!boarding)space=carClearance(life.cars,px,pz,base,x,z,lift-1.6+pitch*len,space);
        const steps=Math.ceil(len/.14);
        for(let i=1;i<=steps;i++){
          if(inside(px+x*i/steps,pz+z*i/steps,.154)){
            space=min(space,max(.045,(i-1)/steps));break;
          }
        }
      }
      if(space<this.clearance||snap)this.clearance=space;
      else this.clearance=damp(this.clearance,space,7.85);
      const fraction=this.clearance;
      const height=max(.58,base+(lift-1.6+pitch*len)*fraction);
      pos.set(px+x*fraction,height,pz+z*fraction);
      target.set(px+s*5,p.y*.30+mix(1.32,1.08,ride)-.29*stance-.047*land-pitch*5,pz+c*5);
      if(!indoor&&this.boom.offset){
        const lead=5/Math.hypot(x+c*shoulder,z-s*shoulder);
        target.x=px-(x+c*shoulder)*lead;
        target.z=pz-(z-s*shoulder)*lead;
      }
      if(indoor){
        g.rooms.camera(p,camera,target);
        const clearance=dist(pos,p)/Math.hypot(x,z);
        this.clearance=min(this.clearance,clearance);
      }
      if(!vehicle&&!boarding){
        p.model.visible=this.clearance>.263;
        if(!indoor)for(const w of life.crew){
          if(w.active&&dist(w,pos)<1.26)w.model.visible=w.shadow.visible=false;
        }
      }
      const driveFov=55+(reduced?0:min(11,speed*.42));
      this.setFov(camera,mix(mix(58,50,zoom),driveFov,ride),dt,snap);
    }
    camera.lookAt(target);
    if(!reduced&&life.impact>.32&&g.ui.mode()==='play')camera.rotation.z+=.009*Math.sin(g.time*67);
    camera.updateMatrixWorld();this.fresh=false;
  }
  setFov(camera,target,dt,snap){
    // Keep both sides of a car visible when turning a phone upright.
    target+=clamp((1-camera.aspect)*34,0,22);
    const fov=snap?target:blend(camera.fov,target,18,dt);
    if(abs(camera.fov-fov)>.0008){
      camera.fov=fov;camera.updateProjectionMatrix();
    }
  }
}
