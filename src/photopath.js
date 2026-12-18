import { clamp } from './model.js'

export const paths = { push: '推进', pull: '拉远', right: '右移', left: '左移', up: '上移', down: '下移' }
export const speeds = { smooth: '缓入缓出', linear: '匀速', accelerate: '渐快', decelerate: '渐慢' }

// Coordinates are in decoded source pixels, before any display scaling.
export function frameBox(w, h, ratio, cx, cy, width) {
  if (![w, h, ratio, cx, cy, width].every(Number.isFinite) || Math.min(w, h, ratio, width) <= 0)
    throw Error('取景框尺寸无效')
  width = Math.min(w, h * ratio, width)
  const height = width / ratio
  return {
    x: clamp(cx - width / 2, 0, Math.max(0, w - width)),
    y: clamp(cy - height / 2, 0, Math.max(0, h - height)),
    width,
    height,
  }
}

export function presetBoxes(w, h, ratio, name) {
  const box = (s, x, y) => frameBox(w, h, ratio, w * x, h * y, Math.min(w, h * ratio) * s)
  if (name === 'push' || name === 'pull') {
    const pair = [box(0.94, 0.5, 0.5), box(0.51, 0.5, 0.57)]
    return name === 'push' ? pair : pair.reverse()
  }
  const pair =
    name === 'left' || name === 'right'
      ? [box(0.68, 0.35, 0.5), box(0.68, 0.65, 0.5)]
      : [box(0.68, 0.5, 0.35), box(0.68, 0.5, 0.65)]
  return name === 'left' || name === 'up' ? pair.reverse() : pair
}

// Sample the first and last frames exactly. Interpolating every edge with
// the same weight preserves the aspect ratio and keeps each crop in bounds.
export function samplePhoto([a, b], frame, frames, easing) {
  const t = clamp(frame / Math.max(1, frames - 1), 0, 1)
  if (t === 0) return { ...a }
  if (t === 1) return { ...b }
  let u = t
  if (easing === 'smooth') u = t * t * (3 - 2 * t)
  if (easing === 'accelerate') u = t * t
  if (easing === 'decelerate') u = t * (2 - t)
  const mix = (k) => a[k] + (b[k] - a[k]) * u
  return { x: mix('x'), y: mix('y'), width: mix('width'), height: mix('height') }
}

export function photoPrompt({ boxes: [a, b], aspect, duration, easing }) {
  const shift = (axis, size) => (b[axis] - a[axis] + (b[size] - a[size]) / 2) / a[size]
  const x = shift('x', 'width'),
    y = shift('y', 'height'),
    zoom = a.width / b.width
  const move = []
  const horizontal = Math.abs(x) <= 0.001 ? '' : x > 0 ? '右' : '左'
  const vertical = Math.abs(y) <= 0.001 ? '' : y > 0 ? '下' : '上'
  if (horizontal || vertical) move.push('向' + horizontal + vertical + '移')
  if (Math.abs(zoom - 1) > 0.005)
    move.push((zoom > 1 ? '推进' : '拉远') + '至起幅倍率的 ' + zoom.toFixed(2) + ' 倍')
  const path = move.length ? move.join('，同时') + '，' + speeds[easing] : '保持固定构图'
  return (
    aspect +
    '，' +
    duration +
    ' 秒，一镜到底。以 start.png 为首帧，' +
    path +
    '，在 end.png 构图上结束。保持主体外观、场景细节与光向连续，避免跳切和额外视差。'
  )
}
