// Adapted to integer 24 fps frames from OpenCut Classic, MIT.
// https://github.com/OpenCut-app/OpenCut/tree/238750c0250650f1254cf7a4738f8e8c8a0c268c/apps/web/src/timeline
// ruler-utils.ts, zoom-utils.ts, snapping/threshold.ts. See docs/OpenCut-LICENSE.txt.
const seconds = [1, 2, 3, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600].map((n) => 24 * n)
const marks = [1, 2, 3, 5, 10, 15, ...seconds]
export function rulerSteps(px) {
  const label = marks.find((n) => n >= 2 && n * px >= 120) || seconds.at(-1)
  const tick = marks.find((n) => n * px >= 18 && label % n === 0) || label
  return { label, tick }
}
export function zoomScale(fit, value) {
  const min = Math.max(0.02, Math.min(fit, 10))
  return min * (64 / min) ** Math.max(0, Math.min(1, value / 100))
}
export const snapDistance = (px) => 10 / px

// Absolute intervals, so moving a cut doesn't introduce timing drift.
export function voiceRegions(buffer, start, frames, thresholdDb = -40, gap = 12, pad = 3) {
  const limit = Math.min(buffer.length, Math.ceil(((start + frames) * buffer.sampleRate) / 24))
  const step = buffer.sampleRate / 24,
    level = 10 ** (thresholdDb / 10)
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i))
  const runs = []
  for (let f = 0; f < frames; f++) {
    const a = Math.floor((start + f) * step),
      b = Math.min(limit, Math.floor((start + f + 1) * step))
    let peak = 0
    for (const ch of channels) {
      let power = 0
      for (let j = a; j < b; j++) power += ch[j] * ch[j]
      peak = Math.max(peak, power / Math.max(1, b - a))
    }
    if (peak < level) continue
    const last = runs.at(-1)
    if (last && f - last.end < gap) last.end = f + 1
    else runs.push({ start: f, end: f + 1 })
  }
  return runs.map((r) => ({ start: Math.max(0, r.start - pad), end: Math.min(frames, r.end + pad) }))
}
