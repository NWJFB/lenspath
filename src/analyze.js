// All times here are integer frames on the *output* timeline. Decoding the
// source at those timestamps also works for variable frame rate video.
const W = 96,
  H = 64,
  pixels = W * H
const fps = 24,
  step = 4,
  minimum = 12
const clamp = (x, lo, hi) => Math.max(lo, Math.min(x, hi))
const median = (values) => {
  if (!values.length) return 0
  const v = values.sort((a, b) => a - b),
    m = v.length >> 1
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2
}

export function seek(video, t, signal) {
  signal?.throwIfAborted()
  if (!video.seeking && video.readyState >= 2 && Math.abs(video.currentTime - t) < 0.00001)
    return Promise.resolve()
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(Error('视频定位超时，请换用浏览器可解码的本地视频。')), 15000)
    const ready = () => {
      if (!video.seeking && video.readyState >= 2) finish()
    }
    const failed = () => finish(Error('视频解码失败，请检查文件或转换为 H.264 MP4。'))
    const abort = () => finish(signal.reason)
    function finish(error) {
      clearTimeout(timer)
      video.removeEventListener('seeked', ready)
      video.removeEventListener('loadeddata', ready)
      video.removeEventListener('error', failed)
      signal?.removeEventListener('abort', abort)
      if (error) reject(error)
      else resolve()
    }
    video.addEventListener('seeked', ready)
    video.addEventListener('loadeddata', ready)
    video.addEventListener('error', failed)
    signal?.addEventListener('abort', abort)
    try {
      video.currentTime = t
    } catch (e) {
      finish(e)
    }
  })
}

function summarize(rgba) {
  const gray = new Uint8Array(pixels)
  const hist = new Uint16Array(512)
  for (let i = 0, j = 0; i < pixels; i++, j += 4) {
    const r = rgba[j],
      g = rgba[j + 1],
      b = rgba[j + 2]
    gray[i] = (77 * r + 150 * g + 29 * b) >> 8
    hist[((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5)]++
  }
  return { gray, hist, rgba }
}

// Histogram change discounts motion within a shot. Pixel disagreement
// catches cuts between subjects in the same lighting and palette.
function change(a, b) {
  let delta = 0,
    hist = 0,
    area = 0
  for (let i = 0; i < a.hist.length; i++) hist += Math.abs(a.hist[i] - b.hist[i])
  for (let i = 0; i < a.rgba.length; i += 4) {
    const d =
      (Math.abs(a.rgba[i] - b.rgba[i]) +
        Math.abs(a.rgba[i + 1] - b.rgba[i + 1]) +
        Math.abs(a.rgba[i + 2] - b.rgba[i + 2])) /
      3
    delta += d
    if (d > 24) area++
  }
  const mean = delta / pixels
  return (mean / 130 + (0.155 * hist) / pixels + (0.21 * area) / pixels) * Math.min(1, mean / 16)
}

// Match a sparse grid of textured luminance patches. The parabolic offset
// measures slow moves that would round to zero on a 96-pixel thumbnail.
function match(a, b, x, y) {
  const k = y * W + x
  let lo = 255,
    hi = 0
  for (let j = k - 4 * W; j <= k + 4 * W; j += 2 * W)
    for (let p = j - 4; p <= j + 4; p += 2) {
      if (a[p] < lo) lo = a[p]
      if (a[p] > hi) hi = a[p]
    }
  if (hi - lo < 12) return
  function cost(dx, dy) {
    const d = dy * W + dx
    let v = 0
    for (let j = k - 4 * W; j <= k + 4 * W; j += 2 * W)
      for (let p = j - 4; p <= j + 4; p += 2) v += Math.abs(a[p] - b[p + d])
    return v / 25 + 0.045 * (dx * dx + dy * dy)
  }
  let best = cost(0, 0),
    bx = 0,
    by = 0
  if (best > 0.75) {
    for (let j = -6; j <= 6; j++)
      for (let i = -8; i <= 8; i++) {
        const c = cost(i, j)
        if (c < best) {
          best = c
          bx = i
          by = j
        }
      }
  }
  if (best > Math.max(8, (hi - lo) * 0.32)) return
  function sub(px, py) {
    const l = cost(bx - px, by - py),
      r = cost(bx + px, by + py)
    const curvature = l + r - 2 * best
    return curvature > 0.1 ? clamp((l - r) / 2 / curvature, -0.5, 0.5) : 0
  }
  return { x: x - W / 2, y: y - H / 2, dx: bx + sub(1, 0), dy: by + sub(0, 1) }
}

// Fit shared screen translation and radial expansion. Medians over widely
// separated patches resist a moving foreground. This is not a camera solve.
function flow(a, b, delta) {
  const vectors = []
  for (let y = 11; y <= 50; y += 13)
    for (const x of [13, 27, 41, 54, 68, 82]) {
      const v = match(a.gray, b.gray, x, y)
      if (v) vectors.push(v)
    }
  if (vectors.length < 5) return { x: 0, y: 0, z: 0, weight: delta < 0.025 ? 0.6 : 0 }
  const slopes = []
  for (let i = 1; i < vectors.length; i++)
    for (let j = 0; j < i; j++) {
      const u = vectors[i],
        v = vectors[j],
        x = u.x - v.x,
        y = u.y - v.y
      if (x * x + y * y > 22 * 22) slopes.push(((u.dx - v.dx) * x + (u.dy - v.dy) * y) / (x * x + y * y))
    }
  const z = median(slopes)
  const x = median(vectors.map((v) => v.dx - z * v.x)),
    y = median(vectors.map((v) => v.dy - z * v.y))
  const support = vectors.filter((v) => Math.hypot(v.dx - z * v.x - x, v.dy - z * v.y - y) < 0.85).length
  return { x, y, z: z * 26, weight: support / Math.max(11, vectors.length) }
}

function motionSummary(samples) {
  const rows = samples.slice(1).filter((v) => v.flow)
  if (!rows.length) return { motion: 'mixed', confidence: 0 }
  const active = rows.filter((v) => v.flow.weight >= 0.38)
  const fit = active.reduce((s, v) => s + v.flow.weight, 0) / rows.length
  const out = (motion, c) => ({ motion, confidence: Math.round(clamp(c, 0, 1) * 100) / 100 })
  if (fit < 0.29) return out('mixed', fit)
  const speeds = active.map(({ flow: { x, y, z } }) => Math.hypot(x, y, z))
  // Winsorize outlying matches so one bad frame cannot dominate the shot.
  const cap = Math.max(0.4, median([...speeds]) * 2)
  let tx = 0,
    ty = 0,
    tz = 0,
    norm = 0,
    sum = 0
  active.forEach(({ flow: { x, y, z, weight } }, i) => {
    const w = weight * Math.min(1, cap / Math.max(0.001, speeds[i]))
    tx += x * w
    ty += y * w
    tz += z * w
    norm += speeds[i] * w
    sum += weight
  })
  const peak = Math.max(Math.abs(tx), Math.abs(ty), Math.abs(tz))
  if (norm < sum * 0.16) {
    const large = rows.filter((v) => v.change > 0.075).length / rows.length
    return large > 0.3 ? out('mixed', fit * 0.6) : out('still', fit)
  }
  if (peak < norm * 0.52) return out('mixed', fit * (1 - peak / norm))
  const direction =
    peak === Math.abs(tz)
      ? tz > 0
        ? 'push'
        : 'pull'
      : peak === Math.abs(tx)
        ? tx > 0
          ? 'right'
          : 'left'
        : ty > 0
          ? 'down'
          : 'up'
  return out(direction, (fit * peak) / norm)
}

// Keep only a compact color sample, not video frames, between edits.
function swatches(rgba) {
  const colors = new Uint32Array(pixels / 16)
  let n = 0
  for (let y = 2; y < H; y += 4)
    for (let x = 2; x < W; x += 4) {
      const i = (y * W + x) * 4
      colors[n++] = (rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2]
    }
  return colors
}

function palette(samples) {
  const bins = new Map()
  for (const { colors } of samples)
    for (const rgb of colors) {
      const key = rgb & 0xf0f0f0
      let v = bins.get(key)
      if (!v) {
        v = [0, 0, 0, 0]
        bins.set(key, v)
      }
      v[0] += rgb >> 16
      v[1] += (rgb >> 8) & 255
      v[2] += rgb & 255
      v[3]++
    }
  const points = Array.from(bins.values(), ([r, g, b, w]) => [r / w, g / w, b / w, w]).sort(
    (a, b) => b[3] - a[3],
  )
  const distance = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2
  const groups = [points[0]]
  while (groups.length < Math.min(5, points.length)) {
    let best = -1,
      chosen
    for (const v of points) {
      const score = Math.sqrt(v[3]) * Math.min(...groups.map((g) => distance(v, g)))
      if (score > best) {
        chosen = v
        best = score
      }
    }
    groups.push(chosen)
  }
  for (let pass = 0; pass < 6; pass++) {
    const totals = groups.map(() => [0, 0, 0, 0])
    for (const v of points) {
      let d = Infinity,
        closest
      for (const [i, g] of groups.entries()) {
        const k = distance(g, v)
        if (k < d) {
          d = k
          closest = totals[i]
        }
      }
      for (let k = 0; k < 3; k++) closest[k] += v[k] * v[3]
      closest[3] += v[3]
    }
    totals.forEach(([r, g, b, w], i) => {
      if (w) groups[i] = [r / w, g / w, b / w, w]
    })
  }
  groups.sort((a, b) => b[3] - a[3])
  return Array.from(
    { length: 5 },
    (_, i) =>
      '#' +
      groups[Math.min(i, groups.length - 1)]
        .slice(0, 3)
        .map((n) => Math.round(n).toString(16).padStart(2, '0'))
        .join(''),
  )
}

function nearbyChanges(samples, i) {
  return median(
    samples
      .slice(Math.max(1, i - 4), i + 5)
      .filter((s) => s !== samples[i])
      .map((s) => s.change),
  )
}

function refinementWindows(samples, total) {
  const windows = []
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1].t,
      b = samples[i].t
    if (a >= total - minimum || b < minimum) continue
    const base = nearbyChanges(samples, i),
      peak = samples[i].change
    if (peak > 0.048 && peak > base * 1.23) windows.push({ a, b, base, rank: peak - 0.9 * base })
  }
  return windows
    .sort((a, b) => b.rank - a.rank)
    .slice(0, 90)
    .sort((a, b) => a.a - b.a)
}

function refine({ a, b, base }, frames) {
  let peak = 0,
    t
  const deltas = []
  for (let i = a; i <= b + 1; i++) {
    const d = change(frames.get(i - 1), frames.get(i))
    if (i > a && i <= b && d > peak) {
      peak = d
      t = i
    }
    deltas.push(d)
  }
  if (!t) return
  // A flash has a large change on each side but near-identical outer frames.
  const prev = deltas[t - a - 1],
    next = deltas[t - a + 1]
  if (
    (prev > peak * 0.55 && change(frames.get(t - 2), frames.get(t)) < peak * 0.5) ||
    (next > peak * 0.55 && change(frames.get(t - 1), frames.get(t + 1)) < peak * 0.5)
  )
    return
  const local = median(deltas)
  const score = peak - Math.max(local * 1.8, base * 0.71)
  if (score > 0) return { t, score }
}

export async function scanVideo(video, { start = 0, duration, signal, onProgress } = {}) {
  signal?.throwIfAborted()
  if (
    !video?.videoWidth ||
    !video.videoHeight ||
    !Number.isFinite(video.duration) ||
    !Number.isFinite(start) ||
    start < 0 ||
    !Number.isFinite(duration) ||
    duration < 1 / fps ||
    duration > 90 ||
    start + duration > video.duration + 0.001
  )
    throw Error('请选择视频内不超过 90 秒的有效片段。')
  const total = Math.round(duration * fps)
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw Error('当前浏览器无法读取参考帧。')
  ctx.imageSmoothingQuality = 'medium'
  video.pause()
  async function read(t) {
    // Seek just inside the frame to avoid rounding to the previous exposure.
    await seek(video, start + Math.min((t + 0.1) / fps, duration - 0.001), signal)
    signal?.throwIfAborted()
    ctx.drawImage(video, 0, 0, W, H)
    return summarize(ctx.getImageData(0, 0, W, H).data)
  }
  const samples = [],
    candidates = []
  const coarse = new Map()
  // 6 samples per second, plus the final frame. A second pass reads only
  // the neighborhoods of promising cuts at full timeline resolution.
  for (let t = 0; ; t = Math.min(total - 1, t + step)) {
    const current = await read(t),
      prev = coarse.get(t - step)
    coarse.set(t, current)
    const delta = prev ? change(prev, current) : 0
    samples.push({
      t,
      colors: swatches(current.rgba),
      change: delta,
      flow: prev ? flow(prev, current, delta) : null,
    })
    onProgress?.(Math.floor(0.75 * (t + 1)), total)
    if (t === total - 1) break
  }
  const windows = refinementWindows(samples, total)
  for (const [i, w] of windows.entries()) {
    const frames = new Map()
    for (let t = w.a - 1; t <= w.b + 1; t++) frames.set(t, coarse.get(t) ?? (await read(t)))
    const candidate = refine(w, frames)
    if (candidate) candidates.push(candidate)
    onProgress?.(Math.floor((0.75 + (0.25 * (i + 1)) / windows.length) * total), total)
  }
  signal?.throwIfAborted()
  onProgress?.(total, total)
  return { total, samples, candidates }
}

export function cutsFor(data, sensitivity = 50) {
  const threshold = 0.2 - 0.0016 * clamp(Number.isFinite(+sensitivity) ? +sensitivity : 50, 0, 100)
  const selected = []
  const ranked = data.candidates
    .filter((c) => c.score >= threshold && c.t >= minimum && c.t <= data.total - minimum)
    .sort((a, b) => b.score - a.score)
  for (const { t } of ranked) {
    if (selected.every((i) => Math.abs(i - t) >= minimum)) selected.push(t)
    if (selected.length === 35) break
  }
  return selected.sort((a, b) => a - b)
}

export function describeRange(data, from, to) {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to <= from || to > data.total)
    throw Error('镜头帧范围无效。')
  const samples = data.samples.filter((s) => s.t >= from && s.t < to)
  // A manually added section may be shorter than one sampling interval.
  if (!samples.length)
    samples.push(data.samples.reduce((a, b) => (Math.abs(a.t - from) <= Math.abs(b.t - from) ? a : b)))
  return { palette: palette(samples), ...motionSummary(samples) }
}
