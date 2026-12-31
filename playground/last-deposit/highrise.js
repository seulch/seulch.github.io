// Small lettering shares the existing facade sheet. The names are fictional.
const districts=[
  ['다온센터','#b6e0db','#358993'],['한빛빌딩','#e3e0d6','#e19e62'],
  ['세림타워','#e5eff7','#6883bc'],['온결회관','#e8ddca','#c5966b'],
  ['정원빌딩','#c5e1d1','#5baf98'],['두레타워','#b6cfe3','#4b98d9'],
  ['가온센터','#e3cbb6','#d07054'],['은솔회관','#e2e6e4','#6292a3']
];
const badge=i=>[258+(i>>2)*128,1507+(i%4)*32,124,28];
export function roofSigns(c,font){
  c.save();c.textAlign='center';c.textBaseline='middle';
  for(let i=0;i<districts.length;i++){
    const [word,ink,accent]=districts[i],[x,y,w,h]=badge(i);
    c.save();c.translate(x,y);
    c.fillStyle='#171f28';c.fillRect(-2,-2,w+4,h+4);
    c.fillStyle=accent;
    if(i%3===0){
      for(let j=0;j<3;j++)c.fillRect(6+j*6,13-j*4,4,9+j*4);
    }else if(i%3===1){
      c.beginPath();c.arc(15,14,9,0,Math.PI*2);c.fill();
      c.fillStyle='#171f28';c.fillRect(4,13,22,2.5);
    }else{
      c.translate(14,14);c.rotate(.7854);c.fillRect(-7,-7,14,14);
      c.fillStyle='#171f28';c.fillRect(-3,-3,6,6);c.rotate(-.7854);c.translate(-14,-14);
    }
    c.fillStyle=ink;c.font='800 21px '+font;c.fillText(word,74,15,91);
    c.restore();
  }
  c.restore();
}

// Upper faces use linear tints in [0,1). Store the address in the integer
// part of each channel, leaving the fractional tint intact. This avoids a
// fourth attribute on every curb, tree base and shop in a sector.
export function addressPane(c,design,level,column,flip,turn=0,width=0,height=0){
  c.r+=design.key;
  // Sending the bay pitch with the face avoids reconstructing it from
  // screen-space derivatives of world positions several kilometres away.
  // Cap tint below one so float32 rounding cannot carry into the address.
  const w=Math.min(254,Math.round(width*32)),h=Math.min(254,Math.round(height*32));
  c.g=Math.min(.995,c.g)+level+128*h;
  c.b=Math.min(.995,c.b)+turn*128+column*2+Number(flip)+512*w;
  return c;
}

const steel=['#666c73','#776859','#3c4e57','#616e72','#625b57','#838994'];
const cap=['#a7aeb0','#c09e74','#859ca0','#919c98','#947869','#b2b3ad'];
export function highFinish(a,base,H,design,floors,cols,bays,front,tower,side){
  const {key,skin,pattern,home,id}=design;
  const w=a.width;
  if(H<5.6||w<6||!front&&!tower)return;
  const tone=key%6,frame=steel[tone],edge=cap[tone],pitch=H/floors;
  const limestone=tone===5||tone===1;
  const group=key%5;
  // A mechanical transfer floor wraps the corners. The ventilation belt
  // replaces one run of glass at natural slab joints on larger towers.
  if(tower&&floors>=8&&w>=12&&group!==0){
    const floor=Math.floor(floors*(.34+.38*skin));
    const y=base+floor*pitch,depth=.39+.13*pattern,belt=group===1?.97:group===4?1.57:.61;
    a.ledge(0,depth/2,y-.11,w,depth,'#232d35');
    a.face(0,depth,y-.11,w,belt,'#172028');
    const n=group===4?6:3;
    for(let i=0;i<n;i++)a.face(0,depth+.023,y+(i+.18)*(belt-.15)/n,w,.061,frame);
    a.face(0,depth+.027,y+belt-.11,w,.104,edge);
    if(group===1||group===4){
      const step=w/Math.max(1,Math.round(w/4.7));
      for(let u=-w*.5+.05;u<w*.5;u+=step)a.face(u,depth+.035,y-.11,.132,belt+.09,frame);
    }
  }
  // Stone lift core, outlined champagne fins or wide returning end piers.
  // These are offset from the glazing, not painted stripes in the room sheet.
  const baysWide=cols*bays,cell=w/baysWide;
  if(!home&&w>=10&&H>=8.5&&(tower||front)&&group!==3){
    const shaft=group===2&&w>=14&&H>=11;
    const wide=shaft?Math.min(4.4,cell*.92):limestone?.68:.367;
    const d=shaft?.56:group===0?.39:.46;
    for(const n of [-1,1]){
      if(shaft&&n!==(key%2?1:-1))continue;
      const x=n*(w/2-(shaft?cell*.5:.5));
      a.face(x,d,base,wide,H,shaft?'#303a42':frame);
      a.jamb(x-n*wide*.5,d*.5,base,d,H,'#29343c');
      a.jamb(x+n*wide*.5,d*.5,base,d,H,frame);
      a.face(x-n*wide*.4,d+.017,base,.061,H,edge);
      if(shaft){
        a.face(x+n*wide*.41,d+.017,base,.05,H,edge);
        a.face(x,d+.012,base,wide*.59,H,'#1a262e');
        for(let i=1;i<floors;i+=2)a.face(x,d+.029,base+i*pitch,wide,.115,frame);
      }
    }
  }
  if(!tower&&front&&!home&&pattern<.48&&H>6.8){
    const y=base+Math.min(floors-1,2)*pitch-.18;
    a.ledge(0,.287,y,w,.574,'#303238');a.face(0,.575,y,w,.213,frame);
    a.face(0,.58,y+.163,w,.041,edge);
  }
  // Restrict named prominent cornices to a fraction of commercial blocks.
  if(!home&&!id&&front&&w>11.9&&H>10.2&&key%13<4&&(side===0||side===2)){
    const W=Math.min(w*.53,9.1),h=W*.207;
    const x=(key%2?-1:1)*(w/2-W*.5-.85),y=base+H-h-.21;
    a.box(x,.364,y,W+.13,.642,h+.082,'#202a33','#778188');
    a.face(x,.692,y+.041,W,h,'#ffffff',badge((key>>3)%8));
    a.face(x,.699,y+h+.041,W+.13,.043,edge);
  }
}

// Deep shadow slots below coping, asymmetric stair towers, screened chiller
// plant and a separate radio head. Use only the existing opaque sector mesh.
export function roofPlant(b,x,z,w,l,h,d,tower,rand,grille){
  const {key,pattern,skin}=d;
  const tone=key%6,frame=steel[tone],edge=cap[tone],dark='#1c2730';
  const full=tower&&w>9&&l>9,short=Math.min(w,l);
  const lip=full?.62+skin*.44:.286+pattern*.22;
  const y=h+lip;
  if(d.plan&&!d.drop){
    parapet(b,w,l,h,lip,d.plan,dark,'#434b54');
    // Keep rooftop screens inside the angled parapet.
    const margin=d.plan.radius*(d.plan.round?.76:1.06);
    w-=margin;l-=margin;
  }else{
    b.box(x,h,z,w+.14,lip,l+.14,dark,'#434b54');
    if(h>=12&&short>5.1)b.box(x,y-.082,z,w+.29,.104,l+.29,frame,edge);
  }
  if(full){
    const type=key%5;
    const W=w*(type===3?.81:.34+.26*skin),L=l*(type===0?.78:.32+.29*pattern);
    const X=x+(w-W)*(pattern-.5)*.79,Z=z+(l-L)*(skin-.5)*.79;
    const H=Math.min(7.8,1.78+h*.042)*(.78+rand()*.5);
    const cool=type===3||type===1;
    // Street-facing roof screens rise above the coping. Placing them at
    // the eaves keeps their silhouette in view from the opposite pavement.
    if(type===4||type===1){
      const s=type===4?1:-1,k=w*.31*s,span=w*.345;
      const rise=1.2+Math.min(h*.026,2.35),rear=z+l*.5-.565;
      b.box(k,y,rear,span,rise,.84,'#263743','#53616c');
      b.face(k,rear+.432,y+.07,span-.13,rise-.19,1,0,'#bfc7c8',grille);
      b.box(k,y+rise-.14,rear,span+.17,.16,1.017,edge);
      b.box(k-s*span*.337,y+rise,rear,span*.328,.811,.74,frame);
    }else if(type===3&&w>15){
      const z0=z+l*.5-.51;
      for(let j=0;j<7;j++)b.box(w*(j/6-.5)*.96,y,z0,.154,1.04,.67,frame);
      b.box(x,y+.98,z0,w*.98,.23,1.01,frame,edge);
    }
    b.box(X,y,Z,W,H,L,cool?'#445662':'#303940','#646b71');
    b.box(X,y+H-.201,Z,W+.23,.245,L+.23,frame,edge);
    // Finned screen at a high roofline. Vertical slots remain legible
    // against a bright sky at a lower cost than tessellated mechanical plant.
    for(const n of [-1,1]){
      b.face(X,Z+n*(L*.5+.025),y+.22,W*.92,H*.72,n,0,'#bdced4',grille);
      b.face(X+n*(W*.5+.025),Z,y+.22,L*.86,H*.72,0,n,'#adbdc4',grille);
    }
    const head=type===1||type===4?H*.74:H*.34;
    const side=type%2?1:-1;
    const core=X+W*.23*side;
    b.box(core,y+H,Z,W*.391,head,L*.74,'#303a44','#636d71');
    if(type===0||type===2){
      const k=Math.min(3.4,(w-W)*.29);
      const end=X-(W*.5+k*.65)*Math.sign(X-x||1);
      for(const s of [-1,1])b.box(end,y,Z+s*L*.25,k,H*.61,k,'#536068','#252f37');
    }else{
      const depth=type===3?L*.42:L*.72;
      b.box(X-side*W*.245,y+H,Z,W*.361,head*.54,depth,'#43515b','#2c3742');
    }
    if(type!==4){
      const pole=2.35+rand()*3.8;
      const top=y+H+head;
      b.box(core,top,Z,.151,pole,.151,'#455465');
      b.box(core,top+pole,Z,.235,.206,.235,'#ea583e','#ff9661');
      if(type===2||type===1){
        b.box(core,top+pole*.58,Z,1.54,.096,.09,'#455561');
        for(const s of [-1,1])b.box(core+s*.69,top+pole*.44,Z,.237,1.61,.297,'#919999');
      }
    }
  }else if(short>3&&h>6&&key%9!==8){
    const W=Math.min(w*.34,4.25),L=Math.min(l*.38,4.8);
    const X=x+w*(skin-.5)*.47,Z=z+l*(pattern-.5)*.47,H=1.79+.81*skin;
    b.box(X,y,Z,W,H,L,'#414852','#555d65');
    b.face(X,Z+L/2+.018,y+.23,W*.76,1.24,1,0,'#9aabb4',grille);
    if(key%2)b.box(X,y+H,Z,W+.19,.15,L+.19,'#242e38','#727779');
    if(key%4===0&&h>9){
      const mast=y+H+.15;
      b.box(X,mast,Z,.085,2.17,.085,'#788186');
      b.box(X,mast+1.7,Z,1.07,.069,.056,'#819399');
    }
  }
}

// A parcel keeps its ground floor and all of its doors. Above the shop
// roofs, selected offices turn the corner with one canted face or three
// shallow panes around a radius. The same plan closes the parapet above.
export function parcelSeed(x,z,w,l,h){
  return Math.imul(Math.round(x*17+w*991),73856093)^Math.imul(Math.round(z*17+l*563),19349663)^Math.round(h*113);
}
export function officePlan({w,l,h,use,id,concourse,s,e},key){
  const short=Math.min(w,l);
  if(concourse||id||use==='residential'||short<8.8||h<12.5||short>78)return null;
  const k=key%13;
  if(k>=(h>=34?9:h>=21?6:3))return null;
  const round=(k===0||k===4||k===7)&&short>14.5;
  const radius=Math.min(short*(round?.238:.193),round?6.64:4.94,1.5+h*.089);
  const primary=s?(e?0:3):(e?1:2);
  // Wrap two street corners, the entire floor, or just the prominent corner.
  const cuts=[0,0,0,0];
  cuts[primary]=radius;
  if(k===1||k===3||k===7){
    for(let i=0;i<4;i++)cuts[i]=radius;
  }else if(k===2||k===4||k===6){
    cuts[primary^3]=radius;
  }else if(k===5||k===8){
    cuts[primary^2]=radius*.71;
  }
  return {cuts,round,radius};
}

export function turnPoints(span,r,rounded){
  if(!r)return [[span/2,0]];
  if(!rounded)return [[span/2-r,0],[span/2,-r]];
  const q=.8660254037844386;
  return [[span/2-r,0],[span/2-r*.5,(q-1)*r],[span/2-(1-q)*r,-r*.5],[span/2,-r]];
}

export function roofRing(w,l,plan){
  const points=[];
  for(let i=0;i<4;i++){
    const width=i%2?l:w,depth=i%2?w:l;
    for(const [u,v] of turnPoints(width,plan.cuts[i],plan.round)){
      const z=depth/2+v;
      points.push(i===0?[u,z]:i===1?[z,-u]:i===2?[-u,-z]:[-z,u]);
    }
  }
  return points;
}

// A closed, convex roof. Straight chords, sills and cap corners share
// exactly the same vertices, even on one-sided asymmetric setbacks.
export function parapet(b,w,l,y,h,plan,side,top){
  const loop=roofRing(w,l,plan),n=loop.length;
  const at=i=>[loop[i][0],y+h,loop[i][1]];
  for(let i=0;i<n;i++){
    const [x,z]=loop[i],[u,v]=loop[(i+1)%n];
    const len=Math.hypot(x-u,z-v);
    b.face((x+u)/2,(z+v)/2,y,len,h,(u-x)/len,(v-z)/len,side);
  }
  for(let i=1;i<n-1;i+=2)b.quad(at(0),at(i),at(i+1),at(Math.min(n-1,i+2)),top);
}
