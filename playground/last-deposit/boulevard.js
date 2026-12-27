// All markings and signal hardware share the block's existing material and draw.
// Road coordinates run forward along +Z. In Korea the curb lane is on the -X side.
import {roads,offset,dist,clamp,road} from './map.js';
import {dressRoad,granite} from './roadside.js';

const {abs,min,max,round,ceil,cos,sin,PI}=Math;
const white='#a8b3b6',stripe='#95a3aa',yellow='#cca13e',blue='#308bc6';
const corridors=new Map();
for(const r of roads){
  if(!r.oneway||r.width<9||!r.name)continue;
  if(!corridors.has(r.name))corridors.set(r.name,[]);
  corridors.get(r.name).push(r);
}

// Measure the opposite centerline along the local road normal. OSM ways are
// split at different points on each side so the two ends can differ in width.
function separation(r,z){
  const p=offset(r.a,r.yaw,z),s=sin(r.yaw),c=cos(r.yaw);
  let nearest=Infinity,score=Infinity;
  for(const q of corridors.get(r.name)||[]){
    const dot=cos(q.yaw-r.yaw);
    if(dot>-.935)continue;
    const dx=q.a.x-p.x,dz=q.a.z-p.z;
    const t=-(dx*s+dz*c)/dot;
    const overrun=max(-t,t-q.len,0);
    if(overrun>13)continue;
    const x=dx*c-dz*s+t*sin(q.yaw-r.yaw);
    if(x<3||x>32||x+overrun*2>score)continue;
    score=x+overrun*2;nearest=x;
  }
  return nearest;
}

function gap(r,node){
  if(node.links.length<3)return 0;
  let width=0;
  for(const q of node.links){
    // A narrow turning pocket branches out of the through lane. It is not
    // a street crossing and does not need a second zebra on the main road.
    if(q.id===r.id||r.oneway&&q.oneway&&q.width<6.8&&!q.name)continue;
    const crossing=abs(sin(q.yaw-r.yaw));
    if(crossing>.38)width=max(width,q.width*.5/max(.8,crossing));
  }
  return width?width+.54:0;
}

// A white head with shoulders and a bent shaft on turn lanes. Lateral
// coordinates are relative to the driver, including for oncoming traffic.
function arrow(b,x,z,dir,turn){
  const at=(u,v)=>[x+u*dir,.027,z+v*dir];
  const quad=(a,c,d,e)=>b.quad(at(...a),at(...c),at(...d),at(...e),white);
  const line=(u,v,w,l)=>b.flat(x+u*dir,z+v*dir,.027,w,l,white);
  if(turn){
    const t=turn;
    line(0,-.68,.22,2.65);
    quad([-.11,.645],[.11,.645],[.11+t*.26,1.01],[-.11+t*.26,1.01]);
    line(t*.41,.91,.30,.22);
    quad([t*.56,.24],[t*1.16,.92],[t*.56,1.59],[t*.56,.24]);
  }else{
    line(0,-.71,.22,2.78);
    quad([-.6,.41],[0,2.08],[.6,.41],[0,.68]);
  }
}

// 버스, elongated to read from a shallow driving angle, with the first
// syllable at the far end of the stencil.
function busStencil(b,x,z){
  const bar=(u,v,w,h)=>b.flat(x-u,z+v,.029,w,h,white);
  for(const x of [-.75,.03])bar(x,1.38,.145,2.12);
  for(const v of [.40,1.38])bar(-.36,v,.68,.16);
  bar(.68,1.35,.15,2.53);bar(.41,1.31,.45,.165);
  bar(0,-2.28,1.92,.17);
  for(const s of [-1,1]){
    b.quad([x,.029,z-.26],[x+s*.84,.029,z-1.6],[x+s*.65,.029,z-1.63],[x,.029,z-.62],white);
  }
}

// The baked street already contains a paved strip on broad medians. Give
// this edge a dropped granite lip and warning tiles, with breaks at crossings.
// Nothing stands in the traffic lane or changes the navigation mesh.
function refuge(b,r,start,end,startCross,endCross){
  const x=r.width/2,L=end-start;
  if(L<4)return;
  const n=ceil(L/1.88),length=L/n;
  const height=z=>.068+.052*clamp(min(startCross?z-start-3.84:1,endCross?end-z-3.84:1)/.9,0,1);
  for(let k=0;k<n;k++){
    const z=start+k*length,t=z+length;
    if(road(offset(r.a,r.yaw,(z+t)/2,x+.3),roads[r.id]))continue;
    const tex=granite[k%2],y=height(z),h=height(t);
    const strip=(l,u,a,v,cell)=>b.quad([x+l,y+a,z],[x+l,h+a,t],[x+u,h+v,t],[x+u,y+v,z],'#ffffff',cell);
    b.quad([x,.01,z],[x,.01,t],[x,h-.014,t],[x,y-.014,z],'#ffffff',tex.face);
    strip(0,.025,-.014,0,tex.cap);strip(.025,.237,0,0,tex.cap);
    b.quad([x+.237,.059,z],[x+.237,.059,t],[x+.237,h,t],[x+.237,y,z],'#a1a09e',tex.face);
    if((startCross&&z-start<3.56)||(endCross&&end-t<3.56)){
      b.quad([x+.38,.075,z],[x+.38,.075,t],[x+1.02,.075,t],[x+1.02,.075,z],'#ffffff',tex.warning);
    }else if(k%4===2){
      b.flat(x+.122,(z+t)/2,(y+h)*.5+.005,.126,.263,'#282924');
      b.flat(x+.122,(z+t)/2,(y+h)*.5+.008,.088,.187,'#eabf5e');
    }
  }
}

function signal(b,r,z,side){
  // Facing the inbound half only. A shared road-axis phase keeps facing
  // signals consistent across the two carriageways at large intersections.
  const x=side*(r.width*.5+.54),arm=min(6.34,r.width*.41+1.88);
  const lamp=x-side*(arm-1.28),green=abs(sin(r.yaw))>.69;
  const steel='#596769',dark='#172326';
  const post=(y,lo,hi,h)=>{
    const point=(a,y,r)=>[x+sin(a)*r,y,z+cos(a)*r];
    for(let i=0;i<8;i++){
      const a=i*PI/4,d=a+PI/4;
      b.quad(point(a,y,lo),point(d,y,lo),point(d,y+h,hi),point(a,y+h,hi),
        ['#637174','#576366','#485657','#394244','#394346','#465255','#667374','#839092'][i]);
    }
  };
  b.box(x,.066,z,.405,.095,.4,'#394044');
  post(.15,.168,.136,.65);post(.80,.119,.07,5.39);
  for(const y of [.77,1.2,5.63,5.94])b.box(x,y,z,.246,.07,.24,steel);
  b.box(x-side*arm/2,5.91,z,arm,.131,.137,steel,'#91a0a1');
  b.box(x-side*.25,5.77,z,.54,.14,.155,'#425255');
  for(const d of [-.63,.63])b.box(lamp+d,5.64,z,.078,.29,.114,'#3e4a4b');
  b.box(lamp,5.04,z,1.88,.63,.282,dark,'#3d494c');
  b.face(lamp,z+side*.145,5.074,1.806,.564,1,0,'#0e1417');
  for(let k=0;k<4;k++){
    const u=lamp+side*(k-1.5)*.438;
    const on=k===(green?3:0);
    const color=on?(green?'#3bffd4':'#ff4735'):'#23302f';
    const lens=a=>[u+cos(a)*.164,5.36+sin(a)*.164,z+side*.152];
    for(let j=0;j<10;j+=2)b.quad(lens(j*PI/5),lens((j+1)*PI/5),lens((j+2)*PI/5),[u,5.36,z+side*.152],color);
    // Shallow sun hood, leaving the lit lens legible close to the stop line.
    b.flat(u,z+side*.237,5.557,.372,.191,'#344244');
    b.face(u,z+side*.33,5.524,.373,.042,1,0,dark);
  }
}

export function roadPaint(b,r){
  const {a,b:end,width:w,yaw,len,oneway,id}=r;
  const begin=gap(r,a),finish=gap(r,end),usable=len-begin-finish;
  if(usable<1)return;
  b.origin(a,yaw);dressRoad(b,r,begin,finish);
  const slip=w<6.8&&r.kind==='primary'&&oneway;
  if(w<6.8&&!slip)return;
  // Clip at merges even when the OSM node is dozens of metres away from
  // the physical split. Narrow slip lanes only receive the exposed rim.
  const rim=(side,color)=>{
    const x=(w*.5-.26)*side;
    const mark=(from,to)=>{
      if(to-from>.18)b.flat(x,(from+to)*.5,.026,.12,to-from,color);
    };
    if(!oneway||w<9&&!slip)return mark(begin,len-finish);
    const n=ceil(usable/(slip?.61:1.27));
    let from=begin;
    for(let i=0;i<n;i++){
      const z=begin+i*usable/n;
      const probe=slip?x:side*(w*.5+.075);
      if(!road(offset(a,yaw,z+usable/n*.5,probe),roads[id]))continue;
      mark(from,z);from=z+usable/n;
    }
    mark(from,len-finish);
  };
  rim(-1,'#c69e52');
  if(slip)return rim(1,'#a7aca7');
  const startCross=begin>=3.8&&w>=7&&usable>=11;
  const endCross=finish>=3.8&&w>=7&&usable>=19;
  const lo=begin+(startCross?5.26:0),hi=len-finish-(endCross?5.26:0);
  const leftLimit=w/2-.26,outer=-leftLimit;
  const paired=oneway&&w>=9&&corridors.has(r.name);
  const sep0=paired?separation(r,0):Infinity,sep1=paired?separation(r,len):Infinity;
  if(paired&&Number.isFinite(sep0+sep1)&&min(sep0,sep1)>w+3.8){
    refuge(b,r,begin+(begin?.32:0),len-finish-(finish?.32:0),startCross,endCross);
  }
  const bus=paired&&r.name==='강남대로'&&w>=13;
  const setback=bus?1.23:.54;
  const inner=d=>min(leftLimit,max(.75,d*.5-setback));
  const u=inner(sep0),v=inner(sep1);
  const left=z=>u+(v-u)*z/len;
  const mid=left(len*.5);
  const line=(a,c,z,t,width,color,y=.026)=>{
    if(t<=z)return;
    const d=width/2;
    b.quad([a-d,y,z],[a+d,y,z],[c+d,y,t],[c-d,y,t],color);
  };
  line(left(begin),left(len-finish),begin,len-finish,.138,oneway?yellow:'#c69e52');
  if(oneway){
    // A shallow hatched safety strip is traversable, including where the
    // original road envelopes overlap. No extra solids or lateral AI shifts.
    const hatch=clamp(min(sep0,sep1)*.5-mid-.1,0,1.08);
    if(paired&&hatch>.45&&min(sep0,sep1)<w+2.6){
      line(left(lo)+hatch,left(hi)+hatch,lo,hi,.114,yellow);
      for(let z=lo+1;z<hi-1.3;z+=3.22){
        const x=left(z);
        b.quad([x,.025,z],[x,.025,z+.21],[x+hatch,.025,z+1.27],[x+hatch,.025,z+1.06],yellow);
      }
    }else line(left(lo)-.205,left(hi)-.205,lo,hi,.096,yellow);
  }else if(w>7.5){
    for(const side of [-1,1])line(side*.122,side*.122,lo,hi,.106,yellow);
  }

  const busWidth=bus?3.53:0;
  // Keep lane count and paint phase across streaming-sector cuts.
  const source=roads[id],phase=dist(a,source.a);
  const laneEdge=paired&&source!==r?inner(separation(source,source.len*.5)):mid;
  const lanes=oneway?max(1,round((laneEdge-outer-busWidth)/3.48)):max(1,round(leftLimit/3.43));
  const lane=(n,z)=>outer+(oneway?left(z)-outer-busWidth:-outer)*n/lanes;
  const directions=oneway?[1]:[1,-1];
  const limit=hi-lo;
  for(const d of directions){
    const stop=d===1?endCross:startCross;
    for(let k=1;k<lanes;k++){
      const x=z=>d*lane(k,z),turn=stop&&limit>18;
      const from=d<0&&turn?lo+9.8:lo,to=d>0&&turn?hi-9.8:hi;
      const cycle=w>=10?8.25:6.7;
      for(let z=Math.floor((phase+from)/cycle)*cycle-phase;z<to;z+=cycle){
        const first=max(from,z),last=min(to,z+cycle*.465);
        line(x(first),x(last),first,last,.126,stripe);
      }
      if(turn){
        const z=d>0?to:lo,t=d>0?hi:from;
        line(x(z),x(t),z,t,.134,white);
      }
    }
    if(lanes<2||limit<15)continue;
    // Only at an approach or on a long uninterrupted block, never over a crossing.
    const z=stop?(d>0?hi-6.3:lo+6.3):(lo+hi)/2;
    if(!stop&&(limit<49||d<0))continue;
    const node=d>0?end:a;
    for(let k=0;k<lanes;k++){
      let turn=0;
      if(stop&&lanes>=3&&(k===0||k===lanes-1)){
        const side=k===0?-1:1;
        if(node.links.some(q=>q.id!==id&&(!q.oneway||q.a===node)&&
          sin(q.yaw-yaw)*side*d*(q.a===node?1:-1)>.78))turn=side;
      }
      arrow(b,d*lane(k+.5,z),z,d,turn);
    }
  }
  if(bus){
    const x=z=>left(z)-busWidth;
    line(x(lo),x(hi),lo,hi,.203,blue);
    if(limit>19){
      // Worn red antiskid surfacing only on the final approach to the stop bar.
      const z=endCross?hi-9:(lo+hi)*.5;
      if(endCross){
        const a=max(lo,hi-17.4),c=hi-.26;
        line(x(a)+busWidth*.5,x(c)+busWidth*.5,a,c,busWidth-.38,'#713c38',.018);
      }
      busStencil(b,x(z)+busWidth*.5,z);
    }
  }
  for(const side of [1,-1]){
    if(!(side===1?startCross:endCross))continue;
    const z=side===1?begin+2.26:len-finish-2.26;
    const extent=left(z)-outer-.37,n=max(2,round(extent/.98));
    for(let k=0;k<n;k++)b.flat(outer+.185+extent*(k+.5)/n,z,.026,extent*.49/n,3.45,white);
    if(oneway&&side>0)continue;
    const stop=z+side*2.7;
    const edge=oneway?left(stop):0;
    const mid=oneway?(outer+edge)/2:side*(leftLimit/2+.035);
    b.flat(mid,stop,.027,edge-outer-.22,.346,'#b8c1be');
    if(w>9)signal(b,r,z,side);
  }
}
