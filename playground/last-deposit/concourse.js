// The hotel podium fits the main mapped parcel beside COEX. Local +Z faces
// the public square, with the loading loop and story entrance kept clear.
// Positions are shared by the renderer, lighting bake and collision index.
export const hotelFootprint=[27.25,-56.5,73,58,112];
// Deepen the two brass pull frames down to the sill. A vehicle meets the
// jamb at bumper height and the handle has no floating collision box.
export function hotelStiles(u,width,door,emit){
  for(const d of [-1,0,1]){
    const handle=door&&d===-Math.sign(u);
    const depth=handle?.185:.149;
    emit(u+d*width/3,depth*.5,.079,depth,5.45,handle);
  }
}
export const gardens=[
  [20,-6.5,0],[34,-6.5,0],[48,-6.5,0],[18,-19,0],[48,-19,0],
  [15,7,0],[29,7,0],[43,7,0],
  [19,26,0],[35,26,0],[51,26,0],[19,43,0],[35,43,0],[51,43,0],
  [115,-51,1],[126,-51,1],[145,-51,1],[157,-51,1],
  [115,-32,1],[157,-32,1],[115,-12,1],[157,-12,1],
  [112,9,0],[126,9,0],[140,9,0],[154,9,0],[168,9,0],
  [82,21,0],[96,21,0],[110,21,0],[125,21,0],[139,21,0],[154,21,0],[168,21,0],
  [82,48,0],[96,48,0],[110,48,0],[125,48,0],[139,48,0],[154,48,0],[168,48,0]
];
const ink='#192329',brass='#bf9b6d',gold='#ffd899',stone='#d1c7b9';
// Coordinates of the individual frames in the 1254px original.
const colsPx=[3,172,320,476,626,785,941,1095,1252],rowsPx=[2,171,341,512,682];
function hotelUV(x,y,w,h){
  const q=2048/1254;
  return [4096+(x+1)*q,(y+1)*q,(w-2)*q,(h-2)*q];
}
function room(i,j){
  const x=colsPx[i],y=rowsPx[j];
  return hotelUV(x,y,colsPx[i+1]-x,rowsPx[j+1]-y);
}
function guestFloor(b,n,w,y,h,floor,side){
  const span=w/n;
  for(let i=0;i<n;i++){
    // Mix high and low bits to avoid bands of identical window shades.
    let seed=Math.imul(419+i+216*floor+4197*side,1597334677);
    seed=Math.imul(seed^(seed>>>16),0x45d9f3b);
    seed=(seed^(seed>>>16))>>>0;
    const col=seed>>>29,row=(seed>>>11)&3,brightness=(seed>>>20)&7;
    const tint=['#adb5c4','#8c9daa','#c9cfce','#cbc1bd','#717e8c','#becddd','#fbefe1','#505962'][brightness];
    const u=-w*.5+(i+.5)*span;
    b.face(u,0,y,span,h,1,0,tint,room(col,row));
    b.box(u-span*.5,y,.05,.105,h,.147,'#33383a');
  }
  b.box(0,y+.011,.08,w,.153,.212,'#555049','#878279');
}
const bay=i=>[834+(i%4)*304,2+Math.floor(i/4)*170,300,166];
const marble=[418,834,412,188];
const coping=[2052,4,1016,120];
const granite=[2052,132,1016,72];

export function garden(b){
  // Recessed base, lip, soil, vertical boards and brass seat fixings.
  b.box(0,.014,0,6.17,.34,1.6,ink);
  b.box(0,.36,0,6.42,.13,1.73,'#776d65',stone);
  for(const d of [-1,1]){
    for(let i=0;i<3;i++){
      const a=(i-1)*2.137;
      b.face(a,d*.866,.13,2.119,.31,1,0,'#bbb8b6',granite);
      b.flat(a,d*.751,.492,2.12,.235,stone,coping);
      b.face(a,d*.831,.335,1.96,.028,1,0,gold);
    }
    b.face(d*3.215,0,.13,1.728,.309,0,1,'#cdc7c1',granite);
    b.flat(d*3.099,0,.493,.22,1.29,stone);
    for(let i=0;i<7;i++){
      const u=1.774*d,v=(i-3)*.154;
      b.box(u,.493,v,2.25,.053,.124,ink,i%2?'#a76b43':'#bd8457');
      for(const n of [-1,1])b.flat(u+n*.92,v,.549,.024,.024,brass);
    }
    b.box(0,.074,d*.83,5.78,.027,.016,'#ffd889');
  }
  b.flat(0,0,.495,1.21,1.21,'#322c25');
  for(const d of [-1,1])for(let i=0;i<8;i++)b.flat((i-3.5)*.143,d*.485,.508,.062,.287,ink);
}

export function hotelExterior(b,glass,lot){
  const {x,z,w,l,h,yaw}=lot;
  const height=12.65,wing=54,core=26;
  // Recess the guest floors behind a much wider stone and glass podium.
  b.origin(lot,yaw);
  b.box(0,.026,0,w-2.14,height-.03,l-2.14,'#111f2a','#4a5454');
  b.box(0,height-.1,-4,wing-.3,h-height-.68,core-.3,'#1a2331','#3a4c57');
  const cx=x-4*Math.sin(yaw),cz=z-4*Math.cos(yaw);
  for(let side=0;side<4;side++){
    const a=yaw+side*Math.PI/2,front=side===0;
    const len=side%2?l:w,thick=(side%2?w:l)*.5;
    const wall={x:x+Math.sin(a)*thick,z:z+Math.cos(a)*thick};
    b.origin(wall,a);glass.origin(wall,a);
    const count=Math.round(len/7.2),bayW=len/count;
    for(let k=0;k<count;k++){
      const u=(k+.5)*bayW-len*.5;
      const door=front&&Math.abs(u)<7.4;
      if(door){
        // The reception desk and the polished floor sit behind the outer
        // glazing. The entry posts therefore move against the interior.
        b.face(u,-.94,.07,bayW,5.57,1,0,'#fff4e8',hotelUV(u<0?5:627,695,622,548));
        b.face(u+Math.sign(u)*bayW/2,-.48,.07,1.04,5.54,0,1,stone,marble);
        b.flat(u,-.44,.068,bayW,1.04,'#a19186',marble);
        b.flat(u,-.44,5.45,bayW,1.04,'#907252');
      }else b.face(u,0,.07,bayW,5.57,1,0,'#c0b5a1',bay([16,22,17,21,22][k%5]));
      glass.face(u,.052,.12,bayW-.12,5.19,1,0,{isColor:true,r:Math.sin(a),g:.44,b:Math.cos(a)});
      hotelStiles(u,bayW,door,(x,z,w,d,h,handle)=>{
        b.box(x,0,z,w,h,d,ink);
        if(handle)b.box(x,1.02,d-.029,.051,.79,.062,brass);
      });
      b.face(u,.124,2.72,bayW,.082,1,0,brass);
      const panel=k%2===0?0:1;
      b.face(u,0,5.65,bayW,6.48,1,0,'#aebbc4',hotelUV(3+panel*623,4,622,337));
      b.box(u-bayW/2,.02,.125,.455,12.4,.28,ink,stone);
      for(let g=0;g<5;g++)b.face(u-bayW/2,.277,.06+g*2.42,.438,2.4,1,0,stone,marble);
      b.box(u-bayW/2,.45,.296,.062,4.72,.071,'#ffe1a4');
    }
    b.box(0,5.32,.163,len,.445,.45,'#564e48',stone);
    b.box(0,5.55,.425,len,.051,.055,brass);
    b.box(0,12.07,.111,len,.53,.39,'#383834',stone);
    b.box(0,12.11,.326,len,.058,.05,gold);
    if(front){
      // A deep cantilever leaves the pedestrian path clear.
      b.box(0,4.67,2.8,25,.465,5.86,'#292e31',brass);
      for(let k=0;k<8;k++){
        b.flat(0,.53+k*.697,4.66,24.85,.686,k%2?'#947455':'#8a6a51');
        for(const d of [-1,1])b.flat(d*9.87,.51+k*.697,4.64,.215,.159,'#ffe0a1');
      }
      for(const k of [-1,1])b.box(0,4.74+(k+1)*.155,5.75,25,.038,.082,gold);
    }
    // Repeated bays with individually framed panes and projecting fins.
    const length=side%2?core:wing,depth=side%2?wing:core;
    b.origin({x:cx+Math.sin(a)*depth/2,z:cz+Math.cos(a)*depth/2},a);
    const cols=side%2?8:16,level=(h-height-2.6)/27;
    for(let j=0;j<27;j++)guestFloor(b,cols,length,height+j*level,level,j,side);
    for(let i=0;i<=cols;i+=2){
      const u=-length*.5+i*length/cols;
      b.box(u,height,.191,i%4?.126:.338,h-height-.55,.396,i%4?'#586572':'#b3a188');
      if(!(i%4))b.face(u,.395,height+.82,.046,h-height-2.19,1,0,'#faca89');
    }
    b.box(0,h-2.64,.02,length+.37,2.51,1.03,'#333a40',stone);
    b.box(0,h-.72,.53,length+.42,.112,.224,gold);
  }
  b.origin(lot,yaw);
  b.box(0,h-.78,-4,22,.78,10,'#333c40');
  b.box(0,h-.12,-4,11,.12,6,'#6c7170');
}
