import {chapters} from './story.js';
import {fresh,readSave,save,backup,restore,money,mission} from './session.js';
import {Soundscape} from './audio.js';
import {puzzle} from './puzzles.js';

const $=id=>document.getElementById(id);
const layer=$('layer'),title=$('title'),hud=$('hud'),loading=$('loading');
const prefs={quality:1,adaptive:true,music:true,volume:68,stats:false,sensitivity:1};
try{
  const opt=JSON.parse(localStorage.getItem('last-deposit.settings'));
  for(const k of Object.keys(prefs))if(typeof opt?.[k]===typeof prefs[k])prefs[k]=opt[k];
}catch{}
if(![0,1,2,3].includes(prefs.quality))prefs.quality=1;
function remember(){
  try{localStorage.setItem('last-deposit.settings',JSON.stringify(prefs));}catch{}
}
let game=null,sound=null,mode='title',back=null,next=null,skip=null,saveData=readSave();
let actions=[],listeners=new AbortController();
function menu(){
  mode='title';title.hidden=false;hud.hidden=layer.hidden=loading.hidden=true;
  $('start-label').textContent=saveData?'Continue':'Start story';
  $('new-game').hidden=!saveData;
  $('resume-label').innerHTML=saveData?(saveData.free?'Free roam':'Chapter '+(saveData.chapter+1)+' · '+chapters[saveData.chapter].title)+' <em></em> '+money(saveData.cash):'Single player <em></em> Keyboard &amp; mouse';
}
function show(kind,content,onBack){
  game?.release();document.exitPointerLock?.();
  mode=kind;hud.hidden=true;layer.hidden=false;layer.className=kind==='panel'?'overlay':kind;layer.innerHTML=content;
  back=onBack;next=skip=null;actions=[];
  listeners.abort();listeners=new AbortController();
  if(game)game.mix(true);
}
function play(){
  mode='play';layer.hidden=title.hidden=loading.hidden=true;layer.replaceChildren();hud.hidden=!!game.cleanView;
  next=skip=back=null;game.release();game.refresh();game.mix(false);
}
const row=(label,fn,value='',disabled=false)=>({label,fn,value,disabled});
function panel(cap,name,body,rows=[],onBack=null,wide=false){
  show('panel','<div class="panel '+(wide?'wide':'')+'">'+(onBack?'<button class="close" aria-label="Close" data-back>×</button>':'')+
    '<div class="kicker">'+cap+'</div><h2>'+name+'</h2>'+body+rows.map(({label,value,disabled,primary},i)=>
      '<button class="'+(primary?'main-action':'menu-row')+'" data-index="'+i+'" '+(disabled?'disabled':'')+'><span>'+label+'</span><span>'+value+'</span></button>').join('')+
    '<div id="notice" role="status"></div></div>',onBack);
  actions=rows;next=rows[0]?.primary?rows[0].fn:null;
}
function confirmAction(name,copy,fn,cancel){
  panel('Checkpoint',name,'<p>'+copy+'</p>',[row('Confirm',fn),row('Cancel',cancel)],cancel);
}
function dialogue(lines,done){
  if(!lines?.length)return done();
  let idx=0;
  const draw=()=>{
    const [who,text]=lines[idx];
    const faces={Joon:'0 0',Mina:'100% 0',Tae:'0 100%',Mom:'100% 100%'};
    const face=faces[who]?'<div class="portrait" style="background-position:'+faces[who]+'"></div>':
      '<div class="portrait call">'+who.charAt(0)+'</div>';
    show('dialogue','<div class="speech">'+face+'<div class="words"><strong>'+who+'<span class="mini">'+(idx+1)+' / '+lines.length+'</span></strong><p>'+text+'</p><footer><button data-skip>Skip scene</button><span><kbd>Space</kbd> Next</span></footer></div></div>',null);
    next=()=>{if(++idx<lines.length)draw();else done();};skip=done;
  };
  draw();
}
function challenge(step,success){
  show('challenge','',null);
  puzzle(layer,step.minigame,step.action,success,play);
}
function help(onBack){
  const lines=[['W S','Move forward / back'],['A D','Turn or steer'],['Shift','Sprint'],['Space','Jump / handbrake'],['F','Enter / leave vehicle'],['E','Interact / enter building'],['B','Local services'],['M','City map and GPS'],['J / click','Attack'],['Right drag','Aim and turn camera'],['← →','Rotate camera'],['↑ ↓','Tilt view'],['C','Toggle mouse look'],['V','First person / hood camera'],['G','Show / hide HUD and GPS'],['1 – 7','Select weapon'],['R','Reload'],['X','Crouch to hide'],['H','Horn'],['P / Esc','Pause / back']];
  panel('Field guide','How to play','<p>Follow the orange route. Park near the marker and finish on foot. To escape police, turn corners, change vehicles out of sight, or slip into a building when they lose you.</p><div class="controls">'+lines.map(([k,v])=>'<div><span>'+v+'</span><kbd>'+k+'</kbd></div>').join('')+'</div><p>Checkpoints save automatically on this device. Export a copy from Settings before clearing browser data.</p>',[],onBack,true);
}
function settings(onBack){
  const state=game?.s||saveData,again=()=>settings(onBack);
  const toggle=k=>()=>{prefs[k]=!prefs[k];remember();game?.configure();again();};
  const range=(name,key,lo,hi,step)=>'<label class="setting">'+name+'<input type="range" min="'+lo+'" max="'+hi+'" step="'+step+'" value="'+prefs[key]+'" data-option="'+key+'"></label>';
  panel('Last Deposit','Settings',range('Master volume','volume',0,100,1)+range('Mouse sensitivity','sensitivity',.25,2.5,.05),[
    row('Music',toggle('music'),prefs.music?'On':'Off'),
    row('Graphics',()=>{prefs.quality=(prefs.quality+1)%4;remember();game?.configure();again();},['Performance','Balanced','High','Native · up to 4K'][prefs.quality]),
    row('Adaptive resolution',toggle('adaptive'),prefs.quality===3?'Fixed':prefs.adaptive?'On':'Off',prefs.quality===3),
    row('Frame counter',toggle('stats'),prefs.stats?'On':'Off'),
    row('Fullscreen',fullscreen,document.fullscreenElement?'Exit':'Enter'),
    row('Export checkpoint',()=>{if(game)game.checkpoint();backup(game?.s||saveData);},'JSON',!state),
    row('Import checkpoint',()=>$('import').click(),'JSON'),
    row('Back',onBack)
  ],onBack);
}
$('import').onchange=async e=>{
  const file=e.target.files?.[0];e.target.value='';if(!file)return;
  try{
    const data=await restore(file);
    confirmAction('Load checkpoint?','This will replace the current save with '+(data.free?'free roam':'Chapter '+(data.chapter+1))+'.',()=>{
      if(!save(data)){$('notice').textContent='This browser could not store the checkpoint.';return;}
      if(game)game.quit=true;location.reload();
    },()=>settings(game?pause:menu));
  }catch{$('notice').textContent='Choose a valid Last Deposit checkpoint file.';}
};
function fullscreen(){
  const promise=document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen?.();
  promise?.catch(()=>{if($('notice'))$('notice').textContent='Use the browser’s fullscreen command.';});
}
function pause(){
  if(!game)return;
  const s=game.s,step=mission(s);
  panel('Paused · '+money(s.cash),s.free?'Free roam':chapters[s.chapter].title,
    '<p>'+(step?.hint||'Explore Gangnam, take a job, or spend your earnings at Mina’s garage.')+'</p>',[
      {...row('Resume',play,'P'),primary:true},row('Map & jobs',()=>game.map(pause),'M'),
      row('Crew & casebook',()=>game.casebook(pause)),
      row('Controls',()=>help(pause)),row('Settings & saves',()=>settings(pause)),
      row(step?.seconds?'Restart timed leg':'Return to garage',()=>confirmAction('Recover vehicle?',(step?.seconds?'Return to the last pickup':'Return to the garage')+' and restart the current objective. The tow costs up to ₩10,000.',()=>game.recover(true),pause)),
      row('Save & exit',()=>{if(game.checkpoint()){game.quit=true;location.reload();}else $('notice').textContent='Local storage unavailable. Export your checkpoint in Settings first.';})
    ],play);
}
async function launch(state){
  sound ||= new Soundscape();sound.resume();
  mode='loading';title.hidden=layer.hidden=hud.hidden=true;loading.hidden=false;
  try{
    const {Game}=await import('./game.js');
    const ui={panel,row,play,dialogue,challenge,pause,prefs,layer,mode:()=>mode,signal:()=>listeners.signal,
      progress:s=>$('progress').textContent=s,help,menu,confirm:confirmAction};
    game=new Game(state,ui,sound);
    await game.init();
    loading.hidden=true;
    if(location.hostname==='127.0.0.1'||location.hostname==='localhost')window.localSession=game;
    game.start();
  }catch(error){
    console.error(error);loading.hidden=true;
    panel('Unable to start','Connection interrupted','<p>Last Deposit needs WebGL 2 and a desktop browser with hardware acceleration. Check your connection and reload. Your previous save is unchanged.</p>',[row('Reload',()=>location.reload())]);
  }
}
function startNew(free){
  const start=()=>launch(fresh(free));
  if(saveData)confirmAction(free?'Start free roam?':'Start over?','Starting a new game replaces your checkpoint. You can export a backup from Settings first.',start,menu);
  else start();
}
function credits(){
  panel('An original game by Matt An','Last Deposit','<p>Set along the Gangnam–COEX corridor in Seoul. The streets follow real geography. The buildings are adapted for play, and the people, businesses and events are fictional.</p><p>Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> · ODbL 1.0.</p><p>Built with Three.js. Base characters by Mint. Street and interior props, tree geometry and pavement materials by Poly Haven (CC0). Mesh compression by meshoptimizer. Original artwork and soundtrack created using OpenAI image and sound tools.</p><p><a href="https://github.com/seulch/seulch.github.io/tree/main/playground/last-deposit" target="_blank" rel="noopener">Source, licenses and full credits</a></p>',[],menu);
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
  const k=e.target.dataset?.option;if(k){prefs[k]=Number(e.target.value);remember();game?.mix(true);}
});
window.addEventListener('keydown',e=>{
  if(e.repeat||mode==='challenge'||e.metaKey||e.ctrlKey||e.altKey)return;
  if(mode==='play'){
    if(['Escape','KeyP'].includes(e.code)){e.preventDefault();pause();return;}
    game.key(e);return;
  }
  if(e.code==='Escape'||e.code==='KeyP'&&back===play||e.code==='KeyM'&&mode==='panel'&&$('map')){
    e.preventDefault();if(mode==='dialogue')skip?.();else back?.();return;
  }
  if(e.code==='KeyM'&&mode==='panel'&&back===play&&game){game.map(pause);return;}
  if(e.target.closest('button,input,a'))return;
  if(e.code==='Enter'||e.code==='Space'){
    e.preventDefault();
    if(mode==='title')commands.story();else next?.();
  }
});
window.addEventListener('blur',()=>{if(mode==='play')pause();});
window.addEventListener('pagehide',()=>{if(game&&!game.quit&&mode==='play')game.checkpoint();});
menu();
