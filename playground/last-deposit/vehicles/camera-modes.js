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
  return {x:cabin.track,y:1.142+(van?.267:cabin.rise),z:cabin.front+.045,
    pitch:van?.175:.122};
}

// Cap the small offscreen capture independently of the main display.
const rates=[6,10,14,17];
export function mirrorInterval(quality,speed){
  return 1/(rates[quality]*(.65+.35*Math.min(1,Math.abs(speed)/12)));
}
