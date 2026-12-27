// Limit simulated exposure to about 7 ms. Weight is a fraction of the
// previous camera displacement. Never accumulate previous color or depth.
export function shutterWeight(previous,car,eye,fov,dt){
  const old=previous.car,view=previous.view;
  previous.car=car;
  const field=previous.fov;
  previous.fov=fov;
  const distance2=(eye[12]-view[12])**2+(eye[13]-view[13])**2+(eye[14]-view[14])**2;
  const forward=eye[8]*view[8]+eye[9]*view[9]+eye[10]*view[10];
  view.set(eye);
  if(!car||old!==car||!(dt>0&&dt<=.055)||Math.abs(fov-field)>2||
     distance2>6.25||forward<.975||car.collision?.age<.33)return 0;
  const speed=Math.hypot(car.speed,car.slip||0);
  const ramp=Math.min(1,Math.max(0,(speed-8)/14));
  return ramp*ramp*(3-2*ramp)*Math.min(.65,1/(146*dt));
}

export const shutterGLSL=`
  uniform mat4 previousFromEye;
  uniform float shutter;
  uniform vec4 subject;
  vec3 expose(vec3 rgb,vec3 p){
    if(-p.z<1.35||-p.z>72.)return rgb;
    // The player's car moves with the camera. Exclude its whole swept
    // silhouette, including the mirrors and bonnet in the closer views.
    vec2 d=(mat3(eye)*p+eye[3].xyz).xz-subject.xy;
    vec2 local=abs(vec2(dot(d,vec2(subject.w,-subject.z)),dot(d,subject.zw)));
    if(local.x<1.34&&local.y<2.95)return rgb;
    vec4 previous=previousFromEye*vec4(p,1.);
    if(previous.w<=.1)return rgb;
    vec2 delta=tex-.5-.5*previous.xy/previous.w;
    float amount=smoothstep(.07,.45,length(tex-.5))*(1.-smoothstep(30.,72.,-p.z));
    vec2 span=delta/pixel*(shutter*amount);
    float width=length(span);
    if(width<.66)return rgb;
    // Center the exposure on the current sample. Discard taps on other
    // surfaces so a passing post cannot drag across the paintwork.
    vec2 stepUV=span*min(1.,min(10.,.0056/pixel.x)/width)*pixel;
    vec3 sum=rgb;
    float total=1.;
    for(int i=0;i<4;i++){
      vec2 at=tex+stepUV*(float(i%2)*2.-1.)*(i<2?.21:.435);
      float weight=1.-smoothstep(.007,.043,abs(linearZ(at)+p.z)/(-p.z));
      sum+=texture2D(src,at).rgb*weight;
      total+=weight;
    }
    return mix(rgb,sum/total,smoothstep(.66,1.53,width));
  }`;
