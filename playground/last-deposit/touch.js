import {isMobile,usesTouch} from './platform.js';
import {names} from './session.js';
import {stickAxis} from './touch-input.js';

const $=id=>document.getElementById(id);
const art={
  map:'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16',
  camera:'M3 7h4l2-3h6l2 3h4v13H3z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M19 9h.01',
  pause:'M8 5v14M16 5v14',
  aim:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 1v6m0 10v6M1 12h6m10 0h6M12 12h.01',
  fire:'M5 15 16 4l4-1-1 4L8 18zM3 17l3 3m5-11 4 4M3 12l4-4M12 20l4-4',
  fist:'M5 12V7a2 2 0 0 1 4 0v2-5a2 2 0 0 1 4 0v5-4a2 2 0 0 1 4 0v5-3a2 2 0 1 1 4 0v7l-4 7H8L3 14c-1-3 3-4 4-2l2 2h5',
  jump:'M15 4a2 2 0 1 1-4 0 2 2 0 1 1 4 0M4 9l5 2 4-3 4 1 4-6M13 8l-2 6 6-1 2 5M11 14l-3 5-5 2',
  crouch:'M16 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M11 9l-5 5 8 2-6 4H4M11 9l4 4h5M6 14l9-1 2 7h3',
  weapon:'M2 6h20v5h-6l-2 4h-4l-1 4H4l2-8H2zM10 11h6m-6 0v4M5 6v3m3-3v3',
  reload:'M20 10a8 8 0 0 0-14-4L3 9M3 4v5h5m-4 5a8 8 0 0 0 14 4l3-3m0 5v-5h-5',
  car:'M4 10l2-5h12l2 5 2 2v6H2v-6zM4 10h16M5 14h2m10 0h2M4 18v2m16-2v2',
  interact:'M4 21V3h12v5m0 8v5H4m6-9h12m-4-4 4 4-4 4',
  services:'M3 9h18l-2-5H5L3 9zm1 0v11h16V9M8 20v-6h4v6M8 4 7 9m5-5v5m4-5 1 5',
  gas:'M5 17l7-7 7 7M5 10l7-7 7 7',
  reverse:'M4 7h16M5 12l7 7 7-7',
  brake:'M7 5a10 10 0 0 0 0 14M17 5a10 10 0 0 1 0 14M9 17V7h4a3 3 0 0 1 0 6H9',
  horn:'M3 9h4l6-5v16l-6-5H3zM16 9q3 3 0 6m3-9q6 6 0 12'
};
const svg=name=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+art[name]+'"/></svg>';
const button=(id,label,caption='')=>'<button type="button" data-touch="'+id+'" aria-label="'+label+'" tabindex="-1">'+
  svg(id)+'<span>'+caption+'</span></button>';
const group=(cls,content)=>'<div class="pad-'+cls+'">'+content+'</div>';
const mark=(el,flag)=>{if(el.hidden===flag)el.hidden=!flag;};
const actions={map:'KeyM',camera:'KeyV',jump:'Space',reload:'KeyR',horn:'KeyH',car:'KeyF',interact:'KeyE',services:'KeyB'};
const held=new Set(['stick','look','fire','gas','reverse','brake']);

export class TouchControls{
  constructor(game){
    this.g=game;
    this.pointers=new Map();
    this.root=$('touch-controls');
    this.root.innerHTML=
      group('tools',button('map','Open city map')+button('camera','Switch camera')+button('pause','Pause game'))+
      group('equipment',button('weapon','Switch weapon')+button('reload','Reload'))+
      '<div data-touch="stick" role="group" aria-label="Movement joystick"><i></i><b></b><b></b><b></b><b></b></div>'+
      group('foot',button('fire','Attack')+button('aim','Aim')+button('jump','Jump')+button('crouch','Crouch'))+
      group('drive',button('gas','Accelerate','Gas')+button('reverse','Brake and reverse','Brake / R')+
        button('brake','Handbrake')+button('horn','Horn'))+
      group('context',button('car','Enter vehicle')+button('interact','Interact')+button('services','Local services'));
    this.buttons=Object.fromEntries([...this.root.querySelectorAll('[data-touch]')].map(b=>[b.dataset.touch,b]));
    this.knob=this.buttons.stick.querySelector('i');
    this.root.addEventListener('contextmenu',e=>e.preventDefault());
    // Taps are resolved on pointerup so a second thumb works. Discard the
    // trailing compatibility click even when the tap has just replaced the
    // controls with a menu underneath the same screen coordinates.
    this.root.addEventListener('touchend',e=>{if(e.cancelable)e.preventDefault();},{passive:false});
    document.addEventListener('pointerdown',()=>{this.consumed=null;},true);
    document.addEventListener('click',e=>{
      const last=this.consumed;
      if(!last||!e.detail||e.timeStamp-last.timeStamp>650)return;
      if(e.pointerId!==last.pointerId&&Math.hypot(e.clientX-last.clientX,e.clientY-last.clientY)>18)return;
      this.consumed=null;
      e.preventDefault();e.stopImmediatePropagation();
    },true);
    this.root.addEventListener('click',e=>{
      const b=e.target.closest('button');
      if(!b||b.disabled||this.g.ui.mode()!=='play')return;
      const id=b.dataset.touch;
      // Keyboard and assistive activation have no pointer sequence.
      if(!e.detail&&!held.has(id))this.command(id);
    });
    this.root.addEventListener('pointerdown',e=>{
      const b=e.target.closest('[data-touch]');
      if(!b||e.button!==0||this.g.ui.mode()!=='play')return;
      const id=b.dataset.touch;
      if(held.has(id))return this.down(e,id,b);
      // A secondary finger does not synthesize a click while the first is
      // dragging the joystick. Capture every button independently.
      e.preventDefault();
      this.pointers.set(e.pointerId,{id,el:b,tap:true});
      b.setPointerCapture(e.pointerId);b.classList.add('held');
    });
    $('scene').addEventListener('pointerdown',e=>this.down(e,'look',e.currentTarget));
    $('task').addEventListener('click',()=>{if(this.active)this.g.hud.recall();});
    $('radar').addEventListener('click',()=>{if(this.active)this.command('map');});
    for(const source of [this.root,$('scene')]){
      source.addEventListener('pointermove',e=>this.move(e));
      for(const name of ['pointerup','pointercancel','lostpointercapture'])source.addEventListener(name,e=>this.up(e.pointerId,name==='pointerup'?e:null));
    }
    addEventListener('blur',()=>this.reset());
    addEventListener('orientationchange',()=>this.reset());
    window.screen.orientation?.addEventListener?.('change',()=>this.reset());
    document.addEventListener('visibilitychange',()=>{if(document.hidden)this.reset();});
    this.reset();
  }
  get active(){return usesTouch(this.g.ui.prefs.controls);}
  reset(){
    for(const id of this.pointers.keys())this.up(id);
    this.aim=this.crouch=this.sprint=this.fire=this.gas=this.reverse=this.brake=false;
    this.x=this.y=0;
    for(const id of ['aim','crouch'])this.buttons[id].setAttribute('aria-pressed','false');
  }
  command(id){
    const g=this.g;
    if(g.ui.mode()!=='play')return;
    if(id==='pause')return g.ui.pause();
    if(!this.active)return;
    if(id==='aim'||id==='crouch'){
      this[id]=!this[id];
      this.buttons[id].setAttribute('aria-pressed',String(this[id]));
      return;
    }
    let code=actions[id];
    if(id==='weapon'){
      const inventory=g.s.gear,slot=inventory.indexOf(g.s.gun);
      code='Digit'+(inventory[(slot+1)%inventory.length]+1);
    }
    if(!code)return;
    // Use the same mission, inventory and car checks as the keyboard path.
    const already=g.keys.has(code);
    g.key({code,preventDefault(){}});
    if(!already)g.keys.delete(code);
  }
  down(e,id,el){
    if(!this.active||this.g.ui.mode()!=='play'||this.g.life.boarding||e.button!==0)return;
    if(e.pointerType==='mouse'&&document.pointerLockElement)return;
    e.preventDefault();
    for(const p of this.pointers.values())if(p.id===id)return;
    const pt={id,el,x:e.clientX,y:e.clientY};
    this.pointers.set(e.pointerId,pt);
    el.setPointerCapture(e.pointerId);
    if(id==='look')this.looking=true;else el.classList.add('held');
    if(id==='stick'){
      const r=el.getBoundingClientRect();
      pt.x=r.left+r.width/2;pt.y=r.top+r.height/2;pt.range=r.width*.365;
      this.move(e);
    }else if(id!=='look'){
      this[id]=true;
      if(id==='fire')this.g.tapFire=true;
    }
  }
  move(e){
    const pt=this.pointers.get(e.pointerId);
    if(!pt||pt.tap)return;
    const dx=e.clientX-pt.x,dy=e.clientY-pt.y;
    if(pt.id==='stick'){
      const a=stickAxis(dx,dy,pt.range,!!this.g.life.p.car);
      this.x=a.x;this.y=a.y;this.sprint=a.sprint;
      this.knob.style.transform='translate('+a.left+'px,'+a.top+'px)';
      pt.el.classList.toggle('sprint',a.sprint);
    }else if(pt.id==='look'||pt.id==='fire'){
      pt.x=e.clientX;pt.y=e.clientY;
      const gain=3.05/Math.max(335,Math.min(610,Math.min(innerWidth,innerHeight)));
      this.g.look(dx,dy,gain*(this.g.life.p.aim?.63:1));
    }
  }
  up(pointer,event){
    const pt=this.pointers.get(pointer);
    if(!pt)return;
    this.pointers.delete(pointer);
    if(event&&pt.id!=='look')this.consumed=event;
    if(pt.tap){
      pt.el.classList.remove('held');
      if(event&&!pt.el.hidden){
        const r=pt.el.getBoundingClientRect();
        if(r.width&&event.clientX>r.left-9&&event.clientX<r.right+9&&event.clientY>r.top-9&&event.clientY<r.bottom+9)this.command(pt.id);
      }
      return;
    }
    if(pt.id==='stick'){
      this.x=this.y=0;this.sprint=false;this.knob.style.transform='';
    }else if(pt.id==='look')this.looking=false;
    else this[pt.id]=false;
    pt.el.classList.remove('held','sprint');
    if(pt.el.hasPointerCapture(pointer))pt.el.releasePointerCapture(pointer);
  }
  label(id,caption,name=caption){
    const b=this.buttons[id],text=b.lastElementChild;
    if(text.textContent!==caption)text.textContent=caption;
    if(b.getAttribute('aria-label')!==name)b.setAttribute('aria-label',name);
  }
  update({near,driving,boarding,local,help,gun}){
    const game=this.g,p=game.life.p,b=this.buttons;
    const state=boarding?'boarding':driving?'drive':game.indoor?'indoor':'foot';
    if(state!==this.state||this.active!==this.enabled){
      this.reset();this.state=state;this.enabled=this.active;
      // Keep pursuit and timer together, clear of the speedometer and tool buttons.
      if(this.enabled)$('task').append($('pursuit'));
      else $('loadout').before($('pursuit'));
      this.root.hidden=!this.enabled&&!isMobile;
      this.root.dataset.mode=this.enabled?state:'keyboard';
    }
    if(!this.enabled||boarding)return;
    if(state==='foot'){
      const rounds=game.life.reload>0?'…':game.s.ammo[game.s.gun]+' / '+game.s.stock[game.s.gun];
      this.label('weapon',gun.clip?rounds:gun.name,'Switch weapon · '+gun.name);
      const icon=gun.clip?'fire':'fist';
      if(this.attack!==icon){
        this.attack=icon;
        b.fire.firstElementChild.querySelector('path').setAttribute('d',art[icon]);
        b.weapon.firstElementChild.querySelector('path').setAttribute('d',art[gun.clip?'weapon':'fist']);
      }
      mark(b.reload,!!gun.clip);
    }
    const interact=help&&!help.tip&&help.text!=='Local services';
    mark(b.interact,!!interact);
    if(interact)this.label('interact',help.text.replace(/^Enter /,''),help.text);
    mark(b.car,!!near||driving&&Math.abs(p.speed)<=10);
    if(near)this.label('car','Enter '+names[near.type]);
    if(driving)this.label('car','Exit','Exit vehicle');
    mark(b.services,!!local);
  }
}
