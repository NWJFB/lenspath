import { grading, readGrade } from './film.js'

const channels = ['exposure', 'warmth', 'contrast', 'saturation', 'split', 'lift']
const clip = (x) => Math.min(1, Math.max(0, x))
const linear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const encode = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)

// Match the pointwise, display-referred portion of grade.js. A LUT can't encode
// spatial effects (depth, vignette or temporal grain).
export function transformRGB(rgb, grade) {
  const e = 2 ** ((grade.exposure || 0) * 0.0165)
  const w = (grade.warmth || 0) / 100
  const color = rgb.map((c, i) => encode(linear(c) * e * (1 + w * [0.43, 0.04, -0.44][i])))
  const gray = color[0] * 0.2126 + color[1] * 0.7152 + color[2] * 0.0722
  const u = clip((gray - 0.21) / 0.62)
  const t = u * u * (3 - 2 * u)
  return color.map((v, i) => {
    const c = v + ((v - gray) * (grade.saturation || 0)) / 100
    const duo = [-0.12, 0.031, 0.082][i] * (1 - t) + [0.13, 0.022, -0.105][i] * t
    return clip(
      (c - 0.45) * (1 + (grade.contrast || 0) / 100) +
        0.45 +
        (duo * (grade.split || 0)) / 100 +
        Math.max(0, 1 - gray) * 0.0055 * (grade.lift || 0),
    )
  })
}
export function cube(grade, size = 33) {
  if (![17, 33].includes(size)) throw Error('网格尺寸不支持')
  const g = readGrade(grade)
  const out = ['TITLE "Lenspath sRGB"', 'LUT_3D_SIZE ' + size, 'DOMAIN_MIN 0 0 0', 'DOMAIN_MAX 1 1 1']
  for (let b = 0; b < size; b++)
    for (let y = 0; y < size; y++)
      for (let r = 0; r < size; r++)
        out.push(
          transformRGB(
            [r, y, b].map((c) => c / (size - 1)),
            g,
          )
            .map((c) => c.toFixed(6))
            .join(' '),
        )
  return out.join('\n') + '\n'
}
export function pixels(data) {
  const list = []
  for (let i = 0; i < data.length; i += 4)
    if (data[i + 3] >= 128) list.push([data[i] / 255, data[i + 1] / 255, data[i + 2] / 255])
  if (!list.length) throw Error('画面没有可用的不透明像素')
  return list
}
function stats(samples, grade) {
  let y = 0,
    y2 = 0,
    chroma = 0,
    wb = 0,
    wby = 0,
    green = 0
  const n = samples.length
  for (const rgb of samples) {
    const [r, g, b] = grade ? transformRGB(rgb, grade) : rgb
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b
    y += l
    y2 += l * l
    chroma += Math.max(r, g, b) - Math.min(r, g, b)
    wb += r - b
    wby += (r - b) * (l - 0.45)
    green += g - (r + b) / 2
  }
  return [y / n, Math.sqrt(Math.max(0, y2 / n - (y / n) ** 2)), chroma / n, wb / n, wby / n, green / n]
}
export function fitColor(source, reference) {
  const goal = stats(reference)
  const score = (g) => {
    const loss = stats(source, g).reduce((v, x, i) => v + [2, 1.6, 1, 1, 5, 0.5][i] * (x - goal[i]) ** 2, 0)
    return loss + Object.values(g).reduce((v, x) => v + 1e-7 * x * x, 0)
  }
  // Bounded coordinate descent, with smaller steps near the closest match.
  let best = {},
    cost = score(best)
  for (const step of [40, 24, 16, 10, 6, 4, 2, 1]) {
    for (const key of channels) {
      const [, lo, hi] = grading[key]
      const start = best[key] || 0
      for (const direction of [-1, 1]) {
        const candidate = { ...best, [key]: Math.max(lo, Math.min(hi, start + step * direction)) }
        const next = score(candidate)
        if (next < cost) {
          cost = next
          best = candidate
        }
      }
    }
  }
  return readGrade(best)
}
export function mixGrade(base, fit, percent) {
  const out = { ...base }
  for (const k of channels)
    out[k] = Math.round((base[k] || 0) + ((fit[k] || 0) - (base[k] || 0)) * clip(percent / 100))
  return readGrade(out)
}
