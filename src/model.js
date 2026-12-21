import {readGrade,venues} from './film.js'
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
export const total = (p) => p.shots.reduce((n, s) => n + Math.round(s.duration * 24), 0) / 24
export const seconds = (n) => +n.toFixed(3)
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
        name: '雪镜反光',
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

export const cameraFields = Object.keys(controls).filter((k) => k !== 'duration')
export const movement = (s) => (s.keys ? '关键帧' : motions[s.motion])
export const wrap = (deg) => ((deg + 540) % 360) - 180
const numbers = (value, lo, hi) => {
  if (!Number.isFinite(value) || value < lo || value > hi) throw Error('调度参数超出范围')
  return value
}
const code = (value) => {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(value)) throw Error('标识符无效')
  return value
}
function cast(actors) {
  if (
    !Array.isArray(actors) ||
    actors.length < 1 ||
    actors.length > 4 ||
    new Set(actors.map((a) => a.id)).size !== actors.length
  )
    throw Error('角色列表无效')
  return actors.map((a) => {
    if (typeof a.visible !== 'boolean') throw Error('角色可见性无效')
    return {
      id: code(a.id),
      asset: code(a.asset),
      name: plainText(a.name, 20),
      ...(a.continuity!==undefined?{continuity:plainText(a.continuity,280)}:{}),
      height: numbers(a.height, 0.2, 8),
      visible: a.visible,
      x: numbers(a.x, -10, 10),
      z: numbers(a.z, -10, 10),
      yaw: numbers(a.yaw, -180, 180),
    }
  })
}
function extendShot(shot, s, actors) {
  for (const key of ['trim', 'cameraTrim']) {
    const range = s[key]
    if (range === undefined) continue
    if (!Array.isArray(range) || range.length !== 2 || numbers(range[0], 0, 1) >= numbers(range[1], 0, 1))
      throw Error('剪辑范围无效')
    shot[key] = [...range]
  }
  if(s.grade!==undefined)shot.grade=readGrade(s.grade)
  if(s.action!==undefined)shot.action=plainText(s.action,480)
  if(s.marker!==undefined)shot.marker=plainText(s.marker,60)
  if (s.line !== undefined) shot.line = plainText(s.line, 240)
  if (s.blocking !== undefined) {
    if (
      !Array.isArray(s.blocking) ||
      s.blocking.length > actors.length ||
      new Set(s.blocking.map((b) => b.id)).size !== s.blocking.length
    )
      throw Error('重复走位')
    shot.blocking = s.blocking.map((b) => {
      if (!actors.some((a) => a.id === b.id)) throw Error('走位目标不存在')
      return {
        id: b.id,
        x: numbers(b.x, -10, 10),
        z: numbers(b.z, -10, 10),
        yaw: numbers(b.yaw, -180, 180),
        toX: numbers(b.toX, -10, 10),
        toZ: numbers(b.toZ, -10, 10),
        toYaw: numbers(b.toYaw, -180, 180),
      }
    })
  }
  if (s.focus !== undefined) {
    if (!shot.blocking?.some((b) => b.id === s.focus)) throw Error('缺少跟随目标的走位')
    shot.focus = s.focus
  }
  if (s.keys !== undefined) {
    const ks = s.keys
    if (!Array.isArray(ks) || ks.length < 2 || ks.length > 8 || ks[0].t !== 0 || ks.at(-1).t !== 1)
      throw Error('关键帧须包含首尾')
    shot.keys = ks.map((k, i) => {
      const result = { t: numbers(k.t, 0, 1) }
      if (i && k.t <= ks[i - 1].t) throw Error('关键帧顺序错误')
      for (const field of cameraFields) {
        const [, , max] = controls[field]
        result[field] = numbers(k[field], controls[field][1], max)
      }
      return result
    })
  }
  return shot
}
export function actor(id, name, asset = 'explorer', x = 0, yaw = 0) {
  return { id, name, asset, x, z: 0, yaw, height: 1.9, visible: true }
}
export function upgrade(p) {
  return p.version === 2 ? p : { ...p, version: 2, set: 'desert', actors: [actor('a', '领航员')] }
}
export function mark(s, a) {
  s.blocking ??= []
  let b = s.blocking.find((item) => item.id === a.id)
  if (!b) {
    const { id, x, z, yaw } = a
    b = { id, x, z, yaw, toX: x, toZ: z, toYaw: yaw }
    s.blocking.push(b)
  }
  return b
}
export function keyFrom(s, t) {
  const k = { t }
  for (const field of cameraFields) k[field] = s[field]
  return k
}
const smooth = (t) => t * t * (3 - 2 * t)
function remap(t, range) {
  const [from, to] = range ?? [0, 1]
  return t <= 0 ? from : t >= 1 ? to : from + (to - from) * t
}
export const actorTime = (s, t) => remap(t, s.trim)
export const clipTime = (s, t) => remap(t, s.cameraTrim)
export function actorPose(actor, shot, phase) {
  const mark = shot.blocking?.find((b) => b.id === actor.id)
  const { x, z, yaw } = mark ?? actor
  if (!mark) return { x, z, yaw }
  const u = smooth(actorTime(shot, phase))
  const turn = ((((mark.toYaw - yaw) % 360) + 540) % 360) - 180
  return {
    x: x + (mark.toX - x) * u,
    z: z + (mark.toZ - z) * u,
    yaw: ((((yaw + turn * u) % 360) + 540) % 360) - 180,
  }
}

export function detachBlocking(s, actors) {
  if (!s.trim) return
  for (const a of actors) {
    const b = s.blocking?.find((m) => m.id === a.id)
    if (!b) continue
    const start = actorPose(a, s, 0),
      end = actorPose(a, s, 1)
    Object.assign(b, start, { toX: end.x, toZ: end.z, toYaw: end.yaw })
  }
  delete s.trim
}

export function localKeys(s) {
  if (!s.keys || !s.cameraTrim) return s.keys
  const [from, to] = s.cameraTrim
  return [
    keyFrom(cameraAt(s, 0), 0),
    ...s.keys.filter((k) => k.t > from && k.t < to).map((k) => keyFrom(k, (k.t - from) / (to - from))),
    keyFrom(cameraAt(s, 1), 1),
  ]
}
export function detachCamera(s) {
  if (s.keys) s.keys = localKeys(s)
  delete s.cameraTrim
}
export function cameraAt(s, t) {
  if (!s.keys) return s
  t = clipTime(s, t)
  const i = Math.max(
    1,
    s.keys.findIndex((k) => k.t >= t),
  )
  const a = s.keys[i - 1],
    b = s.keys[i]
  if (t === a.t) return a
  if (t === b.t) return b
  const u = (t - a.t) / (b.t - a.t)
  const w = u * u * (3 - 2 * u)
  const out = { t }
  for (const field of cameraFields) out[field] = a[field] + (b[field] - a[field]) * w
  out.azimuth = wrap(a.azimuth + wrap(b.azimuth - a.azimuth) * w)
  return out
}
export function initKeys(s, zoom = false) {
  delete s.cameraTrim
  const a = keyFrom(s, 0),
    b = keyFrom(s, 1)
  if (zoom) {
    Object.assign(a, { lens: 32, distance: 3.2 })
    Object.assign(b, { lens: 80, distance: 8 })
  } else {
    if (s.motion === 'orbit') b.azimuth = wrap(s.azimuth + 65)
    if (s.motion === 'push' || s.motion === 'pull')
      b.distance = clamp(s.distance * (s.motion === 'push' ? 0.68 : 1.45), 1.5, 24)
    if (s.motion === 'rise') b.elevation = clamp(s.elevation + 12, -10, 65)
  }
  s.keys = [a, b]
  s.motion = 'still'
}
export function addKey(s, t) {
  detachCamera(s)
  const nearest = s.keys.find((k) => Math.abs(k.t - t) < 0.5 / (s.duration * 24))
  if (nearest) return nearest
  if (s.keys.length >= 8) return null
  const k = keyFrom(cameraAt(s, t), t)
  s.keys.push(k)
  s.keys.sort((a, b) => a.t - b.t)
  return k
}
export function nightDemo() {
  const p = upgrade(demo())
  p.title = '雨夜接头'
  p.set = 'city'
  p.actors = [actor('a', '林岚', 'explorer', -1.1, -90), actor('b', '周野', 'partner', 1.1, 90)]
  const [open, first, second, turn, end] = p.shots
  for (const s of p.shots) s.light = 'night'
  Object.assign(open, { name: '雨幕会合', distance: 8.5, lens: 34, azimuth: 0, elevation: 2, targetY: 1.23 })
  initKeys(open)
  Object.assign(mark(open, p.actors[0]), { x: -2.45 })
  Object.assign(mark(open, p.actors[1]), { x: 2.45 })
  for (const [i, s] of [first, second].entries()) {
    const a = p.actors[i]
    mark(s, a)
    Object.assign(s, {
      name: a.name + ' · 过肩',
      motion: 'still',
      focus: a.id,
      azimuth: i ? -75 : 62,
      elevation: 1,
      targetY: 1.52,
      lens: 58,
      distance: 3.4,
      line: i ? '周野：最后一班，去城外。' : '林岚：车还会来吗？',
    })
  }
  Object.assign(turn, {
    name: '无人区信号',
    motion: 'still',
    azimuth: -36,
    elevation: 3,
    lens: 30,
    distance: 4.8,
    targetY: 1.14,
  })
  initKeys(turn)
  Object.assign(turn.keys[1], { azimuth: 36, elevation: 19, distance: 7.3, lens: 39 })
  Object.assign(end, { name: '消失在霓虹里', distance: 7.6, elevation: 4, lens: 32, targetY: 1.3 })
  for (const a of p.actors) Object.assign(mark(end, a), { yaw: 0, toYaw: 0, toZ: -4.5 })
  return p
}

// Gate imports and stored drafts through the same allowlist. Do not merge untrusted keys.
function plainText(s, max) {
  if (typeof s !== 'string' || !s.trim() || s.length > max || /[\x00-\x1f\x7f]/.test(s))
    throw Error('名称为空、过长或含控制字符')
  return s.trim()
}
export function parseProject(raw) {
  if (typeof raw !== 'string' || raw.length > 262144) throw Error('工程文件过大')
  const p = JSON.parse(raw)
  if (
    ![1, 2].includes(p?.version) ||
    (p.version === 1 && raw.length > 65536) ||
    typeof p.aspect !== 'string' ||
    !Object.hasOwn(aspects, p.aspect) ||
    !Array.isArray(p.shots) ||
    p.shots.length < 1 ||
    p.shots.length > limit
  )
    throw Error('工程版本、画幅或镜头数量不受支持')
  const actors = p.version === 2 ? cast(p.actors) : null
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
      if (actors && key === 'duration') {
        const frames = numbers(value, 1 / 24, 15) * 24
        if (Math.abs(frames - Math.round(frames)) > 1e-7) throw Error('时长需对齐 24 fps')
        shot[key] = Math.round(frames) / 24
        continue
      }
      if (!Number.isFinite(value) || value < lo || value > hi || (step === 1 && !Number.isInteger(value)))
        throw Error(label + ' 超出范围')
      shot[key] = value
    }
    return actors ? extendShot(shot, s, actors) : shot
  })
  if (actors) {
    if (typeof p.set!=='string'||!Object.hasOwn(venues,p.set)) throw Error('未知场景')
    return { version: 2, title: plainText(p.title, 40), set: p.set, actors, aspect: p.aspect, shots,...(p.styleNote!==undefined?{styleNote:plainText(p.styleNote,400)}:{}) }
  }
  return { version: 1, title: plainText(p.title, 40), aspect: p.aspect, shots }
}

export function locate(shots, time) {
  let start = 0
  for (let i = 0; i < shots.length; i++) {
    const d = Math.round(shots[i].duration * 24)
    if (time * 24 + 1e-9 < start + d || i === shots.length - 1)
      return { index: i, phase: clamp((time * 24 - start) / d, 0, 1) }
    start += d
  }
}

// A 36 mm horizontal film gate at 16:9. Wider ratios crop vertically.
// Portrait and square crop the sides to keep subject height predictable.
export function pose(s, phase, aspect) {
  const rad = Math.PI / 180
  const u = smooth(clipTime(s, phase)),
    walk = smooth(actorTime(s, phase))
  const focus = s.blocking?.find((b) => b.id === s.focus)
  const tx = focus ? focus.x + (focus.toX - focus.x) * walk : 0,
    tz = focus ? focus.z + (focus.toZ - focus.z) * walk : 0
  if (s.keys) s = { ...s, ...cameraAt(s, phase), motion: 'still' }
  const angle = (s.azimuth + (s.motion === 'orbit' ? 65 * u : 0)) * rad
  const el = s.elevation * rad
  const dist = s.distance * (s.motion === 'push' ? 1 - 0.32 * u : s.motion === 'pull' ? 1 + 0.45 * u : 1)
  const rise = s.motion === 'rise' ? 0.22 * dist * u : 0
  const ratio = aspects[aspect]
  const gate = Math.min(20.25, 36 / ratio)
  const fov = (2 * Math.atan(gate / (2 * s.lens))) / rad
  const width = (dist * gate * ratio) / s.lens
  const ease = clamp((width - 3.5) / 5.3, 0, 1)
  const dx = focus || s.keys ? 0 : 0.9 * ease * ease * (3 - 2 * ease)
  const pan = s.motion === 'track' ? (u - 0.5) * width * 0.22 : 0
  const x = Math.sin(angle),
    z = Math.cos(angle)
  return {
    fov,
    ratio,
    eye: [
      tx + x * dist * Math.cos(el) + z * pan,
      Math.max(0.25, s.targetY + dist * Math.sin(el) + rise),
      tz + z * dist * Math.cos(el) - x * pan,
    ],
    target: [tx + z * (dx + pan), s.targetY, tz - x * (dx + pan)],
  }
}
