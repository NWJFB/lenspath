import * as T from 'three'

const TAU = Math.PI * 2
const lenses = [18, 24, 35, 50, 85, 120]
const floor = 0.325
const center = 1.2
const plinth = 0.61
const pitch = 2.32
const start = 2.27

// An enamel trefoil on a spun aluminium plinth, inside a ribbed gallery.
// Position the bottom two lobes by the actual surface bounds so both touch.
class Knot extends T.Curve {
  getPoint(u, p = new T.Vector3()) {
    const t = u * TAU,
      r = (2 + 0.84 * Math.cos(3 * t)) * 0.185
    return p.set(r * Math.sin(2 * t), r * Math.cos(2 * t), 0.21 * Math.sin(3 * t))
  }
}

function sculpture() {
  const curve = new Knot()
  const g = new T.TubeGeometry(curve, 300, 0.125, 64, true)
  g.computeBoundingBox()
  const y = plinth - g.boundingBox.min.y
  g.translate(0, y, 0)
  // Static ambient occlusion and key occlusion under the knot. Integrate
  // a chain of small occluders along the centreline once, not every frame.
  const samples = Array.from({ length: 64 }, (_, i) => curve.getPointAt(i / 64).add(new T.Vector3(0, y, 0)))
  const p = new T.Vector3(),
    n = p.clone(),
    ray = p.clone(),
    light = new T.Vector3(-0.72, 1, 0.32).normalize()
  const { position, normal } = g.attributes
  const mask = new Float32Array(2 * position.count)
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i)
    n.fromBufferAttribute(normal, i)
    let occ = 0,
      key = 1
    for (const q of samples) {
      ray.subVectors(q, p)
      const d = ray.length()
      const cos = n.dot(ray) / d
      if (cos <= 0) continue
      occ += (cos * 0.004) / (d * d + 0.003)
      const h = light.dot(ray)
      if (h > 0) {
        const edge = (Math.sqrt(Math.max(0, d * d - h * h)) - 0.12) / (0.43 * d)
        key = Math.min(key, T.MathUtils.smoothstep(edge, -1, 1))
      }
    }
    mask[2 * i] = Math.exp(-occ * 0.78) * (0.32 + 0.68 * T.MathUtils.smoothstep(p.y - plinth, 0, 0.095))
    mask[2 * i + 1] = key
  }
  g.setAttribute('ao', new T.BufferAttribute(mask, 2))
  return g
}

// One indexed mesh for the moulded arches, including the rolled edges.
function vault() {
  const positions = [],
    indices = []
  const segments = 72
  for (let bay = 0; bay < 15; bay++) {
    const z = -(start + pitch * bay)
    const first = positions.length / 3
    const profile = [
      [-0.012, 0.23],
      [0, 0.29],
      [0.035, 0.316],
      [0.084, 0.32],
      [0.089, 0.31],
      [0.099, 0.32],
      [0.285, 0.32],
      [0.322, 0.292],
      [0.33, 0.26],
      [0.33, -0.285],
      [0.3, -0.32],
      [0.015, -0.32],
      [-0.012, -0.29],
      [-0.012, 0.23],
    ]
    for (let i = 0; i <= segments; i++) {
      const a = (Math.PI * i) / segments
      for (const [r, d] of profile) {
        positions.push((1.76 + r) * Math.cos(a), floor + (2.42 + r) * Math.sin(a), z + d)
      }
    }
    const m = profile.length
    for (let i = 0; i < segments; i++)
      for (let j = 0; j < m - 1; j++) {
        const k = first + i * m + j
        indices.push(k, k + 1, k + m, k + m, k + 1, k + 1 + m)
      }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

const vs = `
attribute vec2 ao;
varying vec2 occ;
varying vec2 coords;
varying vec3 P;
varying vec3 N;
void main(){
  P=(modelMatrix*vec4(position,1.)).xyz;
  N=mat3(modelMatrix)*normal;
  occ=ao;
  coords=uv;
  gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
}
`

// Analytic studio softboxes and bounced light in display RGB.
const common = `
varying vec2 occ;
varying vec2 coords;
varying vec3 P;
varying vec3 N;
const float floorY=${floor};
uniform sampler2D logo;
const float baseY=${plinth};
const float pitch=${pitch};
const float start=${start};
float sat(float x){return clamp(x,0.,1.);}
float grain(){return fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));}
float spot(vec3 r, vec3 l,float power){return pow(sat(dot(r,normalize(l))),power);}

float softPanel(vec2 p,vec2 halfSize,float k){
  vec2 q=abs(p)-halfSize;
  return 1.-smoothstep(-k,k,max(q.x,q.y));
}
vec3 enamel(vec3 n,vec3 v){
  vec3 r=reflect(-v,n);
  float f=pow(1.-sat(dot(n,v)),3.);
  float light=sat(dot(n,normalize(vec3(-.72,1.,.32))));
  float rim=sat(dot(n,normalize(vec3(1.,.58,-.4))));
  float indirect=occ.x*(.72+.28*n.y);
  vec3 c=vec3(.255,.028,.018)*indirect + vec3(.49,.094,.028)*indirect*indirect;
  c+=vec3(.49,.195,.039)*sqrt(light)*occ.y*occ.x;
  c+=vec3(.40,.11,.034)*rim*rim*occ.x;
  c+=vec3(.44,.071,.022)*pow(sat(-n.y),3.)*occ.x;
  // A narrow flag at camera right, then tall and broad diffusers.
  float box=softPanel(r.yz-vec2(.3,.02),vec2(.52,.14),.095)*sat(r.x*8.);
  float key=softPanel(r.yz-vec2(.48,.14),vec2(.34,.22),.14)*sat(-r.x*8.);
  float top=softPanel(r.xz-vec2(0.,.02),vec2(.69,.1),.18)*sat(r.y*8.);
  float spec=.32*box+.54*key+.28*top+spot(r,vec3(-1.,1.,.3),10.)*.22;
  spec+=spot(r,vec3(.4,1.,-.8),25.)*.37;
  c=mix(c,vec3(1.,.97,.94),sat(spec*occ.x+f*.55*occ.x));
  // Fine brushed striations follow the knot rather than screen coordinates.
  float lines=coords.x*970.;
  c+=.018*sin(lines*6.283)*(1.-smoothstep(.1,.66,fwidth(lines)));
  return c;
}
vec3 stone(vec3 n,vec3 v){
  vec3 l=normalize(vec3(-.83,.72,.6));
  float key=sat(dot(n,l));
  float sky=.5+.5*n.y;
  float base=smoothstep(floorY,floorY+.48,P.y);
  float angle=dot(reflect(-v,n),l);
  float z=max(-P.z-start,0.);
  vec3 c=mix(vec3(.49,.54,.6),vec3(.82,.844,.86),sky);
  c+=vec3(.37,.33,.29)*key;
  c+=.08*pow(sat(angle),12.);
  c*=.77+.23*base;
  c*=.87+.13*smoothstep(-.8,.35,P.x+.8*P.y-1.);
  return mix(c,vec3(.874,.914,.95),1.-exp(-z*.052));
}
vec3 metal(vec3 n,vec3 v){
  vec3 r=reflect(-v,n);
  float m=sin(5.2*r.x+2.*r.z)*.13+sin(r.x*14.)*.06;
  float l=.51+.12*r.y+.11*abs(r.x)+m;
  float dark=1.-smoothstep(.0,.02,P.y-floorY);
  vec3 c=vec3(l,l+.026,l+.046)+.16*spot(r,vec3(.8,0.,-.2),12.);
  c+=vec3(.092,-.004,-.031)*spot(r,vec3(0.,.14,1.),4.);
  float groove=1.-smoothstep(.001,.0035,abs(P.y-baseY+.032));
  float trim=1.-smoothstep(.0005,.003,abs(P.y-baseY+.018));
  return c*(1.-dark*.7)*(1.-groove*.74)+.24*trim;
}
vec3 porcelain(vec3 n,vec3 v){
  vec2 uv=vec2(P.x/.43,(P.y-(floorY+baseY)*.5)/.081)+.5;
  float etch=texture2D(logo,uv).a*step(.5,n.z);
  float h=P.y-floorY;
  if(n.y<.5){
    float gain=.72+.19*sat(-n.x+.45)+.07*h;
    return vec3(.96,.974,.985)*gain*(.7+.3*smoothstep(.025,.09,h))-.51*etch;
  }
  vec2 d1=P.xz-vec2(.179,.173);
  vec2 d2=P.xz+vec2(.179,.173);
  float d=min(length(d1*vec2(.72,1.)),length(d2*vec2(.72,1.)));
  float warmth=exp(-4.*length(P.xz));
  float penumbra=exp(-6.*d);
  float shade=exp(-2.4*length(P.xz-vec2(.23,-.12)));
  float shadow=exp(-26.*d);
  return vec3(.982,.975,.969)*(1.-.45*penumbra-.48*shadow-.11*shade)+vec3(.15,-.1,-.2)*warmth;
}
vec3 paving(vec3 n,vec3 v){
  float dist=length(P.xz);
  float go=mod(P.z+start-.73*P.x+pitch*.5,pitch)-pitch*.5;
  float sunlight=mix(smoothstep(.21,.70,abs(go)),.75,smoothstep(3.,16.,-P.z));
  float footprint=length(vec2(abs(P.x)-1.8,mod(P.z+start+pitch*.5,pitch)-pitch*.5));
  float shadows=1.-.46*exp(-4.*max(footprint-.13,0.))*smoothstep(.3,start-.3,-P.z);
  shadows*=1.-.66*exp(-11.*max(dist-.672,0.));
  float light=.82+.148*sunlight;
  vec3 c=vec3(light-.01,light,light+.014)*shadows;
  c+=vec3(.134,-.039,-.06)*exp(-2.*dist);
  return mix(c,vec3(.934,.95,.968),1.-exp(-.078*max(-P.z,0.)));
}
`
function engraving() {
  const stamp = document.createElement('canvas')
  stamp.width = 512
  stamp.height = 96
  const ctx = stamp.getContext('2d')
  ctx.font = '600 54px Arial,sans-serif'
  ctx.textAlign = 'center'
  Array.from('LENSPATH').forEach((ch, i) => ctx.fillText(ch, 32 + i * 64, 68))
  return new T.CanvasTexture(stamp)
}
function gallery(canvas) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'low-power',
  })
  const scene = new T.Scene()
  scene.background = new T.Color('#eff3f7')
  const eye = new T.PerspectiveCamera(32, 16 / 9, 0.1, 95)
  const logo = engraving()
  const reflection = new T.Group()
  reflection.scale.y = -1
  reflection.position.y = 2 * floor
  scene.add(reflection)
  function add(g, fn, at = 0, mirror = true) {
    const transparent = fn === 'paving'
    const mat = new T.ShaderMaterial({
      uniforms: { logo: { value: logo } },
      vertexShader: vs,
      fragmentShader:
        common +
        `
       void main(){
         vec3 n=normalize(N);
         vec3 v=normalize(cameraPosition-P);
         vec3 color=${fn}(n,v)+.011*(grain()-.5);
         gl_FragColor=vec4(color,${transparent ? '.78' : '1.'});
       }`,
      transparent,
    })
    const mesh = new T.Mesh(g, mat)
    mesh.position.y = at
    scene.add(mesh)
    if (mirror) reflection.add(mesh.clone())
  }
  add(vault(), 'stone')
  add(sculpture(), 'enamel')
  add(new T.CylinderGeometry(0.663, 0.663, 0.025, 96), 'metal', floor + 0.0125)
  add(
    new T.CylinderGeometry(0.683, 0.683, plinth - floor - 0.06, 128),
    'porcelain',
    floor + (plinth - floor) / 2 - 0.005,
  )
  add(new T.CylinderGeometry(0.687, 0.687, 0.024, 128), 'metal', plinth - 0.026)
  add(new T.CylinderGeometry(0.686, 0.686, 0.014, 128), 'porcelain', plinth - 0.007)
  add(new T.PlaneGeometry(220, 180).rotateX(-Math.PI / 2), 'paving', floor, false)
  function resize(width, height) {
    const scale = Math.min(2, devicePixelRatio || 1, 1800 / width, 1050 / height)
    renderer.setSize(Math.round(width * scale), Math.round(height * scale), false)
    eye.aspect = width / height
  }
  function draw(lens, distance) {
    const gate = Math.min(20.25, 36 / eye.aspect)
    eye.fov = T.MathUtils.radToDeg(2 * Math.atan(gate / (2 * lens)))
    eye.position.set(0, center, distance)
    eye.updateProjectionMatrix()
    renderer.render(scene, eye)
  }
  function dispose() {
    scene.children.forEach((mesh) => {
      mesh.geometry?.dispose()
      mesh.material?.dispose()
    })
    logo.dispose()
    renderer.dispose()
  }
  return { resize, draw, dispose }
}

const css = `
#home .optic {color:#1d1d1f;background:white;padding:clamp(40px,6vw,88px) 0;line-height:1.35;color-scheme:light}
#home .optic .opContent{width:min(89%,1240px);margin:auto}
#home .optic .opHeader{display:flex;align-items:center;justify-content:space-between;gap:20px;margin-bottom:30px}
#home .optic h2{font-size:clamp(32px,4vw,58px);font-weight:640;line-height:1.15;letter-spacing:-.037em;margin:0}
#home .optic .opInfo{color:#67676c;margin:14px 0 0;font-size:clamp(15px,1.4vw,19px)}
#home .optic .opView{position:relative;overflow:hidden;aspect-ratio:16/9;border-radius:30px;background:linear-gradient(180deg,#e8edf1,#f5f5f7)}
#home .optic canvas{display:block;width:100%;height:100%}
#home .optic .opGlass{display:inline-flex;align-items:center;padding:5px;flex:none;border-radius:32px;background:#f2f2f5}
#home .optic .opGlass button{min-height:38px;border-radius:32px;font-size:15px;font-weight:540;padding:0 20px;letter-spacing:-.01em;white-space:nowrap}
#home .optic .opGlass button:hover{background:#e2e2e6}
#home .optic button[aria-pressed=true],#home .optic .opGlass button[aria-pressed=true]:hover{background:white;color:#19191b;box-shadow:0 2px 8px #0001}
#home .optic .opMeta{position:absolute;left:34px;top:30px;display:grid;gap:2px;font-size:16px;font-variant-numeric:tabular-nums}
#home .optic .opMeta b{font-size:34px;font-weight:580;letter-spacing:-.04em}
#home .optic .opMeta span{color:#47474b}
#home .optic .opMeta{text-shadow:0 0 12px #fff9}
#home .optic[data-tight] .opMeta{padding:10px 16px;background:#ffffffc9;border-radius:18px;backdrop-filter:blur(18px)}
@media(min-width:851px){
 #home .optic .opView{height:clamp(min(40vw,558px),calc(100svh - 270px),min(50vw,697px))}
 #home .optic .opView{width:100%}
}
#home .optic .opActions{display:flex;justify-content:space-between;align-items:center;margin-top:22px;gap:14px}
#home .optic .opActions button[aria-pressed=true],#home .optic .opActions button[aria-pressed=true]:hover{background:#1d1d1f;color:white}
#home .optic .opActions .opGlass button{min-width:61px;font-variant-numeric:tabular-nums;font-size:16px}
#home .optic [data-use]{font-size:16px;padding:0 22px;min-height:44px;background:#0071e3;color:white;border-radius:30px}
#home .optic [data-use]:hover{background:#0077ed}
#home .optic .opFallback{position:absolute;inset:45% 10% auto;text-align:center;color:#4d4d51}
@media(max-width:850px){
 #home .optic .opContent{width:92%}
 #home .optic .opHeader,#home .optic .opActions{flex-direction:column;justify-content:center;text-align:center;gap:18px}
 #home .optic .opGlass button{font-size:14px;min-height:35px}
 #home .optic .opActions .opGlass button{padding:0;min-width:clamp(42px,13vw,60px);font-size:15px}
 #home .optic .opMeta{top:20px;left:22px;font-size:13px;gap:0}
 #home .optic .opMeta b{font-size:24px}
 #home .optic .opView{border-radius:19px;aspect-ratio:4/3}
 #home .optic h2{font-size:clamp(26px,6vw,38px)}
 #home .optic .opHeader{margin-bottom:18px}
}
@media(max-width:530px){
 #home .optic .opView{aspect-ratio:1}
 #home .optic .opInfo{font-size:14px;margin-top:9px}
 #home .optic .opMeta{top:13px;left:14px;font-size:11px}
 #home .optic .opMeta b{font-size:18px}
 #home .optic[data-tight] .opMeta{padding:6px 10px;border-radius:12px}
 #home .optic .opActions .opGlass button{min-width:min(13vw,54px)}
}
`

// Distances are measured from the optical centre to the subject plane.
// 50 mm at 5 m is the shared reference for both demonstrations.
export function mountOptics(element, onUse) {
  element.classList.add('optic')
  element.innerHTML = `<style>${css}</style><div class="opContent">
    <div class="opHeader">
      <div><h2>焦距，改变空间感。</h2><p class="opInfo"></p></div>
      <div class="opGlass" role="group" aria-label="调整机位方式">
        <button data-mode="dolly">滑动变焦</button><button data-mode="fixed">固定机位</button>
      </div>
    </div>
    <div class="opView">
      <canvas role="img" aria-label="真实三维焦段预览，红色纽结雕塑位于白色拱廊中央"></canvas>
      <div class="opMeta"><b></b><span></span></div>
    </div>
    <div class="opActions">
      <div class="opGlass" role="group" aria-label="选择焦距（毫米）">${lenses.map((f) => '<button data-lens="' + f + '" aria-label="' + f + ' 毫米">' + f + '</button>').join('')}</div>
      <button data-use>带入工作台</button>
    </div>
  </div>`
  const $ = (s) => element.querySelector(s)
  const view = $('.opView')
  const canvas = $('canvas')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let lens = 85,
    mode = 'dolly',
    f = 85,
    d = 8.5,
    live = false,
    raf = 0,
    stage,
    failed = false,
    intro = !reduced.matches
  const distance = () => (mode === 'dolly' ? lens / 10 : 5)
  function paint() {
    element.toggleAttribute('data-tight', f / d > 14)
    $('.opMeta b').textContent = Math.round(f) + ' mm'
    $('.opMeta span').textContent = '机距 ' + d.toFixed(1) + ' m'
    if (live) stage?.draw(f, d)
  }
  function update(duration = 820) {
    for (const b of element.querySelectorAll('[data-mode]'))
      b.setAttribute('aria-pressed', String(mode === b.dataset.mode))
    for (const b of element.querySelectorAll('[data-lens]'))
      b.setAttribute('aria-pressed', String(lens === Number(b.dataset.lens)))
    $('.opInfo').textContent =
      mode === 'dolly' ? '选个焦段，观察主体背后的空间变化。' : '机位固定在 5 米，焦距越长，取景越窄。'
    cancelAnimationFrame(raf)
    if (reduced.matches || !live || !stage) {
      f = lens
      d = distance()
      paint()
      return
    }
    const start = performance.now(),
      f0 = f,
      d0 = d
    function tick(now) {
      const t = T.MathUtils.smootherstep(now - start, 0, duration)
      f = T.MathUtils.lerp(f0, lens, t)
      d = T.MathUtils.lerp(d0, distance(), t)
      paint()
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
  }
  function resize() {
    if (!live || !view.clientWidth || !view.clientHeight) return
    if (!stage && !failed) {
      try {
        stage = gallery(canvas)
      } catch {
        failed = true
        const msg = document.createElement('div')
        msg.className = 'opFallback'
        msg.textContent = '请开启 WebGL 2 后刷新，预览三维透视。'
        view.append(msg)
      }
    }
    stage?.resize(view.clientWidth, view.clientHeight)
    paint()
  }
  canvas.addEventListener('webglcontextrestored', resize)
  const size = new ResizeObserver(resize)
  size.observe(view)
  // Reveal the optical effect once during the first visit. No idle render loop.
  const visible = new IntersectionObserver(
    ([e]) => {
      live = e.isIntersecting
      if (!live) {
        cancelAnimationFrame(raf)
        f = lens
        d = distance()
        return
      }
      if (intro && !reduced.matches) {
        f = 24
        d = 2.4
      }
      resize()
      if (intro && e.intersectionRatio >= 0.35) {
        intro = false
        update(1750)
      }
    },
    { threshold: [0, 0.35] },
  )
  visible.observe(view)
  for (const b of element.querySelectorAll('button')) {
    b.onclick = () => {
      if (b.hasAttribute('data-use')) return onUse(lens, mode)
      intro = false
      if (b.dataset.lens) lens = Number(b.dataset.lens)
      else mode = b.dataset.mode
      update()
    }
  }
  for (const group of element.querySelectorAll('.opGlass')) {
    group.onkeydown = (e) => {
      const back = ['ArrowLeft', 'ArrowUp'].includes(e.key)
      if (!(back || ['ArrowRight', 'ArrowDown'].includes(e.key))) return
      e.preventDefault()
      const list = [...group.querySelectorAll('button')]
      const next = list[(list.indexOf(e.target) + (back ? -1 : 1) + list.length) % list.length]
      next.focus()
      next.click()
    }
  }
  update()
  return () => {
    cancelAnimationFrame(raf)
    visible.disconnect()
    size.disconnect()
    canvas.removeEventListener('webglcontextrestored', resize)
    stage?.dispose()
    element.classList.remove('optic')
    element.removeAttribute('data-tight')
    element.replaceChildren()
  }
}
