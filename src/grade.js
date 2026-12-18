import * as T from 'three'

// Linear scene pass, depth-aware lens blur and a display-referred grade.
// Only allocate buffers for styled shots. All exports use the same path.
export function makeFinishingPass(renderer) {
  const target = new T.WebGLRenderTarget(1, 1, {
    depthBuffer: true,
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
    colorSpace: T.SRGBColorSpace,
  })
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const uniforms = {
    picture: { value: target.texture },
    depthMap: { value: target.depthTexture },
    optical: { value: new T.Vector4() },
    tone: { value: new T.Vector4() },
    finish: { value: new T.Vector4() },
    lens: { value: new T.Vector4() },
    clock: { value: 0 },
  }
  const material = new T.ShaderMaterial({
    depthWrite: false,
    depthTest: false,
    uniforms,
    vertexShader: `varying vec2 vUv;
 void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `varying vec2 vUv;
 uniform sampler2D picture,depthMap;
 uniform vec4 optical,tone,finish,lens;
 uniform float clock;
 float distanceAt(vec2 uv){
  float d=texture2D(depthMap,uv).r;
  return optical.z*optical.w/(optical.w-d*(optical.w-optical.z));
 }
 float hash(vec2 p){
   vec3 h=fract(vec3(p.xyx)*.1031);h+=dot(h,h.yzx+33.33);
   return fract((h.x+h.y)*h.z);
 }
 void main(){
   vec3 rgb=texture2D(picture,vUv).rgb;
   vec2 st=vUv-.5;
   if(lens.y>0.){
    float z=distanceAt(vUv);
    float focal=max(.2,lens.x*(1.+lens.z*st.y*2.));
    float coc=clamp(abs(1.-focal/z)*1.9-.055,0.,1.);
    float radius=coc*lens.y*min(optical.x,optical.y)*.018;
    if(radius>.35){
     float w=1.;
     for(int i=0;i<25;i++){
       float a=float(i)*2.39996323;
       vec2 uv=vUv+vec2(sin(a),cos(a))*sqrt((float(i)+.5)/25.)*radius/optical.xy;
       float dz=distanceAt(uv);
       float k=dz<z*.82?.08:1.;
       rgb+=texture2D(picture,uv).rgb*k;
       w+=k;
     }
     rgb/=w;
    }
   }
   rgb*=exp2(tone.x*1.65);
   rgb*=vec3(1.+tone.w*.43,1.+tone.w*.04,1.-tone.w*.44);
   vec3 c=sRGBTransferOETF(vec4(max(rgb,vec3(0.)),1.)).rgb;
   float gray=dot(c,vec3(.2126,.7152,.0722));
   c=mix(vec3(gray),c,1.+tone.z);
   c=(c-.45)*(1.+tone.y)+.45;
   c+=finish.x*mix(vec3(-.12,.031,.082),vec3(.13,.022,-.105),smoothstep(.21,.83,gray));
   c+=finish.y*max(0.,1.-gray)*.55;
   c*=1.-finish.z*smoothstep(.09,.55,dot(st,st))*.93;
   c+=finish.w*(hash(gl_FragCoord.xy+clock)-.5)*.19;
   gl_FragColor=vec4(clamp(c,0.,1.),1.);
 }`,
  })
  const plane = new T.Mesh(new T.PlaneGeometry(2, 2), material)
  plane.frustumCulled = false
  scene.add(plane)
  return (main, view, p, g, t, w, h) => {
    target.setSize(w, h)
    const f = (k) => (g[k] || 0) / 100
    uniforms.optical.value.set(w, h, view.near, view.far)
    uniforms.tone.value.set(f('exposure'), f('contrast'), f('saturation'), f('warmth'))
    uniforms.finish.value.set(f('split'), f('lift'), f('vignette'), f('grain'))
    uniforms.clock.value = Math.floor(t * 24 + 0.0001)
    uniforms.lens.value.set(
      view.position.distanceTo(new T.Vector3(...p.target)) * 2 ** (f('focus') * 1.8),
      f('blur'),
      f('plane'),
      0,
    )
    renderer.setRenderTarget(target)
    try {
      renderer.render(main, view)
    } finally {
      renderer.setRenderTarget(null)
    }
    renderer.render(scene, camera)
  }
}
