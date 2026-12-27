import { roads, limits, places, solids, parks, water, dist, clear, route, clamp } from './map.js';
import { mission } from './session.js';

const fire='#ff873e', mint='#76f0d9', ink='#09161b', white='#fff8e8', red='#ff5461';
const sites=Object.values(places);
const TAU=Math.PI*2;
const number=i=>String(i+1).padStart(2,'0');
const meters=d=>d>=1000?(d/1000).toFixed(1)+' km':Math.round(d)+' m';
const length=points=>points.reduce((sum,b,i)=>i?sum+dist(points[i-1],b):0,0);

function directions(p,end,driving){
  if(!end)return [];
  if(dist(p,end)<(driving?18:30)&&clear(p,end,.22))return [p,end];
  const points=route(p,end);
  if(!points?.length)return [p,end];
  const line=[p];
  for(const step of points){
    if(dist(step,line.at(-1))>.3&&dist(step,end)>.3)line.push(step);
  }
  line.push(end);
  return line;
}

function circle(c,x,y,r,color,edge,weight=2){
  c.beginPath();c.arc(x,y,r,0,TAU);c.fillStyle=color;c.fill();
  if(edge){c.strokeStyle=edge;c.lineWidth=weight;c.stroke();}
}
function label(c,text,x,y,size,color=white){
  c.font='750 '+size+'px "DM Sans", sans-serif';
  c.fillStyle=color;c.textAlign='center';c.textBaseline='middle';c.fillText(text,x,y);
}
function arrow(c,x,y,angle,r,color=white){
  c.save();c.translate(x,y);c.rotate(angle);
  c.beginPath();c.moveTo(0,-r);c.lineTo(r*.72,r*.76);c.lineTo(0,r*.47);c.lineTo(-r*.72,r*.76);c.closePath();
  c.lineWidth=r*.23;c.strokeStyle=ink;c.stroke();c.fillStyle=color;c.fill();c.restore();
}
function objective(c,x,y,r,col){
  c.save();c.translate(x,y);c.rotate(Math.PI/4);c.fillStyle=ink;c.fillRect(-r-2,-r-2,r*2+4,r*2+4);
  c.fillStyle=col;c.fillRect(-r,-r,r*2,r*2);c.fillStyle=ink;c.fillRect(-r*.38,-r*.38,r*.76,r*.76);c.restore();
}
function compass(c,x,y,angle){
  circle(c,x,y,24,ink+'f5','#65818a');
  c.save();c.translate(x,y);c.rotate(angle);
  c.fillStyle=white;c.beginPath();c.moveTo(0,-31);c.lineTo(7,-17);c.lineTo(-7,-17);c.fill();c.restore();
  label(c,'N',x,y+1,22);
}
function vehicle(c,x,y){
  circle(c,x,y,15,ink,'#9dafb4');
  c.save();c.translate(x,y);
  c.fillStyle=white;c.fillRect(-9,-1,18,6);c.fillRect(-8,4,3,3);c.fillRect(5,4,3,3);
  c.strokeStyle=white;c.lineWidth=2.8;c.beginPath();c.moveTo(-8,0);c.lineTo(-5,-6);
  c.lineTo(5,-6);c.lineTo(8,0);c.stroke();c.restore();
}


// Seoul and the playable streets share the same local, metric projection.
// Both map views are generated on-device from the bundled OSM geometry.
const lonLat=(lon,lat)=>({x:(lon-127.045)*88420,z:(37.504-lat)*110990});
const metroNames=[
  [126.978,37.569,'서울','SEOUL'],[126.913,37.55,'마포','Mapo'],[126.865,37.56,'강서','Gangseo'],
  [126.933,37.522,'여의도','Yeouido'],[127.051,37.497,'강남','Gangnam'],[127.12,37.51,'송파','Songpa'],
  [126.993,37.477,'서초','Seocho'],[126.942,37.472,'관악','Gwanak'],[126.856,37.496,'구로','Guro'],
  [127.063,37.647,'노원','Nowon'],[126.929,37.616,'은평','Eunpyeong'],[127.03,37.594,'성북','Seongbuk'],
  [127.09,37.549,'광진','Gwangjin'],[126.978,37.535,'용산','Yongsan'],[127.141,37.555,'강동','Gangdong']
];
const districtNames=[
  [127.034,37.499,'역삼','YEOKSAM'],[127.055,37.511,'삼성','SAMSEONG'],
  [127.059,37.498,'대치','DAECHI'],[127.022,37.509,'논현','NONHYEON'],
  [127.023,37.492,'서초','SEOCHO'],[127.057,37.517,'청담','CHEONGDAM'],
  [127.027,37.497,'강남역','GANGNAM STN'],[127.05,37.506,'선릉','SEOLLEUNG']
];
const major=new Set(['motorway','trunk','primary','secondary']);
const center=b=>({x:(b.x1+b.x2)/2,z:(b.z1+b.z2)/2});
const fit=(b,w,h)=>Math.min(w/(b.x2-b.x1),h/(b.z2-b.z1));
const rect=b=>[b.x1,b.z1,b.x2-b.x1,b.z2-b.z1];

function polygons(data,flat=false,close=true){
  const path=new Path2D();
  for(const line of data){
    if(!line.length)continue;
    if(flat){
      path.moveTo(line[0],line[1]);
      for(let i=2;i<line.length;i+=2)path.lineTo(line[i],line[i+1]);
    }else{
      path.moveTo(...line[0]);
      for(let i=1;i<line.length;i++)path.lineTo(...line[i]);
    }
    if(close)path.closePath();
  }
  return path;
}
function drawPath(c,path,color,width){
  if(width){c.lineWidth=width;c.strokeStyle=color;c.stroke(path);}
  else{c.fillStyle=color;c.fill(path);}
}

// A coarse district raster for the paused map and a cropped, higher-detail
// radar patch use the same paths. No map rendering or fetch in the frame loop.
function terrain(){
  const green=polygons(parks),blue=polygons(water),buildings=[],important=new Path2D();
  const paths=new Map();
  let current;
  for(const [i,lot] of solids.entries()){
    // Small paths avoid quadratic growth of a single multi-megabyte canvas path.
    if(i%256===0){current=new Path2D();buildings.push(current);}
    const {x,z,w,l,yaw=0}=lot,cos=Math.cos(yaw),sin=Math.sin(yaw);
    const x1=cos*w/2,z1=-sin*w/2,x2=sin*l/2,z2=cos*l/2;
    const path=lot.id?important:current;
    path.moveTo(x-x1-x2,z-z1-z2);path.lineTo(x+x1-x2,z+z1-z2);
    path.lineTo(x+x1+x2,z+z1+z2);path.lineTo(x-x1+x2,z-z1+z2);path.closePath();
  }
  for(const {a,b,width,kind} of roads){
    const arterial=major.has(kind),w=Math.max(3,Math.round(width)),key=w+(arterial?1000:0);
    if(!paths.has(key))paths.set(key,{w,arterial,shape:new Path2D()});
    const path=paths.get(key).shape;
    path.moveTo(a.x,a.z);path.lineTo(b.x,b.z);
  }
  const groups=[...paths.values()].sort((a,b)=>a.arterial-b.arterial||a.w-b.w);
  function paint(c,b,scale,mini=false){
    c.save();c.setTransform(scale,0,0,scale,-b.x1*scale,-b.z1*scale);
    c.fillStyle='#0e2027';c.fillRect(...rect(b));
    drawPath(c,green,'#1e5141');drawPath(c,blue,'#14516a');
    for(const chunk of buildings)drawPath(c,chunk,'#243940');
    drawPath(c,important,'#3f5861');
    c.lineCap=c.lineJoin='round';
    for(const {shape,w,arterial} of groups)drawPath(c,shape,'#10232a',w+(arterial?4:2));
    for(const {shape,w,arterial} of groups){
      drawPath(c,shape,arterial?'#66818b':mini?'#526d77':'#435b65',Math.max(w,(arterial?2.6:1.35)/scale));
    }
    if(scale>.68)for(const {shape,w,arterial} of groups){
      if(arterial&&w>=16)drawPath(c,shape,'#425d64',1.25);
    }
    c.restore();
  }
  const image=document.createElement('canvas'),s=Math.min(1,fit(limits,3000,2200));
  image.width=Math.ceil((limits.x2-limits.x1)*s);image.height=Math.ceil((limits.z2-limits.z1)*s);
  paint(image.getContext('2d',{alpha:false}),limits,s);
  return {image,paint};
}

// The metropolitan overview loads on demand and is retained between visits.
// No third-party tile requests, location access, or online routing involved.
let overviewPromise;
function loadSeoul(){
  if(!overviewPromise)overviewPromise=fetch(new URL('./seoul.json',import.meta.url)).then(async r=>{
    if(!r.ok)throw Error('Seoul overview unavailable');
    const metro=await r.json(),bounds={x1:Infinity,z1:Infinity,x2:-Infinity,z2:-Infinity};
    for(const line of metro.border)for(let i=0;i<line.length;i+=2){
      bounds.x1=Math.min(bounds.x1,line[i]);bounds.x2=Math.max(bounds.x2,line[i]);
      bounds.z1=Math.min(bounds.z1,line[i+1]);bounds.z2=Math.max(bounds.z2,line[i+1]);
    }
    const border=polygons(metro.border,true),green=polygons(metro.parks,true);
    const blue=polygons(metro.water,true),network=[];
    for(let i=0;i<metro.roads.length;i+=256)network.push(polygons(metro.roads.slice(i,i+256),true,false));
    const img=document.createElement('canvas'),s=fit(bounds,2650,2060);
    img.width=Math.ceil((bounds.x2-bounds.x1)*s);img.height=Math.ceil((bounds.z2-bounds.z1)*s);
    const c=img.getContext('2d');
    c.setTransform(s,0,0,s,-bounds.x1*s,-bounds.z1*s);
    c.save();c.clip(border);
    drawPath(c,border,'#182e36');drawPath(c,green,'#1a4439');drawPath(c,blue,'#135979');
    c.lineJoin=c.lineCap='round';
    for(const chunk of network)drawPath(c,chunk,'#6e8899aa',27);
    c.restore();drawPath(c,border,'#799598',45);
    return {img,bounds};
  }).catch(e=>{overviewPromise=null;throw e;});
  return overviewPromise;
}
function drawRoute(c,points,project,col,w){
  if(points.length<2)return;
  c.beginPath();
  points.forEach((q,i)=>{
    const a=project(q);
    if(i)c.lineTo(a.x,a.y);else c.moveTo(a.x,a.y);
  });
  c.lineJoin=c.lineCap='round';c.strokeStyle=ink;c.lineWidth=w+5;c.stroke();
  c.strokeStyle=col;c.lineWidth=w;c.stroke();
}
// The world marker shows journey length. The radar gives the next turn.
function nextTurn(c,line,col){
  const p=line[0];
  let left=0,turn='arrive',prevX=0,prevZ=0;
  for(let i=1;i<line.length;i++){
    const a=line[i-1],b=line[i],d=dist(a,b);
    if(d<.01)continue;
    const dx=(b.x-a.x)/d,dz=(b.z-a.z)/d;
    if(d<16&&(i===1||i===line.length-1)&&line.length>2)continue;
    if(!left){
      if(dx*Math.sin(p.yaw)+dz*Math.cos(p.yaw)<-.6&&d>12){turn='reverse';break;}
    }else{
      const cross=prevX*dz-prevZ*dx;
      if(Math.abs(cross)>.5){turn=cross>0?'right':'left';break;}
    }
    left+=d;prevX=dx;prevZ=dz;
  }
  if(turn==='arrive'&&left>32)turn='straight';
  const text=turn==='reverse'?'Turn back':turn==='arrive'?'Arrive':turn==='straight'?'Ahead':meters(left);
  const w=turn==='reverse'?164:126;
  c.fillStyle='#0a171ff0';c.fillRect(10,11,w,40);
  if(turn==='arrive')objective(c,31,31,8,col);
  else{
    c.save();c.translate(31,31);c.strokeStyle=col;c.lineWidth=4;c.beginPath();
    if(turn==='reverse'){
      c.moveTo(8,11);c.lineTo(8,-3);c.arc(0,-3,8,0,Math.PI,true);c.lineTo(-8,8);
      c.moveTo(-13,3);c.lineTo(-8,9);c.lineTo(-3,3);
    }else if(turn==='straight'){
      c.moveTo(0,11);c.lineTo(0,-10);
      c.moveTo(-7,-3);c.lineTo(0,-10);c.lineTo(7,-3);
    }else{
      if(turn==='left')c.scale(-1,1);
      c.moveTo(-7,10);c.lineTo(-7,-4);c.lineTo(10,-4);
      c.moveTo(3,-11);c.lineTo(10,-4);c.lineTo(3,3);
    }
    c.stroke();c.restore();
  }
  label(c,text,26+w/2,32,21);
}
function visibleThreats(c,g,p,project,compact){
  if(g.indoor)return;
  const draw=(unit,law)=>{
    if(unit.hp<=0||dist(p,unit)>85||!clear(p,unit,.1))return;
    const {x,y}=project(unit),r=compact?9:7;
    circle(c,x,y,r,red,ink,3);
    if(law){
      c.fillStyle='#4d9fff';c.beginPath();c.arc(x,y,r,Math.PI/2,Math.PI*1.5);c.fill();
      c.fillStyle='white';c.fillRect(x-1.5,y-r,3,r*2);
    }
  };
  for(const cop of g.life.cops)if(cop.active&&cop.hp>0)draw(cop.foot?cop.officer:cop,true);
  for(const enemy of g.life.guards)if(enemy.active)draw(enemy,false);
}

export class Navigation {
  constructor(game){
    this.game=game;
    this.mini=document.getElementById('minimap').getContext('2d',{alpha:false});
    this.base=terrain();
    this.patch=document.createElement('canvas');
    this.patch.width=this.patch.height=960;
    this.last=null;
  }

  path(){
    const g=this.game,p=g.worldPosition(),end=g.target();
    if(!end){this.last=null;return [];}
    const cached=this.last;
    if(cached&&cached.x===end.x&&cached.z===end.z&&cached.driving===!!g.life.p.car&&
      Math.abs(cached.yaw-p.yaw)<.55&&dist(cached.start,p)<(g.life.p.car?4.5:2)){
      cached.line[0]=p;
      return cached.line;
    }
    const line=directions(p,end,!!g.life.p.car);
    this.last={x:end.x,z:end.z,yaw:p.yaw,driving:!!g.life.p.car,line,start:{x:p.x,z:p.z}};
    return line;
  }

  draw(){
    const g=this.game,c=this.mini,life=g.life,p=g.worldPosition(),s=g.s;
    const W=c.canvas.width,H=c.canvas.height,cx=W/2,cy=H*.57;
    // The HUD shrinks considerably on short displays. Retain a legible
    // next-turn label without narrowing the visible route on the radar.
    if(!this.captionScale||this.screenW!==innerWidth||this.screenH!==innerHeight){
      const shown=c.canvas.clientWidth;
      this.screenW=innerWidth;this.screenH=innerHeight;
      this.captionScale=shown?clamp(216/shown,1,1.92):0;
    }
    const detail=this.captionScale||1;
    const scale=life.p.car?1.95-Math.min(Math.abs(life.p.speed)*.013,.48):3.3;
    const theta=p.yaw-Math.PI,a=Math.cos(theta)*scale,b=Math.sin(theta)*scale;
    const project=q=>({x:cx+(q.x-p.x)*a-(q.z-p.z)*b,y:cy+(q.x-p.x)*b+(q.z-p.z)*a});
    if(!this.anchor||dist(this.anchor,p)>113){
      const {x,z}=this.anchor={x:p.x,z:p.z};
      this.base.paint(this.patch.getContext('2d',{alpha:false}),
        {x1:x-360,z1:z-360,x2:x+360,z2:z+360},this.patch.width/720,true);
    }
    c.fillStyle=ink;c.fillRect(0,0,W,H);
    c.save();c.setTransform(a,b,-b,a,cx,cy);
    c.drawImage(this.patch,this.anchor.x-p.x-360,this.anchor.z-p.z-360,720,720);
    c.restore();
    const line=this.path(),target=line.at(-1),stop=places[s.waypoint];
    const routeColor=stop&&target&&dist(stop,target)<9?mint:fire;
    drawRoute(c,line,project,routeColor,9);
    for(const site of sites){
      const pt=project(site);
      if(pt.x<0||pt.y<0||pt.x>W||pt.y>H||dist(p,site)<6)continue;
      if(site.id===mission(s)?.at||site===stop)objective(c,pt.x,pt.y,10,site===stop?mint:fire);
      else if(site.id==='garage'||site.id==='home'||s.properties.includes(site.id)){
        circle(c,pt.x,pt.y,10,ink,mint);label(c,site.id==='garage'?'G':'H',pt.x,pt.y+1,15,mint);
      }else circle(c,pt.x,pt.y,5,'#c1d5d9',ink);
    }
    if(target){
      let prev={x:cx,y:cy};
      // Pin the route to its first exit from the radar, not a beeline through a block.
      for(let i=1;i<line.length;i++){
        const q=project(line[i]),dx=q.x-prev.x,dy=q.y-prev.y;
        if(q.x<17||q.x>W-17||q.y<17||q.y>H-17){
          const f=Math.min(dx?(dx>0?W-17-prev.x:17-prev.x)/dx:Infinity,
            dy?(dy>0?H-17-prev.y:17-prev.y)/dy:Infinity);
          arrow(c,prev.x+f*dx,prev.y+f*dy,Math.atan2(dx,-dy),14,routeColor);
          break;
        }
        if(i===line.length-1)objective(c,q.x,q.y,11,routeColor);
        prev=q;
      }
    }
    const car=life.ride;
    if(car&&car.active&&!life.p.car&&dist(p,car)>2){
      const pos=project(car);
      const d=Math.hypot(pos.x-cx,pos.y-cy),k=Math.max(1,33/d);
      vehicle(c,cx+(pos.x-cx)*k,cy+(pos.y-cy)*k);
    }
    visibleThreats(c,g,p,project,true);
    circle(c,cx,cy,26,'#09161b44','#e1f3f36e',2);
    arrow(c,cx,cy,0,18);
    c.save();c.scale(detail,detail);
    compass(c,W/detail-36,36,theta);
    if(target&&!g.indoor)nextTurn(c,line,routeColor);
    c.restore();
  }

  open(back,resume){
    const touch=document.documentElement.classList.contains('touch-ui');
    const g=this.game,{s,ui,life}=g,p=g.worldPosition(),stop=places[s.waypoint],task=mission(s);
    const active=g.target(),job=g.gigs.target(),story=task&&places[task.at],purpose=job||story;
    const current=this.path();
    // Jobs opens over the map with simulation paused. Reuse the already
    // calculated routes when backing out of a fare or photo preview.
    const routeOptions=resume?.routes||sites.map(site=>directions(p,site,!!life.p.car));
    const go=site=>{
      s.waypoint=site&&site!==stop?site.id:null;
      this.last=null;
      ui.play();
      g.say(s.waypoint?'GPS · '+site.name:'GPS cleared');
      g.checkpoint();
    };
    const buttons=sites.map((q,i)=>{
      const selected=q===stop,important=purpose&&dist(q,purpose)<10;
      const flag=selected?' waypoint':important?' objective':'';
      return '<button class="map-stop'+flag+'" data-stop="'+i+'" aria-pressed="'+selected+
        '" title="'+(selected?'Clear GPS':'Set GPS to '+q.name)+'"><b>'+number(i)+'</b>'+
        '<span>'+q.name+'</span><small>'+meters(length(routeOptions[i]))+'</small></button>';
    }).join('');
    const mapHint=touch?'Drag to pan. Pinch or tap plus and minus to zoom. Tap a numbered stop to set GPS.':
      'Drag or use arrow keys to pan. Scroll or use plus and minus to zoom. Choose a numbered stop to set GPS.';
    const body=`
    <div class="map-views" role="group" aria-label="Map area">
      <button aria-pressed="true" data-view="local">Gangnam · 강남</button>
      <button aria-pressed="false" data-view="metro">Seoul · 서울</button>
    </div>
    <div class="map-wrap atlas-wrap"><div class="atlas-sheet">
      <div class="atlas-view">
        <canvas id="map" width="1720" height="960" tabindex="0" aria-label="Street map. ${mapHint}"></canvas>
        <div class="map-actions">
          <button data-zoom="out" title="Zoom out" aria-label="Zoom out">−</button>
          <button data-zoom="in" title="Zoom in" aria-label="Zoom in">+</button>
          <button data-zoom="here" title="Center on me" aria-label="Center on me"><svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="10" cy="10" r="6.5"/><circle cx="10" cy="10" r="1.8"/><path d="M10 0v4M10 16v4M0 10h4M16 10h4"/></svg></button>
        </div>
      </div>
      <div class="map-caption" aria-live="polite"></div>
      <div class="map-guide"><span><b>▲</b>You</span><span><b class="objective">◆</b>Objective</span>
      <span><b class="waypoint">◆</b>GPS</span><span><b style="color:#ff6976">●</b>Threat</span>
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a></div>
    </div><div class="place-index"><header>Destinations<span></span></header>
      <div class="destinations" role="group" aria-label="GPS destinations">${buttons}</div></div></div>`;
    const rows=[];
    const dispatch=()=>{
      const view={focus,zoom:scale/localScale,top:list[0].parentElement.scrollTop,routes:routeOptions};
      g.gigs.menu(()=>this.open(back,view));
    };
    if(stop)rows.push(ui.row('Clear GPS',()=>go(null)));
    rows.push(ui.row('Jobs',dispatch,job?'Active':'<kbd>J</kbd>'));
    ui.panel('Gangnam · Seoul','City map',body,rows,back||ui.play,true);
    const canvas=ui.layer.querySelector('#map'),c=canvas.getContext('2d',{alpha:false});
    canvas.closest('.panel').classList.add('atlas');
    const caption=ui.layer.querySelector('.map-caption'),list=Array.from(ui.layer.querySelectorAll('.map-stop'));
    const select=q=>ui.layer.querySelector(q);
    const local=select('[data-view=local]'),metro=select('[data-view=metro]');
    const base=this.base;
    let W,H,localScale,scale,overview=null,metroScale;
    let focus=resume?.focus||center(limits);
    const resize=()=>{
      const w=canvas.clientWidth,h=canvas.clientHeight;
      if(!w||!h)return;
      const ratio=touch?2:clamp(865/w,2,2.6);
      const nextW=Math.round(w*ratio),nextH=Math.round(h*ratio);
      if(W===nextW&&H===nextH)return;
      const factor=scale?scale/localScale:resume?.zoom||1,city=overview&&scale===metroScale;
      W=canvas.width=nextW;H=canvas.height=nextH;
      localScale=fit(limits,W-101,H-86);
      metroScale=overview?fit(overview.bounds,W-62,H-62):localScale/12;
      scale=city?metroScale:localScale*factor;
    };
    resize();
    let hover=-1,points=[],frame=0,awaiting=false;
    const project=q=>({x:(q.x-focus.x)*scale+W/2,y:(q.z-focus.z)*scale+H/2});
    const cityView=()=>scale<localScale*.66;
    const shade=()=>{
      if(!frame)frame=requestAnimationFrame(()=>{frame=0;if(canvas.isConnected)render();});
    };
    const pose=(pt,zoom)=>{
      scale=clamp(zoom,metroScale,Math.max(3,localScale*8));
      const box=overview?.bounds||limits;
      focus={x:clamp(pt.x,box.x1,box.x2),z:clamp(pt.z,box.z1,box.z2)};
      shade();
    };
    const viewCity=()=>{
      awaiting=true;
      if(overview)pose(center(overview.bounds),metroScale);
      else caption.textContent='Loading Seoul…';
    };
    const viewLocal=()=>{awaiting=false;pose(center(limits),localScale);};
    const locate=()=>{awaiting=false;pose(p,Math.max(localScale*3,1.08));};
    loadSeoul().then(data=>{
      if(!canvas.isConnected)return;
      overview=data;metroScale=fit(overview.bounds,W-62,H-62);
      if(awaiting)viewCity();else shade();
    }).catch(()=>{
      if(!canvas.isConnected)return;
      metro.disabled=true;metroScale=localScale;viewLocal();
      metro.title='Seoul overview unavailable offline';
    });
    function render(){
      const wide=cityView()&&!!overview,site=sites[hover],line=site?routeOptions[hover]:current;
      const col=site||stop?mint:fire,q=site||active;
      local.setAttribute('aria-pressed',String(!wide));metro.setAttribute('aria-pressed',String(wide));
      c.fillStyle='#0a1a21';c.fillRect(0,0,W,H);
      const blit=(img,b)=>{
        const x=(b.x1-focus.x)*scale+W/2,y=(b.z1-focus.z)*scale+H/2;
        c.drawImage(img,x,y,(b.x2-b.x1)*scale,(b.z2-b.z1)*scale);
      };
      if(overview){
        blit(overview.img,overview.bounds);
        if(!wide){c.fillStyle='#07171fd9';c.fillRect(0,0,W,H);}
      }
      const a=project({x:limits.x1,z:limits.z1}),b=project({x:limits.x2,z:limits.z2});
      if(wide){
        c.fillStyle='#72ead83c';c.fillRect(a.x,a.y,b.x-a.x,b.y-a.y);
        c.strokeStyle=mint;c.lineWidth=3;c.strokeRect(a.x,a.y,b.x-a.x,b.y-a.y);
      }else if(scale>1.25){
        // Only re-render the visible detail when zoomed past the overview resolution.
        c.save();c.beginPath();c.rect(a.x,a.y,b.x-a.x,b.y-a.y);c.clip();
        base.paint(c,{x1:focus.x-W/(2*scale),z1:focus.z-H/(2*scale),x2:focus.x+W/(2*scale),z2:focus.z+H/(2*scale)},scale);
        c.restore();
      }else blit(base.image,limits);
      const self=project(p);
      const occupied=[[self.x,self.y,23,23],touch?[147,55,147,55]:[136,58,136,56],[W-55,55,50,50],[110,H-35,109,35]];
      const space=(x,y,w,h)=>x>w&&x<W-w&&y>h&&y<H-h&&
        !occupied.some(([a,b,u,v])=>Math.abs(a-x)<w+u&&Math.abs(b-y)<h+v);
      points=[];
      if(!wide){
        // Keep close-by stops distinct at district scale. Leader lines tie each
        // displaced marker to its precise entrance on the street.
        for(const dest of sites){
          const raw=project(dest);let {x,y}=raw;
          if(x>-24&&y>-24&&x<W+24&&y<H+24){
            for(let k=0;k<72&&!space(x,y,26,26);k++){
              const u=k*.785,r=56+Math.floor(k/8)*27;
              x=raw.x+Math.cos(u)*r;y=raw.y+Math.sin(u)*r;
            }
            occupied.push([x,y,27,27]);
          }
          points.push({x,y,raw});
        }
      }
      function name(pt,ko,en,color='#aec7cb',size=25){
        const {x,y}=pt,w=Math.max(en.length*.335,ko.length*.5)*size+8,h=size+5;
        if(!space(x,y,w,h))return false;
        occupied.push([x,y,w,h]);
        c.save();c.lineJoin='round';c.textAlign='center';c.textBaseline='middle';
        c.lineWidth=7;c.strokeStyle='#0c1a20eb';
        for(const [str,sy,font] of [[ko,y-size*.46,size],[en,y+size*.59,size*.84]]){
          c.font='750 '+font+'px "DM Sans", sans-serif';
          c.strokeText(str,x,sy);c.fillStyle=color;c.fillText(str,x,sy);
        }
        c.restore();return true;
      }
      if(wide){
        const south=project(center(limits));
        name({x:south.x,y:b.y+51},'강남','GANGNAM',mint,30);
        name(project(lonLat(127.026,37.53)),'한강','Han River','#80d1ee',25);
        for(const [lon,lat,kr,en] of metroNames){
          if(en==='Gangnam')continue;
          name(project(lonLat(lon,lat)),kr,en,en==='SEOUL'?white:'#bfd2d5',en==='SEOUL'?35:24);
        }
        arrow(c,self.x,self.y,Math.PI-p.yaw,20);
      }else{
        c.strokeStyle='#77b7b755';c.lineWidth=2;c.strokeRect(a.x,a.y,b.x-a.x,b.y-a.y);
        for(const [lon,lat,kr,en] of districtNames){
          const pt=project(lonLat(lon,lat));
          for(const dy of [0,-59,59,-108,108])if(name({x:pt.x,y:pt.y+dy},kr,en,'#afc8cd',25))break;
        }
        if(scale>localScale*1.4){
          const used=new Set();
          for(const road of roads){
            if(!road.name||!major.has(road.kind)||used.has(road.name))continue;
            const {x,y}=project({x:(road.a.x+road.b.x)/2,z:(road.a.z+road.b.z)/2});
            if(!space(x,y,63,19))continue;
            occupied.push([x,y,65,19]);used.add(road.name);
            c.save();c.shadowColor=ink;c.shadowBlur=6;
            label(c,road.name,x,y,23,'#f0e8ce');c.restore();
          }
        }
        if(site&&active&&active!==site)drawRoute(c,current,project,stop?'#428a88':'#be6938',6);
        drawRoute(c,line,project,col,9);
        if(life.ride?.active&&!life.p.car&&dist(life.ride,p)>36){
          const car=project(life.ride);vehicle(c,car.x,car.y);
        }
        visibleThreats(c,g,p,project,false);
        if(active&&sites.every(dest=>dist(dest,active)>10)){
          const pt=project(active);objective(c,pt.x,pt.y,17,stop?mint:fire);
        }
        for(const {x,y,raw} of points)if(raw.x!==x){
          c.beginPath();c.moveTo(raw.x,raw.y);c.lineTo(x,y);c.lineWidth=2;c.strokeStyle='#bdd8dd';c.stroke();
          circle(c,raw.x,raw.y,4,'#e3f3f6',ink);
        }
        points.forEach(({x,y},i)=>{
          const dest=sites[i],on=i===hover,important=purpose&&dist(dest,purpose)<10;
          const highlight=on||dest===stop?mint:important?fire:null;
          if(highlight)circle(c,x,y,32,highlight+'35',highlight,2);
          circle(c,x,y,on?27:23,highlight||ink,highlight?ink:'#bfd4db',3);
          label(c,number(i),x,y+1,24,highlight?ink:white);
        });
        arrow(c,self.x,self.y,Math.PI-p.yaw,22);
      }
      compass(c,W-51,54,0);
      const unit=[10,20,50,100,200,500,1000,2000,5000,10000].filter(d=>d*scale<195).at(-1)||10;
      const bar=unit*scale;
      c.fillStyle='#09171de6';c.fillRect(19,H-75,bar+37,60);
      c.fillStyle=white;c.fillRect(37,H-51,bar,4);c.fillRect(37,H-59,4,12);c.fillRect(33+bar,H-59,4,12);
      label(c,meters(unit),37+bar/2,H-31,20);
      if(wide&&!site){
        caption.innerHTML='<strong>Seoul · 서울</strong><b>Select Gangnam to zoom in</b>';
      }else if(q){
        const action=site?(site===stop?'Clear GPS':'Set GPS'):stop?'GPS':job?'Job':'Objective';
        caption.innerHTML='<strong style="color:'+col+'">'+action+'</strong><b></b><span>'+meters(length(line))+'</span>';
        caption.querySelector('b').textContent=q.name+(q.kr?' · '+q.kr:'');
      }else caption.innerHTML='<b>Choose a destination to set GPS</b>';
    }

    function update(i){
      if(i===hover)return;
      list[hover]?.classList.remove('preview');
      hover=i;list[i]?.classList.add('preview');shade();
    }
    const coords=e=>{
      const r=canvas.getBoundingClientRect();
      return {x:(e.clientX-r.left)*W/r.width,y:(e.clientY-r.top)*H/r.height};
    };
    const pick=({x,y},finger=false)=>{
      let index=-1,range=Math.max(30,(finger?21:13)*W/canvas.clientWidth);
      points.forEach((pt,i)=>{
        const icon=Math.hypot(pt.x-x,pt.y-y),tip=Math.hypot(pt.raw.x-x,pt.raw.y-y);
        // The small dot at the end of a displaced pin’s leader is clickable too.
        const d=tip<14?Math.min(icon,tip+10):icon;
        if(d<range){index=i;range=d;}
      });
      return index;
    };
    const inside=({x,y})=>{
      const tl=project({x:limits.x1,z:limits.z1}),br=project({x:limits.x2,z:limits.z2});
      return x>tl.x-8&&x<br.x+8&&y>tl.y-8&&y<br.y+8;
    };
    const zoom=(amount,{x=W/2,y=H/2}={})=>{
      awaiting=false;
      const next=clamp(scale*amount,overview?metroScale:localScale,Math.max(3,localScale*8));
      if(overview&&next<=metroScale*1.005)return viewCity();
      const shift=1/scale-1/next;
      pose({x:focus.x+(x-W/2)*shift,z:focus.z+(y-H/2)*shift},next);
      update(-1);
    };
    local.onclick=()=>{update(-1);viewLocal();};metro.onclick=()=>{update(-1);viewCity();};
    select('[data-zoom=in]').onclick=()=>zoom(1.7);
    select('[data-zoom=out]').onclick=()=>zoom(1/1.7);
    select('[data-zoom=here]').onclick=locate;
    canvas.addEventListener('wheel',e=>{
      e.preventDefault();
      const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?310:1);
      zoom(Math.exp(clamp(-delta*.0028,-.6,.6)),coords(e));
    },{passive:false});
    // Keep the ground point below the pinch midpoint fixed, including when
    // both fingers pan together. Rebase the remaining finger on every lift.
    const contacts=new Map();
    let gesture=null,swiped=false,finger=false;
    const pair=()=>{
      const [a,b]=contacts.values();
      if(!b)return a;
      return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,span:Math.max(1,Math.hypot(b.x-a.x,b.y-a.y))};
    };
    const anchor=()=>{
      const pt=pair();
      gesture=pt&&{...pt,scale,worldX:focus.x+(pt.x-W/2)/scale,worldZ:focus.z+(pt.y-H/2)/scale};
    };
    canvas.onpointerdown=e=>{
      if(e.button!==0)return;
      finger=e.pointerType==='touch';
      swiped=contacts.size>0;
      contacts.set(e.pointerId,coords(e));anchor();
      canvas.setPointerCapture(e.pointerId);
      if(finger)update(-1);
    };
    canvas.onpointermove=e=>{
      const pt=coords(e);
      if(contacts.has(e.pointerId)){
        contacts.set(e.pointerId,pt);
        const mid=pair(),d=gesture;
        if(!swiped&&Math.hypot(mid.x-d.x,mid.y-d.y)<(finger?8:3)*W/canvas.clientWidth)return;
        swiped=true;awaiting=false;canvas.style.cursor='grabbing';update(-1);
        const next=d.span?clamp(d.scale*mid.span/d.span,overview?metroScale:localScale,Math.max(3,localScale*8)):d.scale;
        if(d.span&&overview&&next<=metroScale*1.005)pose(center(overview.bounds),metroScale);
        else pose({x:d.worldX-(mid.x-W/2)/next,z:d.worldZ-(mid.y-H/2)/next},next);
      }else if(!gesture&&e.pointerType!=='touch'){
        const i=pick(pt);canvas.style.cursor=i>=0||cityView()&&inside(pt)?'pointer':'grab';update(i);
      }
    };
    canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>{
      if(!contacts.delete(e.pointerId))return;
      if(e.type!=='pointerup')swiped=true;
      anchor();
      if(!gesture)canvas.style.cursor='grab';
    };
    canvas.onpointerleave=()=>update(-1);
    canvas.onclick=e=>{
      if(swiped||gesture)return;
      const pt=coords(e),i=pick(pt,finger);
      if(i>=0)go(sites[i]);else if(cityView()&&inside(pt))viewLocal();
    };
    canvas.ondblclick=e=>{if(!swiped&&!finger)zoom(1.9,coords(e));};
    canvas.onkeydown=e=>{
      const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
      if(d)pose({x:focus.x+d[0]*190/scale,z:focus.z+d[1]*190/scale},scale);
      else if(e.key==='+'||e.key==='=')zoom(1.7);
      else if(e.key==='-')zoom(1/1.7);
      else if(e.key==='Home')locate();
      else if(e.key==='0')viewLocal();
      else return;
      e.preventDefault();
    };
    const container=select('.destinations'),count=select('.place-index header span');
    const rangeLabel=()=>{
      const y=container.getBoundingClientRect().top,h=container.clientHeight;
      let first=0,last=0;
      list.forEach((btn,i)=>{
        const r=btn.getBoundingClientRect(),mid=r.top+r.height*.5;
        if(mid>=y&&mid<=y+h){first||=i+1;last=i+1;}
      });
      count.textContent=first&&last&&last-first+1!==list.length?first+'–'+last+' / '+list.length:list.length;
    };
    container.onscroll=rangeLabel;
    // J is scoped to this pause screen. It cannot reach the combat input.
    ui.layer.addEventListener('keydown',e=>{
      if(e.repeat||e.ctrlKey||e.metaKey||e.altKey)return;
      if(e.code==='KeyJ'){e.preventDefault();dispatch();}
      else if(e.code==='Backspace'&&stop){e.preventDefault();go(null);}
      else if(e.code==='Tab'&&e.target===canvas&&!e.shiftKey){
        e.preventDefault();(list[sites.indexOf(stop||story)]||list[0]).focus();
      }
    },{signal:ui.signal()});
    let swipe=null;
    container.onpointerdown=e=>{
      swipe=e.pointerType==='touch'?{x:e.clientX,y:e.clientY,top:container.scrollTop}:null;
    };
    container.onpointermove=e=>{
      if(swipe&&Math.hypot(e.clientX-swipe.x,e.clientY-swipe.y)>8)swipe.moved=true;
    };
    container.onpointercancel=()=>{if(swipe)swipe.moved=true;};
    list.forEach((btn,i)=>{
      btn.onpointerenter=e=>{if(e.pointerType!=='touch')update(i);};
      btn.onfocus=()=>{if(!touch||btn.matches(':focus-visible'))update(i);};
      btn.onblur=()=>update(-1);
      btn.onclick=e=>{
        if(e.detail&&swipe&&(swipe.moved||Math.abs(container.scrollTop-swipe.top)>3))return;
        go(sites[i]);
      };
      btn.onkeydown=e=>{
        const step={ArrowDown:1,ArrowUp:-1,Home:-list.length,End:list.length,PageDown:6,PageUp:-6}[e.key];
        if(step){e.preventDefault();list[clamp(i+step,0,list.length-1)].focus();}
      };
    });
    ui.layer.querySelector('.destinations').onpointerleave=()=>update(-1);
    render();
    const chosen=list[sites.indexOf(stop||story)];
    if(resume)container.scrollTop=resume.top;
    else if(chosen)container.scrollTop=chosen.offsetTop-container.offsetTop-container.clientHeight/2;
    rangeLabel();
    const observer=new ResizeObserver(()=>{
      if(!canvas.isConnected)return;
      const oldWidth=W,oldHeight=H;
      resize();
      if(oldWidth!==W||oldHeight!==H){
        if(gesture){swiped=true;contacts.clear();gesture=null;}
        const point=container.contains(document.activeElement)?document.activeElement:chosen;
        if(point)container.scrollTop=point.offsetTop-container.offsetTop-container.clientHeight/2;
      }
      rangeLabel();shade();
    });
    observer.observe(canvas.parentElement);
    ui.signal().addEventListener('abort',()=>{observer.disconnect();cancelAnimationFrame(frame);},{once:true});
  }
}
