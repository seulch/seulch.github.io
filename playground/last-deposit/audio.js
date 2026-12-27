// Stereo soundscape, original score, engine and short responsive game effects.
import {makeImpactSounds,impactSound} from './crash-fx.js';
export class Soundscape{
  constructor(){
    this.ctx=new AudioContext();
    const ac=this.ctx;
    const volume=(to=ac.destination)=>{
      const v=ac.createGain();v.gain.value=0;v.connect(to);return v;
    };
    this.master=volume();this.master.gain.value=.72;
    this.engine=volume(this.master);this.alarm=volume(this.master);
    this.effects=volume(this.master);this.effects.gain.value=.8;
    this.bed=['drive','pursuit','city'].map(name=>{
      const sound=new Audio('./audio/'+name+'.mp3');sound.loop=true;sound.preload='auto';
      const gain=volume(this.master);ac.createMediaElementSource(sound).connect(gain);
      sound.play().catch(()=>{});return {sound,gain};
    });
    this.rotors=[1,1.013,2.02,3].map((ratio,i)=>{
      const osc=ac.createOscillator();osc.type=i?'triangle':'sawtooth';
      const filter=ac.createBiquadFilter();filter.frequency.value=225;
      osc.connect(filter);filter.connect(this.engine);osc.start();return {osc,ratio};
    });
    this.siren=ac.createOscillator();this.siren.connect(this.alarm);this.siren.start();
    this.hiss=ac.createBuffer(1,ac.sampleRate,ac.sampleRate);
    const out=this.hiss.getChannelData(0);for(let i=0;i<out.length;i++)out[i]=Math.random()*2-1;
    this.impacts=makeImpactSounds(ac);
  }
  resume(){this.ctx.resume();this.bed.forEach(b=>{if(b.sound.paused)b.sound.play().catch(()=>{});});}
  update(state,player,near,paused,inside,music,volume){
    const now=this.ctx.currentTime;
    const fade=(node,v,k=.12)=>node.gain.setTargetAtTime(v,now,k);
    fade(this.master,volume/100);
    const threat=state.heat>0;
    fade(this.bed[0].gain,music&&!threat?(paused?.55:.38):0,.8);
    fade(this.bed[1].gain,music&&threat?(paused?.24:.65):0,.5);
    fade(this.bed[2].gain,inside||paused?.5:3,.6);
    const rev=Math.abs(player.car?.speed||0);
    fade(this.engine,player.car&&!paused?.028+rev*.0008:0,.08);
    for(const {osc,ratio} of this.rotors)osc.frequency.setTargetAtTime((31+rev*1.4+(rev%11)*2.8)*ratio,now,.14);
    fade(this.alarm,threat&&near&&!paused?.025:0,.38);
    this.siren.frequency.setTargetAtTime(700+Math.sin(now*4.1)*240,now,.1);
  }
  fx(kind,severity,material,slide){
    if(kind==='crash')return impactSound(this,severity,material,slide);
    const c=this.ctx,t=c.currentTime;
    const recipes={
      pistol:[.26,1450,.71,130],smg:[.19,2300,.48,180],shotgun:[.48,840,.97,90],rifle:[.35,2250,.69,220],heavy:[.39,1000,.98,80],
      punch:[.16,430,.54,95],glass:[.43,5600,.58,1750],step:[.13,710,.12,170],
      switch:[.16,1300,.2,340],brake:[.44,2700,.18,1100],door:[.27,450,.56,65],reload:[.2,4200,.15,1800],
      click:[.06,570,.07,280,1],win:[.38,470,.07,820,1],alert:[.18,360,.08,215,1],horn:[.4,351,.09,341,1]
    };
    const [len,freq,level,end,pure]=recipes[kind]||recipes.click;
    const node=pure?c.createOscillator():c.createBufferSource(),filter=c.createBiquadFilter(),gain=c.createGain();
    if(!pure){node.buffer=this.hiss;filter.type='lowpass';filter.Q.value=1.6;}
    const f=pure?node.frequency:filter.frequency;
    f.setValueAtTime(freq,t);f.exponentialRampToValueAtTime(end,t+len);
    gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(level,t+.006);
    gain.gain.exponentialRampToValueAtTime(.0001,t+len);
    node.connect(filter);filter.connect(gain);gain.connect(this.effects);node.start();node.stop(t+len);
  }
}
