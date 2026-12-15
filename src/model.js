export const motions = {
  still: '固定',
  push: '推进',
  pull: '拉远',
  orbit: '环绕',
  track: '横移',
  rise: '升起',
}
export const lights = { dusk: '黄昏', day: '日间', night: '月夜' }
export const aspects = { '16:9': 16 / 9, '2.39:1': 2.39, '9:16': 9 / 16, '1:1': 1 }
export const controls = {
  lens: ['焦距', 18, 120, 1, 'mm'],
  duration: ['时长', 1, 15, 1, 's'],
  distance: ['距离', 1.5, 24, 0.1, 'm'],
  azimuth: ['方位', -180, 180, 1, '°'],
  elevation: ['仰俯', -10, 65, 1, '°'],
  targetY: ['目标高度', 0.5, 1.9, 0.05, 'm'],
}
export const limit = 12
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
export const total = (p) => p.shots.reduce((n, s) => n + s.duration, 0)
export const two = (n) => String(n).padStart(2, '0')
export const frameTime = (t) => {
  const f = Math.floor(24 * t + 1e-6)
  return [Math.floor(f / 1440), Math.floor(f / 24) % 60, f % 24].map(two).join(':')
}

export function demo() {
  return {
    version: 1,
    title: '荒星来信',
    aspect: '16:9',
    shots: [
      {
        name: '初见星门',
        motion: 'push',
        lens: 35,
        duration: 5,
        light: 'dusk',
        azimuth: 0,
        elevation: 0,
        distance: 8.6,
        targetY: 1.35,
      },
      {
        name: '风中侧影',
        motion: 'track',
        lens: 50,
        duration: 4,
        light: 'dusk',
        azimuth: 45,
        elevation: -5,
        distance: 5.9,
        targetY: 1.0,
      },
      {
        name: '头盔反光',
        motion: 'orbit',
        lens: 85,
        duration: 4,
        light: 'dusk',
        azimuth: 127,
        elevation: 1,
        distance: 3.1,
        targetY: 1.63,
      },
      {
        name: '俯瞰荒原',
        motion: 'rise',
        lens: 24,
        duration: 5,
        light: 'dusk',
        azimuth: 25,
        elevation: 22,
        distance: 11,
        targetY: 1,
      },
      {
        name: '月下守望',
        motion: 'pull',
        lens: 35,
        duration: 6,
        light: 'night',
        azimuth: -8,
        elevation: 0,
        distance: 6.6,
        targetY: 1.35,
      },
    ],
  }
}

// Gate imports and stored drafts through the same allowlist. Do not merge untrusted keys.
function plainText(s, max) {
  if (typeof s !== 'string' || !s.trim() || s.length > max || /[\x00-\x1f\x7f]/.test(s))
    throw Error('名称为空、过长或含控制字符')
  return s.trim()
}
export function parseProject(raw) {
  if (typeof raw !== 'string' || raw.length > 65536) throw Error('工程文件过大')
  const p = JSON.parse(raw)
  if (
    p?.version !== 1 ||
    typeof p.aspect !== 'string' ||
    !Object.hasOwn(aspects, p.aspect) ||
    !Array.isArray(p.shots) ||
    p.shots.length < 1 ||
    p.shots.length > limit
  )
    throw Error('工程版本、画幅或镜头数量不受支持')
  const shots = p.shots.map((s) => {
    if (
      typeof s?.motion !== 'string' ||
      !Object.hasOwn(motions, s.motion) ||
      typeof s.light !== 'string' ||
      !Object.hasOwn(lights, s.light)
    )
      throw Error('未知的运镜或光线')
    const shot = { name: plainText(s.name, 30), motion: s.motion, light: s.light }
    for (const [key, [label, lo, hi, step]] of Object.entries(controls)) {
      const value = s[key]
      if (!Number.isFinite(value) || value < lo || value > hi || (step === 1 && !Number.isInteger(value)))
        throw Error(label + ' 超出范围')
      shot[key] = value
    }
    return shot
  })
  return { version: 1, title: plainText(p.title, 40), aspect: p.aspect, shots }
}

export function locate(shots, time) {
  let start = 0
  for (let i = 0; i < shots.length; i++) {
    const d = shots[i].duration
    if (time < start + d || i === shots.length - 1)
      return { index: i, phase: clamp((time - start) / d, 0, 1) }
    start += d
  }
}

// A 36 mm horizontal film gate at 16:9. Wider ratios crop vertically.
// Portrait and square crop the sides to keep subject height predictable.
export function pose(s, phase, aspect) {
  const rad = Math.PI / 180
  const t = clamp(phase, 0, 1)
  const u = t * t * (3 - 2 * t)
  const angle = (s.azimuth + (s.motion === 'orbit' ? 65 * u : 0)) * rad
  const el = s.elevation * rad
  const dist = s.distance * (s.motion === 'push' ? 1 - 0.32 * u : s.motion === 'pull' ? 1 + 0.45 * u : 1)
  const rise = s.motion === 'rise' ? 0.22 * dist * u : 0
  const ratio = aspects[aspect]
  const gate = Math.min(20.25, 36 / ratio)
  const fov = (2 * Math.atan(gate / (2 * s.lens))) / rad
  const width = (dist * gate * ratio) / s.lens
  const ease = clamp((width - 3.5) / 5.3, 0, 1)
  const dx = 0.9 * ease * ease * (3 - 2 * ease)
  const pan = s.motion === 'track' ? (u - 0.5) * width * 0.22 : 0
  const x = Math.sin(angle),
    z = Math.cos(angle)
  return {
    fov,
    ratio,
    eye: [
      x * dist * Math.cos(el) + z * pan,
      Math.max(0.25, s.targetY + dist * Math.sin(el) + rise),
      z * dist * Math.cos(el) - x * pan,
    ],
    target: [z * (dx + pan), s.targetY, -x * (dx + pan)],
  }
}
