// Use the existing normalized channels for metric distances, one per
// vertex. The widest glass half and longest raked screen both fit in 1 m.
// Damage retains these rest coordinates so the border follows the pane.
export function windscreenEdges(uv,first,rows,end){
  let k=first;
  for(const row of rows){
    const edge=row.at(-1)[0];
    for(const [x,,z] of row){
      uv[k++]=Math.abs(edge-x);
      uv[k++]=end-z;
    }
  }
}

// A short upright hatch and a long, raked saloon backlight need a
// different pitch. Parameterise along the actual bent centreline. The
// second channel holds normalised arc length, independent of trunk damage.
export function rearScreenEdges(uv,first,rows){
  const arc=[0];
  for(let i=1;i<rows.length;i++){
    const [,y,z]=rows[i][0],[,py,pz]=rows[i-1][0];
    arc.push(arc[i-1]+Math.hypot(y-py,z-pz));
  }
  const length=arc.at(-1);
  for(let i=0;i<rows.length;i++){
    const edge=rows[i].at(-1)[0];
    for(const [x] of rows[i]){
      uv[first++]=Math.abs(edge-x);
      uv[first++]=arc[i]/length;
    }
  }
}

// These are rest-space results on the actual panes, never a full-screen
// overlay. The driver's eyes, wipers, damage and side windows can all move.
export const windowOpticsGLSL=/* glsl */ `
uniform vec3 cabinEye;
uniform vec4 filmMotion; // blade clock, time, air speed, moving runoff

// The opaque ceramic border, copper traces and silver bus bars sit
// beneath the outer reflecting surface. Filter sub-pixel conductors over
// the footprint so they fade into the tint instead of flickering in motion.
void ldRearPane(vec2 q,vec3 p,float incidence,float sun,float wet,
                inout vec3 light,inout float opacity){
  float upright=halfSize.y>2.45?1.:0.;
  float foot=q.y+.021*p.x*p.x;
  float edge=min(q.x,min(foot*.78,(1.-q.y)*.71));
  float seal=1.-smoothstep(.018,.024,edge);
  float band=1.-smoothstep(.021,.045,edge);
  vec2 cells=vec2(p.x*.9,q.y)*157.;
  cells.x+=.5*mod(floor(cells.y),2.);
  float dots=1.-smoothstep(.19,.31,length(fract(cells)-.5));
  float farDots=smoothstep(.42,.96,fwidth(cells.y));
  float frit=max(seal,band*mix(dots,.23,farDots));
  float stripe=foot*mix(15.,20.,upright);
  float px=max(.016,fwidth(stripe));
  float wire=(1.-smoothstep(.0,px*.64,abs(fract(stripe+.5)-.5)))*min(1.,.031/px);
  float bus=1.-smoothstep(.002,.004+fwidth(q.x)*.39,abs(q.x-.039));
  wire=max(wire,.59*bus)*smoothstep(.03,.037,q.x)*smoothstep(.031,.068,edge);
  // The lamination reduces transmission more strongly than reflection.
  // Deep charcoal edges still carry broad reflected building highlights.
  float tint=.796+.076*(1.-incidence)+.039*wet+.068*frit;
  opacity=max(opacity,min(.976,tint));
  light=light*vec3(.75,.879,.84)*(.925-.56*frit);
  light=mix(light,vec3(.116,.061,.036)*(.22+.78*sun),wire*.56);
}

// Invert the sprung blade's transform. The curved rubber is offset from its
// hinge, so the angle of the pixel is not the angle of the arm. Return the
// time since its latest crossing (including the return stroke), the bead
// pushed along the lip, and the thin ridge left at the end of the stroke.
vec3 ldBlade(vec2 p,float base){
  float r=length(p);
  float t=clamp((.378-sqrt(max(0.,r*r-base*base)))/.296,-1.,1.);
  float h=base+(.013*t*t-.023*t)/bladePitch.x;
  float u=sqrt(max(.0001,r*r-h*h));
  float theta=atan(p.y,p.x)-atan(h,u);
  float arc=r*theta,endArc=r*1.104;
  float span=smoothstep(.074,.092,u)*(1.-smoothstep(.666,.685,u));
  float clears=span*smoothstep(-.006,.004,arc)*(1.-smoothstep(endArc-.004,endArc+.006,arc));
  // The arm travels through .552 * (1 - cos(2*pi*t/1.21)) radians.
  float crossing=.19257748*acos(clamp(1.-theta/.552,-1.,1.));
  float now=filmMotion.x,back=1.21-crossing;
  float previous=now>=back?back:now>=crossing?crossing:back-(1.34+(1.-rainFilm)*4.2);
  float age=mix(2.8,now-previous,clears);
  float gap=abs(dot(p,vec2(-sweep.y,sweep.x))-h);
  float lip=span*step(.02,dot(p,sweep))*(1.-smoothstep(.004,.018,gap));
  float ridge=max(span*(1.-smoothstep(.002,.012,abs(arc-endArc))),
    (1.-smoothstep(.002,.012,abs(u-.677)))*smoothstep(.01,.05,arc)*step(arc,endArc));
  return vec3(age,lip,ridge);
}

// Stagger new bead arrivals. Their centres stay fixed to the glass until
// they grow heavy enough to run. A pass clears even a half-formed drop.
vec3 ldDrop(vec2 q,float age,float clock){
  vec2 cell=floor(q),local=fract(q);
  vec2 a=ldfNoise(cell+17.37),b=ldfNoise(cell+62.53);
  float life=fract(clock*.5+b.y);
  float born=smoothstep(-.025,.035,age-2.*life)*smoothstep(.0,.047,life);
  float radius=(.058+.173*a.x*a.x)*(.65+.48*life);
  float run=filmMotion.w*smoothstep(.31,.96,life)*step(.61,a.x);
  vec2 d=local-vec2(.24+.52*b.x,.32+.38*a.y);
  d.y+=run*(.147-.249*filmMotion.z);
  d.y/=1.23+.75*run;
  float shape=1.-smoothstep(radius*.66,radius+.022,length(d));
  return vec3(d/radius,1.)*(shape*born*(1.-smoothstep(.91,1.,life)));
}

// A few larger beads join and leave narrow rivulets in the unswept glass.
// Each track meanders with position, so its tail follows the same path.
vec3 ldRunoff(vec2 q,float clock){
  vec2 column=ldfNoise(vec2(floor(q.x*19.),31.2));
  float slide=clock*(.125+.125*floor(column.y*3.));
  float h=q.y*2.58+column.x+slide;
  vec2 track=ldfNoise(vec2(floor(q.x*19.),mod(floor(h),8.)));
  float wave=.044*sin(q.y*39.+column.y*20.)+.013*sin(q.y*126.);
  vec2 d=vec2(fract(q.x*19.)-.18-.64*track.x+wave,fract(h)-.22);
  float tail=smoothstep(0.,.014,d.y)*(1.-smoothstep(.028,.26*track.y+.029,d.y));
  vec2 tip=d*vec2(12.,57.);
  float head=1.-smoothstep(.73,1.1,length(tip));
  float thread=tail*(1.-smoothstep(.008,.041,abs(d.x)));
  return smoothstep(.3,.52,track.y)*(vec3(tip,1.)*head+vec3(d.x*21.,.0,.39)*thread);
}

// Use metre distances from the actual left/right and lower windscreen
// edges, interpolated by the glass mesh. The frit is bonded to both faces.
float ldBond(vec2 border,vec3 p){
  float edge=min(border.x,border.y);
  float header=bladePitch.z+.025-p.z;
  float top=halfSize.y>2.45?.912:halfSize.x>.94?.95:.845;
  float roof=top-header;
  float sensor=max(abs(p.x)-.078,roof-.103);
  float seal=min(min(edge,roof*.62),sensor+.006);
  vec2 dotUV=vec2(p.x,header)*271.;
  dotUV.x+=.5*mod(floor(dotUV.y),2.);
  float visible=1.-smoothstep(.44,.95,max(fwidth(p.x),fwidth(header))*271.);
  float density=1.-smoothstep(.013,.049,seal);
  float mesh=1.-smoothstep(density*.38,density*.38+.135,length(fract(dotUV)-.5));
  return max(1.-smoothstep(.006,.014,seal),density*mix(.29,mesh,visible));
}

// A ray reflected into the cabin intersects the upper dashboard. A small
// top view of the actual grilles, instrument hood and demister apertures
// occupies otherwise unused plate-atlas space. This follows the eye as
// it moves and requires neither a scene copy nor a mirror render.
vec3 ldCapImage(vec3 p,vec3 surface,sampler2D artwork,float sun,float dirt){
  bool van=halfSize.y>2.45;
  vec3 ray=reflect(normalize(p-cabinEye),normalize(surface));
  float d=(p.y-(van?1.014:.872))/max(.15,-ray.y);
  vec2 where=(p+ray*d).xz;
  float z0=van?1.284:.559,z1=van?2.067:halfSize.x>.94?1.222:1.209;
  float t=(where.y-z0+.038*where.x*where.x)/(z1-z0);
  vec2 q=vec2(.5+.61*where.x,t);
  vec2 fade=smoothstep(vec2(.0),vec2(.034,.082),min(q,1.-q));
  vec2 uv=vec2(6.,390.)+clamp(q,0.,1.)*vec2(110.,109.);
  vec3 imprint=textureLod(artwork,vec2(uv.x/1024.,1.-uv.y/512.),.47).rgb;
  float view=smoothstep(.21,.79,-ray.y)*smoothstep(-.005,.051,d);
  float amount=(.068+.39*sun)*fade.x*fade.y*view*(.96+.075*dirt);
  return imprint*amount;
}

void interiorOptics(vec3 p,vec4 part,vec2 uv,vec4 film,vec2 border,vec3 localN,vec3 worldRay,
                    sampler2D artwork,float daylight,inout vec3 light,inout float alpha){
  bool front=abs(part.z+2.)<.1;
  float rim=front?ldBond(border,p):0.;
  float polar=front?smoothstep(.445,.91,(bladePitch.z-p.z)/bladePitch.x):0.;
  vec3 reflection=vec3(0.);
  if(front)reflection=ldCapImage(p,localN,artwork,daylight,film.a-.5);
  else if(part.z< -2.5){
    // The illuminated dash strip leaves an oblique return in the door glass.
    vec3 eyeRay=reflect(normalize(p-cabinEye),normalize(localN));
    float depth=(halfSize.y>2.45?1.27:.54)-p.z;
    vec3 hit=p+eyeRay*depth/max(.12,eyeRay.z);
    float gap=abs(hit.y-(halfSize.y>2.45?.908:.761));
    float stripe=(1.-smoothstep(.001,.009,gap))*(1.-smoothstep(.47,.77,abs(hit.x)));
    reflection+=vec3(.036,.17,.224)*stripe*step(.01,depth)*smoothstep(.13,.28,eyeRay.z);
  }
  if(rainFilm>.018){
    vec3 clean=vec3(2.8,0.,0.);
    if(front){
      float uphill=(bladePitch.z-p.z)/bladePitch.x;
      vec3 a=ldBlade(vec2(.638-p.x,uphill),.092/bladePitch.x);
      vec3 b=ldBlade(vec2(-.036-p.x,uphill),.079/bladePitch.x);
      clean=vec3(min(a.x,b.x),max(a.yz,b.yz));
      uv=vec2(p.x,uphill);
    }
    float t=filmMotion.y;
    float age=max(0.,clean.x);
    float fill=(1.-exp(-age*(.92+.66*filmMotion.z)))*rainFilm;
    float raised=clean.y+.58*clean.z;
    float filmWeight=min(1.,.063*rainFilm+.73*fill+raised*.85*rainFilm);
    vec3 drop=ldDrop(uv*vec2(54.,45.),age,t)*rainFilm;
    if(filmMotion.w>.5){
      drop+=ldRunoff(uv,t)*smoothstep(.07,.5,age)*rainFilm*(1.-.75*filmMotion.z);
    }
    vec2 n=(film.rg-.502)*2.*filmWeight+drop.xy;
    float coverage=clamp(film.b*filmWeight+drop.z,0.,1.);
    // The meniscus forms a dark upper rim and an inverted highlight.
    // Its direction follows the driver, picking up different nearby lights
    // as the car turns.
    vec3 right=normalize(cross(worldRay,vec3(0.,1.,0.)));
    vec3 high=cross(right,worldRay);
    vec3 probe=normalize(worldRay+right*(.81*n.x)+high*(.37-.86*n.y));
    vec3 sky=textureLod(streetCube,probe,1.08).rgb*streetStrength;
    sky=sky/(1.+.56*sky);
    float glint=smoothstep(.051,.51,.35*n.x-n.y);
    float edge=clamp(dot(n,n)*1.8,0.,1.);
    float bead=coverage*(.22+.47*edge);
    float wake=rainFilm*raised*(.12+.88*film.b);
    float flash=smoothstep(.33,.76,.32*n.x-n.y)*(1.-smoothstep(.47,1.,abs(n.x)));
    vec3 bright=vec3(.081,.113,.168)+1.73*sky;
    light=vec3(.005,.012,.019)+bright*(glint*edge+.16*wake)+flash*sky*.58;
    float tint=part.z< -2.5?.116:.068;
    alpha=clamp(tint+bead+.18*wake,.05,.92);
  }
  alpha=clamp(alpha+.085*polar,0.,.945);
  light+=reflection/max(.115,alpha)*.35;
  light=mix(light,vec3(.003,.005,.007),rim*.965);
  alpha=mix(alpha,.981,rim);
}
`;
