import test from 'node:test';
import assert from 'node:assert/strict';
import {dimensions} from '../collision.js';
import {fleetStyle,fleetBody,fleetPlate,fleetPaint} from '../vehicles/fleet.js';

test('ambient coachwork never changes a story or restored vehicle',()=>{
  for(const type of ['hero','van','sedan','taxi','tuner','police']){
    for(const absent of [undefined,null,-1,NaN]){
      const style=fleetStyle(type,absent);
      assert.equal(style,'');
      assert.equal(fleetPaint(style,absent),undefined);
    }
    if(type==='hero'||type==='police')for(let i=0;i<40;i++)assert.equal(fleetStyle(type,i),'');
  }
});

test('the mixed fleet keeps the original body bounds and leaves room behind the rear bench',()=>{
  const seen=new Set();
  for(const type of ['van','sedan','taxi','tuner']){
    const base=dimensions(type);
    const styles=new Set(Array.from({length:8},(_,i)=>fleetStyle(type,i)));
    assert.ok(styles.has('')&&styles.size>1);
    for(const style of styles)if(style){
      const spec=fleetBody({...base,type},style);
      assert.equal(spec.type,type);
      assert.deepEqual([spec.L,spec.W,spec.roof],[base.L,base.W,base.roof]);
      if(spec.longRoof){
        assert.ok(-base.L<spec.rearBase&&spec.rearBase<spec.deck);
        assert.ok(spec.deck<spec.rearCrown&&spec.rearCrown<-1.2);
      }
      const [x,y,w,h]=fleetPlate(style);
      assert.ok(x>=0&&x+w<128&&y>40&&y+h<260);
      assert.ok(!seen.has(y));
      seen.add(y);
    }
  }
});

test('archived variants keep their exact finish without changing the checkpoint version',async()=>{
  const {fresh,validate,restore}=await import('../session.js');
  const legacy=fresh(true);
  assert.deepEqual(validate(legacy),legacy);
  assert.equal(legacy.version,1);
  for(const [type,style] of [['sedan','estate'],['tuner','hatch'],['taxi','cab'],['van','delivery']]){
    const s=fresh(true);
    s.car={...s.car,type,fleet:{style,color:0x644c74}};
    s.required={...legacy.car,type};
    const reloaded=await restore(new Blob([JSON.stringify(s)]));
    assert.deepEqual(reloaded.car,s.car);
    assert.equal(reloaded.required.fleet,undefined);
    // Acquiring the next vehicle must not inherit the previous trim.
    reloaded.car={...reloaded.required};
    assert.deepEqual(validate(reloaded).car,s.required);
  }
});

test('invalid or mismatched trim is rejected on both saved vehicle records',async()=>{
  const {fresh,validate}=await import('../session.js');
  const s=fresh();
  for(const key of ['car','required']){
    for(const fleet of [false,null,0,'estate',[],{}, {style:'cab',color:0},
      {style:'__proto__',color:1},{style:'estate',color:'green'},{style:'estate',color:0x1000000},
      {style:'estate',color:-1},{style:'estate',color:.5},{style:'estate',color:NaN},
      {style:'estate',color:0,extra:1}]){
      assert.throws(()=>validate({...s,[key]:{...s.car,type:'sedan',fleet}}),/checkpoint/);
    }
    for(const color of [0,0xffffff]){
      const fleet={style:'estate',color};
      assert.deepEqual(validate({...s,[key]:{...s.car,type:'sedan',fleet}})[key].fleet,fleet);
    }
  }
});
