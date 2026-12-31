import {conversation} from './conversation.js';
import * as T from 'three';
import {createCity} from './city.js';
import {dressStreets} from './streets.js';
import {createInteriors} from './interiors.js';
import {loadActors,makeActor,animateActor} from './actors.js';
import {loadCars} from './vehicles.js';
import {StreetLife} from './street-life.js';
import {Navigation} from './navigation.js';
import {Gigs} from './gigs.js';
import {services} from './services.js';
import {chapters,endings} from './story.js';
import {save,mission,nightTime,wetness,money,weapons,wallClock,names} from './session.js';
import {offset,places,dist,clamp,blend,delta,nearestPlace} from './map.js';
import {Hud} from './hud.js';
import {DistantTraffic} from './distant-traffic.js';
import {avenueCars} from './avenue-cars.js';
import {TouchControls} from './touch.js';
import {ResolutionControl} from './resolution.js';
import {FollowCamera} from './follow.js';
import {cycleCamera} from './vehicles/camera-modes.js';
import {FootMotion,recenter} from './movement.js';

const {sin,cos,PI,abs,min,max}=Math;
const $=id=>document.getElementById(id);
const loc=({x,z,yaw})=>({x,z,yaw});
export class Game{
  constructor(s,ui,audio){
    Object.assign(this,{s,ui,audio});
    this.foot=new FootMotion();this.follow=new FollowCamera();this.lastStrike=0;
    this.time=0;this.keys=new Set();this.view=s.checkpoint.yaw;this.pitch=0;
    this.indoor=null;this.scale=1;this.frames=[];this.lastStep=0;this.steerUntil=0;
    this.slow=0;this.sinceUpdate=0;this.lastHud=0;this.lastSave=0;this.lastMix=0;this.lastTick=0;
  }
  async init(assets){
    this.scene=new T.Scene();this.camera=new T.PerspectiveCamera(63,innerWidth/innerHeight,.063,595);
    this.camera.rotation.order='YXZ';
    this.renderer=new T.WebGLRenderer({canvas:$('scene'),antialias:true,powerPreference:'high-performance'});
    this.configure();
    const [city]=await Promise.all([createCity(this.renderer,this.scene,assets),loadActors(assets),loadCars()]);
    this.city=city;
    this.ui.progress('Opening the streets',1);
    this.dress=await dressStreets(city.world,city.mat.uniforms);
    this.rooms=await createInteriors(this.scene,city,assets.rooms);
    this.life=new StreetLife(this.scene,this.s,this.audio,t=>this.say(t),city.ground,city.footfall);
    this.life.distant=new DistantTraffic();
    this.life.showAvenues=avenueCars(T,this.life.group,city.mat.uniforms);
    this.life.onTransferInterrupted=()=>this.checkpoint();
    this.gigs=new Gigs(this);this.navigation=new Navigation(this);this.hud=new Hud(this);
    this.staff=new Map();this.guest=makeActor('civilian',4);this.staff.set('clinic',this.guest);this.guest.visible=false;this.scene.add(this.guest);
    this.touch=new TouchControls(this);this.input();
    this.ui.progress('Lighting interiors',2);
    // Compile the separate indoor light setup and upload the room atlas behind the loading screen.
    const prepared=this.city.prepareStreet(this.life.p,this.quality);
    this.rooms.enter('garage',true);
    this.life.show(0,true,this.quality);
    this.camera.position.set(0,2.1,5.4);this.camera.lookAt(0,1,-2);
    this.scene.fog=null;this.guest.visible=true;this.guest.position.set(1,0,-2);
    this.city.render(this.camera,this.life.p,21.5,1,this.quality,0,null,true);
    await this.renderer.compileAsync(this.scene,this.camera);
    this.rooms.exit();this.guest.visible=false;
    this.life.show(0,false,this.quality);
    this.ui.progress('Preparing street lighting',3);
    await prepared;
    const {p,ride}=this.life;
    this.dress(p,0);this.city.update(p,this.quality);
    // Compile the transparent cabin, driver and the street reflection passes
    // while the loader is visible, keeping the saved pose and car ownership.
    if(!p.car){
      const pose=loc(p),view=this.view;
      Object.assign(p,loc(ride),{car:ride});this.view=p.yaw;
      this.life.show(0,false,this.quality);this.aimCamera(.04,true);this.render(0);
      Object.assign(p,pose,{car:null});this.view=view;
      this.life.show(0,false,this.quality);
    }
    this.aimCamera(.04,true);
    this.render(0);
    await this.renderer.compileAsync(this.scene,this.camera);
    this.updateHUD();
    this.conversation=conversation(this);
  }
  configure(){
    this.frames.length=0;this.resolution=new ResolutionControl();
    this.native=this.ui.prefs.quality===3;this.quality=min(2,this.ui.prefs.quality);this.scale=1;this.resize();
  }
  resize(){
    // A 4K pixel budget keeps the multisample buffers within laptop GPU limits.
    const ratio=this.native?min(devicePixelRatio,Math.sqrt(8294400/(innerWidth*innerHeight))):min(devicePixelRatio,[1,1.35,1.8][this.quality],[1320,1890,2560][this.quality]/innerWidth)*this.scale;
    this.renderer.setPixelRatio(ratio);this.renderer.setSize(innerWidth,innerHeight,false);
    this.camera.aspect=innerWidth/innerHeight;this.camera.updateProjectionMatrix();
  }
  input(){
    addEventListener('resize',()=>{this.resize();if(this.conversation?.active)this.conversation.resize();else if(this.life)this.render(0);});
    addEventListener('keyup',e=>{
      this.keys.delete(e.code);
      if(e.code==='AltLeft'&&this.freeLook){
        this.freeLook=false;
        this.centerLook=true;
        this.steerUntil=this.time;
      }
    });
    const canvas=$('scene');
    canvas.addEventListener('contextmenu',e=>e.preventDefault());
    canvas.addEventListener('mousedown',e=>{
      if(this.ui.mode()!=='play'||e.sourceCapabilities?.firesTouchEvents||this.touch.active&&e.button===0&&!document.pointerLockElement)return;
      if(e.button===0&&!this.life.boarding&&!this.freeLook){this.keys.add('Fire');this.tapFire=true;}
      if(e.button===2)this.keys.add('Aim');
    });
    addEventListener('mouseup',e=>this.keys.delete(e.button===2?'Aim':'Fire'));
    addEventListener('mousemove',e=>{
      if(this.ui.mode()!=='play'||this.life.boarding||!this.freeLook&&!this.keys.has('Aim')&&!document.pointerLockElement)return;
      this.look(e.movementX,e.movementY,.0036);
    });
    document.addEventListener('pointerlockchange',()=>this.keys.delete('Fire'));
  }
  look(dx,dy,gain){
    if(this.life.boarding)return;
    if(!this.freeLook)this.centerLook=false;
    this.view-=clamp(dx,-85,85)*gain*this.ui.prefs.sensitivity;
    this.pitch=clamp(this.pitch+clamp(dy,-80,80)*gain*(5/6)*this.ui.prefs.sensitivity,-.44,.61);
    this.steerUntil=this.time+1.25;
  }
  release(){
    this.touch?.reset();
    this.keys.clear();this.tapFire=false;this.stopping=null;
    if(this.life?.boarding)this.life.boarding.next=null;
    if(this.freeLook)this.centerLook=true;
    this.freeLook=false;
    if(this.life){this.life.p.aim=false;this.life.p.hide=false;}
    this.foot.reset();
  }
  start(){
    requestAnimationFrame(t=>this.frame(t));
    const s=this.s;
    if(!s.started){
      s.started=true;this.checkpoint();
      if(!s.free)return this.intro();
      this.ui.panel('Free roam','Your night off','<p>Explore Gangnam with Mina and Tae. Use the city map for jobs, collect cars at the garage, and try a place of your own. Job payouts, purchases, and records save to this device.</p>',
        [{...this.ui.row('Hit the street',this.ui.play,'↵'),primary:true},this.ui.row('How to play',()=>this.ui.help(this.ui.play))]);
    }else this.ui.play();
  }
  intro(){
    const c=chapters[this.s.chapter];
    this.ui.dialogue(c.intro,()=>{
      if(this.s.chapter!==0)return this.ui.play();
      const guide=this.touch.active?
        '<p>Drag the left stick to move or steer. Swipe the street to look around. Tap <strong>Enter Dusk GT</strong> beside your car, then hold <strong>Gas</strong>.</p>':
        '<div class="controls"><div>Walk / drive <kbd>W A S D</kbd></div><div>Enter / exit car <kbd>F</kbd></div><div>Interact <kbd>E</kbd></div><div>Map <kbd>M</kbd></div></div>';
      const brief=()=>this.ui.panel('Chapter 01 · Gangnam','Half a Flight','<p>Your car is parked beside the garage. Follow the orange route to Mom’s apartment. Watch for the entrance marker, stop by the curb and continue on foot.</p>'+guide,
        [{...this.ui.row('Find Mom',this.ui.play,'↵'),primary:true},this.ui.row('All controls',()=>this.ui.help(brief))]);
      brief();
    });
  }
  say(text){$('toast').textContent=text;this.messageUntil=this.time+3.3;}
  checkpoint(){
    const s=this.s;
    // Until the handoff reaches the seat, keep the previous usable checkpoint.
    if(this.life.boarding?.scene)return true;
    this.life.snapshot();
    if(this.indoor)s.checkpoint={...this.streetPosition};
    this.lastSave=this.time;
    const ok=save(s);if(!ok)this.say('Save unavailable · export your checkpoint in Settings');
    return ok;
  }
  worldPosition(){return this.indoor?this.streetPosition:this.life.p;}
  target(){
    const step=mission(this.s);
    if(this.s.waypoint)return places[this.s.waypoint];
    const job=this.gigs.target();if(job)return job;
    if(!step)return null;
    if(step.take||step.keep&&this.life.p.car!==this.life.required)return {...loc(this.life.required),name:'Marked '+names[this.life.required.type]};
    return places[step.at];
  }
  key(e){
    if(e.code==='Space'||e.code.startsWith('Arrow'))e.preventDefault();
    if(e.code==='Tab'){
      e.preventDefault();this.hud.recall();return;
    }
    if(e.code==='AltLeft'){
      e.preventDefault();this.freeLook=true;this.centerLook=false;
    }
    this.keys.add(e.code);
    const {life,s}=this,p=life.p;
    if(e.code==='KeyM')return this.map(this.ui.play);
    if(e.code==='KeyG'){
      this.cleanView=!this.cleanView;
      $('hud').hidden=this.cleanView;
      return;
    }
    if(e.code==='KeyV'){
      cycleCamera(this,!!p.car);
      this.aimCamera(0,true);
      return;
    }
    if(e.code==='KeyC'){
      if(document.pointerLockElement)document.exitPointerLock();
      else $('scene').requestPointerLock?.()?.catch(()=>this.say('Use right drag to look around'));
    }
    if(p.struck)return;
    if(life.boarding){
      // Accept an interaction in the last few frames of closing a door.
      if(life.boarding.progress>.76&&['KeyE','KeyB','KeyF'].includes(e.code))life.boarding.next=e.code;
      return;
    }
    if(e.code==='KeyF'&&!this.indoor){
      if(p.y>0)return;
      if(p.car&&abs(p.speed)>.24&&abs(p.speed)<=10){
        this.stopping=p.car;
        return;
      }
      const result=life.switchCar();
      if(!result)return;
      if(life.boarding)Object.assign(life.boarding,{startView:this.view,startPitch:this.pitch});
      this.foot.reset();this.freeLook=this.centerLook=false;this.tapFire=false;
      this.view=p.yaw;this.pitch=0;this.steerUntil=0;
      this.updateHUD();
      const step=mission(s);
      if(result===life.required&&step?.take){
        // Let the door close before the scene interrupts play.
        if(life.boarding){life.boarding.scene=step;return;}
        return this.finish(step);
      }
      this.checkpoint();
    }
    if(e.code==='KeyH'&&p.car){this.audio.fx('horn');life.horn=.8;}
    if(e.code==='KeyE')this.interact();
    if(e.code==='KeyB'){
      const site=this.indoor?places[this.indoor]:nearestPlace(p);
      if(!this.indoor&&dist(p,site)>9)return this.say('Visit a marked location to use services');
      if(s.heat)return this.say('Lose the police before using local services');
      if(abs(p.speed)>2&&p.car)return this.say('Park first');
      if(!s.free&&mission(s).keep&&site.id==='garage')return this.say('Deliver the marked car first');
      services(this,site.id);
    }
    if(!p.car&&!life.boarding&&e.code==='Space'&&!p.y&&p.vy===0){p.vy=5.6;}
    if(e.code==='KeyR')life.refill();
    if(e.code==='KeyJ')this.tapFire=true;
    if(/^Digit[1-7]$/.test(e.code)){
      const n=Number(e.code.at(-1))-1;
      if(s.gear.includes(n)){s.gun=n;life.reload=0;this.audio.fx('switch');}
      else this.say('Unlock '+weapons[n].name+' at the garage');
    }
  }
  map(back){this.navigation.open(back);}
  casebook(back){
    const s=this.s,c=chapters[s.chapter],log=[];
    for(const [i,ch] of chapters.entries()){
      if(i>s.chapter||s.free&&!s.ending)break;
      const n=i<s.chapter||s.ending?ch.steps.length:s.step;
      const latest=ch.steps[n-1];
      log.push('<h3>'+(i+1)+' · '+ch.title+'</h3><p>'+(latest?.lines?.at(-1)?.[1]||ch.intro.at(-1)[1])+'</p>');
    }
    this.ui.panel('Casebook · '+money(s.cash),s.ending?(s.ending==='proof'?'On the record':'The settlement'):s.free?'After hours':c.title,
      '<p>Crew · Joon'+(s.crew.includes('mina')?' / Mina':'')+(s.crew.includes('tae')?' / Tae':'')+
      '<br>Homes and businesses · '+(s.properties.map(id=>places[id].name).join(', ')||'Home and garage')+
      '<br>Cars · '+s.owned.map(t=>names[t]).join(', ')+'<br>Side jobs · '+s.jobs+' &nbsp; Income · '+money(s.earnings)+'</p>'+
      (s.ending?'<p>'+(s.ending==='cash'?'Mom moved downstairs. Tae left the crew after the broadcast.':'The evidence aired. The families are pursuing their claims together.')+'</p>':'')+
      log.reverse().join(''),[this.ui.row('Back',back)],back);
  }
  enter(site){
    this.life.finishTransfer();this.foot.reset();this.follow.reset();
    this.streetPosition=loc(this.life.p);this.indoor=site.id;this.rooms.enter(site.id);
    this.keys.clear();this.guest.visible=false;
    const variant={shop:0,cafe:2,karaoke:7,clinic:4,bank:3,tower:1,hotel:6,news:5,print:8,club:11}[site.id];
    if(variant!==undefined){
      if(!this.staff.has(site.id)){
        const guest=makeActor('civilian',variant);this.staff.set(site.id,guest);this.scene.add(guest);
      }
      this.guest=this.staff.get(site.id);this.guest.visible=true;
    }
    this.guest.position.set(...(this.rooms.guest||[1.55,.02,-4.2]));this.guest.rotation.y=-.22;
    Object.assign(this.life.p,{x:0,z:4.4,yaw:PI,y:0,vy:0,speed:0});this.view=PI;this.pitch=0;
    this.audio.fx('door');this.refresh();
  }
  exit(){
    if(!this.indoor)return;
    const site=places[this.indoor];
    this.foot.reset();this.follow.reset();
    this.rooms.exit();this.indoor=null;this.guest.visible=false;
    Object.assign(this.life.p,this.streetPosition,{yaw:site.yaw,speed:0,y:0,vy:0});
    this.view=this.life.p.yaw;this.pitch=0;this.audio.fx('door');this.refresh();
  }
  context(){
    const {life,s,indoor}=this,p=life.p,step=mission(s),target=places[step?.at];
    const go=(text,run)=>({text,run});
    const note=text=>({text,run:()=>this.say(text),tip:true});
    if(indoor){
      if(dist(p,this.rooms.door)<1.9)return go('Return to street',()=>this.exit());
      if(target?.id===indoor&&step.inside&&dist(p,this.rooms.goal)<2.65&&!this.gigs.task()){
        if(step.clean&&s.heat)return note('Stay hidden until the search ends');
        return go(step.action,()=>this.finish(step));
      }
      return go('Local services',()=>s.heat?this.say('Wait out the search'):services(this,indoor));
    }
    const job=this.gigs.prompt();if(job)return go(job,()=>this.gigs.interact());
    if(step&&!this.gigs.task()&&dist(p,target)<(p.car?17:5.25)){
      if(life.activeGuards)return note('Defeat security · '+life.activeGuards+' left');
      if(step.take)return note(this.touch.active?'Tap Enter beside the marked vehicle':'Use F beside the marked vehicle');
      if(step.mode==='foot'&&p.car)return note(abs(p.speed)>3?'Stop at the curb':'Leave vehicle');
      if(step.mode==='car'&&!p.car)return note('Bring a car to this location');
      if(step.keep&&p.car!==life.required)return note('Bring the marked vehicle');
      if(step.clean&&s.heat)return note('Lose the police first');
      if(p.car&&abs(p.speed)>3)return note('Stop beside the marker');
      if(!step.inside)return go(step.action,()=>this.finish(step));
    }
    const site=nearestPlace(p);
    if(!p.car&&site.inside&&dist(p,site)<5.25){
      if(s.heat&&life.seen)return note('Break line of sight first');
      if(life.activeGuards&&site===target)return note('Deal with security first');
      return go('Enter '+site.name,()=>this.enter(site));
    }
    return null;
  }
  interact(){
    const option=this.context();
    if(option)option.run();else if(this.indoor)this.say('Walk to the door to exit');
    else this.say(this.touch.active?'Move closer to the marker':'Approach the marker · M opens the city map');
  }
  finish(step){
    const {s,ui}=this;
    const complete=()=>{
      this.audio.fx('win');
      ui.dialogue(step.lines,()=>{
        if(step.finale)return this.verdict();
        if(step.join&&!s.crew.includes(step.join))s.crew.push(step.join);
        if(step.wanted)this.life.raise(step.wanted);
        if(step.ambush&&!s.done.includes(s.chapter*10+s.step))s.done.push(s.chapter*10+s.step);
        const c=chapters[s.chapter];
        const advance=()=>{
          s.step++;s.timeLeft=0;s.waypoint=null;
          if(s.step>=c.steps.length){
            s.cash+=c.reward;s.chapter++;s.step=0;s.hp=100;
            this.life.spawnStep();this.checkpoint();
            return ui.panel('Chapter complete · '+money(c.reward),c.title,
              '<p>Next · '+chapters[s.chapter].title+'</p>',[{...ui.row('Continue',()=>this.intro(),'↵'),primary:true}]);
          }
          this.life.spawnStep();this.checkpoint();ui.play();
        };
        if(s.step===c.steps.length-1&&c.outro.length)ui.dialogue(c.outro,advance);else advance();
      });
    };
    if(step.minigame)ui.challenge(step,complete);else complete();
  }
  verdict(){
    const {ui,s}=this;
    const choose=k=>ui.dialogue(endings[k],()=>{
      s.ending=k;s.free=true;s.cash+=chapters[s.chapter].reward;s.timeLeft=0;s.night=7.5*156;
      if(k==='cash')s.crew=s.crew.filter(k=>k!=='tae');
      this.life.clearHeat();this.life.spawnStep();this.checkpoint();
      ui.panel('Last Deposit · End credits',k==='cash'?'A room downstairs':'Forty-two families',
        '<p>'+(k==='cash'?'Mom has a home. Tae is gone.':'The city heard your side of the story. The tenants have each other.')+'</p><p>A game by Matt An<br>Han Joon · Park Mina · Lee Tae<br>Thank you for playing.</p>',
        [{...ui.row('Continue in free roam',ui.play,'↵'),primary:true}]);
    });
    ui.panel('Final decision','On the air',
      '<p>One original ledger. Once you go live, your choice is permanent for this save.</p>',[
      ui.row('Accept the money',()=>choose('cash'),'Protect Mom · blame Tae'),
      ui.row('Show the ledger',()=>choose('proof'),'Expose Baek · lose the transfer')
    ]);
  }
  recover(tow=false){
    const {life,s}=this,step=mission(s),p=life.p;
    life.finishTransfer();this.foot.reset();this.follow.reset();this.exit();this.gigs.active=null;life.failure='';life.clearHeat();s.hp=100;
    if(tow)s.cash=max(0,s.cash-10000);
    // A timed leg restarts at the previous objective, even on the far side of the district.
    const prev=chapters[s.chapter].steps[s.step-1];
    const site=step?.seconds&&prev?places[prev.at]:places.garage,spot=site.parking;
    if(p.car)p.car.task='parked';
    p.car=null;p.struck=null;Object.assign(p,{...offset(spot,spot.yaw,-3.68),yaw:spot.yaw,speed:0,y:0,vy:0});
    if(step?.keep&&life.required)life.ride=life.required;
    life.repair(life.ride);
    Object.assign(life.ride,spot,{speed:0,slip:0,spin:0,task:'parked',active:true});
    if(step?.take&&life.required)life.required.active=false;
    s.timeLeft=step?.seconds||0;
    life.spawnStep();
    this.view=p.yaw;this.pitch=0;
    if(step?.keep&&life.required){life.repair(life.required);life.required.story=true;}
    this.checkpoint();this.ui.play();
  }
  failure(){
    const what=this.life.failure;
    const here=mission(this.s)?.seconds?'the last pickup':'the garage';
    this.ui.panel('Objective interrupted',what,'<p>Regroup at '+here+' with your crew and a repaired vehicle. Your objective stays active.</p>',
      [{...this.ui.row('Regroup',()=>this.recover(),'↵'),primary:true}]);
  }
  mix(paused=false){
    if(!this.life)return;
    this.audio.update(this.s,this.life.p,this.life.closest,paused,this.indoor,this.ui.prefs.music,this.ui.prefs.volume);
  }
  refresh(){
    this.lastTick=0;this.life.show(.016,!!this.indoor,this.quality);this.aimCamera(.05,true);this.updateHUD();this.render(0);
  }
  updateHUD(){this.hud.update();this.lastHud=this.time;}
  onFoot(dt){
    const {keys,life,touch}=this,p=life.p;
    if(p.struck){
      this.foot.reset();this.tapFire=false;p.speed=0;
      p.vy-=15*dt;p.y=max(0,p.y+p.vy*dt);
      if(!p.y)p.vy=0;
      return;
    }
    p.aim=!this.freeLook&&!this.indoor&&(touch.aim||touch.fire||keys.has('Aim')||keys.has('Fire')||keys.has('KeyJ'));
    const strafe=Number(keys.has('KeyA'))-Number(keys.has('KeyD'));
    const forward=clamp(Number(keys.has('KeyW'))-Number(keys.has('KeyS'))+touch.y,-1,1);
    const sidestep=!!(p.aim||document.pointerLockElement||this.freeLook||this.centerLook);
    const turnInput=sidestep?0:strafe;
    const rotation=this.foot.turn(turnInput,dt);
    if(!sidestep)this.view+=rotation;
    if(this.centerLook&&!this.freeLook){
      this.view=recenter(this.view,p.yaw,11,dt);
      this.pitch=blend(this.pitch,0,9,dt);
      if(abs(delta(this.view,p.yaw))<.006){this.centerLook=false;this.view=p.yaw;}
    }
    if(!this.freeLook&&!this.centerLook)p.yaw=this.view;
    p.hide=(touch.crouch||keys.has('KeyX'))&&p.y<.01&&p.vy<=0;
    const run=touch.sprint||keys.has('ShiftLeft')||keys.has('ShiftRight');
    this.foot.intent(dt,p.yaw,forward,clamp((sidestep?strafe:0)+touch.x,-1,1),run,p.hide,p.aim,this.indoor,p.y>0);
    const {dx,dz}=this.foot;
    const {x,z}=p;
    if(this.indoor)this.rooms.move(p,dx,dz,.3);
    else life.walkPlayer(dx,dz);
    const air=p.y>0;
    p.vy-=15*dt;p.y=max(0,p.y+p.vy*dt);
    if(!p.y){p.vy=0;if(air)this.foot.landing=0;}
    p.speed=this.foot.resolved(dt,p.x-x,p.z-z,!p.y);
    p.walkX=(p.x-x)/dt;p.walkZ=(p.z-z)/dt;
    if(!this.indoor&&!this.freeLook&&(this.tapFire||touch.fire||keys.has('Fire')||keys.has('KeyJ')))life.shoot(this.view);
    this.tapFire=false;
  }
  step(dt){
    this.time+=dt;const s=this.s,p=this.life.p;
    const moveLook=Number(this.keys.has('ArrowLeft'))-Number(this.keys.has('ArrowRight'));
    if(moveLook&&!this.life.boarding){this.steerUntil=this.time+.9;this.view+=moveLook*dt*2.4;}
    if(!this.life.boarding)this.pitch=clamp(this.pitch+dt*(Number(this.keys.has('ArrowDown'))-Number(this.keys.has('ArrowUp'))),-.46,.62);
    const transfer=this.life.boarding;
    if(this.life.transferStep(dt,this.keys.has('KeyW')||this.keys.has('KeyS')||this.keys.has('ShiftLeft'))){
      this.tapFire=false;p.aim=p.hide=false;
      if(!this.life.boarding&&transfer.scene&&transfer.scene===mission(s)&&p.car===this.life.required){
        return this.finish(transfer.scene);
      }
      if(!this.life.boarding&&transfer.next){
        this.key({code:transfer.next});this.keys.delete(transfer.next);
        if(this.ui.mode()!=='play')return;
      }
    }else if(p.car){
      const parking=this.stopping===p.car;
      this.tapFire=false;this.life.drive(dt,this.keys,parking,this.touch);p.aim=p.hide=false;
      if(parking&&abs(p.speed)<=.24){
        this.stopping=null;this.key({code:'KeyF'});this.keys.delete('KeyF');
        return;
      }
      if(this.time>this.steerUntil&&!this.keys.has('Aim')&&!this.freeLook&&!this.touch.looking){
        this.view=recenter(this.view,p.yaw,6.9,dt);
        if(this.centerLook)this.pitch=blend(this.pitch,0,7,dt);
        if(abs(delta(this.view,p.yaw))<.006)this.centerLook=false;
      }
    }else this.onFoot(dt);
    this.life.tick(dt,this.indoor);
    if(!this.indoor)this.gigs.tick(dt);
    const before=Math.floor(s.seconds/300);s.seconds+=dt;s.night+=dt;
    if(before<Math.floor(s.seconds/300)&&s.properties.length){
      const n=s.properties.reduce((a,k)=>a+({club:50400,karaoke:34800,cafe:30000,hotel:74000,print:27200}[k]||0),0);
      s.cash+=n;s.earnings+=n;this.say('Business income · +'+money(n));
    }
    if(s.waypoint&&!this.indoor&&dist(p,places[s.waypoint])<7){s.waypoint=null;this.say('Destination reached');}
    if(s.timeLeft>0){s.timeLeft=max(0,s.timeLeft-dt);if(!s.timeLeft)this.life.failure='Time ran out';}
    if(this.life.failure){this.failure();return;}
    if(this.time-this.lastSave>24&&!s.heat&&!s.timeLeft)this.checkpoint();
  }
  aimCamera(dt,instant=false){
    this.follow.place(this,dt,instant);
    const car=this.life.p.car,hit=car?.collision;
    // The cockpit already follows the restrained driver's head.
    if(!hit||hit.age>.53||this.ui.prefs.reducedMotion||this.life.boarding||this.eyeLevel&&!this.hoodView)return;
    // The boom has already resolved obstructions. Apply one damped lurch in
    // the contact direction, in place of the generic damage roll for this hit.
    const camera=this.camera;
    camera.rotation.z=0;
    if(hit.severity>.22){
      const t=hit.age,force=clamp((hit.severity-.22)/.78,0,1);
      const impulse=force*(this.eyeLevel?.56:this.follow.clearance)*1.93*
        Math.sin(16*t)*Math.exp(-8.9*t)*clamp((.53-t)*12,0,1);
      const forward=hit.forward*impulse,side=hit.side*impulse;
      const cy=Math.cos(car.yaw),sy=Math.sin(car.yaw);
      camera.position.x+=.16*(forward*sy+side*cy);
      camera.position.z+=.16*(forward*cy-side*sy);
      camera.position.y-=.038*impulse;
      camera.rotateX(-.013*forward);
      camera.rotateZ(-.018*side);
    }
    camera.updateMatrixWorld();
  }
  render(dt){
    const {life,s}=this;
    if(!this.indoor)this.dress(life.p,this.time);
    else if(this.guest.visible)animateActor(this.guest,dt,0);
    this.hud.lane.visible=!this.cleanView&&!life.boarding;
    if(this.cleanView)this.hud.marker.visible=false;
    else this.hud.project();
    this.city.render(this.camera,life.p,nightTime(s),wetness(s),this.quality,this.time,life.closest,this.indoor,life.cars,
      this.ui.prefs.reducedMotion||life.boarding||this.eyeLevel&&!this.hoodView?0:dt);
  }
  frame(ms){
    if(this.quit)return;
    requestAnimationFrame(t=>this.frame(t));
    if(this.ui.mode()!=='play'){
      this.lastTick=0;
      if(this.ui.mode()==='dialogue'&&this.conversation?.active)this.conversation.frame(ms);
      return;
    }
    const elapsed=this.lastTick?(ms-this.lastTick)/1000:1/60;this.lastTick=ms;
    const dt=min(.082,elapsed);
    for(let left=dt;left>0;left-=1/60){
      this.step(min(1/60,left));if(this.ui.mode()!=='play')return;
    }
    this.life.p.aimPitch=-Math.atan(this.pitch);
    this.life.show(dt,this.indoor,this.quality);
    const strikes=this.life.p.model.userData.footstrike||0;
    if(strikes>this.lastStrike&&this.time-this.lastStep>.105){
      this.audio.fx('step');this.lastStep=this.time;
    }
    this.lastStrike=strikes;
    this.aimCamera(dt);
    if(this.time-this.lastHud>.063)this.updateHUD();
    if(this.time-this.lastMix>.045){this.mix();this.lastMix=this.time;}
    if(this.time>this.messageUntil)$('toast').textContent='';
    this.render(dt);
    this.frames.push(elapsed*1000);
    if(this.frames.length>=90){
      this.frames.sort((a,b)=>a-b);
      const avg=this.frames.reduce((a,b)=>a+b,0)/this.frames.length;
      this.frameInfo={fps:Math.round(1000/avg),p95:Math.round(this.frames[85]),worst:Math.round(this.frames.at(-1))};
      const scale=this.scale;
      if(this.ui.prefs.adaptive&&!this.native){
        this.scale=this.resolution.choose(scale,this.frames,avg);
        if(abs(this.scale-scale)>.001)this.resize();
      }
      this.frames=[];
    }
  }
}
