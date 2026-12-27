import test from 'node:test';
import assert from 'node:assert/strict';
import {performAt,phrase,continueTake} from '../actors/speech.js';
import {doorLook,doorReach} from '../actors/presence.js';
import {chapters} from '../story.js';

const opening=chapters[0].intro.map(([,line])=>phrase(line));
const read=(i,t,reduce=false)=>performAt(opening[i],t,i===3?'mina':'player',i===3?-1:i,i===1||i===3,reduce,{});

test('reactions differ between listening, questioning, bad news and offering to cover a fare',()=>{
  const call=read(0,1),answer=read(1,1.76),news=read(2,2.26),offer=read(3,.82);
  assert.equal(call.gesture,0);
  assert.ok(call.press>.5&&call.turn>.11);
  assert.ok(answer.gesture>.99&&answer.phone===1);
  assert.ok(news.strain>.99&&news.nod>.19&&news.tilt<-.5&&news.open<.19);
  assert.ok(offer.gesture>.9&&!offer.phone);
  assert.ok(read(2,.38).strain<news.strain);
  assert.equal(read(3,8).gesture,0);
  assert.ok(read(1,1.76,true).gesture<.25);
  assert.equal(read(1,1.76,true).open,answer.open);
});

test('rapid caption changes preserve the outgoing gesture then release it at all frame rates',()=>{
  for(const hz of [24,60,120]){
    const from=read(1,1.74);
    let previous=from.gesture;
    for(let i=0;i<hz;i++){
      const next=read(2,i/hz);
      continueTake(next,from,i/hz);
      if(!i)assert.equal(next.gesture,from.gesture);
      assert.ok(Number.isFinite(next.nod+next.lean+next.turn+next.gesture+next.open));
      assert.ok(previous-next.gesture<4/hz);
      previous=next.gesture;
    }
    assert.equal(previous,0);
  }
});

test('during a door pivot the wrist releases before the inner rail can pull it through the chest',()=>{
  // The inside pull measured 54 cm past Joon's centreline on the hero car.
  for(const side of [1,-1]){
    const h={x:-side*.54,y:-.11,z:.49};
    assert.equal(doorReach(h,side,.43),1);
    assert.ok(h.x*side>.13&&h.z>.29&&h.z<.40);
    const touch={x:side*.1,y:-.3,z:.44};
    assert.equal(doorReach(touch,side,.13),0);
    assert.ok(Math.abs(touch.x-side*.118)<.001);
    assert.ok(doorLook(.15,side).pitch>.3);
    assert.ok(doorLook(.51,side).yaw*side<-.2);
    for(const t of [0,1]){
      const k=doorLook(t,side);
      assert.ok(k.yaw===0&&k.pitch===0);
    }
  }
});

test('each side of the car follows a mirrored path through entry and exit',()=>{
  for(let i=0;i<=120;i++){
    const f=i/120;
    const a=doorLook(f,1),b=doorLook(f,-1);
    assert.ok(a.yaw===-b.yaw&&a.pitch===b.pitch);
    const p={x:.35,y:-.07,z:.25},q={...p,x:-p.x};
    doorReach(p,1,f);doorReach(q,-1,f);
    assert.ok(p.x===-q.x&&p.z===q.z&&p.y===q.y);
  }
});
