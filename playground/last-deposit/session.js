import {validDamage} from './vehicles/damage.js';
import {validFleet} from './vehicles/fleet.js';
import {chapters} from './story.js';
import {places,offset,inside,limits,clamp,stationStairs} from './map.js';
export const storageKey='last-deposit.save.v1';
export const money=n=>'₩'+Math.round(n).toLocaleString('en-US');
export const types=['hero','sedan','taxi','tuner','van','police'];
export const names={hero:'Dusk GT',sedan:'Mirae S',taxi:'Seoul taxi',van:'Dawon panel van',tuner:'Dusk RS',police:'Interceptor'};
export const weapons=[
  {name:'Hands',id:'fists',power:27,rate:.36,range:2.5},
  {name:'Sidearm',id:'pistol',power:38,rate:.29,range:62,clip:12,price:0},
  {name:'Compact SMG',id:'smg',power:21,rate:.105,range:43,clip:30,price:190000},
  {name:'Shotgun',id:'shotgun',power:105,rate:.75,range:21,clip:6,price:255000},
  {name:'Carbine',id:'rifle',power:46,rate:.18,range:94,clip:24,price:410000},
  {name:'Heavy revolver',id:'heavy',power:83,rate:.51,range:75,clip:6,price:325000},
  {name:'Steel bat',id:'bat',power:59,rate:.48,range:3.1,price:40000}
];
export const coats=['Nightfall','Ember','Pacific','Bone'];
export const colors=[0x34404d,0xb93422,0x0b7279,0xc4c6c4,0x211d26,0xe8ad32];
export function fresh(free=false){
  const spot=places.garage.parking;
  return {version:1,free,ending:null,chapter:0,step:0,started:false,seconds:0,cash:free?820000:145000,
    coat:0,coats:[0],paint:0,owned:['hero'],ride:'hero',engine:0,armor:0,properties:[],crew:free?['mina','tae']:[],
    hp:100,gear:[0,1],gun:1,ammo:weapons.map(w=>w.clip||0),stock:weapons.map(w=>(w.clip||0)*5),
    checkpoint:{...offset(spot,spot.yaw,-3.68),yaw:spot.yaw},car:{...spot,type:'hero',hp:100},required:null,driving:false,
    heat:0,fights:0,done:[],jobs:0,best:0,earnings:0,picked:[],timeLeft:0,night:0,waypoint:null};
}
const num=(x,a,b)=>Number.isFinite(x)&&x>=a&&x<=b;
const int=(x,a,b)=>Number.isInteger(x)&&num(x,a,b);
function validPosition(p){
  return !!p&&num(p.x,limits.x1,limits.x2)&&num(p.z,limits.z1,limits.z2)&&Number.isFinite(p.yaw)&&!inside(p.x,p.z,.24);
}
// Only whitelist save fields. A malformed import never replaces a working checkpoint.
export function validate(s){
  const f=fresh();
  // Older versions had open pavement at the stairs and on the COEX forecourt.
  // Only relocate checkpoints in that specific newly occupied space.
  if(s?.version===1){
    for(const key of ['checkpoint','car','required']){
      const p=s[key];
      if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.z))continue;
      const obstacle=inside(p.x,p.z,.24);
      const site=obstacle===stationStairs?places.station:obstacle?.concourse?places.coex:null;
      if(!site)continue;
      const {x,z}=key==='checkpoint'&&!s.driving?site:site.parking;
      s={...s,[key]:{...p,x,z}};
    }
  }
  const list=(a,fn)=>Array.isArray(a)&&a.length<100&&a.every(fn)&&new Set(a).size===a.length;
  const car=c=>validPosition(c)&&types.includes(c.type)&&num(c.hp,0,200)&&(c.folded===undefined||int(c.folded,0,3))&&
    validFleet(c.type,c.fleet)&&validDamage(c);
  if(!s||s.version!==1||!['free','started','driving'].every(k=>typeof s[k]==='boolean')||
     !int(s.chapter,0,chapters.length-1)||!int(s.step,0,chapters[s.chapter].steps.length-1)||
     ![null,'proof','cash'].includes(s.ending)||!validPosition(s.checkpoint)||!car(s.car)||
     !(s.required===null||car(s.required))||!num(s.hp,0,100)||!int(s.heat,0,5)||
     !['seconds','cash','jobs','best','earnings','timeLeft','night','fights'].every(k=>num(s[k],0,1e12))||
     !list(s.crew,k=>['mina','tae'].includes(k))||!list(s.properties,k=>Object.hasOwn(places,k))||
     !list(s.owned,k=>types.includes(k))||!s.owned.includes(s.ride)||
     !['engine','armor','coat'].every(k=>int(s[k],0,3))||!int(s.paint,0,colors.length-1)||
     !list(s.coats,k=>int(k,0,3))||!s.coats.includes(s.coat)||!list(s.gear,k=>int(k,0,weapons.length-1))||
     !s.gear.includes(s.gun)||!['ammo','stock'].every(k=>Array.isArray(s[k])&&s[k].length===weapons.length&&s[k].every(n=>int(n,0,9999)))||
     !['done','picked'].every(k=>list(s[k],v=>int(v,0,99))))throw Error('Invalid or incompatible checkpoint.');
  if(!s.free&&chapters[s.chapter].steps[s.step].keep&&!s.required)throw Error('Missing story vehicle.');
  if(s.waypoint!==null&&!Object.hasOwn(places,s.waypoint))s.waypoint=null;
  return Object.fromEntries(Object.keys(f).map(k=>[k,s[k]]));
}
export function readSave(){
  try{const raw=localStorage.getItem(storageKey);return raw?validate(JSON.parse(raw)):null;}
  catch{return null;}
}
export function save(s){
  try{localStorage.setItem(storageKey,JSON.stringify(validate(s)));return true;}
  catch(e){console.warn('Unable to save',e.message);return false;}
}
export function backup(s){
  const a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(s)],{type:'application/json'}));
  a.download='Last-Deposit-'+new Date().toISOString().slice(0,10)+'.json';a.href=url;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}
export async function restore(file){
  if(!file||file.size>64000)throw Error('Choose an exported Last Deposit save.');
  return validate(JSON.parse(await file.text()));
}
export const nightTime=s=>s.free?(22+s.night/156)%24:(21.5+8*(s.chapter+s.step/chapters[s.chapter].steps.length)/chapters.length+s.night/7200)%24;
export function wallClock(s){
  const t=nightTime(s);return [Math.floor(t),Math.floor(t*60)%60].map(x=>String(x).padStart(2,'0')).join(':');
}
export const wetness=s=>clamp(.46+Math.cos(s.night/85)*.58,0,1);
export const mission=s=>s.free?null:chapters[s.chapter].steps[s.step];
