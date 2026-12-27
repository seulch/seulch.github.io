import test from 'node:test';
import assert from 'node:assert/strict';
import {stock,alternateSign,retailFurniture,roomShell} from '../retail.js';

const overlaps=([x,y,w,h],[u,v,a,b])=>x<u+a&&x+w>u&&y<v+b&&y+h>v;
function valid([x,y,w,h]){
  assert.ok(x>=0&&y>=0&&w>0&&h>0&&x+w<=2048&&y+h<=2048);
}
test('display stock, other street vendors and alternate fascia artwork share disjoint atlas cells',()=>{
  const cells=Array.from({length:8},(_,i)=>stock(i));
  // The adjacent forecourt kiosks sample these same photos.
  for(const i of [0,1,3,4,5])assert.deepEqual(cells[i],[1027+i%2*512,1027+(i>>1)*256,506,250]);
  for(const tile of [0,1,2,4,5,12,13,14,15]){
    assert.equal(alternateSign(tile,10),undefined);
    cells.push(alternateSign(tile,13));
  }
  for(const [j,rect] of cells.entries()){
    valid(rect);
    for(const next of cells.slice(j+1))assert.equal(overlaps(rect,next),false);
  }
});

function fitout(profile,detail,hero,width=7.6,key=3){
  const H=hero?3.18:2.76,depth=hero?3.57:Math.min(2.64,(width-1.28)*.5);
  const left=-width/2,right=width/2,reach=hero?.094:depth+.094;
  const a0=left+reach,a1=right-reach,rw=a1-a0;
  const door=hero?.93:.74,w=Math.max(0,right-door-(hero?.24:1.59));
  const room={H,profile,hero,detail,key,depth,left,right,rw,a0,a1,rear:0,
    shelf:-door-w*.5-.027,cashier:door+w*.5+.027,width:w,cw:w,badge:[2,1722,252,76]};
  const walls=[],items=[];
  let target=walls;
  const mock={};
  for(const op of ['face','ledge','jamb','diagonal','glass']){
    mock[op]=(...args)=>target.push([op,...args]);
  }
  roomShell(mock,room);
  target=items;
  retailFurniture(mock,room);
  return {walls,items,room};
}

test('interior retail fixtures stay behind glass, below the ceiling and inside the building',()=>{
  for(const profile of [0,2,3,4,5,6,7,8,9])for(const width of [4.51,6.34,7.6,9.76]){
    for(const detail of [false,true]){
      const hero=profile===9||((profile===0||profile===5)&&width>7&&detail);
      if(profile===9&&width<7)continue;
      const {walls,items,room}=fitout(profile,detail,hero,width);
      for(const [op,...args] of [...walls,...items]){
        const [x,v,y,w,d]=args,diag=op==='diagonal';
        const tex=args[diag?7:6];
        if(tex)valid(tex);
        const xs=diag?[x,y]:op==='jamb'?[x]:[x-w/2,x+w/2];
        const zs=diag?[v,w]:op==='ledge'||op==='jamb'?[v-(op==='ledge'?d:w)/2,v+(op==='ledge'?d:w)/2]:[v];
        const ys=diag?[d,d+args[5]]:op==='ledge'?[y]:[y,y+d];
        if(!diag)assert.ok(w>0&&d>0);
        assert.ok(xs.every(u=>Math.abs(u)<=width/2+.001),[profile,op,...args].join(' '));
        assert.ok(zs.every(t=>t<=0&&t>=-room.depth-.02),[profile,op,...args].join(' '));
        assert.ok(ys.every(h=>h>0&&h<=room.H+.035),[profile,op,...args].join(' '));
      }
    }
  }
});

test('glass, stock and checkout occupy different depths and rebuild identically on sector reload',()=>{
  for(const profile of [0,5,8,9]){
    const first=fitout(profile,true,true);
    assert.deepEqual(first,fitout(profile,true,true));
    const depths=new Set(first.items.map(([,x,z])=>Math.round(z*10)));
    assert.ok(depths.size>=5);
    assert.ok(first.items.some(([op])=>op==='jamb'));
    assert.ok(first.items.some(([op])=>op==='ledge'));
  }
  assert.ok(fitout(5,true,true).items.some(([op])=>op==='glass'));
  assert.ok(fitout(0,true,true).items.length>fitout(0,false,false).items.length);
});
