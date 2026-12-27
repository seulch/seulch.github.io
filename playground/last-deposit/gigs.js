// Optional Gangnam routes. Only the payouts, records and archive survive a save.
import { clear, dist, inside, limits, offset, places, road, route, snapRoad } from './map.js';
import { mission, money } from './session.js';

const interact=()=>document.documentElement.classList.contains('touch-ui')?'tap the action button':'press E';

const fares = [
  ['station','hotel','A passenger with two suitcases needs the last airport bus from the Seorin.'],
  ['club','clinic','A sound engineer is taking an overnight bag to a friend on the ward.'],
  ['news','karaoke','The weather presenter promised to sing at a retirement party.'],
  ['cafe','coex','An interpreter has to meet the setup crew at COEX.'],
  ['hotel','park','A baker is heading to the first shift beside Seolleung Park.']
];
const runs = [
  ['print','tower','station','Two bundles of concert posters. One to the tower, the other to Exit 11.'],
  ['cafe','clinic','news','Deliver midnight meals to the nurses and the newsroom.'],
  ['loading','hotel','club','Two cases of stage lights need collecting before the trucks leave.']
];
// Stable array indices are the IDs stored in s.picked.
const album = [
  ['garage',-11,'First ignition','Two sisters sit on a stack of winter tires. The younger one is holding a spanner almost as long as her arm.'],
  ['station',12,'Last train','A handwritten timetable hangs over Exit 11. Someone has circled the last departure in red ink.'],
  ['karaoke',-10,'Room Six','Eight empty chairs, one pair of shoes on the table. The singer is just outside the frame.'],
  ['clinic',11,'Change of shift','A row of identical umbrellas. Every handle has a different ribbon tied around it.'],
  ['park',9,'Morning practice','A man bows to his dance partner. Their reflections are still in step in the shop window behind them.'],
  ['print',-9,'Contact sheet','A strip of tiny portraits hangs above the drying rack. There is a thumbprint on every face but one.'],
  ['coex',12,'After the fair','The stands are gone. A little boy is navigating the empty exhibition floor with a folded paper map.'],
  ['river',-11,'Blue hour','A woman unpacks a blue folding stool by the river. On the back, in pencil, someone wrote “Save me a seat.”']
];
const time = seconds => Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0');
const split = t => time(t)+'.'+Math.floor((t+1e-5)*10)%10;
const distance = path => path.slice(1).reduce((sum,p,i)=>sum+dist(path[i],p),0);
const km = m => (m/1000).toFixed(1)+' km';
const curb = id => ({...places[id].parking,name:places[id].name});
const foot = id => ({x:places[id].x,z:places[id].z,name:places[id].name});
const roundTime = t => Math.ceil(t/5)*5;
const tripLength = stops => stops.slice(1).reduce((sum,p,i)=>sum+distance(route(stops[i],p)),0);

// Follow the pavement beside the entrance, never through a building or out
// into the road. Short frontages can use the other side of the same door.
function photoSpot(id,spacing) {
  const site=places[id], {yaw}=site;
  for (const amount of [1,-1,.68,-.68,.42,-.42]) {
    const p=offset(site,yaw,0,spacing*amount);
    if(p.x<limits.x1+1 || p.x>limits.x2-1 || p.z<limits.z1+1 || p.z>limits.z2-1)continue;
    if(inside(p.x,p.z,.55)||!clear(site,p,.48))continue;
    const curb=snapRoad(p);
    if(!road(p)&&curb.distance>curb.width/2+.35)return p;
  }
  return foot(id);
}

// The four right turns follow the actual intersections. On divided Teheran-ro
// the start and both gates use the eastbound carriageway, south of the median.
function makeTrial() {
  const start=[-537,298.4];
  const stops=[
    [...start,'Teheran-ro · Yeoksam'],
    [-194.7,166.6,'Gate 1 · Teheran-ro','Head east on Teheran-ro toward Seolleung Station.'],
    [359.4,-44.8,'Gate 2 · Seolleung Station','At the gate, turn right onto Seolleung-ro.'],
    [520,382.1,'Gate 3 · Yeoksam-ro','At the gate, turn right onto Yeoksam-ro.'],
    [-17.2,603.3,'Gate 4 · Yeoksam-ro','Follow Yeoksam-ro through the bend.'],
    [-506.2,903.8,'Gate 5 · Nonhyeon-ro','At the gate, turn right onto Nonhyeon-ro.'],
    [-707.9,364.9,'Gate 6 · Yeoksam Station','Turn right onto the eastbound lanes of Teheran-ro.'],
    [...start,'Finish · Teheran-ro','Cross the finish line east of Yeoksam Station.']
  ].map(([x,z,name,hint])=>{
    const road=snapRoad({x,z});
    return {x:road.x,z:road.z,name,hint,radius:Math.max(16,road.width*.5+8)};
  });
  const length=tripLength(stops);
  return {kind:'trial',name:'Teheran loop',stops,length,seconds:roundTime(length/13+20),
    medal:roundTime(length/18+10),pay:1000*Math.round(34+length/60)};
}

function offers(number,best,trial) {
  const [from,to,passenger] = fares[number%fares.length];
  const [pickup,drop1,drop2,packageNote] = runs[number%runs.length];
  const stops = [pickup,drop1,drop2].map(foot);
  const length = tripLength(stops);
  const seconds = roundTime(length/10.5+85);
  const fareStops = [curb(from),curb(to)], taxiLength=tripLength(fareStops);
  const fare = 1000*Math.round(23+taxiLength/68);
  const fee = 1000*Math.round(38+length/65);
  return [
    {kind:'taxi',name:'Night fare',stops:fareStops,pay:fare,
      body:km(taxiLength)+' · '+passenger+' Pull up in any car and '+interact()+' at both curbs. Keep the same car undamaged for a '+money(15000)+' tip.'},
    {kind:'courier',name:'Special delivery',stops,pay:fee,seconds,
      body:km(length)+' · '+packageNote+' Meet each contact outside on foot and '+interact()+'. You have '+time(seconds)+' after pickup. Finish with 30 seconds left for an extra '+money(16000)+'.'},
    {...trial,body:km(trial.length)+' · Stop in the eastbound lanes and '+interact()+' in any car. Pass all seven gates in order within '+time(trial.seconds)+'. Beat '+time(trial.medal)+' for an extra '+money(24000)+'.'+(best?' Personal best · '+split(best):'')}
  ];
}

export class Gigs {
  constructor(game) {
    this.game=game;
    this.active=null;
    this.prints=album.map(([id,offset,name,copy],index)=>({
      ...photoSpot(id,offset),place:places[id].name,name,copy,index
    }));
  }

  get player(){return this.game.life.p;}
  get collected(){return this.prints.filter(photo=>this.game.s.picked.includes(photo.index)).length;}

  restriction() {
    const s=this.game.s, step=mission(s);
    if(s.heat) return 'Lose the police before starting a job.';
    if(step && (step.take || step.keep || step.seconds || step.ambush || step.heat))
      return 'Finish the current story objective first.';
    return '';
  }

  menu(back) {
    const {ui:{row,panel,play},s}=this.game;
    const again=()=>this.menu(back), job=this.active;
    if(job) {
      const {title,hint,timer}=this.task();
      panel('In progress'+(timer?' · '+timer:''),title,'<p>'+hint+'</p>',[
        row('Continue',play,this.target().name),
        row(job.kind==='photo'?'Stop tracking':'Cancel job',()=>{
          this.active=null;
          play();
          this.game.say(job.kind==='photo'?'Photo route cleared':'Job cancelled');
        })
      ],back);
      return;
    }
    const lock=this.restriction();
    this.trial ||= makeTrial();
    const choices=offers(s.jobs,s.best,this.trial).map(job=>row(job.name,()=>{
      const names=job.kind==='trial'?'Start east of Yeoksam Station':job.stops.map(p=>p.name).join(' → ');
      panel('Base pay · '+money(job.pay),job.name,
        '<p class="accent">'+names+'</p><p>'+job.body+'</p><p>Open Jobs again to cancel. Police attention ends the job.</p>',
        [row('Take job',()=>this.begin(job),'Set GPS'),row('Back',again)],again);
    },money(job.pay),!!lock));
    const body=lock||'Choose a shift or track a lost photograph. The story route returns when you finish or cancel.';
    panel('Dispatch · '+s.jobs+' completed','Night jobs','<p>'+body+'</p>',[
      ...choices,row('Lost photographs',()=>this.archive(again),this.collected+' / '+this.prints.length),
      row('Back',back)
    ],back);
  }

  archive(back) {
    const {prints}=this;
    const {s,ui:{row,panel}}=this.game;
    const again=()=>this.archive(back), lock=this.restriction();
    const rows=prints.map(photo=>{
      const found=s.picked.includes(photo.index);
      return row(photo.name,()=>found?this.view(photo,again):this.track(photo),
        found?'View print':photo.place,!found&&!!lock);
    });
    const hint=this.collected===prints.length?'Every photograph has been returned. Select a print to read its caption.':
      'Track a missing photograph. Walk to its marker and '+interact()+'. Earn '+money(9000)+' per print and a '+money(65000)+' bonus for the complete set.';
    panel('Street archive · '+this.collected+' / '+prints.length,'Lost photographs',
      '<p>'+(lock||hint)+'</p>',rows,back);
  }

  track(photo) {
    this.begin({name:photo.name,kind:'photo',stops:[photo]});
  }

  view(photo,back,reward=0) {
    const {ui:{row,panel},s}=this.game;
    const next=this.prints.filter(f=>!s.picked.includes(f.index)).sort((a,b)=>dist(a,this.player)-dist(b,this.player))[0];
    const rows=[row(reward?'Back to street':'Back to archive',back)];
    if(reward && next) rows.push(row('Track nearest print',()=>this.track(next),next.place));
    const earned=reward?'<p class="accent">'+(next?'Print recovered':'Archive complete')+' · +'+money(reward)+'</p>':'';
    panel('Frame '+String(photo.index+1).padStart(2,'0')+' · '+photo.place,photo.name,
      '<p>'+photo.copy+'</p>'+earned,rows,back);
  }

  begin(job) {
    const blocked=this.restriction();
    if(blocked){this.game.say(blocked);return;}
    this.active={...job,index:0,elapsed:0};
    this.game.s.waypoint=null;
    this.game.ui.play();
    this.game.say('GPS · '+this.target().name);
  }

  target(){return this.active?.stops[this.active.index]||null;}

  task() {
    const job=this.active;
    if(!job)return null;
    const stop=this.target(), first=job.index===0;
    let hint='', title=job.name;
    if(job.kind==='photo') hint='Find the print outside '+stop.place+'. Approach on foot and '+interact()+'.';
    if(job.kind==='taxi') {
      hint=(first?'Pick up at ':'Drop off at ')+stop.name+'. Stop at the curb and '+interact()+'.';
      if(!first&&!this.player.car)hint='Return to the car carrying your passenger.';
    }
    if(job.kind==='courier') {
      title=first?'Collect the parcels':'Delivery '+job.index+' / 2';
      hint='Meet the contact outside '+stop.name+'. Approach on foot and '+interact()+'.';
    }
    if(job.kind==='trial') {
      title=first?job.name:'Teheran loop · '+job.index+' / 7';
      hint=first?'Face east on Teheran-ro. Stop in a car and '+interact()+' to start.':stop.hint;
    }
    const timer=first||!job.seconds?'':time(Math.max(0,Math.ceil(job.seconds-job.elapsed)));
    return {title,hint,timer};
  }

  nearbyPhoto() {
    if(this.active || this.player.car || this.restriction())return null;
    return this.prints.find(f=>!this.game.s.picked.includes(f.index) && dist(f,this.player)<3.3);
  }

  prompt() {
    const job=this.active;
    if(!job)return this.nearbyPhoto()?'Pick up photograph':'';
    const range=dist(this.player,this.target());
    if(job.kind==='photo')return range<=4.5&&!this.player.car?'Pick up photograph':'';
    if(job.kind==='courier')return range<=5&&!this.player.car?(job.index?'Hand over parcel':'Collect parcels'):'';
    if(!this.player.car || range>8 || Math.abs(this.player.car.speed)>2.5)return '';
    if(job.kind==='trial')return job.index?'':'Start time trial';
    return job.index?'Drop off passenger':'Pick up passenger';
  }

  interact() {
    const job=this.active;
    if(!this.prompt())return false;
    if(!job||job.kind==='photo') {
      const photo=job?this.target():this.nearbyPhoto();
      if(!photo || this.game.s.picked.includes(photo.index))return false;
      this.game.s.picked.push(photo.index);
      const reward=9000+(this.collected===this.prints.length?65000:0);
      this.active=null;
      this.pay(reward);
      this.view(photo,this.game.ui.play,reward);
      return true;
    }
    if(!job.index) {
      if(job.kind!=='courier') {
        job.car=this.player.car;
        job.startHP=job.car.hp;
      }
      job.index++;
      this.game.say(job.kind==='trial'?'Go · follow the gates':this.target().name);
    } else if(job.index<job.stops.length-1) {
      job.index++;
      this.game.say('Next delivery · '+this.target().name);
    } else {
      const tip=job.kind==='taxi'?(job.car.hp>=job.startHP?15000:0):(job.seconds-job.elapsed>=30?16000:0);
      this.complete(tip);
    }
    return true;
  }

  tick(dt) {
    const job=this.active;
    if(!job)return;
    const {s}=this.game, {car}=this.player;
    if(this.restriction())return this.end(s.heat?'Dispatch suspended · police alert':'Story route resumed');
    if(!job.index)return;
    if(job.car && (job.car.active===false||(car&&job.car!==car)||job.car.hp<=0))return this.end('Job ended · vehicle lost');
    if(job.kind==='trial'&&!car)return this.end('Time trial ended · left the car');
    job.elapsed+=dt;
    if(job.seconds && job.elapsed>job.seconds)return this.end('Time expired · retry from Jobs');
    if(job.kind!=='trial'||dist(this.target(),this.player)>this.target().radius)return;
    if(job.index<job.stops.length-1) {
      job.index++;
      this.game.say('Gate '+(job.index-1)+' / 7 · '+split(job.elapsed));
      return;
    }
    const record=!s.best||job.elapsed<s.best;
    if(record)s.best=job.elapsed;
    this.complete(job.elapsed<=job.medal?24000:0,(record?'New best · ':'Finish · ')+split(job.elapsed));
  }

  pay(amount) {
    const {s,audio}=this.game;
    s.cash+=amount;
    s.earnings+=amount;
    audio.fx('win');
    this.game.checkpoint();
  }

  complete(tip,message='Job complete') {
    const reward=this.active.pay+tip;
    this.active=null;
    this.game.s.jobs++;
    this.pay(reward);
    this.game.say(message+' · +'+money(reward));
  }

  end(message) {
    this.active=null;
    this.game.say(message);
  }
}
