import * as T from 'three';

// Normalized crown coordinates provide a rounded diffuse response across
// intersecting foliage cards. Only the tips of the canopy move with gusts.
export function makeFoliage(tree,{day,clock,lightField,haze,wet}){
  return new T.ShaderMaterial({
    side:T.DoubleSide,uniforms:{tree:{value:tree},day,clock,lightField,haze,wet},
    vertexShader:`
      uniform float clock;
      attribute float present;
      varying vec2 st;
      varying vec3 wp;
      void main(){
        if(present<.5){gl_Position=vec4(3.,0.,0.,1.);return;}
        wp=position;
        float strength=smoothstep(.26,.92,uv.y);
        wp.x+=strength*(.049*sin(wp.z*.42+clock*1.45)+.018*sin(wp.x*1.11+clock*3.36));
        wp.z+=strength*.025*sin(clock*1.08+wp.y*.54+wp.x*.64);
        st=uv;
        gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
      }`,
    fragmentShader:`
      uniform sampler2D tree,lightField;
      uniform float day,wet;
      uniform vec3 haze;
      varying vec2 st;
      varying vec3 wp;
      void main(){
        vec4 albedo=texture2D(tree,st);
        if(albedo.a<.43)discard;
        vec2 uv=(wp.xz+vec2(2260.,1760.))/vec2(4860.,3330.);
        vec4 field=texture2D(lightField,vec2(uv.x,1.-uv.y));
        vec2 centered=vec2(fract(st.x*2.)-.5,st.y-.68);
        float edge=smoothstep(.05,.24,dot(centered,centered));
        float crown=smoothstep(.26,.46,st.y);
        vec3 sky=vec3(.073,.111,.198)*(.53+field.a)*(1.+edge*.76);
        vec3 bounce=field.rgb*field.rgb*(.28+.55*edge);
        vec3 leaf=mix(albedo.rgb*.71,albedo.rgb*vec3(.52,.7,.79)+vec3(.007,.008,.009),crown);
        vec3 c=leaf*(sky+bounce+day*vec3(1.45,1.3,.94))*(.55+.45*smoothstep(.04,1.,wp.y));
        float d=distance(wp,cameraPosition);
        // Distant crowns remain darker than the haze behind the skyline.
        float mist=1.-exp(-(.00149+.00094*wet)*d);
        gl_FragColor=vec4(mix(c,haze,mist),1.);
        #include <colorspace_fragment>
      }`
  });
}
