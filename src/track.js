// A pose is hip-relative. Preserve its 3D orientation and recover approximate
// stage travel separately from the image. All frame data stays in this module.
const add = (a, b) => a.map((v, i) => v + b[i])
const sub = (a, b) => a.map((v, i) => v - b[i])
const mul = (a, s) => a.map((v) => v * s)
const norm = (v) => Math.hypot(...v)
const mid = (a, b) => mul(add(a, b), 0.5)
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
const unit = (v, fallback) => (norm(v) > 1e-5 ? mul(v, 1 / norm(v)) : fallback)
const quantile = (values, q = 0.5) => {
  const good = values.filter(Number.isFinite).sort((a, b) => a - b)
  return good[Math.floor((good.length - 1) * q)]
}

// Fill interior gaps with time-linear interpolation and hold the closest
// observation at either edge. Missing joints are handled independently.
function series(values, smoothing, threshold = 0.2) {
  const first = values.findIndex(Boolean)
  if (first < 0) return null
  const filled = values.slice()
  filled.fill(values[first], 0, first)
  let last = first
  for (let i = first + 1; i < values.length; i++) {
    if (!values[i]) continue
    for (let j = last + 1; j < i; j++) {
      const t = (j - last) / (i - last)
      filled[j] = add(mul(values[last], 1 - t), mul(values[i], t))
    }
    last = i
  }
  filled.fill(values[last], last + 1)
  // A single displaced point with two near-identical neighbours is usually
  // tracking noise. Leave fast motion intact when the neighbours move too.
  const clean = filled.map((p, i, a) => {
    if (!i || i === a.length - 1) return p
    const halfway = mid(a[i - 1], a[i + 1])
    const gap = norm(sub(a[i - 1], a[i + 1]))
    return norm(sub(p, halfway)) > threshold + gap ? halfway : p
  })
  return clean.map((p, i, a) => {
    if (!i || i === a.length - 1 || smoothing === 0) return p
    const halfway = mid(a[i - 1], a[i + 1])
    const alpha = 0.5 * smoothing
    return add(mul(p, 1 - alpha), mul(halfway, alpha))
  })
}

function points(list, aspect, other) {
  if (!Array.isArray(list) || list.length !== 33) return null
  const image = aspect !== null
  const p = Array.from({ length: 33 }, (_, i) => {
    const v = list[i]
    if (!v) return null
    const { x, y, z = 0 } = v
    const score = Math.min(v.visibility ?? 1, other?.[i]?.visibility ?? 1)
    if (![x, y, z, score].every(Number.isFinite) || score < 0.35) return null
    const point = [x * (aspect ?? 1), -y, -z * (aspect ?? 1)]
    if (image ? x < -0.3 || x > 1.3 || y < -0.3 || y > 1.3 || Math.abs(z) > 5 : norm(point) > 3) return null
    return point
  })
  if (![11, 12, 23, 24].every((i) => p[i])) return null
  const hips = mid(p[23], p[24])
  const spine = sub(mid(p[11], p[12]), hips)
  const trunk = norm(spine)
  const flat = Math.hypot(spine[0], spine[1])
  if (image ? flat < 0.018 || flat > 1.4 : trunk < 0.15 || trunk > 1.25) return null
  return { p, hips, trunk, flat }
}

function observation(sample) {
  if (!sample) return null
  const aspect = sample.aspect ?? 1
  const image =
    Number.isFinite(aspect) && aspect > 0 && aspect <= 10 ? points(sample.landmarks, aspect) : null
  const world = points(sample.worldLandmarks, null, sample.landmarks)
  if (!world && !image) return null
  return { image, world }
}

// Bone lengths come from the whole take. The reference proportions constrain
// implausible estimates and supply a rest direction if a limb is always hidden.
const bones = [
  [11, 13, 0.32, 0.08, -0.31, 0],
  [12, 14, 0.32, -0.08, -0.31, 0],
  [13, 15, 0.27, 0, -0.26, 0.04],
  [14, 16, 0.27, 0, -0.26, 0.04],
  [23, 25, 0.445, 0, -0.44, 0.04],
  [24, 26, 0.445, 0, -0.44, 0.04],
  [25, 27, 0.43, 0, -0.43, -0.04],
  [26, 28, 0.43, 0, -0.43, -0.04],
]
const tips = [
  [15, 17, 0.036, -0.089, 0.004],
  [16, 18, -0.036, -0.089, 0.004],
  [15, 19, 0.003, -0.105, 0.037],
  [16, 20, -0.003, -0.105, 0.037],
  [15, 21, -0.024, -0.066, 0.048],
  [16, 22, 0.024, -0.066, 0.048],
  [27, 29, 0, -0.067, -0.038],
  [28, 30, 0, -0.067, -0.038],
  [27, 31, 0, -0.067, 0.161],
  [28, 32, 0, -0.067, 0.161],
]
const face = [
  [0, 0, 0.107],
  [0.018, 0.042, 0.084],
  [0.032, 0.042, 0.08],
  [0.047, 0.04, 0.072],
  [-0.018, 0.042, 0.084],
  [-0.032, 0.042, 0.08],
  [-0.047, 0.04, 0.072],
  [0.082, 0.006, 0],
  [-0.082, 0.006, 0],
  [0.026, -0.033, 0.076],
  [-0.026, -0.033, 0.076],
]
function stabilize(rows) {
  const lengths = bones.map(([parent, child, reference]) => {
    const measured = quantile(
      rows.map((p) => (p[child] && p[parent] ? norm(sub(p[child], p[parent])) : null)),
    )
    return clamp(measured ?? reference, reference * 0.79, reference * 1.19)
  })
  for (const row of rows) {
    const source = row.slice()
    const axis = sub(row[11], row[12])
    const left = unit([axis[0], 0, axis[2]], [1, 0, 0])
    const forward = [-left[2], 0, left[0]]
    const offset = (x, y, z) => add(add(mul(left, x), mul(forward, z)), [0, y, 0])
    const head = add(mid(row[11], row[12]), [0, 0.185, 0])
    for (let i = 0; i < face.length; i++) {
      if (!row[i] || norm(sub(row[i], head)) > 0.46) row[i] = add(head, offset(...face[i]))
    }
    bones.forEach(([parent, child, , x, y, z], i) => {
      const fallback = unit(offset(x, y, z), [0, -1, 0])
      const delta = source[child] && source[parent] ? sub(source[child], source[parent]) : null
      const direction = delta ? unit(delta, fallback) : fallback
      row[child] = add(row[parent], mul(direction, lengths[i]))
    })
    for (const [parent, child, x, y, z] of tips) {
      const delta = source[child] && source[parent] ? sub(source[child], source[parent]) : null
      row[child] = add(row[parent], delta && norm(delta) < 0.3 ? delta : offset(x, y, z))
    }
  }
}

function stature({ p, trunk }) {
  const legs = []
  for (const side of [0, 1]) {
    const a = p[23 + side],
      b = p[25 + side],
      c = p[27 + side]
    if (b && c) legs.push(norm(sub(a, b)) + norm(sub(b, c)))
  }
  const leg = quantile(legs)
  // Head and ankle offsets together are roughly two thirds of a torso.
  return leg && leg > 0.45 && leg < 1.45 ? leg + trunk * 1.68 : trunk * 3.35
}

function motion(obs, scale, smoothing, travel) {
  const flatHeights = obs.map((s) => s?.image?.flat)
  const reference = quantile(flatHeights)
  if (!reference) return obs.map(() => [0, 0, 0])
  // Camera scale is estimated from the projected spine rather than the bounding
  // box. Lifting one arm or bending a knee must not move the entire performer.
  const meters =
    quantile(
      obs.map((s) =>
        s?.image && s.world && s.world.flat > 0.2 ? (scale * s.world.flat) / s.image.flat : null,
      ),
    ) ?? 0.54 / reference
  const hips = series(
    obs.map((s) => (s?.image ? [s.image.hips[0] * meters] : null)),
    smoothing,
    0.28,
  )
  const vertical = (ids) =>
    series(
      obs.map((s) => {
        if (!s?.image) return null
        const p = s.image.p
        const foot = ids.map((i) => p[i]?.[1]).filter(Number.isFinite)
        return foot.length ? [Math.min(...foot) * meters] : null
      }),
      smoothing,
      0.35,
    )
  // Track ankles and soles independently, since hiding toes should not
  // introduce a spurious step the height of the foot.
  const feet = vertical([29, 30, 31, 32])
  const ankles = vertical([27, 28])
  const base = feet
    ? quantile(
        feet.map((v) => v[0]),
        0.12,
      )
    : 0
  const ankleBase = ankles
    ? quantile(
        ankles.map((v) => v[0]),
        0.12,
      )
    : 0
  const perspective = series(
    obs.map((s) => {
      if (!s?.image) return null
      const correction = s.world ? s.world.flat / s.world.trunk : 1
      return [clamp((0.54 * correction) / s.image.flat, 0.5, 30)]
    }),
    1,
    1,
  )
  // Single-view depth is ambiguous. Ignore small apparent size changes and
  // limit larger depth shifts to a conservative range around the first pose.
  const depth = perspective.map((_, i, a) => {
    const radius = Math.min(4, Math.floor(a.length / 6))
    const segment = a.slice(Math.max(i - radius, 0), i + radius + 1)
    return segment.reduce((sum, v) => sum + v[0], 0) / segment.length
  })
  return obs.map((_, i) => {
    const delta = 1 - depth[i] / depth[0]
    const z = Math.sign(delta) * Math.min(1.6, Math.max(0, Math.abs(delta) - 0.06) * 3)
    const soleRise = feet ? feet[i][0] - base : 0
    const ankleRise = ankles ? ankles[i][0] - ankleBase : 0
    const rise = feet && ankles ? 0.62 * soleRise + 0.38 * ankleRise : soleRise + ankleRise
    const lift = clamp(rise - 0.009, 0, 1.65)
    return [travel ? clamp(hips[i][0] - hips[0][0], -8, 8) : 0, lift, travel ? z : 0]
  })
}

// An odd number of timeline frames leaves half a 12 Hz sample at the end.
// Count on the 24 fps grid to avoid rounding a full interval up by mistake.
export function sampleCount(duration, fps = 12) {
  if (
    !Number.isFinite(duration) ||
    duration < 0.5 ||
    duration > 15 ||
    Math.abs(duration * 24 - Math.round(duration * 24)) > 1e-7
  )
    throw Error('请选择 0.5 至 15 秒的片段，时长需对齐 24 fps。')
  if (!Number.isInteger(fps) || fps < 1 || fps > 60) throw Error('动作采样率应为 1 至 60 之间的整数。')
  return Math.ceil((Math.round(duration * 24) * fps) / 24)
}

export function solveTrack(
  samples,
  { duration, fps = 12, mirror = false, travel = true, smoothing = 0.5 } = {},
) {
  const count = sampleCount(duration, fps)
  if (!Array.isArray(samples) || samples.length !== count)
    throw Error('动作采样帧数不符，本片段需要 ' + count + ' 帧。')
  if (!Number.isFinite(smoothing) || smoothing < 0 || smoothing > 1) throw Error('平滑强度应在 0 到 1 之间。')
  const obs = Array.from(samples, observation)
  const detected = obs.filter(Boolean).length
  if (!detected) throw Error('未识别到有效的人体姿态，请选用单人全身入镜、光线充足的视频。')
  const body = quantile(obs.map((s) => (s?.world ? stature(s.world) : null)))
  const scale = body ? clamp(1.8 / body, 0.5, 2.5) : 1
  const movement = motion(obs, scale, smoothing, travel)
  const local = obs.map((s) => {
    if (!s) return null
    const pose = s.world ?? s.image
    const factor = s.world ? scale : 0.54 / pose.flat
    return pose.p.map((point) => {
      if (!point) return null
      const v = mul(sub(point, pose.hips), factor)
      return norm(v) < 1.9 ? v : null
    })
  })
  const joints = Array.from({ length: 33 }, (_, i) =>
    series(
      local.map((p) => p?.[i]),
      smoothing,
    ),
  )
  if (![11, 12, 23, 24].every((i) => joints[i])) throw Error('肩部或髋部定位异常，请选择身体轮廓清晰的视频。')
  const rows = obs.map((_, i) => joints.map((track) => track?.[i] ?? null))
  stabilize(rows)
  const frames = rows.map((p, i) => {
    const [x, y, z] = movement[i]
    const ground = Math.min(...p.slice(27, 33).map((v) => v[1]))
    const frame = p.map(([a, b, c]) => [(a + x) * (mirror ? -1 : 1), b - ground + y, c + z])
    // Reflect anatomy as well as coordinates so that a rig inferring local
    // forward from the shoulder axis keeps facing the camera.
    if (mirror) {
      for (let j = 1; j <= 3; j++) [frame[j], frame[j + 3]] = [frame[j + 3], frame[j]]
      for (let j = 7; j < 33; j += 2) [frame[j], frame[j + 1]] = [frame[j + 1], frame[j]]
    }
    return frame
  })
  return { duration, fps, frames, observed: obs.map(Boolean), detected, missing: obs.length - detected }
}
