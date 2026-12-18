import { clamp, frameTime, two, upgrade } from './model.js'

// Audio transients and manual marks are absolute frame positions at 24 fps.
export function beatGrid(bpm, step, length, start = 0) {
  if (!Number.isFinite(bpm) || bpm < 30 || bpm > 300 || ![0.5, 1, 2, 4, 8, 16].includes(step)) return []
  if (!Number.isInteger(length) || length < 1 || length > 24 * 600 || !Number.isInteger(start) || start < 0)
    return []
  const gap = (1440 * step) / bpm,
    marks = []
  for (let n = start ? 0 : 1; ; n++) {
    // Round each absolute time, avoiding cumulative drift at fractional frame intervals.
    const f = Math.round(start + n * gap)
    if (f > length) return marks
    marks.push(f)
  }
}

export function guessTempo(attacks) {
  if (attacks.length < 4) return null
  const histogram = new Map()
  for (let i = 1; i < attacks.length; i++) {
    let interval = attacks[i] - attacks[i - 1]
    if (interval < 4 || interval > 48) continue
    while (interval < 9) interval *= 2
    while (interval > 20) interval /= 2
    const key = Math.round(interval)
    histogram.set(key, (histogram.get(key) ?? 0) + 1)
  }
  const [best, votes] = [...histogram.entries()].sort((a, b) => b[1] - a[1])[0] || []
  if (!best || votes < 2 || votes * 5 < attacks.length - 1) return null
  // Average adjacent intervals to recover tempos falling between two frame rates.
  let sum = 0,
    count = 0
  for (const [gap, n] of histogram)
    if (Math.abs(gap - best) <= 1) {
      sum += n * gap
      count += n
    }
  return Math.round((1440 * count) / sum)
}

export function planMusicCuts(source, markers) {
  const project = structuredClone(upgrade(source))
  const marks = [...new Set(markers.filter((f) => Number.isSafeInteger(f) && f > 0))].sort((a, b) => a - b)
  let cursor = 0
  const shots = project.shots.map((s, i) => {
    const start = cursor,
      previous = Math.round(s.duration * 24)
    const goal = marks[i] ?? null
    const frames = goal == null ? previous : clamp(goal - start, 1, 360)
    s.duration = frames / 24
    cursor += frames
    return { start, end: cursor, frames, previous, goal, error: goal == null ? null : cursor - goal }
  })
  return { project, shots, marks, total: cursor }
}

function quoted(s) {
  return '"' + (/^\s*[=+\-@]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"'
}
export function cueCSV({ project, shots, marks }) {
  const rows = ['序号,标记帧,标记时码(24fps),镜头名,起始帧,结束帧(不含),实际结束时码(24fps),时长帧,偏差帧']
  for (let i = 0; i < Math.max(shots.length, marks.length); i++) {
    const s = shots[i],
      cue = marks[i]
    rows.push(
      [
        two(i + 1),
        cue,
        cue ? '00:' + frameTime(cue / 24) : '',
        s ? quoted(project.shots[i].name) : '',
        s?.start,
        s?.end,
        s ? '00:' + frameTime(s.end / 24) : '',
        s?.frames,
        s?.error,
      ].join(','),
    )
  }
  return '\ufeff' + rows.join('\r\n') + '\r\n'
}
