import { strToU8, zipSync } from 'fflate'
import { shotPrompt } from './director.js'
import { seconds, cameraAt, frameTime, lights, movement, parseProject, total, two } from './model.js'
import { exportBlender } from './video.js'

export function save(blob, filename) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = filename.replace(/[\\/:*?"<>|\x00-\x1f\x7f]/g, '_')
  document.body.append(link)
  try {
    link.click()
  } finally {
    link.remove()
    // Give the browser time to start reading the download.
    setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  }
}

const serialize = (p) => JSON.stringify(p, null, 2) + '\n'
const checkedCopy = (p) => parseProject(JSON.stringify(p))

export function projectFile(project) {
  return new Blob([serialize(checkedCopy(project))], { type: 'application/json;charset=utf-8' })
}

// Keep user text inside the Markdown table cell or code block it belongs to.
const clean = (s) => s.replace(/[\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/g, '')
function label(text) {
  return clean(text).replace(/[!-/:-@[-`{-~]/g, (c) => `&#${c.charCodeAt(0)};`)
}

function promptBlock(s, p) {
  const text = clean(shotPrompt(s, p.aspect, p))
  const fence = '`'.repeat(1 + Math.max(2, ...(text.match(/`+/g) || []).map((m) => m.length)))
  return [fence + 'text', text, fence].join('\n')
}

function storyboard(p, linked = true) {
  const lines = [
    `# ${label(p.title)}`,
    '',
    `Lenspath · ${p.aspect} · ${p.shots.length} 镜 · ${seconds(total(p))} 秒 · 24 fps`,
    '',
    linked
      ? '将原始 ZIP 导入 Lenspath 继续编辑。[工程数据](project.json) · [Blender 相机](camera.py)' +
        (p.shots.some((s) => s.line) ? ' · [对白字幕](dialogue.srt)' : '')
      : '在 Lenspath 导出完整分镜包，可获得对应的图像、模型和工程文件。',
    '',
    '将每镜首帧绑定为 `@图1`，支持尾帧的工具可将末帧绑定为 `@图2`。末帧取该镜最后一帧，距下一镜起点 1/24 秒。',
    '',
    '| 镜号 | 镜头 | 起始时码 | 时长 | 起始焦距 | 运镜 | 光线 | 首帧 | 末帧 |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ]
  let time = 0
  p.shots.forEach((s, index) => {
    const n = two(index + 1)
    const link = (file) => (linked ? `[${file}](${file})` : file)
    lines.push(
      `| ${n} | ${label(s.name)} | ${frameTime(time)} | ${seconds(s.duration)} 秒 | ${seconds(cameraAt(s, 0).lens)} mm | ${movement(s)} | ${lights[s.light]} | ${link(n + '.png')} | ${link(n + '-end.png')} |`,
    )
    time += s.duration
  })
  p.shots.forEach((s, index) => {
    const n = two(index + 1)
    lines.push(
      '',
      `## ${n} · ${label(s.name)}`,
      '',
      linked ? `![第 ${n} 镜首帧](${n}.png) ![第 ${n} 镜末帧](${n}-end.png)` : '',
      '',
      promptBlock(s, p),
      '',
    )
  })
  return lines.join('\n')
}

export function markdown(project) {
  return storyboard(checkedCopy(project), false)
}

function srtTime(seconds) {
  const ms = Math.round(seconds * 1000)
  return (
    [Math.floor(ms / 3600000), Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60].map(two).join(':') +
    ',' +
    String(ms % 1000).padStart(3, '0')
  )
}

export function subtitles(project) {
  let time = 0
  const cues = []
  for (const shot of project.shots) {
    const end = time + shot.duration
    if (shot.line?.trim())
      cues.push(`${cues.length + 1}\r\n${srtTime(time)} --> ${srtTime(end)}\r\n${shot.line.trim()}\r\n\r\n`)
    time = end
  }
  return cues.join('')
}

function png(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(Error('分镜 PNG 编码失败'))
    }, 'image/png')
  })
}

const maxModel = 32 * 1024 * 1024

function modelIds(project) {
  const ids = new Set()
  for (const { asset } of project.actors || []) {
    if (asset === 'explorer' || asset === 'partner') continue
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(asset)) throw Error('模型名称无效')
    ids.add(asset)
  }
  return ids
}

export async function exportPack(project, snapshot, progress = () => {}, assetBytes) {
  // Keep the ZIP internally consistent even if the editor changes mid-export.
  const p = checkedCopy(project)
  const files = {
    'project.json': strToU8(serialize(p)),
    'storyboard.md': strToU8(storyboard(p)),
    'camera.py': strToU8(exportBlender(p)),
  }
  const dialogue = subtitles(p)
  if (dialogue) files['dialogue.srt'] = strToU8(dialogue)
  for (const id of modelIds(p)) {
    const data = assetBytes?.(id)
    if (!(data instanceof Uint8Array) || !data.length || data.length > maxModel)
      throw Error('模型缺失或超过 32 MiB，请重新导入模型')
    files[`assets/${id}.glb`] = data
  }
  let time = 0
  for (const [index, shot] of p.shots.entries()) {
    progress(index + 1, p.shots.length)
    await new Promise((resolve) => setTimeout(resolve, 0))
    for (const end of [false, true]) {
      const local = end ? shot.duration - 1 / 24 : 0
      const blob = await png(snapshot(shot, local / shot.duration, p.aspect, time + local, 1920))
      files[`${two(index + 1)}${end ? '-end' : ''}.png`] = new Uint8Array(await blob.arrayBuffer())
    }
    time += shot.duration
  }
  // PNGs already contain compressed data. Store them without recompression.
  return new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' })
}

// Lenspath writes plain ZIP32 with no comments, extra fields, encryption, or data
// descriptors. Random access lets us skip all PNGs and scripts without inflating
// untrusted data or materialising the whole archive in memory.
const memberName =
  /^(?:project\.json|storyboard\.md|camera\.py|dialogue\.srt|\d\d(?:-end)?\.png|assets\/[A-Za-z0-9_-]{1,80}\.glb)$/
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0)
  return value
})

function requirePack(valid) {
  if (!valid) throw Error('分镜包无效或已损坏，请导入 Lenspath 导出的原始 ZIP。')
}

function header(buffer) {
  const view = new DataView(buffer)
  return {
    u16: (offset) => view.getUint16(offset, true),
    u32: (offset) => view.getUint32(offset, true),
    text: (offset, n) => utf8.decode(new Uint8Array(buffer, offset, n)),
  }
}

async function indexPack(file) {
  requirePack(file.size >= 22 && file.size <= 512 * 1024 * 1024)
  const end = header(await file.slice(-22).arrayBuffer())
  const count = end.u16(10),
    size = end.u32(12),
    start = end.u32(16)
  requirePack(end.u32(0) === 0x06054b50 && !end.u32(4) && !end.u16(20) && end.u16(8) === count)
  requirePack(count > 0 && count <= 32 && size <= 8192 && start + size === file.size - 22)
  const dir = header(await file.slice(start, start + size).arrayBuffer())
  const entries = new Map()
  let pos = 0,
    offset = 0
  for (let i = 0; i < count; i++) {
    requirePack(pos + 46 <= size && dir.u32(pos) === 0x02014b50)
    const length = dir.u32(pos + 24),
      crc = dir.u32(pos + 16),
      n = dir.u16(pos + 28)
    requirePack(n > 0 && n <= 100 && pos + 46 + n <= size && dir.u32(pos + 42) === offset)
    requirePack(!dir.u32(pos + 8) && !dir.u32(pos + 30) && !dir.u16(pos + 34) && dir.u32(pos + 20) === length)
    const name = dir.text(pos + 46, n)
    requirePack(memberName.test(name) && !entries.has(name))
    if (name.endsWith('.glb')) requirePack(length > 0 && length <= maxModel)
    if (name === 'project.json') requirePack(length > 0 && length <= 1024 * 1024)
    const data = offset + 30 + n
    requirePack(data + length <= start)
    const local = header(await file.slice(offset, data).arrayBuffer())
    requirePack(local.u32(0) === 0x04034b50 && !local.u32(6) && local.u32(14) === crc)
    requirePack(
      local.u32(18) === length &&
        local.u32(22) === length &&
        local.u32(26) === n &&
        local.text(30, n) === name,
    )
    entries.set(name, { data, length, crc })
    offset = data + length
    pos += 46 + n
  }
  requirePack(pos === size && offset === start && entries.has('project.json'))
  return entries
}

export async function openPack(file, registerGLB) {
  const entries = await indexPack(file)
  async function read(name) {
    const { data, length, crc } = entries.get(name)
    const buffer = await file.slice(data, data + length).arrayBuffer()
    const bytes = new Uint8Array(buffer)
    let check = -1
    for (let i = 0; i < bytes.length; i++) check = (check >>> 8) ^ crcTable[(check ^ bytes[i]) & 255]
    requirePack(bytes.length === length && ~check >>> 0 === crc)
    return buffer
  }
  const project = parseProject(utf8.decode(await read('project.json')))
  const ids = modelIds(project)
  for (const id of ids) {
    if (!entries.has(`assets/${id}.glb`)) throw Error('分镜包缺少角色模型，请检查原始工程。')
  }
  for (const id of ids) {
    const bytes = await read(`assets/${id}.glb`)
    await registerGLB(bytes, id, id + '.glb')
  }
  return project
}
