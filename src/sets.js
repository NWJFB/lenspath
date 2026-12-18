import { Reflector } from 'three/addons/objects/Reflector.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

// Interiors are built once in metres. The sky, reflections and actors all see
// the same project clock, including when the editor scrubs backwards.
const TAU = 2 * Math.PI
const { cos, sin } = Math
const MATTE = 0,
  OAK = 1,
  METAL = 2,
  LAMP = 3,
  CLOTH = 4,
  LEAF = 5

function makeNoise(T) {
  let state = 1007
  const rand = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296
  const pixels = Uint8Array.from({ length: 256 * 256 * 4 }, () => rand() * 256)
  const texture = new T.DataTexture(pixels, 256, 256)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.magFilter = T.LinearFilter
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.generateMipmaps = texture.needsUpdate = true
  return { texture, rand }
}

// Batch repeated architecture into one indexed mesh, including sloped beams,
// lathed sections, foliage and upholstered pieces. Pigments are display RGB.
function joinery(T) {
  const pos = [],
    normal = [],
    pigment = [],
    indices = []
  const mat = new T.Matrix4(),
    nm = new T.Matrix3(),
    v = new T.Vector3()
  const up = new T.Vector3(0, 1, 0)
  const cube = new T.BoxGeometry(),
    ball = new T.SphereGeometry(1, 22, 14)
  const cylinder = new T.CylinderGeometry(1, 1, 1, 16)
  function piece(geo, at, scale, color, kind = MATTE, rotation = [0, 0, 0]) {
    const base = pos.length / 3
    const spin = rotation.isQuaternion ? rotation : new T.Quaternion().setFromEuler(new T.Euler(...rotation))
    mat.compose(new T.Vector3(...at), spin, new T.Vector3(...scale))
    nm.getNormalMatrix(mat)
    const attr = geo.attributes
    const r = (color >> 16) / 255,
      g = ((color >> 8) & 255) / 255,
      b = (color & 255) / 255
    for (let i = 0; i < attr.position.count; i++) {
      v.fromBufferAttribute(attr.position, i).applyMatrix4(mat)
      pos.push(v.x, v.y, v.z)
      v.fromBufferAttribute(attr.normal, i).applyNormalMatrix(nm)
      normal.push(v.x, v.y, v.z)
      pigment.push(r, g, b, kind)
    }
    const count = geo.index ? geo.index.count : attr.position.count
    for (let i = 0; i < count; i++) indices.push(base + (geo.index ? geo.index.getX(i) : i))
  }
  function box(at, size, color, kind, rotation, bevel = 0) {
    if (!bevel) piece(cube, at, size, color, kind, rotation)
    else piece(new RoundedBoxGeometry(...size, 2, bevel), at, [1, 1, 1], color, kind, rotation)
  }
  function oval(at, radius, color, kind, rotation) {
    piece(ball, at, radius, color, kind, rotation)
  }
  function rod(a, b, r, color, kind, end = r) {
    const start = new T.Vector3(...a)
    const axis = new T.Vector3(...b).sub(start)
    const at = start.addScaledVector(axis, 0.5).toArray()
    const size = [r, axis.length(), r]
    const shape = r === end ? cylinder : new T.CylinderGeometry(end / r, 1, 1, 8)
    piece(shape, at, size, color, kind, new T.Quaternion().setFromUnitVectors(up, axis.normalize()))
  }
  function finish() {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    geo.setAttribute('normal', new T.Float32BufferAttribute(normal, 3))
    geo.setAttribute('pigment', new T.Float32BufferAttribute(pigment, 4))
    geo.setIndex(indices)
    return geo
  }
  return { box, oval, rod, piece, finish }
}

const shared = /* glsl */ `
  uniform sampler2D grain;
  uniform float day, dusk, clock;
  #define night (1.-day-dusk)
  float noise2(vec2 p){return texture2D(grain,p).r;}
  float field(vec2 p) {
    return noise2(p)*.55+noise2(p*2.13)*.26+noise2(p*4.33)*.13+noise2(p*8.8)*.06;
  }
  float hash(vec2 p) {
    vec3 q = fract(p.xyx*vec3(.1031,.103,.0973));
    q += dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  vec3 tint(vec3 daylight, vec3 evening, vec3 moon) {
    return day*daylight+dusk*evening+night*moon;
  }
  float gaussian(vec2 p) { return exp(-dot(p,p)); }
  float wood(vec2 uv){
    float b = field(uv*vec2(.014,.052));
    float g = uv.y+.031*b+.11*noise2(uv*.002);
    return .65+.35*b+.19*noise2(vec2(uv.x*.045, g*.92))
               +.12*noise2(uv*.68)+.034*sin(194.*g+4.*b);
  }
  vec3 keyColor(){return tint(vec3(1.,.97,.86),vec3(1.08,.68,.36),vec3(.34,.57,.86));}
  vec3 stripColor(){return tint(vec3(.63,.90,1.),vec3(1.,.54,.27),vec3(.11,.72,1.));}
`

const output = /* glsl */ `
    gl_FragColor = vec4(pow(max(c,vec3(0.)),vec3(2.2)),1.);
    #include <colorspace_fragment>
  }
`

const villaSky = /* glsl */ `
    vec3 sun = normalize(vec3(.263,.085+day*.145,-1.));
    float r = distance(d,sun);
    float h = smoothstep(-.045,.42,d.y);
    vec3 horizon = tint(vec3(.94,.97,1.),vec3(1.,.69,.46),vec3(.22,.34,.52));
    vec3 c = mix(horizon,tint(vec3(.22,.61,.87),vec3(.38,.41,.65),vec3(.01,.03,.14)),pow(h,.6));
    vec2 cloud = d.xz/(.23+max(.0,d.y));
    float w = field(cloud*vec2(.04,.067)+clock*.00017);
    float haze = field(cloud*vec2(.013,.09)+w*.013);
    c = mix(c,horizon*1.21,smoothstep(.48,.79,.48*w+.52*haze)*.65);
    c += keyColor()*(.26*exp(-r*4.)+.65*exp(-r*17.));
    c += (1.-smoothstep(.018,.019,r))*vec3(1.26,1.34,1.7);
    // Two independent coastlines at different atmospheric depths.
    float az = atan(d.x,-d.z);
    for(int i=0;i<2;i++){
      float fi=float(i);
      float coast = field(vec2(az*.065,.42+fi*.29));
      float peak = (.022+.127*abs(sin(az*4.+.22)))*coast*(1.28-.45*fi);
      peak += .019*sin(az*19.+fi*2.9)-.022;
      float base = -.018+.009*(1.-fi);
      vec3 ridge = tint(vec3(.16,.39,.51),vec3(.41,.28,.35),vec3(.04,.09,.18));
      ridge = mix(ridge,horizon,.46-.28*fi+.19*exp(-18.*max(.0,d.y)));
      ridge += keyColor()*.32*exp(-r*5.);
      if(d.y<peak && d.y>base) c=mix(c,ridge,smoothstep(.0,.003,peak-d.y));
    }
    if(d.y<-.009){
      float depth = abs(d.y+.009);
      vec2 sea = d.xz / max(.002,-d.y);
      float line = field(sea*vec2(.016,.072)+clock*.0019);
      float chop = noise2(sea*vec2(.035,.38)-clock*.005);
      float glint = max(.0,1.-abs(d.x-sun.x+(.5-line)*.14)*7.);
      vec3 water = tint(vec3(.08,.49,.61),vec3(.29,.37,.49),vec3(.025,.082,.17));
      vec3 wave = mix(water,horizon,.75*exp(-depth*13.));
      wave += (line*.52+chop*.18-.33)*(.89-.54*night);
      wave += keyColor()*glint*glint*(.31+1.88*smoothstep(.45,.65,.54*chop+.46*line));
      c=mix(c,wave,smoothstep(.009,.014,-d.y));
    }
`

const orbitalSky = /* glsl */ `
    // A remote limb at each end of the gallery. The terminator and the
    // atmospheric scattering use the same normal as the ocean and clouds.
    vec2 u = d.xy/(1.+abs(d.z));
    float dust = field(u*.081+.003*field(u*.42));
    vec3 fog = tint(vec3(.14,.32,.65),vec3(.41,.17,.17),vec3(.16,.22,.58));
    vec3 c = vec3(.006,.01,.039)+fog*pow(dust,3.8);
    vec2 grid=u*154.;
    vec2 cell=floor(grid);
    vec2 center=.18+.64*vec2(hash(cell+18.),hash(cell+73.));
    float mag=hash(cell+23.);
    float star=length(fract(grid)-center);
    float footprint=clamp(fwidth(grid.x)+fwidth(grid.y),.04,.5);
    c+=vec3(.67,.81,1.)*step(.71,mag)*(.12+.85*pow(mag,5.))
       *(1.-smoothstep(.013,.056+.26*footprint,star));
    vec3 axis = normalize(vec3(.131,-.193,sign(d.z)));
    vec2 q = vec2(dot(d,normalize(cross(axis,vec3(0.,1.,0.)))),
                  dot(d,normalize(cross(cross(axis,vec3(0.,1.,0.)),axis)))) / .323;
    float r = length(q);
    vec3 rim = tint(vec3(.32,.75,1.),vec3(1.,.37,.12),vec3(.12,.47,1.));
    float edge = abs(r-1.);
    float bright = smoothstep(-.63,.92,dot(q,vec2(-.7,.72)));
    c += rim*bright*(.42*exp(-edge*12.) + .69*exp(-edge*66.));
    if(r<1. && abs(d.z)>.66) {
      float z = sqrt(max(.0,1.-r*r));
      vec3 n = vec3(q,z);
      float sun = dot(n,normalize(vec3(-.61,.73,.21+.46*day-.42*night)));
      vec2 p = q*(1.45-.53*z);
      vec2 warp = texture2D(grain,p*.026).rg-.5;
      float islands = field(p*.035 + warp*.004)+.34*field(p*.18);
      float ice = field(p*vec2(.047,.067)+warp*.009+vec2(.15,0.));
      float fronts = field(p*.21+warp*.019+ice*.018);
      float clouds = smoothstep(.43,.70,.64*ice+.36*fronts);
      vec3 ocean = vec3(.045,.245,.426);
      vec3 land = vec3(.25,.37,.33)*(.5+islands);
      vec3 albedo = mix(ocean,land,smoothstep(.70,.78,islands));
      albedo = mix(albedo,vec3(.97,.99,1.),clouds);
      vec3 globe = albedo*max(.0,sun)*keyColor();
      globe += (1.-smoothstep(-.4,.02,sun))*(albedo*.073+vec3(.004,.008,.028));
      globe += vec3(1.,.63,.24)*smoothstep(.77,.93,noise2(p*.27))
                *smoothstep(.57,.82,islands)*(1.-clouds)*(1.-smoothstep(-.31,.07,sun));
      globe += rim*(.06+.73*bright)*pow(1.-z,1.92);
      globe += bright*(rim+.29)*exp(-edge*190.);
      c = mix(globe,c,smoothstep(.996,1.,r));
    }
`

function vista(T, uniforms, orbit) {
  const sky = new T.Mesh(
    new T.BoxGeometry(2, 2, 2),
    new T.ShaderMaterial({
      uniforms,
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `
      varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*ray,1.)).xyww;
      }`,
      fragmentShader:
        shared +
        `
      varying vec3 ray;
      void main(){
        vec3 d=normalize(ray);
    ` +
        (orbit ? orbitalSky : villaSky) +
        output,
    }),
  )
  sky.frustumCulled = false
  sky.renderOrder = 100
  return sky
}

const indoor = /* glsl */ `
  varying vec4 surface;
  varying vec3 p, normalW;
  void main() {
    // Cut away only near walls for reverse shots and high camera positions.
    if(cameraPosition.y>3.96 && p.y>3.78) discard;
    #ifdef ORBITAL
      if(abs(cameraPosition.x)>3.15 && sign(cameraPosition.x)*p.x>2.94) discard;
      if(abs(cameraPosition.z)>9.4 && sign(cameraPosition.z)*p.z>9.25) discard;
    #else
      if(abs(cameraPosition.x)>5.16 && sign(cameraPosition.x)*p.x>4.95) discard;
      if(cameraPosition.z<-4.2 && p.z<-4.09) discard;
      if(cameraPosition.z>6.2 && p.z>6.04) discard;
    #endif
    vec3 n=normalize(normalW)*(gl_FrontFacing?1.:-1.);
    vec3 v=normalize(cameraPosition-p);
    float rim=pow(1.-clamp(dot(n,v),0.,1.),3.);
    vec2 uv=vec2(p.x+.73*p.z,p.y+.15*p.z);
    float speck=noise2(uv*.89);
    vec3 base=surface.rgb;
    float type=floor(surface.w+.5);
    vec3 c;
    if(type==1.)base*=wood(vec2(uv.y,uv.x));
    if(type==4.)base*=(.88+.23*speck);
    #ifdef ORBITAL
      float band=abs(fract((p.z+1.425)/2.85)-.5);
      vec3 light=stripColor();
      float wash=exp(-band*6.);
      float occlusion=.6+.4*smoothstep(.0,.48,p.y);
      float up=.39+.61*max(.0,n.y);
      float edged=.34+.66*max(.0,dot(n,normalize(vec3(-.36,.76,-.55))));
      float joint=abs(fract(p.y*.49+.45)-.5);
      vec3 washColor=mix(light,vec3(.74,.79,.89),.35);
      c=base*(vec3(.071,.103,.146)+washColor*(.18+up*.31+edged*.29+wash*.28));
      c*=occlusion*(.86+.14*speck)*(.61+.39*smoothstep(.004,.018,joint));
      vec3 mirror=reflect(-v,n);
      float stripe=pow(max(.0,1.-abs(mirror.y-.39)),28.);
      c+=washColor*(.022+.29*rim+.32*stripe)*(.38+.62*wash);
      c+=vec3(.054,.084,.112)*smoothstep(3.,18.,distance(cameraPosition,p));
      c+=light*exp(-abs(abs(p.x)-3.33)*8.-band*13.)*.16;
      if(type==3.)c=base.b>base.r?mix(base,light,.56)*1.62:base*1.24;
    #else
      vec3 sun=normalize(vec3(.31,.37+day*.27,-1.));
      float incidence=max(.0,dot(n,sun));
      float side=.22*max(.0,n.y)+.16*max(.0,n.x);
      float ambient=.51+side;
      float ao=.72+.28*smoothstep(.0,.52,p.y);
      vec3 fill=tint(vec3(1.,.978,.95),vec3(.93,.77,.72),vec3(.43,.54,.74));
      vec3 lighting=fill*ambient + keyColor()*(1.03*incidence+.16*rim);
      float practical = exp(-distance(p,vec3(-2.91,1.93,-2.96))*1.4)
                      + exp(-distance(p,vec3(3.42,1.74,-2.48))*1.35);
      lighting+=vec3(1.,.66,.28)*practical*(1.29+night*2.);
      if(type==5.)lighting=.38*fill+keyColor()*(.72*abs(dot(n,sun))+.52*speck);
      c=base*lighting*ao;
      c+=keyColor()*(.11*rim+.14*max(.0,dot(n,sun)))*(1.-night*.5);
      if(type==2.)c+=keyColor()*.51*pow(max(.0,dot(reflect(-v,n),sun)),6.);
      if(type==3.)c=base*(1.03+.23*max(.0,n.y)+.08*speck+.11*night);
      vec3 sky=normalize(vec3(.263,.085+day*.145,-1.));
      c+=keyColor()*(.23*exp(-6.*length(-v-sky))+.19*practical);
    #endif
`

function interior(T, furniture, uniforms, orbit) {
  return new T.Mesh(
    furniture.finish(),
    new T.ShaderMaterial({
      uniforms,
      defines: orbit ? { ORBITAL: 1 } : {},
      side: T.DoubleSide,
      vertexShader: `
      attribute vec4 pigment;
      varying vec4 surface;
      varying vec3 p, normalW;
      void main(){
        surface=pigment;
        normalW=normal;
        p=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
      fragmentShader: shared + indoor + output,
    }),
  )
}

const floorVertex = /* glsl */ `
  #include <common>
  #include <shadowmap_pars_vertex>
  uniform mat4 textureMatrix;
  varying vec4 mirror;
  varying vec3 world;
  void main(){
    vec3 transformedNormal=normalMatrix*normal;
    vec4 worldPosition=modelMatrix*vec4(position,1.);
    world=worldPosition.xyz;
    mirror=textureMatrix*vec4(position,1.);
    gl_Position=projectionMatrix*viewMatrix*worldPosition;
    #include <shadowmap_vertex>
  }
`

const floorFragment = /* glsl */ `
  #include <common>
  #include <packing>
  #include <lights_pars_begin>
  #include <shadowmap_pars_fragment>
  #include <shadowmask_pars_fragment>
  uniform sampler2D tDiffuse;
  uniform vec3 actors[4];
  varying vec4 mirror;
  varying vec3 world;
  float seam(float x,float w){
    float aa=clamp(fwidth(x),.001,.04);
    return 1.-smoothstep(w-aa,w+aa,abs(x));
  }
  float contactBox(vec2 d,vec2 size){return exp(-length(max(vec2(0.),abs(d)-size))*6.);}
  void main(){
    vec2 p=world.xz;
    vec3 v=normalize(cameraPosition-world);
    float fres=pow(max(0.,1.-v.y),3.);
    vec2 q=mirror.xy/mirror.w;
    vec2 rough=texture2D(grain,p*.42).xy-.5;
    float taper=clamp(.3+fres,.0,1.);
    float direct=getShadowMask();
    vec3 c;
    float strength;
    #ifdef ORBITAL
      float x=abs(p.x);
      float z=abs(fract(.5+p.y/2.85)-.5)*2.85;
      float panel=seam(x-1.63,.017)+seam(z-1.393,.018)+seam(x-2.29,.023);
      float guide=seam(x-1.91,.022)*smoothstep(.04,.09,z);
      float grate=seam(x-2.61,.16);
      float vents=seam(fract(p.y*14.)-.5,.23)*grate;
      float label=seam(x-1.78,.036)*step(.45,fract((p.y+x)*6.))*seam(z-1.08,.23);
      vec3 steel=tint(vec3(.22,.29,.34),vec3(.162,.138,.153),vec3(.046,.094,.134));
      vec3 led=stripColor();
      c=steel*(.87+.13*rough.x+.087*noise2(p*.031))*(1.-.74*min(1.,panel));
      c+=(.11*exp(-5.*abs(x-1.91))+.85*guide)*led;
      c+=label*vec3(.68,.28,.07);
      c*=1.-.67*vents-.2*grate;
      strength=(.25+.36*fres)*(1.-.75*grate-.23*min(1.,panel));
      q+=rough*vec2(.003,.009);
      float blur=.005+.004*taper;
    #else
      float plank=floor(p.y/.19);
      vec2 board=vec2(p.x/2.68+hash(vec2(plank,7.)),p.y/.19);
      vec2 joint=.5-abs(fract(board)-.5);
      float crack=max(seam(joint.y*.19,.0016),seam(joint.x*2.68,.002));
      float grainValue=wood(p+hash(floor(board))*9.);
      float local=hash(floor(board));
      float oak=grainValue*(.78+.25*local)*(1.-.28*crack);
      float ray=p.x+(4.4+p.y)*.31;
      float muntin=seam(abs(ray)-2.24,.058)+seam(abs(ray)-4.48,.062);
      float sunlit=(1.-smoothstep(4.36,4.63,abs(ray)))*(1.-smoothstep(2.,6.,p.y));
      float screen=smoothstep(.012,.029,abs(fract(ray*6.3)-.5));
      sunlit*=1.-.78*min(1.,muntin);
      sunlit*=mix(screen,1.,smoothstep(-4.55,-3.7,ray));
      float sofa=contactBox(p-vec2(-2.54,-2.96),vec2(1.56,.45));
      float table=contactBox(p-vec2(-2.55,-1.61),vec2(.59,.26));
      float chair=contactBox(p-vec2(3.15,-1.85),vec2(.41,.33));
      float occlusion=1.-.82*max(sofa,max(table,chair));
      c=tint(vec3(.45,.31,.19),vec3(.33,.19,.12),vec3(.14,.109,.118));
      c+=sunlit*keyColor()*vec3(.35,.29,.21)*direct;
      c*=oak*occlusion*(.72+.28*direct);
      strength=(.14+.42*fres)*(.49+.51*direct)*occlusion;
      q+=rough*vec2(.002,.012);
      float blur=.009+.011*taper;
    #endif
    // Projective reflection in linear space. Brush across the grain to avoid
    // a sharp second copy of the set on satin-finished floors.
    vec2 a=blur*vec2(.18,1.);
    vec2 b=blur*vec2(-.45,.45);
    vec3 refl=texture2D(tDiffuse,q).rgb*.28;
    refl+=(texture2D(tDiffuse,q+a).rgb+texture2D(tDiffuse,q-a).rgb)*.16;
    refl+=(texture2D(tDiffuse,q+b).rgb+texture2D(tDiffuse,q-b).rgb)*.14;
    refl+=(texture2D(tDiffuse,q+2.*a).rgb+texture2D(tDiffuse,q-2.*a).rgb)*.06;
    c=(c+pow(max(vec3(0.),refl),vec3(.455))*strength)*(.59+.41*direct);
    for(int i=0;i<4;i++){
      vec2 offset=(p-actors[i].xy)/actors[i].z;
      c*=1.-.69*gaussian(offset*vec2(3.15,4.42))-.17*gaussian(offset*1.49);
    }
`

function makeFloor(T, uniforms, orbit) {
  const floor = new Reflector(new T.PlaneGeometry(orbit ? 8.2 : 12, orbit ? 20 : 12.4), {
    textureWidth: 512,
    textureHeight: 384,
    multisample: 0,
    clipBias: 0.0002,
    shader: {
      name: orbit ? 'BrushedDeck' : 'OiledOak',
      uniforms: Reflector.ReflectorShader.uniforms,
      vertexShader: floorVertex,
      fragmentShader: shared + floorFragment + output,
    },
  })
  floor.rotation.x = -Math.PI / 2
  if (!orbit) floor.position.z = 1.46
  floor.renderOrder = -1
  floor.receiveShadow = true
  floor.material.lights = true
  if (orbit) floor.material.defines.ORBITAL = 1
  Object.assign(floor.material.uniforms, T.UniformsUtils.clone(T.UniformsLib.lights), uniforms)
  const render = floor.onBeforeRender
  floor.onBeforeRender = function (renderer, ...args) {
    if (
      !renderer.extensions.has('EXT_color_buffer_float') &&
      !renderer.extensions.has('EXT_color_buffer_half_float')
    ) {
      this.getRenderTarget().texture.type = T.UnsignedByteType
    }
    render.call(this, renderer, ...args)
  }
  return floor
}

// Camera-facing light scatter, depth-tested against actors and architecture.
function scatter(T, uniforms, orbit) {
  const centers = [],
    corners = [],
    sizes = [],
    indices = []
  function light(x, y, z, size) {
    const i = sizes.length
    for (let k = 0; k < 4; k++) {
      centers.push(x, y, z)
      sizes.push(size)
    }
    corners.push(-1, -1, 1, -1, 1, 1, -1, 1)
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  if (orbit) {
    for (let i = -3; i <= 3; i++) {
      for (const sign of [-1, 1]) {
        for (const offset of [-0.24, 0.24]) {
          for (const y of [0.73, 2.47, 3.15]) light(3.17 * sign, y, i * 2.85 + offset, 1.08)
          light(2.52 * sign, 3.77, i * 2.85 + offset, 0.91)
        }
      }
    }
  } else {
    light(-2.91, 1.93, -2.61, 1.28)
    light(3.42, 1.74, -2.21, 0.96)
    light(3.91, 2.11, -2.18, 0.81)
    light(3.32, 2.53, -2.43, 0.57)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(centers, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(corners, 2))
  geo.setAttribute('size', new T.Float32BufferAttribute(sizes, 1))
  geo.setIndex(indices)
  const halo = new T.Mesh(
    geo,
    new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      defines: orbit ? { ORBITAL: 1 } : {},
      vertexShader: `
      attribute float size;
      varying vec2 offset;
      void main(){
        offset=uv;
        vec4 v=modelViewMatrix*vec4(position,1.);
        v.xy+=uv*size;
        gl_Position=projectionMatrix*v;
      }`,
      fragmentShader:
        shared +
        `
      varying vec2 offset;
      void main(){
        float r=length(offset);
        #ifdef ORBITAL
          vec3 tinting=stripColor();
          float a=.26*exp(-r*4.9);
        #else
          vec3 tinting=vec3(1.,.38,.082);
          float a=(.49+.27*night)*exp(-r*3.2);
        #endif
        gl_FragColor=vec4(tinting,a*(1.-smoothstep(.45,1.,r)));
        #include <colorspace_fragment>
      }`,
    }),
  )
  halo.frustumCulled = false
  return halo
}

function buildSet(scene, T, orbit, construct) {
  const root = new T.Group()
  const { texture, rand } = makeNoise(T)
  const actors = Array.from({ length: 4 }, () => new T.Vector3(999, 999, 1))
  const uniforms = {
    grain: { value: texture },
    clock: { value: 0 },
    actors: { value: actors },
    day: { value: 0 },
    dusk: { value: 0 },
  }
  const parts = joinery(T)
  construct(T, parts, rand)
  const floor = makeFloor(T, uniforms, orbit)
  const key = new T.DirectionalLight()
  const fill = new T.HemisphereLight()
  const bounce = new T.DirectionalLight()
  key.position.set(...(orbit ? [4, 10, -7] : [3.1, 5.1, -10]))
  bounce.position.set(-4, 3.1, 5)
  key.castShadow = true
  Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 0.2, far: 32 })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.mapSize.set(1024, 1024)
  key.shadow.bias = -0.00012
  key.shadow.normalBias = 0.014
  key.shadow.radius = 2.2
  root.add(vista(T, uniforms, orbit), interior(T, parts, uniforms, orbit), floor, key, fill, bounce)
  root.add(scatter(T, uniforms, orbit))
  scene.add(root)
  function setLight(mode) {
    const day = mode === 'day',
      dusk = mode === 'dusk'
    uniforms.day.value = Number(day)
    uniforms.dusk.value = Number(dusk)
    key.color.setHex(
      orbit ? (day ? 0xd2f3ff : dusk ? 0xff9d60 : 0x38caff) : day ? 0xfff2d4 : dusk ? 0xffba74 : 0x7eb5ff,
    )
    key.intensity = day ? 2.7 : dusk ? 3.75 : 3.1
    fill.color.setHex(day ? 0xe0f5ff : dusk ? 0xffe1ce : 0x79aedf)
    fill.groundColor.setHex(orbit ? 0x6286ad : 0xc68760)
    fill.intensity = day ? 1.46 : dusk ? 1.14 : 0.67
    bounce.intensity = day ? 0.65 : dusk ? 0.77 : 1.15
    bounce.color.setHex(orbit ? 0x7cc7ff : 0xffbe87)
  }
  setLight('dusk')
  return {
    setLight,
    contacts(subjects) {
      actors.forEach((v, i) => {
        const a = subjects[i]
        if (a) v.set(a.x, a.z, Math.max(0.12, (a.height || 1.85) / 1.85))
        else v.set(999, 999, 1)
      })
    },
    update(t) {
      uniforms.clock.value = t
    },
    dispose() {
      scene.remove(root)
      key.shadow.dispose()
      floor.dispose()
      texture.dispose()
      root.traverse((mesh) => {
        mesh.geometry?.dispose()
        if (mesh !== floor) mesh.material?.dispose()
      })
    },
  }
}

function villaRoom(T, { box, oval, rod, piece }, rand) {
  const oak = 0x975d36,
    walnut = 0x563322,
    brass = 0xa97a45,
    linen = 0xe4d4bc,
    dark = 0x28221c
  // Seaward glazing, recessed tracks and a cantilevered ceiling.
  box([0, 4.39, 1.1], [11.74, 0.17, 12.4], oak, OAK)
  box([0, 2.17, 6.68], [11.55, 4.36, 0.26], 0xe1c9a7)
  // Bronze-framed abstract prints and a floating credenza for reverse angles.
  box([0, 0.55, 6.28], [5.18, 0.64, 0.53], walnut, OAK)
  for (let i = -2; i <= 2; i++) box([i * 1.02, 0.55, 6], [1, 0.61, 0.05], oak, OAK)
  for (const i of [-1, 0, 1]) {
    const x = i * 1.44
    box([x, 2.17, 6.48], [1.27, 1.94, 0.08], brass, METAL)
    box([x, 2.17, 6.428], [1.21, 1.89, 0.04], linen)
    oval([x + 0.14 * i, 2.44 + 0.09 * i, 6.39], [0.33, 0.33, 0.019], i ? 0xae5737 : 0x456166)
    box([x, 1.88, 6.36], [0.94, 0.16, 0.02], i ? 0x456166 : 0xae5737)
    box([x, 1.67, 6.36], [0.94, 0.13, 0.02], oak)
  }
  for (let i = -22; i <= 22; i++) box([i * 0.25, 4.28, 1], [0.22, 0.055, 12], 0xbf8350, OAK)
  for (const x of [-5.5, -4.48, -2.24, 2.24, 4.48, 5.5]) {
    box([x, 2.16, -4.53], [0.086, 4.32, 0.184], dark, METAL)
    box([x + 0.037, 2.16, -4.43], [0.01, 4.32, 0.016], brass, METAL)
  }
  for (const y of [0.052, 4.14]) box([0, y, -4.52], [11.28, 0.105, 0.26], dark, METAL)
  for (const side of [-1, 1]) {
    const x = side * 5.5
    box([x, 2.11, 3.32], [0.18, 4.23, 7.02], 0xc6a67d)
    for (let i = 0; i < 4; i++) box([x, 2.15, -4.46 + i * 1.47], [0.13, 4.3, 0.073], dark, METAL)
    box([x, 0.077, -2.13], [0.16, 0.14, 4.65], walnut, OAK)
    for (let i = 0; i < 9; i++) {
      const x0 = side * (4.27 + i * 0.14)
      box([x0, 2.12, -4.24], [0.065, 4.24, 0.31], oak, OAK, [0, -side * 0.23, 0])
    }
    // Built-in shelves, downlit ceramics and linen-bound books.
    for (let i = 0; i < 5; i++) {
      const y = 0.33 + i * 0.64
      box([side * 5.21, y, 2.46], [0.56, 0.076, 4.22], walnut, OAK)
      box([side * 5.18, y - 0.047, 2.46], [0.045, 0.015, 4.03], 0xffb25a, LAMP)
      for (let j = 0; j < 9; j++) {
        const z = 0.63 + (i % 3) * 0.67 + j * 0.075,
          h = 0.22 + rand() * 0.185
        box([side * 5.2, y + 0.038 + h / 2, z], [0.33, h, 0.068], [linen, walnut, 0x4c6662, 0xac7448][j % 4])
      }
      oval([side * 5.21, y + 0.201, 3.61], [0.156, 0.166, 0.156], i % 2 ? dark : linen)
      rod(
        [side * 5.21, y + 0.31, 3.61],
        [side * 5.21, y + 0.44, 3.61],
        0.072,
        i % 2 ? dark : linen,
        MATTE,
        0.05,
      )
    }
  }
  // Low oak sofa with independently pitched down cushions.
  box([-2.54, 0.15, -2.96], [3.39, 0.13, 1.05], walnut, OAK, undefined, 0.038)
  for (const x of [-4, -1.09])
    for (const z of [-3.29, -2.62]) {
      rod([x, 0, z], [x, 0.15, z], 0.036, brass, METAL)
      box([x, 0.412, -2.96], [0.23, 0.5, 1.06], linen, CLOTH, undefined, 0.092)
    }
  for (let i = 0; i < 3; i++) {
    const x = -2.54 + (i - 1) * 0.9
    box([x, 0.337, -2.93], [0.91, 0.28, 0.962], linen, CLOTH, undefined, 0.106)
    box([x, 0.67, -3.3], [0.916, 0.652, 0.272], linen, CLOTH, [-0.19, 0, 0], 0.118)
  }
  for (const [x, color, t] of [
    [-3.57, 0x956941, 0.19],
    [-3.21, 0xe3b780, -0.25],
    [-1.52, 0x4a5448, -0.32],
  ]) {
    box([x, 0.659, -3.01], [0.48, 0.47, 0.197], color, CLOTH, [-0.33, t * 0.33, t], 0.094)
  }
  // Coffee table, monographs, a pair of cups and a narrow-necked vase.
  box([-2.55, 0.34, -1.61], [1.37, 0.115, 0.67], oak, OAK, undefined, 0.053)
  for (const x of [-3.02, -2.08]) box([x, 0.15, -1.61], [0.137, 0.3, 0.52], walnut, OAK)
  for (let i = 0; i < 3; i++)
    box([-2.86, 0.412 + i * 0.034, -1.55], [0.32, 0.033, 0.235], i % 2 ? linen : dark, MATTE, [
      0,
      0.13 * i,
      0,
    ])
  for (const x of [-2.38, -2.165]) {
    rod([x, 0.401, -1.68], [x, 0.413, -1.68], 0.088, linen)
    rod([x, 0.413, -1.68], [x, 0.51, -1.68], 0.037, linen, MATTE, 0.064)
    rod([x, 0.51, -1.68], [x, 0.512, -1.68], 0.057, walnut)
  }
  // Curved brass lamp and pleated paper lantern.
  const curve = new T.CatmullRomCurve3(
    [
      [-4.41, 0, -2.96],
      [-4.41, 1.59, -2.96],
      [-4.23, 2.41, -2.96],
      [-3.65, 2.74, -2.96],
      [-3.11, 2.61, -2.96],
      [-2.91, 2.22, -2.96],
    ].map((p) => new T.Vector3(...p)),
  )
  piece(new T.TubeGeometry(curve, 40, 0.018, 8), [0, 0, 0], [1, 1, 1], brass, METAL)
  rod([-4.41, 0, -2.96], [-4.41, 0.07, -2.96], 0.28, dark)
  function lantern(x, y, z, r) {
    oval([x, y, z], [r, r * 0.91, r], 0xffd48c, LAMP)
    for (let i = -7; i <= 7; i++) {
      const t = i * 0.119
      const radius = r * Math.sqrt(1 - t * t) + 0.002
      rod([x, y + t * r * 0.91, z], [x, y + t * r * 0.91 + 0.007, z], radius, 0xc7823f, LAMP)
    }
  }
  lantern(-2.91, 1.93, -2.96, 0.345)
  for (const [x, y, z, r] of [
    [3.42, 1.74, -2.48, 0.258],
    [3.91, 2.11, -2.39, 0.195],
    [3.32, 2.53, -2.58, 0.137],
  ]) {
    rod([x, y, z], [x, 4.31, z], 0.009, dark)
    lantern(x, y, z, r)
  }
  // Cognac leather reading chair, angled towards the centre.
  const chair = ([x, y, z]) => [3.15 + x * 0.883 - z * 0.469, y, -1.85 + z * 0.883 + x * 0.469]
  for (const side of [-1, 1]) {
    for (const end of [-1, 1])
      rod(chair([0.39 * side, 0, 0.34 * end]), chair([0.31 * side, 0.56, 0.27 * end]), 0.032, walnut, OAK)
    box(chair([0.34 * side, 0.56, 0]), [0.079, 0.057, 0.77], oak, OAK, [0, -0.489, 0], 0.02)
  }
  box(chair([0, 0.34, 0]), [0.77, 0.21, 0.73], 0xb9632f, CLOTH, [0, -0.489, 0], 0.092)
  box(chair([0, 0.68, -0.31]), [0.77, 0.68, 0.157], 0xc97843, CLOTH, [-0.23, -0.489, 0, 'YXZ'], 0.072)
  // Olive trees outside the glass. Each crown is made of small, independently
  // oriented leaves. Their silhouettes remain three-dimensional during a pan.
  const leaf = new T.OctahedronGeometry(1)
  function tree(x, z, scale) {
    const world = (a, b, c) => [x + a * scale, b * scale, z + c * scale]
    const palette = [0x243623, 0x66662d, 0x768348, 0x475b38, 0x727e52]
    const fork = world(0.18, 1.42, 0)
    rod(world(-0.17, -2, 0), fork, 0.14 * scale, 0x493428, OAK, 0.078 * scale)
    for (let i = 0; i < 8; i++) {
      const a = (TAU * i) / 8 + rand() * 0.45
      const d = 0.61 + rand() * 0.93
      const hub = world(0.19 + cos(a) * d, 1.72 + rand() * 1.88, sin(a) * d)
      rod(fork, hub, 0.055 * scale, 0x4a3725, OAK, 0.018 * scale)
      for (let k = 0; k < 5; k++) {
        const center = hub.map((n, j) => n + scale * (j === 1 ? rand() * 0.63 : rand() * 1.17 - 0.585))
        rod(hub, center, 0.017 * scale, 0x58402d, OAK, 0.004 * scale)
        for (let j = 0; j < 49; j++) {
          const offset = center.map((n, i) => n + scale * (rand() - 0.5) * (i === 1 ? 0.46 : 0.85))
          piece(leaf, offset, [0.114 * scale, 0.017 * scale, 0.046 * scale], palette[j % 5], LEAF, [
            rand() * 2.8,
            rand() * TAU,
            (rand() - 0.5) * 1.74,
          ])
        }
      }
    }
  }
  tree(-5.46, -6.77, 1.15)
  tree(5.9, -7.41, 1.21)
  tree(-7.7, -1, 0.89)
  // Distant white sailboats anchored beyond the balustrade.
  for (const [x, z] of [
    [-10, -51],
    [10, -66],
    [21, -87],
  ]) {
    const y = -1.24
    box([x, y, z], [1.54, 0.16, 0.48], linen)
    rod([x, y, z], [x, y + 2, z], 0.023, dark)
    const sail = new T.BufferGeometry()
    sail.setAttribute(
      'position',
      new T.Float32BufferAttribute([0, 0.18, 0, 0.69, 0.18, 0.17, 0.04, 1.95, 0], 3),
    )
    sail.computeVertexNormals()
    piece(sail, [x, y, z], [1, 1, 1], 0xfff2da)
  }
}

export function createVilla(scene, T) {
  return buildSet(scene, T, false, villaRoom)
}

function orbitalGallery(T, { box, rod }) {
  const steel = 0x8098b6,
    white = 0xc1cdd6,
    dark = 0x23344b,
    rubber = 0x101828
  const blue = 0x81dfff,
    amber = 0xff842f
  // Sweep a rectangular section along a rounded U. Overlapping layers form
  // the rib, recessed rail, LED diffuser, pinstripes and carbon gasket.
  function arch(z, w, ceiling, r, thickness, depth, color, kind = METAL) {
    const path = [[-w, -0.02]]
    for (let i = 0; i <= 12; i++) {
      const a = (i * TAU) / 48
      path.push([-w + r - r * cos(a), ceiling - r + r * sin(a)])
    }
    for (let i = 0; i <= 12; i++) {
      const a = (i * TAU) / 48
      path.push([w - r + r * sin(a), ceiling - r + r * cos(a)])
    }
    path.push([w, -0.02])
    for (let i = 1; i < path.length; i++) {
      const [x, y] = path[i - 1],
        [x2, y2] = path[i]
      const angle = Math.atan2(y2 - y, x2 - x)
      const len = Math.hypot(x2 - x, y2 - y)
      box([(x + x2) / 2, (y + y2) / 2, z], [len + thickness * 0.081, thickness, depth], color, kind, [
        0,
        0,
        angle,
      ])
    }
  }
  for (let bay = -3; bay <= 3; bay++) {
    const z = bay * 2.85
    arch(z, 3.57, 4.21, 1.14, 0.47, 0.49, dark)
    arch(z, 3.45, 4.09, 1.02, 0.41, 0.29, steel)
    for (const sign of [-1, 1]) {
      arch(z + sign * 0.17, 3.32, 3.96, 0.89, 0.134, 0.042, rubber)
      arch(z + sign * 0.196, 3.32, 3.96, 0.89, 0.076, 0.016, blue, LAMP)
      arch(z + sign * 0.255, 3.63, 4.27, 1.2, 0.078, 0.032, white)
      const x = sign * 3.24
      box([x, 1.46, z], [0.091, 1.57, 0.31], dark, METAL)
      for (let i = 0; i < 5; i++) box([x - sign * 0.049, 0.98 + i * 0.06, z], [0.018, 0.021, 0.213], rubber)
      box([x - sign * 0.05, 1.92, z], [0.016, 0.28, 0.22], rubber)
      box([x - sign * 0.06, 1.92, z], [0.008, 0.226, 0.14], blue, LAMP)
      box([x - sign * 0.05, 1.63, z], [0.019, 0.034, 0.19], amber, LAMP)
      for (const y of [0.33, 2.66]) {
        box([sign * 3.49, y, z], [0.72, 0.29, 0.72], steel, METAL, undefined, 0.036)
        for (const face of [-1, 1]) {
          box([sign * 3.47, y, z + face * 0.362], [0.52, 0.17, 0.015], dark, METAL)
          box([sign * 3.39, y, z + face * 0.373], [0.26, 0.086, 0.014], rubber, METAL)
          for (let j = 0; j < 4; j++) {
            box(
              [sign * (3.32 + j * 0.05), y, z + face * 0.386],
              [0.018, 0.062, 0.019],
              j === 3 ? amber : blue,
              LAMP,
              [0, 0, -0.22],
            )
          }
        }
      }
      for (let i = 0; i < 3; i++)
        box(
          [sign * 3.124, 0.28 + 0.059 * i, z],
          [0.034, 0.034, 0.52],
          i === 1 ? amber : dark,
          i === 1 ? LAMP : MATTE,
        )
    }
  }
  for (const side of [-1, 1]) {
    // Cross braces sit beyond the transparent panes, giving side angles depth.
    for (let i = -3; i < 3; i++) {
      const z = (i + 0.5) * 2.85
      const x = side * 3.75
      box([x, 0.353, z], [0.58, 0.706, 2.69], steel, METAL)
      box([x, 3.66, z], [0.48, 1.29, 2.69], dark, METAL)
      box([x - side * 0.288, 0.432, z], [0.068, 0.257, 2.21], rubber)
      box([x - side * 0.33, 0.438, z], [0.033, 0.076, 2.11], blue, LAMP)
      box([x - side * 0.31, 3.16, z], [0.044, 0.065, 2.24], amber, LAMP)
      for (let j = 0; j < 19; j++)
        box([x - side * 0.26, 3.47, z + 0.115 * (j - 9)], [0.06, 0.23, 0.055], steel, METAL, [0.42, 0, 0])
      box([x + side * 0.62, 1.85, z], [0.19, 3.31, 0.19], dark, METAL, [0.62 * (i % 2 ? 1 : -1), 0, 0])
      for (const y of [0.806, 2.92]) rod([x, y, z - 1.445], [x, y, z + 1.445], 0.055, white, METAL)
    }
    for (const x of [1.64, 1.97, 2.29]) {
      rod([x * side, 4.28, -9.56], [x * side, 4.28, 9.56], 0.102, steel, METAL)
    }
    box([side * 3.77, 0.06, 0], [0.72, 0.12, 19.5], dark, METAL)
    box([side * 3.31, 0.102, 0], [0.19, 0.174, 19.5], rubber)
    box([side * 3.21, 0.095, 0], [0.023, 0.044, 19.5], amber, LAMP)
    const z = side * 9.57
    arch(z, 3.72, 4.33, 1.29, 0.72, 0.64, white)
    arch(z - side * 0.35, 3.51, 4.12, 1.08, 0.083, 0.036, amber, LAMP)
    box([0, 0.095, z], [7.43, 0.19, 0.82], dark, METAL)
    box([0, 0.202, z], [6.92, 0.048, 0.65], blue, LAMP)
    for (const x of [-2.88, 2.88]) box([x, 2.21, z], [0.085, 4.42, 0.15], steel, METAL)
  }
  box([0, 4.536, 0], [7.6, 0.19, 19.61], rubber)
  for (let i = -3; i < 3; i++) {
    const z = (i + 0.5) * 2.85
    box([0, 4.318, z], [2.73, 0.226, 2.79], steel, METAL)
    box([0, 4.187, z], [1.746, 0.056, 2.19], rubber)
    for (let j = 0; j < 8; j++)
      box([0, 4.147, z + (j - 3.5) * 0.24], [1.56, 0.034, 0.137], j % 4 === 0 ? amber : blue, LAMP)
    for (const x of [-1.14, 1.14]) box([x, 4.192, z], [0.098, 0.035, 2.69], blue, LAMP)
  }
}

export function createOrbital(scene, T) {
  return buildSet(scene, T, true, orbitalGallery)
}
