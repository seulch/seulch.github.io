import assert from 'node:assert/strict';
import test from 'node:test';
import {dimensions} from '../collision.js';
import {bumperProfile,endPress,parts,recoil,tornMount} from '../vehicles/crumple.js';

const car={...dimensions('hero'),axle:1.41,van:false};
const impact={x:0,z:car.L,depth:.406,span:1.25,slide:0};
const point=(p,k,mark=impact,spec=car)=>{
  const src=new Float32Array(p),dst=src.slice();
  endPress(mark,spec,src,dst,[k]);
  return dst.map((v,i)=>v-src[i]);
};

test('the hood folds above the radiator while the cabin, axles and far end stay clear',()=>{
  const {L,W,axle}=car;
  const hinge=[0,.75,L-.38];
  const sheet=point(hinge,parts.lid),fins=point(hinge,parts.core);
  assert.ok(sheet[1]>.18&&fins[1]<0);
  assert.ok(sheet[2]<-.2&&fins[2]<sheet[2]);
  assert.ok(point(hinge,parts.lid,{...impact,depth:.056})[1]<.002);
  assert.ok(Math.abs(point([W,.42,axle],parts.frame)[2])<.003);
  for(const p of [[0,.73,-L],[0,.67,0],[0,1.31,L-.6]]){
    assert.deepEqual([...point(p,parts.lid)],[0,0,0]);
  }
});

test('a corner impact spares the opposite light and keeps lettering on its bracket',()=>{
  const mark={...impact,x:.57,span:.76},z=car.L;
  const left=point([-.62,.61,z],parts.lamp,mark),right=point([.62,.61,z],parts.lamp,mark);
  assert.deepEqual([...left],[0,0,0]);
  assert.ok(right[1]<-.025&&right[2]<-.31);
  const a=point([.17,.42,z+.062],parts.plate,mark),b=point([.17,.42,z+.068],parts.plate,mark);
  assert.ok(Math.abs(a[2]-b[2])<1e-6);
  assert.ok(a[1]<point([-.17,.42,z+.062],parts.plate,mark)[1]);
});

test('front and rear crush toward the cabin across the fleet and have bounded recoil',()=>{
  for(const type of ['hero','sedan','taxi','van','tuner','police']){
    const spec={...dimensions(type),van:type==='van',axle:1.4};
    for(const sign of [-1,1]){
      const z=sign*spec.L;
      const [dx,dy,dz]=point([0,.4,z],parts.frame,{...impact,z},spec);
      assert.ok(Math.abs(dx)<.001&&Math.abs(dy)<.06);
      assert.ok(dz*sign<-.32&&dz*sign>-.457);
    }
  }
  assert.equal(recoil(-1),0);
  assert.ok(recoil(0)<0&&recoil(.09)>0);
  for(let i=0;i<70;i++)assert.ok(Math.abs(recoil(i/100))<=.72*Math.exp(-9*i/100)+1e-8);
  assert.equal(recoil(.69),0);
});

test('bumper profiles include triangle crossings, merge lenses and reset after a new hit',()=>{
  const result={},z=car.L;
  const panel=[-.74,.3,z-.19,.74,.3,z-.19,-.71,.58,z-.35];
  bumperProfile(result,car,panel,[0,1,2]);
  const {frontProfile:front,rearProfile:rear}=result;
  assert.equal(front.length,21);
  assert.ok(Math.abs(front[10]-(z-.19))<1e-6);
  assert.ok(Math.abs(front[0]-(z-.57))<1e-6);
  assert.ok(Math.abs(rear[10]-(z-.57))<1e-6);
  bumperProfile(result,car,[.64,.34,z+.02,0,.32,-z,.7,.33,z-.17],[],false);
  assert.ok(front[17]>z&&rear[10]>z-.001&&front[10]<z);
  bumperProfile(result,car,panel,[0,1,2]);
  assert.equal(result.frontProfile,front);
  assert.ok(front[17]<z&&rear[10]<z-.56);
});

test('only a severe normal load tears front mounts, using the same centre after reloading',()=>{
  const read=marks=>{
    let out;
    tornMount(marks,car.L,{set:(...a)=>out=a});
    return out;
  };
  const corner={...impact,x:-.534}, rear={...impact,z:-car.L}, weaker={...impact,x:.381,depth:.28};
  assert.equal(read([])[2],0);
  for(const d of [rear,{...impact,depth:.103},{...impact,slide:1},{...impact,x:car.W,z:1.37}]){
    assert.equal(read([d])[2],0);
  }
  const a=read([corner,rear,weaker]);
  assert.deepEqual(a,read(structuredClone([weaker,rear,corner])));
  assert.ok(a[0]<0&&a[1]===-1&&a[2]===1&&a[3]===corner.x);
  const opposed={...corner,x:-corner.x};
  assert.deepEqual(read([corner,opposed]),read([opposed,corner]));
});

test('the condenser stays recessed while a loose lower lip pivots about its outer mounts',()=>{
  const {L}=car;
  for(const dir of [1,-1]){
    const mark={...impact,x:dir*.061};
    const skin=point([dir*.096,.37,L],parts.apron,mark);
    const core=point([dir*.096,.37,L-.12],parts.radiator,mark);
    const loose=point([dir*.31,.167,L+.04],parts.splitter,mark);
    const pin=point([dir*.765,.167,L+.04],parts.splitter,mark);
    assert.ok(core[2]-.12<skin[2]-.046);
    assert.ok(loose[1]<pin[1]-.049);
    assert.ok(loose[2]<-.23&&pin[2]<0);
    const tap=point([dir*.31,.167,L+.04],parts.splitter,{...mark,depth:.041});
    assert.ok(Math.abs(tap[1])<.004);
  }
});

test('a released projector moves separately from its housing and leaves the opposite lamp untouched',()=>{
  const mark={...impact,x:.565,span:.74};
  const bowl=[.56,.641,car.L-.02];
  const shell=point(bowl,parts.lamp,mark);
  const loose=point(bowl,parts.bowl,mark);
  assert.ok(loose[1]<shell[1]-.018);
  assert.ok(loose[2]<shell[2]-.009);
  assert.deepEqual([...point([-.56,.641,car.L-.02],parts.bowl,mark)],[0,0,0]);
  const gentle={...mark,depth:.056};
  assert.deepEqual(point(bowl,parts.bowl,gentle),point(bowl,parts.lamp,gentle));
});
