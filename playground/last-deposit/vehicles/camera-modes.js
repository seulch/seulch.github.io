// Keyboard and touch issue the same camera command. On foot there are
// only two positions. The additional hood view belongs to vehicles.
export function cycleCamera(view,driving) {
  if(driving&&view.eyeLevel&&!view.hoodView)view.hoodView=true;
  else{
    view.eyeLevel=!view.eyeLevel;
    view.hoodView=false;
  }
  view.pitch=0;
}

export function driverSeat(cabin,van){
  return {x:cabin.track,y:1.142+(van?.236:cabin.rise),z:cabin.front+.045,
    pitch:van?.192:.122};
}

// Cap the small offscreen capture independently of the main display.
const rates=[6,10,14,17];
export function mirrorInterval(quality,speed){
  return 1/(rates[quality]*(.65+.35*Math.min(1,Math.abs(speed)/12)));
}

// The belts take the driver's weight before the head returns to rest.
// One displacement, no horizon rotation, no kick for small parking taps.
function beltResponse(hit,reduced){
  if(reduced||!hit||hit.age<0||hit.age>=.78||hit.severity<=.16)return 0;
  const t=hit.age;
  return (hit.severity-.16)/.84*2.13*Math.sin(t*11.3)*Math.exp(-t*6.95);
}

// Seat coordinates are in car space. Keep the heavy impact translation under
// 3 cm, and start from the fixed seat each frame so the effect cannot drift.
export function driverEye(eye,seat,hit,reduced){
  eye.x=seat.x;eye.y=seat.y;eye.z=seat.z;
  const belt=beltResponse(hit,reduced);
  if(belt){
    eye.z+=belt*hit.along*(hit.along>0?.028:.014);
    eye.x+=belt*hit.across*.021;
    eye.y-=Math.abs(belt)*.005;
  }
  return eye;
}
