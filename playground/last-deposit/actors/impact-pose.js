// A recoverable traffic impact. The game owns the path and the impact clock.
// During the shove, release both foot locks. Catch the weight with one shoe,
// roll the other onto its toe, then step it back under the hips before rising.
const {sin,cos,PI,max,min,abs}=Math;
function ease(t,a,b){
  const x=max(0,min(1,(t-a)/(b-a)));
  return x*x*(3-2*x);
}
const pulse=(t,a,b,c)=>ease(t,a,b)*(1-ease(t,b,c));

export function impactMotion({age:t,side,forward,strength}){
  const force=min(1,max(0,strength)),weight=.22+.78*ease(force,-.06,.92);
  const lead=abs(side)>.12?Math.sign(side):forward<0?-1:1;
  const buckle=ease(force,.15,.72);
  const shock=pulse(t,0,.095,.365)*weight;
  const brace=pulse(t,.038,.24,.72)*weight;
  const load=ease(t,.047,.424)*(1-ease(t,.595,1.166))*weight;
  const regain=pulse(t,.397,.557,.718)*buckle;
  const turn=(.51*side+.16*lead)*brace+.19*lead*load;
  return {t,side,forward,weight,lead,buckle,shock,brace,load,turn,regain,
    blend:ease(t,0,.119),blink:pulse(t,0,.065,.29)*(.58+.42*weight),
    drop:.09*shock+.048*brace+(.138+.248*buckle)*load-.026*regain};
}

export function braceBody(r,m){
  const {t,side,forward,weight,lead,buckle,shock,brace,load,turn,regain,drop}=m;
  const {Pelvis:hips,Spine,Chest,Neck,Head}=r.bones;
  // The bumper catches the pelvis before the upper body. The head trails
  // the shoulders on the first beat, then tucks in to protect the face.
  hips.position.x+=side*(.085*shock+.106*load)+lead*(.039*load-.065*regain);
  hips.position.y-=drop;
  hips.position.z+=forward*(.092*shock+.07*brace)-(.074-.054*forward)*load;
  hips.rotation.y+=turn*.39;
  hips.rotation.z-=side*(.112*shock+.061*load);
  Spine.rotation.x+=-.26*forward*shock+.155*brace+(.35+.095*forward)*load;
  Spine.rotation.z+=side*(.27*shock-.16*brace-.235*load);
  Chest.rotation.x+=.073*shock+.19*brace+.139*load;
  Chest.rotation.y+=turn*.61;
  Chest.rotation.z-=side*.075*load;
  Neck.rotation.x+=.101*shock+.123*brace-.117*load;
  Neck.rotation.y-=turn*.47;
  Head.rotation.x+=.135*forward*shock+.138*brace-.117*load;
  Head.rotation.y-=turn*.39;
  Head.rotation.z+=side*(.124*shock+.111*load);
  for(const l of r.sides){
    const {sign:d,ankle,floor,arm,elbow,hand}=l,outside=d===lead;
    // Plant in succession. Horizontal shoe travel is confined to the two
    // swing intervals, with a toe pivot through the entire low posture.
    const catchStep=outside?ease(t,.012,.206):ease(t,.19,.401);
    const returnStep=outside?ease(t,1.022,1.298):ease(t,.702,1.045);
    const reach=catchStep-returnStep;
    const lift=sin(PI*catchStep)+.65*sin(PI*returnStep);
    const roll=outside?0:1.23*buckle*weight*ease(t,.248,.475)*(1-ease(t,.671,.983));
    const toe=l.profile[1],rot=sin(roll),flat=cos(roll);
    // At higher closing speeds the first foothold gives way under the
    // load. Take a third, shorter step while the trailing toe is down.
    const cradle=outside?regain:0;
    const sweep=sin(2*PI*catchStep)*.056*weight+.091*cradle;
    floor.x+=d*(outside?.132:.043)*weight*reach-side*sweep;
    floor.z+=(outside?.133+.102*forward:-.155-.266*buckle)*weight*reach-forward*sweep+toe*(1-flat)+ankle.y*rot;
    floor.y=ankle.y*flat+toe*rot-.002+lift*(outside?.148:.116)*weight+.114*cradle;
    l.rotation.set(sin(roll*.5),0,0,cos(roll*.5));
    const away=max(0,side*d),near=max(0,-side*d);
    arm.rotation.x-=(.41+.25*away)*shock+(.72+.25*forward-.28*near)*brace+(outside?.075:.295)*load;
    arm.rotation.z+=d*((.64+.29*away-.43*near)*brace+.32*shock+(outside?.22:.11)*load);
    arm.rotation.y-=d*(.18*brace+.11*load);
    elbow.rotation.x-=(.43+.26*near)*shock+.347*brace+(outside?.072:.411)*load;
    hand.rotation.x+=.317*brace-.287*load;
    hand.rotation.z+=d*.143*brace;
  }
}
