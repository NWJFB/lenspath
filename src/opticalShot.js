import { initKeys } from './model.js'
export function applyOptics(project, index, lens, mode) {
  if (![18, 24, 35, 50, 85, 120].includes(lens) || !['dolly', 'fixed'].includes(mode))
    throw Error('不支持的镜头参数')
  const p = structuredClone(project),
    s = p.shots[index]
  delete s.cameraTrim
  delete s.keys
  s.motion = 'still'
  s.lens = lens
  s.distance = 5
  if (mode === 'dolly') {
    s.lens = lens === 35 ? 85 : 35
    s.distance = s.lens / 10
    initKeys(s)
    Object.assign(s.keys[1], { lens, distance: lens / 10 })
  }
  return p
}
