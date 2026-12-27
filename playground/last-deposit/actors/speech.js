// Timed mouth poses for text-only scenes. Each consonant closure or vowel
// specifies jaw opening, lip rounding and how much upper tooth is exposed.
const phonemes={
  closed:[0,.08,0],rest:[.024,0,0],bite:[.14,-.14,.84],sibilant:[.18,-.56,.79],
  consonant:[.22,-.07,.33],vowel:[.69,-.08,.36],wide:[.86,-.17,.42],
  smile:[.43,-.72,.65],round:[.55,.79,.22],tight:[.27,.92,.08],breath:[.39,.15,.18]
};
const {sin,exp,max,min,abs}=Math;
const saturate=x=>min(1,max(0,x));
const ease=t=>t*t*(3-2*t);

export function phrase(text){
  const frames=[],pauses=[];
  let t=.16;
  const add=(key,duration,gain=1)=>{
    const [open,shape,teeth]=phonemes[key];
    frames.push({t:t+duration*.5,open:open*gain,shape,teeth});
    t+=duration;
  };
  add('rest',.072);
  // Group digraphs and adjacent vowels. Punctuation provides a real pause.
  let stress=0;
  for(const word of text.toLowerCase().match(/[a-z0-9’']+|[^\sa-z0-9’']/g)||[]){
    if(/^[^a-z0-9’']/.test(word)){
      if(/[,.!?…]/.test(word))pauses.push(t);
      add('rest',word===','?.145:/[.!?…]/.test(word)?.29:.073);continue;
    }
    const units=word.match(/ee|ea|ie|oo|ou|ow|oa|ai|ay|oi|ch|th|sh|ph|ng|[a-z0-9]/g)||[];
    let first=true;
    for(const [i,s] of units.entries()){
      const last=i===units.length-1;
      if(s==='e'&&last&&units.length>3)continue;
      const vowel=/^[aeiouy]/.test(s);
      if(!vowel&&!/[mbpfvwsz]/.test(s)&&i>0&&!last&&!/^[aeiou]/.test(units[i-1]))continue;
      const strength=(first?.99:.78)+.12*sin(++stress*1.73);
      if(/^[bmp]$/.test(s))add('closed',.091);
      else if(/^(ph|f|v)$/.test(s))add('bite',.077);
      else if(/^(th|ch|sh|s|z|j)$/.test(s))add('sibilant',.077);
      else if(/^(oo|u|w)$/.test(s))add('tight',.092,strength);
      else if(/^o/.test(s))add('round',.121,strength);
      else if(/^(ee|ea|i|ie|y)$/.test(s))add('smile',.105,strength);
      else if(vowel)add(/^(a|ai|ay)$/.test(s)?'wide':'vowel',.121,strength);
      else if(s==='h')add('breath',.068);
      else add('consonant',.058);
      if(vowel)first=false;
    }
    t+=.034;
  }
  add('closed',.135);add('rest',.19);
  return {frames,duration:t,question:text.includes('?'),pauses,variation:text.length%3,personal:/^(I[ ’]|My |We )/i.test(text)};
}

export function sayAt(line,time,out){
  const frames=line.frames;
  let i=0;
  while(i+1<frames.length&&frames[i+1].t<=time)i++;
  const a=frames[i],b=frames[min(i+1,frames.length-1)];
  const s=ease(saturate((time-a.t)/max(.001,b.t-a.t)));
  out.open=a.open+(b.open-a.open)*s;
  out.round=a.shape+(b.shape-a.shape)*s;
  out.teeth=a.teeth+(b.teeth-a.teeth)*s;
  out.emphasis=exp(-((time-.41)**2)/.058)*.6+
    (line.question?exp(-((time-line.duration+.53)**2)/.134):0);
  return out;
}

// A short downstroke, brief contact and slower recovery. Clock-driven so
// the full closure is maintained across 30, 60 and 120 Hz animation.
export function blinkAt(time,seed){
  const beat=time*.284+.093*sin(time*.89+seed)+.033*sin(time*1.87+seed*.78)+seed;
  const t=(beat-Math.round(beat))/.284;
  return 1-ease(saturate((abs(t)-.021)/(t<0?.077:.128)));
}

// Direction is expressed in actor space. Eye shifts happen first, followed
// by the chin and shoulders. A pause in the line gives the hands a place
// to settle even if the player waits on the same caption for a long time.
const rise=(t,a,b)=>ease(saturate((t-a)/(b-a)));
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));
const pulse=(t,at,width)=>exp(-(((t-at)/width)**2));

export function performAt(line,t,role,call,speaking,reduced,out){
  sayAt(line,t,out);
  const side=role==='player'?1:-1,scale=reduced?.2:1;
  const end=line.duration,accent=line.pauses[0]??end*.47;
  const first=call===0,answer=call===1,news=call===2;
  const pause=pulse(t,accent+.08,.235),ask=line.question?pulse(t,end-.46,.27):0;
  const beat=pulse(t,.46,.25),reply=hold(t,.18,.59,1.04,1.68);
  const settle=rise(t,end-.18,end+.46);
  const breath=sin(t*1.63+role.length+.47);
  let turn=0,dip=0,lean=0,hand=0,tilt=0,shift=0,brow=0,press=0;
  if(!speaking){
    out.open=out.round=out.teeth=out.emphasis=0;
    // The first voice is off screen. The next time it speaks, hearing
    // that the deposit never arrived takes a moment to register.
    const listen=hold(t,.21,.74,1.62,2.17);
    const shock=rise(t,.58,1.03),sink=rise(t,1.25,2.31);
    turn=first?.17*listen-.15*rise(t,2.18,2.74):news?-.19*sink:.097*listen;
    dip=news?-.111*shock+.361*sink:.123*listen+.071*pause;
    shift=first?.47*listen-.42*rise(t,1.99,2.37):news?-.38*rise(t,1.12,1.49):-.33*listen;
    lean=news?-.104*shock+.14*sink:.048*listen;
    press=news?shock:.61*listen;
    brow=news?.58*shock-.83*sink:-.18+.22*listen;
    tilt=news?.15*shock-.91*rise(t,1.15,1.66):-.34*listen;
    out.open=news?.16*hold(t,.68,1.13,2.3,2.74):.032*listen;
  }else{
    const cue=answer?1.07:role==='mina'?.16:.28+.17*line.variation;
    const lift=hold(t,cue,cue+.51,cue+.84,cue+1.43);
    const shake=answer?sin((t-.06)*9.1)*hold(t,.05,.28,.85,1.52):0;
    const glance=hold(t,accent-.31,accent+.02,accent+.22,accent+.55);
    turn=side*(.123*shake+.077*reply-.139*glance-.045*settle);
    dip=.126*pause-.084*beat-.121*ask+.042*settle;
    lean=.064*reply+.044*ask-.033*settle;
    shift=side*(.27-.69*glance+.16*beat);
    brow=.56*beat+.43*ask-.37*pause-.09+.08*shake;
    tilt=-.18*pause+.19*ask;
    press=answer?.79*reply:0;
    hand=(answer||line.question||line.personal||(role!=='mina'&&line.variation===1))?lift:0;
  }
  const emphasis=speaking?out.emphasis:0;
  out.nod=(dip-.042*emphasis+.015*breath)*scale;
  out.turn=turn*scale;
  out.lean=(lean+.009*breath)*scale;
  out.gesture=hand*scale;
  out.press=press*scale;
  out.focus=shift*scale;
  out.tilt=tilt*scale;
  out.brow=brow;
  out.tension=(news?.54:call>=0?.38:.19)+.21*press;
  out.blink=news?hold(t,1.19,1.27,1.325,1.48):
    call>=0?0:hold(t,accent+.005,accent+.069,accent+.102,accent+.214);
  out.strain=news?rise(t,.97,2.24):answer?.44*reply:.11*pause;
  out.asymmetry=side*(speaking?.63*beat-.34*pause:.26*press);
  out.phone=call>=0?1:0;
  return out;
}

// A cut to a different speaker can change the pose outright. Across a
// continuous take the previous pose survives a caption advance, including
// the case where the user advances while the open hand is still raised.
const channels=['nod','turn','lean','gesture','press','focus','tilt','brow','strain','asymmetry','tension','open','round','teeth'];
export function continueTake(out,from,t){
  if(!from||t>=.38)return;
  for(const key of channels){
    const length=key==='gesture'?.38:['open','round','teeth'].includes(key)?.09:.27;
    out[key]=from[key]+(out[key]-from[key])*rise(t,0,length);
  }
}
