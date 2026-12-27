// Ambient coachwork packages. The ordinal belongs to a pooled traffic slot,
// never to a saved car type. A missing ordinal always gives the story model.
export const coachwork=Object.freeze({sedan:'estate',tuner:'hatch',van:'delivery',taxi:'cab'});
export function fleetStyle(type,index){
  if(!Number.isInteger(index)||index<0||!Object.hasOwn(coachwork,type))return '';
  const use=type==='sedan'?index%5===0||index%5===2:type==='taxi'?index%3===1:index%3!==1;
  return use?coachwork[type]:'';
}

// Save a stable, type-specific style and the final paint (including resprays),
// never a transient pool index. Version 1 saves without this field stay stock.
export function validFleet(type,trim){
  return trim===undefined||!!trim&&typeof trim==='object'&&!Array.isArray(trim)&&
    Object.hasOwn(coachwork,type)&&Object.keys(trim).length===2&&
    Object.hasOwn(trim,'style')&&trim.style===coachwork[type]&&
    Object.hasOwn(trim,'color')&&Number.isInteger(trim.color)&&trim.color>=0&&trim.color<=0xffffff;
}

export function fleetPaint(style,index){
  if(style==='delivery')return index%2===0?0xe9edf1:0xdadbd5;
  if(style==='cab')return 0x161820;
}

const plates={
  estate:['52도 3917',0],hatch:['237마 9125',1],
  delivery:['86누 5208',2],cab:['서울33바 2308',3]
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

// The windscreen and cabin hard points do not move. Only the D-pillar,
// overhang and tail gate change within the original collision envelope.
export function fleetBody(spec,style){
  const estate=style==='estate',hatch=style==='hatch';
  Object.assign(spec,{style,estate,hatch,longRoof:estate||hatch,
    delivery:style==='delivery',cab:style==='cab'});
  if(spec.longRoof){
    spec.rearBase=estate?-2.214:-2.206;
    spec.rearCrown=estate?-1.813:-1.492;
    spec.deck=spec.rearBase+.081;
  }
  return spec;
}

// Reuse the body builder, so both the trim and vinyl stay attached to a
// hinged or crushed panel. All details share the original opaque draw.
export function fleetTrim(b,spec,materials){
  const {delivery:freight,cab:premium,estate,hatch,roof:h,L,W,width,top,door}=spec;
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
  if(estate||hatch){
    const z=spec.rearCrown;
    const extension=hatch?.13:0;
    // A wrapped spoiler with an integrated upper stop lamp above the screen.
    const arch=(dy,d,w)=>Array.from({length:11},(_,i)=>{
      const u=i/5-1;return [u*w,h+dy-.048*u*u,z+d+.071*u*u];
    });
    b.grid([arch(-.109,-.095,.674),arch(-.085,-.175-extension,.679),arch(-.056,-.178-extension,.685),
      arch(-.039,-.154-extension,.685),arch(-.022,.115,.686),arch(-.055,.155,.681)],hatch?graphite:paint);
    b.line([[-.229,h-.075,z-.184-extension],[0,h-.069,z-.184-extension],[.229,h-.075,z-.184-extension]],.009,stop);
    // Pivot and short wiper on the lower part of the rear screen.
    const d=spec.rearCrown-spec.rearBase,baseY=top(spec.rearBase)-.028;
    const blade=(x,u)=>[x,baseY+(h-baseY)*u-.039*x*x,spec.rearBase+d*u*.802-.019];
    b.line([blade(-.104,.109),blade(.124,.181),blade(.259,.203)],.012,black);
    b.line([blade(-.006,.176),blade(.288,.202),blade(.554,.231)],.009,black);
    for(const s of [-1,1]){
      if(estate){
        const rail=(y,d)=>[s*.579,h+y,d];
        b.line([rail(-.079,z+.155),rail(-.026,z+.301),rail(-.014,-.36),rail(-.04,.152),rail(-.083,.265)],.013,brushed);
        for(const d of [z+.296,-.48,.128])b.box(s*.579,h-.052,d,.05,.054,.133,black);
      }
      // Vertical light signature on the rear quarter. It ends in the
      // horizontal lamp so its brake and running-light response stay linked.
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
