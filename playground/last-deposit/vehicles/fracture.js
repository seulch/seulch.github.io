// Rest-space safety glass. No material, sampler or per-frame JS state of its own.
// halfSize = half width and half length. The lamp footprint matches damage.js.
export const fractureGLSL = /* glsl */ `
float fractureLampLoss(float side,float end,vec4 hit,vec2 halfSize){
  // Keep a healthy light on the other side, except when a broad, centered
  // head-on impact reaches both inboard ends of the lightbar.
  float u=(hit.x-side*halfSize.x*.675)/(hit.w*.86+.17);
  float v=(hit.y-end*halfSize.y)/.58;
  float energy=hit.z*.42*(1.-.81*min(1.,u*u+v*v));
  return smoothstep(.095,.251,energy);
}
vec2 ldfNoise(vec2 v){
  vec3 p=fract(v.xyx*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.xx+p.yz)*p.zy);
}

// Integrate a thin fissure over the pixel footprint. At driving distance a
// hairline loses contrast instead of growing into a thick painted stripe.
float ldfLine(float d,float width,float px){
  return (1.-smoothstep(max(0.,width-px*.61),width+px*.61,d))*min(1.,width*1.65/px);
}

// Tempered safety glass dices into small, individually tilted fragments. Two
// nearest scattered nuclei give the boundary, the closest one its glint.
vec2 ldfChips(vec2 q,float grain,float px,float seed){
  vec2 site=mat2(.92,.392,-.392,.92)*q/grain+seed;
  vec2 cell=floor(site), f=site-cell;
  float first=5., second=5., glint=0.;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
    vec2 o=vec2(float(i),float(j)), r=ldfNoise(cell+o);
    vec2 u=o+.04+.92*r-f;
    float d=dot(u,u);
    if(d<first){second=first;first=d;glint=r.x;}
    else second=min(second,d);
  }
  float edge=(sqrt(second)-sqrt(first))*grain;
  float thin=ldfLine(edge,.060*grain,px);
  float lod=smoothstep(.20,.67,px/grain);
  return mix(vec2(thin,glint*glint),vec2(.11,.28),lod);
}

// Piecewise planar distortion. Fracture paths kink at irregular intervals,
// even on adjacent cracks. There is no repeating wave along a fissure.
vec2 ldfKink(vec2 p){
  vec2 b=floor(p), f=fract(p);
  return ldfNoise(b)*(1.-max(f.x,f.y))+ldfNoise(b+1.)*min(f.x,f.y)
    +ldfNoise(b+step(f.yx,f.xy))*abs(f.x-f.y)-.5;
}

// Rest coordinates keep gouges pinned to individual panels even when the
// damaged sheet moves under the vehicle suspension. Lateral impact wear is
// handled separately below. This path runs only on displaced end surfaces.
void finishImpact(vec3 p,vec4 bend,vec4 part,vec2 halfSize,float flake,
                  inout vec3 paint,inout float scuff,inout vec2 slope){
  float crush=abs(bend.z);
  if(crush<.034||abs(p.z)<halfSize.y-1.21)return;
  float kind=floor(bend.w+.5);
  if(kind==2.||kind==7.)return;
  float load=smoothstep(.043,.37,crush);
  float forward=sign(p.z);
  vec2 uv=vec2(p.x,p.y);
  float under=halfSize.y-abs(p.z);
  float hood=float(kind==1.);
  uv.y=mix(uv.y,under,hood);
  vec2 wave=ldfKink(uv*vec2(6.,16.)+vec2(forward,1.));
  vec2 dirt=ldfNoise(floor(uv*vec2(94.,157.)));
  float chip=.54*flake+.38*(dirt.x-.5)+.22*wave.y;
  if(kind==10.){
    // Interleaved aluminium channels and dark returns on the exposed
    // condenser. Integrate the fine fins to grey as they recede.
    float spacing=p.y*96.+.39*wave.x;
    float fin=abs(fract(spacing)-.5);
    float bars=abs(fract(p.x*78.+.24*wave.y)-.5);
    float sharp=1.-smoothstep(.3,.9,fwidth(spacing));
    float level=.23+.65*(1.-smoothstep(.06,.175,fin))+.23*(1.-smoothstep(.1,.43,bars));
    paint*=mix(.27,level,sharp)*(.41+.47*dirt.x);
    slope+=.15*sharp*vec2(bars-.25,sign(fract(spacing)-.5));
    return;
  }
  if(forward>0.&&rupture.z>.02){
    float failed=rupture.z*smoothstep(.12,.324,crush);
    float dx=(p.x-rupture.x)*rupture.y;
    float jaw=p.y-.39;
    float notch=dx+.28*jaw+.049*wave.y+.01*chip;
    if((kind==9.||kind==3.||kind==8.)&&abs(p.x)<.596&&p.y>.197&&p.y<.601){
      // A torn thermoplastic cover reveals the cooling pack and bar.
      // Agree across stacked surfaces, then shear each remaining slat
      // at a different point on its moulded end.
      float top=.112-.155*abs(notch-.031)+wave.x*.074;
      float bottom=.136-.135*abs(notch+.096)+wave.y*.037;
      float width=.308-.61*abs(jaw)+.042*wave.x;
      float barb=.053*(1.-smoothstep(.01,.067,abs(notch+.13+.62*jaw)));
      float margin=max(max(jaw-top,-jaw-bottom),abs(notch)-width)+.006*chip+barb;
      float edge=margin+(1.-failed)*.175;
      if(kind==8.){
        float band=floor((p.y+.011)*25.);
        float split=abs(notch+.063*sin(band*8.4)+.067*jaw+.003*chip);
        edge=split-(.025+.118*abs(sin(band*8.3)))*failed;
      }
      if(edge<0.)discard;
      float lip=failed*(1.-smoothstep(.001,.012,edge));
      paint=mix(paint,vec3(.22,.212,.201),lip*(.4+.46*dirt.y));
      scuff=max(scuff,lip);
    }
    if(kind==6.){
      // The torn edge of the undertray runs at an angle through its
      // black backing and colour strip, following both during recoil.
      float gap=abs(dx-.076+.62*(p.y-.149)-.39*under+.019*wave.x+.009*chip);
      if(gap<.047*failed)discard;
      paint*=1.-failed*(.38+.57*dirt.x);
    }
    if(kind==11.||(kind==5.&&part.z< -4.5)){
      // Shear only where the housing has bottomed out. Keep the dark
      // housing intact behind the fractured clear cap and loose cups.
      float u=abs(p.x)-clamp(.47+.37*abs(rupture.w),.46,.666);
      float y=p.y-(halfSize.x>.977?.762:.637);
      float side=p.x>0.?1.:-1.;
      float jag=u+side*(.57*y+.054*wave.x+.036*wave.y+.009*chip);
      float cut=abs(jag)+.83*abs(y+.011*wave.y);
      float threshold=(kind==11.?.096:.136)*failed;
      if(cut<threshold)discard;
      if(kind==11.){
        float oxide=failed*(.23+.74*dirt.y);
        paint*=1.-oxide;
        scuff=max(scuff,oxide);
      }
    }
  }
  if(kind==5.&&forward<0.&&load>.42&&part.z< -4.5){
    vec2 hit=vec2(abs(p.x)-.537,p.y-.69);
    if(length(hit*vec2(1.,2.6))+.054*wave.x+.012*chip<.13*load)discard;
  }
  if(part.z<-.5||kind==4.)return;
  // Deformation exposes primer with a brighter narrow metal edge, dirt
  // transferred by the other body and pairs of torn longitudinal scratches.
  float u=uv.x,v=uv.y;
  vec2 grit=ldfNoise(floor(vec2(u*12.,v*343.)));
  float scrape=.6*grit.x+.32*dirt.y+.31*flake+.17*wave.x;
  float m=abs(v-.433+.127*abs(u-.12)+.047*wave.x+.014*wave.y);
  float split=abs(v-.204+.33*abs(u+.15)+.018*wave.x);
  float third=abs(v-.307-.13*u+.18*abs(u-.074)+.021*wave.y);
  float fold=min(m,min(split,third));
  if(hood<.5){
    float slash=abs(v-.512-.038*u+.018*wave.x);
    float rake=abs(v-.38+.17*abs(u-.28)+.009*wave.y);
    float tear=abs(v-.656+.074*abs(u)+.014*wave.x);
    fold=min(slash,min(rake,tear));
  }
  float line=1.-smoothstep(.0004,.008,fold+.004*chip);
  float scar=1.-smoothstep(.006,.05,fold+.013*chip);
  float paintLoss=load*(.045+.955*scar)*smoothstep(.58,.94,scrape+.18*line);
  float metal=load*line*smoothstep(.26,.802,scrape);
  float gritField=load*scar*smoothstep(.24,.89,scrape);
  float mask=clamp(1.49*paintLoss+.27*gritField+.37*metal,0.,1.);
  vec3 primer=mix(vec3(.013,.017,.02),vec3(.116,.108,.09),smoothstep(.34,.85,scrape));
  paint=mix(paint,primer,mask);
  paint=mix(paint,vec3(.44,.426,.38),metal*.72);
  slope+=vec2(wave.x*.12+chip*.27,wave.y*.19+sign(chip)*.084)*load*(.047+.953*scar);
  scuff=max(scuff,.79*mask+.18*load*scar);
}

// Sharp broken ridges over the broader, geometry-driven door intrusion.
// The narrow abraded highlights follow the same stamped steel as the dent.
void applyPanelCrease(vec3 p,vec4 hit,vec2 halfSize,float drag,float flake,
                      inout vec3 dye,inout vec2 slope,inout float scuff){
  if(abs(hit.x)<halfSize.x-.002||hit.z<.18||abs(p.x-hit.x)>.15)return;
  float u=p.z-hit.y;
  float w=1.-smoothstep(.22,1.,abs(u)/hit.w);
  float t=smoothstep(.18,.85,hit.z)*w*(1.-.46*drag);
  if(t<.007||p.y<.234||p.y>.858)return;
  vec2 q=vec2(u,p.y-.525);
  vec2 curl=ldfKink(q*vec2(6.2,7.7)+hit.xy);
  float rise=.097*u-.022*sin(7.*u+sign(hit.x));
  float dent=q.y-rise+.044*curl.x;
  float lower=q.y+.152+.086*u+.039*curl.y;
  float rake=q.y-.12-.14*abs(u+.24)+.017*curl.x;
  float slit=min(abs(dent),min(abs(lower),abs(rake)));
  float bend=(1.-smoothstep(.012,.121,abs(dent)))-
             .57*(1.-smoothstep(.0,.086,abs(lower)));
  float edge=1.-smoothstep(.001,.019,slit);
  float cut=(1.-smoothstep(.0008,.0061,abs(slit+.002*flake)))*
             smoothstep(-.19,.39,flake+.88*curl.y);
  float fold=sign(dent)*(1.-smoothstep(.0,.097,abs(dent)))+
             .54*sign(lower)*(1.-smoothstep(.0,.079,abs(lower)))+
             .44*sign(rake)*(1.-smoothstep(.0,.078,abs(rake)));
  t*=smoothstep(.234,.317,p.y)*(1.-smoothstep(.723,.858,p.y));
  dye*=1.-t*(.23*bend+.20*edge+.092*curl.y);
  dye=mix(dye,vec3(.32,.32,.30),t*cut*.75);
  slope+=t*vec2(.091*curl.x,.32*fold+.053*curl.y);
  scuff=max(scuff,t*(.31*edge+.35*cut+.062));
}

// A laminated pane holds together. Radial cracks follow broken, kinked
// trajectories. Cross-cracks meet at shared joints on the rays, but many
// sectors have missing links and only a few longer branches reach the edge.
float ldfStar(vec2 q,float seed,float count,float width,float px){
  float r=length(q);
  vec2 dent=ldfKink(q*10.7+seed);
  vec2 nick=ldfKink(q*34.5+seed+15.);
  q+=(.038*dent+.011*nick)*smoothstep(.004,.23,r);
  width*=(1.+.79*nick.y-.35*r);
  r=length(q);
  float a=count*fract(atan(q.y,q.x+.000001)*.15915494+seed);
  float k=floor(a);
  if(fract(a)<.12+.76*ldfNoise(vec2(k,seed)).x)k-=1.;
  // Wrap the ray indices so the polar seam has exactly the same topology.
  vec2 i=mod(vec2(k,k+1.),count);
  vec2 left=ldfNoise(vec2(i.x,seed)),right=ldfNoise(vec2(i.y,seed));
  vec2 angle=vec2(a-k-.12-.76*left.x,k+1.12+.76*right.x-a);
  float u=angle.x/(angle.x+angle.y);
  float arc=r*6.2831853/count;
  vec2 edge=arc*angle;
  float dist=min(edge.x,edge.y);
  float reach=.41+.62*(edge.x<edge.y?left.y:right.y);
  float radial=ldfLine(dist,width,px)*(1.-smoothstep(reach-.09,reach,r));
  // A shallow secondary break starts at a random position on the main crack.
  float fork=r-(.10+.38*left.x);
  float branch=ldfLine(abs(edge.x-fork*(.095+.19*right.y)),width*.62,px);
  branch*=step(.34,left.y)*smoothstep(0.,.009,fork)*(1.-smoothstep(.10,.21+.15*right.x,fork));
  float band=floor(sqrt(r)*5.4);
  vec2 pair=vec2(ldfNoise(vec2(i.x+71.,seed+band)).x,ldfNoise(vec2(i.y+71.,seed+band)).x);
  vec2 t=(band+.15+.70*pair)/5.4;
  float chord=mix(t.x*t.x,t.y*t.y,u);
  // Interpolate the endpoints as a chord rather than a perfect concentric ring.
  chord*=1.-angle.x*angle.y*(19.74/(count*count));
  float limit=.41+.62*min(left.y,right.y);
  float link=ldfLine(abs(r-chord),width*.72,px)*step(chord*.93,pair.x);
  link*=1.-smoothstep(limit-.12,limit-.025,chord);
  return max(radial,max(.81*branch,.87*link));
}

// hit = local contact X/Z, normalized crush depth and zone width (metres).
void applyFracture(vec3 p,vec4 part,vec4 hit,vec2 halfSize,inout vec3 light,inout float alpha,float cockpit){
  if(hit.z<=.27)return;
  bool lens=part.z< -4.5;
  bool pane=part.z< -.5;
  bool emitter=(part.w>.5&&part.w<3.5)||(part.w>7.5&&part.w<9.5)||part.w>15.5;
  bool van=halfSize.y>2.45;
  if(!pane&&!emitter)return;
  float seed=fract(dot(hit.xy,vec2(.671,.823))+hit.w*.417)*43.319;
  vec2 rnd=ldfNoise(vec2(seed,hit.z));
  vec2 delta;
  float extent,stress;
  bool tempered=false;
  if(lens||emitter){
    if(abs(p.z)<halfSize.y-.425||p.y<.525||p.y>.868)return;
    // The bridge above the plate has its own ribbon circuit. An impact
    // there can interrupt it even if one outboard lamp still works.
    if(abs(p.x)<.296){
      if(emitter&&p.z<0.&&part.w>1.5&&part.w<2.5&&hit.y<0.){
        float u=(p.x-hit.x)/hit.w;
        float reach=hit.z*(1.-smoothstep(.17,.89,abs(u)));
        float lane=floor(p.x*31.);
        float tear=smoothstep(.42,.91,reach+.19*ldfNoise(vec2(lane,8.)).x);
        light*=1.-.993*tear;
      }
      return;
    }
    float loss=fractureLampLoss(sign(p.x),sign(p.z),hit,halfSize);
    if(loss<.018)return;
    // The impact point of a corner strike sits at the outside of the lens.
    // Extinguish individual projector bowls, not half of each light bulb.
    float center=clamp(.56+.66*(abs(hit.x)-.56),.382,.724);
    float y=p.z<0.?.701:(van?.758:.633);
    delta=vec2(abs(p.x)-center,p.y-y-.028*(rnd.y-.5));
    if(emitter){
      float unit=abs(p.x);
      if(part.w>15.5)unit=.459+clamp(floor((unit-.459)/.101+.5),0.,2.)*.101;
      float cutoff=.17+.64*min(1.,abs(unit-center)/.32);
      float failed=smoothstep(cutoff-.10,cutoff+.064,loss);
      light*=mix(1.-.18*loss,part.w>15.5?.0018:.009,failed);
      return;
    }
    stress=sqrt(loss);
    extent=.055+stress*.145;
  }else{
    bool side=part.z< -2.5;
    bool front=part.z< -1.5;
    float atEnd=smoothstep(halfSize.y-.83,halfSize.y-.24,abs(hit.y));
    if(side){
      if(hit.x*p.x<.15||atEnd>.89)return;
      stress=smoothstep(.36,.85,hit.z)*(1.-atEnd);
      // A low pressure point near the beltline. Keep it clear of the thick
      // A/C pillars where a side strike can project outside a tapered window.
      float z=clamp(hit.y*.91,van?-2.10:-1.12,van?1.51:.61);
      float y=van?1.13+.38*rnd.y:1.002+.117*rnd.y;
      delta=vec2(p.z-z,p.y-y);
      tempered=true;
      extent=.12+.388*stress;
    }else{
      if(atEnd<.10||(front?hit.y<0.:hit.y>0.))return;
      stress=atEnd*smoothstep(front?.445:.39,.965,hit.z);
      // Use the actual rake of each screen as the vertical coordinate. The
      // van's nearly vertical backlight needs a separate, height-based basis.
      float across=clamp(hit.x*.67+.11*(rnd.x-.5),-.58,.58);
      float v=front?((van?2.04:1.20)-p.z)*(van?1.39:1.15)
                   :(van?p.y-.945:(p.z+(halfSize.x>.94?1.842:1.757))*1.105);
      delta=vec2(p.x-across,v-(.136+.236*rnd.y));
      tempered=!front;
      extent=.155+(.437+.204*rnd.x)*stress;
    }
    if(stress<.006)return;
  }

  // Derivatives are taken on the unwarped sheet. Keep expensive cellular
  // detail confined to a small fracture patch and fade it at distance.
  float px=max(.00016,max(length(dFdx(delta)),length(dFdy(delta))));
  float r=length(delta)/extent;
  if(r>1.||px>.052)return;
  float fade=smoothstep(0.,.19,stress)*(1.-smoothstep(.018,.052,px));
  float edge=1.-smoothstep(.68,1.,r);
  float width=lens?.00096:.00128+.00069*stress;
  float spokes=lens?9.:(tempered?12.:16.);
  bool cabin=cockpit>.5&&!lens;
  // From inside the car the dark split beside the silver fracture has to
  // resolve against bright pavement, sky or steam as well as unlit scenery.
  if(cabin)width=max(width*1.13,.57*px);
  float line=ldfStar(delta/extent,seed,spokes,width/extent,px/extent);
  float grit=lens?.118:(tempered?.44:.148);
  // A granular break grows in patches between stress lines, not a round stamp.
  float cluster=r;
  if(tempered&&r<.67){
    vec2 wedge=ldfKink(delta*(5.9/extent)+seed);
    cluster+=.266*wedge.x+.163*delta.y/extent+.12*abs(delta.x/extent);
  }
  float core=1.-smoothstep(grit*.4,grit,cluster);
  float chips=0., sheen=0.;
  if(core>0.){
    float grain=lens?.0035:(tempered?.019:.009);
    vec2 shard=px>.72*grain?vec2(.11,.28):ldfChips(delta,grain,px,seed);
    chips=core*shard.x;
    sheen=core*shard.y;
  }
  float fracture=max(line*(tempered?.67:1.),chips);
  float opacity=fade*edge*min(1.,.90*fracture+.38*sheen+.16*core);
  // Edges scatter neutral sky light. In a lit lens only a little of the
  // intact reflector colour comes through the opaque torn edge.
  float energy=clamp(dot(light,vec3(.23,.67,.10)),.0,.25);
  vec3 silver=vec3(.65,.83,.94)*(.235+energy+.165*sheen+.11*line);
  if(cabin){
    vec2 shift=vec2(.57,.86)*max(width*1.16,px*.72);
    float rim=ldfStar((delta+shift)/extent,seed,spokes,width/extent,px/extent);
    float glint=.64+.23*ldfNoise(floor(delta*146.)+seed).x+
      .58*ldfKink(delta*24.+seed).y;
    float dark=fade*edge*min(1.,rim*(1.-.84*line)+.54*chips);
    light=mix(light,vec3(.002,.005,.012),dark);
    alpha=max(alpha,.93*dark);
    // The split scatters available skylight. It should not glow like an
    // emissive sticker on a dark street.
    vec3 sky=textureLod(streetCube,vec3(.09,.97,.226),4.6).rgb;
    float brightness=smoothstep(.016,.37,dot(sky,vec3(.27,.64,.09))*streetStrength);
    silver=(vec3(.68,.81,.92)+.29*sheen)*glint*mix(.235,1.,brightness);
    if(tempered)silver*=.65;
    opacity=min(1.,opacity*(tempered?1.04:1.27));
  }
  if(lens&&p.z<0.)silver*=vec3(1.,.65,.6);
  light=mix(light,silver,opacity);
  alpha=mix(alpha,.982,opacity);
}
`;
