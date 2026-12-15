// The crossing. Metres, Y up. All random streams are seeded so a saved shot
// can be recreated without persisting an environment map or a mesh.
const { sin, cos, exp, abs, max, min, floor, PI, hypot } = Math
const TAU = 2 * PI
const saturate = (x) => min(1, max(0, x))
const mix = (a, b, t) => a + (b - a) * t

function randomStream(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}

// A tile of random values doubled as a packed texture for inexpensive
// turbulence. The per-octave grid always wraps at the tile boundary.
function createNoise(THREE) {
  const random = randomStream(519)
  const size = 256
  const data = new Uint8Array(size * size * 4)
  for (let i = 0; i < data.length; i += 4) {
    data[i] = random() * 256
    data[i + 2] = random() * 256
    data[i + 3] = 255
  }
  function sample(x, y, mask = 255) {
    const i = floor(x),
      j = floor(y)
    let a = x - i,
      b = y - j
    a *= a * (3 - 2 * a)
    b *= b * (3 - 2 * b)
    const p = (i & mask) * 4,
      q = ((i + 1) & mask) * 4
    const r = (j & mask) * 1024,
      s = ((j + 1) & mask) * 1024
    return mix(mix(data[p + r], data[q + r], a), mix(data[p + s], data[q + s], a), b) / 255
  }
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      let value = 0
      for (let k = 8; k <= size; k *= 2) {
        value += sample((i * k) / size, (j * k) / size, k - 1) * (8 / k) ** 0.68
      }
      data[(i + j * size) * 4 + 1] = min(255, value * 102)
    }
  }
  const texture = new THREE.DataTexture(data, size, size)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.generateMipmaps = texture.needsUpdate = true
  return { texture, sample }
}

// Shading palettes are authored in display RGB. Lighting controls for the
// explorer are specified separately in Three's linear-light units.
const looks = {
  dusk: {
    sun: [-0.52, 0.36, -0.78],
    light: [0xffc584, 4.2],
    sky: [0xb6d5ff, 0xf48e5c, 1.5],
    zenith: 0x0d293e,
    high: 0x397592,
    low: 0xffbf71,
    haze: 0xff944c,
    sand: 0xff9845,
    shade: 0x6a312c,
    stone: 0xdd6330,
    dark: 0x2e1e28,
    metal: 0x2e2730,
    silver: 0xffcb81,
    cloud: 0xffdda2,
  },
  day: {
    sun: [-0.6, 1.06, -0.52],
    light: [0xfff4da, 3.2],
    sky: [0xb8e5ff, 0xffba8f, 1.7],
    zenith: 0x134d76,
    high: 0x509dcc,
    low: 0xffebcf,
    haze: 0xf1bf9d,
    sand: 0xf3be7e,
    shade: 0x896050,
    stone: 0xda875a,
    dark: 0x613f40,
    metal: 0x344250,
    silver: 0xfff2d0,
    cloud: 0xffffff,
  },
  night: {
    sun: [0.45, 0.5, -0.76],
    light: [0x92cafa, 2.15],
    sky: [0x65a6ea, 0xe79782, 0.74],
    zenith: 0x020923,
    high: 0x0c224a,
    low: 0x7694ab,
    haze: 0x38537d,
    sand: 0x608ab3,
    shade: 0x182340,
    stone: 0x537ba6,
    dark: 0x0d152c,
    metal: 0x223451,
    silver: 0xbbdfff,
    cloud: 0x667fa6,
  },
}

const shared = /* glsl */ `
  uniform sampler2D noiseMap;
  uniform float night, day, seconds;
  uniform vec3 sun, zenith, high, low, haze, sand, shade, stone, dark,
               metal, silver, cloud;
  float turbulence(vec2 p) { return texture2D(noiseMap, p).g; }
  float grain(vec2 p) { return texture2D(noiseMap, p).r; }
  vec3 toSky(vec3 d) {
    float a = max(0., d.y);
    vec3 base = mix(low, high, 1. - exp(-a * 5.8));
    base = mix(base, zenith, smoothstep(.08, .65, a));
    return mix(base, haze, .35 * smoothstep(.0, .25, -d.y));
  }
  vec3 sunsetDir() { return normalize(vec3(.052, .061 + day * .48, -.99)); }
  vec3 sunlight(vec3 d) {
    float f = length(d - sunsetDir());
    return (1.-night) * vec3(1.,.64,.21) *
      (.34 * exp(-f*4.) + .77 * exp(-f*12.) + .9*exp(-f*52.));
  }
  // Return linear working color for Three's output conversion.
  vec4 finish(vec3 c) {
    return vec4(pow(clamp((c+.055)/1.055,0.,1.), vec3(2.4)), 1.);
  }
`

const skyShader = /* glsl */ `
  varying vec3 ray;
  void main() {
    vec3 d = normalize(ray);
    vec3 c = toSky(d);
    vec2 uv = d.xz / max(.008, d.y + 1.);
    vec2 stars = texture2D(noiseMap, uv * 2.).rb;
    // A desaturated, tidally striped world seen through the atmosphere.
    vec3 axis = normalize(vec3(-.081,.154,-1.));
    vec3 right = normalize(cross(axis, vec3(0.,1.,0.)));
    vec3 up = cross(right,axis);
    vec2 p = vec2(dot(d,right),dot(d,up)) / .104;
    float r = length(d-axis) / .104;
    c += night * smoothstep(.82, .98, stars.x) * stars.y * smoothstep(.0,.3,d.y) * step(1.,r);
    vec3 moon = vec3(1.,.87,.67);
    moon = mix(moon,vec3(.64,.85,1.),night+.7*day);
    c += moon * exp(-abs(r-1.)*19.) * .045;
    if (r < 1.01) {
      float z = sqrt(max(.0,1.-dot(p,p)));
      vec3 n = vec3(p,z);
      vec2 q = mat2(.94,-.34,.34,.94)*p;
      vec2 surface = q * (1.35-.35*z);
      float storm = turbulence(surface*.42);
      float stripe = turbulence(surface*vec2(.12,1.8)+.08*storm);
      float bands = .68 + .38*stripe + .15*storm + .10*turbulence(surface*2.3);
      float light = dot(n,normalize(vec3(-.86,.43,.32)));
      float limb = pow(1.-z,2.);
      float bright = smoothstep(-.13,.87,light);
      vec3 face = mix(c*(.77-.25*night), moon*bands, bright);
      face += limb * moon * (.12+.19*bright);
      c = mix(c,face,(1.-smoothstep(.992,1.004,r))*(.22+.71*smoothstep(.0,.24,d.y)+.18*night));
    }
    vec2 v = d.xz / max(.03,d.y+.14);
    v.x += seconds*.002;
    float wisps = turbulence(v * vec2(.15,.28));
    float cirrus = turbulence(v*vec2(.04,.18) + wisps*.045);
    float clouds = smoothstep(.49,.85,cirrus*.76+wisps*.24) * smoothstep(-.03,.11,d.y);
    c = mix(c, cloud, clouds * (.64+.22*day-.32*night));
    c += sunlight(d);
    float f = length(d-sunsetDir());
    c += (1.-night)*vec3(1.,.86,.46)*(1.-smoothstep(.015,.017,f));
    gl_FragColor = finish(c);
    #include <colorspace_fragment>
  }
`

const terrainVertex = /* glsl */ `
  #include <common>
  #ifdef GROUND
    #include <shadowmap_pars_vertex>
  #endif
  attribute vec2 detail;
  varying vec2 variation;
  varying vec3 world, face;
  void main() {
    vec4 worldPosition = modelMatrix*vec4(position,1.);
    world = worldPosition.xyz;
    face = mat3(modelMatrix)*normal;
    variation = detail;
    #ifdef GROUND
      vec3 transformedNormal = normalMatrix * normal;
      #include <shadowmap_vertex>
    #endif
    gl_Position = projectionMatrix*viewMatrix*worldPosition;
  }
`

const terrainShader = /* glsl */ `
  #include <common>
  #ifdef GROUND
    #include <packing>
    #include <lights_pars_begin>
    #include <shadowmap_pars_fragment>
    #include <shadowmask_pars_fragment>
    uniform sampler2D footprint;
    uniform vec4 actorFeet[4];
  #endif
  varying vec3 world, face;
  varying vec2 variation;

  float contact(vec2 a) { return exp(-dot(a,a)); }
  vec3 atmosphere(vec3 c, vec3 d, float dist) {
    float density = .013 * max(0., dist-7.);
    float mist = 1.-exp(-density * (1.32-.60*smoothstep(-2.,17.,world.y)));
    vec3 color = mix(haze,toSky(d),smoothstep(12.,178.,dist));
    color += sunlight(d)*1.18;
    #ifdef METAL
      mist *= .42;
    #endif
    return mix(c + sunlight(d)*.045,color,mist);
  }

  void main() {
    vec3 d = world-cameraPosition;
    float dist = length(d);
    d /= dist;
    vec3 n = normalize(face);
    vec2 p = world.xz;
    float ndl = dot(n,sun);
    vec3 c;
    #ifdef GROUND
      float base = turbulence(p*.057);
      float ripple = turbulence(p*.21);
      float edge = dot(p, vec2(14.,41.)) + 12.*base + 5.*ripple;
      float wave = sin(edge) + .3*sin(edge*2.);
      float dust = grain(p*.55);
      float sandGlint = smoothstep(.84,1.,dust);
      float waves = wave*(.5+ripple)*clamp(1.-fwidth(edge)*.4,0.,1.);
      float angle = smoothstep(-.07,.67,ndl + waves*.067 + dust*.06);
      // Intersect the solar ray with the plane of the gate, outside the
      // character's high-resolution shadow map.
      vec3 q = world-vec3(10.,2.86,-23.);
      vec3 axis = vec3(.284,.105,.953);
      float t = -dot(q,axis) / dot(sun,axis);
      float arc = length(q + t*sun);
      float eclipse = (1.-smoothstep(.55,.75+.025*abs(t),abs(arc-5.25))) * step(0.,t);
      vec2 uv = p / 52. + .5;
      vec3 occlusion = texture2D(footprint, uv).rgb;
      float local = dot(occlusion,vec3(1.-night-day,day,night));
      local *= 1.-smoothstep(23.,25.,max(abs(p.x),abs(p.y)));
      float hardShadow = getShadowMask() * (1.-eclipse*.77) * (1.-local*.94);
      c = mix(shade,sand,angle * hardShadow);
      float albedo = .81+.20*base+.13*ripple+.26*(dust-.5);
      c *= albedo*(.76 + .24*variation.x)*(1.-local*.24);
      c += silver * sandGlint * .26 * angle * hardShadow;
      for(int i=0; i<4; i++) {
        vec4 foot = actorFeet[i];
        if(foot.w <= 0.) continue;
        float a = cos(foot.z), b = sin(foot.z);
        vec2 q = mat2(a,b,-b,a)*(p-foot.xy)*(1.9/foot.w);
        c *= 1.-.62*contact((q-vec2(.145,.025))*vec2(9.,5.))
                -.62*contact((q+vec2(.18,.04))*vec2(9.,5.))
                -.22*contact(q*vec2(2.2,3.5));
      }
    #elif defined(ROCK)
      // Fracture lines cut across the bedding, with a slow tilt in the strata.
      vec2 uv = vec2(p.x+.65*p.y,world.y + .029*p.x + .017*p.y);
      float erosion = turbulence(uv*.21);
      uv.y += .064*erosion;
      float bed = turbulence(uv*vec2(.024,.55));
      float seam = turbulence(uv*vec2(.75,.06));
      float grit = grain(uv*.16);
      float key = smoothstep(-.19,.73,ndl+.42*(erosion-.5));
      c = mix(dark,stone,key);
      c = mix(c,sand,.35*key*smoothstep(.42,1.,n.y));
      c *= (.48+.49*bed+.25*erosion+.26*seam+.14*(grit-.5)) * variation.x;
      c *= .79+.21*smoothstep(.2,.45,seam);
    #else
      vec2 uv = vec2(p.x+.7*p.y,world.y-.25*p.y);
      float wear = turbulence(uv*.48) + grain(uv*.69)*.3;
      float specular = pow(max(0.,dot(reflect(-sun,n),-d)),12.);
      float rim = pow(max(0.,1.-abs(dot(n,d))),3.);
      c = metal * (.44+.45*max(.0,n.y)+.8*max(.0,ndl));
      c *= (.54+wear*.58) * variation.x;
      c += silver*(.35*max(.0,ndl) + specular*.74 + .18*rim);
      float current = .94 + .06*sin(seconds*2.7+world.y);
      c = mix(c,vec3(1.65,1.02,.55)*current,variation.y);
    #endif
    c = atmosphere(c,d,dist);
    gl_FragColor = finish(c);
    #include <colorspace_fragment>
  }
`

// Geometry in each material class is batched to keep the draw count constant.
function batch(THREE) {
  const positions = [],
    indices = [],
    detail = []
  function point(x, y, z, tint = 1, glow = 0) {
    detail.push(tint, glow)
    return positions.push(x, y, z) / 3 - 1
  }
  function quad(a, b, c, d) {
    indices.push(a, b, c, a, c, d)
  }
  function geometry() {
    const mesh = new THREE.BufferGeometry()
    mesh.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    mesh.setAttribute('detail', new THREE.Float32BufferAttribute(detail, 2))
    mesh.setIndex(indices)
    mesh.computeVertexNormals()
    return mesh
  }
  return { point, quad, geometry }
}

function elevation(x, z, sample) {
  const r = hypot(x, z)
  const basin = exp(-((x - 5) ** 2 / 196 + (z + 16) ** 2 / 81))
  const ridge = sin(0.49 * z + 0.09 * x + sin(x * 0.39) * 0.6)
  return (
    saturate((r - 0.48) * 0.31) *
    (-1.2 * basin +
      0.23 * ridge -
      0.21 +
      0.17 * sin(0.84 * x + 0.76 * z) +
      0.13 * sin(0.3 * x - 0.67 * z) +
      0.29 * (sample(x * 0.47, z * 0.47) - 0.5) +
      0.06 * (sample(x * 1.79, z * 1.79) - 0.5) +
      min(5, 0.05 * r) * (sample(x * 0.13, z * 0.13) - 0.5))
  )
}

function makeBasin(THREE, sample) {
  const { point, quad, geometry } = batch(THREE)
  const steps = 116
  // Nonuniform spacing keeps the contact plane detailed at close-up distances.
  function coord(i) {
    return i * (0.072 + 0.000077 * i * i)
  }
  for (let j = -steps; j <= steps; j++) {
    for (let i = -steps; i <= steps; i++) {
      const x = coord(i),
        z = coord(j)
      const id = point(x, elevation(x, z, sample), z, sample(0.25 * x, 0.25 * z))
      if (i > -steps && j > -steps) {
        const prev = id - 2 * steps - 1
        quad(prev - 1, id - 1, id, prev)
      }
    }
  }
  return geometry()
}

// Bake the small stone shadows into a single texture, one channel per look.
// This leaves the live shadow camera free to track the explorer at high detail.
function createFootprint(THREE) {
  const size = 1024,
    density = size / 52
  const bytes = new Uint8Array(size * size * 4)
  const directions = Object.values(looks).map(({ sun: [x, y, z] }) => [x / y, z / y])
  function stamp(x, z, scale, height) {
    const r = max(0.48, scale * density)
    const opacity = saturate(scale * density * 1.06)
    const u = (x + 26) * density,
      v = (z + 26) * density
    for (let channel = 0; channel < 3; channel++) {
      const [sx, sz] = directions[channel]
      const a = -sx * density * height,
        b = -sz * density * height
      const x1 = max(0, floor(u + min(0, a) - 1.6 * r)),
        x2 = min(size, u + max(0, a) + 1.6 * r)
      const y1 = max(0, floor(v + min(0, b) - 1.6 * r)),
        y2 = min(size, v + max(0, b) + 1.6 * r)
      for (let j = y1; j < y2; j++) {
        for (let i = x1; i < x2; i++) {
          const dx = i + 0.5 - u,
            dz = j + 0.5 - v
          const t = saturate((dx * a + dz * b) / (a * a + b * b + 0.01))
          const d = ((dx - t * a) ** 2 + (dz - t * b) ** 2) / (r * r)
          const alpha = saturate(1.51 - 1.04 * d) * (1 - 0.28 * t) * opacity
          const index = (j * size + i) * 4 + channel
          bytes[index] = max(bytes[index], floor(255 * alpha))
        }
      }
    }
  }
  function finish() {
    const texture = new THREE.DataTexture(bytes, size, size)
    texture.magFilter = THREE.LinearFilter
    texture.minFilter = THREE.LinearMipmapLinearFilter
    texture.generateMipmaps = texture.needsUpdate = true
    return texture
  }
  return { stamp, finish }
}

function makeRocks(THREE, sample, stamp) {
  const { point, quad, geometry } = batch(THREE)
  const random = randomStream(791)
  // Arid ridgelines with several layers of atmospheric perspective.
  for (const radius of [61, 112, 189]) {
    const steps = 832
    const row = steps + 1
    for (let j = 0; j <= 7; j++) {
      const v = j / 7
      for (let i = 0; i <= steps; i++) {
        const a = (TAU * i) / steps
        const x = sin(a) * radius,
          z = -cos(a) * radius
        const profile =
          sample(0.063 * x, 0.063 * z) * 0.55 +
          0.29 * sample(0.24 * x, 0.24 * z) +
          0.11 * sample(0.7 * x, 0.7 * z) +
          0.05 * sample(1.3 * x, 1.3 * z)
        const pass = 0.29 + 0.71 * saturate(abs(sin(a - 0.08)) * 2.35)
        const h = (profile * 0.22 + (radius - 60) * 0.00022 + 0.012) * radius * pass
        const scale = 0.69 + 0.32 * v + 0.08 * sample(0.36 * x + v * 3, 0.23 * z)
        const id = point(x * scale, mix(-5, h, v) + 0.31 * sin(i * 0.47 + v * 8), z * scale, 0.65 + 0.42 * v)
        if (j && i) quad(id - row - 1, id - row, id, id - 1)
      }
    }
  }
  // Hoodoos share columnar cracks across strata but recede independently.
  function mesa(x, z, rx, rz, h, phase) {
    stamp(x, z, min(rx, rz), h * 0.61)
    const steps = 39,
      levels = 20
    const row = steps + 1
    for (let j = 0; j <= levels; j++) {
      const v = j / levels
      const ledge = 1 - 0.38 * v + 0.36 * exp(-v * 9) + random() * 0.055
      const rim = j === levels ? 0.025 : j === levels - 1 ? 0.83 : 1
      const tint = (0.74 + random() * 0.27) * (0.76 + 0.28 * v)
      for (let i = 0; i <= steps; i++) {
        const a = (i * TAU) / steps
        const crack = sample(sin(a) * 5.3 + phase, cos(a) * 5.3 + v * 0.72)
        const erosion = sample(sin(a) * 1.9 + phase, cos(a) * 1.9 + v * 1.7)
        const r = rim * ledge * (0.67 + 0.49 * crack + 0.24 * erosion)
        const y = mix(-3, h, v) + (erosion - 0.55) * h * 0.16 + 0.11 * sin(3 * a)
        const id = point(x + rx * r * sin(a) + 0.5 * v, y, z + rz * r * cos(a), tint * (0.74 + 0.39 * crack))
        if (i && j) quad(id - row - 1, id - row, id, id - 1)
      }
    }
  }
  const outcrops = [
    [-17, -34, 4.4, 7, 8.9],
    [-12, -36, 2.7, 4, 5.2],
    [-10, -39, 1.6, 3.7, 4.6],
    [-7.6, -35, 1.1, 2.1, 3.8],
    [-6.9, -15, 2.0, 3.2, 2.3],
    [-10, -19, 3.7, 4, 4.7],
    [-14, -23, 4, 4.1, 6.4],
    [-5.4, -14, 1.5, 2, 1.0],
    [-16, 3, 4, 6, 7],
    [20, -19, 3.7, 7, 6],
    [22, -24, 4, 4.2, 9.1],
    [21, -34, 4.2, 5, 4.9],
    [16, -19, 2.2, 3, 2.2],
    [11, -11, 1.8, 2, 1.4],
    [12.2, -8, 1.9, 2, 2.5],
    [15, 0, 3.2, 8, 5.3],
    [14, 10, 3.4, 4.2, 3.4],
    [-15, 21, 6, 7, 7.4],
    [-11, 28, 4.1, 6, 6.2],
    [8, 32, 5.2, 8, 8],
    [5, 31, 2, 3, 6.7],
    [1.6, 30, 1.4, 2.7, 3.7],
    [-27, 33, 8, 7, 13],
    [28, 28, 6, 4.5, 11],
    [-35, -14, 7, 11, 10],
  ]
  outcrops.forEach((rock, i) => mesa(...rock, i * 15))

  function boulder(x, z, scale) {
    const base = elevation(x, z, sample) - scale * 0.21
    const offset = random() * TAU
    const tint = 0.49 + 0.64 * random()
    const squash = random() * 0.56 + 0.3
    stamp(x, z, scale * 0.8, scale * squash * 0.87)
    const sides = scale > 0.17 ? 8 : 5
    for (let j = 0; j < 3; j++) {
      const r = [1, 0.83, 0.025][j] * scale
      let first
      for (let i = 0; i < sides; i++) {
        const a = (TAU * i) / sides + offset + 0.24 * j
        const y = base + scale * squash * (j * 0.58 + random() * 0.31)
        const id = point(
          x + sin(a) * r * (0.78 + 0.44 * random()),
          y,
          z + cos(a) * r * 0.7,
          tint * (0.53 + 0.31 * j),
        )
        if (!i) first = id
        if (j) {
          const prev = i ? id - 1 : first + sides - 1
          quad(prev - sides, id - sides, id, prev)
        }
      }
    }
  }
  for (let i = 0; i < 1250; i++) {
    const a = TAU * random()
    const r = 0.55 + random() ** 1.5 * 28
    const x = r * sin(a),
      z = r * cos(a)
    const size = (0.02 + min(0.57, r * 0.052) * random() ** 3.6) * (sample(x, z) + 0.25)
    boulder(x, z, size)
    if (i % 2 === 0) {
      for (let j = 0; j < 3; j++) boulder(x + random() * 0.7, z + random() * 0.7, size * 0.3)
    }
  }
  return geometry()
}

// Broken crossing. Each piece uses a bevelled, swept section with flat ends.
function makeCrossing(THREE) {
  const { point, quad, geometry } = batch(THREE)
  const random = randomStream(317)
  function segment(a, b, r1, r2, depth, width, tint, glow = 0) {
    const bevel = min(0.046, (r2 - r1) * 0.24, width * 0.2)
    const near = depth + 0.5 * width,
      far = depth - 0.5 * width
    const profile = [
      [r1, near - bevel],
      [r1 + bevel, near],
      [r2 - bevel, near],
      [r2, near - bevel],
      [r2, far + bevel],
      [r2 - bevel, far],
      [r1 + bevel, far],
      [r1, far + bevel],
    ]
    const count = Math.ceil((b - a) / 0.047)
    function vertex(angle, i) {
      const [radius, z] = profile[i]
      return point(cos(angle) * radius, sin(angle) * radius, z, tint, glow)
    }
    for (let i = 0; i < profile.length; i++) {
      const next = (i + 1) % profile.length
      for (let j = 0; j <= count; j++) {
        const angle = mix(a, b, j / count)
        vertex(angle, i)
        const id = vertex(angle, next)
        if (j) quad(id - 3, id - 2, id, id - 1)
      }
    }
    for (const angle of [a, b]) {
      const start = vertex(angle, 0)
      for (let i = 1; i < 8; i++) vertex(angle, i)
      for (let i = 0; i < 3; i++) {
        if (angle === a) quad(start + i, start + 7 - i, start + 6 - i, start + i + 1)
        else quad(start + i, start + i + 1, start + 6 - i, start + 7 - i)
      }
    }
  }
  const step = TAU / 64
  for (let i = -16; i < 48; i++) {
    const a = i * step,
      b = a + step
    if (i >= 8 && i <= 10) continue
    const broken = i === 7 || i === 11 || i === 25
    const tint = 0.48 + random() * 0.68
    segment(a, b, 4.84, 5.53, 0, 1.13, tint * 0.49)
    segment(a + 0.001, b - 0.001, 4.76, 4.85, 0.41, 0.22, 0.7, i % 4 === 0 ? 0.58 : 0.94)
    segment(a + 0.001, b - 0.001, 4.77, 4.85, -0.43, 0.09, 0.7, i % 6 === 0 ? 0.12 : 0.86)
    segment(a + 0.002, b - 0.002, 4.81, 4.86, 0, 0.52, 0.55)
    segment(a + 0.004, b - 0.003, 5.54, 5.67, 0, 1.17, tint)
    if (broken) continue
    segment(a + 0.001, b - 0.001, 4.95, 5.54, 0.604, 0.11, tint)
    segment(a, b, 5.5, 5.54, 0.67, 0.038, 0.8, i % 7 < 5 ? 0.8 : 0)
    segment(a + 0.003, b - 0.004, 4.89, 4.96, 0.61, 0.13, tint + 0.12)
    if (i % 4 === 0) {
      segment(a + 0.013, b - 0.01, 5.05, 5.89, 0, 1.58, tint + 0.04)
      segment(a + 0.024, b - 0.019, 5.14, 5.69, 0.82, 0.095, 0.32)
      segment(a + 0.046, b - 0.042, 5.18, 5.45, 0.87, 0.022, 0.88, 0.9)
    } else {
      segment(a + 0.009, a + 0.022, 5.02, 5.71, 0.26, 0.97, tint * 0.72)
      segment(b - 0.023, b - 0.014, 5.13, 5.63, 0.31, 0.8, tint * 0.64)
      segment(a + 0.031, b - 0.032, 5.19, 5.37, 0.67, 0.058, tint * 0.84)
    }
  }
  for (let i = 0; i < 27; i++) {
    const edge = i % 2 === 0
    const a = step * (edge ? 8 : 11)
    const length = 0.003 + random() ** 2 * 0.13
    const r = 4.84 + random() * 0.8
    segment(
      edge ? a : a - length,
      edge ? a + length : a,
      r,
      r + 0.03,
      random() - 0.5,
      0.08,
      0.87,
      i % 7 === 0 ? 0.84 : 0,
    )
  }
  const crossing = geometry()
  crossing.rotateX(-0.105)
  crossing.rotateY(0.29)
  crossing.translate(10, 2.86, -23)
  return crossing
}

export function createLandscape(scene, THREE) {
  const { texture, sample } = createNoise(THREE)
  const uniforms = {
    actorFeet: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 0, 0)) },
    noiseMap: { value: texture },
    seconds: { value: 0 },
    night: { value: 0 },
    day: { value: 0 },
    sun: { value: new THREE.Vector3() },
  }
  const palette = Object.keys(looks.dusk).filter((k) => typeof looks.dusk[k] === 'number')
  for (const key of palette) uniforms[key] = { value: new THREE.Color() }
  const keyLight = new THREE.DirectionalLight()
  keyLight.castShadow = true
  Object.assign(keyLight.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 0.2, far: 44 })
  keyLight.shadow.camera.updateProjectionMatrix()
  keyLight.shadow.mapSize.set(1024, 1024)
  keyLight.shadow.normalBias = 0.015
  keyLight.shadow.bias = -0.00012
  const bounce = new THREE.HemisphereLight()
  scene.add(keyLight, bounce)

  // Sky follows the eye. Force it to the far plane without tying the radius
  // of the cube to the camera clipping distance.
  const sky = new THREE.Mesh(
    new THREE.BoxGeometry(2, 2, 2),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: /* glsl */ `
      varying vec3 ray;
      void main() {
        ray = position;
        gl_Position = (projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;
      }
    `,
      fragmentShader: shared + skyShader,
      side: THREE.BackSide,
      depthWrite: false,
    }),
  )
  sky.frustumCulled = false
  sky.renderOrder = 100
  scene.add(sky)

  function surface(name, geometry) {
    const ground = name === 'GROUND'
    const material = new THREE.ShaderMaterial({
      uniforms: ground ? { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...uniforms } : uniforms,
      defines: { [name]: 1 },
      vertexShader: terrainVertex,
      fragmentShader: shared + terrainShader,
      lights: ground,
    })
    const mesh = new THREE.Mesh(geometry, material)
    mesh.receiveShadow = ground
    scene.add(mesh)
  }
  const footprint = createFootprint(THREE)
  const rocks = makeRocks(THREE, sample, footprint.stamp)
  uniforms.footprint = { value: footprint.finish() }
  surface('GROUND', makeBasin(THREE, sample))
  surface('ROCK', rocks)
  surface('METAL', makeCrossing(THREE))

  function setLight(mode) {
    const look = looks[mode] || looks.dusk
    for (const k of palette) uniforms[k].value.setHex(look[k], THREE.LinearSRGBColorSpace)
    uniforms.night.value = Number(mode === 'night')
    uniforms.day.value = Number(mode === 'day')
    uniforms.sun.value.fromArray(look.sun).normalize()
    keyLight.position.copy(uniforms.sun.value).multiplyScalar(18)
    keyLight.color.setHex(look.light[0])
    keyLight.intensity = look.light[1]
    bounce.color.setHex(look.sky[0])
    bounce.groundColor.setHex(look.sky[1])
    bounce.intensity = look.sky[2]
  }
  setLight('dusk')
  return {
    setLight,
    contacts(actors) {
      uniforms.actorFeet.value.forEach((v, i) => {
        const actor = actors[i]
        if (actor) v.set(actor.x, actor.z, (actor.yaw * Math.PI) / 180, actor.height)
        else v.w = 0
      })
    },
    update(t) {
      uniforms.seconds.value = t
    },
  }
}
