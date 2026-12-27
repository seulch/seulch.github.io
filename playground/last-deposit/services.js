import {fits,resetDynamics} from './street-physics.js';
import {places,dist,snapRoad,inside,limits,offset} from './map.js';
import {weapons,colors,coats,money,names} from './session.js';
import {setOutfit} from './actors.js';
import {setCarColor,updateCar} from './vehicles.js';
const properties={hotel:[925000,'Executive suite'],club:[630000,'Partner share'],karaoke:[435000,'Karaoke lease'],cafe:[375000,'Café share'],print:[340000,'Print shop lease']};
const costs={hero:0,tuner:720000,van:380000,sedan:280000,taxi:390000};

// Stay on the same curb, even when the frontage bends or crosses a side street.
// Never move a parked story car, an officer or passing traffic to make space.
function deliverySpot(site,life,type) {
  const first=site.parking, {sin,cos,abs}=Math;
  const occupied=life.cars.filter(c=>c.active && !(c===life.ride&&c.owned&&!c.story));
  const fit=p=>p.x>limits.x1+1.4 && p.x<limits.x2-1.4 && p.z>limits.z1+1.4 &&
    p.z<limits.z2-1.4 && !inside(p.x,p.z,1.35);
  for(const step of [0,6.5,-6.5,13,-13,19.5,-19.5,26,-26]){
    let spot=first;
    if(step){
      const next=offset(first,first.yaw,step), road=snapRoad(next);
      const dot=cos(road.yaw-first.yaw);
      if(abs(dot)<.86 || (road.oneway&&dot<0))continue;
      const yaw=road.yaw+(dot<0?Math.PI:0);
      const side=(next.z-road.z)*sin(yaw)-(next.x-road.x)*cos(yaw);
      const lane=Math.sign(side||1)*Math.max(0,road.width/2-1.8);
      spot={...offset(road,yaw,0,-lane),yaw};
      if(dist(spot,next)>4)continue;
    }
    if(!life.p.car && dist(life.p,spot)<2.7)continue;
    if(occupied.some(c=>dist(c,spot)<5.6))continue;
    if(fits({...spot,type},occupied)&&fit(spot)&&fit(offset(spot,spot.yaw,-1.55))&&fit(offset(spot,spot.yaw,1.55)))return spot;
  }
}

export function services(g,id){
  const {life,s,ui}=g,{panel,row,play}=ui;const site=places[id];
  const reload=()=>services(g,id);
  const menu=(title,body,rows,back=reload)=>panel(site.name+' · '+money(s.cash),title,'<p>'+body+'</p>',rows,back);
  const spend=(price,fn,after=reload)=>{
    if(s.cash<price){document.getElementById('notice').textContent='You need '+money(price-s.cash)+' more. Try a job on the city map.';return;}
    s.cash-=price;fn();g.audio.fx('win');g.checkpoint();after();
  };
  const item=(label,cost,fn,after)=>row(label,()=>spend(cost,fn,after),cost?money(cost):'Free');
  const own=(label,on)=>row(label,()=>{},on,true);
  const heal=()=>{s.hp=100;};
  const armory=()=>menu('Equipment','Switch with 1–7 on foot. Reload with R. Your locker travels with you.',weapons.map((w,i)=>{
    const ready=s.gear.includes(i);
    return s.gun===i?own(w.name,'Equipped'):item((i+1)+' · '+w.name,ready?0:w.price,()=>{
      if(!ready)s.gear.push(i);s.gun=i;life.reload=0;
    },armory);
  }).concat(item('Restock all ammunition',20000,()=>{
    weapons.forEach((w,i)=>{s.ammo[i]=w.clip||0;s.stock[i]=(w.clip||0)*6;});
  },armory)));
  const clothes=()=>menu('Wardrobe','Choose a jacket. Changes apply immediately.',coats.map((label,i)=>
    i===s.coat?own(label,'Wearing'):item(label,s.coats.includes(i)?0:44000,()=>{
      if(!s.coats.includes(i))s.coats.push(i);
      s.coat=i;setOutfit(life.p.model,i);
    },clothes)));
  const fleet=()=>menu('Garage','Collect your vehicle at the curb. Engine and protection upgrades apply across your fleet.',
    Object.entries(costs).map(([type,cost])=>{
      const owned=s.owned.includes(type), price=owned?0:cost;
      return row(names[type]+(owned?' · Deliver':''),()=>{
        const spot=deliverySpot(site,life,type);
        if(!spot){
          document.getElementById('notice').textContent='The curb is full. Clear a space outside and try again.';
          return;
        }
        spend(price,()=>{
          if(!owned)s.owned.push(type);
          s.ride=type;
          if(life.p.car){
            Object.assign(life.p.car,{task:'parked',speed:0,roll:0,brake:false});
            updateCar(life.p.car.model,0,0,life.p.car.steer,false);
            Object.assign(life.p,{car:null,x:site.x,z:site.z,speed:0});
          }
          if(life.ride.owned&&!life.ride.story)life.ride.active=false;
          const car=life.cars.find(c=>!c.active&&c.owned&&!c.story&&c.type===type) ||
            life.car(type,spot,'parked',colors[s.paint]);
          Object.assign(car,{x:spot.x,z:spot.z,yaw:spot.yaw,task:'parked',owned:true,active:true,
            speed:0,steer:0,roll:0,brake:false,cool:0});
          resetDynamics(car);setCarColor(car.model,colors[s.paint]);
          updateCar(car.model,0,0,0,false);
          life.ride=car;
        },()=>{play();g.say('Ready at the curb · '+names[type]);});
      },price?money(price):'Free');
    }));
  const workshop=()=>menu('Workshop','A stronger engine raises acceleration and top speed. Protection reduces damage by 14% per level.',[
    ...[['engine','Engine'],['armor','Protection']].map(([key,label])=>s[key]===3?own(label,'Max level'):item(label+' · Level '+(s[key]+1),(s[key]+1)*105000,()=>s[key]++,workshop)),
    item('Repair '+names[life.ride.type],Math.ceil((100-life.ride.hp)*180),()=>life.repair(life.ride),workshop),
    row('Change paint',()=>menu('Respray','Apply a new finish to your car.',['Graphite','Cinnabar','Petrol','Pearl','Black plum','Marigold'].map((label,i)=>
      item(label,s.paint===i?0:18000,()=>{s.paint=i;setCarColor(life.ride.model,colors[i]);},workshop)),workshop))
  ]);
  const actions=[];
  let desc='A quiet place to catch your breath. Your health recovers while resting.';
  if(id==='garage'){
    desc='The crew’s base. Buy a car, tune your ride or check out equipment.';
    actions.push(row('Vehicles',fleet,names[s.ride]),row('Workshop',workshop,'Tune & repair'),row('Equipment',armory,weapons[s.gun].name),row('Wardrobe',clothes,coats[s.coat]));
  }
  if(id==='home')actions.push(row('Wardrobe',clothes,coats[s.coat]),row('Equipment',armory,weapons[s.gun].name));
  if(id==='shop')actions.push(item('A hot meal',7500,heal),item('Extra magazines',18000,()=>{weapons.forEach((w,i)=>s.stock[i]=Math.min(999,s.stock[i]+(w.clip||0)*2));}));
  if(id==='clinic')actions.push(item('Treatment',15000,heal));
  if(id==='bank'){desc='Your family’s deposit is separate from the crew account. Business earnings are transferred periodically while you explore.';actions.push(row('View holdings',()=>g.casebook(reload),s.properties.length+' properties'));}
  if(properties[id]){
    const [price,title]=properties[id];
    desc='Owning this property makes it a safehouse and pays '+money(Math.round(price*.08))+' every five minutes of play.';
    if(s.properties.includes(id))actions.push(own(title,'Owned'));
    else actions.push(item('Buy · '+title,price,()=>s.properties.push(id)));
  }
  if(id==='home'||id==='garage'||s.properties.includes(id)){
    actions.push(row('Rest and recover',()=>{s.hp=100;if(s.free)s.night+=312;g.checkpoint();play();g.say('Rested · health restored');},'Free'));
  }
  if(!actions.length)desc='The building is quiet. You can check the job board or return to the street.';
  actions.push(row('Job board',()=>g.gigs.menu(reload),'Side work'),row('Return',play,'Esc'));
  menu(site.name,desc,actions,play);
}
