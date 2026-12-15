import {
  demo,
  aspects,
  controls,
  motions,
  lights,
  total,
  two,
  clamp,
  limit,
  parseProject,
  frameTime,
  locate,
} from './model.js'
import { makeStage } from './stage.js'
import { planShots, shotPrompt } from './director.js'
import { save, projectFile, markdown, exportPack } from './export.js'

const $ = (id) => document.getElementById(id)
const text = (id, t) => {
  $(id).textContent = t
}
const bind = (id, fn) => ($(id).onclick = fn)
const svg = (name) => ICONS[name] // Only static, bundled Tabler assets are passed to innerHTML.
const icon = (id, name) => {
  $(id).innerHTML = svg(name)
}
const key = 'lenspath:draft:v1'
const modal = $('modal'),
  canvas = $('canvas'),
  strip = $('strip')
let project = demo(),
  index = 0,
  phase = 0,
  stage,
  playing = false,
  clock = 0,
  repeat = false
let storage = true,
  initialWarning = '',
  toastTimer
try {
  const draft = localStorage.getItem(key)
  if (draft) project = parseProject(draft)
} catch {
  storage = false
  initialWarning = '草稿不可用，本次请手动导出工程。'
}
const current = () => project.shots[index]
const elapsed = (i) => project.shots.slice(0, i).reduce((sum, s) => sum + s.duration, 0)
const time = () => elapsed(index) + current().duration * phase

function notify(message) {
  clearTimeout(toastTimer)
  text('toast', message)
  $('toast').hidden = false
  toastTimer = setTimeout(() => ($('toast').hidden = true), 3200)
}
for (const el of document.querySelectorAll('[data-i]')) {
  el.innerHTML = svg(el.dataset.i)
  if (el.title) el.setAttribute('aria-label', el.title)
}
function node(parent, tag, label, cls) {
  const el = document.createElement(tag)
  if (label != null) el.textContent = label
  if (cls) el.className = cls
  parent.append(el)
  return el
}
function action(parent, label, glyph, handler) {
  const button = node(parent, 'button')
  button.innerHTML = svg(glyph)
  button.append(label)
  button.onclick = handler
  return button
}

// One undo entry per gesture, even when a slider sends dozens of events.
const back = [],
  ahead = []
const snapshot = () => ({ project: structuredClone(project), index })
let lastEdit = '',
  lastAt = 0
function begin(group = '') {
  pause()
  const now = performance.now()
  if (!group || lastEdit !== group || now - lastAt > 500) {
    back.push(snapshot())
    if (back.length > 60) back.shift()
  }
  lastEdit = group
  lastAt = now
  ahead.length = 0
}
function storeDraft() {
  $('undo').disabled = !back.length
  $('redo').disabled = !ahead.length
  if (storage)
    try {
      localStorage.setItem(key, JSON.stringify(project))
    } catch {
      storage = false
      notify('浏览器无法保存草稿，请导出工程备份。')
    }
}
function travel(from, to) {
  if (!from.length) return
  pause()
  to.push(snapshot())
  ;({ project, index } = from.pop())
  phase = 0
  lastEdit = ''
  refresh()
}
bind('undo', () => travel(back, ahead))
bind('redo', () => travel(ahead, back))
function replace(p) {
  begin()
  project = p
  index = 0
  phase = 0
  refresh()
}

function fit() {
  const m = $('matte')
  m.classList.toggle('vertical', project.aspect === '9:16')
  const ratio = aspects[project.aspect]
  const w = Math.min(m.clientWidth, m.clientHeight * ratio)
  $('gate').style.width = w + 'px'
  $('gate').style.height = w / ratio + 'px'
}
function position(slider) {
  slider.style.setProperty('--pos', (100 * (slider.value - slider.min)) / (slider.max - slider.min) + '%')
}
function draw() {
  const t = time()
  $('scrub').value = t
  position($('scrub'))
  text('current', frameTime(t))
  text('readout', current().lens + ' mm  ·  ' + motions[current().motion])
  stage?.draw(current(), phase, project.aspect, t, playing)
}
function pause() {
  if (!playing) return
  playing = false
  cancelAnimationFrame(clock)
  icon('play', 'player-play')
  $('play').title = '播放 (空格)'
  $('play').setAttribute('aria-label', $('play').title)
  draw()
  queuePreviews()
}
function seek(t) {
  const previous = index
  ;({ index, phase } = locate(project.shots, t))
  if (index !== previous) sync()
  draw()
}
function jump(i) {
  pause()
  index = clamp(i, 0, project.shots.length - 1)
  lastEdit = ''
  phase = 0
  sync()
  draw()
}
function play() {
  if (playing) {
    pause()
    return
  }
  if (!stage) return
  const end = total(project)
  const start = performance.now() - (time() >= end ? 0 : time() * 1000)
  playing = true
  icon('play', 'player-pause')
  $('play').title = '暂停 (空格)'
  $('play').setAttribute('aria-label', $('play').title)
  function tick(now) {
    if (!playing) return
    const t = (now - start) / 1000
    if (t >= end && !repeat) {
      seek(end)
      pause()
      return
    }
    seek(t % end)
    clock = requestAnimationFrame(tick)
  }
  clock = requestAnimationFrame(tick)
}
bind('previous', () => jump(index - 1))
bind('next', () => jump(index + 1))
bind('play', play)
bind('loop', () => {
  repeat = !repeat
  $('loop').setAttribute('aria-pressed', String(repeat))
})
$('scrub').oninput = () => {
  pause()
  seek(Number($('scrub').value))
}
bind('grid', () => {
  const g = document.querySelector('.thirds')
  g.hidden = !g.hidden
  $('grid').setAttribute('aria-pressed', String(!g.hidden))
})
function expand() {
  const open = $('stage').classList.toggle('expand')
  icon('expand', open ? 'minimize' : 'maximize')
  $('expand').title = open ? '还原预览 (Esc)' : '放大预览 (F)'
  $('expand').setAttribute('aria-label', $('expand').title)
  fit()
  draw()
}
bind('expand', expand)
$('aspect').onchange = () => {
  begin()
  project.aspect = $('aspect').value
  refresh()
}

const cache = new Map()
let timer
function queuePreviews(delay = 50) {
  clearTimeout(timer)
  timer = setTimeout(function renderNext() {
    if (playing || !stage || modal.open) return
    for (const [i, s] of project.shots.entries()) {
      const img = strip.children[i].querySelector('img')
      const id = JSON.stringify([s, elapsed(i), project.aspect])
      if (img.dataset.key === id) continue
      if (!cache.has(id)) {
        const c = stage.snapshot(s, 0, project.aspect, elapsed(i), 360)
        if (cache.size >= 36) cache.delete(cache.keys().next().value)
        cache.set(id, c.toDataURL('image/jpeg', 0.91))
        draw()
      }
      img.src = cache.get(id)
      img.dataset.key = id
      timer = setTimeout(renderNext, 30)
      return
    }
  }, delay)
}
function renderStrip() {
  const scroll = strip.scrollLeft
  strip.replaceChildren()
  for (const [i, s] of project.shots.entries()) {
    const btn = node(strip, 'button', null, 'card')
    btn.onclick = () => jump(i)
    btn.draggable = true
    btn.ondragstart = (e) => {
      e.dataTransfer.setData('application/x-lenspath', String(i))
    }
    btn.ondragover = (e) => e.preventDefault()
    btn.ondrop = (e) => {
      e.preventDefault()
      const from = e.dataTransfer.getData('application/x-lenspath')
      if (from && Number.isInteger(+from) && project.shots[+from]) move(+from, i)
    }
    const still = node(btn, 'div', null, 'still')
    const img = node(still, 'img')
    img.alt = ''
    img.draggable = false
    node(still, 'span', two(i + 1))
    node(still, 'small', s.duration + 's')
    const info = node(btn, 'div', null, 'line')
    node(info, 'strong', s.name)
    node(info, 'em', motions[s.motion])
    const id = JSON.stringify([s, elapsed(i), project.aspect])
    if (cache.has(id)) {
      img.src = cache.get(id)
      img.dataset.key = id
    }
  }
  const add = action(strip, '', 'plus', () => insert(false))
  add.id = 'add'
  add.title = '添加镜头'
  add.setAttribute('aria-label', add.title)
  strip.scrollLeft = scroll
  queuePreviews()
}
function timing() {
  const length = total(project)
  text('count', project.shots.length + ' 镜 · ' + length + ' 秒')
  text('total', frameTime(length))
  $('scrub').max = length
  $('cuts').replaceChildren()
  project.shots.forEach((_, i) => {
    if (i) node($('cuts'), 'b').style.left = (100 * elapsed(i)) / length + '%'
  })
}
const sliders = {}
for (const [field, [label, min, max, step, unit]] of Object.entries(controls)) {
  const row = node($('ranges'), 'div', null, 'parameter')
  node(row, 'label', label).htmlFor = field
  const input = node(row, 'input')
  const box = node(row, 'div', null, 'number'),
    num = node(box, 'input')
  node(box, 'span', unit)
  Object.assign(input, { id: field, type: 'range', min, max, step })
  Object.assign(num, { type: 'number', min, max, step })
  num.setAttribute('aria-label', label + '数值')
  input.oninput = () => adjust(field, Number(input.value))
  num.onchange = () => {
    if (num.value === '') {
      num.value = current()[field]
      return
    }
    const v = clamp(Number(num.value), min, max)
    adjust(field, Number((Math.round(v / step) * step).toFixed(2)))
  }
  num.onkeydown = (e) => {
    if (e.key === 'Enter') num.blur()
  }
  sliders[field] = [input, num]
}
function group(parent, labels, icons, field) {
  return Object.entries(labels).map(([v, label], i) => {
    const b = action($(parent), label, icons[i], () => adjust(field, v))
    b.dataset.value = v
    return b
  })
}
const motionButtons = group(
  'motions',
  motions,
  ['focus-2', 'zoom-in', 'zoom-out', 'rotate-360', 'arrows-horizontal', 'arrow-bar-to-up'],
  'motion',
)
const lightButtons = group('lights', lights, ['sunset', 'sun', 'moon'], 'light')
function inspector() {
  const s = current()
  for (const [field, [input, num]] of Object.entries(sliders)) {
    input.value = num.value = s[field]
    position(input)
  }
  for (const b of motionButtons) b.setAttribute('aria-pressed', String(b.dataset.value === s.motion))
  for (const b of lightButtons) b.setAttribute('aria-pressed', String(b.dataset.value === s.light))
}
function sync() {
  inspector()
  text('index', two(index + 1))
  text('shotLabel', two(index + 1) + '  ' + current().name)
  $('name').value = current().name
  $('previous').disabled = $('left').disabled = index === 0
  $('next').disabled = $('right').disabled = index === project.shots.length - 1
  $('remove').disabled = project.shots.length === 1
  $('duplicate').disabled = $('add').disabled = project.shots.length >= limit
  for (const [i, card] of [...strip.querySelectorAll('.card')].entries()) {
    card.classList.toggle('selected', i === index)
    card.setAttribute('aria-pressed', String(i === index))
  }
  const rect = strip.children[index].getBoundingClientRect(),
    view = strip.getBoundingClientRect()
  if (rect.left < view.left) strip.scrollLeft += rect.left - view.left - 4
  if (rect.right > view.right) strip.scrollLeft += rect.right - view.right + 4
}
function refresh() {
  text('title', project.title)
  text('ratio', project.aspect)
  $('aspect').value = project.aspect
  timing()
  fit()
  renderStrip()
  sync()
  draw()
  storeDraft()
}
function edited() {
  inspector()
  const card = strip.children[index]
  card.querySelector('small').textContent = current().duration + 's'
  card.querySelector('em').textContent = motions[current().motion]
  timing()
  draw()
  storeDraft()
  queuePreviews(200)
}
function adjust(field, value) {
  if (current()[field] === value) {
    inspector()
    return
  }
  begin(field + index)
  current()[field] = value
  phase = 0
  edited()
}
$('name').onchange = () => {
  const name = $('name').value.trim()
  if (name && name !== current().name) {
    begin()
    current().name = name
    refresh()
  } else $('name').value = current().name
}
$('name').onkeydown = (e) => {
  if (e.key === 'Enter') $('name').blur()
}
function move(from, to) {
  if (from === to || to < 0 || to >= project.shots.length) return
  begin()
  project.shots.splice(to, 0, project.shots.splice(from, 1)[0])
  index = to
  phase = 0
  refresh()
}
function insert(copy) {
  if (project.shots.length >= limit) {
    notify('每个工程最多 12 镜')
    return
  }
  begin()
  const s = copy
    ? { ...current(), name: current().name.slice(0, 24) + ' 副本' }
    : { ...demo().shots[0], motion: 'still', light: current().light, name: '新镜头' }
  project.shots.splice(++index, 0, s)
  phase = 0
  refresh()
}
bind('left', () => move(index, index - 1))
bind('right', () => move(index, index + 1))
bind('duplicate', () => insert(true))
bind('remove', () => {
  if (project.shots.length === 1) return
  begin()
  project.shots.splice(index, 1)
  index = Math.min(index, project.shots.length - 1)
  phase = 0
  refresh()
  notify('已删除镜头，可撤销')
})

let drag
canvas.onpointerdown = (e) => {
  if (e.button !== 0 || drag) return
  pause()
  drag = {
    id: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    a: current().azimuth,
    h: current().elevation,
    started: false,
  }
  canvas.setPointerCapture(e.pointerId)
}
canvas.onpointermove = (e) => {
  if (!drag || e.pointerId !== drag.id) return
  const x = e.clientX - drag.x,
    y = e.clientY - drag.y
  if (!drag.started) {
    if (Math.hypot(x, y) < 3) return
    begin()
    phase = 0
    drag.started = true
  }
  current().azimuth =
    ((((Math.round(drag.a - (x * 240) / canvas.clientWidth) + 540) % 360) + 360) % 360) - 180
  current().elevation = clamp(Math.round(drag.h + (y * 100) / canvas.clientHeight), -10, 65)
  edited()
}
canvas.onlostpointercapture = () => (drag = null)
canvas.onwheel = (e) => {
  e.preventDefault()
  adjust('distance', clamp(Math.round((current().distance + Math.sign(e.deltaY) * 0.4) * 10) / 10, 1.5, 24))
}
const examples = [
  $('brief').value,
  '月夜，广角远景缓慢拉远 6 秒；侧后方低机位横移 4 秒；最后升起俯瞰星门 5 秒。',
  'Daylight, 35mm wide push in for 5s. Then orbit from the side for 4s. Finally a front close-up, hold still for 3s.',
]
let sample = 0
bind('example', () => {
  $('brief').value = examples[++sample % examples.length]
  $('generate').disabled = false
})
$('brief').oninput = () => {
  $('generate').disabled = !$('brief').value.trim()
}
bind('generate', () => {
  if (!$('brief').value.trim()) return
  const shots = planShots($('brief').value)
  replace({ ...project, shots })
  notify('已替换为 ' + shots.length + ' 镜 · ' + total(project) + ' 秒，可撤销')
})

const content = $('content')
function show(title) {
  pause()
  text('heading', title)
  content.replaceChildren()
  modal.showModal()
}
modal.onclose = () => queuePreviews()
bind('close', () => modal.close())
function option(label, glyph, fn) {
  return action(content, label, glyph, () => {
    modal.close()
    fn()
  })
}
function primary(label, handler) {
  const b = node(content, 'button', label, 'primary')
  b.onclick = handler
  return b
}
function help() {
  show('使用 Lenspath')
  node(
    content,
    'p',
    '拖动画面绕人物旋转，滚轮改变距离。点击镜头名称可修改标题。按空格播放，左右方向键切镜，G 切换三分线，F 放大。',
  )
  node(
    content,
    'p',
    '每句话描述一镜，分号或换行分隔。中英文分类模型识别景别和运镜，每次最多生成 8 镜，替换当前序列。可撤销。',
  )
  node(
    content,
    'p',
    '此版本只预演荒漠星门场景。导出分镜包后，把每镜 PNG 作为 @图1，再将配套提示词送入你的视频工具。',
  )
  node(content, 'p', '工程仅保存在本浏览器。清理数据或更换设备前请下载 JSON。所有推理和渲染在本地进行。')
  const a = node(content, 'a', 'GitHub · 源码与使用说明')
  a.href = 'https://github.com/NWJFB/lenspath'
  a.target = '_blank'
  a.rel = 'noopener noreferrer'
}
bind('help', help)
function rename() {
  show('重命名项目')
  const input = node(content, 'input')
  input.value = project.title
  input.maxLength = 40
  input.setAttribute('aria-label', '项目名称')
  const submit = primary('确定', () => {
    if (!input.value.trim()) return
    begin()
    project.title = input.value.replace(/[\x00-\x1f\x7f]/g, ' ').trim() || project.title
    modal.close()
    refresh()
  })
  input.onkeydown = (e) => {
    if (!e.isComposing && e.key === 'Enter') submit.click()
  }
  input.select()
}
function filename() {
  return project.title.replace(/[\\/:*?"<>|]/g, '-') + '-Lenspath'
}
const downloadProject = () => save(projectFile(project), filename() + '.json')
bind('file', () => {
  show('项目')
  option('重命名项目', 'pencil', rename)
  option('从 JSON 打开工程', 'file-import', () => $('input').click())
  option('保存工程 JSON', 'device-floppy', downloadProject)
  option('恢复示例分镜', 'restore', () => {
    replace(demo())
    notify('已恢复示例，可撤销')
  })
  option('使用帮助与源码', 'help-circle', help)
})
$('input').onchange = async (e) => {
  const file = e.target.files[0]
  if (!file) return
  e.target.value = ''
  try {
    if (file.size > 65536) throw Error()
    replace(parseProject(await file.text()))
    notify('已载入工程，可撤销')
  } catch {
    notify('无法打开，请使用 Lenspath 导出的有效 JSON 文件。')
  }
}
bind('prompt', () => {
  show('镜头 ' + two(index + 1) + ' · 视频提示词')
  const area = node(content, 'textarea')
  area.readOnly = true
  area.rows = 11
  area.setAttribute('aria-label', '当前提示词')
  area.value = shotPrompt(current(), project.aspect)
  const copy = primary('复制提示词', async () => {
    try {
      await navigator.clipboard.writeText(area.value)
      copy.textContent = '已复制'
    } catch {
      area.select()
      copy.textContent = '已选中，请按 Ctrl+C'
    }
  })
})
function capture() {
  pause()
  if (!stage) return
  try {
    const pic = stage.snapshot(current(), phase, project.aspect, time())
    const dest = filename() + '-' + two(index + 1) + '.png'
    pic.toBlob((blob) => (blob ? save(blob, dest) : notify('导出图像失败')))
  } finally {
    draw()
  }
}
bind('capture', capture)
async function pack() {
  show('正在导出分镜')
  $('close').hidden = true
  modal.oncancel = (e) => e.preventDefault()
  const progress = node(content, 'p', '准备首帧…')
  canvas.style.visibility = 'hidden'
  try {
    const zip = await exportPack(project, stage.snapshot, (i, n) => {
      progress.textContent = '渲染首帧 ' + i + ' / ' + n
    })
    save(zip, filename() + '.zip')
  } catch {
    notify('导出失败，请尝试减少镜头数量')
  } finally {
    canvas.style.visibility = ''
    draw()
    $('close').hidden = false
    modal.oncancel = null
    modal.close()
  }
}
bind('export', () => {
  show('导出分镜')
  option('完整分镜包 · ZIP', 'file-zip', pack).disabled = !stage
  node(content, 'p', '含每镜首帧 PNG、Markdown 分镜表、视频提示词和可编辑的 JSON 工程。首帧长边 1920 像素。')
  option('当前画面 · PNG', 'photo', capture).disabled = !stage
  option('分镜表与提示词 · Markdown', 'file-text', () =>
    save(new Blob([markdown(project)], { type: 'text/markdown;charset=utf-8' }), filename() + '.md'),
  )
  option('可编辑工程 · JSON', 'device-floppy', downloadProject)
})

window.addEventListener('keydown', (e) => {
  if (modal.open || e.isComposing || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return
  const k = e.key.toLowerCase()
  if (e.ctrlKey || e.metaKey) {
    if (k === 'z') {
      e.preventDefault()
      $(e.shiftKey ? 'redo' : 'undo').click()
    }
    if (k === 'y') {
      e.preventDefault()
      $('redo').click()
    }
    if (k === 's') {
      e.preventDefault()
      downloadProject()
    }
    return
  }
  const hotkeys = {
    ' ': 'play',
    arrowleft: 'previous',
    arrowright: 'next',
    delete: 'remove',
    f: 'expand',
    g: 'grid',
    '?': 'help',
  }
  if (k === 'escape' && $('stage').classList.contains('expand')) expand()
  if (Object.hasOwn(hotkeys, k)) {
    e.preventDefault()
    $(hotkeys[k]).click()
  }
})
new ResizeObserver(() => {
  fit()
  draw()
}).observe($('matte'))
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault()
  pause()
  stage = null
  text('loading', '图形上下文丢失，请先保存 JSON 再刷新页面。')
  $('loading').hidden = false
})
refresh()
requestAnimationFrame(() => {
  try {
    stage = makeStage(canvas)
    draw()
    queuePreviews()
    $('loading').hidden = true
  } catch (error) {
    console.error(error)
    stage = null
    text('loading', '无法启动 WebGL 2，请开启浏览器硬件加速并刷新。仍可编辑、导出文字和工程。')
  }
  if (initialWarning) notify(initialWarning)
})
