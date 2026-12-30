// Ambient coachwork packages. The ordinal belongs to a pooled traffic slot,
// never to a saved car type. A missing ordinal always gives the story model.
// A type can have several bodies. The archive stores the style name, so the
// proportions in the traffic pool may change without altering an acquired car.
export const coachwork=Object.freeze({
  sedan:['estate','crossover','liftback'],tuner:['hatch'],van:['delivery'],taxi:['cab']
});
const commuters=['estate','crossover','','liftback','crossover','estate','','crossover','liftback',''];
export function fleetStyle(type,index){
  if(!Number.isInteger(index)||index<0||!Object.hasOwn(coachwork,type))return '';
  if(type==='sedan')return commuters[index%commuters.length];
  return (type==='taxi'?index%3===1:index%3!==1)?coachwork[type][0]:'';
}

// Save a stable, type-specific style and the final paint (including resprays),
// never a transient pool index. Version 1 saves without this field stay stock.
export function validFleet(type,trim){
  return trim===undefined||!!trim&&typeof trim==='object'&&!Array.isArray(trim)&&
    Object.hasOwn(coachwork,type)&&Object.keys(trim).length===2&&
    Object.hasOwn(trim,'style')&&coachwork[type].includes(trim.style)&&
    Object.hasOwn(trim,'color')&&Number.isInteger(trim.color)&&trim.color>=0&&trim.color<=0xffffff;
}

export function fleetPaint(style,index){
  if(style==='delivery')return index%2===0?0xe9edf1:0xdadbd5;
  if(style==='cab')return 0x161820;
}

const plates={
  estate:['52도 3917',0],hatch:['237마 9125',1],
  delivery:['86누 5208',2],cab:['서울33바 2308',3],
  crossover:['362수 7219',4],liftback:['118하 4502',-1]
};
export function fleetPlate(style){
  return [5,82+plates[style][1]*38,113,25];
}

const delivery=[782,381,235,85],cab=[5,265,113,48],roofSign=[6,331,110,42];
export function fleetLabels(ctx,label){
  ctx.save();
  for(const [style,[number]] of Object.entries(plates)){
    const rect=fleetPlate(style);
    label(rect,number,'#0d151b',style==='cab'?'#ffbf24':'#f7f9fc',21,style==='cab'?0:5);
    if(style!=='cab'){ctx.fillStyle='#0d529a';ctx.fillRect(rect[0],rect[1],6,rect[3]);}
  }
  label([505,482,240,26],'H A N A   X 4','#e1e6e8','#11151c',22);
  label([762,482,240,26],'A E R O   E','#e7e5e1','#14171b',22);
  label(roofSign,'택시','#25261e','#ffecb7',36);
  label(cab,'모범택시','#f8d387','#151822',26);
  const [x,y,w,h]=delivery;
  ctx.translate(x,y);
  ctx.fillStyle='#123652';ctx.fillRect(0,0,w,h);
  // A folded parcel, printed with the door graphics in the existing atlas.
  for(const [color,pts] of [['#ffffff',[[11,29],[37,16],[63,29],[37,42]]],
    ['#1bc9bb',[[11,33],[35,45],[35,70],[11,57]]],['#e7f6ef',[[39,45],[63,33],[63,57],[39,70]]]]){
    ctx.fillStyle=color;ctx.beginPath();
    for(const [x,y] of pts)ctx.lineTo(x,y);
    ctx.closePath();ctx.fill();
  }
  ctx.fillStyle='white';ctx.font='900 42px "Apple SD Gothic Neo",sans-serif';
  ctx.fillText('당일배송',149,35,143);
  ctx.fillStyle='#73e3d7';ctx.font='bold 13px sans-serif';
  ctx.fillText('S E O U L   E X P R E S S',149,65,136);
  ctx.restore();
}

// The roof arc, rear shoulder and tailgate change above a common floorpan.
// Model dimensions remain the source of the plan view and mirror extents.
export function fleetBody(spec,style){
  const estate=style==='estate',hatch=style==='hatch';
  const crossover=style==='crossover',liftback=style==='liftback';
  Object.assign(spec,{style,estate,hatch,crossover,liftback,longRoof:estate||hatch||crossover,
    crown:spec.roof+(crossover?.17:0),
    delivery:style==='delivery',cab:style==='cab'});
  if(spec.longRoof||liftback){
    spec.rearBase=crossover?-2.248:liftback?-2.17:estate?-2.214:-2.206;
    spec.rearCrown=crossover?-1.704:liftback?-.708:estate?-1.813:-1.492;
    if(crossover||liftback){
      // A rising rear shoulder meets the new tailgate. Keep the front
      // jamb, mirrors, dash, and both seating rows on the donor platform.
      const top=spec.top;
      if(top)spec.top=z=>top(z)+(crossover?.128:.075)*Math.max(0,Math.min(1,(-z+.08)/1.74));
    }
    spec.deck=spec.rearBase+.081;
  }
  return spec;
}

// Use the same lens coordinates on both sides of the street LOD switch.
// z is added by the body builder so all these surfaces follow the curved
// bumper and continue deforming with the grille and light mountings.
export function fleetNose(spec){
  const {estate,cab,van,hatch,liftback,crossover,sport}=spec;
  const h=van?.758:.633;
  const corners=van?[[.415,h-.114],[.797,h-.118],[.805,h+.063],[.424,h+.064]]:
    estate?[[.347,h-.097],[.788,h-.042],[.798,h+.047],[.296,h+.05]]:
    hatch?[[.307,h-.058],[.731,h-.12],[.789,h+.041],[.44,h+.056]]:
    cab?[[.393,h-.067],[.783,h-.07],[.766,h+.056],[.364,h+.044]]:
    [[.30,h-.046],[.725,h-.072],[.793,h+.047],[.399,h+.043]];
  const path=van?[[.445,h+.04],[.771,h+.038],[.77,h-.093],[.694,h-.093]]:
    estate?[[.342,h+.03],[.514,h+.026],[.583,h+.017],[.757,h+.017],[.682,h-.028]]:
    hatch?[[.437,h+.035],[.362,h-.027],[.502,h-.041],[.712,h-.077]]:
    cab?[[.406,h-.048],[.754,h-.045],[.747,h+.04]]:
    crossover?[[.346,h+.035],[.765,h+.044],[.767,h-.081],[.71,h-.081]]:
    liftback?[[.324,h+.041],[.642,h+.041],[.755,h+.04],[.784,h+.023]]:
    [[.346,h-.023],[.539,h-.034],[.697,h-.039],[.727,h-.03],[.765,h+.024]];
  const g=van?.424:estate?.455:cab?.39:sport?.572:crossover?.613:liftback?.479:.521;
  const top=van?.781:estate?.658:cab?.676:sport?.521:crossover?.568:liftback?.363:.56;
  const base=van?.402:estate?.366:cab?.28:spec.sill+.092;
  const bulbs=van?[[.501,h-.029],[.624,h-.029]]:
    estate?[[.424,h-.032],[.534,h-.022]]:
    hatch?[[.479,h+.002],[.651,h-.017]]:
    cab?[[.46,h+.003],[.568,h+.003],[.675,h+.003]]:
    [[.459,h+.009],[.56,h+.008],[.661,h+.007]];
  return {h,corners,path,base,g,top,bulbs};
}

// Reuse the body builder, so both the trim and vinyl stay attached to a
// hinged or crushed panel. All details share the original opaque draw.
export function fleetTrim(b,spec,materials){
  const {delivery:freight,cab:premium,estate,hatch,crossover,liftback,crown:h,L,W,width,top,door}=spec;
  const {black,satin,brushed,paint,plate,lamp,stop,darkRed,graphite,finishes}=materials;
  const marine=freight&&finishes(0x123652,.36,.28),jade=freight&&finishes(0x1bc9bb,.29,.19);
  const gold=premium&&finishes(0xd5b16d,.241,.7);
  if(freight||premium)for(const s of [-1,1]){
    const zs=[-L+.233,-L+.376,-1.78,-1.39,door.back,door.rear,door.front,1.36,1.67,L-.37,L-.236].sort((a,b)=>a-b);
    const stripe=(lo,hi,mat)=>b.sideStrip(zs.map(z=>[lo,hi].map(d=>[s*(width(z)+.007),top(z)-d,z])),mat,s<0,spec,s);
    if(freight){
      stripe(.08,.149,marine);stripe(.148,.169,jade);
      // Sliding door rail, hinge covers and protective rub strip.
      b.box(s*(W-.009),.704,-1.613,.032,.058,1.263,graphite);
      b.box(s*W,.712,-1.613,.026,.008,1.213,satin);
      for(const [a,c,side] of [[door.back,door.rear,2*s],[door.rear,door.front,s]]){
        b.hinged(side,()=>b.box(s*(W-.04),.37,(a+c)/2,.052,.078,c-a-.013,black));
      }
    }else{
      stripe(.1,.132,gold);
      stripe(.137,.144,gold);
      // Mount just proud of the pressed door, following the lower swage.
      b.hinged(s,()=>b.grid([.466,.645].map((y,i)=>[.376+s*.229,.376-s*.229].map(z=>
        [s*(W-(i?.01:.022)),y,z])),plate,true,cab));
      b.box(s*.515,.791,-L+.023,.31,.009,.014,gold);
    }
  }
  if(freight){
    // The centre joint and swaged relief follow the curved metal back doors.
    const point=(x,t,d=0)=>{
      // Interpolate the same rise and run as the short, raked van roof.
      const u=.055+.908*t+.038*x*x;
      const depth=u<.54?u*.796:u<.774?.43+1.154*(u-.54):.7+1.65*(u-.774);
      return [x,.987+.918*t,-L+.032+.18*depth-d];
    };
    b.line([0,.16,.46,.74,.976].map(t=>point(0,t,.012)),.009,black);
    for(const s of [-1,1]){
      const seam=(x,t)=>point(s*x,t,.014);
      b.line([seam(.071,.113),seam(.618,.113),seam(.66,.165),seam(.66,.482),seam(.66,.718),seam(.66,.787),seam(.621,.832),
        seam(.077,.832),seam(.046,.797),seam(.046,.718),seam(.046,.482),seam(.046,.167),seam(.071,.113)],.006,satin);
      for(const t of [.148,.737]){
        b.box(...point(s*.711,t,.008),.102,.038,.044,graphite,-.17);
        b.box(...point(s*.73,t,.026),.023,.064,.025,brushed,-.17);
      }
      b.line([point(s*.112,.025,.021),point(s*.29,.025,.023)],.021,black);
      if(s===-1)b.grid([.342,.447,.552].map(t=>[.089,.218,.348,.478,.607].map(x=>point(s*x,t,.015))),plate,true,delivery);
    }
  }
  if(crossover||liftback)commuterTrim(b,spec,materials);
  if(estate||hatch||crossover){
    const z=spec.rearCrown;
    const extension=hatch?.13:crossover?.046:0;
    // A wrapped spoiler with an integrated upper stop lamp above the screen.
    const arch=(dy,d,w)=>Array.from({length:11},(_,i)=>{
      const u=i/5-1;return [u*w,h+dy-.048*u*u,z+d+.071*u*u];
    });
    b.grid([arch(-.109,-.095,.674),arch(-.085,-.175-extension,.679),arch(-.056,-.178-extension,.685),
      arch(-.039,-.154-extension,.685),arch(-.022,.115,.686),arch(-.055,.155,.681)],hatch||crossover?graphite:paint);
    b.line([[-.229,h-.075,z-.184-extension],[0,h-.069,z-.184-extension],[.229,h-.075,z-.184-extension]],.009,stop);
    // Pivot and short wiper on the lower part of the rear screen.
    const d=spec.rearCrown-spec.rearBase,baseY=top(spec.rearBase)-.028;
    const blade=(x,u)=>[x,baseY+(h-baseY)*u-.039*x*x,spec.rearBase+d*u*.802-.019];
    b.line([blade(-.104,.109),blade(.124,.181),blade(.259,.203)],.012,black);
    b.line([blade(-.006,.176),blade(.288,.202),blade(.554,.231)],.009,black);
    for(const s of [-1,1]){
      if(estate||crossover){
        const rail=(y,d)=>[s*.579,h+y,d];
        b.line([rail(-.079,z+.155),rail(-.026,z+.301),rail(-.014,-.36),rail(-.04,.152),rail(-.083,.265)],.013,brushed);
        for(const d of [z+.296,-.48,.128])b.box(s*.579,h-.052,d,.05,.054,.133,black);
      }
      // Vertical light signature on the rear quarter. It ends in the
      // horizontal lamp so its brake and running-light response stay linked.
      if(crossover)continue;
      const post=[[s*.755,.756,-L-.024],[s*.768,.824,-L+.002],[s*.735,.89,-L+.055],[s*.681,.928,-L+.112]];
      b.line(post,.027,darkRed);b.line(post.map(([x,y,z])=>[x,y,z-.024]),.009,lamp);
      if(estate)b.box(s*(W-.03),.227,0,.059,.104,1.927,graphite);
      else b.hinged(s,()=>b.box(s*(W-.004),.185,.19,.025,.016,1.457,satin));
    }
  }
}

export function deliverySide(b,sideAt,s,plate,satin){
  // The broad rear quarter is a steel pressing. Subdivide the vinyl
  // on the same convex surface to keep it legible under oblique lighting.
  const panel=(z,t,d=0)=>{
    const p=sideAt(z,t,.025*Math.sin(Math.PI*t)+d);
    p[0]*=s;return p;
  };
  const outline=[[-2.184,.176],[-2.115,.117],[-1.329,.117],[-1.276,.185],[-1.276,.775],
    [-1.342,.841],[-2.087,.841],[-2.167,.757],[-2.184,.176]];
  b.line(outline.map(([z,t])=>panel(z,t,.006)),.006,satin);
  const rows=Array.from({length:6},(_,i)=>Array.from({length:8},(_,j)=>panel(-1.728+s*(.398-.796*j/7),.291+.374*i/5,.009)));
  b.grid(rows,plate,true,delivery);
}

export function cabLight(b,roof,mat){
  for(const s of [-1,1]){
    b.grid([0,1].map(t=>[[-s*.157,roof+.055+t*.091,-.219+s*(.119-.014*t)],
      [s*.157,roof+.055+t*.091,-.219+s*(.119-.014*t)]]),mat,true,roofSign);
  }
}

// Compact crossover rocker cladding and under-run guards. All are baked
// with their host door or fascia and follow the same damage field.
function commuterTrim(b,spec,{black,satin,brushed,graphite,stop}){
  const {crossover,L,W,axle,width,radius,door,top,sill}=spec;
  if(!crossover){
    // A turned-up lip at the foot of the liftback, with a central stop lamp.
    const row=(d,y)=>Array.from({length:17},(_,i)=>{
      const u=i/8-1,z=-L+.067+d+.142*u*u;
      return [.78*u,top(z)+y-.035*u*u,z];
    });
    b.grid([row(-.035,-.018),row(-.063,.03),row(-.061,.054),row(-.024,.061),row(.068,.013),row(.092,-.021)],graphite);
    b.line(row(-.066,.042).slice(5,12),.008,stop);
    return;
  }
  for(const s of [-1,1]){
    for(const end of [-1,1]){
      const band=(offset,d)=>Array.from({length:25},(_,i)=>{
        const a=Math.PI*i/24,r=radius+offset,z=axle*end+r*Math.cos(a);
        return [s*(width(z)+d),radius+r*Math.sin(a),z];
      });
      const rows=[band(.041,-.01),band(.043,.032),band(.084,.029),band(.088,-.01)];
      b.grid(rows,black,s>0);
      for(const i of [0,24]){
        const edge=rows.map(r=>r[i]);
        b.grid([edge,edge.map(([x,,z])=>[x,sill,z])],black,(i===0)===(s>0));
      }
    }
    for(const [lo,hi,n] of [[door.back,door.rear,2],[door.rear,door.front,1]]){
      b.hinged(s*n,()=>{
        const half=(lo+hi)/2,w=hi-lo-.009;
        b.box(s*(W-.014),.27,half,.059,.168,w,black);
        b.box(s*(W+.018),.252,half,.009,.028,w-.012,brushed);
        b.box(s*(W+.016),.351,half,.009,.008,w-.013,graphite);
      });
    }
    for(const end of [-1,1]){
      const guard=(y,d,w)=>Array.from({length:11},(_,i)=>{
        const u=i/10;
        return [s*u*w,sill+y+.033*u*u,end*(L+d)];
      });
      b.grid([guard(.009,.011,.649),guard(.042,.027,.633),guard(.105,.039,.566),
        guard(.114,.024,.568)],satin,s===end);
      for(let i=0;i<3;i++)b.box(s*(.086+.157*i),sill+.068,end*(L+.035),.038,.067,.014,graphite);
    }
  }
}
