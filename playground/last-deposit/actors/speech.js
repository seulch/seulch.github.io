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
  const frames=[];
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
  return {frames,duration:t,question:text.includes('?')};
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
