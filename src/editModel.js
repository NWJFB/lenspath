// The timeline uses half-open [start, start + frames) spans. Source offsets
// are in 24 fps units too, but can be fractional after a speed change.
const fps = 24
const rate = 48000
const limit = 5 * 60 * fps
const tracks = ['V1', 'V2', 'A1', 'A2', 'T1']
const end = (c) => c.start + c.frames
const frame = (n) => Number.isSafeInteger(n) && n >= 0
const between = (n, min, max) => Number.isFinite(n) && n >= min && n <= max
const idOK = (s) => typeof s === 'string' && !!s.trim()
const playable = (a) => a?.type === 'video' || a?.type === 'audio'
const sourceLength = (c, a) =>
  c.sourceSpan ?? Math.min(c.frames * c.speed, playable(a) ? a.frames - c.offset : Infinity)
const duration = (span, speed) => Math.max(1, Math.ceil(span / speed - 1e-8))

export const editLength = (clips) => clips.reduce((n, c) => Math.max(n, end(c)), 0)

export function makeClip(id, asset, track, start) {
  const overlay = track === 'V2'
  const title = track === 'T1'
  return {
    id,
    asset: asset?.id ?? '',
    track,
    start,
    frames: asset?.frames ?? 72,
    offset: 0,
    speed: 1,
    volume: 1,
    fadeIn: 0,
    fadeOut: 0,
    x: overlay ? 0.77 : 0.5,
    y: title ? 0.82 : overlay ? 0.23 : 0.5,
    scale: overlay ? 0.38 : 1,
    opacity: 1,
    fit: overlay ? 'contain' : 'cover',
    text: title ? '输入字幕' : '',
    color: '#ffffff',
    fontSize: 6,
    filter: 'none',
  }
}

function checkAsset(c, assets) {
  if (c.track === 'T1') {
    if (c.asset !== '') throw Error('字幕轨只接受文字。')
    return
  }
  if (!idOK(c.asset) || !assets || !Object.hasOwn(assets, c.asset)) throw Error('片段引用的素材不存在。')
  const a = assets[c.asset]
  if (!a || (a.id != null && a.id !== c.asset)) throw Error('素材编号不匹配。')
  if (c.track.startsWith('V')) {
    if (!['video', 'image'].includes(a.type)) throw Error('视频轨只接受视频或图片。')
  } else if (!playable(a) || (a.type === 'video' && a.audio === null)) {
    throw Error('声音轨需要音频或带原声的视频。')
  }
  if (!playable(a)) return
  if (!frame(a.frames) || a.frames < 1 || c.offset >= a.frames) throw Error('素材入点超出原片范围。')
  const span = sourceLength(c, a)
  if (!between(span, Number.EPSILON, a.frames - c.offset + 1e-8) || duration(span, c.speed) !== c.frames)
    throw Error('片段长度超出原素材，请缩短出点。')
}

export function checkEdit(clips, assets) {
  if (!Array.isArray(clips)) throw Error('剪辑清单格式错误。')
  if (clips.length > 120) throw Error('时间线最多容纳 120 个片段。')
  const ids = new Set()
  const last = new Map()
  for (const c of clips) {
    if (!c || !idOK(c.id) || ids.has(c.id)) throw Error('片段编号无效或重复。')
    ids.add(c.id)
    if (!tracks.includes(c.track)) throw Error('请选择有效的轨道。')
    if (!frame(c.start) || !frame(c.frames) || c.frames < 1)
      throw Error('时间线起点和时长需要按帧对齐，至少一帧。')
    if (end(c) > limit) throw Error('时间线不能超过 5 分钟。')
    if (!Number.isFinite(c.offset) || c.offset < 0) throw Error('素材入点无效。')
    if (!between(c.speed, 0.25, 4)) throw Error('速度应在 0.25 至 4 倍之间。')
    if (!between(c.volume, 0, 2)) throw Error('音量应在 0% 至 200% 之间。')
    for (const key of ['fadeIn', 'fadeOut']) {
      if (!frame(c[key]) || c[key] > c.frames) throw Error('淡入和淡出不能超过片段时长。')
      const curve = c[key + 'Curve']
      if (
        curve !== undefined &&
        (!Array.isArray(curve) ||
          curve.length !== 2 ||
          !between(curve[0], 0, 1) ||
          !between(curve[1], curve[0], 1))
      )
        throw Error('淡化曲线数据无效。')
    }
    if (!between(c.x, 0, 1) || !between(c.y, 0, 1) || !between(c.scale, 0.1, 4))
      throw Error('位置或缩放超出画面调整范围。')
    if (
      !between(c.opacity, 0, 1) ||
      !['cover', 'contain'].includes(c.fit) ||
      !['none', 'warm', 'cool', 'mono'].includes(c.filter)
    )
      throw Error('不透明度、适配方式或滤镜无效。')
    if (
      typeof c.text !== 'string' ||
      c.text.length > 1800 ||
      typeof c.color !== 'string' ||
      !/^#[a-f\d]{6}$/i.test(c.color) ||
      !between(c.fontSize, 1, 25)
    )
      throw Error('字幕内容、字号或颜色无效。')
    checkAsset(c, assets)
  }
  for (const c of clips.slice().sort((a, b) => a.start - b.start)) {
    if (c.start < (last.get(c.track) ?? 0)) throw Error(c.track + ' 轨道有片段重叠，请挪到空白位置。')
    last.set(c.track, end(c))
  }
  return clips
}

// The two fades can cross. Truncating a fade during a split retains its
// partial gain at the cut, without restarting a fade on either side.
function ramp(c, key, distance) {
  if (!c[key]) return 1
  const [a, b] = c[key + 'Curve'] ?? [0, 1]
  return a + (b - a) * Math.min(1, Math.max(0, distance / c[key]))
}

export function clipGain(clip, localFrame) {
  return Math.min(ramp(clip, 'fadeIn', localFrame), ramp(clip, 'fadeOut', clip.frames - localFrame))
}

function splitPart(c, from, to, asset) {
  const part = { ...c, start: c.start + from, frames: to - from }
  if (playable(asset)) {
    part.offset += from * c.speed
    part.sourceSpan = Math.min(sourceLength(c, asset) - from * c.speed, part.frames * c.speed)
  }
  for (const [key, distance] of [
    ['fadeIn', from],
    ['fadeOut', c.frames - to],
  ]) {
    const frames = Math.max(0, Math.min(part.frames, c[key] - distance))
    part[key] = frames
    if (frames && frames !== c[key]) {
      part[key + 'Curve'] = [ramp(c, key, distance), ramp(c, key, distance + frames)]
    } else if (!frames) delete part[key + 'Curve']
  }
  return part
}

function resize(c, next, patch) {
  for (const key of ['fadeIn', 'fadeOut']) {
    if (c.frames !== next.frames && !Object.hasOwn(patch, key)) next[key] = Math.min(next.frames, c[key])
    if (c.frames !== next.frames || Object.hasOwn(patch, key)) delete next[key + 'Curve']
  }
}

export function editClip(clips, assets, op) {
  checkEdit(clips, assets)
  if (!op) throw Error('缺少剪辑操作。')
  if (op.type === 'add') return checkEdit([...clips, { ...op.clip }], assets)
  const index = clips.findIndex((c) => c.id === op.id)
  if (index < 0) throw Error('请先选择需要编辑的片段。')
  const c = clips[index]
  const asset = assets?.[c.asset]
  const next = clips.slice()
  const ripple = (delta) => {
    if (!delta) return
    next.forEach((other, i) => {
      if (other.id !== c.id && other.track === c.track && other.start >= end(c))
        next[i] = { ...other, start: other.start + delta }
    })
  }
  switch (op.type) {
    case 'reorder': {
      const lane = clips.filter((o) => o.track === c.track).sort((a, b) => a.start - b.start)
      const from = lane.indexOf(c)
      const to = lane.findIndex((o) => o.id === op.target)
      if (to < 0 || from === to) throw Error('请选择同一轨道中的另一个片段。')
      // Reassign the order while preserving the gaps between successive slots.
      const first = Math.min(from, to),
        last = Math.max(from, to)
      const order = lane.slice()
      order.splice(from, 1)
      order.splice(to, 0, c)
      let start = lane[first].start
      for (let i = first; i <= last; i++) {
        const part = order[i]
        next[clips.indexOf(part)] = { ...part, start }
        if (i < last) start += part.frames + lane[i + 1].start - end(lane[i])
      }
      break
    }
    case 'split': {
      const local = op.at - c.start
      if (!frame(op.at) || local <= 0 || local >= c.frames) throw Error('请把播放头移到片段内部再切割。')
      const left = splitPart(c, 0, local, asset)
      const right = splitPart(c, local, c.frames, asset)
      right.id = op.newId
      next.splice(index, 1, left, right)
      break
    }
    case 'remove':
      next.splice(index, 1)
      if (op.ripple) ripple(-c.frames)
      break
    case 'move':
      next[index] = { ...c, start: op.start, track: op.track ?? c.track }
      break
    case 'trim': {
      if (!frame(op.at) || !['left', 'right'].includes(op.edge)) throw Error('请选择正确的裁切点。')
      const left = op.edge === 'left'
      const start = left ? op.at : c.start
      const frames = (left ? end(c) : op.at) - start
      if (frames < 1) throw Error('裁切后至少保留一帧。')
      const part = { ...c, start, frames }
      if (left && playable(asset)) {
        const shift = (start - c.start) * c.speed
        part.offset = c.offset + shift
        if (Math.abs(part.offset) < 1e-8) part.offset = 0
        part.sourceSpan = sourceLength(c, asset) - shift
      } else if (frames !== c.frames) delete part.sourceSpan
      resize(c, part, {})
      next[index] = part
      break
    }
    case 'update': {
      const patch = op.patch
      if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw Error('片段属性格式无效。')
      const part = { ...c, ...patch, id: c.id }
      if (part.frames !== c.frames || part.offset !== c.offset || part.asset !== c.asset)
        delete part.sourceSpan
      if (part.speed !== c.speed && between(part.speed, 0.25, 4)) {
        const span = sourceLength(c, asset)
        part.frames = duration(span, part.speed)
        if (playable(asset)) part.sourceSpan = span
        ripple(part.frames - c.frames)
      }
      resize(c, part, patch)
      next[index] = part
      break
    }
    default:
      throw Error('不支持该剪辑操作。')
  }
  return checkEdit(next, assets)
}

export function snapEdit(clips, id, at, distance, playhead) {
  const target = Math.round(at)
  let best = target
  let delta = Infinity
  const visit = (n) => {
    if (!frame(n)) return
    const d = Math.abs(target - n)
    if (d <= distance && d < delta) {
      best = n
      delta = d
    }
  }
  visit(playhead)
  visit(0)
  for (const c of clips)
    if (c.id !== id) {
      visit(c.start)
      visit(end(c))
    }
  return Math.max(0, best)
}

function envelope(c) {
  const points = new Set([0, c.fadeIn, c.frames - c.fadeOut, c.frames])
  // When both fades occupy the same frames, add the intersection so the
  // OfflineAudioContext follows the same minimum as the canvas compositor.
  if (c.fadeIn + c.fadeOut > c.frames) {
    const [a, b] = c.fadeInCurve ?? [0, 1]
    const [d, e] = c.fadeOutCurve ?? [0, 1]
    const slope = (e - d) / c.fadeOut
    const cross = (d + c.frames * slope - a) / ((b - a) / c.fadeIn + slope)
    if (cross > c.frames - c.fadeOut && cross < c.fadeIn) points.add(cross)
  }
  return [...points].sort((a, b) => a - b)
}

export async function mixEdit(clips, assets) {
  checkEdit(clips, assets)
  const audible = clips.filter((c) => c.asset && c.volume > 0 && assets[c.asset].audio)
  if (!audible.length) return null
  if (typeof OfflineAudioContext === 'undefined') throw Error('当前浏览器不支持离线混音。')
  const context = new OfflineAudioContext(2, editLength(clips) * (rate / fps), rate)
  for (const c of audible) {
    const input = assets[c.asset]
    if (c.offset / fps >= input.audio.duration) continue
    const source = context.createBufferSource()
    const gain = context.createGain()
    source.buffer = input.audio
    source.playbackRate.value = c.speed
    source.connect(gain)
    gain.connect(context.destination)
    for (const f of envelope(c)) {
      const value = clipGain(c, f) * c.volume
      if (f === 0) gain.gain.setValueAtTime(value, c.start / fps)
      else gain.gain.linearRampToValueAtTime(value, (c.start + f) / fps)
    }
    source.start(c.start / fps, c.offset / fps)
    source.stop((c.start + sourceLength(c, input) / c.speed) / fps)
  }
  const output = await context.startRendering()
  // Preserve stereo balance and avoid hard clipping when layers sum above 0 dBFS.
  const channels = [output.getChannelData(0), output.getChannelData(1)]
  let peak = 1
  for (const data of channels) for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]))
  if (peak > 1) for (const data of channels) for (let i = 0; i < data.length; i++) data[i] /= peak
  return output
}
