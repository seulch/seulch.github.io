// Shared, transparent cells in the lower corner of the street atlas.
// These are representative markings. The map supplies the locations of
// streets and crossings but does not specify every painted sign.
const glyphs=['50','30','천천히','버스','전용'];
export function paintStencils(c){
  c.save();
  c.translate(1024,1536);
  c.fillStyle='#f2f2e9';c.textAlign='center';c.textBaseline='middle';
  for(let i=0;i<glyphs.length;i++){
    const x=(i%3)*340+170,y=Math.floor(i/3)*256+128;
    c.save();c.translate(x,y);
    c.font=i<2?'bold 218px Arial,sans-serif':'800 142px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans CJK KR",sans-serif';
    const metrics=c.measureText(glyphs[i]);
    const h=metrics.actualBoundingBoxAscent+metrics.actualBoundingBoxDescent;
    c.scale(296/Math.max(1,metrics.width),211/Math.max(1,h));
    c.fillText(glyphs[i],0,(metrics.actualBoundingBoxAscent-metrics.actualBoundingBoxDescent)/2);
    c.restore();
  }
  c.restore();
  paintPlates(c);
}
const cell=id=>[3072+340*(id%3)+4,1536+Math.floor(id/3)*256+4,332,248];
const chalk='#a9b3b3';

export function roadWord(b,id,x,z,w,length,dir){
  // Local +X points to the left of the driver. The first two UVs are
  // the nearest baseline. Reverse both axes on the opposite carriageway.
  const u=dir*w*.5,v=dir*length*.5;
  b.quad([x+u,.029,z-v],[x-u,.029,z-v],[x-u,.029,z+v],[x+u,.029,z+v],chalk,cell(id));
}
export function busOnly(b,x,z){
  roadWord(b,3,x,z+2.22,2.66,3.94,1);
  roadWord(b,4,x,z-2.22,2.66,3.94,1);
}

function diamond(b,x,z,w){
  const pt=(side,dir,edge)=>[x+side*(w*.5-.164*edge),.029,z+dir*(2.44-.412*edge)];
  for(const d of [-1,1])for(const s of [-1,1])
    b.quad(pt(s,0,0),pt(0,d,0),pt(0,d,1),pt(s,0,1),chalk);
}

// Keep a clear gap from the crosswalk, stop line and the lane arrows. At
// splits use the width at the stencil itself, not the way's nominal width.
export function approachMarks(b,layout,plan,dir,lo,hi,phase,sourceLength){
  const {piece:r}=layout,{count,lane}=plan;
  const span=hi-lo;
  // Give the following piece ownership of a midpoint on a split, even
  // after projecting and summing the lengths of several angled sections.
  const middle=sourceLength*.5+1e-6;
  if(span<25)return;
  const crossing=dir>0?layout.endCross:layout.startCross;
  const signal=dir>0?layout.endSignal:layout.startSignal;
  const start=dir>0?lo:hi;
  const major=r.kind==='primary'||r.kind==='trunk'||r.kind==='secondary';
  let id,z;
  if(crossing&&signal==null&&span>=29){
    z=start+dir*(span-Math.min(28,span*.73));
    id=major?-1:2;
  }else if(crossing&&span>=46&&count>1&&r.id%3!==0){
    id=major?0:1;z=start+dir*(span-28.8);
  }else if(!crossing&&major&&span>=48&&count>1&&
      phase<=middle&&middle<phase+r.len&&r.id%5!==1){
    id=0;z=start+dir*(span*.26);
  }else if(!major&&count===1&&crossing&&span>32&&r.id%3===1){
    id=2;z=start+dir*(span-21.6);
  }else return;
  for(let k=0;k<count;k++){
    const w=lane(k+1,z)-lane(k,z);
    if(w<2.58)continue;
    const x=dir*lane(k+.5,z),width=Math.min(w-.76,id===2?2.56:2.18);
    if(id<0)diamond(b,x,z,width*.86);
    else roadWord(b,id,x,z,width,id===2?4.86:4.27,dir);
  }
}

// The last stencil cell holds twelve street identifiers. They label the
// actual carriageway beneath the arm. No association with a destination
// or a turn is inferred from the street name.
const names=[
  ['테헤란로','Teheran-ro'],['강남대로','Gangnam-daero'],['봉은사로','Bongeunsa-ro'],
  ['삼성로','Samseong-ro'],['영동대로','Yeongdong-daero'],['선릉로','Seolleung-ro'],
  ['논현로','Nonhyeon-ro'],['역삼로','Yeoksam-ro'],['도곡로','Dogok-ro'],
  ['학동로','Hakdong-ro'],['언주로','Eonju-ro'],['사임당로','Saimdang-ro']
];
const signCell=id=>[1704+170*(id%2),1792+42*Math.floor(id/2)];
export function roadPlate(name){
  const id=names.findIndex(([street])=>street===name);
  if(id<0)return null;
  const [x,y]=signCell(id);
  return [2048+x+3,y+2,164,38];
}
function paintPlates(c){
  c.save();
  c.textAlign='center';c.textBaseline='alphabetic';
  names.forEach(([street,roman],i)=>{
    const [x,y]=signCell(i);
    c.fillStyle='#074088';c.fillRect(x,y,170,42);
    c.strokeStyle='#cde8fa';c.lineWidth=1.3;
    c.strokeRect(x+5,y+4,160,34);
    c.fillStyle='#f7fcff';
    c.font='bold 19px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans CJK KR",sans-serif';
    c.fillText(street,x+85,y+23,150);
    c.font='bold 12px Arial,sans-serif';
    c.fillText(roman,x+85,y+35,148);
    for(const dx of [13,146]){
      c.fillRect(x+dx+4,y+14,2.5,14);
      c.beginPath();c.moveTo(x+dx,y+19);c.lineTo(x+dx+5,y+12);
      c.lineTo(x+dx+10,y+19);c.lineWidth=2;c.stroke();
    }
  });
  c.restore();
}
