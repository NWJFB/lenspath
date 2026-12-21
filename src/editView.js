import { clipGain } from './editModel.js'

export const filters = {
  none: 'none',
  warm: 'sepia(.32) saturate(1.18)',
  cool: 'hue-rotate(20deg) saturate(.8)',
  mono: 'grayscale(1)',
}
export const dimensions = (aspect, longEdge) =>
  aspect === '1:1'
    ? [longEdge, longEdge]
    : aspect === '9:16'
      ? [(longEdge * 9) / 16, longEdge]
      : [longEdge, (longEdge * 9) / 16]
export const liveAt = (clip, frame) => clip.start <= frame && frame < clip.start + clip.frames
function title(ctx, c, w, h) {
  const size = (h * c.fontSize) / 100
  ctx.font = '650 ' + size + 'px "PingFang SC","Microsoft YaHei",sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.lineWidth = size * 0.09
  ctx.strokeStyle = '#050508de'
  ctx.fillStyle = c.color
  const lines = []
  for (const para of c.text.split('\n')) {
    let line = ''
    for (const char of para) {
      if (line && ctx.measureText(line + char).width > w * 0.92) {
        lines.push(line)
        line = ''
      }
      line += char
    }
    lines.push(line)
  }
  lines.forEach((s, i) => {
    const y = c.y * h + (i - (lines.length - 1) / 2) * size * 1.25
    ctx.strokeText(s, c.x * w, y)
    ctx.fillText(s, c.x * w, y)
  })
}
// Render into a back buffer. A decoder seek must never expose a half-rendered frame.
export async function composite(canvas, clips, assets, frame) {
  const ctx = canvas.getContext('2d'),
    { width: w, height: h } = canvas
  ctx.fillStyle = '#08090b'
  ctx.fillRect(0, 0, w, h)
  for (const lane of ['V1', 'V2', 'T1']) {
    const c = clips.find((c) => c.track === lane && liveAt(c, frame))
    if (!c) continue
    const local = frame - c.start
    ctx.save()
    try {
      ctx.globalAlpha = c.opacity * clipGain(c, local)
      if (lane === 'T1') title(ctx, c, w, h)
      else {
        const a = assets[c.asset],
          pic = await a.frame(Math.min(a.frames - 1, c.offset + local * c.speed))
        if (!pic) throw Error('视频帧不可用，请检查素材。')
        const s = (c.fit === 'cover' ? Math.max : Math.min)(w / a.width, h / a.height) * c.scale
        const dw = a.width * s,
          dh = a.height * s
        ctx.filter = filters[c.filter]
        ctx.drawImage(pic, c.x * w - dw / 2, c.y * h - dh / 2, dw, dh)
      }
    } finally {
      ctx.restore()
    }
  }
}

export function waveform(canvas, buffer, offset = 0, end = buffer.duration * 24) {
  const w = canvas.width,
    h = canvas.height,
    ctx = canvas.getContext('2d')
  const data = buffer.getChannelData(0),
    step = (((end - offset) / w) * buffer.sampleRate) / 24
  ctx.fillStyle = '#90d2b8'
  const stepX = w > 160 ? 3 : 1
  for (let x = 0; x < w; x += stepX) {
    const a = Math.floor((offset * buffer.sampleRate) / 24 + x * step),
      b = Math.min(data.length, Math.ceil(a + step * stepX))
    let peak = 0
    for (let j = a; j < b; j += Math.max(1, Math.floor((step * stepX) / 110)))
      peak = Math.max(peak, Math.abs(data[j]))
    const v = Math.max(1, Math.round(Math.sqrt(peak) * h * 0.95))
    ctx.fillRect(x, (h - v) / 2, Math.max(1, stepX - 1), v)
  }
}
