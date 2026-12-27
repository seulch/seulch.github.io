// All markings and signal hardware share the block's existing material and draw.
// Road coordinates run forward along +Z. In Korea the curb lane is on the -X side.
import {roads,offset,dist,clamp,road} from './map.js';
import {dressRoad,granite} from './roadside.js';
import {roadLanes,signalFor} from './traffic.js';
import {approachMarks,busOnly,roadPlate} from './markings.js';

const {abs,min,max,round,ceil,cos,sin,PI}=Math;
const white='#a8b3b6',stripe='#95a3aa',yellow='#cca13e',blue='#308bc6';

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
    b.curb?.(r,(z+t)*.5,x+.131,.106,(t-z)*.5,y,h);
    b.quad([x+.237,.059,z],[x+.237,.059,t],[x+.237,h,t],[x+.237,y,z],'#a1a09e',tex.face);
    if((startCross&&z-start<3.56)||(endCross&&end-t<3.56)){
      b.quad([x+.38,.075,z],[x+.38,.075,t],[x+1.02,.075,t],[x+1.02,.075,z],'#ffffff',tex.warning);
    }else if(k%4===2){
      b.flat(x+.122,(z+t)/2,(y+h)*.5+.005,.126,.263,'#282924');
      b.flat(x+.122,(z+t)/2,(y+h)*.5+.008,.088,.187,'#eabf5e');
    }
  }
}

function signal(b,r,z,side,foot){
  const start=b.v.length;
  // Facing the inbound half only. A shared road-axis phase keeps facing
  // signals consistent across the two carriageways at large intersections.
  const x=side*(r.width*.5+.54),arm=min(6.34,r.width*.41+1.88);
  const lamp=x-side*(arm-1.28),phase=signalFor(r,-side).phase;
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
  post(.15,.168,.136,.65);post(.80,.136,.12,.19);
  post(.99,.12,.113,1.19);post(2.18,.113,.07,4.01);
  for(const y of [.33,.54])post(y,.169,.166,.094);
  for(const y of [.35,.57])b.face(x,z+side*.169,y,.184,.058,side,0,'#e4a329');
  b.box(x,1.34,z+side*.119,.235,.4,.074,'#536066','#91a5a4');
  b.face(x,z+side*.159,1.38,.185,.315,side,0,'#899497');
  for(let k=0;k<3;k++)b.face(x,z+side*.161,1.43+k*.035,.116,.018,side,0,dark);
  for(const y of [.77,1.2,5.63,5.94])b.box(x,y,z,.246,.07,.24,steel);
  const bracket=b.v.length;
  b.box(x-side*arm/2,5.91,z,arm,.131,.137,steel,'#91a0a1');
  b.box(x-side*.25,5.77,z,.54,.14,.155,'#425255');
  // Cinch straps, galvanised back plate and a shallow rolled visor on
  // each lens. Recessed LEDs share the traffic controller's phase.
  const sign=roadPlate(r.name);
  if(sign){
    const at=x-side*2.015;
    const width=min(2.73,arm-3.27);
    for(const d of [-.84,.84])b.box(at+d,5.26,z,.067,.66,.066,'#485358');
    b.box(at,5.14,z+side*.068,width,.63,.062,'#667574','#a4acaa');
    b.face(at,z+side*.102,5.153,width-.028,.604,side,0,'#ffffff',sign);
  }
  for(const d of [-.63,.63])b.box(lamp+d,5.64,z,.078,.29,.114,'#3e4a4b');
  b.box(lamp,5.04,z,1.88,.63,.262,dark,'#526065');
  b.face(lamp,z+side*.132,5.067,1.837,.588,side,0,'#556264');
  b.face(lamp,z+side*.135,5.08,1.81,.562,side,0,'#14191d');
  for(let k=0;k<4;k++){
    const u=lamp+side*(k-1.5)*.438;
    const color={isColor:true,r:-1,g:k,b:phase};
    b.face(u,z+side*.141,5.145,.43,.43,side,0,color,[0,0,2048,2048]);
    const lip=(a,d)=>[u+cos(a)*.191,5.36+sin(a)*.191,z+side*d];
    for(let j=0;j<6;j++){
      const a=j*PI/6,t=a+PI/6;
      b.quad(lip(a,.142),lip(t,.142),lip(t,.235+.113*sin(t)),lip(a,.235+.113*sin(a)),
        ['#182229','#2f3e42','#526065','#465256','#243239','#172124'][j]);
    }
  }
  b.signals?.push({foot,start,arm:bracket,bulb:b.v.length,end:b.v.length});
}

export function roadPaint(b,layout){
  const {piece:r,begin,finish,startCross,endCross,startSignal,endSignal}=layout;
  const {a,b:end,width:w,yaw,len,oneway,id}=r;
  const usable=len-begin-finish;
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
  const lo=begin+(startCross?5.26:0),hi=len-finish-(endCross?5.26:0);
  const leftLimit=w/2-.26,outer=-leftLimit;
  const {paired,sep0,sep1,left,bus,busWidth,count:lanes,lane}=roadLanes(r);
  if(paired&&Number.isFinite(sep0+sep1)&&min(sep0,sep1)>w+3.8){
    refuge(b,r,begin+(begin?.32:0),len-finish-(finish?.32:0),startCross,endCross);
  }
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

  // Keep lane count and paint phase across streaming-sector cuts.
  const source=roads[id],phase=dist(a,source.a);
  const directions=oneway?[1]:[1,-1];
  const limit=hi-lo;
  for(const d of directions){
    approachMarks(b,layout,roadLanes(r),d,lo,hi,phase,source.len);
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
      busOnly(b,x(z)+busWidth*.5,z);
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
    const pole=side===1?startSignal:endSignal;
    if(pole!=null)signal(b,r,pole,side,side===1?layout.startFoot:layout.endFoot);
  }
}
