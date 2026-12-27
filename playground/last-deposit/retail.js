// Everything here is behind the shopfront, in its wall's metre coordinates.
// The rear wall, its fitted furniture, and the stock in the window are separate
// surfaces. All opaque parts use the same streaming batch as the floor above.
const crop=([x,y,w,h],u,v,a,b)=>[x+w*u,y+h*v,w*a,h*b];
export const stock=i=>i<6?[1027+i%2*512,1027+(i>>1)*256,506,250]:
  i===6?[1027,1795,381,250]:[1414,1795,340,250];
const bay=i=>[834+(i%4)*304,2+Math.floor(i/4)*170,300,166];
const blade=i=>[1762+(i%2)*143,1795+Math.floor(i/2)*35,139,31];
const list=i=>[1762+96*i,1971,91,55];
const pastry=i=>[1905+36*i,1935,32,31];
const label=i=>[1762+i*57,2032,53,13];
const paper='#f9f3df',coal='#202429',alum='#7e898c',slate='#3a454d',steel='#c6c9bf';
const ice='#e6fbff',amber='#ffdc96',wood='#704b31',oak='#bb8961';
const names=[
  ['한결마트','24H','#146158','#f8e7c6'],['다온컴퓨터','PC','#193150','#b5e4fc'],
  ['청솔식당','백반','#732824','#f6e1bb'],['온누리길약국','약','#f2f0e6','#19705d'],
  ['오후커피','☕','#202225','#f1d4a6'],['봄날꽃집','花','#eedeca','#4c594c'],
  ['성우갈비','숯불','#48271b','#efcc99'],['하루책방','책','#283a36','#edd7aa'],
  ['세탁광장','24H','#195468','#f4ece0']
];
const aliases={0:0,1:1,2:2,4:3,5:4,12:5,13:6,14:7,15:8};
const menus=[
 ['COFFEE','아메리카노  4.0','카페라떼   4.5','오늘의 원두 5.0'],
 ['점심 특선','제육볶음    9,000','된장찌개    8,000','김치찌개    8,000'],
 ['24H 셀프세탁','표준 코스   4,000','대형 이불   6,000','건조 5분   500']
];

// Leave a generous bleed for lower mips, even at the 2048 atlas setting.
// This strip shares a row with the book spines and the florist's stock.
export function paintRetail(c,font){
  c.save();c.textAlign='center';c.textBaseline='middle';
  const rect=(x,y,w,h,col)=>{c.fillStyle=col;c.fillRect(x,y,w,h);};
  const ink=(word,x,y,size,max,col,weight=700)=>{
    c.fillStyle=col;c.font=weight+' '+size+'px '+font;c.fillText(word,x,y,max);
  };
  for(let i=0;i<names.length;i++){
    const [name,badge,bg,fg]=names[i],[x,y,w,h]=blade(i);
    rect(x-2,y-2,w+4,h+4,bg);
    const g=c.createLinearGradient(x,y,x,y+h);
    g.addColorStop(0,'#07162585');g.addColorStop(.16,'#ffffff16');
    g.addColorStop(.62,'#faf9dd08');g.addColorStop(1,'#05131f82');
    rect(x,y,w,h,g);
    const mark=i%2?21:w-21;
    rect(x+mark-11,y+6,22,19,fg);ink(badge,x+mark,y+16,11,20,bg,900);
    ink(name,x+(i%2?84:55),y+16,i%3===1?20:22,92,fg,i%3===1?600:850);
    for(const u of [x+2,x+w-2])for(const v of [y+3,y+h-3])rect(u,v,.8,.8,'#0b152898');
  }
  // A small cut face of each cake. Crumb, fruit and ganache wrap around
  // the curved pieces in the café display rather than sitting on the glass.
  let seed=23893;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  for(let i=0;i<4;i++){
    const [x,y,w,h]=pastry(i);
    const a=['#da9f63','#3f2014','#c77d42','#9cbd78'][i];
    const b=['#f6e4ca','#9d6340','#eac993','#eccf96'][i];
    rect(x-2,y-2,w+4,h+4,a);
    for(let j=0;j<3;j++)rect(x,y+2+10*j,w,i===1?1.8:4,b);
    for(let j=0;j<180;j++)rect(x+rand()*w,y+rand()*h,.4+rand(),.2+rand(),j%2?'#ffffff32':'#22060842');
    if(i===0)for(let j=0;j<4;j++){
      c.beginPath();c.ellipse(x+5+j*7,y+11,2.9,4.5,.18,0,Math.PI*2);c.fillStyle='#ad3830';c.fill();
    }
    rect(x,y,w,3,i===1?'#291208':b);
    rect(x,y+h-3,w,3,'#50200f92');
  }
  for(let i=0;i<menus.length;i++){
    const [x,y,w,h]=list(i),color=[amber,paper,ice][i];
    rect(x-2,y-2,w+4,h+4,['#272120','#45231c','#1b4756'][i]);
    rect(x+7,y+16,w-14,.58,color);
    for(let j=0;j<4;j++)ink(menus[i][j],x+w/2,y+(j===0?9:12+j*12),j===0?11:9,w-12,color,j===0?800:500);
  }
  ['음료 · DRINKS','2+1   1,500원','신간 도서','ATM · 24H','TAKE OUT'].forEach((s,i)=>{
    const [x,y,w,h]=label(i);
    rect(x-2,y-2,w+4,h+4,['#204569','#ad301a','#6c432b','#0e5190','#37332a'][i]);
    ink(s,x+w/2,y+7,8,w-3,'#fff3dc');
  });
  c.restore();
}

export function alternateSign(tile,key){
  const n=aliases[tile];
  if(n===undefined||key%5<2)return;
  return blade(n);
}

// A shelf does not show the same set of boxes all the way round a corner.
// Mask the image edges with a kickboard, pull each shelf forward and keep
// the room above cabinet height free for signage, lighting and the ceiling.
export function roomShell(a,q){
  const {face,diagonal,ledge}=a;
  const {left,right,a0,a1,rear,rw,depth,H,profile:p,hero,detail,key}=q;
  const warm=p>=4&&p<=7,bar=p===4||p===5,bank=p===9,wash=p===8;
  const at=-depth,brass=warm||bank,cap=Math.min(H-.18,bar?2.44:bank?2.86:2.32);
  const base=bar?.269:p===7?.149:.178;
  const edge=brass?'#584132':'#394750',tone=warm?'#e9c5a4':'#c1cfcd';
  const source=wash?bay(15):bank?bay(21):stock(p);
  const art=wash?crop(source,.63,.218,.261,.281):bank?crop(source,.407,.165,.26,.751):source;
  const sideA=bank?crop(source,.423,.301,.186,.244):wash?crop(source,.79,.238,.107,.236):
    bar?crop(source,.017,.012,.283,.907):p===0?crop(source,.211,.013,.583,.962):crop(source,.02,.018,.57,.944);
  const sideB=bank?crop(source,.792,.179,.087,.272):wash?crop(source,.03,.241,.102,.537):
    bar?crop(source,.677,.011,.301,.92):p===0?crop(stock(1),.114,.017,.82,.966):crop(source,.334,.016,.657,.966);
  face(rear,at,.072,rw,H-.052,edge);
  // Coolers, the bank wall and the washers each have their own fronts.
  if(!bank&&!wash&&p!==0)face(rear,at+.014,base,rw,cap-base,tone,art);
  if(bank){
    const v=at+.053;
    // Timber fins and the illuminated bank insignia are a metre behind
    // the visitor seats. Don't mirror the street-side ATM photograph here.
    face(rear,v,.152,rw,cap-.205,'#e3c9a3',crop(source,.423,.33,.188,.212));
    for(let i=-8;i<=8;i++){
      const u=rear+i*rw/18;
      face(u,v+.02,.155,.029,cap-.246,'#846953');
      a.jamb(u-.012,v+.011,.155,.023,cap-.246,wood);
    }
    face(rear,v+.057,1.61,Math.min(2.18,rw),.536,paper,q.badge);
    face(rear,v+.078,.26,rw,.062,amber);
    for(const s of [-1,1]){
      const u=rear+s*rw*.421;
      cabinet(a,u,v+.223,.083,.301,.178,.486,'#6b5c54',steel);
      cabinet(a,u,v+.193,.566,.243,.132,.771,'#936f4a',amber);
      cabinet(a,u,v+.226,1.336,.285,.174,.402,amber,paper);
    }
  }
  for(const s of [-1,1]){
    const l=s<0?left:a1,r=s<0?a0:right,v=s<0?-.011:at,z=s<0?at:-.011;
    diagonal(l,v,r,z,.073,H-.062,edge);
    diagonal(l-s*.015,v,r-s*.015,z,base,cap-base,bar?'#976f4d':bank?'#e0e1d7':'#9caeb2',s<0?sideA:sideB);
  }
  if(p===0){
    // A bank of shallow, lit, individual cooler doors. The photo is split
    // at its five steel mullions to keep the bottles the correct size.
    const count=Math.max(1,Math.round(rw/.815)),step=rw/count;
    for(let j=0;j<count;j++){
      const u=a0+(j+.5)*step,f=(j+key)%5;
      face(u,at+.043,base,step-.016,cap-base,'#e7eff1',crop(source,(f+.018)/5,.019,.192,.957));
      if(hero||detail){
        face(u+step*.415,at+.092,.829,.025,.717,steel);
        face(u,at+.069,cap-.14,step*.84,.014,ice);
      }
    }
    face(rear,at+.053,.082,rw,.158,slate);
    face(rear,at+.054,cap-.021,rw,.131,slate);
    if(H>cap+.22)face(rear,at+.063,cap+.013,Math.min(rw,.837),.151,paper,label(0));
  }else if(wash){
    const count=Math.max(1,Math.round(rw/.845)),step=rw/count;
    for(let i=0;i<count;i++){
      const u=a0+step*(i+.5),v=at+.268;
      face(u,v,.151,step-.024,1.329,'#cad4d7',crop(source,.819,.483,.096,.333));
      if(i===0||i===count-1)a.jamb(u+(i===0?-1:1)*(.5*step-.012),at+.133,.148,.273,1.33,alum);
      if(detail)face(u,v+.005,1.289,step*.7,.025,i%3===0?amber:ice);
    }
    face(rear,at+.315,.097,rw,.083,coal);ledge(rear,at+.165,1.48,rw,.331,steel);
    face(rear,at+.018,1.501,rw,cap-1.49,tone,art);
    face(rear,at+.036,1.595,Math.min(1.05,rw*.85),.581,paper,list(2));
  }
  if(rw>1.27){
    if(detail)ledge(rear,at+.113,cap,rw,.236,brass?wood:alum);
    face(rear,at+.226,cap-.071,rw,.067,edge);
    face(rear,at+.223,cap-.089,rw*.93,.023,brass?amber:ice);
  }
  // A double-sided sleeve, hung below the ceiling, separates the back
  // bar from its service counter. Keep the customer sight line clear.
  if(bar&&rw>1.16){
    const x=rear+rw*((key&1)?.169:-.169),y=H-.703,v=at+.498;
    const w=Math.min(1.105,rw*.566);
    face(x,v,y,w,.566,paper,list(p===5?0:1));
    for(const s of [-1,1])face(x+s*w*.4,v,y+.564,.012,.148,coal);
  }
}

// Furniture is built as an open shell. From behind these opaque walls, its
// back can never be seen. Jambs, caps and the leading edge have real depth.
function cabinet(a,x,v,y,w,d,h,colour,top,tex){
  a.face(x,v,y,w,h,colour,tex);
  for(const s of [-1,1])a.jamb(x+s*w/2,v-d*.5,y,d,h,colour);
  a.ledge(x,v-d*.5,y+h,w+.016,d+.018,top);
}

function coffee(a,q){
  const {face,ledge,jamb}=a;
  const {shelf:x,width:w,cashier:z,cw,detail,hero,profile,key}=q;
  if(cw>.97){
    const y=.958,v=-1.138,u=z+cw*.224,r=Math.min(cw*.421,.831);
    if(hero){
      // A stepped pastry case with independent glazing and lit shelf edges.
      // Faces are open towards the counter, where staff load the trays.
      const span=Math.min(cw*.69,1.68),mid=z+.045,v=-.476;
      cabinet(a,mid,v,.081,span,.548,.466,'#6f4534',oak,crop(stock(5),.017,.959,.706,.04));
      for(const n of [-1,1]){
        const u=mid+n*(span/2-.014);
        face(u,v,.535,.024,.613,coal);
        jamb(u,v-.277,1.114,.53,.031,wood);
      }
      a.glass(mid,v-.011,.559,span-.028,.566,'#869fac');
      for(let i=0;i<2;i++){
        const y=.546+i*.286;
        ledge(mid,v-.279,y,span,.558,wood);
        face(mid,v+.002,y,span,.034,coal);
        face(mid,v+.005,y+.029,span*.97,.009,amber);
        for(let j=-2;j<=2;j++){
          const type=(j+2+2*i)%4,u=mid+(j-.044*i)*span*.19,z=v-.184-.024*type;
          const top=['#f2dfc4','#512613','#c87a3c','#94a467'][type];
          const h=[.093,.12,.074,.103][type],r=.086+.012*i,b=y+.062;
          ledge(u,z,b-.009,.237,.226,coal);
          if((i+j)%2){
            cabinet(a,u,z+r,b,r*1.82,r*1.87,h,paper,top,pastry(type));
          }else{
            for(let k=0;k<6;k++){
              const q=k*Math.PI/6,t=q+Math.PI/6;
              a.diagonal(u-r*Math.cos(q),z+r*Math.sin(q),u-r*Math.cos(t),z+r*Math.sin(t),
                b,h,paper,crop(pastry(type),k/6,0,1/6,1));
            }
            ledge(u,z,b+h,r*1.58,r*1.34,top);
          }
          if(type===0)for(let m=-1;m<=1;m++)face(u+m*.038,z+.038,b+h-.002,.032,.029,'#b4221b');
          face(u-.029,v-.04,y+.047,.072,.038,paper);
        }
      }
      ledge(mid,v-.275,1.148,span+.021,.552,slate);
      face(mid,v+.004,1.113,span+.022,.037,coal);
      face(mid,v-.002,1.098,span*.974,.014,amber);
      face(mid+span*.289,v+.012,.395,.378,.083,paper,label(4));
    }
    if(profile===5){
      cabinet(a,u,v,y,r,.367,.481,'#bab8aa',steel,crop(stock(5),.364,.444,.261,.296));
      face(u,v+.012,y+.038,r*.97,.033,coal);
      face(u,v+.018,y+.075,r*.95,.024,steel);
      if(detail){
        for(let j=0;j<3;j++){
          const pos=u+(j-1)*r*.233;
          cabinet(a,pos,v-.071,y+.481,.127,.107,.126+j*.029,'#eddec4',paper,
            crop(stock(5),.706+j*.047,.241,.046,.08));
        }
      }
    }else{
      cabinet(a,u,v,y,r,.291,.328,'#c9b69a',oak,crop(stock(4),.58,.263,.351,.156));
      face(u,v+.014,y+.302,r,.031,amber);
    }
  }
  if(w<.88)return;
  // Window seat settings: real layered trivets and a freestanding menu.
  if(!detail)return;
  const menu=x+w*.276,y=.916;
  const span=Math.min(w*.292,.368);
  face(menu,-.717,y,span,.271,paper,list(profile===5?0:1));
  jamb(menu+span*.5,-.768,y,.106,.266,wood);
  ledge(menu,-.766,y+.007,span+.042,.147,wood);
  for(const s of [-1,1]){
    const u=x-w*.14+s*Math.min(w*.197,.365),v=-.747-.071*(s+1);
    const colour=(key+s)%3===0?'#64554d':'#cfbfa5';
    ledge(u,v,y+.002,.231,.171,'#50352b');
    const r=.056,t=.096;
    for(let i=0;i<5;i++){
      const b=i*Math.PI*.2,c=b+Math.PI*.2;
      a.diagonal(u-r*Math.cos(b),v+r*Math.sin(b),u-r*Math.cos(c),v+r*Math.sin(c),y+.003,t,
        [wood,colour,paper,colour,oak][i]);
    }
    face(u,v+r+.002,y+t,.113,.012,paper);
  }
}

function market(a,q){
  const {face,ledge}=a;
  const {shelf:x,width:w,cashier:z,cw,detail,hero,key}=q;
  const paperTint='#f6efe9',shelfH=1.272;
  if(w>.57){
    const v=-.649,n=detail?4:3,h=shelfH/n;
    cabinet(a,x,v-.115,.089,w,.338,shelfH,slate,steel);
    // A deep rail in front of every row and alternating packet groups
    // leave dark shelf gaps as the viewer walks past, even at grazing angles.
    for(let j=0;j<n;j++){
      const y=.102+j*h,source=3-j;
      const groups=detail?Math.max(2,Math.floor(w/.59)):1,step=w/groups;
      for(let i=0;i<groups;i++){
        const u=x-w*.5+step*(i+.5),f=(key+i*3+j)%7;
        const row=Math.min(1,step/(j>1?2.61:2.08));
        const tex=crop(stock(1),.006+(1-row)*f/6,[.008,.269,.508,.756][source],row*.981,.209);
        face(u,v-(i%2)*.043,y+.039,step-.008,h-.063,paperTint,tex);
      }
      ledge(x,v-.037,y+.037,w+.024,.232,steel);
      face(x,v+.079,y,w+.03,.042,'#a9afad');
      if(detail)face(x+w*(j%2?-.215:.265),v+.085,y+.001,.186,.043,paper,label(1));
    }
    if(hero){
      // The top shelf has individual upstanding noodle packets. End faces
      // and crimped seams give them a silhouette above the refrigerator.
      const count=Math.floor(w/.197),pitch=w/count;
      for(let i=0;i<count;i++){
        const u=x+(i+.5-count*.5)*pitch,v=-.803-.026*(i%2);
        const y=.09+shelfH,ht=.213+.017*(i%3),size=pitch*.91;
        const tex=crop(stock(1),.007+((key+i)%9)*.109,.017,.097,.185);
        cabinet(a,u,v,y,size,.084,ht,'#ebd5b9','#cdb17d',tex);
        face(u,v+.002,y+ht-.009,size+.008,.011,'#d6bb8f');
      }
    }
  }
  if(cw>.62){
    // Under-counter impulse rack and the checkout. Preserve the tap terminal
    // and the opening into the aisle, both shared with the playable room.
    const v=-.866;
    cabinet(a,z,v,.079,cw,.582,.882,'#bac1c2',steel,crop(stock(1),.17,.514,.824,.458));
    face(z,v+.014,.899,cw+.031,.069,slate);
    if(cw>1.12){
      const u=z-cw*.216;
      cabinet(a,u,v-.106,1.087,.434,.079,.282,'#1d2830',slate,crop(stock(3),.043,.057,.139,.154));
      face(u,v-.144,.959,.064,.13,coal);
      ledge(u,v-.124,.977,.294,.175,coal);
      if(detail){
        const x=z+cw*.218,w=Math.min(cw*.384,.957);
        cabinet(a,x,v-.025,.962,w,.319,.501,'#eec48c',steel,crop(stock(1),.269,.497,.442,.477));
        for(const y of [.962,1.202,1.462])face(x,v-.012,y,w,.026,slate);
        face(x,v-.019,1.493,w*.858,.039,amber);
      }
    }
    const y=q.H-.432,span=Math.min(cw*.8,1.26);
    face(z,v-.243,y,span,.233,paper,[100,1028,80,25]);
    for(const s of [-1,1])face(z+s*span*.37,v-.242,y+.232,.014,.205,slate);
  }
}

function machines(a,q){
  const {shelf:x,width:w,cashier:z,cw,H}=q;
  const {face,ledge}=a;
  if(w>.68){
    const v=-.713,left=x-w*.46;
    // Folding table, laundry baskets and folded towels.
    for(const u of [x-w*.41,x+w*.41])a.jamb(u,v-.195,.089,.43,.799,slate);
    ledge(x,v-.19,.876,w,.455,steel);
    face(x,v+.038,.799,w,.079,alum);
    face(x,v-.019,.216,w*.776,.345,'#acc1cc',crop(bay(15),.19,.822,.086,.093));
    if(q.detail){
      for(let j=0;j<4;j++)cabinet(a,left+w*.24,v-.053-(j%2)*.026,.877+j*.054,Math.min(w*.411,.457),.246,.052,
        ['#46657b','#c7d6d1','#c7a290','#aebaca'][j],steel);
    }
  }
  if(cw>.63){
    const v=-.823,d=.496;
    cabinet(a,z,v,.082,d,.397,1.681,'#a0a29f',steel,crop(bay(15),.853,.427,.068,.408));
    face(z,v+.009,1.034,.375,.281,'#253138');
    face(z,v+.014,1.065,.316,.219,ice,crop(stock(3),.026,.08,.111,.224));
    face(z,v+.019,.852,.132,.031,coal);
    face(z,v+.018,1.432,.363,.204,paper,list(2));
    face(z,v-.254,H-.381,Math.min(cw*.831,1.296),.221,paper,blade(8));
  }
}

function bank(a,q){
  const {face,ledge}=a;
  const {shelf:x,width:w,cashier:z,cw,H}=q;
  const source=bay(21),v=-.608;
  if(w>1.03){
    const step=Math.min(w*.453,.897);
    // Freestanding cash machines. A recessed display, projecting steel
    // keypad and the outer privacy screens are visible edge-on.
    for(const s of [-1,1]){
      const u=x+s*step*.526;
      cabinet(a,u,v,.087,step,.599,2.052,'#cddde2',alum,crop(source,s<0?.053:.181,.383,.099,.535));
      face(u,v+.009,1.945,step*.691,.058,ice);
      ledge(u,v+.085,1.057,step*.829,.189,steel);
      face(u,v+.181,1.002,step*.829,.056,alum);
      a.jamb(u+step*.505*s,v+.097,.81,.222,.93,slate);
    }
    const span=step*2.067;
    face(x,v,2.139,span,.384,paper,label(3));
    ledge(x,v-.261,2.519,span,.534,alum);
  }
  if(cw>1.12){
    const dx=Math.min(cw*.465,1.219);
    const v=-1.372,w=dx*2;
    cabinet(a,z,v,.084,w,.644,.825,'#d4b894',oak,crop(source,.435,.65,.134,.076));
    face(z,v+.015,.846,w+.045,.089,paper);
    face(z,v+.019,.805,w,.028,amber);
    for(const s of [-1,1]){
      const u=z+s*dx*.519;
      cabinet(a,u,v-.13,1.012,.461,.054,.299,slate,alum);
      face(u,v-.155,.923,.054,.109,coal);
      face(u,v-.127,1.033,.406,.247,'#5e86a1',crop(stock(3),.028,.093,.115,.165));
      face(u+.293,v-.179,.914,.018,.423,steel);
      face(u+.293,v-.172,1.282,.221,.214,amber);
      // Visitor seats are separate from the counters behind.
      const p=-.487;
      cabinet(a,u,p,.471,.523,.497,.095,'#425266','#536378');
      cabinet(a,u,p,.566,.523,.101,.416,'#403b34','#776450',crop(source,.721,.691,.034,.079));
      face(u,p+.003,.959,.493,.014,'#8c897c');
      for(const n of [-1,1]){
        face(u+n*.212,p,.079,.032,.417,wood);
        face(u+n*.212,p-.434,.079,.032,.417,wood);
        a.jamb(u+n*.212,p-.217,.226,.461,.023,wood);
      }
    }
    face(z,v+.046,.921,.019,.511,steel);
    face(z,v+.052,1.324,.292,.116,paper,q.badge);
  }
  for(const s of [-1,1])for(let j=0;j<3;j++){
    const pos=q.rear+s*q.rw*.314,depth=-q.depth*(.242+.243*j);
    ledge(pos,depth,H-.082,.476,.498,slate);
    ledge(pos,depth,H-.086,.43,.454,ice);
  }
}

// The curbside view mostly sees these objects against the backlit shelves.
// A small fraction of shops gets a more densely stocked front window.
export function retailFurniture(a,q){
  const {profile:p,detail,shelf:x,width:w,cashier:z,cw,key}=q;
  if(p===0)return market(a,q);
  if(p===8)return machines(a,q);
  if(p===9)return bank(a,q);
  if(p===4||p===5)return coffee(a,q);
  if(!detail||w<.76||cw<.88)return;
  const {face,ledge}=a;
  if(p===7){
    // Stepped flower stand and zinc buckets with different arrangements.
    const span=Math.min(cw*.84,1.47);
    for(let i=0;i<3;i++){
      const u=z+span*(i-1)/3,h=.519+((i+key)%3)*.145,v=-.965-.033*(i%2);
      const f=[.061,.409,.626][i];
      cabinet(a,u,v,.961,span*.315,.245,h,'#e3c7ad','#87936c',crop(stock(7),f,.267,.217,.712));
      face(u,v+.008,.964,span*.317,.065,alum);
    }
    face(x,-.203,q.H-.46,Math.min(1.01,w*.8),.229,paper,[930,1028,80,25]);
  }else if(p===6){
    const v=-.846;
    const stack=Math.min(.545,cw*.342);
    for(let i=0;i<4;i++){
      const u=z+cw*.231+.017*(i%2);
      cabinet(a,u,v,.96+i*.061,stack,.301,.059,'#d0b699',i%2?wood:slate,crop(stock(6),.17,.922,.22,.048));
    }
    face(z+cw*.231,v+.021,1.204,.47,.117,paper,label(2));
  }else if(p===2){
    const span=Math.min(.767,cw*.363);
    for(let j=0;j<3;j++){
      const v=-.941-j*.152;
      cabinet(a,z+cw*.235,v,.958,span,.137,.214+j*.103,'#c5d4cf',steel,crop(stock(2),.11+j*.115,.098,.21,.183));
      face(z+cw*.235,v+.009,.965+j*.099,span,.027,'#008478');
    }
  }else if(p===3){
    const v=-.94;
    for(let i=0;i<2;i++){
      const u=z+cw*(.147+.167*i),span=Math.min(.184,cw*.151);
      cabinet(a,u,v,.959,span,.29,.512,'#46535c',alum,crop(stock(3),.369+i*.094,.081,.089,.358));
      face(u,v+.006,1.282,span*.636,.018,ice);
    }
  }
}
