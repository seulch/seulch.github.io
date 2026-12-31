import * as T from 'three';
import {blinkAt} from './speech.js';

// Centre of lip seam (x,y), half-width, height of iris on each original
// mesh. The projection is in metres in the unposed skeleton's space.
export const mouths={
  joon:[.0036,1.5722,.0271,.0041],mina:[.0031,1.5677,.0257,.0053],
  tae:[.0009,1.5679,.0265,.0039],patrol:[.0016,1.552,.025,.0048],
  elder:[.002,1.564,.03,.004],student:[.002,1.578,.025,.0041]
};
const {abs,sin,cos,min,max,exp}=Math;
const clamp=(value,range)=>min(range,max(-range,value));

// Cut only triangles crossing the original lip seam. Give the upper and
// lower lips independent skinned edges and join them with a recessed mouth.
// No extra draw call, no changes to the mesh outside the lower face.
export function articulate(geo,model){
  const attributes=Object.entries(geo.attributes),{position}=geo.attributes;
  const [mx,my,radius]=mouths[model],count=position.count;
  const edges=new Float32Array(count);
  if(!['joon','mina','tae'].includes(model)){
    geo.setAttribute('lipEdge',new T.BufferAttribute(edges,1));return;
  }
  const faces=geo.index.array,indices=[],cuts=[],sides=new Map();
  const signed=i=>position.getY(i)-my+.00129*((position.getX(i)-mx)/radius)**2;
  function split(a,b){
    const id=min(a,b)*count+max(a,b);
    let index=sides.get(id);if(index!==undefined)return index;
    const t=signed(a)/(signed(a)-signed(b));
    index=count+cuts.length*6;
    const x=position.getX(a)*(1-t)+position.getX(b)*t;
    cuts.push([a,b,t,x]);sides.set(id,index);return index;
  }
  const tri=(a,b,c)=>indices.push(a,b,c);
  for(let i=0;i<faces.length;i+=3){
    const a=faces[i],b=faces[i+1],c=faces[i+2];
    if(position.getZ(a)<.034||abs(position.getY(a)-my)>.043||abs(position.getX(a)-mx)>.063){
      tri(a,b,c);continue;
    }
    const u=signed(a)>=0,v=signed(b)>=0,w=signed(c)>=0;
    if(u===v&&v===w){tri(a,b,c);continue;}
    const [single,left,right,top]=u===v?[c,a,b,w]:v===w?[a,b,c,u]:[b,c,a,v];
    const l=split(single,left),r=split(single,right),side=top?0:1;
    // A source triangle can span from a moving lip straight to the
    // cheek (17 mm on Mina). End the recessed band at the real mouth
    // corner, not at that triangle's next vertex. Short spans also let
    // the lips round independently during speech.
    const x0=cuts[(l-count)/6][3],x1=cuts[(r-count)/6][3];
    const lo=max(-1,(min(x0,x1)-mx)/radius),hi=min(1,(max(x0,x1)-mx)/radius);
    const row=[l];
    if(hi>lo)for(let i=-6;i<=6;i++){
      const x=mx+(x0<x1?i:-i)*radius/6;
      const t=(x-x0)/(x1-x0);
      if(t<.0001||t>.9999)continue;
      row.push(count+cuts.length*6);
      cuts.push([l,r,t,x]);
    }
    row.push(r);
    tri(l+1-side,left,right);
    for(let i=1;i<row.length;i++){
      const from=row[i-1],to=row[i];
      tri(single,from+side,to+side);tri(from+1-side,right,to+1-side);
      const j=top?from:to,k=top?to:from;
      if(abs((cuts[(j-count)/6][3]+cuts[(k-count)/6][3])*.5-mx)>=radius)continue;
      for(let a=2;a<5;a++){
        tri(j+a,j+a+1,k+a);tri(k+a,j+a+1,k+a+1);
      }
    }
  }
  for(const [key,src] of attributes){
    const n=src.itemSize,array=new src.array.constructor((count+cuts.length*6)*n);
    if(src.isInterleavedBufferAttribute){
      for(let i=0;i<count;i++)for(let j=0;j<n;j++)array[i*n+j]=src.array[i*src.data.stride+src.offset+j];
    }else array.set(src.array);
    const integer=!(array instanceof Float32Array);
    for(const [k,[a,b,t]] of cuts.entries()){
      for(let j=0;j<n;j++){
        const q=array[n*a+j],v=array[n*b+j];
        const value=key==='skinIndex'||key==='skinWeight'?(t<.5?q:v):q+(v-q)*t;
        for(let r=0;r<6;r++)array[(count+6*k+r)*n+j]=integer?Math.round(value):value;
      }
    }
    geo.setAttribute(key,new T.BufferAttribute(array,n,src.normalized));
  }
  const band=new Float32Array(count+6*cuts.length);
  for(let i=0;i<cuts.length;i++)band.set([1,-1,2,3,4,5],count+i*6);
  geo.setAttribute('lipEdge',new T.BufferAttribute(band,1));
  geo.setIndex(indices);
}

let next=0;
export function expression(model){
  const seed=(++next*.61803398875)%1;
  return {seed,hairTravel:new T.Vector2(),eyelids:new T.Vector4(),response:new T.Vector3(),jaw:new T.Vector4(),mouth:new T.Vector4(...mouths[model]),
    blink:0,dx:0,dy:0,expression:0,open:0,round:0,teeth:0,mood:0,look:0,dip:0};
}

export function updateExpression(r,data,time,dt,turn=0,recoil=0){
  const f=r.face,id=f.seed,act=data.performance,live=r.presence;
  const moving=min(1,(r.speed||0)/6.5),still=1-moving;
  const hurt=max(data.flinch||0,recoil),aim=r.aim||0,down=r.pose==='down';
  const phase=time+id*33;
  // Eyes lead a glance, then settle on a point until the next saccade.
  const beat=Math.floor(phase*.76+.21*sin(phase*.62));
  const shift=sin(beat*8.561+1.33*id),vertical=cos(beat*17.299+id*5.62);
  const focus=act?.focus??live?.gaze??((data.attention||0)*.74+(data.glance||0)+turn*.94);
  const gaze=clamp(focus*.0032+shift*(.00042+.00072*still)*(1-aim),.00385);
  const height=clamp((act?.tilt??live?.tilt??0)*.0037+vertical*.00038+.00018*sin(phase*2.4)-hurt*.0014,.002);
  const blend=dt?1-exp(-dt*37):1;
  f.dx+=(gaze-f.dx)*blend;f.dy+=(height-f.dy)*blend;
  const squeeze=min(1,.21*moving+.44*aim+.82*hurt+(act?.tension||0)*.42);
  const shut=down?1:max(blinkAt(time,id),min(1,hurt*1.15),act?.blink||0,live?.blink||0);
  const thought=live?.17*live.gaze-.18*live.cuff-.09*live.effort:0;
  const brow=clamp((act?.brow??thought)-.28*aim-.14*moving+hurt*.61+.061*sin(phase*.91),1);
  f.eyelids.set(f.dx,f.dy,shut,squeeze);
  f.response.set(act?.strain||0,act?.asymmetry||0,act?.phone||0);
  const breath=live?(.045*moving+live.effort*(.13+.043*live.breath))*(1.-aim):moving*(.103+.081*sin(phase*6.5));
  const jaw=down?0:min(1,(act?.open??breath)+hurt*.17);
  f.jaw.set(jaw,act?.round||0,act?.teeth||0,brow);
}

export const faceVertex=`
  uniform vec4 jaw,mouth,portrait,eyelids;
  uniform float pupilCenter;
  varying vec3 faceSight;
  uniform vec3 response;
  uniform vec2 hairTravel;
  attribute float lipEdge;
  varying vec2 oral;
  void flexFace(inout vec3 p){
    oral=vec2(0.);
    if(portrait.x==1.&&portrait.y==1.&&p.y>1.226&&p.y<1.584){
      float lock=smoothstep(.044,.085,-p.x)*smoothstep(-.022,.028,p.z);
      float back=1.-smoothstep(-.133,-.074,p.z);
      float drape=max(lock,back)*smoothstep(1.226,1.308,p.y)*(1.-smoothstep(1.343,1.584,p.y));
      p.x+=hairTravel.x*drape;
      p.z+=hairTravel.y*drape*(1.-2.*back);
    }
    if(p.y<1.455||p.z<.008)return;
    float front=smoothstep(.013,.073,p.z);
    // The upper lid rolls over the cornea. Pull the skin above the
    // lash line along with it, releasing the brow long before the blink.
    if(abs(p.y-portrait.z)<.019&&p.z>.039){
      float dx=abs(p.x-pupilCenter)-portrait.w;
      float dy=p.y-portrait.z;
      float roll=max(eyelids.z,.32*eyelids.w);
      float width=1.-smoothstep(.008,.018,abs(dx));
      float fold=width*smoothstep(.001,.006,dy)*(1.-smoothstep(.006,.018,dy));
      p.y-=.00142*fold*roll;
      p.z+=.0008*roll*width*(1.-smoothstep(.005,.011,abs(dy)));
    }
    vec2 uv=p.xy-mouth.xy;
    float x=uv.x/mouth.z,edge=max(0.,1.-x*x);
    float seam=uv.y+.00129*x*x;
    float lower=1.-step(0.,seam);
    if(abs(lipEdge)>.5)lower=lipEdge<0.?1.:0.;
    if(lipEdge>1.5){
      lower=clamp((lipEdge-2.)/3.,0.,1.);
      oral=vec2(1.,lower);
    }
    float jawWeight=front*smoothstep(1.445,1.525,p.y)*(1.-smoothstep(.002,.024,uv.y));
    float jawDrop=jaw.x*jawWeight;
    float zone=1.-smoothstep(.002,.024,abs(seam));
    float opening=mix(1.-smoothstep(.012,.066,abs(uv.x)),edge,zone);
    float press=zone*edge*front;
    p.y+=jawDrop*opening*(.00136*zone-.011*lower);
    p.z-=jawDrop*opening*lower*(.0014+.0016*(1.-zone));
    p.z+=press*(.0023*jaw.y+.0011*jaw.x);
    p.x-=uv.x*jaw.y*zone*.179*front*(1.-smoothstep(.02,.058,abs(uv.x)));
    if(lipEdge==3.||lipEdge==4.)p.z-=.0041*jaw.x*edge;
    // Speech pulls on both sides of the face, not just the split lip
    // seam. Lift the cheek pads on spread vowels, hollow them a little
    // when rounding, and let a tight lower lid engage the same tissue.
    if(portrait.y>0.&&p.y>mouth.y-.026&&p.y<portrait.z+.006){
      float s=sign(uv.x);
      float pull=clamp(-jaw.y+.42*eyelids.w+.21*s*response.y,-1.,1.);
      vec2 cheek=(vec2(abs(uv.x),uv.y)-vec2(.038,.034))/vec2(.029,.026);
      float pad=front*exp(-dot(cheek,cheek));
      float corner=front*(1.-smoothstep(.002,.023,length(vec2(abs(uv.x)-mouth.z,uv.y))));
      p.y+=.0046*pad*pull+corner*(.0027*pull+.0014*s*response.y-.0018*jaw.x);
      p.z+=pad*(.0031*pull-.0012*jaw.x);
      p.x+=s*pad*(.0016*pull+.0011*jaw.x);
    }
    // Inner brow rises from the orbital ridge while the outer tail follows.
    vec2 brow=vec2((abs(p.x)-portrait.w)/.033,(p.y-portrait.z-.022)/.018);
    float tension=exp(-dot(brow,brow)*1.56)*front;
    p.y+=.0045*jaw.w*tension;
    p.x-=sign(p.x)*.00158*abs(jaw.w)*tension;
    // Corrugator and inner brow work independently of speech. Their
    // movement pulls the corners of a tense mouth down over the mandible.
    if(response.x>0.||response.y!=0.){
      float inner=1.-smoothstep(.013,.044,abs(p.x));
      p.y+=(.0038*response.x*(inner-.32)+sign(p.x)*.0034*response.y)*tension;
      p.x-=sign(p.x)*.0021*response.x*inner*tension;
      float corner=front*(1.-smoothstep(.0,.027,length(vec2(abs(uv.x)-mouth.z,uv.y))));
      p.y-=.0037*corner*response.x;
      p.z+=.0011*corner*response.x;
    }
  }
`;

export const faceFragment=`
  uniform vec4 jaw,mouth,eyelids;
  varying vec3 faceSight;
  uniform vec3 response;
  varying vec2 oral;
  vec3 pigment(vec2 uv){return texture2D(portraitMap,(uv+portrait.xy)/vec2(3.,2.)).rgb;}
  vec3 portraitFront(vec3 p,vec2 uv,out float eye,out float spec,out float wetLip,out float lidRelief){
    float px=max(.0001,fwidth(p.y));
    float detail=1.-smoothstep(.00145,.0048,px);
    vec3 skin=pigment(uv);
    eye=0.;spec=0.;wetLip=0.;lidRelief=0.;
    if(p.z<.025||detail<.005)return skin;
    if(response.z>.5&&p.x<-.026){
      // Soft contact shade from the phone on the right cheek and temple.
      float shade=smoothstep(.029,.082,-p.x)*(1.-smoothstep(.038,.094,abs(p.y-1.619)));
      skin*=1.-.37*shade;
    }
    float dx=abs(p.x-pupilCenter)-portrait.w;
    float dy=p.y-portrait.z;
    if(abs(dx)<.025&&abs(dy)<.023){
      float u=dx/.0161;
      float side=sign(p.x-pupilCenter);
      float variation=.00024*side*(.55+jaw.w+response.y);
      float sweep=.00087*u-.00072*u*u+.00019*u*u*u;
      float arc=max(0.,1.-u*u);
      float upper=sweep+(mouth.w+.00009-.00039*u)*arc;
      float lower=sweep-(.00449-.00098*eyelids.z-.00092*eyelids.w+.00054*u)*arc;
      // The lid follows vertical gaze. Leave a dark, rather than white,
      // upper margin above the iris even at the end of a saccade.
      upper+=arc*(variation+.59*eyelids.y-.00067-.00049*abs(eyelids.x)/.00385);
      float aperture=lower+(upper-lower)*(1.-eyelids.z)*(1.-.34*eyelids.w);
      float orbital=1.-smoothstep(.91,1.14,abs(u));
      float narrow=1.-smoothstep(.003,.011,abs(dy));
      float wet=1.-smoothstep(.00004,.00089+px*.18,abs(dy-lower));
      float lid=1.-smoothstep(.00013,.00124+px*.18,abs(dy-aperture));
      float cornea=smoothstep(lower-.0005,lower+.00055,dy)*(1.-smoothstep(aperture-.0008,aperture+.00045,dy))*orbital;
      float over=smoothstep(aperture-.0011,aperture+.0003,dy);
      float part=clamp((upper-aperture)/.0023,0.,1.);
      vec2 start=uv+vec2(0.,(.0104+.19*dy-dy)/.312);
      vec3 fold=pigment(start);
      // At full closure the upper lid rolls down. Do not stretch the
      // eyebrow or a loose fringe over the whole eye socket.
      vec3 cheek=pigment(uv-vec2(0.,(dy+.01042-.00235*u*u)/.312));
      // The photographed eye extends below the rising lower lid. Cover
      // its entire former aperture or a dark crescent survives the blink.
      float lowCover=smoothstep(-.0088,-.006,dy+.00135*u*u)*
        (1.-smoothstep(lower-.00035,lower+.00065,dy))*orbital*detail;
      float margin=1.-smoothstep(.0003,.0027,abs(dy-lower));
      // The old tear trough contains a baked shadow. Rebuild the lower
      // roll from the malar pad with a shallow crease following the lid,
      // rather than laying a second shadow over the entire socket.
      float below=lower-dy;
      float roll=below-.0029-.00045*u;
      float trough=(1.-smoothstep(.002,.017,abs(roll)))*detail*
        (1.-smoothstep(.66,1.47,abs(u)))*smoothstep(-.0027,.00022,below);
      vec3 malar=pigment(uv-vec2(0.,(.0186+dy-.0017*arc+.32*roll)/.312));
      float pad=exp(-roll*roll*142000.);
      float foldLine=1.-smoothstep(.00013,.00159,abs(roll-.0037));
      vec3 rollColor=malar*vec3(1.04,.976,.966)*(1.+.143*pad-.094*foldLine);
      skin=mix(skin,rollColor,.67*trough);
      skin=mix(skin,mix(cheek,rollColor,.67)*(1.-.19*margin),lowCover);
      fold=mix(fold,cheek*vec3(.89,.81,.76),part*.62);
      float weight=orbital*part*detail*(1.-smoothstep(.006,.011,dy))*over;
      // Sample the skin above the eyelid, leaving the eyelashes on the
      // moving edge. The iris cannot remain visible through a full blink.
      skin=mix(skin,fold*(.83+9.*(dy-aperture)),weight);
      float crease=1.-smoothstep(.00015,.00124,abs(dy-aperture-.0047-.001*arc));
      skin*=1.-weight*(.74*lid+.19*crease);
      vec2 local=vec2(dx*sign(p.x-pupilCenter),dy);
      // Recess the iris behind the clear cap. Head-space view direction
      // gives its small parallax while the wet highlight travels on top.
      vec3 sight=normalize(faceSight);
      vec2 iris=local-eyelids.xy+vec2(0.,-.00053)-sight.xy*.00083;
      float irisRing=length(iris*vec2(1.,1.01));
      eye=cornea*detail*(1.-smoothstep(.8,1.,eyelids.z));
      float border=max(.00045,.73*px);
      float disc=1.-smoothstep(.00608-border,.00608+border,irisRing);
      float pupil=1.-smoothstep(.00232-border,.00232+border,irisRing);
      float fibre=atan(iris.y,iris.x+.000001);
      float radial=.5*sin(fibre*34.+irisRing*1913.)+.5*cos(fibre*53.-irisRing*727.);
      float ring=smoothstep(.002,.0032,irisRing)*(1.-smoothstep(.0048,.0061,irisRing));
      vec3 amber=vec3(.084,.037,.018)*(.15+ring*(.76+.31*radial));
      amber*=1.-.43*smoothstep(-.001,.0034,iris.y);
      vec3 irisColor=mix(amber,vec3(.004,.0028,.003),pupil);
      // The two painted irises and their catchlights must not remain
      // visible behind the moving eyes. Retain the original tear ducts.
      float outer=local.x<0.?-1.:1.;
      vec2 whiteUV=uv+vec2(outer*.0094-local.x,-.00076-.82*dy)/.312;
      vec3 white=mix(vec3(.386,.335,.31),pigment(whiteUV),.23);
      float corner=smoothstep(.0059,.0155,abs(dx));
      white*=mix(vec3(1.),vec3(.72,.47,.46),corner);
      float underLid=1.-.63*smoothstep(aperture-.0052,aperture+.00041,dy);
      underLid*=1.-.35*corner-.16*smoothstep(-.0016,.0001,dy-aperture);
      // Under the hair at the temple the outer canthus is occluded.
      // This also keeps a bright sliver of sclera off the fringe.
      float covered=portrait.x==1.&&portrait.y==1.?smoothstep(.038,.055,-p.x):0.;
      eye*=1.-covered;
      vec3 globe=mix(white,irisColor,disc)*underLid;
      skin=mix(skin,globe,eye*(1.-.79*corner));
      // A soft lash root sits above the moving rim. Its narrow shadow
      // falls toward the outside corner and is filtered in wider views.
      // Show the flesh of the lower rim in front of the wet globe.
      // The narrow band goes into shadow as the upper lid closes.
      float ledge=(1.-smoothstep(.00014,.00118+.3*px,abs(dy-lower+.00039)))*
        arc*detail*(1.-eyelids.z);
      skin=mix(skin,cheek*vec3(1.01,.65,.59),ledge*.69);
      float line=dy-aperture;
      float curl=(1.-smoothstep(.0001,.00132+.21*px,abs(line-.00033)));
      float orbitFold=line-.00355-.00124*arc+.00137*u;
      float foldEdge=1.-smoothstep(.00015,.00136+.2*px,abs(orbitFold));
      float padLight=1.-smoothstep(.0001,.0011+.2*px,abs(orbitFold+.00152));
      // Height in metres, converted to the same scale as the fabric relief.
      // The upper pad tracks the lid through the blink. The lower one stays
      // put and catches the grazing light as the eye closes.
      float upperRoll=1.-smoothstep(.0002,.0037,abs(line-.0021));
      lidRelief=.126*trough*pad+arc*detail*(.192*upperRoll-.042*foldEdge+.066*ledge);
      skin*=1.+arc*detail*(1.-eyelids.z)*(.083*padLight-.239*foldEdge);
      float angle=u-line*(45.+34.*u);
      float hairs=sin(angle*77.+cos(angle*22.))*sin(angle*46.)*.5+.5;
      float tips=smoothstep(-.0006,.00045,line)*(1.-smoothstep(.00049,.00295,line));
      float lash=orbital*detail*mix(.34,.94,smoothstep(-.74,.43,u));
      skin*=1.-.46*lash*tips*hairs*(1.-smoothstep(.00036,.00093,px));
      skin*=1.-lash*(.76*curl+.23*lid);
      skin*=1.-.16*orbital*detail*margin*eyelids.z;
      vec2 gleam=local-.56*eyelids.xy-.00368*sight.xy;
      vec2 panel=abs(gleam-vec2(-.00156,.00157))*vec2(1.08,1.26);
      float spark=max(panel.x,panel.y)+.14*min(panel.x,panel.y);
      float soft=length(gleam-vec2(.0023,.00078));
      spec=eye*(.57*(1.-smoothstep(.00022,.00086+.25*px,spark))+
        .098*(1.-smoothstep(.00013,.0006+.15*px,soft)))+.057*wet*arc*detail*narrow*(1.-eyelids.z);
    }
    float x=(p.x-mouth.x)/mouth.z;
    if(abs(x)<1.16&&abs(p.y-mouth.y)<.016){
      float height=p.y-mouth.y+.00129*x*x;
      float lip=1.-smoothstep(.63,1.06,length(vec2(x,height/.0092)));
      wetLip=lip*detail;
      // Feather the photographed lip corners into the skin as the mouth
      // stretches. Preserve the middle seam and the live inner mouth.
      float blendEnd=smoothstep(.685,.99,abs(x))*(1.-smoothstep(.99,1.15,abs(x)))*
        (1.-smoothstep(.001,.0054,abs(height)))*detail;
      vec3 lipSkin=pigment(uv+vec2(0.,(.0052-height)/.312));
      skin=mix(skin,lipSkin,blendEnd*.56);
      float rimShade=1.-smoothstep(.0002,.0017+.19*px,abs(height));
      float rimLight=1.-smoothstep(.00021,.0021+.18*px,abs(height+.0044));
      skin*=vec3(1.,1.-.066*lip,1.-.037*lip)*(1.+lip*detail*(.153*rimLight-.19*rimShade));
      if(oral.x>.5){
        float band=oral.y;
        float inside=1.-smoothstep(.52,1.,abs(x));
        float teeth=(1.-smoothstep(.204,.34,band))*smoothstep(-.05,.087,band)*jaw.z*inside;
        float gaps=abs(fract(3.58*x+.012)-.5);
        float bevel=1.-.29*smoothstep(.4,.5,gaps);
        vec3 enamel=vec3(.59,.49,.418)*bevel*(.72+.24*band);
        skin=mix(vec3(.029,.0056,.005)+vec3(.055,.009,.008)*smoothstep(.62,.89,band),
          enamel,teeth*smoothstep(.12,.46,jaw.x));
        wetLip=0.;
      }
    }
    return skin;
  }
`;
