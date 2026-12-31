// Windows need the opposite building even when the reflected wall is off
// screen. Keep a budget of nearby oriented boxes, independent of mesh LOD.
// Weight by the nearest point on the footprint and the size of the facade.
const binsize=96,range=154,budget=[0,10,18,20];
const {min,max,hypot,abs,floor}=Math;
const cell=(x,z)=>floor(x/binsize)+128*floor(z/binsize);
const empty=[];
export function reflectors(lots,Vector4){
  const grid=new Map(),pool=[];
  for(const lot of lots){
    const {x,z,w,l,h,c,sn,concourse}=lot;
    if(h<7||concourse==='garden'||w<3||l<3)continue;
    const dx=range+(abs(c)*w+abs(sn)*l)*.5;
    const dz=range+(abs(sn)*w+abs(c)*l)*.5;
    const item={lot,weight:1/(.54+min(1.14,h/60)*.54+min(1,max(w,l)/54)*.22)};
    for(let i=floor((x-dx)/binsize);i<=floor((x+dx)/binsize);i++){
      for(let j=floor((z-dz)/binsize);j<=floor((z+dz)/binsize);j++){
        const id=i+128*j;
        let list=grid.get(id);
        if(!list)grid.set(id,list=[]);
        list.push(item);
      }
    }
  }
  let previousX=Infinity,previousZ=Infinity,tier=-1,count=0;
  const buffer=()=>Array.from({length:budget.at(-1)},()=>new Vector4());
  const bounds=buffer(),axes=buffer();
  function update(p,quality){
    if(tier===quality&&abs(p.x-previousX)+abs(p.z-previousZ)<1.1)return count;
    tier=quality;previousX=p.x;previousZ=p.z;
    const limit=budget[quality];
    count=0;
    if(!limit)return count;
    pool.length=0;
    for(const item of grid.get(cell(p.x,p.z))||empty){
      const q=item.lot,x=p.x-q.x,z=p.z-q.z;
      const u=max(0,abs(x*q.c-z*q.sn)-q.w/2),v=max(0,abs(x*q.sn+z*q.c)-q.l/2);
      const distance=hypot(u,v);
      if(distance>range)continue;
      item.rank=distance*item.weight;item.distance=distance;
      pool.push(item);
    }
    pool.sort((a,b)=>a.rank-b.rank);
    // Fade the outer candidates before the next one replaces them.
    const maxRank=pool[limit]?.rank??range*2;
    for(let i=0;i<min(pool.length,limit);i++){
      const {lot:q,rank,distance}=pool[i];
      const fade=min(1,(maxRank-rank)/14,(range-distance)/22);
      if(fade<=0)continue;
      bounds[count].set(q.x,q.z,q.w*.5,q.l*.5);
      axes[count++].set(q.c,-q.sn,q.h,fade);
    }
    return count;
  }
  return {bounds,axes,update};
}

export const reflectedBlockGLSL=`
  uniform vec4 windowBounds[${budget.at(-1)}],windowAxes[${budget.at(-1)}];
  uniform int windowCount;
  // Transform the reflected ray into each building's metre-scale frame.
  // Slab entry gives the actual side and the projected height of the hit.
  vec4 opposite(vec3 origin,vec3 ray,float d){
    float nearest=180.;
    vec4 address=vec4(0.);
    vec2 normal=vec2(0.);
    for(int i=0;i<${budget.at(-1)};i++){
      if(i>=windowCount)break;
      vec4 axis=windowAxes[i],box=windowBounds[i];
      vec2 delta=origin.xz-box.xy;
      vec2 tangent=axis.xy,depth=vec2(-axis.y,axis.x);
      vec2 local=vec2(dot(delta,tangent),dot(delta,depth));
      vec2 path=vec2(dot(ray.xz,tangent),dot(ray.xz,depth));
      vec2 reciprocal=(2.*step(vec2(0.),path)-1.)/max(abs(path),vec2(.00001));
      vec2 p=-local*reciprocal,span=box.zw*abs(reciprocal);
      vec2 front=p-span,back=p+span;
      float hit=max(front.x,front.y);
      float exitAt=min(back.x,back.y);
      float y=origin.y+ray.y*hit;
      if(hit<1.1||hit>=nearest||hit>=exitAt||y<0.||y>=axis.z)continue;
      bool side=front.x>front.y;
      vec2 at=local+path*hit;
      normal=side?-sign(path.x)*tangent:-sign(path.y)*depth;
      float rim=min(axis.z-y,(side?box.w-abs(at.y):box.z-abs(at.x)));
      float id=fract(abs(box.x*.01371+box.y*.739));
      address=vec4(side?at.y:at.x,y,id,axis.w*smoothstep(0.,.16+hit*.003,rim));
      nearest=hit;
    }
    if(nearest>=180.)return vec4(0.);
    // The reflected building uses its own floor pitch, facade axis and
    // lighting pattern. Distant bays blend out before they alias.
    float id=address.z;
    vec2 uv=address.xy/vec2(2.32+id,3.37+id*.62);
    vec2 unit=fract(uv),bay=floor(uv);
    vec2 edge=min(unit,1.-unit);
    float pane=smoothstep(.012,.084,edge.x)*smoothstep(.044,.17,edge.y);
    float soften=smoothstep(66.,202.,d+nearest);
    pane=mix(pane,.641,soften);
    vec2 room=hash2(vec2(floor(bay.x*.48)+id,bay.y));
    float light=smoothstep(.55,.71,room.x);
    vec3 stone=mix(vec3(.214,.22,.217),vec3(.14,.103,.082),id);
    float sun=max(0.,dot(normal,solarAxis.xz))*(1.-.87*overcast);
    vec3 face=mix(stone,vec3(.031,.055,.078)*(.62+room.y*.63),pane)*(.53+sun);
    vec3 lit=vec3(.006,.012,.02)+mix(vec3(.165,.201,.254),vec3(.294,.195,.102),room.y)*light*pane;
    #ifdef SUITE_INTERIORS
    // Detail only the building actually struck by the ray. Adjacent bays
    // share a wall, with the reflected window frame in front of the image.
    float span=d+nearest;
    if(roomDepth>.5&&span<136.&&pane>0.){
      vec2 tile=vec2(floor(3.999*room.y),floor(1.999*fract(room.x*8.51)));
      vec2 offset=vec2(.09+.82*fract(uv.x*.5),.89-.76*unit.y);
      float mip=clamp(log2(span*.38),2.45,4.45);
      vec3 photo=textureLod(floorPlan,vec2(0.,1.)+vec2(1.,-1.)*(tile+offset)*.25,mip).rgb;
      float aa=.012+span*.00086;
      float frame=1.-.78*roomBar(unit.x-.5,.014,aa);
      float bulb=roomBar(unit.y-.78,.028,aa)*roomBar(unit.x-.48,.19,aa);
      float detail=(1.-smoothstep(52.,136.,span))*pane;
      vec3 tint=mix(vec3(.76,.95,1.23),vec3(1.16,.88,.64),room.y);
      vec3 interior=(.018+light*.35)*tint*photo+(.004+light*.248)*bulb*tint;
      lit=mix(lit,vec3(.006,.011,.016)+interior*frame,detail);
      face=mix(face,face*(.72+frame*.15)+photo*frame*(.048+.053*sun),detail);
    }
    #endif
    vec3 reflected=mix(lit,face,day);
    reflected=mix(reflected,haze,.2*smoothstep(37.,164.,nearest));
    return vec4(reflected,address.w*(1.-smoothstep(118.,180.,nearest)));
  }
`;
