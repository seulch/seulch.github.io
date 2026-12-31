// A single optional wall sheet for the whole district. Until it decodes,
// the facade uses the original elevations. Loading it never gates play.
export function loadSuites(uniforms,makeTexture,ImageType=Image){
  const image=new ImageType();
  image.decoding='async';
  image.onload=()=>{
    if(image.naturalWidth!==1536||image.naturalHeight!==1024)return;
    const t=makeTexture(image,true);
    t.name='Upper floor interiors';
    uniforms.floorPlan.value=t;
    uniforms.roomDepth.value=1;
  };
  image.src=new URL('./art/suites.webp',import.meta.url).href;
}

// World metres, measured from the top left corner of a tenant's front
// wall. +X follows the building, +Y points down, +Z into the room.
// One box spans several windows. The same point is visible through the
// next opening as the player moves past a mullion.
export const suiteGLSL=`
  #define SUITE_INTERIORS
  uniform sampler2D floorPlan;
  uniform float roomDepth;
  float roomBar(float delta,float halfWidth,float aa){
    return 1.-smoothstep(halfWidth-aa,halfWidth+aa,abs(delta));
  }
  float roomRect(vec2 delta,vec2 extent,float aa){
    vec2 edge=abs(delta)-extent;
    return 1.-smoothstep(-aa,aa,max(edge.x,edge.y));
  }
  vec3 insideSuite(vec2 start,vec2 bounds,vec3 ray,float pixel,
                   vec2 tenant,float storey,float commercial,
                   vec3 tone,float open){
    float depth=mix(2.86,3.55,commercial)+1.72*tenant.x;
    // Crossing a face exactly head on must not produce a zero denominator.
    vec2 edges=mix(start,bounds-start,step(vec2(0.),ray.xy));
    vec2 travel=edges/max(abs(ray.xy),vec2(.0001));
    float rear=depth/max(.0001,ray.z);
    float stopAt=min(min(travel.x,travel.y),rear);
    vec3 hit=vec3(start,0.)+stopAt*ray;
    float grazing=max(.09,ray.z);
    float aa=clamp(pixel*.67,.007,.13);
    vec3 paint=mix(vec3(.36,.377,.405),vec3(.48,.428,.36),tenant.y);
    float light=0.;
    vec3 colour;
    if(stopAt>=rear){
      // Four kinds of homes, four studios above shops, eight office walls.
      float column=floor(tenant.x*3.999);
      float row=commercial<.5?3.:storey<4.&&tenant.y>.53?2.:step(.5,fract(tenant.y*3.51));
      vec2 uv=hit.xy/bounds;
      if(tenant.y<.5)uv.x=1.-uv.x;
      float repeatX=max(1.,floor(.5+bounds.x/5.2));
      uv.x=1.-abs(1.-mod(uv.x*repeatX,2.));
      float mip=clamp(log2(75.*pixel/grazing),0.,4.7);
      vec2 texel=exp2(mip)*vec2(1./384.,1./256.);
      vec2 st=clamp(uv,texel,1.-texel);
      st=mix(vec2(.044,.126),vec2(.956,.975),st);
      vec3 photo=textureLod(floorPlan,vec2(0.,1.)+vec2(1.,-1.)*(vec2(column,row)+st)*.25,mip).rgb;
      vec3 white=mix(vec3(1.08,1.16,1.33),vec3(1.14,1.02,.91),step(2.5,row));
      colour=photo*white*(.76+.44*uv.y);
      colour+=photo*photo*.65;
    }else if(travel.y<travel.x){
      if(ray.y<0.){
        // The strips live in the plane of the ceiling. Their apparent length
        // changes with the eye angle and their pitch stays fixed in metres.
        float pitch=mix(1.98,2.37,commercial);
        vec2 offset=hit.xz-vec2(.5*bounds.x,1.15+.28*tenant.y);
        vec2 unit=fract(offset/pitch+.5)-.5;
        vec2 q=unit*pitch;
        float blur=clamp(aa/max(.18,-ray.y),.011,.32);
        float cut=roomRect(q,vec2(.596,.161),blur);
        float spot=roomBar(length(q),.115,blur);
        float panel=step(.34,tenant.y)*commercial;
        vec2 grid=abs(fract((offset+vec2(.0,.294))/(pitch*.25)+.5)-.5);
        float seam=roomBar(min(grid.x,grid.y),.009,aa);
        float grille=roomRect(q-vec2(.02,.66),vec2(.31,.112),blur)*commercial*step(.37,tenant.x);
        colour=paint*(.88+.28*exp(-2.56*dot(q,q))-.24*seam-.52*grille);
        light=mix(spot,cut,panel)*(1.82+1.32*tenant.y)+.27*exp(-6.*dot(q,q));
      }else{
        colour=vec3(.078,.067,.053)*(.74+.17*tenant.x);
      }
    }else{
      // Painted side wall with a wood skirting board and recessed panel.
      vec2 p=vec2(hit.z/depth,hit.y/bounds.y);
      float frame=roomRect(p-vec2(.614,.45),vec2(.187,.194),aa*.27);
      float art=roomRect(p-vec2(.614,.45),vec2(.167,.17),aa*.28);
      float shade=.31+.36*smoothstep(0.,.36,p.x)+.29*(1.-p.y);
      shade*=.86+.14*cos((.5*hit.z-tenant.y)*5.4);
      colour=paint*(shade-.31*frame)-.024*frame+art*vec3(.045,.055,.072);
      colour*=1.-.64*step(.94,p.y);
    }
    float gap=min(min(hit.z,depth-hit.z),min(hit.x,bounds.x-hit.x));
    float edge=clamp(min(hit.y,bounds.y-hit.y),0.,.44);
    // Occlusion along the two edges not containing the intersection.
    float edgeFade=stopAt>=rear?min(edge,min(hit.x,bounds.x-hit.x)):travel.y<travel.x?gap:min(edge,min(hit.z,depth-hit.z));
    colour*=.39+.61*smoothstep(-.03,.67,edgeFade);
    // Drop in illuminance at the window head and away from the fixtures.
    colour*=.74+.23*smoothstep(.0,.91,hit.z);
    float spill=exp(-.48*hit.z);
    vec3 result=colour*vec3(.60,.74,1.)*(.012+.205*day)*(.37+spill);
    result+=tone*(colour*(.418+.409*tenant.x)+light)*open*(1.-.81*day);
    // Second depth plane for the dark silhouettes of monitors and a
    // continuous desk. Only near-facing rays can reach the furniture.
    float plane=(.86+.83*tenant.x)/grazing;
    if(plane<stopAt&&commercial>.5&&tenant.x>.22&&(storey>=4.||tenant.y<=.53)){
      vec2 office=start+ray.xy*plane;
      float x=mod(office.x+.43,1.61)-.805,y=bounds.y-office.y;
      float desk=roomBar(y-.78,.048,aa);
      float monitor=roomRect(vec2(x,y-1.165),vec2(.307,.192),aa);
      float stand=roomRect(vec2(x,y-.932),vec2(.04,.147),aa);
      float mask=max(monitor,max(stand,desk))*(1.-smoothstep(.058,.126,pixel));
      result=mix(result,vec3(.009,.013,.018)*(.14+open+.55*day),mask);
    }
    return result;
  }
`;
