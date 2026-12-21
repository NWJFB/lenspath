import { setupStudioTouch, bindViewGestures } from './studioTouch.js'
import {setupTakes} from './takes.js'
import {setupScreenplay} from './screenplay.js'
import {setupAnimatic} from './animatic.js'
import {setupEdit} from './editor.js'
import {setupDrawboard} from './drawboard.js'
import {setupSuite} from './suite.js'
import {setupPhotoMove} from './photomove.js'
import {setupMusicCut} from './musiccut.js'
import {setupShotWall} from './shotwall.js'
import {setupMatch} from './match.js'
import {setupWorkflow} from './workflow.js'
import {setupHome} from './home.js'
import {venues} from './film.js'
import { setupReference } from './reference.js'
import { setupMulticam } from './multicam.js'
import { localKeys, detachCamera, seconds } from './model.js'
import { setupMotionLab } from './capture.js'
import { review, fitAll } from './check.js'
import { blockingPanel } from './panel.js'
import { renderVideo, exportBlender } from './video.js'
import { nightDemo, upgrade, cameraAt, movement, initKeys, addKey, cameraFields } from './model.js'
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
import { planWithNotes, planDialogue, shotPrompt } from './director.js'
import { save, projectFile, markdown, exportPack, openPack, subtitles } from './export.js'

const $ = (id) => document.getElementById(id)
const text = (id, t) => {
  $(id).textContent = t
}
const bind = (id, fn) => ($(id).onclick = fn)
const svg = (name) => ICONS[name] // Only static, bundled Tabler assets are passed to innerHTML.
const icon = (id, name) => {
  $(id).innerHTML = svg(name)
}
const key = 'lenspath:draft:v2'
const modal = $('modal'),
  canvas = $('canvas'),
  strip = $('strip')
let project = nightDemo(),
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
  if (draft) project = upgrade(parseProject(draft))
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
  project = upgrade(p)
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
  text('readout', +cameraAt(current(), phase).lens.toFixed(1) + ' mm  ·  ' + movement(current()))
  text('subtitle', current().line ?? '')
  if (current().keys) lensControls()
  panel.draw()
  if(!document.body.classList.contains('atHome'))stage?.draw(current(), phase, project.aspect, t, playing)
}
function pause() {
  if (!playing) return
  playing = false
  resetOnion()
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
  resetOnion()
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
function resetOnion() {
  $('onionLayer')?.remove()
  $('onionTools').hidden = true
  $('onion').setAttribute('aria-pressed', 'false')
  $('onion').disabled = !index || playing || !stage
}
const mix = $('onionMix')
mix.oninput = () => {
  $('onionLayer').style.opacity = mix.value / 100
  text('onionAmount', mix.value + '%')
  position(mix)
}
bind('onion', () => {
  if ($('onionLayer')) return resetOnion()
  // Match the exported 24 fps cut, but keep the reference outside the WebGL canvas.
  const t = total({ shots: project.shots.slice(0, index) }) - 1 / 24
  const previous = locate(project.shots, t)
  try {
    const layer = stage.snapshot(project.shots[previous.index], previous.phase, project.aspect, t, 1280)
    layer.id = 'onionLayer'
    canvas.after(layer)
    text('onionSource', '前镜 ' + two(index))
    $('onionTools').hidden = false
    $('onion').setAttribute('aria-pressed', 'true')
    mix.oninput()
  } catch {
    resetOnion()
    notify('暂时无法渲染上一镜')
  } finally {
    draw()
  }
})
bind('safe', () => {
  $('safety').hidden = !$('safety').hidden
  $('safe').setAttribute('aria-pressed', String(!$('safety').hidden))
})
$('set').onchange = () => {
  begin()
  project.set = $('set').value
  refresh()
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
  if (review(project).some((w) => w.message.includes('出画')))
    notify('角色可能出画，点击分镜栏的连续性检查可定位并调整')
}

const cache = new Map()
let timer
function queuePreviews(delay = 50) {
  clearTimeout(timer)
  timer = setTimeout(function renderNext() {
    if (playing || !stage || document.body.classList.contains('atHome') || document.querySelector('dialog[open]')) return
    for (const [i, s] of project.shots.entries()) {
      const img = strip.children[i].querySelector('img')
      const id = JSON.stringify([s, elapsed(i), project.aspect, project.set, project.actors])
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
    node(still, 'small', seconds(s.duration) + 's')
    const info = node(btn, 'div', null, 'line')
    node(info, 'strong', s.name)
    node(info, 'em', movement(s))
    const id = JSON.stringify([s, elapsed(i), project.aspect, project.set, project.actors])
    if(s.marker)btn.title=s.marker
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
  text('count', project.shots.length + ' 镜 · ' + seconds(length) + ' 秒')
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
  const isDuration = field === 'duration'
  Object.assign(input, { id: field, type: 'range', min, max, step })
  Object.assign(num, { type: 'number', min, max, step })
  if (isDuration) {
    input.min = num.min = 1 / 24
    input.step = 1 / 24
    num.step = 'any'
  }
  num.setAttribute('aria-label', label + '数值')
  input.oninput = () => adjust(field, isDuration ? Math.round(+input.value * 24) / 24 : Number(input.value))
  num.onchange = () => {
    if (num.value === '') {
      num.value = current()[field]
      return
    }
    if (isDuration) {
      const v = clamp(Math.round(+num.value * 24), 1, 360) / 24
      num.value = seconds(v)
      return adjust(field, v)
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
function lensControls() {
  const s = { ...current(), ...cameraAt(current(), phase) }
  for (const btn of $('keys').querySelectorAll('[data-t]'))
    btn.setAttribute(
      'aria-pressed',
      String(Math.abs(phase - Number(btn.dataset.t)) < 0.5 / (24 * s.duration)),
    )
  for (const [field, [input, num]] of Object.entries(sliders)) {
    if (document.activeElement !== num) input.value = num.value = seconds(s[field])
    position(input)
  }
}
function inspector() {
  const s = current()
  $('keyframe').lastChild.textContent = s.keys ? '添加关键帧' : '开启关键帧'
  const ks = $('keys')
  ks.replaceChildren()
  ks.hidden = !s.keys
  if (s.keys) {
    const keys = localKeys(s)
    for (const k of keys) {
      const btn = node(ks, 'button', +(k.t * s.duration).toFixed(2) + 's')
      btn.dataset.t = k.t
      btn.onclick = () => setPhase(k.t)
    }
    const del = node(ks, 'button', '删除点')
    del.title = '删除当前中间帧，首尾关键帧请切换运镜预设来清除'
    del.onclick = () => {
      const i = keys.findIndex((k) => Math.abs(k.t - phase) < 0.5 / (24 * s.duration))
      if (i <= 0 || i === keys.length - 1)
        return notify('请先选择中间关键帧，点击上方运镜预设可清除全部关键帧')
      begin()
      detachCamera(s)
      s.keys.splice(i, 1)
      edited()
    }
  }
  lensControls()
  panel.update()
  for (const b of motionButtons)
    b.setAttribute('aria-pressed', String(!s.keys && b.dataset.value === s.motion))
  for (const b of lightButtons) b.setAttribute('aria-pressed', String(b.dataset.value === s.light))
}
function sync() {
  resetOnion()
  inspector()
  text('index', two(index + 1))
  text('shotLabel', two(index + 1) + '  ' + current().name)
  $('name').value = current().name
  $('cue').value = current().line ?? ''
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
  stage?.setProject(project)
  $('set').value = project.set
  text('venue', venues[project.set])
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
  card.querySelector('small').textContent = seconds(current().duration) + 's'
  card.querySelector('em').textContent = movement(current())
  timing()
  draw()
  storeDraft()
  queuePreviews(200)
}
function setPhase(t) {
  pause()
  phase = t
  draw()
}
function editableCamera() {
  if (!current().keys) {
    phase = 0
    return current()
  }
  const dest = addKey(current(), Math.round(phase * 24 * current().duration) / (24 * current().duration))
  if (!dest) {
    notify('每镜最多 8 个关键帧，请先选择已有关键帧')
    return
  }
  phase = dest.t
  return dest
}
function adjust(field, value) {
  const s = current()
  if (!s.keys && s[field] === value && !(field === 'motion' && s.cameraTrim)) return inspector()
  begin(field + index + phase)
  if (field === 'motion') detachCamera(s)
  if (field === 'motion' && s.keys) {
    const k = s.keys[0]
    for (const f of cameraFields) s[f] = Math.round(k[f] / controls[f][3]) * controls[f][3]
    s.targetY = +s.targetY.toFixed(2)
    s.distance = +s.distance.toFixed(2)
    delete s.keys
    phase = 0
  }
  const target = cameraFields.includes(field) ? editableCamera() : s
  if (target) target[field] = value
  edited()
}
bind('keyframe', () => {
  begin()
  if (!current().keys) {
    initKeys(current())
    notify('首尾已设定。拖时间轴再调参数会自动加帧，点预设可退出。')
  }
  if (phase > 0 && phase < 1) editableCamera()
  edited()
})
bind('dolly', () => {
  begin()
  initKeys(current(), true)
  phase = 0
  edited()
  notify('32 → 80 mm 同步后拉，目标平面的构图比例保持不变')
})
$('cue').onchange = () => {
  begin()
  const val = $('cue').value.trim()
  if (val) current().line = val
  else delete current().line
  refresh()
}
const panel = blockingPanel({
  get: () => ({ project, shot: current(), stage, phase, index }),
  begin,
  refresh,
  edited,
  seekPhase: setPhase,
  notify,
})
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
    ? { ...structuredClone(current()), name: current().name.slice(0, 24) + ' 副本' }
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

bindViewGestures(canvas, { pause, camera: () => cameraAt(current(), phase), begin, editableCamera, edited })
canvas.onwheel = (e) => {
  e.preventDefault()
  adjust(
    'distance',
    clamp(Math.round((cameraAt(current(), phase).distance + Math.sign(e.deltaY) * 0.4) * 10) / 10, 1.5, 24),
  )
}
const examples = [
  $('brief').value,
  '月夜，广角远景缓慢拉远 6 秒；侧后方低机位横移 4 秒；最后升起俯瞰星门 5 秒。',
  'Daylight, 35mm wide push in for 5s. Then orbit from the side for 4s. Finally a front close-up, hold still for 3s.',
]
let sample = 0,
  dialogue = false
const lines = [
  '林岚：你听见了吗？\n周野：是末班车。\n林岚：可这座城，十年前就停运了。',
  '程屿：信号是从哪儿发来的？\n苏晴：从我们脚下。\n程屿：再发一次。\n苏晴：他们已经听见了。',
]
const drafts = [examples[0], lines[0]]
bind('switchMode', () => {
  drafts[+dialogue] = $('brief').value
  dialogue = !dialogue
  text('modeHint', dialogue ? '两人 · 每行一句' : '替换当前序列 · 可撤销')
  text('switchMode', dialogue ? '写运镜' : '写对白')
  $('generate').lastChild.textContent = dialogue ? '生成正反打' : '生成分镜'
  $('brief').value = drafts[+dialogue]
  $('brief').rows = dialogue ? 5 : 3
  $('brief').placeholder = dialogue ? '角色名：台词' : '用分号或换行分隔镜头'
  $('brief').setAttribute('aria-label', $('brief').placeholder)
  $('brief').oninput()
  $('feedback').hidden = !dialogue
  text('feedback', '按前两位角色重新安排站位并替换镜头，可撤销。')
})
bind('example', () => {
  $('brief').value = dialogue ? lines[++sample % lines.length] : examples[++sample % examples.length]
  $('generate').disabled = false
})
$('brief').oninput = () => {
  $('generate').disabled = !$('brief').value.trim()
}
bind('generate', () => {
  if (!$('brief').value.trim()) return
  try {
    const input = $('brief').value
    let notes = []
    if (dialogue) replace(planDialogue(input, project))
    else {
      const { shots, messages } = planWithNotes(input)
      notes = messages
      for (const s of shots) {
        const a = project.actors.find((a) => a.visible)
        if (a && project.actors.length > 1 && (s.distance * 20.25) / s.lens < 2.5) {
          s.focus = a.id
          s.blocking = [{ id: a.id, x: a.x, z: a.z, yaw: a.yaw, toX: a.x, toZ: a.z, toYaw: a.yaw }]
        }
      }
      replace({ ...project, shots })
    }
    $('feedback').hidden = !notes.length
    text('feedback', notes.join(' · '))
    notify('已替换为 ' + project.shots.length + ' 镜 · ' + seconds(total(project)) + ' 秒，可撤销')
  } catch (err) {
    notify(err.message)
  }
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
    '拖动画面绕人物旋转，滚轮改变距离。按空格播放，左右方向键切镜，G 切换三分线，F 放大。暂停时按 O 叠加上一镜末帧，拖动滑块对齐构图。叠影不参与导出。',
  )
  node(
    content,
    'p',
    '每句话描述一镜，分号或换行分隔。中英文分类模型识别景别和运镜，每次最多生成 8 镜，替换当前序列。可撤销。',
  )
  node(
    content,
    'p',
    '点“写对白”粘贴两人台词，按行生成正反打。点“走位”切换起点与终点，拖动圆点，开启跟随。S 切换安全框。',
  )
  node(
    content,
    'p',
    '按 K 设置关键帧，拖时间轴再调参数即可插帧。点击基础运镜可清除关键帧。浏览器草稿和 JSON 仅保存模型引用，导入 GLB 后请导出完整 ZIP。',
  )
  option('查找全部工具 · Ctrl+K','layout-grid',()=>$('openSearch').click())
  const a = node(content, 'a', 'GitHub · 源码与使用说明')
  a.href = 'https://github.com/NWJFB/lenspath'
  a.target = '_blank'
  a.rel = 'noopener noreferrer'
}
bind('help', help)
bind('check', () => {
  show('连续性检查 · ' + project.aspect)
  const warnings = review(project)
  node(
    content,
    'p',
    !project.actors.some((a) => a.visible)
      ? '没有可见角色'
      : warnings.length
        ? '选中下方提示可定位到对应帧。'
        : '逐帧检查未发现明显的出画、跳位或切镜越轴。',
  )
  for (const item of warnings) {
    const { index: i, phase: t, message } = item
    option(
      two(i + 1) + ' · ' + frameTime(elapsed(i) + t * project.shots[i].duration) + ' ' + message,
      'map-pin',
      () => {
        jump(i)
        setPhase(t)
      },
    )
  }
  node(
    content,
    'p',
    '按角色头胸估算出画，检查切镜前后 0.75 米以上的跳位和双人轴线变化。请另外检查遮挡、服装与道具。',
  )
  option('第 ' + two(index + 1) + ' 镜 · 全员入画', 'focus-centered', () => {
    const fitted = fitAll(project, index)
    if (!fitted) return notify('无法自动适配，请检查角色位置和朝向')
    if (JSON.stringify(fitted) === JSON.stringify(current())) return notify('当前已能容纳所有角色')
    begin()
    project.shots[index] = fitted
    refresh()
    notify('已调整本镜构图，可撤销')
  })
  node(content, 'p', '全员入画会尝试拉远或缩短焦距，给全身留出余量。')
})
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
function downloadProject() {
  save(projectFile(project), filename() + '.json')
  if (project.actors.some((a) => !['explorer', 'partner'].includes(a.asset)))
    notify('JSON 不含模型，请另存完整分镜包')
}
bind('file', () => {
  show('项目')
  option('项目资料库 · 保存与恢复版本','folders',()=>$('openShelf').click())
  option('重命名项目', 'pencil', rename)
  option('打开工程 · ZIP / JSON', 'file-import', () => $('input').click())
  option('保存工程 JSON', 'device-floppy', downloadProject)
  option('示例 · 雨夜接头', 'movie', () => replace(nightDemo()))
  try {
    const old = localStorage.getItem('lenspath:draft:v1')
    if (old) {
      const legacy = parseProject(old)
      option('打开旧版草稿 · ' + legacy.title, 'restore', () => replace(legacy))
    }
  } catch {
    /* Ignore corrupt legacy drafts. */
  }
  option('示例 · 荒星来信', 'restore', () => {
    replace(demo())
    notify('已恢复示例，可撤销')
  })
  option('回到首页','home',()=>$('homeBtn').click())
  option('使用帮助与源码', 'help-circle', help)
})
$('input').onchange = async (e) => {
  const file = e.target.files[0]
  if (!file) return
  e.target.value = ''
  try {
    let next
    if (/\.zip$/i.test(file.name)) {
      next = await openPack(file, stage?.registerGLB)
      cache.clear()
    } else {
      if (file.size > 524288) throw Error('文件过大')
      next = parseProject(await file.text())
    }
    replace(next)
    notify('已载入工程，可撤销')
  } catch (e) {
    notify('无法打开。' + (e instanceof SyntaxError ? '请选择有效工程' : e.message))
  }
}
bind('prompt', () => {
  show('镜头 ' + two(index + 1) + ' · 视频提示词')
  option('编辑角色、道具与动作','book',()=>$('openNotes').click())
  const area = node(content, 'textarea')
  area.readOnly = true
  area.rows = 11
  area.setAttribute('aria-label', '当前提示词')
  area.value = shotPrompt(current(), project.aspect, project)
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
    const zip = await exportPack(
      project,
      stage.snapshot,
      (i, n) => {
        progress.textContent = '渲染首尾帧 ' + i + ' / ' + n
      },
      stage.assetBytes,
    )
    save(zip, filename() + '.zip')
  } catch (e) {
    notify('导出失败。' + e.message)
  } finally {
    canvas.style.visibility = ''
    draw()
    $('close').hidden = false
    modal.oncancel = null
    modal.close()
  }
}
async function video(extent) {
  show('逐帧渲染 · 24 fps')
  const controller = new AbortController()
  $('close').hidden = true
  modal.oncancel = (e) => {
    e.preventDefault()
    controller.abort()
  }
  const bar = node(content, 'progress')
  const note = node(content, 'p', '初始化本地编码器…')
  primary('取消导出', () => controller.abort())
  canvas.style.visibility = 'hidden'
  try {
    const output = await renderVideo(project, stage.snapshot, {
      extent,
      signal: controller.signal,
      onProgress: (n, total) => {
        bar.max = total
        bar.value = n
        note.textContent = n + ' / ' + total + ' 帧 · ' + Math.floor((n / total) * 100) + '%'
      },
    })
    save(output.blob, filename() + '.' + output.format)
    notify('视频已导出 · ' + output.width + ' × ' + output.height + ' · ' + output.frames + ' 帧')
  } catch (e) {
    notify(controller.signal.aborted ? '已取消' : e.message)
  } finally {
    canvas.style.visibility = ''
    $('close').hidden = false
    modal.oncancel = null
    modal.close()
    draw()
  }
}
bind('export', () => {
  show('导出分镜')
  const missing = project.actors.some((a) => !stage?.hasAsset(a.asset))
  if (missing) node(content, 'p', '场景或模型未就绪，重新载入完整工程后可导出视频。')
  for (const extent of [1280, 1920])
    option('预演视频 · ' + extent + ' px', 'video', () => video(extent)).disabled = missing
  node(content, 'p', '长边像素 · 24 fps · 无声。优先 MP4，设备不支持时尝试 WebM。字幕单独导出。')
  option('完整分镜包 · ZIP', 'file-zip', pack).disabled = missing
  node(content, 'p', '含 1920 像素首尾帧、分镜表与提示词、工程、模型、相机脚本及已有字幕。可直接重新打开。')
  option('Blender 摄影机 · Python', 'file-code', () =>
    save(new Blob([exportBlender(project)]), filename() + '.py'),
  )
  if (project.shots.some((s) => s.line))
    option('对白字幕 · SRT', 'text-caption', () => save(new Blob([subtitles(project)]), filename() + '.srt'))
  option('当前画面 · PNG', 'photo', capture).disabled = !stage
  option('分镜表与提示词 · Markdown', 'file-text', () =>
    save(new Blob([markdown(project)], { type: 'text/markdown;charset=utf-8' }), filename() + '.md'),
  )
  option('可编辑工程 · JSON', 'device-floppy', downloadProject)
})

window.addEventListener('keydown', (e) => {
  if (
    document.body.classList.contains('atHome') ||
    document.querySelector('dialog[open]') ||
    e.isComposing ||
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)
  )
    return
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
    o: 'onion',
    s: 'safe',
    k: 'keyframe',
    '?': 'help',
  }
  if ((e.metaKey || e.ctrlKey) && k !== 'z' && k !== 'y' && k !== 's') return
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
  resetOnion()
  text('loading', '图形上下文丢失，请先保存 JSON 再刷新页面。')
  $('loading').hidden = false
})
const openMotion = setupMotionLab({
  getStage: () => stage,
  pause,
  apply: (p) => {
    cache.clear()
    replace(p)
    $('shotTab').click()
    notify('白模已载入，按空格播放。可撤销回原工程，记得保存完整 ZIP。')
  },
})
const resumeStage = () => {
  stage?.setProject(project)
  draw()
  queuePreviews()
}
bind(
  'openMulti',
  setupMulticam({
    get: () => ({ project, index, stage }),
    pause,
    notify,
    close: resumeStage,
    apply(shots) {
      const p = structuredClone(project)
      p.shots.splice(index, 1, ...shots)
      const validated = parseProject(JSON.stringify(p))
      begin()
      project = validated
      phase = 0
      refresh()
      notify('已替换当前镜头 · ' + shots.length + ' 段，可撤销')
    },
  }),
)
bind(
  'openRef',
  setupReference({
    pause,
    close: resumeStage,
    openMotion,
    get: () => project,
    apply(p) {
      replace(parseProject(JSON.stringify(p)))
      $('shotTab').click()
      notify('已套用参考节奏 · ' + p.shots.length + ' 镜，可撤销')
    },
    stills() {
      if (!stage) return []
      const p = nightDemo()
      stage.setProject(p)
      try {
        return [0, 2, 3].map((i) => stage.snapshot(p.shots[i], 0.48, p.aspect, 2 * i + 1, 460))
      } finally {
        resumeStage()
      }
    },
    async sample(signal, onProgress) {
      if (!stage) throw Error('试拆示例需要 WebGL 2，仍可导入本地视频。')
      const p = nightDemo()
      for (const s of p.shots) s.duration = 2
      stage.setProject(p)
      try {
        const { blob, format } = await renderVideo(p, stage.snapshot, { extent: 640, signal, onProgress })
        return new File([blob], '雨夜接头.' + format, { type: blob.type })
      } finally {
        resumeStage()
      }
    },
  }),
)
const api={
  get:()=>({project,index,stage,phase}),
  pause,close:resumeStage,notify,
  apply(next,i=0){
    const p=upgrade(parseProject(JSON.stringify(next)))
    begin()
    project=p
    index=clamp(i,0,p.shots.length-1)
    phase=0
    refresh()
    $('shotTab').click()
    notify('工程已更新，可以撤销')
  }
}
setupStudioTouch()
setupSuite(api)
bind('openPhotoMove',setupPhotoMove(api))
bind('openMusicCut',setupMusicCut(api))
bind('openShotWall',setupShotWall(api))
bind('openMatch',setupMatch(api))
bind('openWorkflow',setupWorkflow(api))
bind('openTakes',setupTakes(api))
bind('openScript',setupScreenplay(api))
bind('openAnimatic',setupAnimatic(api))
bind('openEdit',setupEdit(api))
bind('openDraw',setupDrawboard(api))
bind('lensLaunch',()=>$('openFinish').click())
bind('notesLaunch',()=>$('openNotes').click())
const navigation=setupHome({...api,activate:()=>{fit();resumeStage()}})
refresh()
requestAnimationFrame(() => {
  try {
    stage = makeStage(canvas, () => {
      if (project.set !== 'glacier') return
      cache.clear()
      refresh()
    })
    stage.setProject(project)
    resetOnion()
    panel.update()
    draw()
    queuePreviews()
    $('loading').hidden = true
  } catch (error) {
    console.error(error)
    stage = null
    text('loading', '无法启动 WebGL 2，请开启浏览器硬件加速并刷新。仍可编辑、导出文字和工程。')
  }
  if (initialWarning) notify(initialWarning)
  navigation.ready()
})
