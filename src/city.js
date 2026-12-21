import { Reflector } from 'three/addons/objects/Reflector.js'

// The city runs on the project clock. No particles, traffic or lamps integrate frame deltas.
export function createCity(scene, THREE) {
  let seed = 335
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const root = new THREE.Group()
  scene.add(root)
  const noise = new THREE.DataTexture(
    Uint8Array.from({ length: 256 * 256 * 4 }, () => rand() * 256),
    256,
    256,
  )
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping
  noise.magFilter = THREE.LinearFilter
  noise.minFilter = THREE.LinearMipmapLinearFilter
  noise.generateMipmaps = true
  noise.needsUpdate = true
  const shared = {
    clock: { value: 0 },
    day: { value: 0 },
    dusk: { value: 0 },
    grit: { value: noise },
  }
  const common = `
    uniform float clock,day,dusk;
    uniform sampler2D grit;
    vec3 haze(vec3 dir){
      float h = max(0.,dir.y);
      float glow = exp(-5.8*length(vec2(dir.x-.058,h-.018)));
      vec3 blue = mix(vec3(.125,.24,.285),vec3(.027,.056,.093),smoothstep(.0,.38,h));
      blue += vec3(.42,.5,.47)*glow;
      blue += vec3(.23,.14,.08)*exp(-6.*length(vec2(dir.z+.06,h)));
      vec3 gold = mix(vec3(1.,.51,.35),vec3(.18,.14,.34),smoothstep(.0,.45,h)) + glow*vec3(.28,.27,.13);
      vec3 sky = mix(blue,gold,dusk);
      return mix(sky,mix(vec3(.9,.95,1.),vec3(.24,.49,.69),smoothstep(.0,.58,h)),day);
    }
    float hash(vec2 p){
      vec3 v = fract(p.xyx*vec3(.1031,.103,.0973));
      v += dot(v,v.yzx+33.33);
      return fract((v.x+v.y)*v.z);
    }
  `
  const output = `
    gl_FragColor = vec4(pow(max(c,vec3(0.)),vec3(2.2)),1.);
    #include <colorspace_fragment>
  }`
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(320, 32, 24),
    new THREE.ShaderMaterial({
      uniforms: shared,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `
      varying vec3 dir;
      void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
      fragmentShader:
        common +
        `
      varying vec3 dir;
      void main(){
        vec3 d=normalize(dir);
        vec2 p = d.xz/(abs(d.y)+.075)*.048;
        float cloud = texture2D(grit,p*.14+clock*.00006).r + .5*texture2D(grit,p*.33).r + .25*texture2D(grit,p*.7).r;
        vec3 c=haze(d) * (1.+.34*(cloud-.875));
    ` +
        output,
    }),
  )
  root.add(sky)

  // One mesh spans the entire skyline. Local face coordinates are in metres.
  const pos = [],
    uv = [],
    surface = [],
    indices = [],
    flight = []
  let route = [0, 0]
  function quad(a, b, c, d, kind, shade, key) {
    const i = pos.length / 3
    pos.push(...a, ...b, ...c, ...d)
    const w = Math.hypot(b[0] - a[0], b[2] - a[2]),
      h = Math.hypot(d[1] - a[1], d[2] - a[2])
    uv.push(0, 0, w, 0, w, h, 0, h)
    for (let k = 0; k < 4; k++) {
      surface.push(kind, shade, key)
      flight.push(...route)
    }
    indices.push(i, i + 1, i + 2, i + 2, i + 3, i)
  }
  function box(x, y, z, w, h, d, kind = 0) {
    const l = x - w / 2,
      r = x + w / 2,
      f = z + d / 2,
      b = z - d / 2,
      t = y + h / 2,
      u = y - h / 2,
      k = rand() * 400
    quad([l, u, f], [r, u, f], [r, t, f], [l, t, f], kind, 0.8, k)
    quad([r, u, b], [l, u, b], [l, t, b], [r, t, b], kind, 1, k)
    quad([r, u, f], [r, u, b], [r, t, b], [r, t, f], kind, 0.48, k)
    quad([l, u, b], [l, u, f], [l, t, f], [l, t, b], kind, 1.14, k)
    quad([l, t, b], [r, t, b], [r, t, f], [l, t, f], kind === 1 ? 0 : kind, 1.55, k)
    quad([l, u, b], [r, u, b], [r, u, f], [l, u, f], kind === 1 ? 0 : kind, 0.37, k)
  }
  const bulbs = []
  const glow = (x, y, z, size, kind, speed = 0) => bulbs.push({ x, y, z, size, kind, speed })
  for (const [distance, count] of [
    [28, 21],
    [47, 39],
    [76, 63],
    [115, 84],
    [170, 105],
  ]) {
    for (let i = 0; i < count; i++) {
      const a = ((i + rand() * 0.58) * 2 * Math.PI) / count
      const x = Math.sin(a) * (distance + rand() * 6),
        z = -Math.cos(a) * (distance + rand() * 6)
      const w = 3 + rand() * 5.5,
        d = 4 + rand() * 3
      const front = z < 0 && x / -z > -0.22 && x / -z < 0.6
      const h = (front ? -0.055 + rand() * 0.16 : -0.05 + rand() * 0.37) * distance + (distance > 80 ? 3 : 0)
      box(x, (h - 38) / 2, z, w, h + 38, d, 1)
      box(x, h, z, w + 0.15, 0.18, d + 0.15)
      box(x - w * 0.1, h + 0.36, z, w * 0.54, 0.72, d * 0.69, 1)
      if (rand() < 0.54) {
        box(x, h + 1.5, z, 0.095, 3, 0.095)
        glow(x, h + 3, z, 1.8, 2)
      }
      if (rand() < 0.62) {
        const kind = rand() < 0.7 ? 3 : 2
        box(x, h - 0.36, z, w + 0.07, 0.065, d + 0.07, kind)
        box(x + w * 0.43, h - 3, z, 0.09, 5, d + 0.09, kind)
      }
      if (distance < 60) {
        for (let k = 0; k < 4; k++) box(x + (k - 1.5) * w * 0.245, h - 9, z, 0.075, 18, d + 0.18)
      }
    }
  }
  // Air traffic control spire. Concentric decks share a tapered service core.
  function tower(x, z) {
    function drum(y, r, h, kind = 0, r2 = r) {
      const p = (i, t, s) => [x + s * Math.sin((i * Math.PI) / 24), t, z + s * Math.cos((i * Math.PI) / 24)]
      for (let i = 0; i < 48; i++) {
        quad(
          p(i, y, r),
          p(i + 1, y, r),
          p(i + 1, y + h, r2),
          p(i, y + h, r2),
          kind,
          0.78 + 0.47 * Math.cos((i * Math.PI) / 24 + 0.65),
          i + 0.41,
        )
      }
    }
    drum(-30, 3.5, 46, 1, 1.1)
    drum(6, 2.4, 4, 0, 4.5)
    for (let i = 0; i < 4; i++) {
      const y = 9 + i * 1.07,
        r = 4.1 - i * 0.39
      drum(y, r, 0.74, 1, r + 0.4)
      drum(y + 0.73, r + 0.48, 0.23)
      drum(y + 0.96, r + 0.48, 0.11, i === 1 ? 3 : 2)
    }
    drum(13.28, 3.35, 0.68, 0, 1.24)
    drum(14, 1.25, 1.6, 1)
    drum(15.6, 1.25, 0.08, 0, 0.01)
    for (let i = 0; i < 24; i++) {
      const a = (i * Math.PI) / 12
      box(x + Math.sin(a) * 2.5, 0.3, z + Math.cos(a) * 2.5, 0.13, 16, 0.13, i % 4 ? 0 : 3)
      if (i % 2 === 0) {
        const brace = (h, r, s) => [x + Math.sin(a + s) * r, h, z + Math.cos(a + s) * r]
        quad(
          brace(5, 2.5, 0),
          brace(5, 2.5, 0.057),
          brace(9.9, 4.57, 0.057),
          brace(9.9, 4.57, 0),
          0,
          0.28,
          i + 0.37,
        )
      }
      if (i % 3 === 0) glow(x + Math.sin(a) * 4.86, 10, z + Math.cos(a) * 4.86, 4.6, 2)
    }
    for (const [dx, h] of [
      [-1, 16.9],
      [0, 18.75],
      [0.75, 16.2],
    ]) {
      box(x + dx, (h + 13) / 2, z, 0.155, h - 13, 0.155)
      glow(x + dx, h + 0.045, z + 0.12, 3.6, 2)
    }
    for (let i = 0; i < 5; i++) drum(14.2 + i * 0.49, 1.6 - i * 0.22, 0.12, i === 1 ? 2 : 0)
  }
  tower(17, -65)
  tower(-42, 39)
  const signs = []
  function blade(x, z, label, color, angle = 0) {
    const panel = document.createElement('canvas')
    panel.width = 256
    panel.height = 1024
    const g = panel.getContext('2d')
    g.fillStyle = '#0a1522'
    g.fillRect(0, 0, 256, 1024)
    g.shadowColor = color
    g.shadowBlur = 12
    g.fillStyle = color
    g.strokeStyle = color
    g.lineWidth = 3
    g.textAlign = 'center'
    g.fillRect(26, 36, 4, 952)
    g.fillRect(226, 36, 4, 952)
    g.font = '500 23px sans-serif'
    g.fillText('P O R T   0 7', 128, 102)
    g.font = '500 138px serif'
    Array.from(label).forEach((ch, j) => g.fillText(ch, 128, 272 + j * 202))
    g.shadowBlur = 0
    for (let i = 0; i < 9; i++) g.fillRect(77 + i * 12, 935, 6, 12)
    const map = new THREE.CanvasTexture(panel)
    map.colorSpace = THREE.SRGBColorSpace
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.2, 4.8),
      new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide }),
    )
    mesh.position.set(x, 3.4, z)
    mesh.rotation.y = angle
    signs.push(mesh)
    root.add(mesh)
    const dx = Math.sin(angle),
      dz = Math.cos(angle)
    box(x - dx * 0.28, 3.4, z - dz * 0.28, Math.abs(dz) * 1.2 + 0.08, 5.04, Math.abs(dx) * 1.2 + 0.08)
    box(x - dx * 0.35, -2.3, z - dz * 0.35, 0.4, 5, 0.4)
    for (let j = 0; j < 4; j++)
      glow(x + dx * 0.07, 1.7 + j * 1.12, z + dz * 0.07, 2.55, color === '#ff945d' ? 2 : 3)
  }
  blade(-9.64, -12.33, '星港旅社', '#ff945d')
  blade(9.65, -13.6, '云海电台', '#9acec9')
  blade(15, 4.7, '云海电台', '#ff945d', -Math.PI / 2)
  blade(-15, 1, '星港旅社', '#9acec9', Math.PI / 2)
  blade(4.7, 15, '夜航专线', '#ff945d', Math.PI)
  box(-10.2, -5, -16, 7.4, 26, 5.5, 1)
  for (let i = 0; i < 8; i++) {
    box(-10.2, 0.99 * i - 1, -16, 7.8, 0.095, 6.18)
    box(-9.64, 0.99 * i - 1, -12.94, 1.21, 0.08, 0.77)
  }
  // Concrete parapet, aviation lamps and recessed ventilation.
  for (let side = 0; side < 4; side++) {
    const turn = (side * Math.PI) / 2,
      s = Math.round(Math.sin(turn)),
      c = Math.round(Math.cos(turn))
    function rail(x, y, z, w, h, d, m) {
      box(x * c + z * s, y, z * c - x * s, Math.abs(w * c + d * s), h, Math.abs(d * c + w * s), m)
    }
    rail(0, -0.19, -12, 24, 0.65, 0.34)
    for (const h of [0.38, 0.71]) rail(0, h, -12, 24, 0.032, 0.032)
    for (let i = -12; i <= 12; i += 1.5) {
      rail(i, 0.4, -12, 0.042, 0.68, 0.042)
      if (i % 3 === 0) {
        rail(i, 0.192, -11.95, 0.45, 0.115, 0.24)
        rail(i, 0.232, -11.81, 0.33, 0.04, 0.055, Math.abs(i) === 6 ? 2 : 4)
        glow(i * c - 11.76 * s, 0.235, -11.76 * c - i * s, 1.26, Math.abs(i) === 6 ? 2 : 4)
      }
    }
    for (const i of [-8.4, 8.5]) {
      rail(i, 0.305, -10.14, 2.23, 0.61, 1.85)
      rail(i, 0.621, -10.14, 2.29, 0.045, 1.95)
      for (let j = 0; j < 10; j++) rail(i, 0.19 + 0.04 * j, -9.2, 1.94, 0.017, 0.09)
      rail(i, 0.125, -9.2, 1.96, 0.033, 0.04, 3)
      for (let j = 0; j < 4; j++) {
        rail(i - 0.94 + 0.63 * j, 0.365, -9.14, 0.032, 0.454, 0.045)
      }
    }
  }
  // Electric shuttles share the building draw call. Each route wraps beyond the city centre.
  for (const [x, y, z, speed] of [
    [-5, 4.78, -21, 2.5],
    [9, 3.5, -25, -3.4],
    [-8, 3.4, 23, 3.1],
    [17, 5.8, 26, -3],
  ]) {
    route = [x, speed]
    const dir = Math.sign(speed)
    box(x, y, z, 2.57, 0.21, 0.57)
    box(x + 0.24 * dir, y + 0.14, z, 1.52, 0.125, 0.46)
    box(x + 1.34 * dir, y - 0.024, z, 0.31, 0.125, 0.36)
    box(x - 0.76 * dir, y - 0.09, z, 0.58, 0.22, 0.78)
    box(x + 1.495 * dir, y - 0.026, z, 0.025, 0.055, 0.345, 4)
    for (const dz of [-0.32, 0.32]) {
      box(x - 0.98 * dir, y - 0.046, z + dz, 0.67, 0.16, 0.15)
      box(x - 1.34 * dir, y - 0.046, z + dz, 0.054, 0.11, 0.13, 3)
      box(x - 0.93 * dir, y + 0.073, z + dz, 0.074, 0.07, 0.095, 2)
    }
    for (let j = -2; j < 5; j++) box(x + dir * 0.22 * j, y + 0.127, z, 0.148, 0.065, 0.489, 4)
    glow(x + 1.53 * dir, y, z, 0.88, 4, speed)
    glow(x - 1.4 * dir, y, z, 1.64, 3, speed)
  }
  route = [0, 0]
  function buffer(attributes, index) {
    const geo = new THREE.BufferGeometry()
    for (const [name, [values, size]] of Object.entries(attributes)) {
      geo.setAttribute(name, new THREE.Float32BufferAttribute(values, size))
    }
    if (index) geo.setIndex(index)
    return geo
  }
  const blocks = buffer(
    { position: [pos, 3], uv: [uv, 2], surface: [surface, 3], flight: [flight, 2] },
    indices,
  )
  root.add(
    new THREE.Mesh(
      blocks,
      new THREE.ShaderMaterial({
        uniforms: shared,
        side: THREE.DoubleSide,
        vertexShader: `
      attribute vec3 surface;
      attribute vec2 flight;
      uniform float clock;
      flat varying vec3 info;
      varying vec3 p;
      varying vec2 m;
      void main(){
        info=surface; p=position; m=uv;
        if(abs(flight.y)>.01)p.x+=mod(flight.x+38.+clock*flight.y,76.)-38.-flight.x;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
        fragmentShader:
          common +
          `
      flat varying vec3 info;
      varying vec3 p;
      varying vec2 m;
      void main(){
        vec3 v=p-cameraPosition;
        float d=length(v);
        vec3 c=mix(mix(vec3(.052,.083,.107),vec3(.19,.16,.21),dusk),vec3(.37,.45,.51),day);
        vec2 streak = texture2D(grit,m*vec2(.08,.004)).rg;
        c*=info.y*(.67+.44*fract(info.z)+.25*streak.r);
        c+=vec3(.04,.07,.077)*streak.g*pow(max(0.,-v.z/d),4.);
        if(info.x>.5 && info.x<1.5){
          vec2 grid=m*vec2(2.+fract(info.z)*2.8,1.2);
          vec2 id=floor(grid)+info.z;
          vec2 f=abs(fract(grid)-.5);
          vec2 blur=max(fwidth(grid),vec2(.045));
          float row=hash(vec2(floor(id.y),floor(info.z)));
          vec2 edges=smoothstep(vec2(.0),blur,vec2(.42,.18+.13*row)-f);
          float lamp=hash(floor(id*8.));
          vec3 tint=mix(vec3(.52,.7,.72),vec3(1.,.77,.49),step(.55,hash(vec2(floor(info.z),floor(id.y*.056)))));
          float light=step(.82-.36*row,lamp)*lamp*lamp*(.16+.73*row);
          float pane=edges.x*edges.y;
          float shade=.71+.29*smoothstep(.01,.07,f.x);
          c*=.71+.29*smoothstep(.38,.5,f.y);
          c+=tint*light*(1.-.86*day)*(.82*pane*shade+.1*(1.-f.y)) + day*.085*pane;
        }else if(info.x>1.5){
          c=(info.x<2.5?vec3(.96,.49,.235):info.x<3.5?vec3(.33,.69,.71):vec3(1.18,.84,.55))*(1.-.53*day);
        }
        // A ragged bank of vapour separates the roof, the middle towers and the skyline.
        float mist=texture2D(grit,p.xz*.0012+vec2(.00031*clock,p.y*.0008)).r;
        float depth=max(0.,d-9.);
        float fog=1.-exp(-depth*(.011+.009*mist+.015*exp(-abs(p.y)*.28))*(1.-.4*day-.4*dusk));
        c=mix(c,haze(normalize(v)),fog);
    ` +
          output,
      }),
    ),
  )

  // A sprite atlas is unnecessary. Billboard cores, halos and transit streaks are analytic.
  for (let i = 0; i < 52; i++) {
    glow(
      rand() * 76 - 38,
      rand() * 8 + 0.7,
      (rand() > 0.5 ? 1 : -1) * (17 + rand() * 31),
      0.42 + rand() * 0.7,
      i % 2 === 0 ? 2 : 3,
      (i % 2 ? 1 : -1) * (3 + rand() * 4),
    )
  }
  const points = [],
    attributes = [],
    local = [],
    faces = []
  for (const { x, y, z, size, kind, speed } of bulbs) {
    const k = points.length / 3
    for (let i = 0; i < 4; i++) {
      points.push(x, y, z)
      attributes.push(size, kind, speed)
    }
    local.push(-1, -1, 1, -1, 1, 1, -1, 1)
    faces.push(k, k + 1, k + 2, k + 2, k + 3, k)
  }
  const lamps = buffer({ position: [points, 3], settings: [attributes, 3], uv: [local, 2] }, faces)
  const lights = new THREE.Mesh(
    lamps,
    new THREE.ShaderMaterial({
      uniforms: shared,
      depthWrite: false,
      transparent: true,
      blending: THREE.AdditiveBlending,
      vertexShader: `
      attribute vec3 settings;
      uniform float clock;
      varying vec2 st;
      varying vec3 tint;
      varying float amp,travel;
      void main(){
        vec3 p=position;
        st=uv;
        travel=step(.1,abs(settings.z));
        if(travel>.5)p.x=mod(p.x+38.+clock*settings.z,76.)-38.;
        vec4 v=modelViewMatrix*vec4(p,1.);
        float phase=clock*3.+p.x*2.;
        amp=exp(-.012*length(v.xyz)) * (settings.y==2.&&travel<.5&&p.y>6.? .65+.35*sin(phase) : 1.);
        tint=settings.y<2.5?vec3(.81,.24,.083):settings.y<3.5?vec3(.075,.32,.4):vec3(1.,.58,.26);
        v.xy+=st*settings.x*vec2(1.,1.-.66*travel);
        gl_Position=projectionMatrix*v;
      }`,
      fragmentShader: `
      uniform float day;
      varying vec2 st;
      varying vec3 tint;
      varying float amp,travel;
      void main(){
        float r=length(st);
        float bloom=exp(-5.*r)*.22*(1.-smoothstep(.45,1.,r));
        float core=exp(-r*(70.-56.*travel));
        float line=exp(-abs(st.y)*90.-3.*abs(st.x))*.25*(1.-smoothstep(.6,1.,r));
        gl_FragColor=vec4(amp*(tint*(bloom+line+core)+core*.62),.55-.4*day);
        #include <colorspace_fragment>
      }`,
    }),
  )
  lights.frustumCulled = false
  root.add(lights)
  const rainPos = [],
    streak = []
  for (let i = 0; i < 5000; i++) {
    const x = rand() * 36 - 18,
      y = rand() * 15,
      z = rand() * 36 - 18,
      k = rand()
    rainPos.push(x, y, z, x, y, z)
    streak.push(0, k, 1, k)
  }
  const rain = new THREE.LineSegments(
    buffer({ position: [rainPos, 3], uv: [streak, 2] }),
    new THREE.ShaderMaterial({
      uniforms: shared,
      depthWrite: false,
      transparent: true,
      blending: THREE.AdditiveBlending,
      vertexShader: `
      uniform float clock;
      varying float opacity;
      void main(){
        vec3 p=position;
        p.y=mod(p.y-clock*(6.+uv.y*4.),15.)+(.1+.2*uv.y)*uv.x;
        p.x+=p.y*.18;
        float depth=length(cameraPosition-p);
        opacity=(1.-uv.x)*(.032+uv.y*.093)*smoothstep(.8,3.,depth)*(1.-smoothstep(10.,22.,depth))*smoothstep(0.,.2,p.y);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
      fragmentShader: `
      varying float opacity;
      void main(){gl_FragColor=vec4(.62,.75,.79,opacity);}
    `,
    }),
  )
  root.add(rain)
  // Live planar reflection sees actors and user meshes. Height noise breaks up the wet surface.
  const contactPoints = Array.from({ length: 4 }, () => new THREE.Vector3(999, 999, 1))
  const floor = new Reflector(new THREE.PlaneGeometry(24.3, 24.3), {
    textureWidth: 512,
    textureHeight: 384,
    multisample: 0,
    clipBias: 0.0002,
    shader: {
      name: 'LenspathRoof',
      uniforms: Reflector.ReflectorShader.uniforms,
      vertexShader: `
        uniform mat4 textureMatrix;
        varying vec4 mirror;
        varying vec3 world;
        void main(){
          mirror=textureMatrix*vec4(position,1.);
          world=(modelMatrix*vec4(position,1.)).xyz;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:
        common +
        `
        uniform sampler2D tDiffuse;
        uniform vec3 actors[4];
        varying vec4 mirror;
        varying vec3 world;
        float rainRing(vec2 p){
          vec2 u=fract(p)-.5;
          vec2 b=floor(p);
          float t=fract(clock*1.86+hash(b));
          u+=.6*(vec2(hash(b+11.),hash(b+19.))-.5);
          return exp(-abs(length(u)-.19*t)*95.)*(1.-t)*step(.6,hash(b+2.));
        }
        void main(){
          vec2 p=world.xz;
          vec2 q=mirror.xy/mirror.w;
          vec3 view=normalize(cameraPosition-world);
          float fres=pow(1.-abs(view.y),3.);
          vec3 rough=texture2D(grit,p*.79).xyz-.5;
          vec3 mid=texture2D(grit,p*.092).xyz-.5;
          vec3 patchy=texture2D(grit,p*.011).xyz-.5;
          float water=smoothstep(-.22,.19,.07+patchy.r+.22*mid.r+.1*rough.r);
          float ring=rainRing(p*1.65)*water*(1.-day);
          float grain=.42*rough.x+.16*mid.x+.19*patchy.x;
          vec2 slab=abs(fract((p+vec2(.7,.4))/vec2(2.45,1.57))-.5);
          float seam=smoothstep(.49,.499,max(slab.x,slab.y));
          float dist=length(p-vec2(.6,0.));
          float paint=(1.-smoothstep(.036,.05,abs(dist-3.34)))*step(.06,abs(sin(atan(p.x-.6,p.y)*2.)));
          paint+=step(abs(abs(p.x-.6)-3.83),.08)*step(.28,fract(p.y*.7));
          // Drainage channels and faded chevron paint at the outer edge of the landing pad.
          vec2 strip=abs(p-vec2(.6,0.));
          float axial=max(strip.x,strip.y);
          float along=min(strip.x,strip.y);
          float footprint=clamp(fwidth(along),.002,.06);
          float slots=smoothstep(-footprint,footprint,abs(fract(along*14.)-.5)*.0714-.014);
          float grate=1.-smoothstep(.118,.148,abs(axial-4.34));
          paint+=step(abs(axial-4.56),.032)*step(.38,fract((along-axial)*2.45));
          vec3 c=mix(vec3(.044,.067,.081),vec3(.34,.39,.42),day);
          c+=vec3(.13,.055,.042)*dusk;
          c+=paint*vec3(.22,.178,.095)*smoothstep(-.1,.13,grain);
          c*=1.+grain-.36*seam;
          c=mix(c,c*(.15+.63*slots),grate);
          vec2 delta=(rough.xy*.011+mid.xy*.009+patchy.xy*.002+ring*.03)*vec2(.58,1.75);
          q+=delta*(1.-.76*water)*(.55+.45*fres);
          float blur=.0014+(.015-.012*water)*(.45+.55*fres);
          vec2 shift=vec2(.28,1.)*blur;
          vec3 refl=texture2D(tDiffuse,q).rgb*.36;
          refl+=texture2D(tDiffuse,q+shift).rgb*.22+texture2D(tDiffuse,q-shift).rgb*.22;
          refl+=texture2D(tDiffuse,q-2.*shift).rgb*.1+texture2D(tDiffuse,q+2.*shift).rgb*.1;
          float brightness=(.19+.36*water+.45*fres)*(1.-.3*seam)*(1.-grate*(.95-.47*slots));
          c=c*(1.-.45*water)+pow(max(vec3(0.),refl),vec3(.4545))*brightness*(1.+.12*rough.g)+ring*.18;
          for(int i=0;i<4;i++){
            vec2 anchor=(p-actors[i].xy)/actors[i].z;
            c*=1.-.75*exp(-dot(anchor,anchor)*5.);
          }
      ` +
        output,
    },
  })
  // Some mobile WebGL2 devices cannot render to floating-point textures.
  // Choose their supported color attachment before the first mirror pass.
  const renderMirror = floor.onBeforeRender
  floor.onBeforeRender = function (renderer, ...args) {
    if (
      !renderer.extensions.has('EXT_color_buffer_float') &&
      !renderer.extensions.has('EXT_color_buffer_half_float')
    ) {
      this.getRenderTarget().texture.type = THREE.UnsignedByteType
    }
    renderMirror.call(this, renderer, ...args)
  }
  floor.rotation.x = -Math.PI / 2
  floor.renderOrder = -1
  Object.assign(floor.material.uniforms, shared, { actors: { value: contactPoints } })
  root.add(floor)
  const fill = new THREE.HemisphereLight(0x9fc8f9, 0x342d3f, 1)
  const key = new THREE.DirectionalLight(0x69eaff, 4)
  const edge = new THREE.DirectionalLight(0xffac7d, 3)
  const back = new THREE.DirectionalLight(0xf4faff, 1)
  root.add(fill, key, edge, back)
  key.position.set(3, 4, -7)
  edge.position.set(-5, 1.5, -5)
  back.position.set(-1, 2, 5)
  function setLight(mode) {
    const day = mode === 'day',
      dusk = mode === 'dusk'
    shared.day.value = Number(day)
    shared.dusk.value = Number(dusk)
    fill.color.setHex(day ? 0xecfdff : dusk ? 0xefcae9 : 0x99b3c0)
    fill.intensity = day ? 1.65 : dusk ? 0.95 : 0.77
    key.color.setHex(day ? 0xfff4d6 : dusk ? 0xffb272 : 0xa5e2e7)
    key.intensity = day ? 2.3 : dusk ? 3.3 : 4.06
    edge.intensity = day ? 0.2 : dusk ? 1.15 : 1.66
    back.intensity = day ? 0.75 : dusk ? 0.56 : 0.75
    for (const sign of signs) sign.material.color.setScalar(day ? 0.45 : dusk ? 0.69 : 0.66)
    rain.visible = !day
  }
  setLight('night')
  return {
    setLight,
    update(t) {
      shared.clock.value = t
    },
    contacts(actors) {
      contactPoints.forEach((v, i) => {
        const a = actors[i]
        if (a) v.set(a.x, a.z, Math.max(0.12, (a.height || 1.85) / 1.85))
        else v.set(999, 999, 1)
      })
    },
    dispose() {
      scene.remove(root)
      floor.dispose()
      noise.dispose()
      for (const sign of signs) sign.material.map.dispose()
      root.traverse((mesh) => {
        mesh.geometry?.dispose()
        if (mesh !== floor) mesh.material?.dispose()
      })
    },
  }
}
