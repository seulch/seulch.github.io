// Close-range interiors. Coordinates use the vehicle's centre line, with +Z forward.
// Paired seat shells, dashboard and door cards bake into the existing opaque draw.
import * as T from 'three';
import {makeActor, animateActor, setOutfit, seatedFace} from '../actors.js';

const {sin,cos,PI,max,min,abs,sqrt}=Math;
const V=T.Vector3;
const finish=(color,rough=.71,kind=.025,light=0,metal=.035)=>({
  color:new T.Color(color), data:[rough,metal,kind,light]
});
const leather=finish(0x252833,.52,.035), weave=finish(0x464749,.78,.038);
const hide=finish(0x2b2a2e,.69,.038), charcoal=finish(0x15161b,.7), black=finish(0x090d14,.51);
const grille=finish(0x33373c,.45,.043,0,.36),bevel=finish(0x555c62,.31,.02,0,.62);
const stitch=finish(0x78726c), satin=finish(0x898c90,.32,.02,0,.72);
const fabric=finish(0x363539,.85), trim=finish(0x363b45,.42,.02,0,.5);
const glass=finish(0x17252d,.12,.238,0,.77);
const cyan=finish(0x54d3fd,.41,.02,11), amber=finish(0xff913d,.38,.02,11);
const display=finish(0xffffff,.44,.02,12);
const unitSphere=new T.SphereGeometry(1,12,7);
const q=new T.Quaternion();
const ellipsoid=(b,x,y,z,w,h,d,mat,tilt=0)=>{
  q.setFromAxisAngle(new V(1,0,0),tilt);
  b.primitive(unitSphere,new V(x,y,z),new V(w,h,d),mat,q);
};
const curve=v=>Math.sign(v)*abs(v)**.51;
const points=(n,fn)=>Array.from({length:n+1},(_,i)=>fn(i*PI*2/n));

// Draw the centre display and instrument cluster into the gutter on the shared atlas.
export function instruments(ctx) {
  ctx.save();
  ctx.fillStyle='#030711';ctx.fillRect(821,5,200,242);
  for(const x of [865,973]){
    for(let i=0;i<29;i++){
      const a=(i/28*1.5+.75)*PI,l=i%4===0?8:4;
      ctx.strokeStyle=i>21?'#fa5f33':i%4===0?'#ddffff':'#6599ba';
      ctx.lineWidth=i%4===0?2:1;
      ctx.beginPath();ctx.moveTo(x+cos(a)*37,51+sin(a)*37);
      ctx.lineTo(x+cos(a)*(37-l),51+sin(a)*(37-l));ctx.stroke();
    }
    ctx.strokeStyle='#4ec6e9';ctx.lineWidth=1.5;
    ctx.beginPath();ctx.arc(x,51,25,.75*PI,2.25*PI);ctx.stroke();
    ctx.fillStyle='#c4e1e8';ctx.font='900 10px sans-serif';
    ctx.fillText(x<900?'km/h':'RPM',x,55);
  }
  ctx.fillStyle='#15415a';ctx.fillRect(823,111,194,132);
  ctx.fillStyle='#172431';ctx.fillRect(823,111,46,132);
  ctx.save();ctx.beginPath();ctx.rect(869,112,148,131);ctx.clip();
  ctx.translate(938,172);ctx.rotate(-.31);
  for(let i=-9;i<=9;i++){
    ctx.fillStyle=i%3===0?'#4f687c':'#2c4f5e';
    ctx.fillRect(-161,i*16,323,3);ctx.fillRect(i*19,-138,3,280);
  }
  ctx.strokeStyle='#6cdcf5';ctx.lineWidth=5;ctx.beginPath();
  ctx.moveTo(-55,107);ctx.lineTo(-55,17);ctx.lineTo(19,17);ctx.lineTo(19,-88);ctx.stroke();
  ctx.fillStyle='#ff9532';ctx.beginPath();ctx.moveTo(-29,7);ctx.lineTo(-17,18);ctx.lineTo(-29,29);ctx.fill();
  ctx.restore();
  for(let i=0;i<5;i++){
    ctx.fillStyle=i===1?'#fda345':'#95d4ec';ctx.fillRect(831,129+22*i,26-i,3);
  }
  ctx.restore();
}

export function cabinLayout({van,sport}) {
  const front=van?.77:.045, rear=van?-.235:-.649;
  const rise=van?.29:sport?0:.051;
  return {front,rear,rise,track:van?.41:.374,wheelZ:front+.363,wheelY:.791+rise*.76};
}

// The bolster has a concave pad and proud wings, not a flat panel. Rings are
// stacked in seat space, with the shoulder pad reclined towards the headrest.
function squab(b,x,z,y,back,van,sport) {
  const headY=y+(back?.951:1.111);
  const pad=sport?hide:weave;
  const seam=sport?finish(0x384549):stitch;
  const rows=[[.318,.21,.052,.002],[.359,.251,.081,0],[.45,.254,.085,-.014],
    [.62,.243,.073,-.048],[.771,.235,.081,-.086],[.857,.228,.073,-.108],
    [.921,.179,.062,-.125],[.938,.13,.034,-.126]];
  const contour=([h,w,d,dz],a)=>{
    const side=curve(cos(a)),forward=curve(sin(a));
    return [x+side*w,y+h,z+dz+d*forward+(forward>0?.078*side*side*forward:0)];
  };
  b.grid(rows.map(row=>points(16,a=>contour(row,a))),leather);
  for(const s of [-1,1]){
    b.line(rows.slice(1).map(row=>contour(row,s<0?PI*.73:PI*.27)),.0031,seam);
    b.line([[x+s*.066,y+.875,z-.123],[x+s*.066,headY,z-.142]],.009,satin);
  }
  for(let i=0;i<4;i++){
    const h=.469+.091*i;
    b.line([[x-.124,y+h,z+.096-i*.017],[x,y+h,z+.069-i*.017],[x+.124,y+h,z+.096-i*.017]],.0028,trim);
  }
  const bevel=[[-1.033,.001],[-1,.49],[-.89,.79],[-.60,.98],[.36,1],[.72,.94],[.92,.72],[1,.005]];
  const head=(a,e,r)=>[x+curve(cos(a))*.135*r,headY+e*.107,z-.129+curve(sin(a))*.077*r-e*.018];
  b.grid(bevel.map(([e,r])=>points(16,a=>head(a,e,r))),pad);
  b.line(points(16,a=>head(a,.72,.94)),.0031,seam);
  for(const s of [-1,1])b.line(bevel.map(([e,r])=>head(s>0?.46:PI-.46,e,r)),.0024,seam);
  b.box(x,y+.313,z+.194,.462,.117,.462,leather,-.06);
  b.box(x,y+.378,z+.217,.352,.022,.339,pad,-.06);
}

export function trimCabin(b,spec) {
  const {van,sport,W,roof,crown}=spec;
  const {front,rear,rise,track,wheelY,wheelZ}=cabinLayout(spec);
  const deck=spec.deck??(van?-2.343:-1.527), foot=van?1.856:1.072;
  const y=.81+(van?.144:0),dash=front+.563;
  const tint=spec.type==='tuner'?amber:cyan;
  // Floor, back wall and package shelf conceal the wheel tubs and axle openings.
  b.box(0,.273,(foot+deck)/2,1.57,.09,foot-deck,charcoal);
  b.box(0,.563,deck,1.57,.707,.115,black);
  if(van) {
    // Ribbed cargo tray and two strapped equipment cases behind the second row.
    b.box(0,.612,-1.456,1.53,.071,1.826,black);
    for(let i=-10;i<=10;i++)b.box(i*.069,.652,-1.465,.018,.012,1.761,trim);
    for(const s of [-1,1]){
      const x=s*.342,z=s>0?-1.43:-1.104;
      const h=s>0?.425:.348;
      b.box(x,.653+h/2,z,.592,h,.694,charcoal);
      b.box(x,.65+h,z,.598,.052,.707,leather);
      for(const d of [-1,1]){
        b.box(x+d*.193,.67+h/2,z,.038,h+.036,.712,black);
        b.box(x+d*.193,.603+h,z-.36,.048,.053,.014,satin);
        b.box(x+d*.193,.602+h,z-.368,.027,.033,.009,black);
      }
      b.box(x,.599+h,z-.354,.144,.032,.025,trim);
    }
  }else b.box(0,.881,(deck+rear)/2-.091,1.57,.062,rear-deck-.12,fabric);
  for(const s of [-1,1]){
    const x=s*track;
    squab(b,x,front-.12,rise,false,van,sport);
    squab(b,x,rear-.145,rise,true,van,sport);
    const fence=W*.822;
    const door=spec.door;
    const card=(a,c,h=.575)=>b.box(s*fence,h,(a+c)/2,.091,.564,c-a,leather);
    const pull=z=>{
      b.box(s*(fence-.053),y-.116,z+.067,.054,.059,.474,charcoal);
      b.box(s*(fence-.056),y-.017,z+.076,.018,.023,.189,satin);
      b.line([[s*(fence-.057),y-.05,z-.219],[s*(fence-.061),y-.04,z+.267]],.004,tint);
    };
    card(deck,door.back??door.rear);
    card(door.front,foot);
    if(van){
      // The high van seat needs a raised footwell and a ribbed entry step.
      b.box(s*.454,.427,.859,.584,.218,1.25,charcoal);
      b.box(s*.761,.396,.579,.036,.172,1.022,black);
      b.box(s*.821,.338,.58,.195,.047,1.027,trim);
      for(let i=0;i<5;i++)b.box(s*(.756+i*.033),.363,.579,.017,.011,.976,black);
    }
    if(door.back===undefined)pull(rear);
    else b.hinged(2*s,()=>{
      card(door.back+.008,door.rear-.008);
      pull(rear);
      b.box(s*(fence-.049),.351,door.back+.122,.018,.026,.131,finish(0xff4721,.3,.14,9));
    });
    b.hinged(s,()=>{
      card(door.rear+.008,door.front-.008,van?.64:.575);
      const grip=van?.596:front+.078;
      pull(grip);
      b.box(s*(fence-.055),.412,grip+.094,.057,.081,.516,charcoal);
      b.box(s*(fence-.076),.474,grip+.085,.024,.012,.497,trim);
      b.box(s*(fence-.055),.345,door.rear+.116,.014,.029,.133,finish(0xff4721,.3,.14,9));
      for(let i=0;i<4;i++)b.box(s*(fence-.074),y-.084,grip+.037*i,.022,.006,.027,trim);
      // Padded grab rail and a small metal release inside the window sill.
      b.line([[s*(fence-.049),y-.118,grip+.109],[s*(fence-.095),y-.08,grip+.152],
        [s*(fence-.093),y-.04,grip+.194],[s*(fence-.046),y-.019,grip+.224]],.021,leather);
      b.line([[s*(fence-.062),y-.014,grip+.06],[s*(fence-.076),y-.003,grip+.135]],.008,satin);
      const frontEnd=door.front-.132;
      ellipsoid(b,s*(fence-.046),.52,frontEnd,.011,.085,.085,trim);
      ellipsoid(b,s*(fence-.053),.52,frontEnd,.011,.076,.076,charcoal);
    });
    // A tensioned shoulder webbing strip runs from the pillar to its retractor.
    const shoulder=(rearSeat,mat)=>{
      const base=rearSeat?rear:front,dy=rise-(rearSeat?.069:s<0?.049:0);
      const band=[[.318,1.023,rearSeat?-.259:door.rear-front],[.202,1.012,-.064],[.142,.981,.042],[.089,.906,.126],
        [0,.824,.129],[-.065,.756,.127],[-.192,.555,.113]];
      const rows=band.map(([w,h,d])=>[-1,1].map(i=>[x+s*(w+i*.014),dy+h-i*.012,base+d]));
      b.grid(rows,mat);b.grid(rows,mat,true);
    };
    shoulder(false,finish(0x171921,.74,.035,s>0?13:14));
    if(s>0)shoulder(true,finish(0x1e2026,.79,.035,15));
    const anchor=door.rear-.019;
    b.line([[s*(fence-.036),.49,anchor],[s*(fence-.095),1.041+rise,anchor]],.011,black);
    b.box(s*(fence-.088),1.03+rise,anchor,.032,.066,.068,trim);
    if(!van)b.box(x,.924,deck+.219,.22,.011,.123,black);
    if(!van)for(let i=-3;i<=3;i++)b.box(x+.022*i,.931,deck+.218,.007,.003,.104,trim);
  }
  b.box(0,.646+rise,rear-.147,1.363,.579,.197,leather,-.176);
  b.box(0,.505+rise,front-.147,.243,.187,.656,leather);
  b.box(0,.567+rise,front+.256,.25,.084,.398,trim);
  b.box(.035,.618+rise,front+.293,.071,.031,.15,black);
  ellipsoid(b,.035,.655+rise,front+.301,.044,.042,.059,satin);
  // Dash cap, recessed instruments, silver vents and a wrapped ambient light strip.
  b.box(0,y-.156,dash+.151,1.539,.394,.418,leather);
  // A continuous stitched soft-touch cap runs all the way to the bonded
  // glass. The old instrument shelf stopped short of the windshield seal.
  const reach=van?2.067:sport?1.222:1.209;
  const dashPoint=(u,t,lift=0)=>{
    const x=u*(.77+.048*t),z=dash-.049+t*(reach-dash+.049)-.025*u*u;
    const heave=.025*sin(t*PI)-.013*u*u-.006*t;
    const brow=.038*Math.exp(-((x-track)**2)/.037-t*t*14);
    return [x,y+.051+heave+brow+lift,z];
  };
  const across=t=>Array.from({length:29},(_,i)=>dashPoint(i/14-1,t));
  const lip=across(0).map(([x,y,z])=>[x,y-.042,z+.005]);
  b.grid([lip,...[0,.035,.21,.43,.66,.91,1].map(across)],leather);
  const seam=t=>Array.from({length:29},(_,i)=>dashPoint(i/14-1,t,.0006));
  b.line(seam(.052),.0013,stitch);b.line(seam(.065),.0011,stitch);
  // Three acoustic panels follow the dashboard curvature. Rolled rims sit
  // above a dark gasket and a slightly recessed perforated metal insert.
  function speaker(u,t,w,d,oval){
    const ring=(scale,lift)=>points(oval?20:28,a=>{
      const curve=x=>oval?x:Math.sign(x)*abs(x)**.325;
      return dashPoint(u+w*scale*curve(cos(a)),t+d*scale*curve(sin(a)),lift);
    });
    b.grid([ring(1,.002),ring(.985,.007),ring(.94,.008)],black);
    b.grid([ring(.935,.008),ring(.91,.0085),ring(.89,.006)],bevel);
    b.grid([ring(.89,.006),ring(.67,.006),ring(.01,.006)],grille);
    b.grid([ring(.936,.0083),ring(.918,.009),ring(.899,.0083)],satin);
    if(!oval){
      // A narrow brushed bridge over the rear line of the speaker guard.
      const strip=(t,h)=>[-.073,.073].map(x=>dashPoint(x,t,h));
      b.grid([strip(.375,.007),strip(.381,.01),strip(.396,.008)],bevel);
    }
  }
  speaker(0,.464,.182,.132,false);
  for(const side of [-1,1]){
    speaker(side*.842,.309,.074,.095,true);
    // Recessed demister ducts with a row of blades and an inner lip.
    const row=(t,lift)=>Array.from({length:12},(_,i)=>dashPoint(side*(.088+i*.059),t,lift));
    b.grid([row(.711,.004),row(.793,.004)],black,side<0);
    b.grid([row(.702,.003),row(.711,.009),row(.718,.006)],trim,side<0);
    for(let j=1;j<13;j++){
      const x=side*(.088+j*.05);
      b.grid([.72,.792].map(t=>[dashPoint(x-.002,t,.007),dashPoint(x+.002,t,.007)]),charcoal);
    }
  }
  // A recessed register faces each front passenger. The taper of the
  // metal reveal continues into the sill trim on the doors.
  for(const side of [-1,1]){
    const x=side*.653,z=dash-.077;
    const vent=(w,h,d)=>points(16,a=>[x+w*Math.sign(cos(a))*abs(cos(a))**.26,
      y+.002+h*Math.sign(sin(a))*abs(sin(a))**.42,z+d]);
    b.grid([vent(.084,.048,.032),vent(.08,.047,-.004),vent(.073,.042,-.014)],charcoal,true);
    b.grid([vent(.074,.043,-.012),vent(.073,.04,-.016),vent(.069,.036,-.015)],satin,true);
    b.grid([vent(.069,.036,-.015),vent(.067,.034,.002),vent(.001,.001,.002)],black,true);
    for(let i=-2;i<=2;i++){
      const w=.135-.008*abs(i);
      b.box(x,y+.003+i*.012,z-.006,w,.006,.011,trim,.207);
      b.box(x,y+.005+i*.012,z-.012,w-.004,.0017,.002,bevel);
    }
    b.box(x+.011*side,y+.001,z-.016,.029,.009,.015,black);
    b.box(x+.011*side,y+.002,z-.024,.026,.006,.004,satin);
    b.line([[side*.564,y-.048,z-.017],[side*.692,y-.048,z-.017]],.0021,bevel);
    // An inset, directional slot washes the quarter-light with warm air.
    const duct=(dx,t,h)=>dashPoint(side*(.856+dx),t,h);
    b.grid([.478,.558,.661,.719].map(t=>[duct(-.036,t,.0045),duct(.043,t,.005)]),black,side<0);
    for(let i=0;i<5;i++){
      const t=.501+.045*i;
      b.grid([[duct(-.035,t,.005),duct(.041,t,.005)],[duct(-.035,t+.011,.009),duct(.041,t+.011,.009)]],trim,side<0);
    }
    b.line([duct(-.043,.473,.005),duct(-.044,.706,.005),duct(.044,.718,.006)],.0015,bevel);
  }
  b.box(0,y-.018,dash-.065,1.477,.023,.02,trim);
  b.line([[-.726,y-.052,dash-.067],[-.16,y-.032,dash-.078],[.725,y-.052,dash-.067]],.004,tint);
  for(const x of [-.167,.173]){
    b.box(x,y-.113,dash-.064,.13,.057,.013,black);
    for(let i=-1;i<=1;i++)b.box(x,y-.113+i*.014,dash-.075,.126,.004,.013,satin);
  }
  function screen(x,h,z,w,d,rect){
    b.box(x,h,z,w+.015,d+.014,.027,black,.12);
    const edge=(sx,sy,margin)=>[x+sx*(w*.5+margin),h+sy*(d*.5+margin),z-.016+sy*d*.06];
    b.grid([-1,1].map(e=>[1,-1].map(s=>edge(s,e,0))),display,true,rect);
    // A narrow, machined surround and an anti-glare lip above the glass.
    b.line([edge(-1,-1,.003),edge(-1,1,.003),edge(1,1,.003),edge(1,-1,.003)],.0017,bevel);
    b.box(x,h+d*.5+.006,z-.007,w+.009,.005,.028,charcoal,.065);
  }
  // Recess the cluster in a stitched eyebrow with a dark underside.
  const hood=(t,extra=0)=>Array.from({length:25},(_,i)=>{
    const a=PI*i/24;
    return [track+(.192-.029*t)*curve(cos(a)),y+.021+(.103-.045*t)*curve(sin(a))+extra,
      dash-.121+t*.245+.028*abs(cos(a))];
  });
  b.grid([0,.11,.43,1].map(t=>hood(t)),charcoal,true);
  b.grid([hood(0,-.012),hood(0)],leather,true);
  b.grid([hood(0,-.012),hood(.019,-.014)],bevel,true);
  b.grid([0,.11,.43,1].map(t=>hood(t,-.007)),black);
  const piping=hood(.055,.0011);
  b.line(piping,.001,trim);
  for(let i=0;i<piping.length-1;i++){
    const a=piping[i],c=piping[i+1];
    const between=t=>a.map((v,k)=>v+(c[k]-v)*t);
    b.line([between(.11),between(.83)],.00115,stitch);
  }
  screen(track,y+.031,dash-.086,.319,.114,[824,7,193,87]);
  screen(-.019,y+.026,dash-.088,.254,.127,[824,113,191,127]);
  b.line([[track,wheelY,wheelZ],[track,y-.054,dash-.04]],.045,charcoal);
  for(const s of [-1,1])b.line([[track,wheelY,wheelZ+.039],[track+s*.159,wheelY+.024,wheelZ+.054]],.008,trim);
  const z=van?1.135:sport?.286:.354;
  const mz=van?1.315:sport?.460:.517,my=van?1.623:roof-.154;
  // Mount the stem behind the mirror glass, including on the taller roof.
  b.line([[.027,crown-.079,z+.051],[.079,my+.059,mz+.004],[.094,my+.043,mz+.032],[.094,my+.003,mz+.036]],.0085,black);
  b.box(.04,crown-.077,z+.057,.091,.05,.088,charcoal,-.36);
  const mirror=(scale,d)=>points(24,a=>{
    const round=t=>Math.sign(t)*abs(t)**.29;
    const x=.121*round(cos(a))*scale,v=.035*round(sin(a))*scale;
    return [.104+x,my+v,mz+.196*x+.071*v+d];
  });
  b.grid([mirror(.01,.049),mirror(.75,.043),mirror(.97,.028),mirror(1,.012),
    mirror(.996,.002),mirror(.93,0)],black);
  b.grid([mirror(.93,.001),mirror(.005,.001)],glass);
  b.box(.104,my-.036,mz+.006,.04,.006,.016,charcoal);
  b.box(.108,my-.037,mz-.003,.006,.0014,.0018,cyan);
  b.box(0,crown-.047,z-.175,.137,.032,.207,charcoal);
  b.box(0,crown-.089,z+.007,.087,.077,.043,black,-.36);
  for(const s of [-1,1])b.box(s*.346,crown-.066,z-.181,.337,.027,.176,leather,.149);
}

export function steeringMesh(b) {
  b.primitive(new T.TorusGeometry(.165,.019,10,54),new V(),new V(1,1,1),leather,q.identity());
  b.primitive(new T.TorusGeometry(.157,.0034,4,32),new V(0,0,-.014),new V(1,1,1),trim,q.identity());
  for(const s of [-1,1]){
    b.box(s*.101,.001,0,.124,.043,.033,trim,0,0,.113*s);
    b.box(s*.093,.004,-.017,.053,.034,.011,black,0,0,.113*s);
    b.line([[s*.062,-.02,-.017],[s*.042,-.079,-.012],[s*.019,-.153,.003]],.009,satin);
    for(let i=-1;i<=1;i++)b.box(s*.093,.004+i*.009,-.024,.029,.003,.004,cyan);
  }
  ellipsoid(b,0,-.005,-.007,.076,.064,.039,leather);
  b.box(0,-.006,-.047,.037,.009,.005,satin);
  // The centre stripe wraps over the rim without protruding into the view.
  const tape=(w,r)=>points(14,a=>[w,.165+r*cos(a),r*sin(a)]);
  b.grid([tape(-.0045,.0195),tape(.0045,.0195)],finish(0xbf8045,.55),true);
  for(const s of [-1,1]){
    const grip=(r,t)=>Array.from({length:9},(_,i)=>{
      const a=.39+i*.04;
      return [s*r*sin(a),r*cos(a),t];
    });
    b.grid([grip(.15,-.0135),grip(.155,-.0177)],trim,s<0);
    for(const a of [.39,.71]){
      const join=points(8,t=>[s*(.165+.0194*cos(t))*sin(a),(.165+.0194*cos(t))*cos(a),.0194*sin(t)]);
      b.line(join,.0009,black);
    }
  }
  b.line(points(44,a=>[.158*cos(a),.158*sin(a),-.017]),.0013,stitch);
}

const dest=new V(),pole=new V(),lower=new V(),twist=new T.Quaternion(),wrist=new T.Quaternion(),euler=new T.Euler();
function seatActor(state,role,seat) {
  const {spec,cabin,seated}=state;
  const model=makeActor(role,role==='civilian'?state.variant:0);
  model.userData.lowDetail=role==='civilian'||role==='police';
  animateActor(model,0,0,'sit');
  if(seat===0){
    const grip=model.getObjectByName('Strands and hands');
    if(grip)grip.morphTargetInfluences[0]=.92;
  }
  const {track,rise,front,rear,wheelZ,wheelY}=cabin;
  const back=seat===2, driver=seat===0;
  const scale=back?.864:role==='civilian'?.892:.927;
  model.scale.setScalar(scale);
  model.position.set((seat===1?-1:1)*track,rise+.009,back?rear:front);
  model.traverse(o=>{if(o.isMesh)o.castShadow=o.receiveShadow=false;});
  seated.add(model);
  const bone=name=>model.getObjectByName(name);
  const head=bone('Head'),spine=bone('Spine'),chest=bone('Chest'),neck=bone('Neck'),arms=[];
  for(const [suffix,d] of [['L',1],['R',-1]]) {
    bone('Calf'+suffix).rotation.x=.461;
    bone('Foot'+suffix).rotation.x=.88;
    const arm=bone('Arm'+suffix), elbow=bone('Forearm'+suffix), hand=bone('Hand'+suffix);
    if(!driver) {
      arm.rotation.set(-.239,d*.019,d*.06);
      elbow.rotation.set(-.94,d*.177,d*.053);
      hand.rotation.x=.35;
      continue;
    }
    hand.scale.y=driver?.84:.71;
    arm.parent.updateWorldMatrix(true,false);
    const toChest=arm.parent.matrixWorld.clone().invert().multiply(seated.matrixWorld);
    arms.push({arm,elbow,hand,d,toChest,u:elbow.position.clone().normalize(),v:hand.position.clone().normalize(),
      a:elbow.position.length(),b:hand.position.length(),x:track,y:wheelY,z:wheelZ});
  }
  return {model,head,arms,role,spine,chest,neck,rest:[spine.rotation.x,chest.rotation.x,neck.rotation.x]};
}

// Two-link IK accounts for the different arm lengths of the traffic models.
// Hands slide back towards nine and three o'clock before the wheel reaches full lock.
function steerHands(driver,angle) {
  const turn=angle*.88/(1+.35*abs(angle));
  for(const {arm,elbow,hand,d,toChest,u,v,a,b,x,y,z} of driver.arms) {
    const at=turn+(d>0?.28:PI-.28),h=sin(at)*.177;
    dest.set(x+.177*cos(at),y+h*.952,z-.045+h*.297).applyMatrix4(toChest).sub(arm.position);
    const l=min(a+b-.0005,max(abs(a-b)+.001,dest.length()));
    dest.normalize();
    const along=(l*l+a*a-b*b)/(2*l);
    pole.set(d*.585,-1,-.24);
    pole.addScaledVector(dest,-pole.dot(dest)).normalize().multiplyScalar(sqrt(max(0,a*a-along*along))).addScaledVector(dest,along);
    lower.copy(dest).multiplyScalar(l).sub(pole);
    arm.quaternion.setFromUnitVectors(u,pole.normalize());
    twist.setFromUnitVectors(v,lower.normalize());
    elbow.quaternion.copy(arm.quaternion).invert().multiply(twist);
    wrist.setFromEuler(euler.set(-1.52,-d*.075,d*.28+turn,'ZXY'));
    hand.quaternion.copy(twist).invert().multiply(wrist);
  }
}

export function populate(state,role,coat,mina,tae) {
  if(state.role===role&&state.coat===coat&&state.mina===mina&&state.tae===tae)return;
  Object.assign(state,{role,coat,mina,tae});
  const passengers=role==='player';
  const seats=[role,passengers&&mina?'mina':null,passengers&&tae?'tae':null];
  for(let i=0;i<3;i++){
    const current=state.occupants[i];
    if(current)current.model.visible=current.role===seats[i];
    if(!seats[i])continue;
    if(current?.role!==seats[i]){
      if(current){
        state.seated.remove(current.model);
        current.model.traverse(node=>{if(node.isSkinnedMesh)node.skeleton.dispose();});
      }
      state.occupants[i]=seatActor(state,seats[i],i);
    }
  }
  if(passengers)setOutfit(state.occupants[0].model,coat);
  for(const rider of state.occupants)if(rider?.model.visible)occupantShade(rider.model);
  state.uniforms.interior.value.z=seats[1]?1:0;
  state.uniforms.interior.value.w=seats[2]?1:0;
  if(role)steerHands(state.occupants[0],state.steering.rotation.z);
  state.uniforms.interior.value.x=role?1:0;
}

// The belt arrests the torso before the head reaches its peak. A shorter
// rearward travel models the seat back. Sample elapsed time directly to
// keep the same pose at a given instant across different display rates.
function restrained(rider,seat,hit){
  const t=hit?.age??1;
  const strength=hit&&t<.86?max(0,(hit.severity-.14)/.86):0;
  if(!strength&&!rider.recovering)return false;
  const {spine,chest,neck,rest}=rider;
  const u=t*(seat===0?1.09:seat===1?1:.955);
  const belt=strength*1.84*sin(u*14.3)*Math.exp(-u*6.95);
  const head=strength*2.33*sin(u*10.8)*Math.exp(-u*6.5);
  const z=strength?hit.along*(hit.along<0?.46:1):0,x=strength?-hit.across:0;
  const brace=seat===0?.83:1;
  spine.rotation.set(rest[0]+.109*z*belt*brace,0,.085*x*belt);
  chest.rotation.set(rest[1]+.069*z*belt*brace,.041*x*belt,.048*x*belt);
  neck.rotation.set(rest[2]+.24*z*head,.033*x*head,.159*x*head);
  rider.recovering=strength>0;
  return true;
}

export function steerCabin(state,angle,speed) {
  const a=-angle*3.18;
  state.steering.rotation.z=a;
  state.uniforms.interior.value.y=abs(speed);
  if(!state.role||!state.seated.visible)return;
  const driver=state.occupants[0];
  const moved=restrained(driver,0,state.contact);
  if(moved){
    // The shoulders moved in seat space. Reproject the rim into their
    // current parent space before solving both elbows, including on rebound.
    const parent=driver.arms[0].arm.parent;
    parent.updateWorldMatrix(true,false);
    for(const arm of driver.arms)arm.toChest.copy(parent.matrixWorld).invert().multiply(state.seated.matrixWorld);
  }
  if(moved||abs(a-state.lastTurn)>.002)steerHands(driver,a);
  seatedFace(driver.model,state.time,angle,state.contact);
  driver.head.rotation.y=angle*.51+.025*sin(state.time*1.4);
  driver.head.rotation.x=.016*sin(state.time*1.75)-state.skin.rotation.x*.38;
  if(state.role==='player'){
    for(let i=1;i<3;i++){
      const guest=state.occupants[i];
      if(guest?.model.visible){
        restrained(guest,i,state.contact);
        seatedFace(guest.model,state.time+i*1.51,guest.head.rotation.y,state.contact);
        guest.head.rotation.y=.115*sin(state.time*.55+i*4)-.09;
      }
    }
  }
  state.lastTurn=a;
}

// Cabin light is mostly indirect. Reuse each character's own clothing and skin
// shader and dim its exterior key without altering the on-foot actor material.
const seatedMaterials=new WeakMap();
function occupantShade(model) {
  model.traverse(mesh=>{
    if(!mesh.isMesh || mesh.material.userData.underRoof)return;
    const source=mesh.material;
    if(!seatedMaterials.has(source)) {
      const material=source.clone();
      material.userData.underRoof=true;
      material.customProgramCacheKey=()=>source.customProgramCacheKey()+'-under-roof';
      material.onBeforeCompile=(shader,renderer)=>{
        source.onBeforeCompile(shader,renderer);
        shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
          vec3 cabinView=normalize(vViewPosition);
          float silhouette=pow(1.-max(0.,dot(cabinView,normal)),2.);
          float cabinUp=clamp(dot(normal,vec3(.1,.87,.34)),0.,1.);
          // Blue light from the console and a warm rim from overhead streetlights.
          outgoingLight*=vec3(.168,.203,.233)*(.63+.34*cabinUp+.47*silhouette);
          outgoingLight+=diffuseColor.rgb*(vec3(.013,.034,.055)*(.98-.95*cabinUp)+vec3(.052,.027,.014)*silhouette);
          #include <opaque_fragment>
        `);
      };
      seatedMaterials.set(source,material);
    }
    mesh.material=seatedMaterials.get(source);
  });
}
