import test from 'node:test';
import assert from 'node:assert/strict';
import {phrase,sayAt,blinkAt} from '../actors/speech.js';
import {chapters,endings} from '../story.js';

test('crew dialogue starts at rest and closes at the end of every line',()=>{
  const scenes=chapters.flatMap(c=>[c.intro,...c.steps.map(q=>q.lines),c.outro]).concat(Object.values(endings));
  const out={};
  for(const lines of scenes)for(const [,text] of lines||[]){
    const clip=phrase(text);
    assert.equal(clip.question,text.includes('?'));
    assert.ok(clip.duration>0&&sayAt(clip,0,out).open<.03);
    assert.ok(clip.frames.every((f,i)=>f.open>=0&&f.open<=1&&(!i||clip.frames[i-1].t<f.t)));
    const rest=sayAt(clip,clip.duration+1,out);
    assert.ok(rest.open<.03&&rest.round===0&&rest.teeth===0);
  }
});

test('vowels, consonants and punctuation yield distinct mouth movements',()=>{
  const m=phrase('Mom?'),u=phrase('You.'),long=phrase('Mom, are you there?');
  assert.ok(long.duration>u.duration);
  assert.ok(m.frames.some(f=>f.open===0)&&m.frames.some(f=>f.open>.39));
  assert.ok(u.frames.some(f=>f.shape>.72));
  const pulse=sayAt(m,m.duration-.53,{});
  assert.ok(pulse.emphasis>.9);
});

test('blink timing is independent of the display refresh rate and actor phase',()=>{
  for(const hz of [30,60,120]){
    let blinkA=0,blinkB=0,onlyOne=0;
    for(let i=1;i<15*hz;i++){
      const a=blinkAt(i/hz,.18),b=blinkAt(i/hz,.62);
      assert.ok(a>=0&&a<=1&&b>=0&&b<=1);
      if(a===1)blinkA++;
      if(b===1)blinkB++;
      if((a>.6)!==(b>.6))onlyOne++;
    }
    assert.ok(blinkA&&blinkB&&onlyOne>hz*.25);
  }
});
