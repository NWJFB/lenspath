import { venues } from './film.js'
import {
  clamp,
  initKeys,
  keyFrom,
  wrap,
  cameraAt,
  cameraFields,
  mark,
  nightDemo,
  demo,
  upgrade,
} from './model.js'
export const rigNames = {
  advance: '缓慢逼近',
  reveal: '拉开揭示',
  rise: '贴地升起',
  reverse: '越肩回望',
  sweep: '弧线环绕',
  dive: '高空俯冲',
  vertigo: '滑动变焦',
  surge: '急推急停',
  orbit: '半圈跟拍',
  breathe: '手持呼吸',
  pivot: '左右试探',
  portrait: '推入特写',
}
// Each move builds editable keys. Preserve blocking and dialogue, even on a cut shot.
export function rigFor(source, kind) {
  if (typeof kind !== 'string' || !Object.hasOwn(rigNames, kind)) throw Error('未知镜头预设')
  const s = structuredClone(source)
  const first = cameraAt(source, 0)
  delete s.cameraTrim
  delete s.keys
  for (const k of cameraFields)
    s[k] = Number.isInteger(first[k]) || ['targetY', 'distance'].includes(k) ? first[k] : Math.round(first[k])
  initKeys(s, kind === 'vertigo')
  if (kind === 'vertigo') return s
  const key = (t, d = 1, a = 0, e = 0, h = 0, l = 1) => ({
    ...keyFrom(s, t),
    azimuth: wrap(s.azimuth + a),
    distance: clamp(s.distance * d, 1.5, 24),
    elevation: clamp(s.elevation + e, -10, 65),
    lens: clamp(s.lens * l, 18, 120),
    targetY: clamp(s.targetY + h, 0.5, 1.9),
  })
  const paths = {
    advance: [key(0, 1.25), key(1, 0.72)],
    reveal: [key(0, 0.6), key(1, 1.6, 8, 4)],
    rise: [key(0, 1, 0, -9, -0.47), key(1, 1.1, 5, 21, 0.23)],
    reverse: [key(0, 1, -32), key(0.63, 0.73, 40, 2), key(1, 0.86, 78, 1)],
    sweep: [key(0, 1, -30, 5), key(1, 0.94, 30, -2)],
    dive: [key(0, 1.95, -19, 50), key(0.66, 1.09, -5, 9), key(1, 0.74, 0, 0)],
    surge: [key(0, 1.45), key(0.41, 0.78), key(0.58, 0.81), key(1, 0.77)],
    orbit: [key(0, 1, -88), key(1, 1, 88)],
    breathe: [
      key(0),
      key(0.18, 0.995, -0.6, 0.22, -0.025),
      key(0.4, 1.01, 0.9, -0.3, 0.02),
      key(0.64, 1.004, -0.43, 0.19, -0.01),
      key(0.87, 0.98, 0.67, 0.2, 0.025),
      key(1, 0.99),
    ],
    pivot: [key(0, 1, -17), key(0.55, 0.94, 16), key(1, 1, -8)],
    portrait: [key(0), key(1, 0.64, 0, 0, 0.26, 1.4)],
  }
  s.keys = paths[kind]
  return s
}
export function sampleProject(set) {
  if (typeof set !== 'string' || !Object.hasOwn(venues, set)) throw Error('未知场景')
  if (set === 'city') return nightDemo()
  if (set === 'desert') return upgrade(demo())
  if (set === 'glacier') return crossing()
  const p = upgrade(demo())
  p.set = set
  p.title = { villa: '潮水退去以前', orbital: '越过晨昏线', studio: '动作排练' }[set]
  p.actors[0].name = '领航员'
  const names = {
    villa: ['海平线', '落地窗前', '等一个答复'],
    orbital: ['第一次抵达', '穿过气闸', '最后的值班'],
    studio: ['观察站姿', '侧方跟随', '动作细节'],
  }[set]
  p.shots = names.map((name, i) => {
    const light = set === 'villa' ? 'dusk' : set === 'studio' ? 'day' : 'night'
    const s = {
      name,
      light,
      motion: 'still',
      duration: [4, 3, 3][i],
      lens: [34, 45, 64][i],
      targetY: [1.2, 1.18, 1.46][i],
      distance: [6.65, 5.2, 3.6][i],
      azimuth: [0, -22, 14][i],
      elevation: [1, 2, 1][i],
    }
    const b = mark(s, p.actors[0])
    if (i === 0) Object.assign(b, { x: -1.32, yaw: -80, toYaw: 0 })
    if (i > 0) s.focus = p.actors[0].id
    return rigFor(s, ['advance', 'sweep', 'breathe'][i])
  })
  return p
}

function crossing() {
  const p = upgrade(demo())
  p.title = '晨昏线'
  p.set = 'glacier'
  p.actors[0].name = '探险者'
  const key = (lens, distance, azimuth, elevation, targetY) => ({
    lens,
    distance,
    azimuth,
    elevation,
    targetY,
  })
  const cut = (name, duration, a, b, yaw, toYaw) => {
    const s = {
      name,
      duration,
      motion: 'still',
      light: 'day',
      ...a,
      keys: [
        { t: 0, ...a },
        { t: 1, ...b },
      ],
    }
    Object.assign(mark(s, p.actors[0]), { yaw, toYaw })
    return s
  }
  p.shots = [
    cut('冰湖尽头', 4, key(32, 11, -22, -2, 1.4), key(36, 8.6, -17, -3, 1.45), 0, 0),
    cut('风起', 3, key(42, 4.1, -16, -8, 1.18), key(52, 3.6, -12, -7, 1.3), 0, 8),
    cut('回望', 3, key(74, 2.66, 129, -7, 1.62), key(78, 2.5, 95, -5, 1.62), 8, 0),
    cut('晨昏线', 4, key(36, 6.4, 2, -4, 1.46), key(28, 14, 0, -1, 1.5), 0, 0),
  ]
  p.shots.forEach((s, i) => {
    s.grade = { vignette: 42, grain: 10, contrast: 6, blur: [7, 23, 78, 6][i] }
  })
  return p
}
