import { Vector3 } from 'three'
import { actorPose } from './actors.js'
import { controls, pose, upgrade } from './model.js'

const fps = 24
const up = new Vector3(0, 1, 0)

// Same Y-up lookAt and vertical gate as the renderer. Depth is measured along
// the optical axis, so points behind the lens can never count as visible.
function frame(shot, phase, aspect) {
  const { eye, target, fov, ratio } = pose(shot, phase, aspect)
  const origin = new Vector3(...eye)
  const forward = new Vector3(...target).sub(origin).normalize()
  const right = new Vector3().crossVectors(forward, up).normalize()
  const vertical = new Vector3().crossVectors(right, forward)
  const tangent = Math.tan((fov * Math.PI) / 360)
  const point = new Vector3()
  return (position, y, pad = 0) => {
    point.set(position.x, y, position.z).sub(origin)
    const depth = point.dot(forward)
    const halfHeight = depth * tangent
    return (
      depth > 0.04 &&
      depth < 500 &&
      Math.abs(point.dot(right)) + pad <= halfHeight * ratio &&
      Math.abs(point.dot(vertical)) + pad * 0.4 <= halfHeight
    )
  }
}

function axisSide(eye, a, b) {
  const x = b.x - a.x,
    z = b.z - a.z
  const span = Math.hypot(x, z)
  if (span < 0.15) return 0
  const signed = (x * (eye[2] - a.z) - z * (eye[0] - a.x)) / span
  // A cut through an almost head-on angle can intentionally reset the axis.
  return Math.abs(signed) < 0.12 ? 0 : Math.sign(signed)
}

function checkCut(previous, next, actors, aspect, report) {
  const phase = 1 - 1 / (previous.duration * fps)
  const cameraA = pose(previous, phase, aspect).eye
  const cameraB = pose(next, 0, aspect).eye
  const from = actors.map((a) => actorPose(a, previous, phase))
  const to = actors.map((a) => actorPose(a, next, 0))
  let jump = 0.75,
    name
  for (const [i, a] of actors.entries()) {
    const d = Math.hypot(from[i].x - to[i].x, from[i].z - to[i].z)
    if (d > jump) {
      name = a.name
      jump = d
    }
  }
  if (name) report(0, name + ' 切镜时跳位 ' + jump.toFixed(1) + ' 米')
  for (let i = 0; i < actors.length; i++) {
    for (let j = i + 1; j < actors.length; j++) {
      // Swapping the subjects at the cut is a blocking jump, not a camera reversal.
      const before = axisSide(cameraA, from[i], from[j])
      const after = axisSide(cameraB, to[i], to[j])
      if (before * after < 0 && before * axisSide(cameraB, from[i], from[j]) < 0) {
        report(0, '机位越过 180° 轴线（' + actors[i].name + '、' + actors[j].name + '）')
        return
      }
    }
  }
}

export function review(project) {
  const { actors, shots, aspect } = project.actors ? project : upgrade(project)
  const cast = actors.filter((a) => a.visible !== false)
  const warnings = []
  if (!cast.length) return warnings
  shots.forEach((s, index) => {
    const report = (phase, message) => warnings.push({ index, phase, message })
    if (index) checkCut(shots[index - 1], s, cast, aspect, report)
    const focus = cast.find((a) => a.id === s.focus)
    const subjects = focus ? [focus] : cast
    const count = s.duration * fps
    for (let i = 0; i < count; i++) {
      const t = i / count
      const inside = frame(s, t, aspect)
      if (
        subjects.some((a) => {
          const p = actorPose(a, s, t)
          return inside(p, a.height * 0.9) || inside(p, a.height * 0.67)
        })
      )
        continue
      report(t, focus ? '跟随目标「' + focus.name + '」头胸均出画' : '所有可见角色的头胸均出画')
      break
    }
  })
  return warnings
}

// Try one common dolly-back factor first, then shorten all lenses together.
// For keys already at the control limits, try compressing the parameter range.
// Test the actual 24 fps frames plus every authored key and the exact end pose.
export function fitAll(project, index) {
  const { actors, shots, aspect } = project.actors ? project : upgrade(project)
  const cast = actors.filter((a) => a.visible !== false)
  const source = shots[index]
  if (!source || !cast.length) return null
  const shot = structuredClone(source)
  const originals = source.keys || [source]
  const edits = shot.keys || [shot]
  const n = shot.duration * fps
  const times = new Set([0, 1, ...originals.map((k) => k.t ?? 0)])
  for (let i = 1; i < n; i++) times.add(i / n)
  const samples = Array.from(times, (t) => ({
    t,
    positions: cast.map((a) => ({ p: actorPose(a, source, t), h: a.height })),
  }))
  const fits = () =>
    samples.every(({ t, positions }) => {
      const inside = frame(shot, t, aspect)
      // Leave room for a shoulder or backpack even at a full profile angle.
      return positions.every(({ p, h }) => inside(p, 0, h * 0.27) && inside(p, h, h * 0.27))
    })
  if (fits()) return shot
  const maxDist = controls.distance[2],
    minLens = controls.lens[1]
  const dolly = Math.min(...originals.map((k) => maxDist / k.distance))
  const zoom = Math.min(...originals.map((k) => k.lens / minLens))
  function adjust(amount, compress) {
    const factor = 1 + (dolly * zoom - 1) * amount
    for (const [i, k] of originals.entries()) {
      const distance = compress
        ? k.distance + (maxDist - k.distance) * amount
        : k.distance * Math.min(dolly, factor)
      const lens = compress ? k.lens + (minLens - k.lens) * amount : k.lens / Math.max(1, factor / dolly)
      edits[i].distance = Math.min(maxDist, Math.ceil(distance * 100 - 1e-8) / 100)
      edits[i].lens = Math.max(minLens, Math.floor(lens + 1e-8))
    }
    return fits()
  }
  const compress = !adjust(1, false)
  if (compress && (!source.keys || !adjust(1, true))) return null
  let lo = 0,
    hi = 1
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2
    if (adjust(mid, compress)) hi = mid
    else lo = mid
  }
  adjust(hi, compress)
  if (shot.keys) {
    shot.lens = shot.keys[0].lens
    shot.distance = shot.keys[0].distance
  }
  return shot
}
