// Match panel displacement and material damage with one static vertex tag.
// Saves only carry impacts. Panel geometry is rebuilt from the undamaged mesh.
export const parts={frame:0,lid:1,core:2,grille:3,plate:4,lamp:5,splitter:6,pipe:7,slat:8};
const {min,max,abs,sign}=Math;
const ramp=t=>t<0?0:t>1?1:t*t*(3-2*t);
const ridge=(x,a,b)=>max(0,1-abs(x)/(x<0?a:b));

// Resolve a rail hit into shortening, one major hinge and a smaller return
// bend. The creases run obliquely across the sheet from the point of impact.
// Off-centre and narrow hits load the two frame rails unequally.
export function endPress(mark,{W,L,van,axle},src,dst,panels){
  const dir=sign(mark.z),front=dir>0,side=mark.x<-.035?-1:1;
  const yieldRatio=ramp((mark.depth-.061)/.265)*(1-.65*mark.slide);
  const width=mark.span*1.13,flat=.1+.245*yieldRatio*ramp((mark.span-.57)/.59);
  const reach=van?.735:front?1.17:.841;
  const hood=van?.63:front?1:.78;
  const shift=side*(.08+.19*abs(mark.x)/W);
  const load=u=>1-ramp((abs(u)/width-flat)/(1-flat));
  const registration=front?(van?.483:.397):.494;
  const tilt=yieldRatio*(.108+abs(mark.x)*.23)*side;
  for(let i=0,j=0;i<src.length;i+=3,j++){
    const x=src[i],y=src[i+1],z=src[i+2];
    const inboard=L-z*dir;
    if(inboard>reach||y>1.26)continue;
    const u=x-mark.x,part=panels?.[j]??0;
    const patch=load(u);
    if(!patch&&part!==parts.plate)continue;
    const arch=ramp((abs(x)-W+.47)/.29)*(1-ramp((abs(abs(z)-axle)-.28)/.33))*(1-ramp((y-.51)/.26));
    const sheet=1-ramp((y-(van?.94:.84))/(van?.32:.27));
    // Keep surfaces on the front carrier together. The neutral axis runs
    // through the rails. Windshield, axles and the passenger cell stay put.
    const travel=max(0,inboard-.079)/(reach-.079);
    const shortened=1-ramp(travel);
    const crush=mark.depth*sheet*patch*shortened*(1-.94*arch);
    let dx=crush*u*.083,dy=-crush*.028,dz=-crush*.925;
    if(part===parts.lid){
      const t=max(0,inboard)/hood,k=u*side;
      const hinge=.399+.107*k-.141*abs(k-.16);
      const crest=ridge(t-hinge,.237,.219);
      const fold=ridge(t-hinge-.254+.123*abs(u),.11,.185);
      const corner=ridge(k+.41-.31*t,.19,.115)*ridge(t-.429,.32,.37);
      const buckle=yieldRatio*crush;
      // Raise a released latch. The leading edge has a different path to
      // the end of the frame. The dark return below is actual geometry.
      const edge=ramp((abs(x)-W*.62)/.173);
      const pinch=ridge(t-.183+.27*k,.094,.109)*ridge(k+.09,.41,.69);
      dy=crush*.015+buckle*(.096+.607*crest+.157*fold-.162*corner+.093*shift*x-.136*pinch);
      dy*=1-.49*edge;
      dz+=buckle*(.092-.091*crest-.059*corner);
      dx-=buckle*(.056*corner+.045*crest)*side;
    }else if(part===parts.core){
      // Cooling fins stand behind the remaining cross member.
      dz-=crush*.037;
      dy-=crush*.043;
    }else if(part===parts.plate){
      // The stamped plate kinks once along the nearest crushed fixing and
      // hangs by the opposite screw. Its lettering stays on its bracket.
      const severity=mark.depth*load(-mark.x*.78);
      const fold=abs(x-max(-.19,min(.19,mark.x*.53)));
      const plane=load(-mark.x)+x*(load(.26-mark.x)-load(-.26-mark.x))/.52;
      const force=mark.depth*max(0,min(1,plane));
      dz=-min(.928*force,crush*.92)+severity*yieldRatio*(fold*.135-.019);
      dy=-severity*(.047+.074*yieldRatio)-x*tilt*load(-mark.x*.71);
      dx=severity*(.057*side+tilt*(y-registration));
    }else if(part===parts.lamp){
      // The lamp carrier pivots at the outboard mounting tab. The optic
      // bowls, lens, DRL and reflector move as one assembly.
      const lean=(.75-abs(x))*yieldRatio;
      dy-=crush*(.07+lean*.31)*yieldRatio;
      dz+=crush*(.021+.08*lean);
      dx-=crush*.047*sign(x)*yieldRatio;
    }else if(part===parts.splitter){
      const flex=ridge(u-.24*side,.47,.28);
      dy-=crush*yieldRatio*(.045+.108*flex);
      dz+=crush*yieldRatio*.027;
    }else if(part===parts.pipe){
      const force=mark.depth*load(sign(x)*.55-mark.x);
      dy=-force*.084;dz=-force*.838;dx=force*.085*side;
    }else{
      const beam=ramp((y-.215)/.13)*(1-ramp((y-.47)/.131));
      const joint=ridge(u+.068*side+(y-.4)*shift,.39,.28);
      const upper=ramp((y-.522)/.189);
      const torn=yieldRatio*crush;
      // Sheet metal folds against the reinforcement rather than stretching
      // uniformly from the wheels to the top of the fender.
      dy+=torn*(.074*joint-.078*upper-.031*beam);
      dz-=torn*(.044*joint-.019*beam);
      if(part===parts.slat){
        const k=Math.floor((y-.035)*24);
        const kink=ridge(u-.074*side*(k%4-2),.19,.265);
        dy+=torn*((k%3-1)*.111*kink-.062);
        dz+=torn*.068*kink;
      }
    }
    dst[i]+=dx;
    dst[i+1]+=dy;
    dst[i+2]+=dir*dz;
  }
}

// An underdamped latch takes a few frames to catch up with the compressed
// rails. Only the rise of the folded sheet is delayed, never bumper travel.
export function recoil(age){
  if(age<0||age>=.69)return 0;
  return -.72*Math.cos(34*age)*Math.exp(-9*age)*(1-ramp((age-.42)/.27));
}

// Project the outer shell onto narrow strips across the bumper. A profile
// needs the intersections of long triangle edges as well as their endpoints.
// A pole can then sit inside a local dent without passing through an intact
// corner or a license plate which bridges two adjacent folds.
export function bumperProfile(bumper,{W,L},p,indices,reset=true){
  const count=21,scale=count/(2*W),limit=L-.57;
  const front=bumper.frontProfile??=new Float32Array(count);
  const rear=bumper.rearProfile??=new Float32Array(count);
  if(reset){front.fill(limit);rear.fill(limit);}
  for(let i=0;i<p.length;i+=3){
    const z=p[i+2];
    if(abs(z)<limit)continue;
    const k=max(0,min(count-1,Math.floor((p[i]+W)*scale)));
    if(z>0)front[k]=max(front[k],z);else rear[k]=max(rear[k],-z);
  }
  function cut(a,b){
    const za=p[a+2],zb=p[b+2];
    if(abs(za)<limit&&abs(zb)<limit)return;
    const ua=(p[a]+W)*scale,ub=(p[b]+W)*scale;
    if(ua===ub)return;
    const start=max(1,Math.ceil(min(ua,ub))),end=min(count-1,max(ua,ub));
    for(let k=start;k<=end;k++){
      const z=za+(k-ua)*(zb-za)/(ub-ua);
      const side=z>0?front:rear;
      side[k-1]=max(side[k-1],abs(z));side[k]=max(side[k],abs(z));
    }
  }
  for(let i=0;i<indices.length;i+=3){
    const a=3*indices[i],b=3*indices[i+1],c=3*indices[i+2];
    if(abs(p[a+2])<limit&&abs(p[b+2])<limit&&abs(p[c+2])<limit)continue;
    cut(a,b);cut(b,c);cut(c,a);
  }
}
