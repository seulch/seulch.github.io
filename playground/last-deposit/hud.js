import * as T from 'three';
import {chapters} from './story.js';
import {places,limits,snapRoad,dist,delta,district,heading,nearestPlace,clamp,mix} from './map.js';
import {mission,money,wallClock,weapons,names} from './session.js';

const $=id=>document.getElementById(id);
const set=(id,value)=>{const el=$(id);if(el.textContent!==value)el.textContent=value;};
const html=(id,value)=>{const el=$(id);if(el.dataset.text!==value){el.innerHTML=value;el.dataset.text=value;}};
const two=n=>String(n).padStart(2,'0');
const key=(k,label)=>'<kbd>'+k+'</kbd>'+label;
export class Hud{
  constructor(game){
    this.g=game;
    this.marker=new T.Group();
    const orange=new T.MeshBasicMaterial({color:0xff792e,transparent:true,opacity:.86,depthWrite:false,side:T.DoubleSide});
    const ring=new T.Mesh(new T.RingGeometry(1.26,1.39,44).rotateX(-Math.PI/2),orange);
    const arrow=new T.Mesh(new T.ConeGeometry(.21,.42,4).rotateX(Math.PI),orange);
    this.marker.add(ring,arrow);this.arrow=arrow;game.scene.add(this.marker);
    this.point=new T.Vector3();
    const shape=new T.Shape();shape.moveTo(0,1);shape.lineTo(-.75,-.15);shape.lineTo(0,.27);shape.lineTo(.75,-.15);shape.closePath();
    this.lane=new T.InstancedMesh(new T.ShapeGeometry(shape).rotateX(Math.PI/2),new T.MeshBasicMaterial({color:0xff8734,transparent:true,opacity:.72,side:T.DoubleSide,depthWrite:false}),24);
    this.lane.frustumCulled=false;this.lane.count=0;game.city.world.add(this.lane);
    this.ref=new T.Object3D();
  }
  recall(){
    this.detailsUntil=this.g.time+7;
    $('hud').classList.remove('compact');
  }
  update(){
    const g=this.g,p=g.life.p,life=g.life,s=g.s;
    const gun=weapons[s.gun],step=mission(s),job=g.gigs.task(),site=g.indoor?places[g.indoor]:nearestPlace(p);
    let title,detail,cap;
    if(job){title=job.title;detail=job.hint;cap='Side job';}
    else if(step){
      title=step.action;cap='Ch. '+two(s.chapter+1)+' / '+chapters[s.chapter].title;detail=step.hint;
      if(!s.chapter&&!s.step&&!g.indoor){
        title='Get to Mom’s apartment';
        detail=dist(p,places.home)<17?'Stop at the orange marker. Enter on foot with E.':
          dist(p,places.garage)<19?'Take the first right. Follow the orange arrows to Gangnam-daero 100-gil.':
          'Follow the orange route to Mom’s place on Gangnam-daero 100-gil.';
      }
      if(step.ambush&&life.activeGuards&&life.triggered)detail='Clear the area · '+life.activeGuards+' remaining. Face a guard and press J or click to attack.';
      if(step.clean&&s.heat)detail='Break line of sight. Hide in a shop, or take an alley and switch cars.';
      if(step.keep&&p.car!==life.required)detail='Return to the marked '+names[life.required.type]+'.';
    }else{
      title='Gangnam after hours';cap='Free roam';
      detail='Open the map for side jobs or visit the garage to upgrade your ride.';
    }
    if(g.indoor){
      if(step?.at!==g.indoor||!step?.inside||job)detail='Return to the entrance to get back outside.';
      else detail='Walk to the marked spot and press E.';
    }else if(s.waypoint){
      title=places[s.waypoint].name;cap='GPS · '+places[s.waypoint].kr;detail='Follow the marked route. Clear GPS in the city map to resume.';
    }
    if(g.touch.active){
      detail=detail.replace('Enter on foot with E.','Tap the entrance on foot.')
        .replace('and press E.', 'and tap the action button.')
        .replace('press J or click to attack','hold the attack button');
    }
    const root=$('hud'),boarding=!!life.boarding,driving=!!p.car&&!boarding;
    if(this.title!==title||this.caption!==cap||this.cash!==s.cash||this.heat!==s.heat||
       this.room!==g.indoor||this.hint!==detail){
      this.recall();
      this.title=title;this.caption=cap;this.cash=s.cash;this.heat=s.heat;this.room=g.indoor;this.hint=detail;
    }
    const urgent=!!(s.heat||s.timeLeft||job?.timer||life.triggered||life.reload>0);
    root.classList.toggle('compact',!urgent&&!p.aim&&g.time>this.detailsUntil);
    root.classList.toggle('boarding',boarding);
    root.classList.toggle('gps',!!s.waypoint&&!g.indoor);
    root.classList.toggle('reduced',!!g.ui.prefs.reducedMotion);
    set('chapter',cap);set('objective',title);set('detail',detail);
    const t=Math.ceil(s.timeLeft);
    set('timer',job?.timer|| (t?'Time left  '+Math.floor(t/60)+':'+two(t%60):''));
    set('cash',money(s.cash));set('where',g.indoor?site.name:district(p));set('clock',wallClock(s));
    const street=g.indoor?null:snapRoad(p);
    set('street-name',street&&street.distance<street.width/2+4?street.name:'');
    set('loadout',p.car?'':gun.name+(gun.clip?'  /  '+(life.reload>0?'Reloading':s.ammo[s.gun]+' · '+s.stock[s.gun]):''));
    let heat='';
    if(s.heat)heat=(life.caught>.1?'Arrest '+Math.round(100*life.caught/3.6)+'%':life.seen?'Pursuit':'Search '+Math.ceil(life.escapeTime-life.outOfSight)+'s')+'  '+'◆'.repeat(s.heat);
    set('pursuit',heat);$('pursuit').classList.toggle('safe',!life.seen);
    $('hp').style.width=s.hp+'%';$('carHP').parentElement.hidden=!p.car;
    if(p.car)$('carHP').style.width=p.car.hp+'%';
    $('speed').hidden=!driving;
    if(driving){
      const v=Math.round(Math.abs(p.speed)*3.6);
      set('velocity',String(v));set('gear',v<1?'N':p.speed<0?'R':'D');
      set('vehicle',names[p.car.type]);
      if(this.velocity!==v){
        $('sweep').setAttribute('stroke-dashoffset',Math.max(0,180-v));
        this.velocity=v;
      }
    }
    const help=boarding?null:g.context();
    const near=!p.car&&!boarding&&!g.indoor&&!p.y&&life.nearestCar();
    let prompt=help?.tip?(help.text==='Leave vehicle'?key('F',help.text):help.text):help?key('E',help.text):'';
    if(near){
      const enter=key('F','Enter '+names[near.type]);
      if(help?.text.startsWith('Enter '))prompt='<span>'+enter+'</span><i></i><span>'+prompt+'</span>';
      else if(!help||near.story||step?.mode==='car')prompt=enter;
    }
    if(!help&&driving&&Math.abs(p.speed)<.6&&dist(p,site)<13)prompt=key('F','Leave vehicle');
    if(!g.indoor&&Math.min(p.x-limits.x1,limits.x2-p.x,p.z-limits.z1,limits.z2-p.z)<23)
      prompt='District boundary · turn back toward Gangnam';
    if(g.indoor&&help?.text==='Local services')prompt=key('B','Local services');
    if(g.touch.active&&prompt.includes('<kbd>'))prompt='';
    html('prompt',boarding||p.aim?'':prompt);
    const local=(g.indoor||dist(p,site)<9)&&!s.heat&&(!driving||Math.abs(p.speed)<2);
    g.touch.update({near,driving,boarding,local,help,gun});
    const action=local&&help?.text!=='Local services'?key('B','Services'):
      driving?(Math.abs(p.speed)>.6?key('Space','Handbrake'):prompt?'':key('F','Exit')):
      !g.indoor?key('Shift','Sprint'):'';
    html('quick',boarding||p.aim?'':action+key('M','Map')+key('P','Pause'));
    const sight=$('reticle');
    sight.hidden=boarding||!!p.car||!!g.indoor||!p.aim&&!life.triggered;
    sight.classList.toggle('hit',life.hitMarker>0);
    sight.classList.toggle('moving',Math.abs(p.speed)>.3||p.y>.05);
    $('damage').style.opacity=Math.min(1,life.damageFlash*2.5);
    set('fps',g.ui.prefs.stats&&g.frameInfo?g.frameInfo.fps+' FPS · P95 '+g.frameInfo.p95+' ms · '+g.renderer.domElement.width+' × '+g.renderer.domElement.height:'');
    this.target=g.indoor?(step?.at===g.indoor&&step.inside&&!job?g.rooms.goal:g.rooms.door):g.target();
    this.navigation();
  }
  navigation(){
    const g=this.g;g.navigation.draw();
    let n=0;this.remaining=0;
    if(this.target&&!g.indoor){
      const path=g.navigation.path()||[];const p=g.life.p;
      for(let i=1;i<path.length;i++)this.remaining+=dist(path[i-1],path[i]);
      let offset=5;
      for(let i=1;i<path.length&&n<24;i++){
        const a=path[i-1],b=path[i],d=dist(a,b);if(d<.1)continue;
        const v=heading(a,b),step=p.car?7:5;
        for(;offset<d&&n<24;offset+=step){
          const x=mix(a.x,b.x,offset/d),z=mix(a.z,b.z,offset/d);
          if(Math.hypot(x-p.x,z-p.z)>98)break;
          this.ref.position.set(x,.105,z);this.ref.rotation.y=v;
          this.ref.scale.setScalar(p.car?.95:.62);this.ref.updateMatrix();
          this.lane.setMatrixAt(n++,this.ref.matrix);
        }
        if(offset<d)break;offset-=d;
      }
    }
    this.lane.count=n;this.lane.instanceMatrix.needsUpdate=true;
    this.lane.material.color.set(g.s.waypoint?0x79e5ca:0xff8939);
  }
  project(){
    const g=this.g,p=g.life.p,t=this.target,way=$('way');
    if(g.life.boarding){this.marker.visible=false;way.hidden=true;return;}
    this.marker.visible=!!t&&dist(p,t)<100&&dist(p,t)>(g.indoor?2.65:2.3);
    way.hidden=!t||dist(p,t)<(g.indoor?2.8:4.8);
    if(!t)return;
    const d=dist(p,t);
    this.marker.position.set(t.x,.12,t.z);this.arrow.position.y=(g.indoor?1.81:2.52)+Math.sin(g.time*3.2)*.13;
    this.arrow.rotation.y=g.time*1.4;
    this.marker.scale.setScalar(g.indoor?.73:1);
    this.arrow.material.color.set(g.s.waypoint?0x79e5ca:0xff792e);
    if(way.hidden)return;
    const v=this.point.set(t.x,g.indoor?2:3.25,t.z).project(g.camera);
    const a=delta(g.view,heading(p,t));
    const behind=v.z>1||v.z< -1;
    const x=behind?(a>0?-1:1):v.x,y=behind?0:v.y;
    way.className=x<-.88?'left':x>.88?'right':'';
    const edge=Math.max(6,4800/innerWidth);
    const left=clamp((x*.5+.5)*100,edge,100-edge);
    const outer=left<29||left>77;
    way.style.left=left+'%';
    const besideDial=outer&&x>0&&g.touch.active&&p.car&&innerHeight<366;
    way.style.top=clamp((.5-y*.5)*100,besideDial?50:outer?42:29,besideDial?51:outer?54:67)+'%';
    const metres=this.remaining||d;
    set('way',metres>999?(metres/1000).toFixed(1)+' km':Math.round(metres)+' m');
  }
}
