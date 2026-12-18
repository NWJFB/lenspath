import { zipSync } from 'fflate'
import { save } from './export.js'
import { aspects, cameraAt, clamp, frameTime, movement, seconds, total, two } from './model.js'

const frameNames = ['首帧', '中帧', '尾帧']
const tools = [
  ['arrow', 'arrow-up-right', '箭头'],
  ['pen', 'pencil', '画笔'],
  ['box', 'square', '矩形'],
  ['text', 'letter-t', '文字'],
]
const swatches = [
  ['#ffcf32', '黄色'],
  ['#ff574f', '红色'],
  ['#4be4ac', '薄荷绿'],
  ['#51c9ff', '天蓝色'],
  ['#ffffff', '白色'],
]
const styles = `
  #drawboard{--blue:#0a84ff;--lime:#0a84ff;--edge:#3a3b3e;color:#f3f4f6;background:#202123;
    width:min(1460px,96vw);height:min(1000px,94dvh);max-width:none;max-height:none;
    padding:0;border:1px solid #48494d;border-radius:16px;overflow:hidden;
    box-shadow:0 26px 100px #0009;font-size:13px}
  #drawboard[open]{display:flex;flex-direction:column}
  #drawboard::backdrop{background:#08090bce;backdrop-filter:blur(12px)}
  #drawboard [hidden]{display:none!important}
  #drawboard button{color:#e1e2e4;min-height:32px;padding:0 10px;white-space:nowrap;flex:none;border-radius:7px}
  #drawboard button:hover:not(:disabled){background:#ffffff17;color:white}
  #drawboard button[aria-pressed=true]{background:#48494d;color:white;box-shadow:0 1px 2px #0004}
  #drawboard button.dbMain,#drawboard button[data-tool][aria-pressed=true]{background:var(--blue);color:white}
  #drawboard button.dbMain:hover{background:#409cff}
  #drawboard button:focus-visible,#drawboard input:focus-visible{outline-color:#69b9ff}
  #drawboard .dbRow{display:flex;gap:8px;align-items:center;min-width:0}
  #drawboard .dbBar{padding:12px 17px;background:#292a2d;flex:none}
  #drawboard .dbBar strong{font-size:15px;letter-spacing:.015em;white-space:nowrap}
  #drawboard .dbGrow{flex:1;min-width:0}
  #drawboard .dbCut{white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
  #drawboard .dbTools{justify-content:center;padding:10px;gap:9px;flex-wrap:wrap;flex:none}
  #drawboard .dbGroup{background:#151618;padding:3px;gap:2px;border-radius:9px}
  #drawboard .dbGroup button{min-height:30px}
  #drawboard [data-pin]{position:relative;min-width:54px}
  #drawboard [data-marked=true]:after{content:"";width:5px;height:5px;border-radius:50%;position:absolute;
    right:5px;top:5px;background:#65b9ff}
  #drawboard .dbRule{height:21px;width:1px;background:#ffffff24;margin:0 4px}
  #drawboard .dbMono{font:12px var(--mono,monospace);font-variant-numeric:tabular-nums;color:#b9bbc2}
  #drawboard .dbColors{gap:1px}
  #drawboard button[data-color]{width:29px;padding:0;box-shadow:none;background:none}
  #drawboard button[data-color] span{width:19px;height:19px;flex:none;border-radius:50%;background:var(--swatch)}
  #drawboard button[data-color][aria-pressed=true] span{box-shadow:0 0 0 2px #202123,0 0 0 3.5px #bec1c8}
  #drawboard input[type=color]{width:23px;height:23px;padding:0;border:0;background:none;cursor:pointer}
  #drawboard input[type=color]::-webkit-color-swatch-wrapper{padding:1px}
  #drawboard input[type=color]::-webkit-color-swatch{border:1px solid #ddd7;border-radius:6px}
  #drawboard input[type=range]{width:88px;flex:none;height:26px}
  #drawboard #dbWidth{min-width:3.2em;text-align:right}
  #drawboard .dbViewport{position:relative;flex:1;min-height:142px;background:#101113;overflow:hidden;
    border-block:1px solid #151619;display:grid;place-items:center;container-type:size}
  #drawboard .dbPlate{position:relative;width:min(100cqw,calc(100cqh * var(--ratio)));aspect-ratio:var(--ratio)}
  #drawboard .dbPlate canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
  #drawboard #dbInk{touch-action:none;cursor:crosshair;user-select:none}
  #drawboard #dbEditor{position:absolute;inset:auto 10px 10px;max-width:460px;margin:auto;padding:7px;
    background:#27282b;border:1px solid #535459;border-radius:9px;box-shadow:0 6px 24px #0007}
  #drawboard #dbEditor input{flex:1;min-width:0;background:#151618;border-radius:6px;
    height:33px;color:white;border:1px solid #414348;padding:0 10px;font-size:15px}
  #drawboard #dbEditor button{padding:0 8px}
  #drawboard #dbBusy{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;
    justify-content:center;background:#101113e6;gap:14px}
  #drawboard progress{width:min(320px,82%);accent-color:#0a84ff;height:8px}
  #drawboard .dbMinor{background:#3d3e42}
  #drawboard #dbNote{padding:8px 16px;font-size:12px;color:#b7bac1;line-height:1.5;min-height:34px}
  #drawboard .dbBar:first-of-type{border-bottom:1px solid var(--edge)}
  #drawboard .dbBottom{border-top:1px solid var(--edge)}
  #drawboard #dbShot{font-size:13px;font-weight:550}
  #drawboard #dbClock{color:#8ccaff}
  #drawboard #dbProject{color:#b9bbc2}
  @media(max-width:950px){
    #drawboard .dbTools{gap:5px}
    #drawboard .dbTools button{padding:0 7px}
    #drawboard .dbTools .dbRule{display:none}
    #drawboard [data-tool] svg{display:none}
    #drawboard #dbProject{display:none}
    #drawboard .dbBar{padding:9px 12px}
  }
  @media(max-width:740px){
    #drawboard{width:100vw;height:100dvh;border-radius:0;border:0;overflow:auto}
    #drawboard .dbBar{flex-wrap:wrap;gap:5px}
    #drawboard .dbTools{padding:7px 6px}
    #drawboard .dbBar strong{font-size:14px}
    #drawboard .dbBar .dbRule{display:none}
    #drawboard .dbBar button{padding:0 7px}
    #drawboard #dbShot{display:none}
    #drawboard .dbBottom{justify-content:flex-end}
    #drawboard .dbBottom .dbGrow{display:none}
    #drawboard #dbClock{display:none}
    #drawboard #dbNote{padding:6px 10px;min-height:30px}
    #drawboard .dbViewport{min-height:180px}
    #drawboard .dbTools .dbColors button[data-color]{width:24px;padding:0}
    #drawboard button[data-color] span{width:17px;height:17px}
    #drawboard input[type=range]{width:70px}
  }
  @media(max-width:480px){
    #drawboard .dbBar:first-of-type{justify-content:space-between}
    #drawboard .dbBar strong{display:none}
    #drawboard .dbBar .dbGrow{display:none}
    #drawboard [data-pin]{min-width:42px}
    #drawboard .dbBottom button{font-size:12px}
    #drawboard .dbBottom svg{display:none}
    #drawboard .dbBottom{justify-content:center}
    #drawboard .dbBar button{padding:0 6px}
  }
`

function panel() {
  const node = document.createElement('dialog')
  node.id = 'drawboard'
  node.setAttribute('aria-label', '分镜画板')
  const icon = (key) => (typeof ICONS === 'undefined' ? '' : ICONS[key] || '')
  // Static markup only. Titles, dialogue and annotations never enter HTML.
  node.innerHTML = `
    <style>${styles}</style>
    <div class="dbRow dbBar">
      <strong>分镜画板</strong><div class="dbRule"></div>
      <button id="dbPrev" title="上一镜" aria-label="上一镜">${icon('chevron-left') || '‹'}</button>
      <span class="dbMono" id="dbCounter"></span>
      <button id="dbNext" title="下一镜" aria-label="下一镜">${icon('chevron-right') || '›'}</button>
      <span id="dbShot" class="dbCut dbGrow"></span>
      <span id="dbClock" class="dbMono"></span>
      <div class="dbGroup dbRow">${frameNames.map((s, i) => `<button data-pin="${i}">${s}</button>`).join('')}</div>
      <div class="dbRule"></div>
      <button id="dbClose" title="关闭画板" aria-label="关闭画板">${icon('x') || '×'}</button>
    </div>
    <div class="dbTools dbRow">
      <div class="dbGroup dbRow">${tools
        .map(([key, glyph, label]) => `<button data-tool="${key}">${icon(glyph)}${label}</button>`)
        .join('')}</div>
      <div class="dbRule"></div>
      <div class="dbRow dbColors">
        ${swatches.map(([hex, label]) => `<button data-color="${hex}" aria-label="${label}" title="${label}"><span style="--swatch:${hex}"></span></button>`).join('')}
        <input id="dbColor" type="color" aria-label="自选颜色" title="自选颜色">
      </div>
      <div class="dbRule"></div>
      <div class="dbRow">
        <label for="dbWeight">粗细</label>
        <input type="range" id="dbWeight" min="2" max="14" value="5">
        <output class="dbMono" id="dbWidth" for="dbWeight"></output>
      </div>
      <div class="dbRule"></div>
      <div class="dbRow">
        <button id="dbUndo" aria-label="撤销" title="撤销 · Ctrl Z">${icon('arrow-back-up') || '撤销'}</button>
        <button id="dbRedo" aria-label="重做" title="重做 · Ctrl Shift Z">${icon('arrow-forward-up') || '重做'}</button>
        <button id="dbClear" title="清空当前画面，可撤销">清空</button>
      </div>
    </div>
    <div class="dbViewport">
      <div class="dbPlate">
        <canvas id="dbBase" aria-hidden="true"></canvas>
        <canvas id="dbInk" aria-label="分镜标注绘图区"></canvas>
      </div>
      <form class="dbRow" id="dbEditor" hidden>
        <input type="text" maxlength="64" autocomplete="off" aria-label="标注文字" placeholder="输入文字，按回车确认">
        <button class="dbMain">确定</button>
        <button type="button" id="dbCancelText">取消</button>
      </form>
      <div id="dbBusy" hidden>
        <span id="dbInfo"></span><progress></progress>
        <button class="dbMinor" id="dbCancel">取消导出</button>
      </div>
    </div>
    <div class="dbRow" id="dbNote"><span id="dbHint" class="dbCut dbGrow"></span>
      <span id="dbCount" role="status"></span></div>
    <div class="dbRow dbBar dbBottom">
      <span class="dbCut" id="dbProject"></span><span class="dbGrow"></span>
      <button id="dbZip" title="每镜首帧及其标注，打包为 PNG">首帧 ZIP</button>
      <button id="dbSheet" class="dbMinor" title="收录全部标注帧，未标注的镜头采用选中帧">
        ${icon('layout-grid')}分镜表 JPG</button>
      <button id="dbPng" class="dbMain">${icon('download')}当前帧 PNG</button>
    </div>
  `
  document.body.append(node)
  return node
}

// Store coordinates as fractions of the frame. Work in pixels only at paint time.
function paint(ctx, marks) {
  const { width: w, height: h } = ctx.canvas
  const scale = Math.max(w, h) / 1200
  for (const mark of marks) {
    const points = mark.points
    const x = points[0] * w,
      y = points[1] * h
    const dx = points[2] * w - x,
      dy = points[3] * h - y
    const width = mark.weight * scale
    ctx.save()
    ctx.lineCap = ctx.lineJoin = 'round'
    ctx.strokeStyle = ctx.fillStyle = mark.color
    ctx.lineWidth = width
    ctx.shadowColor = 'rgba(0,0,0,.64)'
    ctx.shadowBlur = scale * 3
    ctx.shadowOffsetY = scale
    ctx.beginPath()
    if (mark.tool === 'text') {
      const size = (19 + 3.5 * mark.weight) * scale
      ctx.font = '600 ' + size + 'px "Microsoft YaHei UI","PingFang SC",sans-serif'
      const pad = scale * 7
      const max = w - 2 * pad
      const lines = ['']
      for (const char of mark.text) {
        if (ctx.measureText(lines.at(-1) + char).width > max) lines.push('')
        lines[lines.length - 1] += char
      }
      const len = Math.max(...lines.map((line) => ctx.measureText(line).width))
      const height = size * lines.length * 1.17
      const left = clamp(x, pad, w - len - pad)
      const top = clamp(y - size / 2, pad, h - height - pad)
      ctx.textBaseline = 'middle'
      ctx.fillStyle = '#080a0ec9'
      ctx.roundRect(left - pad, top - pad, len + 2 * pad, height + 2 * pad, scale * 6)
      ctx.fill()
      ctx.shadowBlur = 0
      ctx.fillStyle = mark.color
      lines.forEach((line, i) => ctx.fillText(line, left, top + size * (0.6 + i * 1.17)))
    } else if (mark.tool === 'box') {
      ctx.strokeRect(x, y, dx, dy)
    } else if (mark.tool === 'arrow') {
      const a = Math.atan2(dy, dx)
      const tip = Math.min(Math.hypot(dx, dy) * 0.46, Math.max(21 * scale, width * 4.8))
      ctx.moveTo(x, y)
      ctx.lineTo(x + dx, y + dy)
      for (const sign of [-1, 1]) {
        ctx.moveTo(x + dx, y + dy)
        ctx.lineTo(x + dx - tip * Math.cos(a + sign * 0.54), y + dy - tip * Math.sin(a + sign * 0.54))
      }
      ctx.stroke()
    } else {
      ctx.moveTo(x, y)
      for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i] * w, points[i + 1] * h)
      ctx.stroke()
    }
    ctx.restore()
  }
}

// Key each draft to an exact camera, cast, framing and world-clock position.
// A changed shot cannot inherit strokes from another view at the same index.
function identity(value) {
  const canonical = (item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(
          Object.keys(item)
            .sort()
            .map((key) => [key, item[key]]),
        )
      : item
  const data = JSON.stringify(value, (_, v) => canonical(v))
  let a = 2166136261,
    b = 5381
  for (let i = 0; i < data.length; i++) {
    const n = data.charCodeAt(i)
    a = Math.imul(a ^ n, 16777619)
    b = Math.imul(b, 33) ^ n
  }
  return 'lenspath:ink:v1:' + (a >>> 0).toString(16) + '-' + (b >>> 0).toString(16)
}

function validMark(m) {
  return (
    m &&
    tools.some(([tool]) => tool === m.tool) &&
    /^#[\da-f]{6}$/i.test(m.color) &&
    Number.isInteger(m.weight) &&
    m.weight >= 2 &&
    m.weight <= 14 &&
    Array.isArray(m.points) &&
    m.points.length >= 4 &&
    m.points.length <= 4096 &&
    m.points.length % 2 === 0 &&
    m.points.every((v) => Number.isFinite(v) && v >= 0 && v <= 1) &&
    (m.tool !== 'text' || (typeof m.text === 'string' && m.text.length <= 64))
  )
}

function toBlob(canvas, mime = 'image/png') {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob)
        else reject(Error('画布编码失败，请减少镜头数量后重试'))
      },
      mime,
      0.947,
    ),
  )
}

export function setupDrawboard({ get, pause, close, notify }) {
  const dialog = panel()
  const $ = (id) => dialog.querySelector('#db' + id)
  const bind = (name, fn) => {
    $(name).onclick = fn
  }
  const base = $('Base'),
    ink = $('Ink'),
    editor = $('Editor'),
    field = editor.querySelector('input')
  const pen = ink.getContext('2d')
  const pins = Array.from(dialog.querySelectorAll('[data-pin]'))
  const memory = new Map()
  let stage, project, index, frames, frame, stroke, pointer, exporting, statusTimer
  let tool = 'arrow',
    color = swatches[0][0],
    weight = 5
  const current = () => frames[index]
  function restore(key) {
    if (memory.has(key)) return memory.get(key)
    const state = { key, marks: [], past: [], future: [], volatile: false }
    try {
      const marks = JSON.parse(localStorage.getItem(key))
      if (Array.isArray(marks) && marks.length <= 256 && marks.every(validMark)) state.marks = marks
    } catch {
      state.volatile = true
    }
    // Only vector marks enter storage. Keep undo stacks in the current tab.
    if (memory.size >= 96) memory.delete(memory.keys().next().value)
    memory.set(key, state)
    return state
  }
  function record() {
    const b = frame.board
    try {
      if (b.marks.length) localStorage.setItem(b.key, JSON.stringify(b.marks))
      else localStorage.removeItem(b.key)
      b.volatile = false
    } catch {
      b.volatile = true
    }
    repaint()
    status()
  }
  function commit(next) {
    const b = frame.board
    if (next.length > 256) {
      repaint()
      return status('本帧已有 256 条标注')
    }
    b.past.push(b.marks)
    if (b.past.length > 60) b.past.shift()
    b.future.length = 0
    b.marks = next
    record()
  }
  function history(undo) {
    if (!editor.hidden || exporting || stroke) return
    const b = frame.board
    const [from, to] = undo ? [b.past, b.future] : [b.future, b.past]
    if (!from.length) return
    to.push(b.marks)
    b.marks = from.pop()
    record()
  }
  function buildFrames(phase) {
    let start = 0
    const cast = project.actors?.map(({ id, asset, height, x, z, yaw, visible }) => [
      id,
      asset,
      height,
      x,
      z,
      yaw,
      visible,
      stage.hasAsset?.(asset),
    ])
    return project.shots.map((shot, i) => {
      const count = Math.max(1, Math.round(24 * shot.duration))
      // Updating dialogue and notes must not orphan an unchanged composition.
      const { name, line, action, grade, ...camera } = shot
      const key = identity([project.title, project.aspect, project.set, cast, i, start, camera])
      const seen = new Set()
      const samples = [0, count < 3 ? 0 : Math.floor(count / 2), count - 1].map((local, k) => {
        const sample = {
          shot,
          i,
          k,
          local,
          phase: local / count,
          time: (start + local) / 24,
          board: restore(key + ':' + local),
          duplicate: seen.has(local),
        }
        seen.add(local)
        return sample
      })
      start += count
      const usable = samples.filter((s) => !s.duplicate)
      let selected = usable.find((s) => s.board.marks.length) || samples[0]
      if (i === index) {
        const nearest = usable.reduce((a, b) =>
          Math.abs(phase - a.phase) <= Math.abs(phase - b.phase) ? a : b,
        )
        if (nearest.board.marks.length || !selected.board.marks.length) selected = nearest
      }
      return { samples, selected }
    })
  }
  function status(message) {
    clearTimeout(statusTimer)
    const b = frame.board
    $('Undo').disabled = !b.past.length || !editor.hidden
    $('Redo').disabled = !b.future.length || !editor.hidden
    $('Clear').disabled = !b.marks.length || !editor.hidden
    $('Prev').disabled = index === 0
    $('Next').disabled = index === frames.length - 1
    $('Count').textContent = b.marks.length + ' 条标注'
    $('Hint').textContent =
      message ||
      (b.volatile
        ? '仅本页暂存，请及时导出图片'
        : (tool === 'text' ? '点击画面输入文字' : '拖动绘制' + tools.find((t) => t[0] === tool)[2]) +
          '  ·  标注仅存本机，单独导出图片')
    if (message) statusTimer = setTimeout(() => status(), 3500)
    pins.forEach((button, k) => {
      const s = current().samples[k]
      button.disabled = s.duplicate
      button.setAttribute('aria-pressed', String(s === frame))
      button.dataset.marked = String(!s.duplicate && s.board.marks.length > 0)
      button.title = s.duplicate ? '与前一画面重合' : frameNames[k] + ' · ' + frameTime(s.time)
    })
    for (const button of dialog.querySelectorAll('[data-tool]'))
      button.setAttribute('aria-pressed', String(button.dataset.tool === tool))
    for (const button of dialog.querySelectorAll('[data-color]'))
      button.setAttribute('aria-pressed', String(button.dataset.color === color))
    ink.style.cursor = tool === 'text' ? 'text' : 'crosshair'
    $('Color').value = color
    $('Weight').style.setProperty('--pos', ((weight - 2) / 12) * 100 + '%')
    $('Width').textContent = weight + ' px'
  }
  function repaint() {
    pen.clearRect(0, 0, ink.width, ink.height)
    paint(pen, frame.board.marks)
    if (stroke && (stroke.tool !== 'text' || stroke.text)) paint(pen, [stroke])
  }
  function snapshot(s, extent) {
    return stage.snapshot(s.shot, s.phase, project.aspect, s.time, extent)
  }
  function show(i, k) {
    if (exporting || i < 0 || i >= frames.length || pointer != null) return
    if (!editor.hidden) finishText(true)
    const next = frames[i]
    const target = k === undefined ? next.selected : next.samples[k]
    if (target.duplicate) return
    const picture = snapshot(target, 1536)
    frame = next.selected = target
    index = i
    base.width = ink.width = picture.width
    base.height = ink.height = picture.height
    base.getContext('2d').drawImage(picture, 0, 0)
    dialog.style.setProperty('--ratio', picture.width / picture.height)
    picture.width = picture.height = 1
    $('Counter').textContent = two(index + 1) + ' / ' + two(frames.length)
    $('Shot').textContent = frame.shot.name
    $('Clock').textContent = frameTime(frame.time)
    $('Project').textContent = project.title + '  ·  ' + project.aspect
    repaint()
    status()
  }
  function go(i, k) {
    try {
      show(i, k)
    } catch {
      status('画面读取失败，请检查 WebGL 后重试')
    }
  }
  function point(event) {
    const r = ink.getBoundingClientRect()
    const normalized = (x) => Math.round(clamp(x, 0, 1) * 10000) / 10000
    return [normalized((event.clientX - r.left) / r.width), normalized((event.clientY - r.top) / r.height)]
  }
  function finishText(accept) {
    if (editor.hidden) return
    editor.hidden = true
    const mark = stroke
    stroke = null
    if (accept && field.value.trim()) {
      mark.text = field.value.trim()
      commit([...frame.board.marks, mark])
    } else {
      repaint()
      status()
    }
    field.value = ''
  }
  editor.onsubmit = (e) => {
    e.preventDefault()
    finishText(true)
  }
  field.oninput = () => {
    stroke.text = field.value
    repaint()
  }
  bind('CancelText', () => finishText(false))
  ink.onpointerdown = (e) => {
    if (exporting || pointer != null || e.button !== 0) return
    e.preventDefault()
    if (!editor.hidden) finishText(true)
    const p = point(e)
    stroke = { tool, color, weight, points: [...p, ...p] }
    if (tool === 'text') {
      editor.hidden = false
      field.focus()
      status()
      return
    }
    pointer = e.pointerId
    ink.setPointerCapture(pointer)
  }
  ink.onpointermove = (e) => {
    if (pointer !== e.pointerId || !stroke) return
    const p = point(e)
    const points = stroke.points
    if (stroke.tool === 'pen' && points.length < 4096) {
      if (Math.hypot(p[0] - points.at(-2), p[1] - points.at(-1)) < 0.00095) return
      points.push(...p)
    } else points.splice(-2, 2, ...p)
    repaint()
  }
  ink.onpointerup = (e) => {
    if (pointer !== e.pointerId || !stroke) return
    ink.onpointermove(e)
    const mark = stroke
    pointer = null
    stroke = null
    const p = mark.points
    if (p.length > 4 || Math.hypot(p[0] - p[2], p[1] - p[3]) > 0.002) commit([...frame.board.marks, mark])
    else repaint()
  }
  ink.onlostpointercapture = ink.onpointercancel = (e) => {
    if (pointer !== e.pointerId) return
    pointer = stroke = null
    repaint()
  }
  function adjust() {
    if (!editor.hidden) {
      Object.assign(stroke, { weight, color })
      repaint()
    }
    status()
  }
  for (const el of dialog.querySelectorAll('[data-tool]'))
    el.onclick = () => {
      finishText(true)
      tool = el.dataset.tool
      status()
    }
  for (const el of dialog.querySelectorAll('[data-color]'))
    el.onclick = () => {
      color = el.dataset.color
      adjust()
    }
  $('Color').oninput = (e) => {
    color = e.target.value
    adjust()
  }
  $('Weight').oninput = (e) => {
    weight = Number(e.target.value)
    adjust()
  }
  pins.forEach((el, k) => {
    el.onclick = () => go(index, k)
  })
  bind('Prev', () => go(index - 1))
  bind('Next', () => go(index + 1))
  bind('Undo', () => history(true))
  bind('Redo', () => history(false))
  bind('Clear', () => {
    if (!stroke && !exporting) commit([])
  })
  dialog.onkeydown = (e) => {
    if (exporting || e.target === field || e.isComposing) return
    const k = e.key.toLowerCase()
    if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y')) {
      e.preventDefault()
      history(k === 'z' && !e.shiftKey)
    } else if (e.target.tagName !== 'INPUT' && (k === 'arrowleft' || k === 'arrowright')) {
      e.preventDefault()
      go(index + (k === 'arrowleft' ? -1 : 1))
    }
  }
  const imageName = (s) => two(s.i + 1) + '-' + frameNames[s.k] + '.png'
  async function exportImages(kind) {
    if (exporting || pointer != null) return
    finishText(true)
    const job = (exporting = { cancelled: false })
    const progress = dialog.querySelector('progress')
    const busy = $('Busy')
    const controls = dialog.querySelectorAll('.dbBar, .dbTools')
    for (const el of controls) el.inert = true
    busy.hidden = false
    const advance = async (i, n) => {
      progress.max = n
      progress.value = i
      $('Info').textContent = '正在导出  ' + (i + 1) + ' / ' + n
      await new Promise((resolve) => setTimeout(resolve, 20))
      if (job.cancelled) throw Error('已取消导出')
    }
    try {
      let blob, filename
      if (kind === 'png') {
        await advance(0, 1)
        const result = snapshot(frame, 1920)
        paint(result.getContext('2d'), frame.board.marks)
        blob = await toBlob(result)
        filename = imageName(frame)
      } else if (kind === 'zip') {
        const files = {}
        for (const [i, f] of frames.entries()) {
          await advance(i, frames.length)
          const s = f.samples[0]
          const result = snapshot(s, 1920)
          paint(result.getContext('2d'), s.board.marks)
          files[imageName(s)] = new Uint8Array(await (await toBlob(result)).arrayBuffer())
          result.width = result.height = 1
        }
        blob = new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' })
        filename = '首帧.zip'
      } else {
        const entries = frames.flatMap((f) => {
          const marked = f.samples.filter((s) => !s.duplicate && s.board.marks.length)
          return marked.length ? marked : [f.selected]
        })
        blob = await sheet(project, entries, advance, snapshot)
        filename = '分镜表.jpg'
      }
      if (job.cancelled) throw Error('已取消导出')
      save(blob, project.title + '-' + filename)
      status('已导出 ' + filename)
    } catch (e) {
      status(e.message || '导出失败，请检查浏览器可用内存')
    } finally {
      busy.hidden = true
      for (const el of controls) el.inert = false
      exporting = null
    }
  }
  bind('Png', () => exportImages('png'))
  bind('Sheet', () => exportImages('sheet'))
  bind('Zip', () => exportImages('zip'))
  bind('Cancel', () => {
    if (exporting) exporting.cancelled = true
  })
  bind('Close', () => {
    finishText(true)
    dialog.close()
  })
  dialog.oncancel = (e) => {
    if (exporting) {
      e.preventDefault()
      exporting.cancelled = true
    } else if (!editor.hidden) {
      e.preventDefault()
      finishText(false)
    }
  }
  dialog.onclose = () => {
    clearTimeout(statusTimer)
    stroke = pointer = null
    base.width = base.height = ink.width = ink.height = 1
    close()
  }
  return function open() {
    if (dialog.open) return
    const view = get()
    if (!view.stage) return notify('打开分镜画板需要 WebGL 2')
    pause()
    stage = view.stage
    project = structuredClone(view.project)
    index = view.index
    try {
      stage.setProject(project)
      frames = buildFrames(view.phase || 0)
      show(index)
      dialog.showModal()
    } catch {
      close()
      notify('画板无法读取场景，请检查当前镜头和 WebGL 状态')
    }
  }
}

async function sheet(project, entries, advance, snapshot) {
  const ratio = aspects[project.aspect]
  const cols = Math.min(entries.length, ratio < 1 ? 4 : ratio === 1 ? 3 : 2)
  const rows = Math.ceil(entries.length / cols)
  // Cap pixels for mobile browsers even with all 36 annotated backgrounds.
  const width = Math.max(1200, Math.min(2080, cols * 950 + 136))
  const gap = 28,
    margin = 48
  const w = Math.floor((width - margin * 2 - (cols - 1) * gap) / cols),
    h = Math.round(w / ratio)
  const step = h + 133,
    height = 172 + rows * step + 18
  const scale = Math.min(1, Math.sqrt(13000000 / (width * height)), 7940 / height)
  const out = document.createElement('canvas')
  out.width = Math.floor(width * scale)
  out.height = Math.floor(height * scale)
  const ctx = out.getContext('2d')
  ctx.scale(scale, scale)
  ctx.fillStyle = '#f6f7fa'
  ctx.fillRect(0, 0, width, height)
  function label(text, x, y, size, color, max, bold = false) {
    ctx.font = (bold ? '600 ' : '400 ') + size + 'px "Microsoft YaHei UI","PingFang SC",sans-serif'
    ctx.fillStyle = color
    let str = String(text)
    if (ctx.measureText(str).width > max) {
      while (str.length && ctx.measureText(str + '…').width > max) str = str.slice(0, -1)
      str += '…'
    }
    ctx.fillText(str, x, y)
  }
  label(project.title, margin, 74, 43, '#14161a', width - 338, true)
  label('LENSPATH', width - 249, 71, 31, '#0072d9', 204, true)
  label(
    '分镜表    /    ' +
      project.shots.length +
      ' 镜    /    ' +
      seconds(total(project)) +
      ' 秒    /    ' +
      project.aspect +
      '    /    24 fps',
    margin,
    124,
    24,
    '#57616f',
    width - 2 * margin,
  )
  for (const [i, s] of entries.entries()) {
    await advance(i, entries.length)
    const image = snapshot(s, Math.ceil(Math.max(w, h) * scale))
    paint(image.getContext('2d'), s.board.marks)
    const x = margin + (i % cols) * (w + gap),
      y = 169 + Math.floor(i / cols) * step
    ctx.drawImage(image, x, y, w, h)
    image.width = image.height = 1
    const lens = Number(cameraAt(s.shot, s.phase).lens.toFixed(1))
    label(two(s.i + 1) + '    ' + s.shot.name, x, y + h + 39, 27, '#14161a', w - 164, true)
    label(frameNames[s.k] + '   ' + frameTime(s.time), x + w - 156, y + h + 37, 20, '#0072d9', 156, true)
    label(
      movement(s.shot) + '   ·   ' + lens + ' mm   ·   ' + seconds(s.shot.duration) + ' 秒',
      x,
      y + h + 72,
      22,
      '#505c69',
      w,
    )
    if (s.shot.line) label(s.shot.line, x, y + h + 105, 21, '#222a34', w)
  }
  return toBlob(out, 'image/jpeg')
}
