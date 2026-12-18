import JSON5 from 'json5'
import { checkEdit, editLength } from './editModel.js'
import { zipFiles } from './editArchive.js'
import { filters } from './editView.js'

const fps = 24
const seconds = (frame) => Number((frame / fps).toFixed(9))
const basename = (s) =>
  String(s || '')
    .split(/[\\/]/)
    .pop()
const fileName = (asset) => basename(asset?.file?.name || asset?.name)

// LosslessCut's .llc v2 schema describes ranges on ONE source in seconds.
// https://github.com/mifi/lossless-cut/blob/master/src/renderer/src/types.ts
function checkSource(asset) {
  if (
    !['audio', 'video'].includes(asset?.type) ||
    !fileName(asset) ||
    !Number.isSafeInteger(asset.frames) ||
    asset.frames < 1
  )
    throw Error('请选择一段带文件名的视频或音频。')
}

export function losslessFile(clips, asset, track) {
  checkSource(asset)
  const ranges = clips
    .filter((c) => c.asset === asset.id && c.track !== 'T1' && c.track === track)
    .sort((a, b) => a.start - b.start)
  if (!ranges.length) throw Error('时间线上没有这个素材的片段。')
  const cutSegments = ranges.map((c, i) => {
    const until = Math.min(asset.frames, c.offset + (c.sourceSpan ?? c.frames * c.speed))
    if (!Number.isFinite(until) || !Number.isFinite(c.offset) || c.offset < 0 || until <= c.offset)
      throw Error('存在无效的片段入点或出点。')
    return {
      start: seconds(c.offset),
      end: seconds(until),
      name: String(c.name || c.text || c.track + ' · ' + String(i + 1).padStart(2, '0')),
      selected: true,
    }
  })
  return JSON.stringify({ version: 2, mediaFileName: fileName(asset), cutSegments }, null, 2) + '\n'
}

export function readLossless(text, asset) {
  checkSource(asset)
  if (typeof text !== 'string' || text.length > 2_000_000) throw Error('请选择不超过 2 MB 的 .llc 文本。')
  let data
  try {
    data = JSON5.parse(text)
  } catch {
    throw Error('无法解析 .llc 文件，请选择 LosslessCut 导出的 JSON5 项目。')
  }
  if (![1, 2].includes(data?.version) || !Array.isArray(data.cutSegments))
    throw Error('仅支持 LosslessCut v1、v2 项目。')
  if (data.mediaFileName != null && basename(data.mediaFileName) !== fileName(asset))
    throw Error('原片文件名与 .llc 记录不符，请先选择对应的素材。')

  const output = []
  for (const seg of data.cutSegments) {
    if (
      !seg ||
      typeof seg !== 'object' ||
      typeof seg.name !== 'string' ||
      (seg.selected !== undefined && typeof seg.selected !== 'boolean')
    )
      throw Error('片段信息不完整。')
    // Unselected segments and point markers have no range to place on a track.
    if (seg.selected === false || seg.end === undefined) continue
    const from = seg.start === undefined && data.version === 1 ? 0 : seg.start
    if (!Number.isFinite(from) || from < 0 || !Number.isFinite(seg.end) || seg.end <= from)
      throw Error('片段入点和出点必须是递增的秒数。')
    const start = Math.round(from * fps),
      end = Math.round(seg.end * fps)
    if (end > asset.frames || end <= start) throw Error('片段超出原片或不足一帧，请在 LosslessCut 检查。')
    output.push({ start, frames: end - start, name: seg.name })
  }
  if (!output.length) throw Error('没有已选中的有效区间，单点标记不会导入。')
  return output
}

// HyperFrames declarative schema. No third-party scripts or runtime resources
// are copied into the bundle. Keep IDs and resource paths independent of user text.
// https://github.com/heygen-com/hyperframes/blob/main/docs/reference/html-schema.mdx
const tracks = ['V1', 'V2', 'T1', 'A1', 'A2']
const escape = (text) =>
  String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
const extensions = {
  image: ['jpg', 'jpeg', 'png', 'webp', 'avif', 'bmp', 'gif'],
  video: ['mp4', 'webm', 'm4v', 'mov', 'ogv', 'mkv'],
  audio: ['mp3', 'wav', 'aac', 'm4a', 'opus', 'ogg', 'oga', 'flac', 'webm', 'mp4'],
}
function mediaExt(asset) {
  const ext = fileName(asset).split('.').pop().toLowerCase()
  const allowed = extensions[asset.type]
  if (allowed.includes(ext)) return ext
  const mime = asset.file.type.split(';')[0].split('/').pop()
  const fallback = { mpeg: 'mp3', 'x-wav': 'wav', quicktime: 'mov' }[mime] || mime
  if (allowed.includes(fallback)) return fallback
  throw Error('素材扩展名不支持打包，请先转换为 MP4、WebM、WAV、JPEG 或 PNG。')
}

function placement(c, asset, w, h) {
  const sw = Number(asset.width) || w,
    sh = Number(asset.height) || h
  const fit = c.fit === 'cover' ? Math.max : Math.min
  const factor = fit(w / sw, h / sh) * c.scale
  const width = sw * factor,
    height = sh * factor
  const left = c.x * w - width / 2,
    top = c.y * h - height / 2
  return `width:${width}px;height:${height}px;left:${left}px;top:${top}px;filter:${filters[c.filter]};`
}

function htmlClip(c, n, assets, paths, w, h, audioAssets) {
  const lane = tracks.indexOf(c.track)
  const attributes = (id, index) =>
    `id="${id}-${n + 1}" class="clip" data-track-index="${index}" ` +
    `data-start="${seconds(c.start)}" data-duration="${seconds(c.frames)}"`
  const common = attributes('clip', lane)
  const alpha = `z-index:${lane + 1};opacity:${c.opacity};`
  if (c.track === 'T1') {
    const size = (c.fontSize * h) / 100
    const css =
      alpha +
      `left:${c.x * w}px;top:${c.y * h}px;color:${c.color};` +
      `font-size:${size}px;-webkit-text-stroke:${size * 0.09}px #050508de;`
    return `<div ${common} style="${css}">${escape(c.text)}</div>`
  }
  const asset = assets[c.asset]
  const src = `src="${paths.get(c.asset)}"`
  const time = `data-media-start="${seconds(c.offset)}" data-playback-rate="${c.speed}"`
  const timing = `${time} data-volume="${c.volume}" data-fade-in="${seconds(c.fadeIn)}" data-fade-out="${seconds(c.fadeOut)}"`
  if (c.track.startsWith('A')) return `<audio ${common} ${src} ${timing}></audio>`
  const css = `style="${alpha}${placement(c, asset, w, h)}"`
  if (asset.type === 'image') return `<img ${common} ${src} ${css} alt="">`
  if (!asset.audio || !c.volume) return `<video ${common} ${src} ${time} ${css} muted playsinline></video>`
  // A source reused for separate sound edits must not be both an unmuted
  // <video> and an <audio> in HyperFrames. Keep its original sound linked.
  if (audioAssets.has(c.asset)) {
    const link = `data-link="pair-${n}" data-sync-origin="pair-${n}"`
    const audio = attributes('audio', tracks.length + lane)
    return (
      `<video ${common} ${src} ${time} ${css} ${link} muted playsinline></video>\n` +
      `<audio ${audio} ${src} ${timing} ${link}></audio>`
    )
  }
  return `<video ${common} ${src} ${timing} ${css} data-has-audio="true" playsinline></video>`
}

export async function hyperPack({ clips, assets, width, height, title }) {
  checkEdit(clips, assets)
  if (!clips.length) throw Error('先添加片段再导出。')
  if (![width, height].every((n) => Number.isSafeInteger(n) && n > 0 && n <= 8192))
    throw Error('输出尺寸无效。')
  const paths = new Map(),
    files = []
  const audioAssets = new Set(clips.filter((c) => c.track.startsWith('A')).map((c) => c.asset))
  for (const c of clips) {
    if (c.track === 'T1' || paths.has(c.asset)) continue
    const asset = assets[c.asset]
    if (!(asset.file instanceof Blob) || !asset.file.size) throw Error('请重新选择原始素材后再导出。')
    const path = 'media/' + String(paths.size + 1).padStart(3, '0') + '.' + mediaExt(asset)
    paths.set(c.asset, path)
    files.push([path, asset.file])
  }
  const root =
    '<main id="root" data-composition-id="main" data-no-timeline data-start="0" data-duration="' +
    seconds(editLength(clips)) +
    '" data-width="' +
    width +
    '" data-height="' +
    height +
    '">'
  const html = [
    '<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8">',
    '<meta name="viewport" content="width=' + width + ', height=' + height + '">',
    '<title>' + escape(title || 'Lenspath') + '</title>',
    '<style>',
    'body{margin:0;background:#08090b}',
    '#root{position:relative;overflow:hidden;width:' + width + 'px;height:' + height + 'px}',
    '.clip{position:absolute}',
    'div.clip{width:92%;transform:translate(-50%,-50%);font:650 1em "PingFang SC","Microsoft YaHei",sans-serif;',
    'white-space:pre-wrap;text-align:center;word-break:break-all;line-height:1.25;paint-order:stroke fill}',
    '</style></head><body>',
    root,
    ...clips.map((clip, i) => htmlClip(clip, i, assets, paths, width, height, audioAssets)),
    '</main></body></html>',
  ].join('\n')
  const readme = [
    'Lenspath · HyperFrames · 24 fps',
    '解压后在 index.html 所在目录，使用已安装的 HyperFrames CLI。',
    'hyperframes lint',
    'hyperframes preview',
    'hyperframes render --fps 24 --output output.mp4',
    '',
    'index.html 是 HyperFrames 合成描述。请用 CLI 预览或渲染，单独打开不会按时间播放。',
    'media 文件夹包含时间线上引用的完整源文件，包括未使用的片段。',
    '保留剪辑位置、裁切时间、速度、分层、音量与基础声音淡变。文字布局、字体和滤镜由渲染环境决定。',
    '不含画面渐隐渐显，截断或相交的音频淡变可能不同。核对首尾画面、音画同步和格式支持。',
    'https://github.com/heygen-com/hyperframes',
  ].join('\n')
  return zipFiles([['index.html', new Blob([html])], ['README.txt', new Blob([readme])], ...files])
}
