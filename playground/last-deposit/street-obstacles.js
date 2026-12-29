// Static outdoor layout, shared by the renderer and the physical map.
// No graphics library, DOM or mutable random state is required.
import {bendAmount} from './scooter-fall.js';
import {hotelStiles} from './concourse.js';
import {crossingRails} from './crossing-rails.js';
import {parkClearing} from './parkways.js';
import {planForecourts} from './forecourts.js';
const plans=new WeakMap();
const {sin,cos,abs,max,ceil,PI}=Math;
export const streetSectorSize=114;
export function streetObstacles(world){
  return streetPlan(world).obstacles;
}
export function streetPlan(world){
  // Cache the original placement decisions, made with just building/water
  // collisions. Later calls may see the finished street-obstacle index.
  const {places}=world;
  if(plans.has(places))return plans.get(places);
  const plan={obstacles:[],sectors:new Map(),parcels:[],clutter:[],stops:[],gantries:[]};
  function box(q,x,z,w,l,h,kind){
    plan.obstacles.push({...place(q,x,z),yaw:q.yaw,w,l,h,kind,motion:q.motion});
  }
  function post({x,z},r,h,kind){
    const foot={x,z,r,h,kind};
    plan.obstacles.push(foot);
    return foot;
  }
  sectors(world,plan,post);
  roadFurniture(world,plan,box);
  neighborhood(world,plan,box);
  parcels(world,plan,box);
  landmarks(world,plan,box);
  wallEquipment(world,plan,box);
  planForecourts(world,plan,streetSectorSize);
  crossingRails(world,plan);
  plans.set(places,plan);
  return plan;
}

function place(p,x,z,angle=p.yaw){
  const a=cos(angle),b=sin(angle);
  return {x:p.x+x*a+z*b,z:p.z-x*b+z*a};
}

// A nominal curb may cross a branching street at an oblique junction.
// Test the whole footing before putting a post there.
function pavement(p,r,road){
  return !road(p)&&!road({x:p.x-r,z:p.z})&&!road({x:p.x+r,z:p.z})
    &&!road({x:p.x,z:p.z-r})&&!road({x:p.x,z:p.z+r});
}
function gap(r,node){
  if(node.links.length<3)return 0;
  let width=0;
  for(const q of node.links){
    // A narrow turning pocket branches out of the through lane. It is not
    // a street crossing and does not need a second zebra on the main road.
    if(q.id===r.id||r.oneway&&q.oneway&&q.width<6.8&&!q.name)continue;
    const crossing=abs(sin(q.yaw-r.yaw));
    if(crossing>.38)width=max(width,q.width*.5/max(.8,crossing));
  }
  return width?width+.54:0;
}

// Split roads identically on both sides of a streaming boundary. Only the
// first and last pieces retain their source intersection's links.
function sectors({roads,streetSamples,solids,places,parks,offset,rng,inside,road,dist,contains},plan,post){
  const groups=plan.sectors,size=streetSectorSize;
  function tile(p){
    const u=Math.floor(p.x/size),v=Math.floor(p.z/size),k=u*1000+v;
    if(!groups.has(k))groups.set(k,{x:(u+.5)*size,z:(v+.5)*size,lots:[],lights:[],trees:[],roads:[]});
    return groups.get(k);
  }
  for(const lot of solids)if(!lot.special||lot.concourse)tile(lot).lots.push(lot);
  for(const p of streetSamples)tile(p).lights.push(p);
  for(const r of roads){
    const n=Math.max(1,Math.ceil(r.len/95));
    for(let i=0;i<n;i++){
      const a=i?offset(r.a,r.yaw,i*r.len/n):r.a,b=i===n-1?r.b:offset(r.a,r.yaw,(i+1)*r.len/n);
      const piece=n===1?r:{...r,a:a.links?a:{...a,links:[]},b:b.links?b:{...b,links:[]},len:r.len/n};
      const begin=gap(piece,piece.a),finish=gap(piece,piece.b),usable=piece.len-begin-finish;
      const startCross=begin>=3.8&&piece.width>=7&&usable>=11;
      const endCross=finish>=3.8&&piece.width>=7&&usable>=19;
      const layout={piece,begin,finish,startCross,endCross,startSignal:null,endSignal:null};
      tile({x:(a.x+b.x)/2,z:(a.z+b.z)/2}).roads.push(layout);
      if(piece.width>9)for(const side of [1,-1]){
        if(side>0?(!startCross||piece.oneway):!endCross)continue;
        const z=side>0?begin+2.26:piece.len-finish-2.26;
        for(const d of [0,2.15,2.75,3.45,4.25,5.35,6.4]){
          const along=z+side*d;
          if(along<=begin||along>=piece.len-finish)break;
          const q=offset(a,piece.yaw,along,side*(piece.width*.5+.54));
          if(inside(q.x,q.z,.205)||!pavement(q,.24,road))continue;
          layout[side>0?'startSignal':'endSignal']=along;
          layout[side>0?'startFoot':'endFoot']=post(q,.168,6.19,'signal');
          break;
        }
      }
    }
  }
  // Preserve the seeded layout on the rest of the block. A signal can
  // belong to another streaming tile at a corner, so check both sides.
  const signals=new Map(),cell=(x,z)=>Math.floor(x/8)*4096+Math.floor(z/8);
  for(const q of plan.obstacles)if(q.kind==='signal'){
    const k=cell(q.x,q.z);
    if(!signals.has(k))signals.set(k,[]);
    signals.get(k).push(q);
  }
  function clearOfSignal(p){
    const k=cell(p.x,p.z);
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      if(signals.get(k+i*4096+j)?.some(q=>dist(p,q)<1.42))return false;
    }
    return true;
  }
  const random=rng(2803);
  for(const poly of parks){
    const x=poly.map(q=>q[0]),z=poly.map(q=>q[1]);
    const a=Math.min(...x),b=Math.max(...x),c=Math.min(...z),d=Math.max(...z);
    for(let i=a;i<b;i+=11)for(let j=c;j<d;j+=11){
      const p={x:i+random()*11,z:j+random()*11};
      if(contains(poly,p.x,p.z)&&!inside(p.x,p.z,1)&&!road(p))tile(p).trees.push(p);
    }
  }
  for(const q of groups.values()){
    const random=rng(4211+q.x*7+q.z*31),lights=[];
    const tree=(p,h,variant)=>{
      if(!clearOfSignal(p))return null;
      post(p,Math.min(.32,h*.029),h,'tree');
      return {x:p.x,z:p.z,h,variant};
    };
    for(const p of q.lights)for(const side of p.oneway?[-1]:[-1,1]){
      const x=side*(p.width/2+.5),power=side===1&&p.width<=9;
      const transformer=power&&(random()>.47||dist(p,places.garage)<10);
      const foot=post(offset(p,p.yaw,0,x),.19,power?9.82:7.14,power?'utility pole':'streetlamp');
      let planting=null;
      if(random()<(p.width<7?.19:.7)){
        const t=offset(p,p.yaw,4.2,x);
        if(!inside(t.x,t.z,.8)&&!road(t)&&dist(t,places.loading)>6&&dist(t,places.station)>7)
          planting=tree(t,5.7+random()*3.4,random()>.47);
      }
      lights.push({p,x,side,transformer,planting,foot});
    }
    q.lights=lights;
    q.trees=q.trees.map(p=>{
      // Consume the original draws even for a gap, keeping all other
      // tree sizes and collision radii stable for old checkpoints.
      const h=6.4+random()*6,variant=random()>.6;
      return parkClearing(p.x,p.z)?null:tree(p,h,variant);
    }).filter(Boolean);
  }
}

function roadFurniture({places,streetSamples,dist,road,inside},plan,box){
  // Match the building clearance check used when laying out a shelter.
  function clear(a,b,r){
    const n=ceil(dist(a,b)/1.6);
    for(let i=1;i<n;i++)if(inside(a.x+(b.x-a.x)*i/n,a.z+(b.z-a.z)*i/n,r))return false;
    return true;
  }
  const placed=[],stops=[];
  const sites=Object.values(places);
  const nearSite=p=>sites.some(site=>dist(site,p)<24);
  for(const p of streetSamples){
    if(!p.oneway||p.width<11||p.kind!=='primary')continue;
    const yaw=p.yaw-Math.PI/2;
    if(p.name==='테헤란로'){
      if(placed.some(q=>Math.sin(q.yaw)*Math.sin(p.yaw)>0&&dist(p,q)<330))continue;
      // Center between the lamp poles rather than attaching a second pole to one.
      const q=place(p,10,0,yaw);
      const post=place(q,0,p.width/2+.45,yaw);
      if(nearSite(post)||road(post)||inside(post.x,post.z,.4))continue;
      const frame={...q,yaw};
      plan.gantries.push({frame,p});
      box(frame,0,p.width/2+.45,.38,.38,9.32,'gantry');
      placed.push(p);
    }else if(stops.length<48&&['강남대로','영동대로','선릉로','봉은사로','논현로'].includes(p.name)){
      const q=place(p,8,p.width/2+1.48,yaw);
      if(nearSite(q)||stops.some(stop=>dist(stop,q)<275))continue;
      const a=place(q,-3.6,0,yaw),b=place(q,3.6,0,yaw);
      if(road(a)||road(b)||road(q)||inside(a.x,a.z,.88)||inside(b.x,b.z,.88)||!clear(a,b,.96))continue;
      const frame={...q,yaw};
      if([-3.25,3.25].some(x=>!pavement(place(frame,x,.73),.135,road)))continue;
      plan.stops.push(frame);stops.push(q);
      // Keep the shelter open on all four sides. Only the rear posts,
      // timetable and seat block passage under the cantilevered roof.
      for(const s of [-1,1])box(frame,s*3.25,.73,.125,.13,3,'shelter post');
      box(frame,-2.3,.63,1.24,.12,2.27,'timetable');
      box(frame,0,.33,2.23,.55,1.04,'bench');
    }
  }
}

function neighborhood({places,solids,rng,road,inside,dist},plan,box){
  function courier(q,variant){
    q.motion=movable(q,'delivery scooter',.31,115,1.13,1.4);
    plan.clutter.push({frame:q,variant,scooter:true});
    const lean=variant%2?-.07:.07;
    box(q,-.187,lean*.75,1.83,.52,1.29,'delivery scooter');
    box(q,.721,lean*.25,.36,.16,.58,'scooter wheel');
    box(q,.389,lean,.178,.805,1.28,'handlebars');
  }
  function recycling(q,pair,variant){
    function item(x,z,kind,w,l,h,id,kg){
      const frame={...place(q,x,z),yaw:q.yaw};
      frame.motion=movable(frame,kind,l/2,kg,w/2,h);
      plan.clutter.push({frame,variant:id,cartons:kind==='cardboard'});
      box(frame,0,0,w,l,h,kind);
    }
    item(pair?-.325:0,0,'recycling bin',.54,.482,.98,variant,19);
    if(pair)item(.302,0,'recycling bin',.54,.482,.98,variant+1,19);
    if(variant%2)item(pair?.933:.593,.064,'cardboard',.536,.399,.27,variant,3);
  }
  // (frontage, offset from door, distance from wall, angle from facade,
  // finish). Keep mirrors inside the wall-side 1.25 m of pavement.
  const parked=[
    ['garage',-5.7,.842,-.159,0],['shop',-5.62,.665,Math.PI+.096,1],
    ['karaoke',5.63,.747,.133,2],['cafe',4.446,.717,Math.PI+.104,0],
    ['print',-6.53,.841,-.189,1],['club',-5.628,.945,Math.PI+.197,3]
  ];
  const sets=[['home',-4.3,.543,false,1],['garage',10.74,.753,true,2],
    ['shop',5.691,.497,false,2],['karaoke',-5.28,.471,true,1],
    ['cafe',-4.64,.495,false,0],['clinic',-7.86,.513,true,0],
    ['print',6.64,.447,true,3],['club',5.55,.552,false,1]];
  const front=(id,u,v)=>{
    const site=places[id];
    return {...place(site.lot,u,site.lot.l/2+v),yaw:site.yaw};
  };
  const fit=(q,w,d)=>{
    for(const x of [-w,0,w])for(const z of [-d,d]){
      const p=place(q,x,z);
      if(inside(p.x,p.z,.058)||road(p))return false;
    }
    return true;
  };
  for(const [site,u,v,delta,id] of parked){
    const q=front(site,u,v);q.yaw+=delta;
    if(fit(q,1.12,.472))courier(q,id);
  }
  for(const [site,u,v,pair,id] of sets){
    const q=front(site,u,v);
    if(fit(q,pair?1.23:.89,.273))recycling(q,pair,id);
  }
  // A small number of additional collection points on commercial side
  // streets. Check curb and wall clearance across the entire footprint.
  const chosen=[],random=rng(112633);
  for(const lot of solids){
    if(lot.id||lot.special||lot.use!=='commercial'||lot.w<10||lot.h>22||random()>.031)continue;
    const s=random()>.5?1:-1;
    const q={...place(lot,s*(lot.w*.5-1.628),lot.l*.5+.557),yaw:lot.yaw};
    if(!road(place(q,0,5.34))||road(place(q,0,2.77))||!fit(q,1.24,.29))continue;
    if(chosen.some(p=>dist(p,q)<125)||Object.values(places).some(p=>dist(p,q)<42))continue;
    recycling(q,random()>.42,Math.floor(random()*7));chosen.push(q);
  }
}

// Distances along the frontage are relative to the real site. Keep the door,
// stairways, and the area where the player gets out of the car unobstructed.
const groups={
  korean_public_payphone_01:[['station',-3.28,-.89,.22],['coex',-11.3,-3.47,.46],['park',-6.46,-1.39,.82]],
  utility_box_01:[['garage',-8.87,-1.192,.03],['garage',8.30,-1.161,-.01],['home',5.72,-1.06,.0],
    ['station',-3.08,-1.85,.096],['hotel',-6.77,-1.112,0],['news',-5.48,-1.16,0],['loading',-12.438,-6.34,.17]],
  trashbag:[['garage',-8.105,-1.139,-.21],['garage',-7.487,-1.154,.76,.84],['garage',-7.79,-.66,.346,.73],
    ['home',-5.77,-1.095,.65],['shop',6.766,-1.023,.43],['print',5.26,-1.298,-.4],['print',5.62,-.817,.57,.87],
    ['club',3.87,-1.216,.24,1.03],['loading',-11.82,-6.256,-.29],['loading',-11.33,-6.055,-.4,.76]],
  standing_chalkboard_01:[['cafe',-2.294,-.367,.64,.794],['club',-2.565,-.255,.55,.839],['shop',3.765,-.14,-.35,.722]]
};
// Mesh dimensions in metres after the same pivot centring as mount().
// The receiver pedestal is larger than the payphone's imported handset.
const dimensions={
  korean_public_payphone_01:[.64,.514,1.797,'payphone'],
  utility_box_01:[.52,.432,1.12,'utility cabinet'],
  trashbag:[.528,.463,.575,'refuse'],
  standing_chalkboard_01:[.92,.758,1.509,'menu board']
};
function parcels({places,offset,inside,road,dist},plan,box){
  for(const [id,entries] of Object.entries(groups))for(const [site,x,z,yaw,size=1] of entries){
    const home=places[site],q=offset(home,home.yaw,z,x);
    if(inside(q.x,q.z,.355)||road(q)||dist(home,q)<2)continue;
    const frame={...q,id,site,yaw:yaw+home.yaw,size};
    plan.parcels.push(frame);
    const [w,l,h,kind]=dimensions[id];
    if(kind==='refuse'||kind==='menu board')frame.motion=movable(frame,kind,l*size/2,kind==='refuse'?6:11,w*size/2,h*size);
    frame.dimensions={w,l,h,kind};
    box(frame,0,0,w*size,l*size,h*size,kind);
  }
}


// Glazing and concrete are flat in the building map. Only these projecting
// metal stiles and structural piers need extra collision shapes. Feed the
// renderer and the registry the same boxes in each landmark's local frame.
export function coexDoorFrames(emit){
  for(let i=-2;i<=2;i++){
    emit(i*1.88,-9.803,.13,.14,.08,4.26,false);
    emit(i*1.88,-9.726,.055,.06,.11,4.16,true);
  }
}
export function freightPiers(emit){
  for(const s of [-1,1])for(let k=-11;k<=11;k++){
    emit(k*7.2-3.56,-79+s*59.024,.205,.43,.06,23.66);
  }
}

// Narrow full-height concrete returns along the two side streets. The
// structural grid here follows the 6.94 m window bays, not the loading doors.
export function freightSidePiers(emit){
  for(const side of [-1,1])for(let i=0;i<17;i++){
    emit(83*side,-23.47-i*6.94-3.41,.30,.145,.06,23.64);
  }
}

// The main landmark shells, COEX planters, station opening and bridge ramps
// are already registered in the map. Use only their exposed furniture here.
function landmarks({places,solids},plan,box){
  const {station,coex,loading,parking,river,park}=places;
  const frame=(site,x,z,angle=0)=>({...place(site,x,z),yaw:site.yaw+angle});
  const stairs=frame(station,-8,-.15),bridge=frame(river,-39,-111,PI/2);
  // Store the frames for the civic mesh builder as well as the registry.
  plan.stairs=stairs;plan.bridge=bridge;
  for(const s of [-1,1]){
    box(stairs,0,s*1.46,6.8,.18,s===1?2.54:.96,'stair railing');
    for(let i=0;i<5;i++)box(stairs,-3.35+1.675*i,s*1.46,.10,.13,2.7,'canopy post');
    box(park,3.77*s,-1.26,2.23,.55,1.04,'bench');
    box(coex,s*13.6,-5,.44,.48,4.8,'screen support');
    // The V bracing opens upward. Its useful footprint for a pedestrian or
    // a vehicle is the spread across the first metre above the pavement.
    for(const dz of [-6.6,2.8])box(coex,s*13.6,-12+dz+.17,.735,.34,7.5,'screen brace');
    box(coex,s*4.07,-9.67,.36,.47,6.82,'lobby pillar');
    box(bridge,s*65,0,3.6,10,5.22,'bridge pier');
  }
  box(stairs,-3.287,0,.16,2.82,1.13,'stair railing');
  box(stairs,3.67,1.4,.18,.16,4.84,'station sign');
  box(coex,-10.6,-2.2,3.7,2.99,.64,'sculpture plinth');
  coexDoorFrames((u,v,w,l,y,h)=>box(coex,u,v,w,l,y+h,'lobby frame'));
  freightPiers((u,v,w,l,y,h)=>box(loading,u,v,w,l,y+h,'hall pier'));
  freightSidePiers((u,v,w,l,y,h)=>box(loading,u,v,w,l,y+h,'hall side pier'));
  box(river,4.1,-.08,.15,.18,3.65,'river sign');
  for(const site of [loading,parking]){
    const x=site===loading?0:.48,w=site===loading?16.8:13.9;
    for(const s of [-1,1])for(const t of [-1,1])
      box(site,x+s*(w/2-.42),-5.8+t*3.15,.31,.33,4.55,'canopy pillar');
  }
  box(parking,6.58,-3.58,.63,.71,1.67,'ticket dispenser');
  box(parking,6.27,-3.61,.11,.19,4.5,'barrier arm');
  box(parking,-5.92,-5.8,.26,.26,7.25,'parking sign');
  for(let i=-5;i<=5;i++)for(const s of [-1,1]){
    const x=i*7.2+s*3.08;
    box(loading,x,-19.77,.22,.54,6.37,'loading bay jamb');
    box(loading,x,-19.38,.24,.236,1.615,'bollard');
  }
  // Only the exposed pilasters extend beyond these mapped building lots.
  for(const id of ['hotel','tower','news','vault']){
    const lot=places[id].lot;
    if(!lot)continue;
    const target=id==='vault'&&lot.h<34?7.6:9.6;
    const width=lot.w-target<1.45?lot.w:target;
    for(const s of [-1,1])box(lot,s*(width/2-.19),lot.l/2+.18,.31,.45,3.25,'entrance pillar');
  }
  for(const lot of solids)if(lot.concourse==='podium'){
    for(let i=0;i<4;i++){
      const yaw=lot.yaw+i*PI/2,d=(i%2?lot.w:lot.l)/2,len=i%2?lot.l:lot.w;
      const wall={...place(lot,0,d,yaw),yaw},count=Math.round(len/7.2);
      for(let k=0;k<count;k++){
        box(wall,(k/count-.5)*len,.125,.455,.28,12.42,'hotel pier');
        const u=(k+.5)*len/count-len*.5;
        hotelStiles(u,len/count,!i&&abs(u)<7.4,(x,z,w,d,h)=>box(wall,x,z,w,d,h,'hotel frame'));
      }
    }
  }
}

// A scooter's three colliders share one pivot. Separate bins and stacks of
// cardboard tip independently, including in the compressed mobile scenery.
function movable(p,kind,depth,kg,halfWidth,height){
  return {x:p.x,z:p.z,yaw:p.yaw,kind,depth,kg,halfWidth,height,hit:null};
}
export function loosePose(motion){
  const hit=motion.hit;
  const t=hit?Math.min(hit.t,1.8):0;
  const travel=hit?1-Math.exp(-hit.rate*1.74*t):0;
  const tip=hit?Math.min(1,t*hit.rate):0;
  const restSide=hit&&motion.rest?.[hit.sign>0?1:0];
  const rest=restSide?.angle??1.54;
  const elapsed=hit?max(0,t-1/hit.rate):0;
  // While trapped between bumper and wall, rock on the stand and lean
  // back into the bumper. Blend out that lean as the scooter is released.
  const pressure=hit?.pressed?1-tip:0;
  const rock=pressure?Math.exp(-6.3*hit.age)*sin(22*hit.age):0;
  const lean=pressure?hit.pressed*pressure*(.31*rock-.126*(1-Math.exp(-9*hit.age))):0;
  const tilt=hit?lean+hit.sign*(rest*tip*tip-.16*abs(sin(elapsed*28))*Math.exp(-6*elapsed)):0;
  // A bumper can hold up a falling object. Its brief hop still ends
  // under gravity while rotation is constrained by the contact.
  const airTime=hit?.age??t;
  const bounce=hit?max(0,hit.lift*airTime-4.905*airTime*airTime):0;
  const x=motion.x+(hit?hit.dx*travel+hit.slideX:0),z=motion.z+(hit?hit.dz*travel+hit.slideZ:0);
  const yaw=motion.yaw+(hit?hit.twist*travel+.063*rock*pressure:0);
  let lift=motion.depth*abs(sin(tilt));
  const support=motion.rest?.[tilt>0?1:0];
  if(hit&&support){
    const k=Math.min(24,abs(tilt)*24/support.angle),i=Math.min(23,Math.floor(k));
    lift=support.heights[i]*(1-k+i)+support.heights[i+1]*(k-i);
  }
  return {x,z,yaw,tilt,lift:lift+bounce};
}
export function poseLoose(model,shadow,motion,baseY){
  const {hit}=motion;
  const {x,z,yaw,tilt,lift}=loosePose(motion);
  const flatten=hit?.flatten||0;
  const bend=model.userData?.foldBin;
  if(bend)bend(flatten);
  const squeeze=bend?0:flatten;
  const skew=squeeze*sin(motion.x*31+motion.z*7);
  const fold=squeeze?abs(sin(24*hit.age))*Math.exp(-hit.age*4)*squeeze:0;
  model.scale.y=model.scale.x*(1-squeeze*(1-(.097+.029*skew)/motion.height)+.14*fold);
  model.scale.z=model.scale.x*(1-.24*squeeze+.10*skew);
  model.position.set(x+.049*skew,baseY+lift*(1-flatten)+squeeze*.042,z);
  const bars=model.userData?.foldBars;
  if(bars){
    bars(tilt);
    const roll=motion.rest[tilt>0?1:0].roll*bendAmount(abs(tilt));
    model.rotation.set(tilt,yaw,roll,'YZX');
  }else model.rotation.set(tilt*(1-flatten)+.082*skew,yaw+.29*skew,.079*skew,'YXZ');
  if(shadow){
    shadow.position.set(x,baseY,z);
    shadow.rotation.y=yaw;
    if(bars)shadow.scale.z=1+.55*abs(sin(tilt));
    if(hit){
      const offset=sin(tilt)*(bars?.696:.29);
      shadow.position.x+=sin(yaw)*offset;
      shadow.position.z+=cos(yaw)*offset;
    }
  }
}

export function streetSide(batch,lot,nx,nz,width,{road,inside}){
  // OSM footprints have arbitrary winding. Resolve which faces actually
  // meet a road before deciding where to fit a shop window or a service bay.
  const c=lot.c??Math.cos(lot.yaw),s=lot.sn??Math.sin(lot.yaw);
  const dx=nx*c+nz*s,dz=nz*c-nx*s;
  const x=batch.x??lot.x,z=batch.z??lot.z,r=(nx?lot.w:lot.l)/2;
  const check=(d,a)=>road({x:x+dx*(r+d)+a*dz,z:z+dz*(r+d)-a*dx});
  const beyondCorner=()=>width>8&&check(13.5,0)&&
    !inside(x+dx*(r+4),z+dz*(r+4),.43)&&!inside(x+dx*(r+8),z+dz*(r+8),.43);
  return check(3.25,0)||check(6.4,0)||check(10,0)||beyondCorner()||
    (width>17&&(check(5.3,width*.31)||check(5.3,-width*.31)));
}

// Street corners visible on the first block have deliberately different
// tenancies. Coordinates are measured along/out from Mina's front door.
// A room may be reused elsewhere, but two pharmacies do not face each other.
const FIRST_BLOCK=[
  // across, out, upper façade, storefronts by side, high sign
  [-2,24,4, {0:[14,4,1],1:[12,5]},1],
  [-44,-9,5, {0:[1,13],1:[2,14]},0],
  [-40,18,7, {3:[5,12]},4],
  [-40,34,2, {1:[15]},-1],
  [-48,-28,3, {0:[12,1]},3],
  [-60,18,6, {0:[10,15]},-1],
  [44,-9,4, {0:[0],3:[14,1,13]},2],
  [45,31,5, {0:[2,12,5,1],1:[5,14,13]},3]
];
export function openingBlock(batch,places){
  const o=places.garage,dx=batch.x-o.x,dz=batch.z-o.z;
  if(Math.abs(dx)>77||Math.abs(dz)>77)return null;
  const co=Math.cos(o.yaw),sn=Math.sin(o.yaw);
  const u=dx*co-dz*sn,v=dx*sn+dz*co;
  return FIRST_BLOCK.find(([x,z])=>Math.abs(u-x)<1.26&&Math.abs(z-v)<1.26);
}

// The low stone return sits directly below the window grilles and meters.
// Both sides of the entrance keep their own footprint, leaving the door free.
export const villaPlinth=.18;
export function bayHardware(center,opening,height,emit){
  for(const n of [-1,1])emit(center+n*(opening/2+.064),.096,.05,.118,.192,height-.56,'garage jamb');
  emit(center+opening/2+.46,.1,.052,.093,.111,height+2.5,'downpipe');
}

// Low compressors protrude 36 cm from the wall. The high meter and pipes
// sit within that footprint. Work with sector-local lots so map data stays
// immutable and the renderer always uses these exact mounting positions.
function wallEquipment(world,plan,box){
  const {places,road}=world;
  for(const tile of plan.sectors.values())for(let i=0;i<tile.lots.length;i++){
    const lot=tile.lots[i],garage=lot.id==='garage',home=lot.id==='home';
    if(!garage&&!home&&(lot.id||lot.use!=='residential'))continue;
    const block=lot.id?null:openingBlock(lot,places);
    const units=[];
    function mount(side,u,y,s=1){
      const yaw=lot.yaw+side*PI/2,d=(side%2?lot.w:lot.l)/2;
      const wall={...place(lot,0,d,yaw),yaw};
      for(const x of [u-.505,u,u+.505])if(road(place(wall,x,.364)))return;
      (units[side]??=[]).push([u,y,s]);
      box(wall,u,.182,1.01,.364,y+.756,'air conditioner');
    }
    if(garage||home){
      const front=lot.s?0:2,mid=garage?7.26:5.6,wing=(lot.w-mid)/2;
      const yaw=lot.yaw+front*PI/2;
      const wall={...place(lot,0,lot.l/2,yaw),yaw};
      if(garage&&wing>5.4){
        const center=(mid+wing)/2-.094*wing,opening=wing*.57;
        bayHardware(-center,opening,Math.min(lot.h-.35,4.22),(x,z,y,w,d,h,kind)=>
          box(wall,x,z,w,d,y+h,kind));
        mount(front,-center-opening/2-.98,.44);
        mount(front,center+opening*.405+1.13,.41);
      }else if(home&&wing>3.98){
        for(const s of [-1,1])box(wall,s*(mid+wing)/2,villaPlinth/2,wing,villaPlinth,.645,'stone plinth');
        mount(front,-(mid+wing)/2-.644,.343,-1);
      }
    }
    if(!garage)for(let side=0;side<4;side++){
      const nx=[0,1,0,-1][side],nz=[1,0,-1,0][side],width=nx?lot.l:lot.w;
      if(side===(lot.s?0:2)||block?.[3]?.[side]||width<=5.1)continue;
      if(streetSide(lot,lot,nx,nz,width,world))mount(side,width*.5-1.03,.45);
    }
    if(units.length)tile.lots[i]={...lot,utilities:units};
  }
}
