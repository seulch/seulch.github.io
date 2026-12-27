// Positive x is player left, positive y is forward. The thumb can move
// outside the base without dropping pointer capture or exceeding full speed.
export function stickAxis(dx,dy,radius,steering=false){
  if(steering)dy=0;
  const length=Math.hypot(dx,dy);
  const distance=Math.min(1,length/Math.max(1,radius));
  const dead=steering?.09:.13;
  const scale=Math.max(0,(distance-dead)/(1-dead));
  const amount=steering?scale*(.51+.49*scale):scale;
  const u=length?dx/length:0,v=length?dy/length:0;
  return {x:-u*amount,y:-v*amount,sprint:!steering&&distance>.91&&v<-.32,
    left:u*distance*radius,top:v*distance*radius};
}
