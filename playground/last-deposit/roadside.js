// Street furniture is generated in each road's own coordinate frame.
// All opaque pieces are baked into the same mesh as the block.
import * as T from 'three';
import {offset,inside,road,dist,places,rng,stationStairs as stairs} from './map.js';
const {sin,cos,PI,ceil,floor}=Math;
const TAU=PI*2;
function touchesStairs(p,extent){
  const dx=p.x-stairs.x,dz=p.z-stairs.z;
  if(Math.abs(dx)+Math.abs(dz)>9)return false;
  const c=stairs.c,s=stairs.sn;
  return Math.abs(c*dx-s*dz)<stairs.w*.5+.07+extent&&Math.abs(s*dx+c*dz)<stairs.l*.5+.055+extent;
}
const dark='#1e2425',iron='#535e61',lit='#a9b0ae';
function barrel(b,x,z,y,lo,hi,h,c,n=8){
  for(let j=0;j<n;j++){
    const a=j*TAU/n,d=a+TAU/n;
    const point=(a,y,r)=>[x+sin(a)*r,y,z+cos(a)*r];
    b.quad(point(a,y,lo),point(d,y,lo),point(d,y+h,hi),point(a,y+h,hi),new T.Color(c).multiplyScalar(.69+.26*cos(a-.82)));
    if(hi>0.12)b.quad(point(a,y+h,hi),point(d,y+h,hi),[x,y+h,z],[x,y+h,z],c);
  }
}
function curbDetail(b,x,z,side,rnd){
  const ox=x-side*.295;
  // Slotted cast-iron drain on the gutter side.
  b.flat(ox,z,.038,.44,.788,'#222628');
  for(let j=-5;j<6;j++)b.flat(ox,z+j*.065,.043,.37,.024,'#71746d');
  b.flat(ox,z,.048,.031,.72,'#616861');
  for(const sign of [-1,1])b.flat(ox+.2*sign,z,.05,.026,.78,'#555b5a');
  // Debris gathers against the curb instead of being uniformly distributed.
  for(let j=0;j<15;j++){
    const px=ox+(.17-rnd()*.64)*side,pz=z+(rnd()-.5)*5;
    const a=TAU*rnd(),l=.04+rnd()*.078,w=l*.38;
    b.quad([px+l*cos(a),.042,pz+l*sin(a)],[px+w*sin(a),.054,pz-w*cos(a)],
      [px-l*cos(a),.052,pz-l*sin(a)],[px-w*sin(a),.045,pz+w*cos(a)],
      ['#825530','#ba8c43','#483221','#787135','#9a8b74'][floor(rnd()*5)]);
  }
}
export function dressRoad(b,r,begin,finish){
  const {width:w,len,oneway,id}=r,rnd=rng(13+id*1998);
  const lo=begin?.86+begin:0,hi=finish?len-finish-.86:len;
  if(hi-lo<1.5)return;
  const n=ceil((hi-lo)/2.05),step=(hi-lo)/n;
  for(const side of oneway?[-1]:[-1,1]){
    const x=w*.5*side;
    if(road(offset(r.a,r.yaw,(lo+hi)/2,x+side*.13),r))continue;
    const span=hi-lo,mid=lo+span*.5;
    b.flat(x-side*.134,mid,.012,.272,span,'#43494a');
    for(let j=0;j<n;j++){
      const z=lo+step*(j+.5);
      if(insidePoint(r,z,x,side))continue;
      // Drop the granite edge at the actual stripe positions in roadPaint.
      const start=begin>=3.8&&w>=7&&len-begin-finish>=11;
      const end=finish>=3.8&&w>=7&&len-begin-finish>=19;
      const crossing=(start&&Math.abs(z-begin-2.26)<1.97)||(end&&Math.abs(len-finish-2.26-z)<1.97);
      const y=(crossing?.067:.128)+(rnd()-.5)*.009;
      const color=['#93918a','#898d8c','#989996','#908c83'][floor(rnd()*4)];
      b.flat(x+side*.104,z,y,.211,step-.016,color);
      b.face(x,z,.011,step-.018,y-.011,0,side,'#575551');
      b.flat(x+side*.221,z,.079,.025,step,'#303d41');
      if(w>=10&&!touchesStairs(offset(r.a,r.yaw,z,x+side*1.58),step*.52+1.3)&&
        !inside(offset(r.a,r.yaw,z,x+side*1.58).x,offset(r.a,r.yaw,z,x+side*1.58).z,.23)){
        if(crossing){
          b.flat(x+side*.622,z,.074,.72,step-.02,'#c19637');
          for(let k=0;k<5;k++)b.flat(x+side*.622,z+(k-2)*step/5,.079,.65,.028,'#d5a943');
          continue;
        }
        if(j===0||j===n-1)continue;
        b.flat(x+side*1.58,z,.071,.315,step-.008,'#b99a4b');
        for(const h of [-1,0,1])b.flat(x+side*(1.58+h*.086),z,.075,.029,step-.046,'#d3b455');
      }
    }
    if(span>14)curbDetail(b,x,lo+span*(.26+rnd()*.48),side,rnd);
  }
  if(hi-lo>27&&rnd()>.39){
    const z=lo+(hi-lo)*(.22+rnd()*.5),x=(rnd()-.5)*w*.46;
    barrel(b,x,z,.025,.359,.359,.013,'#222828',18);
    barrel(b,x,z,.038,.322,.322,.008,'#525651',18);
    for(let i=-4;i<=4;i++){
      const size=.55*Math.sqrt(1-(i*.062/.3)**2);
      b.flat(x,z+i*.062,.049,size,.024,'#252f32');
    }
  }
}
function insidePoint(r,z,x,side){
  const p=offset(r.a,r.yaw,z,x+side*.09);
  return road(p,r);
}
export function streetlamp(b,p,side,rnd){
  const x=side*(p.width/2+.5),power=side===1&&p.width<=9;
  const concrete=power?'#646157':'#4d5356';
  barrel(b,x,0,.061,.194,.147,.6,'#36444b');
  barrel(b,x,0,.66,.134,.078,power?9.16:6.48,concrete);
  for(const y of [.72,.86,1.16,2.31,4.92,6.64])barrel(b,x,0,y,.14,.14,.045,iron,6);
  // Galvanized foot plate, anchor nuts, inspection hatch and warning bands.
  b.box(x,.098,0,.373,.038,.375,'#394549');
  for(const d of [-1,1])b.box(x+.146*d,.133,.15,.035,.038,.035,'#747d79');
  b.box(x-side*.159,.248,0,.062,.322,.149,'#28383f');
  b.box(x-side*.186,.26,0,.018,.286,.132,'#425054');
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
    if(rnd()>.47||dist(p,places.garage)<10){
      for(const a of [-1,1]){
        const z=.5*a;
        b.box(x,7.42,z*.68,.24,.12,.63,'#303c43');
        barrel(b,x,z,7.48,.267,.267,.63,'#586265');
        for(const y of [7.47,7.56,8.07,8.12])barrel(b,x,z,y,.293,.293,.039,'#323f42');
        barrel(b,x,z,8.14,.067,.05,.21,lit,6);
      }
    }
  }
  // Curved bracket and a hood with a recessed LED lens.
  const l=x-side*2.4;
  b.box(x-side*1.19,7.035,0,2.41,.067,.081,'#647077');
  b.box(l,7.01,0,.95,.11,.388,'#273138');
  b.box(l,6.973,0,1.03,.051,.348,'#4a5151');
  b.box(l,6.914,0,.849,.061,.285,p.width>=10?'#c3ebff':'#ffdfb2');
  barrel(b,x,0,.063,.229,.224,.035,'#282f31',10);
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
export function utilityLines(world,samples){
  const valid=samples.filter(p=>!p.oneway&&p.width<=9);
  const cells=new Map(),parts=new Map();
  const key=p=>floor(p.x/62)*1000+floor(p.z/62);
  for(const s of valid){
    const p=offset(s,s.yaw,0,s.width/2+.5);s.pole=p;
    const k=key(p);if(!cells.has(k))cells.set(k,[]);cells.get(k).push(s);
  }
  const wire=(p,q,h,end,sag,off=0)=>{
    const k=floor(p.x/170)*1000+floor(p.z/170);
    if(!parts.has(k))parts.set(k,[]);const arr=parts.get(k);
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
    if(p.edge.id%3===0||dist(p,places.garage)<27)wire(a,target,6.43,6.83,.35);
  }
  const material=new T.LineBasicMaterial({color:0x111918,transparent:true,opacity:.73,depthWrite:false});
  const wires=[];
  for(const points of parts.values()){
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(points,3));g.computeBoundingSphere();
    const obj=new T.LineSegments(g,material);world.add(obj);wires.push(obj);
  }
  return p=>{for(const o of wires){const s=o.geometry.boundingSphere;o.visible=dist(s.center,p)<s.radius+133;}};
}
