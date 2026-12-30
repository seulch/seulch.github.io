// A stable ensemble for each district. The slot chooses the source skeleton;
// the row chooses a look, carried unchanged across render distances.
const coats=[
  0x25313e,0x3e4345,0x754333,0xb99b75,0x53624d,0x264d57,0x222938,0x615254,
  0xbdb5a7,0x41475f,0x715541,0x5d615b,0x663637,0x375475,0x262426,0x826f51
];
const bottoms=[0x1e242d,0x2d3845,0x51525a,0x303c52,0x665849,0x334962,0x444339,0x29282b];
const accents=[0x783728,0xc5b69b,0x293c53,0x525a48,0x433738,0x4d343b,0x8c693a,0x2f3439];
const tees=[0xc9c5b9,0x24282e,0x84959b,0x48433e,0x928679,0xd2d8d9,0x384c60,0x665143];
// Cuts: tailored, field coat, block shell, quilted gilet, knit, check, denim, stripe.
// Pieces: G optical frames, K knit hat, C peaked cap, B backpack, H hood,
// S scarf, L long coat, P phone, U swept up hair, M face mask, T necktie.
const rack=[
  ['1GS','2BCH','4UG','0T','6KP','5C','7M','3HB'],
  ['5K','0GP','1S','3H','2CB','1GL','4UP','6G'],
  ['3G','7M','5KB','1LS','0GT','4SH','6CP','2B'],
  ['0LT','6GB','2HC','7P','1SG','3K','4UL','5M'],
  ['4S','3KH','7P','6CB','5G','1GC','2BM','0TL'],
  ['1C','5P','4LK','2H','7B','0GS','6U','3CG']
];
// Keep a hand free for a phone or the straps of a pack. The remaining
// commuters carry different loads, independent of the coat palette.
const parcels={0:'paper',3:'case',6:'canvas',11:'canvas',13:'paper',16:'case',
  19:'case',21:'canvas',24:'case',28:'paper',30:'canvas',32:'paper',
  39:'case',42:'canvas',45:'case'};
const looks=[];
const wave=(i,k)=>((i+1)*k)%1;
function makeLook(i){
  const row=Math.floor(i/8),slot=i%8,code=rack[row][slot],cut=Number(code[0]);
  const elder=slot===0||slot===5,long=slot===2||slot===6;
  const age=elder?.69+.29*wave(i,.382):.035+.60*wave(i,.742);
  const build=wave(i,.30681),pace=wave(i,.71314);
  const color=(slot*5+row*7+Math.floor(slot/3)*3)%16;
  const jacket=cut===0?[0x272c38,0x32373e,0x414346,0x3e3632][row%4]:coats[color],pants=bottoms[(row*5+slot*3)%8];
  const trim=accents[(slot*3+row*5+2)%8];
  const tee=code.includes('T')?0xb9c2ca:tees[(row*3+slot*5+1)%8];
  // A second pigment projection is aligned by the eye and mouth landmarks.
  // Leave one member of each family close to the original scan.
  const second=elder?(row%2?'joon':'student'):long?(age>.44?'elder':'tae'):
    age>.48?'elder':slot===3?'joon':slot===7?'student':row%2?'tae':'joon';
  const mix=long?.07+.25*age:elder?.18+.29*build:.18+.48*pace;
  return {id:i,cut,code,jacket,pants,tee,trim,age,build,second,mix,parcel:parcels[i],
    height:(long?.882:elder?.905:.934)+.115*wave(i,.5832),
    width:.90+.196*build,depth:.939+.13*wave(i,.5437),
    complexion:.72+.37*wave(i,.3535),hair:wave(i,.28466),
    jaw:wave(i,.45328)*2-1,shoes:code.includes('T')?.09:wave(i,.6387),
    tempo:(elder?.795:.91)+.19*pace,
    cadence:.881+.245*wave(i,.31656),swing:.62+.52*wave(i,.41456),
    lean:(age-.33)*.071+(.46-pace)*.056,
    drift:wave(i,.4744)*2-1,gesture:wave(i,.7373)*23};
}
export function pedestrianLook(slot,x,z){
  const area=Math.floor((x+73)/377)+3*Math.floor((z+93)/429);
  const row=((Math.floor(slot/8)+area)%rack.length+rack.length)%rack.length;
  const i=row*8+slot%8;
  return looks[i]??=makeLook(i);
}

// Subtle motion unique to the person, eased out for an emergency or a sprint.
export function streetPosture(r,look,controls){
  const {Spine,Chest,Neck,Head}=r.bones;
  const calm=(1-Math.min(1,(controls.flinch||0)+(controls.rainPanic||0)+Math.abs(controls.glance||0)))*
    Math.min(1,Math.max(0,(3.28-r.speed)*.86));
  const t=r.time+look.gesture,beat=Math.sin(t*.51+.26*Math.sin(t*1.37));
  const glance=Math.max(0,(beat-.69)/.31)**2*Math.sin(t*.244+look.gesture)*.57*calm;
  const stroll=calm*Math.min(1,r.speed);
  Spine.rotation.x+=look.lean*calm;
  Chest.rotation.y+=.15*glance+.059*look.drift*calm;
  Neck.rotation.x-=look.lean*.54*calm;
  Neck.rotation.y+=glance*.31;
  Head.rotation.y+=glance*.64;
  Head.rotation.z+=.056*look.drift*calm;
  for(const s of r.sides){
    const carry=look.code.includes('B')&&s.sign>0;
    const tucked=carry?.35:Math.max(0,look.drift*s.sign)*.20;
    s.arm.rotation.x+=tucked*.55*stroll;
    s.elbow.rotation.x-=tucked*stroll+.083*calm*(1+s.sign*look.drift);
    s.arm.rotation.z+=s.sign*(.008+.061*look.build)*calm;
  }
}

// Keep the texture's original coordinates for pores and cloth. These small
// rest-space changes leave the joints and the sole contacts in place.
export const streetShape=`
 if(person.x>0.){
   float chin=smoothstep(1.502,1.562,position.y)*(1.-smoothstep(1.574,1.652,position.y));
   float front=smoothstep(.008,.067,position.z);
   transformed.x*=1.+person.w*.126*chin;
   transformed.z+=front*smoothstep(1.486,1.56,position.y)*(chin*person.w*.0065+.009*(lookKey.y-.5)*
      (1.-smoothstep(.011,.046,abs(position.x))));
   float body=smoothstep(.766,.978,position.y)*(1.-smoothstep(1.332,1.46,position.y));
   transformed.z+=body*(1.-_cloth.x)*(lookKey.z-.42)*.081*sign(position.z+.035);
   transformed.x+=body*sign(position.x)*(lookKey.z-.37)*.037;
   float tuck=smoothstep(.71,.865,position.y)*(1.-smoothstep(1.443,1.51,position.y));
   transformed.z*=1.-lookKey.w*(1.-_cloth.x)*tuck*.36;
 }
`;
export const streetPigment=`
 if(person.x>0.){
   float cut=person.x-1.;
   float ax=abs(p.x);
   float collar=1.-smoothstep(.034,.084,ax);
   float coat=smoothstep(rim-.036,rim-.022,y)*(1.-smoothstep(1.477,1.52,y));
   float jacketMask=coat*(1.-collar*smoothstep(1.377,1.435,y)*faceSkin);
   if(sleeve>.5&&y<rim-.006)jacketMask*=1.-skin;
   if(portrait.y==0.&&portrait.x==2.&&y>.795&&y<.963)
     jacketMask=max(jacketMask,sleeve*smoothstep(.819,.858,y)*(1.-smoothstep(.126,.29,base.r-base.b)));
   float front=smoothstep(.002,.06,p.z)*(1.-sleeve);
   float dress=front*(1.-smoothstep(.042,.062,ax))*jacketMask;
   float shade=clamp(.57+detail*.4,.4,1.31);
   vec3 dye=jacket*shade*clamp(.49+textile*.57,.56,1.37);
   // Substitute dyed knit, tailored poplin or an open overshirt for the
   // original white tee. Keep the actual wrinkle and seam lighting.
   vec3 tee=innerColor*shade;
   if(cut==0.){
     float v=front*(1.-smoothstep(.006,.012,ax-.245*(y-1.137)));
     dye=mix(dye,tee,v);
     float lapel=1.-smoothstep(.001,.004,abs(ax-(y-1.09)*.294));
     dye*=1.-.38*lapel*front;
   }else if(cut==1.||cut==6.){
     float piping=1.-smoothstep(.002,.005,abs(ax-.069));
     dye=mix(dye,tee,dress);
     dye*=1.-front*.31*piping;
     float flap=step(.081,ax)*step(ax,.154)*step(1.221,y)*step(y,1.267);
     dye*=1.-front*.18*flap;
   }else if(cut==2.){
     float split=1.253+.233*ax-.19*p.z;
     dye=mix(dye,lookAccent*shade,smoothstep(split-.004,split+.003,y));
     dye+=vec3(.19)*(1.-smoothstep(.002,.005,abs(y-split+.009)));
   }else if(cut==3.){
     float quilt=abs(fract(9.8*y+.13*sin(p.x*12.))-.5);
     dye*=.75+.29*smoothstep(.014,.27,quilt);
     dye=mix(dye,tee,sleeve);
   }else if(cut==5.){
     vec2 grid=abs(fract(12.3*vec2(p.x+.8*p.z,y)+.02*detail)-.5);
     float fade=1.-smoothstep(.12,.46,fwidth(y)*12.3);
     float bands=.5-.24*smoothstep(.11,.14,grid.x)-.24*smoothstep(.11,.14,grid.y);
     dye=mix(dye,lookAccent*shade,bands*fade);
     dye*=1.-.33*(1.-smoothstep(.011,.034,abs(min(grid.x,grid.y)-.215)))*fade;
     dye=mix(dye,tee,dress);
   }else if(cut==7.){
     float line=abs(fract(y*15.7+.027*detail)-.5);
     dye=mix(dye,lookAccent*shade,.76*(1.-smoothstep(.1,.16,line)));
   }
   float zip=1.-smoothstep(.002,.005,ax);
   if(cut==2.||cut==3.)dye=mix(dye,vec3(.032),front*zip);
   float bagClasp=portrait.x==1.&&portrait.y==1.?1.-smoothstep(.045,.14,lightness):0.;
   diffuseColor.rgb=mix(diffuseColor.rgb,dye,jacketMask*(1.-bagClasp)*.969);
   // Shoe uppers, rubber sidewalls and darker heel caps.
   if(y<.146&&sleeve<.5){
     float sole=1.-smoothstep(.025,.036,y);
     vec3 leather=mix(vec3(.016,.018,.022),vec3(.46,.433,.394),smoothstep(.19,.88,person.z));
     leather=mix(leather,person.z<.32?vec3(.014):vec3(.4,.383,.35),sole);
     leather*=clamp(.56+lightness*.76,.57,1.05);
     diffuseColor.rgb=mix(diffuseColor.rgb,leather,1.-smoothstep(.102,.141,y));
   }
   // Pigment changes remain on skin and hair, away from lashes and the iris.
   float bare=clamp(faceSkin*(1.-hair)*(1.-eyeMask)*(1.-wetLip),0.,1.);
   float age=lookKey.x;
   diffuseColor.rgb*=mix(vec3(1.),vec3(person.y,person.y*(.988-.046*age),person.y*(.986-.07*age)),bare);
   if(y>1.502){
     float temples=smoothstep(.05,.099,ax);
     // Recess the nasolabial folds and lower lids without darkening the eye.
     float crease=ax-.029+.36*(y-mouth.y);
     float lipLine=1.-smoothstep(.0003,.0045,abs(crease));
     float socket=length(vec2((ax-portrait.w)/.026,(y-portrait.z+.006)/.011));
     float under=1.-smoothstep(.055,.325,abs(socket-1.));
     float fold=lipLine*(1.-smoothstep(.012,.029,abs(y-mouth.y-.009)));
     float ageMask=bare*smoothstep(.025,.061,p.z)*smoothstep(.17,.76,age);
     diffuseColor.rgb*=1.-ageMask*(.155*fold+.108*under);
     if(portrait.x!=1.||portrait.y!=1.){
       float beard=smoothstep(.031,.058,ax)*smoothstep(.009,.058,p.z)*(1.-smoothstep(1.548,1.61,y));
       diffuseColor.rgb*=1.-bare*beard*.27*smoothstep(.41,.77,lookKey.y);
     }
     float crown=smoothstep(1.652,1.717,y);
     float grey=smoothstep(.37,.92,age)*(.18+.82*temples);
     vec3 hue=mix(vec3(.64,.58,.54),vec3(2.36,1.48,1.12),lookKey.y);
     float scalp=clamp(max(hair,step(.78,age)*smoothstep(1.69,1.744,y))*
       max(max(temples,crown),1.-smoothstep(-.05,.022,p.z)),0.,1.);
     vec3 colour=diffuseColor.rgb*hue+vec3(.17,.164,.156)*grey;
     diffuseColor.rgb=mix(diffuseColor.rgb,colour,scalp);
   }
 }
`;

// A second skin swatch is retargeted in metric space. Keep the original iris,
// tear duct, hairline and moving lip edge, for both near and far heads.
export const streetPortrait=`
 if(person.x>0.&&p.z>.021&&p.y<1.719&&abs(p.x)<.084){
   float v=clamp((p.y-mouth.y)/(portrait.z-mouth.y),0.,1.);
   float x0=mix(mouth.x,pupilCenter,v);
   float sx=mix(otherMouth.z/mouth.z,otherHead.w/portrait.w,v);
   float u=(p.x-x0)*sx+mix(otherMouth.x,otherMouth.w,v);
   float h=p.y+mix(otherMouth.y-mouth.y,otherHead.z-portrait.z,v);
   vec2 loc=vec2(u,h-1.638)/.312+.5;
   vec3 extra=texture2D(portraitMap,(otherHead.xy+loc)/vec2(3.,2.)).rgb;
   float mask=smoothstep(.013,.057,p.z)*(1.-smoothstep(.049,.08,abs(p.x)))*
     smoothstep(1.512,1.545,p.y)*(1.-smoothstep(1.664,1.707,p.y));
   float eyeRing=length(vec2((abs(p.x)-portrait.w)/.019,(p.y-portrait.z)/.009));
   float lips=length(vec2((p.x-mouth.x)/(mouth.z*1.1),(p.y-mouth.y)/.008));
   mask*=smoothstep(.62,1.4,min(eyeRing,lips));
   mask*=smoothstep(.023,.081,extra.r)*smoothstep(.027,.069,skin.r);
   skin=mix(skin,extra,mask*secondWeight);
 }
`;

// A witness sees the source before moving a hand. Keep time independent of
// stride and render distance so the pose survives the 9 m detail change.
const ramp=(t,a,b)=>{
  const f=Math.max(0,Math.min(1,(t-a)/(b-a)));
  return f*f*(3-2*f);
};
export function witnessPose(event,out={}){
  const {age,kind,level,side,temper}=event;
  const threat=kind==='aim',honk=kind==='horn';
  const t=age-(threat?0:.067*temper);
  const startled=ramp(t,0,.106)*(1-ramp(t,.18,.54));
  const lift=ramp(t,.019,.197+.174*temper);
  const lower=1-ramp(t,threat?.5+.29*temper:.34+.17*temper,threat?1.12:1.01);
  const strength=Math.min(1,level*1.27);
  out.duck=(threat?-.044:.135)*startled*strength;
  out.shield=lift*lower*strength*(honk?.27:threat?1:.7+.3*temper);
  out.recoil=side*strength*startled;
  out.flare=ramp(t,.03,.13)*(1-ramp(t,.22,.84))*strength;
  out.gasp=ramp(t,.052,.184)*(1-ramp(t,.39,.93))*strength;
  out.palms=threat;
  out.high=side;
  out.variation=temper;
  return out;
}

// The projected canopy may clear its neighbour while the shaft passes
// through the carrier's temple. Limit the turn to the tangent from palm to
// head. Both scratch vectors use the same body space as the shaft.
export function clearShaft(direction,head,scale,away){
  const distance=Math.max(.001,head.length());
  const limit=Math.min(.97,.159*scale/distance),axial=Math.sqrt(1-limit*limit);
  head.multiplyScalar(1/distance);
  const toward=head.dot(direction);
  if(toward<=axial)return;
  away.copy(direction).addScaledVector(head,-toward);
  // Bias an almost central aim back toward vertical so a small change of
  // pitch cannot instantly swing the shaft around the other side of the head.
  const bias=.32*(1-ramp(away.length(),.04,.26));
  away.y+=bias;
  away.addScaledVector(head,-head.y*bias);
  if(away.lengthSq()<1e-10)away.set(0,0,1).addScaledVector(head,-head.z);
  direction.copy(head).multiplyScalar(axial).addScaledVector(away.normalize(),limit).normalize();
}
