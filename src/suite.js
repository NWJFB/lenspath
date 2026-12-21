import { parseProject, frameTime, seconds, total, clamp, two, cameraAt } from './model.js'
import { venues, grading, looks, readGrade, lookName } from './film.js'
import { rigNames, rigFor, sampleProject } from './presets.js'
import { shotPrompt } from './director.js'
import { save, markdown } from './export.js'

const $ = (id) => document.getElementById(id)
const node = (tag, parent, txt, cls) => {
  const e = document.createElement(tag)
  if (txt !== undefined) e.textContent = txt
  if (cls) e.className = cls
  parent.append(e)
  return e
}
const button = (parent, txt, fn, cls) => {
  const b = node('button', parent, txt, cls)
  b.onclick = fn
  return b
}
export function workspace(title, small, close) {
  const dialog = node('dialog', document.body, undefined, 'lpPanel')
  dialog.setAttribute('aria-label', title)
  const top = node('div', dialog, undefined, 'lpTop')
  node('strong', top, title)
  node('span', top, small, 'lpSecondary')
  node('span', top, undefined, 'grow')
  const x = button(top, '×', () => dialog.close(), 'lpExit')
  x.setAttribute('aria-label', '关闭' + title)
  const body = node('div', dialog, undefined, 'lpBody')
  const foot = node('div', dialog, undefined, 'lpFoot')
  const note = node('span', foot, '', 'lpSecondary')
  note.setAttribute('role', 'status')
  dialog.onclose = () => {
    dialog.remove()
    close?.()
  }
  dialog.showModal()
  return { dialog, body, foot, note }
}
export const toolsList = [
  ['openScript', '剧本工作室', '剧本 · 场次 · SRT', 'script', '筹备'],
  ['openRef', '自动拉片', '视频 · 首中尾 · EDL', 'movie', '筹备'],
  ['openShotWall', '分镜墙', '排序 · 拖拽 · 任务单', 'layout-cards', '筹备'],
  ['openDraw', '分镜画板', '构图标注 · 箭头 · 绘图', 'brush', '筹备'],
  ['openNotes', '连续性手册', '造型 · 动作 · 提示词', 'book', '筹备'],
  ['openFinder', '导演取景器', '图片 · 焦距 · 裁切 · 分镜表', 'focus-centered', '拍摄'],
  ['openLab', '视频转白模', '姿态 · 动作捕捉 · GLB', 'video', '拍摄'],
  ['openTakes', '一镜三拍', '运镜对照 · 同步预览 · 九宫格', 'columns-3', '拍摄'],
  ['openMulti', '多机位', '四路导播 · 试剪', 'layout-grid', '拍摄'],
  ['openPhotoMove', '照片运镜', '起落幅 · 图片转视频 · 推拉', 'photo-edit', '拍摄'],
  ['openEdit', '多轨剪辑', '视频 · 分割 · 混音 · 字幕 · MP4', 'scissors', '后期'],
  ['openAnimatic', '样片剪辑台', '配乐 · 踩点 · 剪辑', 'wave-sine', '后期'],
  ['openMusicCut', '音乐卡点', '音频 · 波形 · 节拍 · BPM', 'volume', '后期'],
  ['openMatch', '参考图配色', '取色 · 调色 · LUT · 色卡', 'palette', '后期'],
  ['openFinish', '镜头实验室', '运镜预设 · 景深 · 调色', 'color-filter', '后期'],
  ['check', '连续性检查', '穿帮 · 轴线 · 走位', 'focus-centered', '交付'],
  ['openWorkflow', 'ComfyUI 任务包', 'AI · 工作流 · 首尾帧 · 提示词', 'file-code', '交付'],
  ['export', '导出分镜', '视频 · 工程包 · Blender', 'download', '交付'],
  ['openShelf', '项目资料库', '本机备份 · 场景模板', 'folders', '交付'],
  ['help', '操作指南', '快捷键 · 使用帮助', 'help-circle', '交付'],
]
function palette(pause) {
  pause()
  const d = node('dialog', document.body)
  d.id = 'lpSearch'
  d.setAttribute('aria-label', '全部工具')
  const top = node('div', d, undefined, 'lpTop')
  node('i', top).innerHTML = ICONS.search
  const input = node('input', top)
  input.type = 'search'
  input.placeholder = '搜索工具、操作或文件格式'
  input.setAttribute('aria-label', '查找工具')
  input.setAttribute('aria-controls', 'lpResults')
  const touch = matchMedia('(pointer: coarse)').matches
  const close = button(top, touch ? '关闭' : 'Esc', () => d.close())
  close.setAttribute('aria-label', '关闭工具搜索')
  // Let touch users browse before bringing up the software keyboard.
  close.autofocus = touch
  const catalog = node('section', d, undefined, 'lpCatalog')
  const filters = node('div', catalog, undefined, 'lpStages')
  filters.setAttribute('role', 'group')
  filters.setAttribute('aria-label', '按制作阶段筛选')
  const list = node('div', catalog)
  list.id = 'lpResults'
  const foot = node('footer', d)
  const count = node('output', foot)
  node('span', foot, '↑ ↓  选择　↵  打开')
  let stage = '全部'
  for (const name of ['全部', ...new Set(toolsList.map((item) => item[4]))]) {
    const tab = button(filters, name, () => {
      stage = name
      render()
      if (!touch) input.focus()
    })
    tab.dataset.stage = name
    node('small', tab)
  }

  let active
  function mark(b, scroll = false) {
    active?.removeAttribute('aria-current')
    active = b
    active?.setAttribute('aria-current', 'true')
    if (scroll) active?.scrollIntoView({ block: 'nearest' })
  }
  function render() {
    const terms = input.value.trim().toLowerCase().split(/\s+/)
    const matches = toolsList.filter(([id, title, sub, , group]) => {
      const text = [title, sub, group, id].join(' ').toLowerCase()
      return terms.every((term) => text.includes(term))
    })
    for (const tab of filters.children) {
      const group = tab.dataset.stage
      tab.setAttribute('aria-pressed', String(group === stage))
      tab.lastChild.textContent = matches.filter((t) => group === '全部' || t[4] === group).length
    }
    const items = matches.filter((item) => stage === '全部' || item[4] === stage)
    count.textContent = items.length + ' 项工具'
    list.replaceChildren()
    let prev
    for (const [id, title, sub, icon, group] of items) {
      if (prev !== group) node('h3', list, group)
      prev = group
      const b = button(list, '', () => {
        d.close()
        $(id).click()
      })
      node('i', b).innerHTML = ICONS[icon]
      node('strong', b, title)
      node('small', b, sub)
      b.disabled = $(id).disabled
      b.onfocus = () => mark(b)
      b.onpointermove = (e) => {
        if (!b.disabled && e.pointerType === 'mouse' && active !== b) mark(b)
      }
    }
    if (!items.length) {
      node('p', list, matches.length ? '其他阶段有匹配的工具。' : '没有找到工具，试试“配乐”或“动作”。')
      button(
        list,
        '查看全部工具',
        () => {
          stage = '全部'
          input.value = ''
          render()
          if (!touch) input.focus()
        },
        'lpReset',
      )
    }
    list.scrollTop = 0
    mark(list.querySelector('button:enabled'))
  }
  input.oninput = render
  d.onkeydown = (e) => {
    if (e.isComposing) return
    if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault()
      const rows = [...list.querySelectorAll('button:enabled')]
      if (!rows.length) return
      const next = rows[(rows.indexOf(active) + (e.key === 'ArrowUp' ? -1 : 1) + rows.length) % rows.length]
      if (e.target !== input) next?.focus()
      mark(next, true)
    } else if (e.target === input && e.key === 'Enter') {
      e.preventDefault()
      active?.click()
    }
  }
  d.onclose = () => d.remove()
  d.showModal()
  render()
  if (!touch) input.focus()
}
function histogram(c, pic) {
  const pixels = document.createElement('canvas')
  pixels.width = 180
  pixels.height = 96
  const a = pixels.getContext('2d')
  a.drawImage(pic, 0, 0, 180, 96)
  const rgba = a.getImageData(0, 0, 180, 96).data
  const ctx = c.getContext('2d')
  ctx.clearRect(0, 0, c.width, c.height)
  ctx.globalCompositeOperation = 'lighter'
  for (const [ch, col] of ['#e7525266', '#48d97866', '#458cff66'].entries()) {
    const bins = new Uint16Array(128)
    for (let i = ch; i < rgba.length; i += 4) bins[rgba[i] >> 1]++
    const max = Math.sqrt(Math.max(...bins))
    ctx.fillStyle = col
    bins.forEach((n, i) => ctx.fillRect(i * 3, 64, 3, (-63 * Math.sqrt(n)) / max))
  }
}
function finish({ get, pause, close, apply, notify }) {
  const { project, index, phase, stage } = get()
  if (!stage) return notify('开启 WebGL 2 后可以预览并调整画面')
  pause()
  const p = structuredClone(project),
    source = p.shots[index]
  let shot = structuredClone(source),
    g = { ...source.grade },
    at = phase,
    mode = 'look',
    split = false,
    playing = false,
    raf,
    rig = ''
  const start = total({ shots: p.shots.slice(0, index) })
  const { dialog, body, foot, note } = workspace('镜头实验室', two(index + 1) + '  ' + source.name, () => {
    cancelAnimationFrame(raf)
    close()
  })
  dialog.id = 'lpFinish'
  body.classList.add('lpSplit')
  const viewer = node('div', body, undefined, 'lpViewer')
  const frame = node('div', viewer, undefined, 'lpPicture')
  const preview = node('canvas', frame)
  preview.id = 'lookPreview'
  const timeline = node('div', viewer, undefined, 'lpLine')
  const transport = button(timeline, '播放', toggle)
  const pos = node('input', timeline)
  Object.assign(pos, { type: 'range', min: 0, max: Math.round(shot.duration * 24), step: 1 })
  pos.setAttribute('aria-label', '镜头实验室时间轴')
  const tc = node('output', timeline)
  const row = node('div', viewer, undefined, 'lpLine')
  const ab = button(row, '对比原片', () => {
    split = !split
    ab.setAttribute('aria-pressed', split)
    frame.toggleAttribute('data-compare', split)
    divider.hidden = !split
    draw()
  })
  ab.setAttribute('aria-pressed', 'false')
  ab.id = 'lookCompare'
  const divider = node('input', row)
  Object.assign(divider, { type: 'range', min: 0, max: 100, value: 50, hidden: true })
  divider.setAttribute('aria-label', '对比分界')
  // Moving the wipe only recomposites the two renders, even on touch screens.
  let graded, original
  function wipe() {
    const ctx = preview.getContext('2d')
    ctx.drawImage(graded, 0, 0)
    if (!original) return
    const w = Math.round((graded.width * divider.value) / 100)
    if (w) ctx.drawImage(original, 0, 0, w, graded.height, 0, 0, w, graded.height)
    ctx.fillStyle = '#fff'
    ctx.fillRect(w, 0, 2, graded.height)
  }
  divider.oninput = wipe
  preview.onpointerdown = (e) => {
    if (!split || !e.isPrimary || e.button !== 0) return
    preview.setPointerCapture(e.pointerId)
    drag(e)
  }
  preview.onpointermove = (e) => {
    if (split && preview.hasPointerCapture(e.pointerId)) drag(e)
  }
  function drag(e) {
    const rect = preview.getBoundingClientRect()
    const width = Math.min(rect.width, (rect.height * preview.width) / preview.height)
    divider.value = 50 + ((e.clientX - rect.left - rect.width / 2) / width) * 100
    wipe()
  }
  const metrics = node('span', row, '', 'lpSecondary')
  node('span', row, undefined, 'grow')
  const hist = node('canvas', row)
  hist.width = 384
  hist.height = 64
  hist.title = 'RGB 直方图'
  const right = node('div', body, undefined, 'lpSettings')
  const tabs = node('div', right, undefined, 'lpLine lpTabs')
  const look = button(tabs, '调色与景深', () => switchTo('look'))
  const move = button(tabs, '运镜预设', () => switchTo('move'))
  move.id = 'lookRig'
  const options = node('div', right)
  const text = node('div', right, undefined, 'lpSecondary')
  const update = (s) => {
    shot = s
    draw()
  }
  function draw() {
    if (!dialog.open) return
    shot.grade = readGrade(g)
    const t = start + at * shot.duration
    const size = playing ? 760 : 1180
    graded = stage.snapshot(shot, at, p.aspect, t, size)
    original = split ? stage.snapshot({ ...shot, grade: undefined }, at, p.aspect, t, size) : null
    if (preview.width !== graded.width || preview.height !== graded.height) {
      preview.width = graded.width
      preview.height = graded.height
    }
    wipe()
    tc.textContent = frameTime(at * shot.duration)
    pos.value = Math.round(at * pos.max)
    metrics.textContent = lookName(g) + ' · ' + Math.round(cameraAt(shot, at).lens) + ' mm'
    if (!playing) histogram(hist, graded)
  }
  function stop() {
    cancelAnimationFrame(raf)
    playing = false
    transport.textContent = '播放'
  }
  function toggle() {
    if (playing) {
      stop()
      draw()
      return
    }
    if (at >= 1) at = 0
    const began = performance.now() - at * shot.duration * 1000
    playing = true
    transport.textContent = '暂停'
    const tick = (now) => {
      if (!dialog.open) return
      at = clamp((now - began) / 1000 / shot.duration, 0, 1)
      if (at >= 1) stop()
      draw()
      if (playing) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
  }
  pos.oninput = () => {
    stop()
    at = Number(pos.value) / pos.max
    draw()
  }
  function switchTo(next) {
    mode = next
    look.setAttribute('aria-pressed', mode === 'look')
    move.setAttribute('aria-pressed', mode === 'move')
    options.replaceChildren()
    const presets = node('div', options, undefined, 'lpPresets')
    if (mode === 'move') {
      for (const [id, name] of Object.entries(rigNames)) {
        const b = button(presets, name, () => {
          stop()
          rig = id
          at = 0
          update(rigFor(source, id))
          switchTo('move')
          toggle()
        })
        b.dataset.rig = id
        b.setAttribute('aria-pressed', rig === id)
      }
      text.textContent = '点选预设可试播。应用后替换本镜的运镜关键帧，角色走位与台词保留。'
      return
    }
    for (const [key, [name, values]] of Object.entries(looks)) {
      const b = button(presets, name, () => {
        g = { ...values }
        switchTo('look')
        draw()
      })
      b.dataset.look = key
      b.setAttribute('aria-pressed', name === lookName(g))
    }
    for (const [k, [name, min, max]] of Object.entries(grading)) {
      if (k === 'blur') node('h3', options, '焦平面')
      const label = node('label', options, undefined, 'lpSlider')
      node('span', label, name)
      const slider = node('input', label)
      Object.assign(slider, { type: 'range', id: 'grade-' + k, min, max, step: 1, value: g[k] || 0 })
      const out = node('output', label, slider.value)
      slider.oninput = () => {
        g[k] = Number(slider.value)
        out.textContent = slider.value
        for (const b of presets.children) b.setAttribute('aria-pressed', b.textContent === lookName(g))
        draw()
      }
      slider.ondblclick = () => {
        slider.value = 0
        slider.oninput()
      }
    }
    text.textContent =
      '虚化跟随三维目标距离。平移焦点可将清晰区推向前景或远景，倾斜焦平面可营造微缩感。双击滑杆归零。'
  }
  function commit(all) {
    stop()
    p.shots[index] = shot
    for (const s of all ? p.shots : [shot]) {
      const values = readGrade(g)
      if (Object.keys(values).length) s.grade = values
      else delete s.grade
    }
    apply(p, index)
    dialog.close()
  }
  note.textContent = '关闭放弃修改，应用后可撤销'
  button(foot, '复原', () => {
    stop()
    g = { ...source.grade }
    rig = ''
    at = phase
    switchTo(mode)
    update(structuredClone(source))
  })
  button(foot, '调色同步全片', () => commit(true)).id = 'lookAll'
  button(foot, '应用本镜', () => commit(false), 'primary').id = 'lookApply'
  switchTo('look')
  draw()
}

const clean = (value, max) =>
  value
    .replace(/[\p{Cc}\p{Cf}]+/gu, ' ')
    .trim()
    .slice(0, max)
    .trim()
function notes({ get, pause, close, apply }) {
  pause()
  const { project, index, stage } = get(),
    p = structuredClone(project)
  let selected = index
  const { dialog, body, foot, note } = workspace('连续性手册', p.title, close)
  dialog.id = 'lpNotes'
  body.classList.add('lpSplit', 'lpNotesGrid')
  const preview = node('div', body, undefined, 'lpNotePreview')
  const right = node('div', body, undefined, 'lpSettings')
  const choose = node('select', preview)
  choose.id = 'lpNoteShot'
  choose.setAttribute('aria-label', '选择本镜')
  p.shots.forEach((s, i) =>
    choose.add(new Option(two(i + 1) + '  ' + s.name + ' · ' + seconds(s.duration) + ' 秒', i)),
  )
  choose.value = index
  const pair = node('div', preview, undefined, 'lpFrames')
  const currentText = node('div', preview)
  const area = node('textarea', preview)
  area.readOnly = true
  area.rows = 9
  area.setAttribute('aria-label', '实时提示词')
  function update() {
    area.value = shotPrompt(p.shots[selected], p.aspect, p)
  }
  function field(parent, title, obj, k, cap, example) {
    const label = node('label', parent, title)
    const input = node('textarea', label)
    Object.assign(input, { value: obj[k] || '', rows: 2, maxLength: cap, placeholder: example })
    input.oninput = () => {
      const v = clean(input.value, cap)
      if (v) obj[k] = v
      else delete obj[k]
      update()
    }
    return input
  }
  function show() {
    const s = p.shots[selected]
    currentText.replaceChildren()
    pair.replaceChildren()
    if (stage) {
      const t = total({ shots: p.shots.slice(0, selected) })
      for (const [q, name] of [
        [0, '首帧 · @图1'],
        [1 - 1 / (s.duration * 24), '尾帧 · @图2'],
      ]) {
        const box = node('div', pair)
        box.append(stage.snapshot(s, q, p.aspect, t + q * s.duration, 550))
        node('span', box, name)
      }
    }
    field(currentText, '这一镜的动作与情绪', s, 'action', 480, '攥紧票根，停半拍，再抬头看向屏幕右侧').id =
      'noteAction'
    update()
  }
  choose.onchange = () => {
    selected = +choose.value
    show()
  }
  field(right, '全片风格与空间关系', p, 'styleNote', 400, '冷蓝雨夜，同一处天台。红色招牌始终在左侧。').id =
    'noteStyle'
  node('h3', right, '角色与道具')
  for (const a of p.actors)
    field(
      right,
      a.name + (!a.visible ? ' · 已隐藏' : ''),
      a,
      'continuity',
      280,
      '发型、服装、随身物件、左右手',
    )
  node(
    'p',
    right,
    '这些文字用于指导生成，保存到工程后会写入每镜提示词。请在视频工具里绑定实际参考图。',
    'lpSecondary',
  )
  note.textContent = '未应用的修改仅在此窗口保留'
  button(foot, '复制本镜', async () => {
    try {
      await navigator.clipboard.writeText(area.value)
      note.textContent = '本镜提示词已复制'
    } catch {
      area.select()
      note.textContent = '按 Ctrl+C 复制所选文字'
    }
  })
  button(foot, '全片脚本', () =>
    save(new Blob([markdown(p)], { type: 'text/markdown;charset=utf-8' }), p.title + '-分镜脚本.md'),
  )
  button(
    foot,
    '应用到工程',
    () => {
      apply(p, selected)
      dialog.close()
    },
    'primary',
  ).id = 'noteApply'
  show()
}

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('lenspath-library', 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore('versions', { keyPath: 'id' })
      req.result.createObjectStore('models')
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(Error('请先关闭其他打开的 Lenspath 页面'))
  })
}
function transaction(db, mode, fn) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['versions', 'models'], mode)
    tx.onabort = () => reject(tx.error || Error('保存已取消'))
    const result = fn(tx.objectStore('versions'), tx.objectStore('models'))
    tx.oncomplete = () => resolve(result?.result)
  })
}
async function shelf({ get, pause, close, apply }) {
  pause()
  const { project, index, stage } = get()
  let db,
    busy = false
  const { dialog, body, foot, note } = workspace('项目资料库', '本机保存 · 含当前角色模型', () => {
    db?.close()
    close()
  })
  dialog.id = 'lpShelf'
  body.classList.add('lpLibrary')
  const history = node('div', body, undefined, 'lpHistory')
  const saved = node('h3', history, '本机版本')
  const heading = node('div', history, undefined, 'lpLine')
  const name = node('input', heading)
  Object.assign(name, { id: 'versionName', value: project.title, maxLength: 40 })
  name.setAttribute('aria-label', '版本名称')
  name.placeholder = '输入版本名称'
  name.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing) create.click()
  }
  const create = button(heading, '保存版本', () => run(write), 'primary')
  create.id = 'versionSave'
  create.disabled = true
  const versions = node('div', history, undefined, 'lpVersions')
  const sets = node('div', body, undefined, 'lpSets')
  node('h3', sets, '从片场新建')
  const strip = node('div', sets, undefined, 'lpSetList')
  for (const [key, label] of Object.entries(venues)) {
    const b = button(strip, label, () => {
      apply(sampleProject(key), 0)
      dialog.close()
    })
    b.dataset.scene = key
    const im = document.createElement('img')
    im.alt = ''
    im.src = scenePicture(key)
    b.prepend(im)
  }
  note.textContent = '保存在本浏览器。清理网站数据会移除本机版本，跨设备请另存完整工程包。'
  dialog.oncancel = (e) => {
    if (busy) e.preventDefault()
  }
  async function run(fn) {
    if (busy || !db) return
    busy = true
    body.inert = true
    dialog.querySelector('.lpExit').disabled = true
    try {
      await fn()
    } catch (e) {
      note.textContent = '操作失败 · ' + e.message
    } finally {
      busy = false
      body.inert = false
      dialog.querySelector('.lpExit').disabled = false
    }
  }
  async function write() {
    const p = parseProject(JSON.stringify({ ...project, title: clean(name.value, 40) || project.title }))
    const models = Object.create(null)
    for (const a of p.actors) {
      if (['partner', 'explorer'].includes(a.asset)) continue
      const bytes = stage?.assetBytes(a.asset)
      if (!bytes) throw Error('请先打开带模型的完整 ZIP')
      models[a.asset] = bytes
    }
    const pic = stage?.snapshot(
      p.shots[index],
      0.5,
      p.aspect,
      total({ shots: p.shots.slice(0, index) }) + p.shots[index].duration / 2,
      440,
    )
    const item = {
      id: crypto.randomUUID(),
      created: Date.now(),
      project: p,
      index,
      pic: pic?.toDataURL('image/jpeg', 0.85),
    }
    await transaction(db, 'readwrite', (v, m) => {
      v.add(item)
      m.add(models, item.id)
    })
    note.textContent = '版本和模型已保存在本浏览器。'
    await list()
  }
  async function list() {
    const rows = await transaction(db, 'readonly', (v) => v.getAll())
    saved.textContent = '本机版本 · ' + rows.length
    versions.replaceChildren()
    if (!rows.length) {
      const empty = node('div', versions, undefined, 'lpEmpty')
      node('i', empty).innerHTML = ICONS.folders
      node('strong', empty, '还没有保存的版本')
      node('p', empty, '试剪前先保存一份，随时可以回来。', 'lpSecondary')
    }
    for (const r of rows.sort((a, b) => b.created - a.created)) {
      const line = node('div', versions, undefined, 'lpVersion')
      if (r.pic?.startsWith('data:image/jpeg;base64,')) node('img', line).src = r.pic
      const meta = node('div', line)
      node('strong', meta, r.project.title)
      node('small', meta, r.project.shots.length + ' 镜 · ' + new Date(r.created).toLocaleString())
      button(line, '打开', () =>
        run(async () => {
          const p = parseProject(JSON.stringify(r.project))
          const models = await transaction(db, 'readonly', (_, m) => m.get(r.id))
          for (const [id, bytes] of Object.entries(models || {})) {
            if (!stage) throw Error('三维引擎未就绪')
            await stage.registerGLB(bytes, id, id + '.glb')
          }
          apply(p, clamp(r.index || 0, 0, p.shots.length - 1))
          dialog.close()
        }),
      )
      const del = button(line, '删除', () => {
        if (del.textContent === '删除') {
          del.textContent = '确认删除'
          setTimeout(() => (del.textContent = '删除'), 3500)
          return
        }
        run(async () => {
          await transaction(db, 'readwrite', (v, m) => {
            v.delete(r.id)
            m.delete(r.id)
          })
          note.textContent = '版本已删除'
          await list()
        })
      })
    }
  }
  try {
    db = await openDB()
    if (!dialog.open) {
      db.close()
      return
    }
    create.disabled = false
    await list()
  } catch {
    note.textContent = '当前浏览器无法使用本地资料库，仍可另存完整分镜包。'
  }
}
export const scenePicture = (key) => GALLERY[key]
export function setupSuite(api) {
  $('openSearch').onclick = () => palette(api.pause)
  $('openFinish').onclick = () => finish(api)
  $('openShelf').onclick = () => shelf(api)
  $('openNotes').onclick = () => notes(api)
  document.addEventListener('keydown', (e) => {
    if (e.isComposing || document.querySelector('dialog[open]') || document.body.classList.contains('atHome'))
      return
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault()
      $('openSearch').click()
    }
  })
}
