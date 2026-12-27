// Abstract story challenges. The caller owns the overlay and the game clock.
const plays = new Map();
const modes = {
  search:['Evidence desk',4,'Compare both records. Select the one row where the entries disagree.'],
  trace:['Pattern reader',3,'Watch the numbered pads light up. Repeat them in the same order.'],
  safe:['Resonance dial',4,'Turn the dial to raise the signal. Set each ring when the meter reaches 100%.'],
  circuit:['Signal monitor',4,'Catch the moving line inside the striped band. Capture three clean pulses per channel.']
};
const pad = n => String(n).padStart(2,'0');
const random = n => Math.floor(Math.random()*n);
const range = n => Array.from({length:n},(_,i)=>i);
const clamp = (x,a,b) => Math.max(a,Math.min(b,x));
const choice = a => a[random(a.length)];
const button = (action, text, kind='') => `<button type="button" data-do="${action}" class="${kind}">${text}</button>`;
const pips = n => `<div class="pips" aria-hidden="true">${'<i></i>'.repeat(n)}</div>`;

const style = `
  :host {
    --ink:#0b1116; --bg:#10191e; --line:#344148; --text:#f1efe6; --dim:#a7b6bd;
    --ice:#70e7e0; --hot:#ff6929; --type:"SFMono-Regular",Consolas,monospace;
    position:absolute; inset:0; display:grid; place-items:center;
    color:var(--text); padding:12px; font:16px/1.35 "DM Sans",sans-serif;
    text-align:left; touch-action:manipulation; user-select:none; isolation:isolate;
  }
  * { box-sizing:border-box }
  article {
    width:min(680px,100%); max-height:calc(100dvh - 24px); overflow:auto;
    background:var(--bg); border:1px solid #495960; box-shadow:0 30px 90px #0009;
    overscroll-behavior:contain; color-scheme:dark;
  }
  article:focus { outline:none }
  header, footer, .row, .controls { display:flex; align-items:center; gap:12px }
  header, footer { justify-content:space-between; background:var(--ink); padding:13px 24px }
  header { border-bottom:1px solid var(--line) }
  footer { min-height:65px; border-top:1px solid var(--line) }
  main { padding:22px 26px 24px }
  .cap, .mini, .index, .pips, kbd { font:700 12px/1.3 var(--type); letter-spacing:.095em; text-transform:uppercase }
  .cap { display:flex; align-items:center; gap:10px; color:var(--hot) }
  .cap:before { content:""; display:block; width:21px; height:13px;
    transform:skew(-23deg); background:repeating-linear-gradient(to right,var(--hot) 0 4px,transparent 4px 7px) }
  .mini { color:var(--dim); font-size:11px }
  .index { white-space:nowrap; color:var(--ice) }
  h2 { font:400 clamp(27px,5vw,43px)/1.13 Anton,Impact,sans-serif; text-transform:uppercase;
    letter-spacing:.015em; margin:0; text-wrap:balance }
  .row { justify-content:space-between }
  .progress,.pips { display:flex; gap:5px; margin:11px 0 }
  i { height:3px; flex:1; background:var(--line) }
  i.current { background:var(--hot) }
  i.on { background:var(--ice) }
  .pips { width:min(240px,100%); margin:12px auto 14px }
  .pips i { height:5px }
  p { margin:0; color:#d2dce0; text-wrap:pretty }
  #hint { margin:14px 0 18px }
  #note { font-size:14px; font-weight:600; color:var(--ice) }
  #note[data-fail=true] { color:#ff9163 }
  button {
    font:700 14px/1.25 "DM Sans",sans-serif; border:1px solid #40515a; padding:11px 16px; border-radius:0;
    color:var(--text); background:#1b292f; cursor:pointer; touch-action:manipulation;
    -webkit-tap-highlight-color:transparent; min-height:42px;
  }
  button:not(:disabled):hover,button:focus-visible { background:#2a3c44; border-color:#abd6da }
  button:focus-visible { outline:2px solid white; outline-offset:2px }
  button:not(:disabled):active { transform:translateY(1px) }
  button:disabled { opacity:.52; cursor:default }
  button.primary { color:#160a02; background:var(--hot); border-color:var(--hot) }
  button.primary:not(:disabled):hover, button.primary:focus-visible { background:#ff9156 }
  #exit { color:var(--dim); background:none; border:0; min-height:32px; padding:4px 0 4px 8px }
  #exit:hover { color:white }
  kbd { border:1px solid #62717a; border-radius:2px; padding:2px 4px; font-size:10px; margin-left:7px }
  #help { flex:none; min-height:36px; font-size:13px; padding:9px 12px; color:var(--ice); border-color:#418c8b }
  #help[aria-pressed=true] { color:#081517; background:var(--ice) }
  .controls { justify-content:center; gap:9px; flex-wrap:wrap; margin-top:16px }
  .instrument {
    background:linear-gradient(#839ba30b 1px,transparent 1px),linear-gradient(90deg,#839ba30b 1px,transparent 1px),#0a1217;
    background-size:21px 21px; border:1px solid #2d3d45; padding:17px; text-align:center;
  }
  .record { display:grid; grid-template-columns:1fr 1fr; gap:12px }
  .paper,.copy { min-width:0; display:grid; align-content:start;
    grid-template-rows:43px repeat(var(--rows),clamp(40px,6.3vh,51px)); padding:0 13px 19px }
  .paper { position:relative; background:#ece7d6; color:#272728; box-shadow:0 7px 15px #0002 }
  .paper:after { content:""; position:absolute; left:0; bottom:-5px; width:100%; height:6px;
    background:linear-gradient(135deg,#ece7d6 45%,transparent 45%) 0 0/10px 6px repeat-x,
    linear-gradient(225deg,#ece7d6 45%,transparent 45%) 0 0/10px 6px repeat-x }
  .stamp { border:1px solid #b74c30; padding:3px 6px; color:#b74c30; transform:rotate(-4deg); font-size:10px }
  .copy { background:#0a1116; padding-inline:8px; border:1px solid var(--line) }
  .paper>.mini { color:#4e4a41 }
  .copy>.mini { padding:0 8px }
  .entry { display:flex; align-items:center; justify-content:space-between; min-width:0;
    font:600 15px/1.2 var(--type); letter-spacing:-.02em; gap:5px; border-top:1px dashed #7d736f80 }
  .entry small { font:500 13px/1.1 "DM Sans",sans-serif; letter-spacing:0 }
  button.entry { min-height:0; padding:0 12px; text-align:right; border:1px solid var(--line); margin-bottom:3px }
  button.entry b { color:var(--dim); font-size:12px }
  button.good,.node.good { color:#092021; background:var(--ice); border-color:var(--ice) }
  button.wrong,.node.wrong { color:#ffe9de; border-color:var(--hot); background:#53271a }
  .hinted { box-shadow:inset 0 0 0 2px var(--ice) }
  .nodes { display:grid; gap:7px; grid-template-columns:repeat(3,1fr); width:min(246px,100%,39vh); margin:0 auto }
  .node { position:relative; font:600 23px/1 var(--type); padding:0; aspect-ratio:1; width:100%; min-height:0; color:#bacace }
  .node:before { content:""; position:absolute; left:5px; top:5px; width:5px; height:5px; border-left:1px solid currentColor; border-top:1px solid currentColor }
  .node.lit,.node.lit:hover { background:var(--hot); color:#171412; border-color:#ff9c74; box-shadow:0 0 22px #ff692942 }
  #dial { position:relative; width:min(241px,37vh,90%); min-width:136px; aspect-ratio:1; margin:1px auto 14px;
    touch-action:none; cursor:grab; border-radius:50%; box-shadow:0 6px 16px #000a,inset 0 0 0 1px #64737a;
    background:radial-gradient(circle at 50% 35%,#34434c,#111b22 76%) }
  #dial:active { cursor:grabbing }
  #dial:before { content:""; position:absolute; top:-4px; left:calc(50% - 7px); z-index:1;
    border:7px solid transparent; border-top:14px solid var(--hot) }
  #dial svg { width:100%; height:100%; display:block }
  #dial .display { display:grid; position:absolute; inset:23%; place-content:center; background:#0c1418;
    border:1px solid #42525c; box-shadow:0 2px 4px #0008,inset 0 4px 10px #0007; border-radius:50%; gap:3px }
  #percent { color:var(--ice); font:400 clamp(28px,5.4vh,46px)/1 Anton,Impact,sans-serif; font-variant-numeric:tabular-nums }
  .meter { display:flex; gap:2px; width:min(250px,100%); margin:auto }
  .meter i { height:9px }
  #board [data-do^=turn] { min-width:95px; touch-action:none }
  .scope { display:block; position:relative; height:clamp(100px,25vh,206px); width:100%; border:1px solid #384a54;
    padding:0; margin:15px 0; background:#080f14; overflow:hidden }
  .scope:not(:disabled):hover,.scope:focus-visible { background:#0a171f }
  .scope svg { display:block; width:100%; height:100%; pointer-events:none }
  #zone { position:absolute; inset-block:0; background:repeating-linear-gradient(-55deg,#67ebde34 0 3px,#67ebde13 3px 8px);
    border-inline:2px solid var(--ice) }
  #cursor { position:absolute; inset-block:0; width:3px; margin-left:-1.5px; background:#ff8043; box-shadow:0 0 14px #ff702ddd }
  #cursor:after { content:""; display:block; position:absolute; left:-6px; border:8px solid transparent; border-top:12px solid var(--hot) }
  @media (max-width:540px) {
    :host{ padding:6px } article{ max-height:calc(100dvh - 12px) }
    header,footer{ padding:10px 13px } main{ padding:16px 12px 18px }
    h2{ font-size:clamp(24px,7.3vw,36px) } #hint{ font-size:14px }
    .record{ gap:7px } .paper,.copy{ padding-inline:6px; grid-template-rows:37px repeat(var(--rows),clamp(42px,7.5vh,50px)) }
    .entry{ font-size:clamp(11px,3.15vw,14px) } button.entry{ padding:0 5px } .stamp, kbd{ display:none }
    .paper .entry{ flex-direction:column; align-items:flex-start; justify-content:center; gap:3px }
    .entry small{ font-size:11px } .mini,.cap,.index{ font-size:10px } .instrument{ padding:13px 10px }
    button{ padding:10px 11px } #board [data-do^=turn]{ min-width:74px } #note{ font-size:13px }
  }
  @media(max-height:540px) and (min-width:541px){
    header,footer{ padding:6px 15px; min-height:41px } main{ padding:10px 16px }
    h2{ font-size:25px } #hint{ margin:9px 0; font-size:13px } .instrument{ padding:7px }
    .nodes{ width:145px } #dial{ width:127px; margin-bottom:6px } .controls{ margin-top:8px }
    .progress,.pips{ margin:6px 0 } .paper,.copy{ grid-template-rows:28px repeat(var(--rows),32px); padding-bottom:8px }
  }
  :host(.touch) {
    --safe-x:max(6px,env(safe-area-inset-left),env(safe-area-inset-right));
    --safe-y:max(6px,env(safe-area-inset-top),env(safe-area-inset-bottom));
    --available:calc(100dvh - 2 * var(--safe-y));
    padding:var(--safe-y) var(--safe-x); grid-template-columns:minmax(0,1fr);
    -webkit-touch-callout:none; -webkit-user-select:none;
  }
  :host(.touch) article { max-height:var(--available); overscroll-behavior:contain }
  :host(.touch) kbd { display:none }
  :host(.touch) button,:host(.touch) #help,:host(.touch) #exit { min-height:44px }
  :host(.touch) #exit { padding:5px 9px; color:var(--text) }
  :host(.touch) header { padding-block:2px }
  :host(.touch) footer { padding-block:6px; min-height:58px }
  :host(.touch) .controls button.primary:only-child { min-width:60% }
  :host(.touch) .paper .entry { cursor:pointer }
  :host(.touch) .paper .entry:active { background:#d8d3c0 }
  :host(.touch) button.entry { min-height:0; margin-bottom:2px }
  :host(.touch) .record { gap:7px }
  :host(.touch) .paper,:host(.touch) .copy {
    grid-template-rows:36px repeat(var(--rows),clamp(46px,7.5dvh,52px)); padding-bottom:10px;
  }
  :host(.touch) .node { min-height:0 }
  :host(.touch) .scope { touch-action:manipulation }
  :host(.touch) .node.good:hover { background:var(--ice) }
  :host(.touch) button.primary:not(:disabled):active { background:#ffac80 }
  :host(.touch) .controls button:not(.primary):active { color:var(--ice); border-color:var(--ice) }
  @media (max-width:540px), (max-height:550px) {
    :host(.touch) header,:host(.touch) footer { padding-inline:12px }
    :host(.touch) #hint { font-size:14px; margin:9px 0 14px }
    :host(.touch) .controls { margin-top:10px; gap:6px }
    :host(.touch) .controls button { padding:9px 10px }
    :host(.touch) #board [data-do^=turn] { min-width:70px }
    :host(.touch) .instrument { padding:11px }
    :host(.touch) button.entry { padding:0 5px }
    :host(.touch) .paper,:host(.touch) .copy { padding-inline:5px }
    :host(.touch) .paper .entry { flex-direction:column; align-items:flex-start; justify-content:center; gap:2px }
    :host(.touch) .entry small { font-size:11px }
    :host(.touch) .entry { font-size:clamp(12px,3.5vw,15px) }
    :host(.touch) .stamp { display:none }
    :host(.touch) #note { font-size:13px }
    :host(.touch) .nodes { width:min(246px,100%,38dvh) }
    :host(.touch) #dial { width:min(241px,36dvh,90%) }
  }
  @media (max-height:670px) and (max-width:540px) {
    :host(.touch) main { padding:8px 10px }
    :host(.touch) h2 { font-size:22px }
    :host(.touch) .nodes { width:min(205px,100%,34dvh) }
    :host(.touch) footer { min-height:52px; padding-block:4px }
    :host(.touch) header { padding-block:0 }
    :host(.touch) #hint { font-size:13px; margin:7px 0 11px }
    :host(.touch) .progress { margin:6px 0 }
    :host(.touch) .instrument { padding:8px }
    :host(.touch) .pips { margin:8px auto }
    :host(.touch) .paper,:host(.touch) .copy { grid-template-rows:29px repeat(var(--rows),46px) }
  }
  /* The task and feedback remain visible beside the instrument on a
     rotated phone, including the last row and the action buttons. */
  @media (max-height:550px) and (min-width:480px) and (orientation:landscape) {
    :host(.touch) article {
      display:grid; width:min(920px,100%); grid-template-columns:minmax(155px,32%) minmax(0,1fr);
      grid-template-rows:auto auto auto 1fr auto; grid-template-areas:
        "head board" "task board" "steps board" "hint board" "note board";
      min-height:min(372px,var(--available)); align-items:start;
    }
    :host(.touch) main { display:contents }
    :host(.touch) header { grid-area:head; gap:6px; padding:0 5px 0 12px }
    :host(.touch) header .cap { font-size:10px; letter-spacing:.06em; gap:6px }
    :host(.touch) header .cap:before { display:none }
    :host(.touch) main>.row { grid-area:task; flex-direction:column-reverse; align-items:start; gap:6px; margin:9px 12px 0 }
    :host(.touch) h2 { font-size:clamp(21px,6.6dvh,28px); line-height:1.12 }
    :host(.touch) .index { font-size:11px }
    :host(.touch) .progress { grid-area:steps; margin:9px 12px 0 }
    :host(.touch) #hint { grid-area:hint; font-size:13px; margin:8px 12px; line-height:1.28 }
    :host(.touch) #board {
      grid-area:board; align-self:stretch; display:flex; flex-direction:column;
      justify-content:center; min-width:0; padding:7px 10px; border-left:1px solid var(--line);
    }
    :host(.touch) .paper,:host(.touch) .copy {
      grid-template-rows:26px repeat(var(--rows),clamp(38px,calc((var(--available) - 50px) / 6),51px));
      padding-bottom:6px; padding-inline:7px
    }
    :host(.touch) .entry { font-size:13px }
    :host(.touch) .instrument { padding:8px }
    :host(.touch) .nodes { width:clamp(144px,calc(var(--available) - 132px),248px) }
    :host(.touch) .pips { margin:6px auto 8px }
    :host(.touch) #dial { width:clamp(140px,calc(var(--available) - 117px),235px); margin:3px auto 8px }
    :host(.touch) .scope { height:clamp(90px,calc(var(--available) - 176px),195px); margin:9px 0 }
    :host(.touch) footer { grid-area:note; flex-wrap:wrap; gap:4px; min-height:62px; padding:6px 12px }
    :host(.touch) #note { flex:1 1 95px; font-size:12px }
    :host(.touch) #help { padding-inline:7px; min-height:40px }
  }
`;

export function puzzle(parent,type,title,onWin,onCancel) {
  const [label,count,instruction] = modes[type];
  const host = document.createElement('div');
  const touch=document.documentElement.classList.contains('touch-ui');
  host.classList.toggle('touch',touch);
  const root = host.attachShadow({mode:'open'});
  const controller = new AbortController(), timers = new Set();
  const previousFocus=document.activeElement;
  const level = Math.min(2, Math.max(plays.get(type)||0,
    /signed page|dispatch|binding|last deposit/i.test(title)?2:
    /camera cue|claim ticket|red case|tenant|Ara|signature/i.test(title)?1:0));
  const total = count + (type==='search'||type==='safe' ? level : Math.floor(level/2));
  root.innerHTML = `<style>${style}</style>
    <article role="dialog" aria-modal="true" aria-labelledby="heading" tabindex="-1">
      <header><div class="cap">${label}</div><button id="exit" data-do="exit">Leave<kbd>Esc</kbd></button></header>
      <main>
        <div class="row"><h2 id="heading"></h2><div class="index" id="count"></div></div>
        <div class="progress">${'<i></i>'.repeat(total)}</div>
        <p id="hint">${instruction}</p>
        <div id="board"></div>
      </main>
      <footer><div role="status" id="note"></div>
        <button id="help" data-do="assist" aria-pressed="false" hidden>Assist <kbd>H</kbd></button></footer>
    </article>`;
  const $=selector=>root.querySelector(selector);
  if(touch) $('#hint').textContent={
    search:'Compare the records. Tap the one row that differs.',
    trace:'Watch the orange pads. Tap them in the same order.',
    safe:'Turn the dial to 100%, then tap Set ring.',
    circuit:'Tap when the orange line is inside the striped band. Catch three pulses.'
  }[type];
  $('#heading').textContent=title;
  parent.replaceChildren(host);
  $('article').focus({preventScroll:true});
  let round=0, errors=0, assisted=false, busy=false, done=false, frame=0;
  let game, tabbing=false;
  function later(fn,ms) {
    const timer=setTimeout(()=>{ timers.delete(timer); if(!done)fn(); },ms);
    timers.add(timer);
    return timer;
  }
  function clear() {
    for(const timer of timers) clearTimeout(timer);
    timers.clear();
    cancelAnimationFrame(frame);
    game?.stop?.();
  }
  function finish(win) {
    if(done) return;
    done=true;
    clear();
    controller.abort();
    host.remove();
    if(previousFocus?.isConnected) previousFocus.focus({preventScroll:true});
    if(win) plays.set(type,(plays.get(type)||0)+1);
    (win?onWin:onCancel)();
  }
  function say(text,fail=false) {
    $('#note').textContent=text;
    $('#note').dataset.fail=fail;
  }
  function miss(text) {
    if(++errors>=2) $('#help').hidden=false;
    say(text,true);
  }
  function advance(message) {
    if (busy) return;
    clear();
    busy=true;
    root.querySelectorAll('.progress i')[round].className='on';
    round++;
    say(round===total?'Complete.':message);
    later(()=>round===total?finish(true):start(),520);
  }
  function start() {
    busy=false;
    $('#count').textContent=pad(round+1)+' / '+pad(total);
    root.querySelectorAll('.progress i').forEach((p,i)=>p.className=i<round?'on':i===round?'current':'');
    game={search,trace,safe,circuit}[type]({
      $, board:$('#board'), title, round, total, level, advance, miss, say, later, touch,
      assist:()=>assisted, animate:fn=>{frame=requestAnimationFrame(fn);}
    });
  }
  function help() {
    if (errors<2 || assisted || busy) return;
    assisted=true;
    $('#help').setAttribute('aria-pressed','true');
    $('#help').textContent='Assist on';
    game.help();
  }
  const listen=(target,event,fn)=>target.addEventListener(event,fn,{signal:controller.signal,capture:true});
  const panel=$('article');
  let tap=null;
  listen(root,'click',e=>{
    if(e.detail&&tap&&(tap.moved||Math.abs(tap.top-panel.scrollTop)>3))return;
    const action=e.target.closest('[data-do]')?.dataset.do;
    if(!action) return;
    if(action==='exit') { if(round!==total) finish(false); }
    else if(action==='assist') help();
    else if(!busy) game.click(action,e);
  });
  listen(window,'keydown',e=>{
    if(e.ctrlKey||e.altKey||e.metaKey)return;
    const key=e.key.toLowerCase();
    if(key==='tab') {
      tabbing=true;
      const tabs=[...root.querySelectorAll('button:not([hidden]):not([disabled])')];
      const i=tabs.indexOf(root.activeElement);
      tabs[(i+(e.shiftKey?-1:1)+tabs.length)%tabs.length]?.focus();
    } else if(key==='escape') {
      if(!e.repeat && round!==total) finish(false);
    } else if(key==='h') { if(!e.repeat) help(); }
    else if(!busy && !e.repeat) {
      if(tabbing && (key===' '||key==='enter') && root.activeElement?.matches('button')) root.activeElement.click();
      else game.key(key);
    }
    e.preventDefault();
    e.stopPropagation();
  });
  listen(window,'keyup',e=>game?.release?.(e.key.toLowerCase()));
  listen(window,'blur',()=>game?.stop?.());
  for(const event of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture']) {
    listen(root,event,e=>{
      if(event==='pointerdown'){
        tabbing=false;
        if(!e.isPrimary){if(tap)tap.moved=true;return;}
        tap=e.pointerType==='touch'?{x:e.clientX,y:e.clientY,top:panel.scrollTop}:null;
      }else if(tap&&(event==='pointercancel'||event==='pointermove'&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>9)){
        tap.moved=true;
      }
      if(!busy)game?.pointer?.(e);
    });
  }
  start();
  return ()=>finish(false);
}

// Records are fictional props. Each comparison is generated from a single
// original so there is exactly one changed line even on repeat visits.
function search({$,board,touch,title,round,total,level,advance,miss,say,assist}) {
  const final=round===total-1;
  const key=title.toLowerCase();
  const [file,field,mark,altered] =
    key.includes('receipt')?['Receipt','Paid at','FRI  15:00','FRI  15:40']:
    key.includes('showing')?['Viewing','Driver','HYEON','HYEUN']:
    key.includes('tenant')?['Register','Households','042','041']:
    key.includes('ara')?['Catalogue','Model','COUPÉ  04','COUPÉ  40']:
    key.includes('binding')?['Print job','Cover','RED  /  02','RED  /  20']:
    key.includes('deposit')?['Transfer','Amount','180,000,000','179,999,999']:
    ['Ledger','Entry','A-4402','A-4420'];
  const n=5+Math.min(1,level);
  const code=(size=4)=>range(size).map(()=>random(10)).join('');
  const stamp=()=>pad(8+random(13))+':'+pad(random(60));
  const rows=[
    ['File',choice(['YK','FR','SD','BN'])+'–'+code(4)],
    ['Unit',pad(1+random(20))+' / '+code(3)],
    ['Logged',stamp()+' / '+pad(1+random(24))],
    ['Series',code(3)+'–'+code(3)],
    ['Desk',choice(['E','W','N'])+code(2)+' / '+code(3)],
    ['Batch',code(2)+'–'+code(4)]
  ].slice(0,n);
  const wrong=random(n);
  if(final) rows[wrong]=[field,mark];
  const copy=rows.map(([,value])=>value);
  const chars=[...copy[wrong]], digits=chars.map((c,i)=>/\d/.test(c)?i:-1).filter(i=>i>=0);
  if(final) copy[wrong]=altered;
  else {
    const j=choice(digits);
    chars[j]=String((Number(chars[j])+1+random(9))%10);
    copy[wrong]=chars.join('');
  }
  board.innerHTML=`<div class="record" style="--rows:${n}">
    <div class="paper">
      <div class="row mini">${file} · ${pad(round+1)} <span class="stamp">Source</span></div>
      ${rows.map(([label,value],i)=>`<div class="entry" data-do="row${i}"><small>${i+1}. ${label}</small><span>${value}</span></div>`).join('')}
    </div>
    <div class="copy"><div class="row mini">File copy <span>▥</span></div>
      ${copy.map((v,i)=>button('row'+i,`<b>${i+1}</b><span>${v}</span>`,'entry')).join('')}
    </div>
  </div>`;
  const row=i=>$('button[data-do="row'+i+'"]');
  function help() {
    range(n).filter(i=>i!==wrong && !row(i).disabled).slice(0,-1).forEach(i=>row(i).disabled=true);
    say('Check the highlighted rows one digit or letter at a time.');
    board.querySelectorAll('button:not(:disabled)').forEach(el=>el.classList.add('hinted'));
  }
  function inspect(i) {
    const btn=row(i);
    if(!btn || btn.disabled) return;
    if(i===wrong) {
      btn.classList.add('good');
      btn.querySelector('span').textContent=rows[i][1];
      advance('Discrepancy marked. Next record…');
    } else {
      btn.disabled=true;
      btn.classList.add('wrong');
      miss('Those entries match. Try a different row.');
    }
  }
  if(assist()) help();
  else say(touch?'Tap either side of the changed row.':'Select the changed row or press 1–'+n+'.');
  return {click:a=>inspect(Number(a.slice(3))),key:k=>inspect(Number(k)-1),help};
}

function trace({$,board,touch,round,level,advance,miss,say,assist,later}) {
  const size=Math.min(7,4+round+Math.floor(level/2));
  const path=[random(9)];
  while(path.length<size) {
    const last=path.at(-1);
    const remaining=range(9).filter(i=>!path.includes(i));
    const adjacent=remaining.filter(i=>Math.abs(i%3-last%3)<=1&&Math.abs(Math.floor(i/3)-Math.floor(last/3))<=1);
    path.push(choice(adjacent.length?adjacent:remaining));
  }
  board.innerHTML=`<div class="instrument">
    <div id="phase" class="mini">Sequence · ${size} pads</div>
    ${pips(size)}
    <div class="nodes">${range(9).map(i=>button('node'+i,i+1,'node')).join('')}</div>
  </div><div class="controls">${button('replay','Show pattern <kbd>R</kbd>','primary')}</div>`;
  const nodes=[...board.querySelectorAll('.node')], dots=[...board.querySelectorAll('.pips i')];
  const replay=$('[data-do="replay"]');
  let cursor=0, phase='ready', generation=0;
  function reset() {
    nodes.forEach(n=>n.className='node');
    dots.forEach(d=>d.className='');
    cursor=0;
  }
  function help() {
    if (phase==='input') {
      nodes[path[cursor]].classList.add('hinted');
      say('Next pad · '+(path[cursor]+1));
    } else say('The next pad will be outlined during your turn.');
  }
  function show() {
    if(phase==='watch') return;
    generation++;
    reset();
    phase='watch';
    $('#phase').textContent='Watch the pattern';
    say('Watch the orange pads. Your turn follows the last flash.');
    replay.disabled=true;
    const beat=assist()?860:720-48*level;
    path.forEach((id,i)=>{
      later(()=>{
        nodes[id].classList.add('lit');
        dots[i].className='current';
        $('#phase').textContent='Watch  /  '+(i+1)+' of '+size;
      },220+i*beat);
      later(()=>nodes[id].classList.remove('lit'),220+i*beat+beat*.73);
    });
    later(()=>{
      reset();
      phase='input';
      $('#phase').textContent='Your turn';
      replay.disabled=false;
      replay.className='';
      replay.innerHTML='Replay <kbd>R</kbd>';
      say(touch?'Tap the pads in order. Replay as often as needed.':'Select the pads in order or use 1–9. Replay as often as needed.');
      if(assist()) help();
    },240+size*beat);
  }
  function select(i) {
    if(phase!=='input'||!nodes[i])return;
    if(i!==path[cursor]) {
      phase='reset';
      nodes[i].classList.add('wrong');
      miss('Different order. Try again or replay the pattern.');
      const run=generation;
      later(()=>{
        if(run!==generation)return;
        reset();
        phase='input';
        if(assist())help();
      },460);
      return;
    }
    nodes[i].className='node good';
    dots[cursor++].className='on';
    if(cursor===size)advance('Sequence matched.');
    else if(assist())help();
    else say(cursor+' of '+size+' matched.');
  }
  say('Show the pattern when ready. You can replay without a penalty.');
  return {
    click:a=>a==='replay'||phase==='ready'?show():select(Number(a.slice(4))),
    key:k=>k==='r'||((k===' '||k==='enter')&&phase==='ready')?show():select(Number(k)-1),
    help
  };
}

function safe({$,board,touch,round,level,advance,miss,say,assist,later}) {
  const ticks=60, turn=2*Math.PI;
  let pos=random(ticks), hold=0, drag=null, owner=null, lastKey='';
  const target=(pos+14+random(33))%ticks;
  const tolerance=()=>assist()?3:(level===0&&round<2?1:0);
  const delta=()=>((target-pos+90)%60)-30;
  board.innerHTML=`<div class="instrument">
    <div id="dial" aria-label="Drag to turn the dial">
      <svg viewBox="0 0 220 220" aria-hidden="true">
        <circle cx="110" cy="110" r="78" stroke="#080f15" stroke-width="12" fill="none"/>
        <circle cx="110" cy="110" r="74" stroke="#556168" stroke-width="1" fill="none"/>
        ${range(60).map(i=>`<g transform="rotate(${i*6} 110 110)">
          <path stroke="${i%5?'#85939a':'#e2e7df'}" stroke-width="${i%5?1:2.3}" d="M110 7V${i%5?15:23}"/>
          ${i%5?'':`<text x="110" y="36" font-family="monospace" text-anchor="middle" font-size="11" fill="#ccd6d7">${pad(i)}</text>`}
        </g>`).join('')}
      </svg>
      <div class="display"><div class="mini">Signal</div><div id="percent"></div></div>
    </div>
    <div class="meter">${'<i></i>'.repeat(24)}</div>
  </div><div class="controls">
    ${button('turnL','← Left')}${button('set','Set ring <kbd>Space</kbd>','primary')}${button('turnR','Right →')}
  </div>`;
  const meter=board.querySelectorAll('.meter i');
  const dial=$('#dial');
  function redraw() {
    const dist=Math.abs(delta());
    const pct=dist<=tolerance()?100:Math.round(100-96*dist/30);
    $('#percent').textContent=pct+'%';
    $('#dial svg').style.transform='rotate('+(pos*6)+'deg)';
    meter.forEach((m,i)=>m.className=i<Math.floor(pct*24/100)?'on':'');
    if(pct===100) say('Signal locked. Set the ring now.');
    else if(assist())say('Turn '+(delta()>0?'right →':'left ←')+' until the signal locks.');
    else say(touch?'Drag the dial, or hold Left or Right. Tap once to fine-tune.':'Drag the dial or hold ← / →. Tap for a single step.');
  }
  function stop() {
    clearTimeout(hold);
    hold=0;
    drag=null;
    owner=null;
    lastKey='';
  }
  function rotate(amount) {
    pos=(pos+amount+ticks)%ticks;
    redraw();
  }
  function start(dir,key) {
    stop();
    lastKey=key;
    const repeat=()=>{
      rotate(dir);
      if(Math.abs(delta())>tolerance()) hold=later(repeat,assist()?138:94);
    };
    rotate(dir);
    if(Math.abs(delta())>tolerance())hold=later(repeat,362);
  }
  function lock() {
    stop();
    if(Math.abs(delta())<=tolerance())advance('Ring aligned.');
    else miss('The signal is below 100%. Turn toward the stronger reading.');
  }
  function pointer(e) {
    const angle=()=>{
      const rect=dial.getBoundingClientRect();
      return Math.atan2(e.clientY-rect.top-rect.height*.5,e.clientX-rect.left-rect.width*.5);
    };
    if(e.type==='pointerdown') {
      if(e.button!==0||!e.isPrimary||owner!==null)return;
      const turner=e.target.closest('[data-do^=turn]');
      if(turner) {
        turner.setPointerCapture(e.pointerId);
        start(turner.dataset.do==='turnL'?-1:1,'pointer');
        owner=e.pointerId;
      } else if(dial.contains(e.target)) {
        stop();
        owner=e.pointerId;
        dial.setPointerCapture(e.pointerId);
        drag=angle();
      }
    } else if(e.pointerId!==owner)return;
    else if(e.type==='pointermove'&&drag!==null) {
      const d=angle()-drag;
      const steps=Math.round(Math.atan2(Math.sin(d),Math.cos(d))*ticks/turn);
      if(steps) { rotate(steps); drag+=steps*turn/ticks; }
    } else if(e.type==='pointerup'||e.type==='pointercancel'||e.type==='lostpointercapture')stop();
  }
  redraw();
  return {
    click:(a,e)=>{ if(a==='set')lock(); else if(!e.detail)rotate(a==='turnL'?-1:1); },
    key:k=>{
      if(k===' '||k==='enter')lock();
      else if(k==='arrowleft'||k==='arrowright')start(k==='arrowleft'?-1:1,k);
    },
    release:k=>{if(k===lastKey)stop();}, pointer, stop, help:redraw
  };
}

function circuit({$,board,touch,round,level,advance,miss,say,assist,animate}) {
  let cursor=.035, target=.32+Math.random()*.33, dir=1, hits=0, prior=0, ready=0, complete=false;
  const band=()=>assist()?.275:.186-.015*level-.011*round;
  const bars=range(104).map(i=>{
    const a=(.1+Math.random()*.84)*(.61+.39*Math.cos(i*.32));
    return `<path stroke="#668993" stroke-width="2.1" d="M${3+i*5} ${60-52*a}v${104*a}"/>`;
  }).join('');
  board.innerHTML=`<div class="instrument">
    <div class="row mini"><span>Channel ${pad(round+1)}</span><span id="readout"></span></div>
    <button class="scope" data-do="capture" aria-label="Capture a pulse">
      <svg viewBox="0 0 520 120" preserveAspectRatio="none" aria-hidden="true">${bars}
        <path stroke="#90b1b4" d="M0 60H520" opacity=".7"/>
      </svg><span id="zone"></span><span id="cursor"></span>
    </button>
    ${pips(3)}
    <div id="timing" class="mini">Catch the orange line</div>
  </div><div class="controls">${button('capture','Capture pulse <kbd>Space</kbd>','primary')}</div>`;
  const zone=$('#zone'), line=$('#cursor'), dots=board.querySelectorAll('.pips i');
  function show() {
    zone.style.left=(target-band()/2)*100+'%';
    zone.style.width=band()*100+'%';
    $('#readout').textContent=hits+' / 3 clean';
  }
  function tick(now) {
    const dt=clamp((now-(prior||now))*.001,0,.06);
    prior=now;
    const speed=assist()?.25:.412+.036*round+.035*level;
    cursor=clamp(cursor+dir*dt*speed,.012,.988);
    if(cursor>=.988||cursor<=.012)dir=-dir;
    line.style.left=(cursor*100)+'%';
    const inside=Math.abs(cursor-target)<=band()/2;
    $('#timing').textContent=inside?'Capture now':'Track the orange line';
    $('#timing').style.color=inside?'var(--ice)':'';
    if(!complete)animate(tick);
  }
  function capture() {
    const now=performance.now();
    if(now<ready||complete)return;
    ready=now+240;
    if(Math.abs(cursor-target)>band()/2) {
      miss('Outside the striped band. Wait for the next pass.');
      return;
    }
    dots[hits++].className='on';
    if(hits===3) {
      complete=true;
      show();
      advance('Channel clear.');
    } else {
      target=target<.5?.66+Math.random()*.164:.175+Math.random()*.165;
      say('Clean pulse. Follow the band to its new position.');
      show();
    }
  }
  say(touch?'Tap the monitor or Capture pulse when the line is in the band.':'Click the monitor or press Space inside the target.');
  show();
  animate(tick);
  return {click:capture,key:k=>{ if(k===' '||k==='enter')capture(); },
    help(){show();say('Wider target and slower sweep enabled.');} };
}
