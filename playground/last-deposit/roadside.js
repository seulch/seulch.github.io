// Street furniture is generated in each road's own coordinate frame.
// All opaque pieces are baked into the same mesh as the block.
import * as T from 'three';
import {edgeCell} from './street-edges.js';
import {offset,inside,road,dist,places,rng,streetSamples,stationStairs as stairs} from './map.js';
const {sin,cos,PI,floor}=Math;
const TAU=PI*2;
function touchesStairs(p,extent){
  const dx=p.x-stairs.x,dz=p.z-stairs.z;
  if(Math.abs(dx)+Math.abs(dz)>9)return false;
  const c=stairs.c,s=stairs.sn;
  return Math.abs(c*dx-s*dz)<stairs.w*.5+.07+extent&&Math.abs(s*dx+c*dz)<stairs.l*.5+.055+extent;
}
const dark='#1e2425',iron='#535e61',lit='#a9b0ae';
function barrel(b,x,z,y,lo,hi,h,c,n=8,cap=hi>.12){
  for(let j=0;j<n;j++){
    const a=j*TAU/n,d=a+TAU/n;
    const point=(a,y,r)=>[x+sin(a)*r,y,z+cos(a)*r];
    b.quad(point(a,y,lo),point(d,y,lo),point(d,y+h,hi),point(a,y+h,hi),new T.Color(c).multiplyScalar(.69+.26*cos(a-.82)));
    if(cap)b.quad(point(a,y+h,hi),point(d,y+h,hi),[x,y+h,z],[x,y+h,z],c);
  }
}
// The block renderer reuses the normal city batch. UVs beyond the facade
// sheet identify the road atlas, including the cutouts around the castings.
export const granite=[0,1024].map(x=>({
  cap:edgeCell(x,0,1024,128),face:edgeCell(x,128,1024,80),
  gutter:edgeCell(x,208,1024,176),back:edgeCell(x,384,1024,128),
  guide:edgeCell(x,1024,1024,170),warning:edgeCell(x,1195,1024,341),
  patch:edgeCell(x*.5,1536,512,512)
}));
const grates=[edgeCell(1024,512,512,290),edgeCell(1536,512,512,290)];
const access=edgeCell(1024,802,1024,222);
const lids=[edgeCell(0,512,512,512,1),edgeCell(512,512,512,512,1)];
const stones=['#f7f6f4','#ebe9e4','#dedfdc','#efece8','#efefed'];
const plain='#ffffff';
const shortGuide=edgeCell(0,1024,342,170);
const poleSites=new Map();
for(const p of streetSamples){
  const id=p.edge.id;
  if(!poleSites.has(id))poleSites.set(id,[]);
  poleSites.get(id).push(p);
}

function drain(b,x,z,side){
  // A shallow recessed tray, a stepped iron lip, and raised cross braces
  // above the cut slots. The curb stripe passes underneath the casting.
  const center=x-side*.252,w=.456,d=.808;
  // Bevel down to the pavement so the frame never appears to hover.
  const rim=(s,t,lip)=>[center+s*(w*.5+lip),lip ? .016 : .037,z+t*(d*.5+lip)];
  for(const s of [-1,1]){
    b.quad(rim(s,-1,0),rim(s,1,0),rim(s,1,.019),rim(s,-1,.019),'#34342f',granite[1].face);
    b.quad(rim(-1,s,0),rim(1,s,0),rim(1,s,.019),rim(-1,s,.019),'#393a37',granite[1].face);
  }
  b.quad([center+w/2,.037,z-d/2],[center+w/2,.037,z+d/2],
    [center-w/2,.037,z+d/2],[center-w/2,.037,z-d/2],plain,grates[floor(z)&1]);
  for(const sign of [-1,1]){
    b.flat(center+sign*.065,z,.042,.011,d-.082,'#676864');
  }
}

function roadWorks(b,width,lo,span,rnd){
  if(span<21)return;
  const count=Math.max(2,Math.round(width/3.26));
  const x=((.5+floor(rnd()*count))/count-.5)*width;
  const z=lo+span*(.34+rnd()*.31);
  const repaired=rnd()<.56,casting=rnd()<.69;
  if(repaired){
    const reach=.75+rnd()*.94,depth=.44+rnd()*.21;
    b.quad([x-depth,.013,z-reach],[x-depth,.013,z+reach],
      [x+depth,.013,z+reach],[x+depth,.013,z-reach],plain,granite[rnd()<.5?0:1].patch);
  }
  if(casting){
    const radius=.362,angle=rnd()*PI;
    const pt=(u,v)=>[x+radius*(cos(angle)*u+sin(angle)*v),.022,z+radius*(cos(angle)*v-sin(angle)*u)];
    b.quad(pt(-1,1),pt(1,1),pt(1,-1),pt(-1,-1),plain,lids[rnd()<.73?0:1]);
  }
}

export function dressRoad(b,r,begin,finish){
  const {width:w,len,oneway,id}=r;
  const lo=begin?begin+.31:0,hi=finish?len-finish-.31:len,span=hi-lo;
  if(span<1.5)return;
  // Deterministic even for long boulevards split across streaming sectors.
  const rnd=rng(13+id*1998+Math.round(27*r.a.x+17*r.a.z));
  const marks=[];
  if(w>=7&&len-begin-finish>=11){
    if(begin>=3.8)marks.push(begin+2.26);
    if(finish>=3.8&&len-begin-finish>=19)marks.push(len-finish-2.26);
  }
  // Match the dropped curbs to the exact extent of the painted zebra, then
  // slope each end up to the adjacent full-height granite block.
  const breaks=[lo,hi];
  for(const z of marks)for(const d of [-2.5,-1.8,0,1.8,2.5]){
    const t=z+d;
    if(t>lo+.04&&t<hi-.04)breaks.push(t);
  }
  breaks.sort((a,b)=>a-b);
  const level=z=>{
    let rise=1;
    for(const m of marks)rise=Math.min(rise,Math.max(0,(Math.abs(z-m)-1.8)/.7));
    return .068+.062*rise;
  };
  for(const side of oneway?[-1]:[-1,1]){
    const x=w*.5*side;
    const point=(z,d)=>offset(r.a,r.yaw,z,x+side*d);
    if(road(point((lo+hi)/2,.13),r))continue;
    const clearAt=(z,d,reach)=>{
      const p=point(z,d);
      return !touchesStairs(p,reach)&&!inside(p.x,p.z,.25)&&!road(p,r);
    };
    const strip=(a,v,u,d,y,t,color,cell)=>{
      b.quad([x+side*u,y,a],[x+side*u,t,v],[x+side*d,t,v],[x+side*d,y,a],color,cell);
    };
    for(let k=1;k<breaks.length;k++){
      const start=breaks[k-1],length=breaks[k]-start;
      const count=Math.max(1,Math.round(length/2.04)),step=length/count;
      for(let i=0;i<count;i++){
        const a=start+i*step,v=a+step,z=(a+v)*.5;
        if(road(point(z,.09),r))continue;
        const color=stones[floor(rnd()*stones.length)],tex=granite[rnd()<.5?0:1];
        const y=level(a),t=level(v),front=x+side*.018,back=x+side*.214;
        const lower=y-.015,upper=t-.015;
        // Deliberate dark joints in the texture continue across the chamfer.
        strip(a,v,0,-.175,.014,.014,plain,tex.gutter);
        b.quad([x,.013,a],[x,.013,v],[x,upper,v],[x,lower,a],color,tex.face);
        b.quad([x,lower,a],[x,upper,v],[front,t,v],[front,y,a],plain,tex.cap);
        strip(a,v,.018,.214,y,t,color,tex.cap);
        b.curb?.(r,z,x+side*.116,.098,step*.5,y,t);
        b.quad([back,.059,a],[back,.059,v],[back,t,v],[back,y,a],'#a4a4a1',tex.face);
        const crossing=marks.some(m=>Math.abs(z-m)<1.8);
        if(w>=7&&step>.5&&!touchesStairs(point(z,.38),step*.55+.3))
          strip(a,v,.214,.40,.067,.067,plain,tex.back);
        if(crossing&&clearAt(z,.88,1.36)){
          strip(a,v,.448,1.048,.075,.075,plain,tex.warning);
        }else if(w>=10&&!crossing&&step>.4&&clearAt(z,1.58,step*.6+.32)){
          strip(a,v,1.425,1.735,.075,.075,plain,step<1?shortGuide:tex.guide);
        }
      }
    }
    if(w>=10)for(const z of marks){
      if(!clearAt(z,1.58,1.08))continue;
      // Uninterrupted path behind the warning field. A ribbed spur points
      // across the roadway, with a studded decision tile at the junction.
      strip(z-1.8,z-.16,1.425,1.735,.075,.075,plain,granite[0].guide);
      strip(z+.16,z+1.8,1.425,1.735,.075,.075,plain,granite[1].guide);
      strip(z-.16,z+.16,1.425,1.735,.075,.075,plain,edgeCell(0,1195,170,170));
      b.flat(x+side*1.236,z,.075,.377,.312,plain,edgeCell(0,1024,171,170));
    }
    if(span>14){
      const n=1+floor(span/44);
      for(let i=0;i<n;i++){
        const z=lo+span*(i+.36+rnd()*.28)/n;
        if(!road(point(z,.06),r)&&!marks.some(m=>Math.abs(z-m)<3))drain(b,x,z,side);
      }
      if(span>22&&rnd()<.56){
        const z=lo+span*(.3+rnd()*.4);
        const nearTree=offset(r.a,r.yaw,z-4.2);
        if(!poleSites.get(id)?.some(p=>dist(nearTree,p)<1.9)&&clearAt(z,.94,1)&&clearAt(z-.85,.94,1)&&clearAt(z+.85,.94,1))
          strip(z-.88,z+.88,.717,1.165,.074,.074,plain,access);
      }
    }
  }
  roadWorks(b,w,lo,span,rnd);
}
export function streetlamp(b,p,side,transformer){
  const x=side*(p.width/2+.5),power=side===1&&p.width<=9;
  const start=b.v.length;
  barrel(b,x,0,.061,.192,.147,.6,'#36444b',10);
  barrel(b,x,0,.063,.221,.217,.035,'#282f31',10);
  if(power)barrel(b,x,0,.66,.134,.078,9.16,'#646157',8,true);
  else{
    // Tapered zinc sleeve and a break in the extrusion for the crush band.
    const rings=[[.66,.133],[.795,.132],[.902,.131],[.973,.13],[1.2,.129],[2.18,.117],[4.72,.093],[7.14,.072]];
    for(let i=1;i<rings.length;i++){
      const [lo,r]=rings[i-1],[hi,t]=rings[i];
      barrel(b,x,0,lo,r,t,hi-lo,i===2?'#d8b260':i===3?'#293238':'#59646a',8,i===7);
    }
    barrel(b,x,0,2.13,.122,.122,.044,'#364349',8,false);
  }
  for(const y of [.67,1.175,6.557]){
    const r=y>5?.109:.141;
    barrel(b,x,0,y,r,r,.052,iron,8,false);
  }
  // Galvanized foot plate, anchor nuts, inspection hatch and warning bands.
  b.box(x,.098,0,.373,.038,.375,'#394549');
  for(const d of [-1,1])for(const t of [-1,1])b.box(x+.134*d,.133,t*.134,.035,.038,.035,'#747d79');
  b.box(x-side*.159,.248,0,.062,.322,.149,'#28383f');
  b.box(x-side*.186,.26,0,.018,.286,.132,'#425054');
  for(const y of [.29,.514])b.face(x-side*.196,0,y,.024,.009,0,side,'#172127');
  b.face(x-side*.196,0,.437,.085,.043,0,side,'#cbaf5f');
  if(power){
    for(let j=0;j<5;j++){
      const a=1.017+j*.138;
      for(let n=0;n<8;n++){
        const t=n*TAU/8,u=(n+1)*TAU/8;
        const v=(theta,y)=>[x+.138*sin(theta),a+y+.072*sin(theta*2.),.138*cos(theta)];
        for(let h=0;h<2;h++)b.quad(v(t,h*.069),v(u,h*.069),v(u,h*.069+.069),v(t,h*.069+.069),h?'#caa236':'#242525');
      }
    }
    b.box(x,8.75,0,1.6,.097,.09,iron);
    for(const n of [-1,0,1])barrel(b,x+n*.67,0,8.84,.061,.062,.21,'#716d60',6);
    b.box(x+side*.13,1.4,0,.18,.51,.32,'#444d4f');
    b.box(x+side*.145,1.76,.17,.116,.067,.013,'#20292a');
    b.box(x+side*.13,6.19,0,.47,.27,.17,dark);
    if(transformer){
      for(const a of [-1,1]){
        const z=.5*a;
        b.box(x,7.42,z*.68,.24,.12,.63,'#303c43');
        barrel(b,x,z,7.48,.267,.267,.63,'#586265');
        for(const y of [7.47,7.56,8.07,8.12])barrel(b,x,z,y,.293,.293,.039,'#323f42');
        barrel(b,x,z,8.14,.067,.05,.21,lit,6);
      }
    }
  }
  // Formed tubular bracket. Each ring follows the tangent into the lamp.
  const arm=b.v.length;
  const bend=[[.03,6.64,.52],[.44,6.841,.36],[.88,6.965,.18],[1.53,7.038,.028],[2.12,7.043,0]];
  const ring=([s,y,a],t)=>[x-side*(s-.046*sin(a)*cos(t)),y+.046*cos(a)*cos(t),.046*sin(t)];
  for(let i=1;i<bend.length;i++)for(let k=0;k<6;k++){
    const a=k*TAU/6,d=a+TAU/6;
    b.quad(ring(bend[i-1],a),ring(bend[i-1],d),ring(bend[i],d),ring(bend[i],a),
      k===0||k===5?'#838d93':k===1||k===4?'#58646a':'#303b40');
  }
  const l=x-side*2.4;
  b.box(l,7.01,0,.95,.104,.388,'#273138','#657177');
  b.box(l,6.973,0,1.03,.051,.348,'#4a5151');
  const bulb=b.v.length;
  b.box(l,6.914,0,.849,.061,.285,p.width>=10?'#c3ebff':'#ffdfb2');
  b.flat(l,0,6.913,.849,.285,p.width>=10?'#e6fbff':'#ffebcc');
  return {start,arm,bulb,end:b.v.length};
}
export function treeWell(b,p,x){
  const z=4.2;
  b.flat(x,z,.074,.91,1.49,'#242923');
  for(let k=-6;k<=6;k++){
    if(Math.abs(k)<2)continue;
    b.flat(x,z+k*.105,.079,.87,.024,'#424944');
  }
  for(const n of [-1,1])b.flat(x+n*.44,z,.087,.036,1.49,'#485553');
}
// Group wires in short, culled spans. Attach endpoints to actual poles,
// with a separate service drop over each narrow cross street.
export function utilityLines(world,samples,lamps){
  const valid=samples.filter(p=>!p.oneway&&p.width<=9);
  const cells=new Map(),parts=new Map(),drops=new Map(),supports=new Map();
  for(const [site,l] of lamps.lookup)if(site.side<0&&site.p.width<=9)supports.set(site.p,l);
  const key=p=>floor(p.x/62)*1000+floor(p.z/62);
  for(const s of valid){
    const p=offset(s,s.yaw,0,s.width/2+.5);s.pole=p;
    const k=key(p);if(!cells.has(k))cells.set(k,[]);cells.get(k).push(s);
  }
  const wire=(p,q,h,end,sag,off=0,lamp)=>{
    const k=floor(p.x/170)*1000+floor(p.z/170);
    if(!parts.has(k))parts.set(k,[]);const arr=parts.get(k);
    if(lamp){
      if(!drops.has(k))drops.set(k,[]);
      drops.get(k).push({lamp,start:arr.length});
    }
    const dx=q.x-p.x,dz=q.z-p.z,inv=1/Math.hypot(dx,dz);
    const steps=8;
    for(let i=0;i<steps;i++)for(const n of [i,i+1]){
      const t=n/steps;
      arr.push(p.x+dx*t+dz*inv*off,h+(end-h)*t-4*t*(1-t)*sag,p.z+dz*t-dx*inv*off);
    }
  };
  for(const p of valid){
    let link=null,best=56;
    const a=p.pole,k=key(a);
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      const list=cells.get(k+i*1000+j);if(!list)continue;
      for(const q of list){
        const b=q.pole,d=dist(a,b);if(d<6||d>=best)continue;
        if(((b.x-a.x)*sin(p.yaw)+(b.z-a.z)*cos(p.yaw))<.81*d)continue;
        if(p.name&&q.name&&p.name!==q.name)continue;
        if(inside((a.x+b.x)/2,(a.z+b.z)/2,.16))continue;
        link=b;best=d;
      }
    }
    if(link){
      for(const off of [-.67,0,.67])wire(a,link,9.03,9.03,.024*best,off);
      wire(a,link,6.39,6.39,.0128*best);wire(a,link,6.29,6.29,.016*best,.04);
    }
    const target=offset(p,p.yaw,0,-p.width/2-.5);
    if(p.edge.id%3===0||dist(p,places.garage)<27)wire(a,target,6.43,6.83,.35,0,supports.get(p));
  }
  const material=new T.LineBasicMaterial({color:0x111918,transparent:true,opacity:.73,depthWrite:false});
  const wires=[];
  for(const [key,points] of parts){
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(points,3));g.computeBoundingSphere();
    const position=g.attributes.position;
    for(const {lamp,start} of drops.get(key)||[])lamp.drop={position,start,rest:position.array.slice(start,start+48)};
    const obj=new T.LineSegments(g,material);world.add(obj);wires.push(obj);
  }
  return p=>{for(const o of wires){const s=o.geometry.boundingSphere;o.visible=dist(s.center,p)<s.radius+133;}};
}
