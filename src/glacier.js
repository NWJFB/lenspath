import { Reflector } from 'three/addons/objects/Reflector.js'

// A distant cyclorama, real planar reflections and a luminous gate in world space.
// Keep the three materials on the same clock so scrubbing and offline export agree.
const vertexShader = `
  varying vec3 world;
  void main(){
    vec4 p = modelMatrix * vec4(position,1.);
    world = p.xyz;
    gl_Position = projectionMatrix * viewMatrix * p;
  }
`
const noise = `
  float hash(vec2 p){
    vec3 p3=fract(p.xyx*vec3(.1031,.11369,.13787));
    p3+=dot(p3,p3.yzx+19.19);
    return fract((p3.x+p3.y)*p3.z);
  }
  float n(vec2 p){
    vec2 f=fract(p), i=floor(p);
    f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
  }
`
const sky = `
  varying vec3 world;
  uniform sampler2D mountains;
  uniform vec3 tint;
  void main(){
    vec3 v = normalize(world - cameraPosition);
    float a = atan(v.x,-v.z);
    float u = .5 + asin(sin(2.*a)) / 3.141593;
    float y = asin(v.y);
    vec3 col = texture2D(mountains,vec2(u, .13 + y*1.73)).rgb;
    col = mix(col,vec3(.054,.102,.118),smoothstep(.45,.74,y));
    col = mix(col,vec3(.083,.145,.148),1.-smoothstep(.0,.033,y));
    gl_FragColor = vec4(col*tint*.78,1.);
    #include <colorspace_fragment>
  }
`
const ring =
  noise +
  `
  varying vec3 world;
  uniform float clock;
  void main(){
    vec2 p = (world.xy-vec2(0.,5.75))/5.4;
    float r = length(p);
    vec2 s = p*11.;
    float m = n(s-vec2(clock*.4,clock))+.48*n(s*3.+clock)+.25*n(s*9.-clock*2.);
    float edge = abs(r-1.+(m-.84)*.006);
    float pulse = .93+.07*cos(clock*1.6)+.7*smoothstep(7.,10.,clock);
    float arc = .005/max(.003,edge+fwidth(r)*.25);
    float fire = exp(-edge*45./(.008 + pow(m,3.)))*.9;
    float flare = exp(-edge*5.)*(.5+m*.55);
    float haze = exp(-abs(p.y+1.)*5.)*exp(-p.x*p.x*.42)*(.4+m);
    vec3 glow = vec3(1.,.175,.018)*(arc*.61+fire*.39+flare*.19+haze*.35);
    glow += vec3(.98,.74,.36) * pow(min(1.,arc),2.);
    gl_FragColor = vec4(glow*pulse,1.);
  }
`

function lake(T, clock, tint) {
  const mirror = new Reflector(new T.PlaneGeometry(520, 520), {
    textureWidth: 1024,
    textureHeight: 640,
    multisample: 0,
    clipBias: 0.001,
    shader: {
      name: 'Glacial lake',
      uniforms: { ...Reflector.ReflectorShader.uniforms, clock, tint },
      vertexShader: `
        uniform mat4 textureMatrix;
        varying vec4 ref;
        varying vec3 world;
        void main(){
          world = (modelMatrix * vec4(position,1.)).xyz;
          ref = textureMatrix * vec4(position,1.);
          gl_Position = projectionMatrix * viewMatrix * vec4(world,1.);
        }
      `,
      fragmentShader:
        noise +
        `
        varying vec3 world;
        varying vec4 ref;
        uniform float clock;
        uniform sampler2D tDiffuse;
        uniform vec3 tint;
        void main() {
          vec2 p=world.xz*vec2(1.4,4.9);
          float t=clock*.43;
          float w=n(p+vec2(t*.6,t))+.56*n(p*3.7-vec2(t,t*1.6))+.24*n(p*9.5+t*2.);
          vec3 v=normalize(cameraPosition-world);
          float fres=pow(1.-max(0.,v.y),3.);
          float d=distance(world,cameraPosition);
          vec2 q=ref.xy/ref.w;
          q+=vec2(n(p*.64-t)-.5,w-.91)*vec2(.009,.055)*min(1.,13./d);
          vec3 c=texture2D(tDiffuse,q).rgb;
          c=mix(vec3(.008,.019,.023),c,.14+.53*fres)*(.82+.21*w);
          c+=vec3(.035,.063,.069)*smoothstep(1.19,1.46,w)*(1.-fres);
          c=mix(c,vec3(.083,.145,.148)*tint*.78,smoothstep(22.,140.,d));
          gl_FragColor=vec4(c,1.);
          #include <colorspace_fragment>
        }
      `,
    },
  })
  mirror.material.uniforms.clock = clock
  mirror.material.uniforms.tint = tint
  mirror.rotation.x = -Math.PI / 2
  mirror.position.y = -0.045
  return mirror
}

function flurries(T, clock) {
  // Keep particles in a bounded volume so they can pass in front of and behind the actor.
  const seeds = new Float32Array(1600 * 3)
  let seed = 8887
  for (let i = 0; i < seeds.length; i++) seeds[i] = (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5
  const geom = new T.BufferGeometry()
  geom.setAttribute('position', new T.BufferAttribute(seeds, 3))
  const flakes = new T.Points(
    geom,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { clock },
      vertexShader: `
      uniform float clock;
      varying float opacity;
      void main(){
        vec3 p=position;
        float r=fract(p.z*557.5);
        p.x=mod(p.x*26.+(1.+r)*clock*.58+sin(clock+p.z*7.)*.5,26.)-13.;
        p.y=mod(p.y*12.-clock*(r*.37+.25)+.12*sin(p.x+clock),12.)-1.;
        p.z=p.z*23.-3.;
        vec4 v=modelViewMatrix*vec4(p,1.);
        opacity=smoothstep(.2,2.5,-v.z)*(.17+.5*r);
        gl_Position=projectionMatrix*v;
        gl_PointSize=clamp((4.+13.*r)/max(.5,-v.z),1.,7.);
      }
    `,
      fragmentShader: `
      varying float opacity;
      void main(){
        gl_FragColor=vec4(.95,.98,1.,opacity*(1.-smoothstep(.0,.49,length(gl_PointCoord-.5))));
      }
    `,
    }),
  )
  flakes.frustumCulled = false
  return flakes
}

function shore(T) {
  const geometry = new T.IcosahedronGeometry(1, 11)
  const v = geometry.attributes.position
  for (let i = 0; i < v.count; i++) {
    const x = v.getX(i),
      y = v.getY(i),
      z = v.getZ(i)
    const r =
      0.94 + 0.15 * Math.sin(x * 5 + z * 6) * Math.sin(7 * y - 3 * z) + 0.055 * Math.cos(17 * z + 12 * y)
    v.setXYZ(i, x * r, Math.min(y * r, 0.82) + 0.051 * Math.sin(25 * x + 5 * z) * Math.sin(37 * z), z * r)
  }
  geometry.computeVertexNormals()
  const stones = new T.InstancedMesh(
    geometry,
    new T.MeshStandardMaterial({
      color: 0x172022,
      roughness: 0.684,
      metalness: 0.28,
    }),
    80,
  )
  const obj = new T.Object3D()
  let seed = 39
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < stones.count; i++) {
    const side = i % 2 ? 1 : -1
    const s = 0.065 + 0.68 * rand() ** 3
    if (!i) {
      obj.position.set(0, -0.11, 0)
      obj.scale.set(1.41, 0.142, 1.03)
    } else {
      obj.position.set(side * (0.53 + rand() * 6), -0.12 * s - 0.053, rand() * 4.8 - 1.4)
      obj.scale.set(s, s * (0.22 + rand() * 0.21), s * 0.69)
    }
    obj.rotation.y = rand() * 6
    obj.updateMatrix()
    stones.setMatrixAt(i, obj.matrix)
  }
  stones.receiveShadow = true
  return stones
}

export function createGlacier(scene, T, onLoad) {
  const clock = { value: 0 },
    tint = { value: new T.Color() }
  const texture = new T.TextureLoader().load(GALLERY.alpine, onLoad)
  texture.colorSpace = T.SRGBColorSpace
  const skybox = new T.Mesh(
    new T.SphereGeometry(320, 56, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { mountains: { value: texture }, tint },
      vertexShader,
      fragmentShader: sky,
    }),
  )
  skybox.renderOrder = -2
  const halo = new T.Mesh(
    new T.PlaneGeometry(42, 32),
    new T.ShaderMaterial({
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      side: T.DoubleSide,
      uniforms: { clock },
      vertexShader,
      fragmentShader: ring,
    }),
  )
  halo.position.set(0, 5.75, -26)
  const rim = new T.DirectionalLight(0xffbd85, 3.1)
  rim.position.set(-3, 3, -7)
  const fill = new T.HemisphereLight(0xbcdbe2, 0x435262, 1.25)
  const side = new T.DirectionalLight(0xffe6dc, 1.25)
  side.position.set(-6, 4, 2)
  scene.fog = new T.FogExp2(0x4c747c, 0.029)
  scene.add(skybox, halo, flurries(T, clock), lake(T, clock, tint), shore(T), fill, rim, side)
  return {
    setLight(light) {
      tint.value.setHex({ night: 0x768eaa, dusk: 0xffdbbb, day: 0xffffff }[light])
      fill.intensity = light === 'night' ? 0.66 : 1.5
      side.intensity = light === 'night' ? 0.68 : 1.8
    },
    update(t) {
      clock.value = t
    },
  }
}
