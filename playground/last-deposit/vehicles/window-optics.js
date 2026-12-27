// These are rest-space results on the actual panes, never a full-screen
// overlay. The driver's eyes, wipers, damage and side windows can all move.
export const windowOpticsGLSL=/* glsl */ `
uniform vec4 filmMotion; // blade clock, time, air speed, moving runoff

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

void interiorOptics(vec3 p,vec4 part,vec2 uv,vec4 film,inout vec3 light,inout float alpha){
  if(rainFilm<.018)return;
  bool front=abs(part.z+2.)<.1;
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
  // A meniscus forms a dark upper bevel and a small, bright inverted
  // highlight. Take its colour from the current street rather than a white
  // light source, so e.g. the night sky does not bleach the entire glass.
  vec3 sky=textureLod(streetCube,normalize(vec3(n.x,.71+n.y,.35)),3.25).rgb*streetStrength;
  sky=sky/(1.+sky);
  float glint=smoothstep(.065,.62,.48*n.x-n.y);
  float edge=clamp(dot(n,n)*1.8,0.,1.);
  float bead=coverage*(.26+.49*edge);
  float wake=rainFilm*raised*(.1+.9*film.b);
  vec3 bright=vec3(.15,.2,.25)+1.24*sky;
  light=vec3(.005,.012,.019)+bright*(glint*edge+.18*wake);
  float tint=part.z< -2.5?.106:.057;
  alpha=clamp(tint+bead+.19*wake,.05,.9);
}
`;
