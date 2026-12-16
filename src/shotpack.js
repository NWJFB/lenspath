import { strToU8, Zip, ZipPassThrough } from 'fflate'

const FPS = 24
const PER_PAGE = 6
const movement = {
  push: '画面放大',
  pull: '画面缩小',
  left: '画面左移',
  right: '画面右移',
  up: '画面上移',
  down: '画面下移',
  still: '画面稳定',
  mixed: '局部或复杂运动',
}
const pad = (n, digits = 2) => String(n).padStart(digits, '0')
const seconds = (frames) => Number((frames / FPS).toFixed(3))
const length = (shot) => shot.to - shot.from
const mid = (shot) => shot.from + Math.floor(length(shot) / 2)
const motion = (shot) => (Object.hasOwn(movement, shot.motion) ? movement[shot.motion] : movement.mixed)
const framesFor = (shot, i) => [
  ['frames/' + pad(i + 1) + '-first.jpg', shot.from],
  ['frames/' + pad(i + 1) + '-mid.jpg', mid(shot)],
  ['frames/' + pad(i + 1) + '-last.jpg', shot.to - 1],
]

function tc(frame) {
  const s = Math.floor(frame / FPS)
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60, frame % FPS].map((v) => pad(v)).join(':')
}

function line(value) {
  return String(value ?? '')
    .replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ')
    .trim()
}

const sentence = (text) => (/[。！？.!?]$/u.test(text) ? text : text + '。')

export function referencePrompt(shot, settings = {}) {
  const frames = length(shot)
  const subject = line(settings.subject),
    style = line(settings.style),
    action = line(shot.action)
  const scale = line(shot.scale)
  return [
    '@图1 为首帧，锁定起始构图与主体位置。',
    '@图2 为尾帧，按图中位置、姿态和景物比例收束。',
    [
      line(settings.aspect),
      seconds(frames) + ' 秒（24 fps，共 ' + frames + ' 帧）',
      scale !== '未标注' && scale,
      '单镜头连续拍摄。',
    ]
      .filter(Boolean)
      .join('，'),
    subject && sentence('主体设定为' + subject),
    action ? sentence(action) : '根据首尾帧的差异自然衔接动作，保持受力与重心变化连贯。',
    (shot.manual ? '按手动标注的运动方向处理，' : '参考画面的运动估计为') +
      motion(shot) +
      '，以两帧中的主体落点和背景变化为准。',
    style && sentence('视觉风格采用' + style),
    '保持主体身份、服饰细节、道具状态、光向和空间关系连续。镜内不切换场景，不凭空增加人物、对白或字幕。',
  ]
    .filter(Boolean)
    .join('\n')
}

// Flatten user-controlled lines before producing markup or spreadsheet cells.
const md = (value) => line(value).replace(/[!-/:-@[-\x60{-~]/g, (c) => '&#' + c.charCodeAt(0) + ';')
function csvCell(value) {
  // Leave room for the leading quote within Excel's cell length limit.
  // The full annotation remains available in analysis.json.
  const full = line(value)
  const text = full.length > 32766 ? full.slice(0, 32765).replace(/[\ud800-\udbff]$/u, '') + '…' : full
  const safe = /^[=+\-@＝＋－＠]/u.test(text) ? "'" + text : text
  return '"' + safe.replaceAll('"', '""') + '"'
}

function documents(shots, settings) {
  const { startFrame, sourceName } = settings
  const story = [
    '# ' + md(settings.name) + ' · 拉片分镜脚本',
    '',
    shots.length + ' 镜 · ' + md(settings.aspect) + ' · 24 fps · 原片起点 ' + tc(startFrame),
    '',
    '每镜先绑定首帧为 @图1、尾帧为 @图2，再复制该镜提示词。中帧用于检查运动过程。画面移动方向按图像内容估计，无法据此确定真实机位。请逐镜核对动作与切点。',
    '',
    '时间码按原片从零开始计时，出点不含该帧。导入 timeline.edl 时选用 24 fps 非丢帧时间线，记录起点 01:00:00:00。卷名 LPREF001，需重新链接原片。原片自带的起始时码和变帧率可能引起偏差。',
    '',
    Array.from(
      { length: Math.ceil(shots.length / PER_PAGE) },
      (_, i) => '[联系表 ' + pad(i + 1) + '](sheet-' + pad(i + 1) + '.jpg)',
    ).join(' · '),
  ]
  const csv = [
    [
      '镜号',
      '标题',
      '原片入点',
      '原片出点（不含）',
      '相对起帧',
      '相对止帧（不含）',
      '帧数',
      '秒数',
      '景别',
      '画面运动',
      '置信度',
      '动作',
      '色板',
      '首帧',
      '中帧',
      '尾帧',
      '提示词',
    ],
  ]
  const edl = ['TITLE: LENSPATH REFERENCE', 'FCM: NON-DROP FRAME', '']
  shots.forEach((shot, i) => {
    const files = framesFor(shot, i).map(([name]) => name)
    const first = tc(startFrame + shot.from),
      out = tc(startFrame + shot.to)
    const id = pad(i + 1),
      prompt = referencePrompt(shot, settings)
    const confidence = shot.manual ? '手动' : Math.round(100 * shot.confidence) + '%'
    const colors = shot.palette.join(' ')
    story.push(
      '',
      '## ' + id + ' · ' + md(shot.title),
      '',
      first +
        ' → ' +
        out +
        ' · ' +
        seconds(length(shot)) +
        ' 秒 · ' +
        length(shot) +
        ' 帧 · ' +
        md(shot.scale),
      '',
      '- ' + motion(shot) + '（' + (shot.manual ? '手动标注' : '估计置信度 ' + confidence) + '）',
      '- 动作记录为' + (md(shot.action) || '未填写'),
      '- 色板 ' + colors,
      '',
      '| 首帧 · @图1 | 中帧 · 核对 | 尾帧 · @图2 |',
      '| --- | --- | --- |',
      '| ' + files.map((file) => '![参考帧](' + file + ')').join(' | ') + ' |',
      '',
      '### 视频生成提示词',
      '',
      // An indented block cannot be closed by backticks in user-provided text.
      ...prompt.split('\n').map((text) => '    ' + text),
    )
    csv.push([
      'S' + id,
      shot.title,
      first,
      out,
      shot.from,
      shot.to,
      length(shot),
      seconds(length(shot)),
      shot.scale,
      motion(shot),
      confidence,
      shot.action,
      colors,
      ...files,
      prompt,
    ])
    // CMX3600 uses exclusive out points. The record timeline starts at one hour.
    const record = 3600 * FPS
    edl.push(
      pad(i + 1, 3) +
        '  LPREF001 V     C        ' +
        [first, out, tc(record + shot.from), tc(record + shot.to)].join(' '),
    )
    if (sourceName) edl.push('* FROM CLIP NAME: ' + sourceName.replace(/[\p{Cc}\u2028\u2029]/gu, ' '))
    edl.push('')
  })
  return {
    'analysis.json': strToU8(JSON.stringify({ version: 1, settings, shots }, null, 2)),
    'storyboard.md': strToU8(story.join('\n') + '\n'),
    'shots.csv': strToU8('\ufeff' + csv.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n'),
    'timeline.edl': strToU8(edl.join('\r\n')),
  }
}

const ink = '#101113',
  white = '#f3f4f0',
  lime = '#c3fa65',
  gray = '#a9adb6',
  rule = '#373941'
const sans = 'Arial, "Microsoft YaHei UI", "PingFang SC", "Noto Sans CJK SC", sans-serif'
const mono = 'Consolas, "SFMono-Regular", monospace'

function ellipsis(ctx, value, width) {
  const text = line(value)
  if (ctx.measureText(text).width <= width) return text
  const chars = Array.from(text)
  let lo = 0,
    hi = chars.length
  while (lo + 1 < hi) {
    const n = Math.floor((hi + lo) / 2)
    if (ctx.measureText(chars.slice(0, n).join('') + '…').width <= width) lo = n
    else hi = n
  }
  return chars.slice(0, lo).join('') + '…'
}

// One contact sheet at a time. Render the middle frame immediately since
// capture() may reuse its canvas for every seek.
function contactPage(shots, settings, start, ratio) {
  const page = shots.slice(start, start + PER_PAGE)
  const canvas = document.createElement('canvas')
  const columns = page.length < 3 ? page.length : page.length === 4 ? 2 : 3
  const rows = Math.ceil(page.length / columns)
  const side = 68,
    gap = 40,
    top = 208
  const wide = ratio >= 1.2
  const w = columns === 1 ? 1430 : columns === 2 ? 1070 : 744
  const h = wide ? Math.round(w / Math.min(2.65, ratio)) + 170 : Math.round(w * 0.74)
  canvas.width = side * 2 + columns * (w + gap) - gap
  const bottom = top + rows * (h + gap) - gap
  canvas.height = bottom + 142

  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.textBaseline = 'middle'
  const box = (x, y, width, height, color) => {
    ctx.fillStyle = color
    ctx.fillRect(x, y, width, height)
  }
  function label(
    text,
    x,
    y,
    size,
    color = white,
    width = Infinity,
    weight = 500,
    font = sans,
    align = 'left',
  ) {
    ctx.fillStyle = color
    ctx.font = weight + ' ' + size + 'px ' + font
    ctx.textAlign = align
    ctx.fillText(ellipsis(ctx, text, width), x, y)
  }
  const stamp = (text, x, y, size, color = gray, align = 'left') =>
    label(text, x, y, size, color, Infinity, 500, mono, align)
  const right = canvas.width - side
  box(0, 0, canvas.width, canvas.height, ink)
  for (const x of [side, side + 21]) {
    ctx.fillStyle = lime
    ctx.beginPath()
    ctx.moveTo(x, 75)
    ctx.lineTo(x + 16, 43)
    ctx.lineTo(x + 31, 43)
    ctx.lineTo(x + 15, 75)
    ctx.fill()
  }
  label('LENSPATH', side + 68, 61, 33, white, Infinity, 700)
  stamp(' /  REFERENCE BOARD', side + 266, 61, 25)
  label(settings.name, side, 135, 56, white, right - side - 665, 700)
  label('分镜联系表', right - 260, 63, 30, white, Infinity, 600, sans, 'right')
  stamp(
    pad(start / PER_PAGE + 1) + '  /  ' + pad(Math.ceil(shots.length / PER_PAGE)),
    right,
    63,
    31,
    lime,
    'right',
  )
  stamp(
    line(settings.aspect) + '    •    24 FPS    •    ' + pad(shots.length) + ' SHOTS',
    right,
    138,
    28,
    gray,
    'right',
  )

  const origin = (i) => [side + (i % columns) * (w + gap), top + Math.floor(i / columns) * (h + gap)]
  if (page.length === 5) {
    const [x, y] = origin(5)
    const max = Math.max(...page.map(length))
    box(x, y, w, 2, rule)
    label('镜头节奏', x, y + 52, 33, white, Infinity, 600)
    stamp('DURATION   /   SEC', x + w, y + 52, 23, gray, 'right')
    page.forEach((shot, i) => {
      const row = y + 110 + ((h - 148) * (i + 0.5)) / page.length
      stamp(pad(start + i + 1), x, row, 27)
      box(x + 72, row - 6, w - 222, 12, rule)
      box(x + 72, row - 6, ((w - 222) * length(shot)) / max, 12, lime)
      stamp(seconds(length(shot)) + 's', x + w, row, 27, white, 'right')
    })
    box(x, y + h - 2, w, 2, rule)
  }
  const bar = bottom + 36,
    total = shots.at(-1).to
  shots.forEach((shot, i) => {
    const k = (right - side) / total
    box(
      side + k * shot.from,
      bar,
      Math.max(1, k * length(shot) - 4),
      9,
      i >= start && i < start + PER_PAGE ? lime : rule,
    )
  })
  stamp(
    'SRC   ' + tc(settings.startFrame + page[0].from) + '  →  ' + tc(settings.startFrame + page.at(-1).to),
    side,
    bar + 50,
    25,
  )
  const legend = page.some((s) => s.manual) ? '画面运动（绿色为手动标注）' : '画面运动估计'
  label('中帧预览   /   原片入点   /   ' + legend, right, bar + 50, 25, gray, Infinity, 500, sans, 'right')

  function draw(i, image) {
    const shot = page[i],
      [x, y] = origin(i)
    const imageW = wide ? w : Math.min(w * 0.54, Math.round(h * ratio))
    const imageH = wide ? h - 170 : h
    const scale = Math.min(imageW / image.width, imageH / image.height)
    const dw = image.width * scale,
      dh = image.height * scale
    box(x, y, imageW, imageH, '#060709')
    ctx.drawImage(image, x + (imageW - dw) / 2, y + (imageH - dh) / 2, dw, dh)
    const num = pad(start + i + 1)
    const duration = seconds(length(shot)) + 's'
    const at = tc(settings.startFrame + shot.from)
    const swatches = (left, cy, width) =>
      shot.palette.forEach((color, j) => {
        box(left + (j * width) / 5, cy, width / 5 - 3, 24, color)
      })
    if (wide) {
      stamp(num, x, y + imageH + 48, 35, lime)
      label(shot.title, x + 68, y + imageH + 48, 35, white, w - 240, 600)
      stamp(duration, x + w, y + imageH + 48, 30, white, 'right')
      stamp(at, x, y + imageH + 111, 27)
      label(motion(shot), x + 215, y + imageH + 111, 25, shot.manual ? lime : white, 179)
      label(shot.scale, x + 411, y + imageH + 111, 25, gray, w - 608)
      swatches(x + w - 169, y + imageH + 99, 172)
      box(x, y + h - 2, w, 2, rule)
    } else {
      const left = x + imageW + 32,
        width = w - imageW - 32
      box(left, y, width, 2, rule)
      stamp(num, left, y + 52, 40, lime)
      stamp(duration, x + w, y + 52, 29, white, 'right')
      label(shot.title, left, y + 117, 34, white, width, 600)
      stamp(at, left, y + 181, 28)
      label(motion(shot), left, y + h - 198, 30, shot.manual ? lime : white, width)
      label(shot.scale, left, y + h - 146, 27, gray, width)
      swatches(left, y + h - 72, width)
      box(left, y + h - 2, width, 2, rule)
    }
  }
  return { canvas, draw }
}

// Copy only the serializable editing fields. Never put a File, Blob URL,
// file-system path or transient preview data into analysis.json.
function snapshot(input, config) {
  const { startFrame = 0, sourceName, name, subject, style, aspect } = config
  const settings = {
    startFrame,
    name: String(name || '未命名项目'),
    subject: String(subject ?? ''),
    style: String(style ?? ''),
    aspect: line(aspect) || '16:9',
  }
  if (sourceName) settings.sourceName = String(sourceName).split(/[\\/]/).at(-1)
  if (!Number.isSafeInteger(startFrame) || startFrame < 0 || !input.length || input.length > 999)
    throw Error('请先选择有效片段并完成拉片。')
  const shots = input.map(({ from, to, title, action, palette, motion, confidence, scale, manual }, i) => {
    if (
      !Number.isSafeInteger(from) ||
      !Number.isSafeInteger(to) ||
      from < 0 ||
      to <= from ||
      (i && from < input[i - 1].to) ||
      startFrame + to >= 24 * 3600 * FPS
    )
      throw Error('镜头时间码无效，请检查切点和截取范围。')
    if (!Array.isArray(palette) || palette.length !== 5 || palette.some((c) => !/^#[\da-f]{6}$/i.test(c)))
      throw Error('镜头色板缺失，请重新拉片。')
    return {
      from,
      to,
      title: String(title || '镜头 ' + pad(i + 1)),
      action: String(action ?? ''),
      palette: [...palette],
      motion: Object.hasOwn(movement, motion) ? motion : 'mixed',
      confidence: Number.isFinite(confidence) ? Math.max(0, Math.min(1, confidence)) : 0,
      scale: String(scale || '未标注'),
      manual: manual === true,
    }
  })
  return { settings, shots }
}

function jpeg(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob?.type === 'image/jpeg' ? resolve(blob) : reject(Error('无法生成 JPEG 图片。'))),
      'image/jpeg',
      0.94,
    )
  })
}

// Store the already compressed JPEGs as separate Blob chunks. This avoids
// allocating another full archive-sized Uint8Array on completion.
function archive() {
  const parts = []
  const zip = new Zip((error, chunk) => {
    if (error) throw error
    parts.push(new Blob([chunk]))
  })
  return {
    add(name, bytes) {
      const entry = new ZipPassThrough(name)
      zip.add(entry)
      entry.push(bytes, true)
    },
    finish() {
      zip.end()
      return new Blob(parts, { type: 'application/zip' })
    },
  }
}

async function render(input, config, { capture, signal, onProgress }, pack) {
  signal?.throwIfAborted()
  const { shots, settings } = snapshot(input, config)
  const count = pack ? shots.length : Math.min(shots.length, PER_PAGE)
  const total = pack ? count * 3 : count
  const zip = pack ? archive() : null
  let done = 0
  for (let start = 0; start < count; start += PER_PAGE) {
    let page
    for (let i = start; i < Math.min(start + PER_PAGE, count); i++) {
      const images = framesFor(shots[i], i)
      for (const j of pack ? [0, 1, 2] : [1]) {
        signal?.throwIfAborted()
        const [file, frame] = images[j]
        const image = await capture(frame)
        signal?.throwIfAborted()
        if (!image?.width || !image.height) throw Error('无法读取视频画面，请检查片段范围。')
        if (j === 1) {
          page ??= contactPage(shots, settings, start, image.width / image.height)
          page.draw(i - start, image)
        }
        if (pack) zip.add(file, new Uint8Array(await (await jpeg(image)).arrayBuffer()))
        signal?.throwIfAborted()
        done++
        onProgress?.(done, total)
      }
    }
    signal?.throwIfAborted()
    const sheet = await jpeg(page.canvas)
    page.canvas.width = 0
    signal?.throwIfAborted()
    if (!pack) return sheet
    zip.add('sheet-' + pad(start / PER_PAGE + 1) + '.jpg', new Uint8Array(await sheet.arrayBuffer()))
  }
  signal?.throwIfAborted()
  for (const [file, bytes] of Object.entries(documents(shots, settings))) zip.add(file, bytes)
  return zip.finish()
}

export function referenceSheet(shots, settings, options) {
  return render(shots, settings, options, false)
}
export function referencePack(shots, settings, options) {
  return render(shots, settings, options, true)
}
