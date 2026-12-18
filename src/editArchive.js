import { Zip, ZipPassThrough } from 'fflate'
import { checkEdit, makeClip } from './editModel.js'

const fps = 24
const maxBytes = 400 * 1024 * 1024
const maxManifest = 2 * 1024 * 1024
const maxFiles = 36
const idPattern = /^[a-zA-Z0-9_-]{1,128}$/
const validId = (id) => typeof id === 'string' && idPattern.test(id) && !Object.hasOwn(Object.prototype, id)
const fileKey = (id) => 'media/' + id + '.bin'
const clipFields = [
  ...Object.keys(makeClip('sample', null, 'T1', 0)),
  'name',
  'sourceSpan',
  'fadeInCurve',
  'fadeOutCurve',
]
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

function requireValid(ok, reason) {
  if (!ok) throw Error(reason || '剪辑包格式错误或已损坏，请选择 Lenspath 导出的剪辑工程 ZIP。')
}

function fields(obj, allowed) {
  requireValid(obj && typeof obj === 'object' && !Array.isArray(obj))
  requireValid(
    Object.keys(obj).every((k) => allowed.includes(k)),
    '工程含有未知字段，请检查版本。',
  )
}

function validate(project) {
  fields(project, ['version', 'fps', 'title', 'aspect', 'assets', 'clips'])
  requireValid(project.version === 1 && project.fps === fps, '不支持该剪辑包版本或帧率。')
  requireValid(
    typeof project.title === 'string' &&
      project.title.length <= 80 &&
      ['16:9', '9:16', '1:1'].includes(project.aspect),
  )
  requireValid(
    Array.isArray(project.assets) && project.assets.length <= maxFiles,
    '素材箱最多容纳 36 个文件。',
  )
  const lookup = Object.create(null)
  let bytes = 0
  let frames = 0
  for (const a of project.assets) {
    fields(a, ['id', 'name', 'filename', 'mime', 'type', 'frames', 'bytes'])
    requireValid(validId(a.id) && !lookup[a.id], '素材编号无效或重复。')
    requireValid(
      typeof a.name === 'string' &&
        typeof a.filename === 'string' &&
        a.filename.length > 0 &&
        !/[/\\\x00-\x1f]/.test(a.filename) &&
        !['.', '..'].includes(a.filename),
    )
    requireValid(typeof a.mime === 'string' && a.mime.length <= 255)
    requireValid(
      ['image', 'audio', 'video'].includes(a.type) && Number.isSafeInteger(a.frames) && a.frames > 0,
    )
    requireValid(Number.isSafeInteger(a.bytes) && a.bytes > 0)
    lookup[a.id] = a
    bytes += a.bytes
    if (a.type !== 'image') frames += a.frames
  }
  requireValid(bytes <= maxBytes, '原素材合计不得超过 400 MiB。')
  requireValid(frames <= 600 * fps, '音视频原素材合计不得超过 10 分钟。')
  requireValid(Array.isArray(project.clips))
  for (const c of project.clips) {
    fields(c, clipFields)
    requireValid(validId(c.id) && (c.name === undefined || typeof c.name === 'string'))
    requireValid(c.sourceSpan === undefined || (Number.isFinite(c.sourceSpan) && c.sourceSpan > 0))
  }
  checkEdit(project.clips, lookup)
}

// STORE only. Process a few MiB at a time so exporting an already-compressed
// video doesn't require a second complete ArrayBuffer of the entire bin.
async function streamMember(name, file, zip) {
  const stream = new ZipPassThrough(name)
  if (zip) zip.add(stream)
  else stream.ondata = () => {}
  const chunk = 2 * 1024 * 1024
  for (let offset = 0; offset < file.size; offset += chunk) {
    const data = await file.slice(offset, offset + chunk).arrayBuffer()
    stream.push(new Uint8Array(data), offset + chunk >= file.size)
  }
  return stream.crc >>> 0
}

export async function zipFiles(files) {
  const names = new Set()
  const chunks = []
  const zip = new Zip((error, data) => {
    if (error) throw error
    chunks.push(new Blob([data]))
  })
  for (const [name, file] of files) {
    requireValid(
      typeof name === 'string' &&
        !names.has(name) &&
        !/[\\:\x00-\x1f]/.test(name) &&
        name.split('/').every((s) => s && s !== '.' && s !== '..'),
      '压缩包路径无效或重复。',
    )
    requireValid(file instanceof Blob && file.size > 0, '打包文件不能为空。')
    names.add(name)
    await streamMember(name, file, zip)
  }
  zip.end()
  return new Blob(chunks, { type: 'application/zip' })
}

export async function saveEditPack({ title, aspect, assets, clips }) {
  const items = Object.entries(assets).map(([id, a]) => {
    requireValid(a.id === id && a.file instanceof Blob, '素材缺少可打包的原文件。')
    const name = a.name || a.file.name || id
    return {
      id,
      name,
      filename: a.file.name || name,
      mime: a.file.type,
      type: a.type,
      frames: a.frames,
      bytes: a.file.size,
    }
  })
  const project = { version: 1, fps, title, aspect, assets: items, clips }
  validate(project)
  const manifest = new Blob([JSON.stringify(project)])
  requireValid(manifest.size <= maxManifest, '工程清单超过 2 MiB，请精简字幕。')
  const files = items.map((a) => [fileKey(a.id), assets[a.id].file])
  return zipFiles([['edit.json', manifest], ...files])
}

async function header(file, start, size) {
  const v = new DataView(await file.slice(start, start + size).arrayBuffer())
  requireValid(v.byteLength === size)
  return {
    u16: (p) => v.getUint16(p, true),
    u32: (p) => v.getUint32(p, true),
    name: (p, n) => utf8.decode(new Uint8Array(v.buffer, p, n)),
  }
}

// Read a bounded central directory. Reject compressed, encrypted, overlapping
// or unexpected entries before reading a single media payload.
async function indexZIP(file) {
  requireValid(file instanceof Blob && file.size >= 22 && file.size <= maxBytes + maxManifest + 32768)
  const tail = await header(file, file.size - 22, 22)
  const count = tail.u16(10),
    size = tail.u32(12),
    start = tail.u32(16)
  requireValid(tail.u32(0) === 0x06054b50 && !tail.u32(4) && tail.u16(8) === count && !tail.u16(20))
  requireValid(count > 0 && count <= maxFiles + 1 && size <= 8192 && start + size === file.size - 22)
  const directory = await header(file, start, size)
  const members = new Map()
  let offset = 0,
    pos = 0
  for (let i = 0; i < count; i++) {
    requireValid(pos + 46 <= size && directory.u32(pos) === 0x02014b50)
    const n = directory.u16(pos + 28),
      bytes = directory.u32(pos + 24),
      crc = directory.u32(pos + 16)
    requireValid(n > 0 && n <= 138 && pos + 46 + n <= size && bytes > 0)
    requireValid([0, 8].includes(directory.u32(pos + 8)) && directory.u32(pos + 20) === bytes)
    requireValid(!directory.u32(pos + 30) && !directory.u16(pos + 34) && directory.u32(pos + 42) === offset)
    const name = directory.name(pos + 46, n)
    const media = /^media\/([a-zA-Z0-9_-]{1,128})\.bin$/.exec(name)
    requireValid((name === 'edit.json' ? bytes <= maxManifest : validId(media?.[1])) && !members.has(name))
    const data = offset + 30 + n
    requireValid(data + bytes <= start)
    const local = await header(file, offset, 30 + n)
    requireValid(local.u32(0) === 0x04034b50 && local.u32(26) === n && local.name(30, n) === name)
    const flags = local.u32(6)
    requireValid(flags === 0 || flags === 8)
    offset = data + bytes
    if (flags === 8) {
      requireValid(!local.u32(14) && !local.u32(18) && !local.u32(22) && offset + 16 <= start)
      const descriptor = await header(file, offset, 16)
      requireValid(
        descriptor.u32(0) === 0x08074b50 &&
          descriptor.u32(4) === crc &&
          descriptor.u32(8) === bytes &&
          descriptor.u32(12) === bytes,
      )
      offset += 16
    } else requireValid(local.u32(14) === crc && local.u32(18) === bytes && local.u32(22) === bytes)
    members.set(name, { blob: file.slice(data, data + bytes), crc })
    pos += 46 + n
  }
  requireValid(pos === size && offset === start && members.has('edit.json'))
  return members
}

export async function loadEditPack(file, loadMedia) {
  const assets = Object.create(null)
  try {
    const members = await indexZIP(file)
    const read = async (key) => {
      const entry = members.get(key)
      requireValid(entry && (await streamMember(key, entry.blob)) === entry.crc, '素材内容损坏或缺失。')
      return entry.blob
    }
    const project = JSON.parse(utf8.decode(await (await read('edit.json')).arrayBuffer()))
    validate(project)
    requireValid(members.size === project.assets.length + 1)
    for (const item of project.assets) requireValid(members.get(fileKey(item.id))?.blob.size === item.bytes)
    for (const item of project.assets) {
      const original = new File([await read(fileKey(item.id))], item.filename, { type: item.mime })
      const media = await loadMedia(original)
      assets[item.id] = { ...media, id: item.id, name: item.name, file: original }
      requireValid(
        media.type === item.type && media.frames === item.frames,
        '重新解码的素材类型或时长有变化。',
      )
    }
    const { title, aspect, clips } = project
    checkEdit(clips, assets)
    return { title, aspect, clips, assets }
  } catch (error) {
    for (const a of Object.values(assets)) a.dispose?.()
    if (error instanceof SyntaxError || error instanceof TypeError) throw Error('无法读取剪辑工程清单。')
    throw error
  }
}

function timecode(stamp) {
  const match = /^(\d{1,3}):([0-5]\d):([0-5]\d)[,.](\d{1,3})$/.exec(stamp)
  requireValid(match, 'SRT 时间码无效，请使用 时:分:秒,毫秒。')
  return ((+match[1] * 60 + +match[2]) * 60 + +match[3]) * 1000 + +match[4].padEnd(3, '0')
}

export function importEditSRT(text) {
  requireValid(
    typeof text === 'string' && !!text.trim() && new Blob([text]).size <= 1024 * 1024,
    '请选择非空且小于 1 MiB 的 UTF-8 SRT。',
  )
  const blocks = text
    .trim()
    .replace(/\r\n?/g, '\n')
    .split(/\n[ \t]*\n+/)
  requireValid(blocks.length <= 120, '字幕最多 120 段，请分批剪辑。')
  const cues = blocks
    .map((block) => {
      const lines = block.trim().split('\n')
      if (/^\s*\d+\s*$/.test(lines[0])) lines.shift()
      const stamps = lines
        .shift()
        ?.split('-->')
        .map((s) => s.trim())
      const value = lines.join('\n').trim()
      requireValid(
        stamps?.length === 2 && value.length && !value.includes('\0'),
        '请检查 SRT 时间码和字幕内容。',
      )
      requireValid(value.length <= 1800, '一条字幕最多 1800 个字符。')
      const [a, b] = stamps.map(timecode)
      const start = Math.round((a * fps) / 1000)
      const frames = Math.round((b * fps) / 1000) - start
      requireValid(b <= 300000 && frames >= 1, '每条字幕至少一帧，且出点不得超过 5 分钟。')
      return { start, frames, text: value }
    })
    .sort((a, b) => a.start - b.start)
  for (let i = 1; i < cues.length; i++) {
    const prev = cues[i - 1]
    requireValid(cues[i].start >= prev.start + prev.frames, '字幕在时间线上重叠，请先调整时间码。')
  }
  return cues
}

function stamp(frame) {
  const ms = Math.round((frame * 1000) / fps)
  return new Date(ms).toISOString().slice(11, 23).replace('.', ',')
}

export function exportEditSRT(clips) {
  return clips
    .filter((c) => c.track === 'T1' && c.text.trim())
    .sort((a, b) => a.start - b.start)
    .map((cue, i) =>
      [
        i + 1,
        stamp(cue.start) + ' --> ' + stamp(cue.start + cue.frames),
        cue.text
          .trim()
          .replace(/\r\n?/g, '\n')
          .replace(/\n[ \t]*\n+/g, '\n')
          .replaceAll('\n', '\r\n'),
        '',
      ].join('\r\n'),
    )
    .join('\r\n')
}
