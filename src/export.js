import { strToU8, zipSync } from 'fflate'
import { shotPrompt } from './director.js'
import { frameTime, lights, motions, parseProject, total, two } from './model.js'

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

// Only titles and shot names are free text. Encode Markdown punctuation,
// including both halves of HTML entities, and keep direction controls out.
function label(text) {
  return text
    .replace(/[\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/g, '')
    .replace(/[!-/:-@[-`{-~]/g, (c) => `&#${c.charCodeAt(0)};`)
}

function storyboard(p, linked = true) {
  const lines = [
    `# ${label(p.title)}`,
    '',
    `Lenspath · ${p.aspect} · ${p.shots.length} 镜 · ${total(p)} 秒 · 24 fps`,
    '',
    linked
      ? '在 Lenspath 中导入 [project.json](project.json) 继续编辑。生成视频时，将每镜对应的 PNG 绑定为 `@图1`。'
      : '在视频工具中把每镜对应的首帧绑定为 @图1。完整分镜包包含图像和工程。',
    '',
    '| 镜号 | 镜头 | 起始时码 | 时长 | 焦距 | 运镜 | 光线 | 首帧 |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
  ]
  let time = 0
  p.shots.forEach((s, index) => {
    const n = two(index + 1)
    lines.push(
      `| ${n} | ${label(s.name)} | ${frameTime(time)} | ${s.duration} 秒 | ${s.lens} mm | ${motions[s.motion]} | ${lights[s.light]} | ${linked ? `[${n}.png](${n}.png)` : n + '.png'} |`,
    )
    time += s.duration
  })
  p.shots.forEach((s, index) => {
    const n = two(index + 1)
    lines.push(
      '',
      `## ${n} · ${label(s.name)}`,
      '',
      linked ? `![第 ${n} 镜首帧](${n}.png)` : '',
      '',
      '```text',
      shotPrompt(s, p.aspect),
      '```',
      '',
    )
  })
  return lines.join('\n')
}

export function markdown(project) {
  return storyboard(checkedCopy(project), false)
}

function png(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(Error('首帧 PNG 编码失败'))
    }, 'image/png')
  })
}

export async function exportPack(project, snapshot, progress = () => {}) {
  // Keep the ZIP internally consistent even if the editor changes mid-export.
  const p = checkedCopy(project)
  const files = {
    'project.json': strToU8(serialize(p)),
    'storyboard.md': strToU8(storyboard(p)),
  }
  let time = 0
  for (const [index, shot] of p.shots.entries()) {
    progress(index + 1, p.shots.length)
    await new Promise((resolve) => setTimeout(resolve, 0))
    const blob = await png(snapshot(shot, 0, p.aspect, time, 1920))
    files[`${two(index + 1)}.png`] = new Uint8Array(await blob.arrayBuffer())
    time += shot.duration
  }
  // PNGs already contain compressed data. Store them without recompression.
  return new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' })
}
