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
import {offset,move,clear,inside,places,dist,heading,clamp,blend,mix,delta,district,nearestPlace} from './map.js';
import {Hud} from './hud.js';

const {sin,cos,PI,abs,min,max}=Math;
const $=id=>document.getElementById(id);
const turn=(a,b,speed,dt)=>a+delta(a,b)*(1-Math.exp(-speed*dt));
const loc=({x,z,yaw})=>({x,z,yaw});
export class Game{
  constructor(s,ui,audio){
    Object.assign(this,{s,ui,audio});
    this.time=0;this.keys=new Set();this.view=s.checkpoint.yaw;this.pitch=0;
    this.indoor=null;this.scale=1;this.frames=[];this.lastStep=0;this.steerUntil=0;
    this.slow=0;this.sinceUpdate=0;this.lastHud=0;this.lastSave=0;this.lastMix=0;this.lastTick=0;
  }
  async init(){
    this.ui.progress('Loading faces, cars and street textures');
    this.scene=new T.Scene();this.camera=new T.PerspectiveCamera(63,innerWidth/innerHeight,.063,595);
    this.camera.rotation.order='YXZ';
    this.renderer=new T.WebGLRenderer({canvas:$('scene'),antialias:true,powerPreference:'high-performance'});
    this.configure();
    const [city]=await Promise.all([createCity(this.renderer,this.scene),loadActors(),loadCars()]);
    this.city=city;
    this.ui.progress('Opening the streets of Gangnam');
    this.dress=await dressStreets(city.world);
    this.rooms=await createInteriors(this.scene,city);
    this.life=new StreetLife(this.scene,this.s,this.audio,t=>this.say(t));
    this.gigs=new Gigs(this);this.navigation=new Navigation(this);this.hud=new Hud(this);
    this.staff=new Map();this.guest=makeActor('civilian',4);this.staff.set('clinic',this.guest);this.guest.visible=false;this.scene.add(this.guest);
    this.input();
    this.ui.progress('Warming up the renderer');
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
  }
  configure(){
    this.native=this.ui.prefs.quality===3;this.quality=min(2,this.ui.prefs.quality);this.scale=1;this.resize();
  }
  resize(){
    // A 4K pixel budget keeps the multisample buffers within laptop GPU limits.
    const ratio=this.native?min(devicePixelRatio,Math.sqrt(8294400/(innerWidth*innerHeight))):min(devicePixelRatio,[1,1.35,1.8][this.quality],[1320,1890,2560][this.quality]/innerWidth)*this.scale;
    this.renderer.setPixelRatio(ratio);this.renderer.setSize(innerWidth,innerHeight,false);
    this.camera.aspect=innerWidth/innerHeight;this.camera.updateProjectionMatrix();
  }
  input(){
    addEventListener('resize',()=>{this.resize();if(this.life)this.render(0);});
    addEventListener('keyup',e=>this.keys.delete(e.code));
    const canvas=$('scene');
    canvas.addEventListener('contextmenu',e=>e.preventDefault());
    canvas.addEventListener('mousedown',e=>{
      if(this.ui.mode()!=='play')return;
      if(e.button===0){this.keys.add('Fire');this.tapFire=true;}
      if(e.button===2)this.keys.add('Aim');
    });
    addEventListener('mouseup',e=>this.keys.delete(e.button===2?'Aim':'Fire'));
    addEventListener('mousemove',e=>{
      if(this.ui.mode()!=='play'||!this.keys.has('Aim')&&!document.pointerLockElement)return;
      this.view-=clamp(e.movementX,-85,85)*.0036*this.ui.prefs.sensitivity;
      this.pitch=clamp(this.pitch+clamp(e.movementY,-80,80)*.003*this.ui.prefs.sensitivity,-.44,.61);
      this.steerUntil=this.time+1.25;
    });
    document.addEventListener('pointerlockchange',()=>this.keys.delete('Fire'));
  }
  release(){this.keys.clear();this.tapFire=false;if(this.life)this.life.p.aim=false;}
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
      this.ui.panel('Chapter 01 · Gangnam','Half a Flight','<p>Your car is parked beside the garage. Follow the orange route to Mom’s apartment. Watch for the entrance marker, stop by the curb and continue on foot.</p><div class="controls"><div>Walk / drive <kbd>W A S D</kbd></div><div>Enter / exit car <kbd>F</kbd></div><div>Interact <kbd>E</kbd></div><div>Map <kbd>M</kbd></div></div>',
        [{...this.ui.row('Find Mom',this.ui.play,'↵'),primary:true},this.ui.row('All controls',()=>this.ui.help(this.ui.play))]);
    });
  }
  say(text){$('toast').textContent=text;this.messageUntil=this.time+3.3;}
  checkpoint(){
    const s=this.s;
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
    this.keys.add(e.code);
    const {life,s}=this,p=life.p;
    if(e.code==='KeyM')return this.map(this.ui.play);
    if(e.code==='KeyG'){
      this.cleanView=!this.cleanView;
      $('hud').hidden=this.cleanView;
      return;
    }
    if(e.code==='KeyV'){
      this.eyeLevel=!this.eyeLevel;this.pitch=0;
      this.aimCamera(0,true);
      return;
    }
    if(e.code==='KeyC'){
      if(document.pointerLockElement)document.exitPointerLock();
      else $('scene').requestPointerLock?.()?.catch(()=>this.say('Use right drag to look around'));
    }
    if(e.code==='KeyF'&&!this.indoor){
      const result=life.switchCar();
      if(!result)return;
      this.view=p.yaw;this.pitch=0;this.steerUntil=0;
      const step=mission(s);
      if(result===life.required&&step?.take)return this.finish(step);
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
    if(!p.car&&e.code==='Space'&&!p.y){p.vy=5.6;}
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
      if(step.take)return note('Use F beside the marked vehicle');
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
    else this.say('Approach the marker · M opens the city map');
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
    this.exit();this.gigs.active=null;life.failure='';life.clearHeat();s.hp=100;
    if(tow)s.cash=max(0,s.cash-10000);
    // A timed leg restarts at the previous objective, even on the far side of the district.
    const prev=chapters[s.chapter].steps[s.step-1];
    const site=step?.seconds&&prev?places[prev.at]:places.garage,spot=site.parking;
    if(p.car)p.car.task='parked';
    p.car=null;Object.assign(p,{...offset(spot,spot.yaw,-3.68),yaw:spot.yaw,speed:0,y:0,vy:0});
    if(step?.keep&&life.required)life.ride=life.required;
    Object.assign(life.ride,spot,{hp:100,speed:0,task:'parked',active:true});
    if(step?.take&&life.required)life.required.active=false;
    s.timeLeft=step?.seconds||0;
    life.spawnStep();
    this.view=p.yaw;this.pitch=0;
    if(step?.keep&&life.required){life.required.hp=100;life.required.story=true;}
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
    const {keys,life}=this,p=life.p;
    p.aim=keys.has('Aim')||keys.has('Fire')||keys.has('KeyJ');
    const strafe=Number(keys.has('KeyA'))-Number(keys.has('KeyD'));
    const forward=Number(keys.has('KeyW'))-Number(keys.has('KeyS'));
    const sidestep=p.aim||document.pointerLockElement;
    if(!sidestep)this.view+=strafe*dt*2.48;
    p.yaw=this.view;
    p.hide=keys.has('KeyX');
    const run=keys.has('ShiftLeft')||keys.has('ShiftRight');
    const speed=(p.hide?1.26:run?6.65:p.aim?2.5:3.6)*(this.indoor?.79:1);
    const dx=sin(this.view)*forward+(sidestep?cos(this.view)*strafe:0);
    const dz=cos(this.view)*forward-(sidestep?sin(this.view)*strafe:0);
    const factor=dt*speed/max(1,Math.hypot(dx,dz));
    const {x,z}=p;
    if(this.indoor)this.rooms.move(p,dx*factor,dz*factor,.3);
    else{
      move(p,dx*factor,dz*factor,.32);
      for(const car of life.cars){
        if(!car.active||dist(car,p)>3.2||abs(car.speed)>4)continue;
        const a=car.yaw,rx=p.x-car.x,rz=p.z-car.z;
        const lat=rx*cos(a)-rz*sin(a),long=rx*sin(a)+rz*cos(a);
        if(abs(lat)<1.17&&abs(long)<2.46){
          if(1.17-abs(lat)<2.46-abs(long)){
            const f=(lat>=0?1:-1)*1.17-lat;move(p,f*cos(a),-f*sin(a),.32);
          }else{
            const f=(long>=0?1:-1)*2.46-long;move(p,f*sin(a),f*cos(a),.32);
          }
        }
      }
    }
    p.vy-=15*dt;p.y=max(0,p.y+p.vy*dt);if(!p.y)p.vy=0;
    p.speed=Math.hypot(p.x-x,p.z-z)/dt;
    if(p.speed>.1&&this.time-this.lastStep>(run?.28:.42)&&!p.y){this.audio.fx('step');this.lastStep=this.time;}
    if(!this.indoor&&(this.tapFire||keys.has('Fire')||keys.has('KeyJ')))life.shoot(this.view);
    this.tapFire=false;
  }
  step(dt){
    this.time+=dt;const s=this.s,p=this.life.p;
    const moveLook=Number(this.keys.has('ArrowLeft'))-Number(this.keys.has('ArrowRight'));
    if(moveLook){this.steerUntil=this.time+.9;this.view+=moveLook*dt*2.4;}
    this.pitch=clamp(this.pitch+dt*(Number(this.keys.has('ArrowDown'))-Number(this.keys.has('ArrowUp'))),-.46,.62);
    if(p.car){
      this.tapFire=false;this.life.drive(dt,this.keys);p.aim=p.hide=false;
      if(this.time>this.steerUntil&&!this.keys.has('Aim'))this.view=turn(this.view,p.yaw,6.9,dt);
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
    const p=this.life.p,car=!!p.car,aim=p.aim&&!car&&!this.indoor;
    if(this.eyeLevel){
      const v=this.camera.position,van=p.car?.type==='van';
      // Keep the hood camera ahead of the reflective windshield when looking sideways.
      const look=car?clamp(delta(p.yaw,this.view),-1.06,1.06):0;
      if(car)this.view=p.yaw+look;
      const lead=car?(van?1.76:.88):0;
      const hood=car?(van?1.37:1.348)+p.car.model.position.y-.012+.24*look*look:0;
      const bob=car||p.y>0?0:.017*sin(this.time*12)*min(1,p.speed/4);
      v.set(p.x+lead*sin(p.yaw),car?hood:1.64+p.y+bob-(p.hide?.47:0),p.z+lead*cos(p.yaw));
      if(this.indoor)this.rooms.camera(p,this.camera);
      this.camera.lookAt(v.x+sin(this.view),v.y-this.pitch-(van?.163:car?.046:.018),v.z+cos(this.view));
      p.model.visible=false;
      const fov=aim?46:car?65+min(abs(p.speed)*.22,7):68;
      if(abs(this.camera.fov-fov)>.05){
        this.camera.fov=instant?fov:blend(this.camera.fov,fov,10,dt);
        this.camera.updateProjectionMatrix();
      }
      this.camera.updateMatrixWorld();return;
    }
    const len=car?6.95+abs(p.speed)*.051:this.indoor?3.15:aim?2.33:3.62;
    const shoulder=car?0:aim?.68:.44;
    const up=car?2.42+min(.72,abs(p.speed)*.032):this.indoor?2.23:aim?1.68:1.91;
    const yaw=this.view;
    let dx=-sin(yaw)*len-cos(yaw)*shoulder,dz=-cos(yaw)*len+sin(yaw)*shoulder;
    let scale=1;
    if(!this.indoor)for(let i=1;i<=24;i++){
      if(inside(p.x+dx*i/24,p.z+dz*i/24,.12)){scale=max(.05,(i-1)/24);break;}
    }
    const elev=p.y*.55+(p.hide?-.34:0);
    const pos=this.camera.position;
    pos.set(p.x+dx*scale,max(.6,1.6+elev+(up-1.6+this.pitch*len)*scale),p.z+dz*scale);
    const target=new T.Vector3(p.x+sin(yaw)*5,p.y*.3+(car?1.08:1.32)-this.pitch*5,p.z+cos(yaw)*5);
    if(this.indoor)this.rooms.camera(p,this.camera,target);
    this.camera.lookAt(target);
    if(!car){
      p.model.visible=scale>.27;
      // Keep the player in view if a follower is pinned against a wall.
      if(!this.indoor)for(const w of this.life.crew){
        if(w.active&&dist(w,pos)<1.26)w.model.visible=w.shadow.visible=false;
      }
    }
    const fov=car?55+min(11,abs(p.speed)*.42):aim?50:58;
    if(abs(this.camera.fov-fov)>.05){
      this.camera.fov=instant?fov:blend(this.camera.fov,fov,9,dt);this.camera.updateProjectionMatrix();
    }
    if(this.life.impact>.32&&this.ui.mode()==='play')this.camera.rotation.z+=.012*Math.sin(this.time*67);
    this.camera.updateMatrixWorld();
  }
  render(dt){
    const {life,s}=this;
    if(!this.indoor)this.dress(life.p,this.time);
    else if(this.guest.visible)animateActor(this.guest,dt,0);
    this.hud.lane.visible=!this.cleanView;
    if(this.cleanView)this.hud.marker.visible=false;
    else this.hud.project();
    this.city.render(this.camera,life.p,nightTime(s),wetness(s),this.quality,this.time,life.closest,this.indoor,life.cars);
  }
  frame(ms){
    if(this.quit)return;
    requestAnimationFrame(t=>this.frame(t));
    if(this.ui.mode()!=='play'){this.lastTick=0;return;}
    const elapsed=this.lastTick?(ms-this.lastTick)/1000:1/60;this.lastTick=ms;
    const dt=min(.082,elapsed);
    for(let left=dt;left>0;left-=1/60){
      this.step(min(1/60,left));if(this.ui.mode()!=='play')return;
    }
    this.life.p.aimPitch=-Math.atan(this.pitch);
    this.life.show(dt,this.indoor,this.quality);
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
        if(avg>26||this.frames[85]>36)this.scale=max(.63,this.scale-.08);
        else if(avg<18&&this.frames[85]<20)this.scale=min(1,this.scale+.04);
        if(abs(this.scale-scale)>.001)this.resize();
      }
      this.frames=[];
    }
  }
}
