import {prepareAssets} from './launch-assets.js';
import {chapters} from './story.js';
import {fresh,readSave,save,backup,restore,money,mission} from './session.js';
import {Soundscape} from './audio.js';
import {puzzle} from './puzzles.js';
import {isMobile,usesTouch} from './platform.js';

const $=id=>document.getElementById(id);
const layer=$('layer'),title=$('title'),hud=$('hud'),loading=$('loading');
const schemes=['auto','touch','keyboard'];
const prefs={quality:isMobile?0:1,controls:'auto',adaptive:true,music:true,volume:68,stats:false,sensitivity:1,reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches};
try{
  const opt=JSON.parse(localStorage.getItem('last-deposit.settings'));
  for(const k of Object.keys(prefs))if(typeof opt?.[k]===typeof prefs[k])prefs[k]=opt[k];
}catch{}
if(![0,1,2,3].includes(prefs.quality))prefs.quality=isMobile?0:1;
if(!schemes.includes(prefs.controls))prefs.controls='auto';
prefs.volume=Math.max(0,Math.min(100,prefs.volume));
prefs.sensitivity=Math.max(.25,Math.min(2.5,prefs.sensitivity));
const touch=()=>usesTouch(prefs.controls);
const canFullscreen=!!document.fullscreenEnabled;
document.documentElement.dataset.platform=isMobile?'mobile':'desktop';
title.querySelector('.screen').hidden=!canFullscreen;
function syncControls(){
  document.documentElement.classList.toggle('touch-ui',touch());
  const arrow=title.querySelector('.main-action b');
  arrow.textContent=touch()?'→':'↵';
  arrow.setAttribute('aria-hidden','true');
}
syncControls();
function remember(){
  try{localStorage.setItem('last-deposit.settings',JSON.stringify(prefs));}catch{}
}
let game=null,sound=null,mode='title',back=null,next=null,skip=null,saveData=readSave();
let actions=[],listeners=new AbortController();
function menu(){
  mode='title';title.inert=false;title.removeAttribute('aria-hidden');title.hidden=false;trail.length=0;hud.hidden=layer.hidden=loading.hidden=true;
  $('start-label').textContent=saveData?'Continue':'Start story';
  $('new-game').hidden=!saveData;
  $('resume-label').innerHTML=saveData?(saveData.free?'Free roam':'Chapter '+(saveData.chapter+1)+' · '+chapters[saveData.chapter].title)+' <em></em> '+money(saveData.cash):'Single player <em></em> '+(touch()?'Touch controls':'Keyboard &amp; mouse');
  if(launcher){select(launcher);launcher=null;}
}
function show(kind,content,onBack){
  if(mode==='title'){
    launcher=title.contains(document.activeElement)?document.activeElement:null;
    launcher?.blur();title.inert=true;title.setAttribute('aria-hidden','true');
  }
  game?.release();document.exitPointerLock?.();
  mode=kind;hud.hidden=true;layer.hidden=false;layer.className=kind==='panel'?'overlay':kind;layer.innerHTML=content;
  back=onBack;next=skip=null;actions=[];
  listeners.abort();listeners=new AbortController();
  if(game)game.mix(true);
}
function play(){
  mode='play';trail.length=0;layer.hidden=title.hidden=loading.hidden=true;layer.replaceChildren();hud.hidden=!!game.cleanView;
  next=skip=back=null;actions=[];listeners.abort();game.release();game.refresh();game.mix(false);
}
const row=(label,fn,value='',disabled=false)=>({label,fn,value,disabled});

// A menu opened over the title must fully own keyboard input. Save a
// stable control name instead of a DOM reference, since panels are rebuilt
// when a setting changes or a nested menu returns.
let launcher=null;
const trail=[];
const keys='button:not(:disabled),a[href],input:not(:disabled),canvas[tabindex]';
const buttons=scope=>Array.from(scope.querySelectorAll(keys)).filter(b=>b.getClientRects().length);
const select=(node,scroll=false)=>{
  if(!node)return;
  node.focus({preventScroll:true});
  if(scroll)node.scrollIntoView({block:'nearest',inline:'nearest'});
};
function rememberPanel(name){
  const prev=trail.at(-1),box=layer.querySelector('.panel');
  if(mode==='panel'&&prev&&box){
    const active=document.activeElement;
    // Ignore the close button so backing out twice does not jump to the
    // wrong row. Keep the scroll position for long archives and maps.
    if(box.contains(active)&&!active.hasAttribute('data-back')){
      prev.control=buttons(box).indexOf(active);
      prev.key=active.dataset.index;
    }
    prev.scroll=box.scrollTop;
  }else trail.length=0;
  const i=trail.findIndex(p=>p.name===name);
  if(i>=0)trail.length=i+1;
  else trail.push({name,scroll:0});
  return trail.at(-1);
}
function containTab(e){
  const items=buttons(layer);if(!items.length)return;
  const idx=items.indexOf(document.activeElement);
  if(idx<0||idx===0&&e.shiftKey||idx===items.length-1&&!e.shiftKey){
    e.preventDefault();select(e.shiftKey?items.at(-1):items[0],true);
  }
}
const icons={
  'Map & jobs':'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16',
  'Crew & casebook':'M4 5h6l2 3h8v12H4zM8 12h8m-8 4h5',
  'Controls':'M3 6h18v13H3zM6 10h1m3 0h1m3 0h1m3 0h.2M8 15h8',
  'Settings & saves':'M4 7h5m5 0h6M4 17h9m5 0h2M9 5h5v4H9zm4 10h5v4h-5z',
  'Return to garage':'M3 21V9l9-6 9 6v12M7 21V11h10v10M7 15h10',
  'Save & exit':'M3 3h14l4 4v14H3zM8 3v6h8V3M8 21v-7h8v7',
  'Night fare':'M4 13l2-6h12l2 6v6H4zM4 13h16M7 16h1m8 0h1M6 19v2m12-2v2M10 4h4',
  'Special delivery':'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4m-9 4v10M8 5l9 4',
  'Teheran loop':'M5 21V4h13l-2 4 2 4H5m5-8v8m4-8v8M5 8h11',
  'Lost photographs':'M3 5h18v14H3zM3 17l6-7 4 4 3-3 5 6M15 8h.1'
};
const icon=path=>'<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="'+path+'"/></svg>';
function panel(cap,name,body,rows=[],onBack=null,wide=false){
  const last=rememberPanel(cap.split(' · ')[0]+' / '+name),heading='<header class="panel-head"><div class="kicker">'+cap+'</div><h2 id="panel-title">'+name+'</h2></header>';
  const close=onBack?'<button class="close" aria-label="Close" title="'+(touch()?'Back':'Back (Esc)')+'" data-back>'+icon('M6 6l12 12M18 6L6 18')+'</button>':'';
  const markup=rows.map(({label,value,disabled,primary,pressed},i)=>{
    const glyph=Object.hasOwn(icons,label)?icon(icons[label]):'';
    const toggle=pressed===undefined?'':' aria-pressed="'+pressed+'"';
    if(touch()&&['P','M','Esc','↵','<kbd>J</kbd>'].includes(value))value=primary?'→':'';
    return '<button class="'+(primary?'main-action':'menu-row')+'" data-index="'+i+'" '+(disabled?'disabled':'')+toggle+'>'+
      '<span class="row-label">'+glyph+label+'</span><span class="row-value">'+value+'</span></button>';
  }).join('');
  show('panel','<div class="panel '+(wide?'wide':'')+'" tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="panel-title">'+
    close+heading+body+'<div class="panel-actions">'+markup+'</div><div id="notice" role="status"></div></div>',onBack);
  actions=rows;next=rows[0]?.primary?rows[0].fn:null;
  const box=layer.firstElementChild;
  const focused=last.key!==undefined?box.querySelector('[data-index="'+last.key+'"]:not(:disabled)'):buttons(box)[last.control];
  const fallback=box.querySelector('[data-option],#map,[data-index]:not(:disabled)')||box;
  const initial=focused||fallback;
  box.scrollTop=last.scroll;
  // The casebook and the field guide open at the start of the text.
  select(!focused&&initial.offsetTop>box.clientHeight*.85?box:initial);
}
function confirmAction(name,copy,fn,cancel){
  panel('Checkpoint',name,'<p>'+copy+'</p>',[row('Confirm',fn),row('Cancel',cancel,'Esc')],cancel);
  select(layer.querySelector('[data-index="1"]'));
}
function dialogue(lines,done){
  if(!lines?.length)return done();
  let idx=0;
  const draw=()=>{
    const [who,text]=lines[idx];
    const faces={Joon:'0 0',Mina:'100% 0',Tae:'0 100%',Mom:'100% 100%'};
    const face=faces[who]?'<div class="portrait" style="background-position:'+faces[who]+'"></div>':
      '<div class="portrait call">'+who.charAt(0)+'</div>';
    const key=k=>touch()?'':'<kbd>'+k+'</kbd>';
    show('dialogue','<div class="speech" role="dialog" aria-modal="true" aria-label="Story dialogue">'+face+'<div class="words"><strong>'+who+'<span class="mini">'+(idx+1)+' / '+lines.length+'</span></strong><p aria-live="polite">'+text+'</p><footer><button data-skip>Skip scene '+key('Esc')+'</button><button data-next>'+key('Space')+' '+(idx===lines.length-1?'Continue':'Next')+'</button></footer></div></div>',null);
    const inFrame=game.conversation.start(lines,idx);
    layer.classList.add('cinematic',inFrame?'speaker':'listener');
    const finish=()=>{game.conversation.end();done();};
    next=()=>{if(++idx<lines.length)draw();else finish();};skip=finish;
    select(layer.querySelector('[data-next]'));
  };
  draw();
}
function challenge(step,success){
  show('challenge','',null);
  puzzle(layer,step.minigame,step.action,success,play);
}
function help(onBack){
  if(touch()){
    const guide=(name,items)=>'<section><h3>'+name+'</h3><dl>'+items.map(([label,action])=>
      '<div><dt>'+label+'</dt><dd>'+action+'</dd></div>').join('')+'</dl></section>';
    panel('Field guide · Touch','How to play','<p>Follow the orange route. Pull up near the marker and finish on foot. Tap your objective to see the directions again.</p><div class="touch-guide">'+
      guide('On foot',[
        ['Left stick','Drag to walk or strafe. Push all the way to sprint.'],
        ['Look around','Swipe across the scene to turn and look up or down.'],
        ['Jump','Tap Jump to clear a low obstacle.'],
        ['Nearby actions','Tap the prompt to enter a car or building, interact or use local services.']
      ])+guide('Driving',[
        ['Steer','Drag the left stick sideways. Hold the gas to accelerate.'],
        ['Brake','Hold to slow down, then keep holding to reverse.'],
        ['Handbrake','Hold for tight turns. Tap the horn to sound it.'],
        ['Get out','Slow down and tap the exit prompt.']
      ])+guide('In a fight',[
        ['Aim or crouch','Tap each button to switch it on or off.'],
        ['Attack','Hold to attack. Drag while holding to adjust your aim.'],
        ['Weapons','Tap your weapon to cycle through your loadout. Tap Reload to refill the magazine.']
      ])+guide('Getting around',[
        ['Map','Tap Map at the top to find jobs or set a GPS destination.'],
        ['Camera','Tap Camera for first person on foot. In a car, cycle through chase, cockpit and hood views.'],
        ['Pause','Tap Pause for settings, checkpoint exports and your casebook.']
      ])+'</div><p>To lose the police, turn corners or switch cars out of sight. Slip into a building once they lose you.</p>',[],onBack,true);
    return;
  }
  const lines=[['W S','Move forward / back'],['A D','Turn or steer'],['Shift','Sprint'],['Space','Jump / handbrake'],['F','Enter / leave vehicle'],['E','Interact / enter building'],['B','Local services'],['M','City map and GPS'],['Tab','Recall objective'],['J / click','Attack'],['Right drag','Aim and turn camera'],['← →','Rotate camera'],['↑ ↓','Tilt view'],['C','Toggle mouse look'],['Hold left Alt','Look around without aiming'],['V','First person · chase / cockpit / hood'],['G','Show / hide HUD and GPS'],['1 – 7','Select weapon'],['R','Reload'],['X','Crouch to hide'],['H','Horn'],['P / Esc','Pause / back']];
  panel('Field guide','How to play','<p>Follow the orange route. Park near the marker and finish on foot. To escape police, turn corners, change vehicles out of sight, or slip into a building when they lose you.</p><div class="controls">'+lines.map(([k,v])=>'<div><span>'+v+'</span><kbd>'+k+'</kbd></div>').join('')+'</div><p>Checkpoints save automatically on this device. Export a copy from Settings before clearing browser data.</p>',[],onBack,true);
}
function settings(onBack){
  const state=game?.s||saveData,again=()=>settings(onBack);
  const apply=k=>{
    if(k==='controls')syncControls();
    remember();
    if(k==='quality'||k==='adaptive')game?.configure();
    game?.mix(true);
  };
  const toggle=(label,k,disabled=false)=>{
    const change=()=>{prefs[k]=!prefs[k];apply(k);again();};
    return {...row(label,change,disabled?'Fixed':prefs[k]?'On':'Off',disabled),pressed:disabled?undefined:prefs[k]};
  };
  const range=(name,key,lo,hi,step)=>'<label class="setting"><span>'+name+'</span><input aria-label="'+name+'" type="range" min="'+lo+'" max="'+hi+'" step="'+step+'" value="'+prefs[key]+'" data-option="'+key+'"><output>'+displaySetting(key)+'</output></label>';
  const cycle=(k,options,labels,label)=>{
    const i=options.indexOf(prefs[k]);
    const change=(increment=1)=>{
      prefs[k]=options[(i+increment+options.length)%options.length];apply(k);again();
    };
    return {...row(label,change,labels[i]),cycle:true};
  };
  const rows=[
    toggle('Music','music'),
    cycle('quality',[0,1,2,3],['Performance','Balanced','High','Native · up to 4K'],'Graphics'),
    cycle('controls',schemes,[isMobile?'Auto · Touch':'Auto · Keyboard','Touch','Keyboard'],'Controls'),
    toggle('Adaptive resolution','adaptive',prefs.quality===3),
    toggle('Reduced camera motion','reducedMotion'),
    toggle('Frame counter','stats'),
    ...(canFullscreen?[row('Fullscreen',fullscreen,document.fullscreenElement?'Exit':'Enter')]:[]),
    row('Export checkpoint',()=>{if(game)game.checkpoint();backup(game?.s||saveData);notice('Checkpoint exported as a JSON file.');},'JSON',!state),
    row('Import checkpoint',()=>$('import').click(),'JSON'),
    row('Back',onBack,'Esc')
  ];
  panel('Last Deposit','Settings','<div class="settings-sliders">'+range('Master volume','volume',0,100,1)+
    range(touch()?'Look sensitivity':'Mouse sensitivity','sensitivity',.25,2.5,.05)+'</div>',rows,onBack);
  const box=layer.firstElementChild;box.classList.add('preferences');
  rows.forEach(({cycle,fn,label},i)=>{
    const button=box.querySelector('[data-index="'+i+'"]');
    if(fn===fullscreen)button.setAttribute('data-fullscreen','');
    if(label==='Export checkpoint')button.classList.add('export');
    if(!cycle)return;
    button.classList.add('cycle');
    button.onkeydown=e=>{
      if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
      e.preventDefault();fn(e.key==='ArrowLeft'?-1:1);
    };
  });
}
function displaySetting(k){return k==='volume'?prefs[k]+'%':prefs[k].toFixed(2)+'×'}
function notice(text){
  const out=$('notice');if(!out)return;
  out.textContent=text;out.scrollIntoView({block:'nearest'});
}
$('import').onchange=async e=>{
  const file=e.target.files?.[0];e.target.value='';if(!file)return;
  try{
    const data=await restore(file);
    confirmAction('Load checkpoint?','This will replace the current save with '+(data.free?'free roam':'Chapter '+(data.chapter+1))+'.',()=>{
      if(!save(data)){notice('This browser could not store the checkpoint.');return;}
      if(game)game.quit=true;location.reload();
    },()=>settings(game?pause:menu));
  }catch{notice('Choose a valid Last Deposit checkpoint file.');}
};
function fullscreen(){
  const promise=document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen?.();
  if(!promise)notice('Use the browser’s fullscreen command.');
  promise?.catch(()=>notice('Use the browser’s fullscreen command.'));
}
document.addEventListener('fullscreenchange',()=>{
  const text=layer.querySelector('[data-fullscreen] .row-value');
  if(text)text.textContent=document.fullscreenElement?'Exit':'Enter';
});
function pause(){
  if(!game)return;
  const s=game.s,step=mission(s),job=game.gigs.task();
  const quit=()=>{
    if(game.checkpoint()){game.quit=true;location.reload();}
    else notice('Local storage unavailable. Export your checkpoint in Settings first.');
  };
  panel('Paused · '+money(s.cash),s.free?'Free roam':chapters[s.chapter].title,
    '<p class="paused-task">'+(job?'<strong>'+job.title+'</strong>'+job.hint:step?.hint||'Explore Gangnam, take a job, or spend your earnings at Mina’s garage.')+'</p>',[
      {...row('Resume',play,'P'),primary:true},row('Map & jobs',()=>game.map(pause),'M'),
      row('Crew & casebook',()=>game.casebook(pause)),
      row('Controls',()=>help(pause)),row('Settings & saves',()=>settings(pause)),
      row(step?.seconds?'Restart timed leg':'Return to garage',()=>confirmAction('Recover vehicle?',(step?.seconds?'Return to the last pickup':'Return to the garage')+' and restart the current objective. The tow costs up to ₩10,000.',()=>game.recover(true),pause)),
      row('Save & exit',job?()=>confirmAction('End this job?','Your story and earnings will be saved. The active job ends when you leave.',quit,pause):quit)
    ],play);
  layer.firstElementChild.classList.add('paused');
}
async function launch(state){
  sound ||= new Soundscape();sound.resume();
  mode='loading';title.hidden=layer.hidden=hud.hidden=true;loading.hidden=false;
  try{
    const local=['localhost','127.0.0.1'].includes(location.hostname);
    const source=local&&!new URLSearchParams(location.search).has('release');
    const runtime=source?import('./game.js'):import('./runtime.min.js').catch(()=>import('./game.js'));
    let preparing=false;
    const progress=(label,step=0)=>{
      preparing=step>0;
      $('progress').textContent=label;
      $('load-step').textContent=step?'0'+step+' / 03':'';
      loading.style.setProperty('--filled',step?[0,.8,.88,.96][step]:0);
    };
    progress('Loading Gangnam');
    const assets=prepareAssets((done,total)=>{
      if(preparing)return;
      $('load-step').textContent=done+' / '+total+' ASSETS';
      loading.style.setProperty('--filled',.8*done/total);
    });
    const {Game}=await runtime;
    const ui={panel,row,play,dialogue,challenge,pause,prefs,layer,mode:()=>mode,signal:()=>listeners.signal,
      progress,help,menu,confirm:confirmAction};
    game=new Game(state,ui,sound);
    await game.init(assets);
    loading.hidden=true;
    if(location.hostname==='127.0.0.1'||location.hostname==='localhost')window.localSession=game;
    game.start();
  }catch(error){
    console.error(error);loading.hidden=true;
    const graphics=/webgl|rendering context/i.test(error.message);
    const message=graphics?'Enable hardware acceleration and WebGL 2 in your browser, then reload.':
      'Some game files could not be opened. Check your connection and reload.';
    panel('Unable to start',graphics?'Graphics unavailable':'Loading interrupted',
      '<p>'+message+' Your previous save is unchanged.</p>',[row('Reload',()=>location.reload())]);
  }
}
function startNew(free){
  const start=()=>launch(fresh(free));
  if(saveData)confirmAction(free?'Start free roam?':'Start over?','Starting a new game replaces your checkpoint. You can export a backup from Settings first.',start,menu);
  else start();
}
function credits(){
  panel('An original game by Matt An','Last Deposit','<p>Set along the Gangnam–COEX corridor in Seoul. The streets follow real geography. The buildings are adapted for play, and the people, businesses and events are fictional.</p><p>Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> · ODbL 1.0. Terrain by Mapzen, including SRTM elevation data courtesy of the U.S. Geological Survey.</p><p>Built with Three.js. Base characters by Mint. Street and interior props, tree geometry and pavement materials by Poly Haven (CC0). Mesh compression by meshoptimizer. Original artwork and soundtrack created using OpenAI image and sound tools.</p><p><a href="https://github.com/seulch/seulch.github.io/tree/main/playground/last-deposit" target="_blank" rel="noopener">Source, licenses and full credits</a></p>',[],menu);
}
const commands={story:()=>saveData?launch(saveData):startNew(false),roam:()=>startNew(true),new:()=>startNew(false),
  fullscreen,settings:()=>settings(menu),help:()=>help(menu),credits};
title.onclick=e=>{const name=e.target.closest('button')?.dataset.action;if(name&&mode==='title')commands[name]();};
layer.addEventListener('click',e=>{
  if(mode==='challenge')return;
  const b=e.target.closest('button');
  if(b?.hasAttribute('data-back'))return back?.();
  if(b?.hasAttribute('data-skip'))return skip?.();
  if(b?.hasAttribute('data-index'))return actions[Number(b.dataset.index)]?.fn?.();
  if(mode==='dialogue')next?.();
});
layer.addEventListener('input',e=>{
  const k=e.target.dataset?.option;if(k){prefs[k]=Number(e.target.value);e.target.nextElementSibling.textContent=displaySetting(k);remember();game?.mix(true);}
});
window.addEventListener('keydown',e=>{
  if(e.defaultPrevented||mode==='challenge'||e.metaKey||e.ctrlKey)return;
  const code=e.code;
  if(mode==='play'){
    if(e.altKey&&code!=='AltLeft'){
      if(!game.freeLook||!['KeyW','KeyA','KeyS','KeyD','ShiftLeft','ShiftRight','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Escape','KeyP'].includes(code))return;
      e.preventDefault();
    }
    if(code==='Tab'||code==='AltLeft')e.preventDefault();
    if(e.repeat)return;
    if(code==='Escape'||code==='KeyP'){e.preventDefault();pause();return;}
    game.key(e);return;
  }
  if(e.altKey||mode==='loading')return;
  if(code==='Tab'&&mode!=='title'){containTab(e);return;}
  if(e.repeat&&['Enter','Space','Escape','KeyP','KeyM'].includes(code)){e.preventDefault();return;}
  if(code==='Escape'||code==='KeyP'&&back===play||code==='KeyM'&&mode==='panel'&&$('map')){
    e.preventDefault();if(mode==='dialogue')skip?.();else back?.();return;
  }
  if(code==='KeyM'&&mode==='panel'&&back===play&&game){e.preventDefault();game.map(pause);return;}
  const active=document.activeElement;
  const delta={ArrowDown:1,ArrowUp:-1,KeyS:1,KeyW:-1}[code];
  if(delta&&(mode==='panel'||mode==='title')&&!$('map')){
    const box=mode==='title'?title:layer;
    let items=buttons(box).filter(b=>!b.hasAttribute('data-back'));
    if(mode==='title')items=items.filter(b=>b.closest('#menu-buttons,#menu-foot'));
    if(!items.length||!items.some(b=>b.tagName==='BUTTON'))return;
    const i=items.indexOf(active);
    if(active===layer.firstElementChild&&active.scrollHeight>active.clientHeight&&code.startsWith('Arrow'))return;
    e.preventDefault();
    select(items[i<0?delta>0?0:items.length-1:(i+delta+items.length)%items.length],true);return;
  }
  if((code==='Enter'||code==='Space')&&active.closest('button')){
    // Fire once on keydown. A keyup arriving on the newly visible canvas
    // must never advance another line or turn into a jump or a shot.
    e.preventDefault();active.click();return;
  }
  if(e.target.closest('input,a'))return;
  if(code==='Enter'||code==='Space'){
    e.preventDefault();
    if(mode==='title')commands.story();else next?.();
  }
});

window.addEventListener('blur',()=>{if(mode==='play')pause();});
window.addEventListener('pagehide',()=>{if(game&&!game.quit&&mode==='play')game.checkpoint();});
loading.setAttribute('role','status');
menu();
