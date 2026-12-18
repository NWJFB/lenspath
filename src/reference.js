import { scanVideo, cutsFor, describeRange, seek } from './analyze.js'
import { referencePrompt, referencePack, referenceSheet } from './shotpack.js'
import { clamp, aspects, frameTime, two, seconds, mark, keyFrom, limit } from './model.js'
import { save } from './export.js'

const scales = ['未标注', '远景', '全景', '中景', '近景', '特写']
const moves = {
  still: '画面稳定',
  push: '画面放大',
  pull: '画面缩小',
  left: '画面左移',
  right: '画面右移',
  up: '画面上移',
  down: '画面下移',
  mixed: '局部或复杂运动',
}
const fps = 24
const timecode = (f) => frameTime(f / fps)
const length = (s) => s.to - s.from
const titleFor = (i) => '镜头 ' + two(i + 1)
const cleanName = (s, n) =>
  s
    .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
    .trim()
    .slice(0, n)
    .trim()
const firstLine = (s, n) => typeof s === 'string' && s.length <= n

// Restore editorial notes only. Recompute statistics from the actual source.
export function restoreSheet(text, sourceName, frames) {
  const { version, shots, settings: p } = JSON.parse(text)
  if (
    version !== 1 ||
    !Array.isArray(shots) ||
    !shots.length ||
    shots.length > 36 ||
    !firstLine(p?.name, 40) ||
    !firstLine(p.subject, 240) ||
    !firstLine(p.style, 240) ||
    !Number.isSafeInteger(p.startFrame) ||
    p.startFrame < 0 ||
    p.sourceName !== sourceName
  )
    throw Error('需要对应原片和拉片包内的 analysis.json，请核对文件名。')
  let at = 0
  const notes = shots.map(({ from, to, title, scale, action, motion, manual }) => {
    if (
      from !== at ||
      !Number.isSafeInteger(to) ||
      to <= at ||
      to > 90 * fps ||
      p.startFrame + to > frames ||
      !firstLine(title, 40) ||
      !firstLine(action, 600) ||
      !scales.includes(scale) ||
      !Object.hasOwn(moves, motion)
    )
      throw Error('拉片表数据无效或时长与原片不符。')
    at = to
    return { from, to, title, scale, action, motion, manual: manual === true }
  })
  return { notes, start: p.startFrame, total: at, subject: p.subject, style: p.style, name: p.name }
}

// A creative approximation. Frame motion cannot determine camera extrinsics.
export function matchRhythm(project, shots, settings) {
  const target = project.actors.find((a) => a.visible)
  const base = project.shots[0]
  const angles = [0, 35, -35, 15, -18, 52]
  const sequence = shots.slice(0, limit).map((ref, i) => {
    const scale = scales.indexOf(ref.scale) || [2, 3, 4, 3, 2][i % 5]
    const [lens, distance, y] = [
      [0],
      [28, 12, 1],
      [32, 6.6, 1.1],
      [46, 4.4, 1.24],
      [58, 3.15, 1.47],
      [80, 2.55, 1.61],
    ][scale]
    const s = {
      name: cleanName(ref.title, 30) || titleFor(i),
      lens,
      distance,
      targetY: y,
      motion: 'still',
      duration: Math.min(15, length(ref) / fps),
      light: base.light,
      elevation: 2,
      azimuth: angles[i % angles.length],
    }
    if(ref.action?.trim())s.action=cleanName(ref.action,480)
    if (scale >= 3 && target) {
      mark(s, target)
      s.focus = target.id
    }
    if (ref.motion === 'push' || ref.motion === 'pull') s.motion = ref.motion
    if (['left', 'right', 'up', 'down'].includes(ref.motion)) {
      const a = keyFrom(s, 0),
        b = keyFrom(s, 1)
      if (['left', 'right'].includes(ref.motion)) {
        const turn = ref.motion === 'left' ? 14 : -14
        a.azimuth -= turn
        b.azimuth += turn
      } else {
        const amount = ref.motion === 'up' ? 0.24 : -0.24
        a.targetY += amount
        b.targetY -= amount
      }
      s.keys = [a, b]
    }
    return s
  })
  return {
    ...project,
    ...([settings.subject,settings.style].some(t=>t?.trim())?{styleNote:cleanName([settings.subject,settings.style].filter(Boolean).join('，'),400)}:{}),
    title: cleanName(settings.name, 40) || '参考分镜',
    aspect: settings.aspect,
    shots: sequence,
  }
}

export function setupReference({ get, apply, openMotion, close, pause, sample, stills }) {
  const root = document.createElement('dialog')
  root.id = 'reference'
  root.setAttribute('aria-label', '自动拉片')
  root.innerHTML = `
 <div class="rfRow rfHead">
   <strong>自动拉片</strong><span id="rfName">本地分析 · 24 FPS</span>
   <span class="grow"></span>
   <input id="rfFile" type="file" accept="video/*" hidden>
   <input id="rfJson" type="file" accept=".json" hidden>
   <button id="rfLoad" hidden title="打开拉片包里的 analysis.json，恢复切点与文字">载入笔记</button>
   <button id="rfChoose" hidden>换片</button>
   <button id="rfClose" aria-label="关闭自动拉片">×</button>
 </div>
 <div id="rfBody">
 <div id="rfWelcome">
  <div id="rfPosters"></div>
  <div class="rfEyebrow">LENSPATH &nbsp; / &nbsp; SHOT BREAKDOWN</div>
  <h2>从一条参考片，拆到每一镜</h2>
  <p>拖入视频，自动找切点、提取色板和首中尾帧。<br>标好动作，再导出分镜表、剪辑时间线和 AI 提示词。</p>
  <div class="rfRow"><button class="primary" id="rfBrowse">选择本地视频</button><button id="rfDemo">试拆《雨夜接头》</button></div>
  <small>每次最多 90 秒 · 视频留在本机</small>
 </div>
 <div id="rfWork" hidden>
   <div id="rfLeft">
    <div class="rfRow rfSetup">
     <label>起点 <input type="number" id="rfStart" min="0" step="any" value="0"> 秒</label>
     <label>时长 <input type="number" id="rfLength" min="0.041" max="90" step="any"> 秒</label>
     <button id="rfScan" class="primary">开始拉片</button>
     <span class="grow"></span><small id="rfDims"></small>
    </div>
    <div id="rfScreen"><video muted playsinline id="rfPlayer" aria-label="参考视频"></video></div>
    <div id="rfControl">
     <div class="rfRow">
      <button id="rfBack" title="前一帧 (←)">−1</button><button id="rfPlay">播放</button><button id="rfNext" title="后一帧 (→)">+1</button>
      <output id="rfNow"></output><span class="grow"></span>
      <button id="rfSound">静音</button>
      <button id="rfLoop" aria-pressed="false">循环本镜</button>
      <button id="rfCut">插入切点</button>
     </div>
     <div id="rfRail"><div id="rfBars"></div><input type="range" id="rfSeek" min="0" step="1" value="0" aria-label="逐帧浏览"></div>
     <div class="rfRow" id="rfOptions">
      <strong id="rfStats"></strong><span class="grow"></span>
      <label>灵敏度 <input type="range" min="0" max="100" value="50" id="rfSense"></label>
      <button id="rfRecut" title="重新分镜，保留重叠最多的原镜头笔记">重算切点</button><button id="rfUndo">撤销切点</button>
     </div>
    </div>
    <div id="rfStrip"></div>
   </div>
   <div id="rfRight">
    <div id="rfBefore">
      <strong>选取片段</strong>
      <p>设定起点和时长，点击「开始拉片」。硬切会优先被识别，叠化和闪白可以手动校正。</p>
      <button id="rfIn">用当前帧作起点</button>
      <p>已有拉片包？选好同名原片后，点「载入笔记」打开包内的 analysis.json。</p>
    </div>
    <div id="rfEdit" hidden>
     <div class="rfRow"><strong id="rfID"></strong><input id="rfTitle" maxlength="40" aria-label="镜头名称"></div>
     <div class="rfRow"><output id="rfSpan"></output><span class="grow"></span><small id="rfDuration"></small></div>
     <div id="rfTrio"></div>
     <div class="rfRow"><button id="rfShift">移动最近切点到此帧</button><button id="rfMerge">并入上一镜</button></div>
     <div class="rfRow"><label>景别<select id="rfScale"></select></label>
      <label>画面运动<select id="rfMove"></select></label><small id="rfScore"></small></div>
     <div id="rfColors" title="点击复制色值"></div>
     <label>本镜动作<textarea id="rfAction" maxlength="600" rows="2" placeholder="例如，伸手接住信封，目光转向画外"></textarea></label>
     <div class="rfRow">
      <label>全片主体<input id="rfSubject" maxlength="240" placeholder="人物、服饰与道具"></label>
      <label>全片风格<input id="rfStyle" maxlength="240" placeholder="光线、色调与质感"></label>
     </div>
     <div class="rfRow"><strong>首尾帧提示词</strong><span class="grow"></span><button id="rfCopy">复制本镜</button></div>
     <textarea id="rfPrompt" readonly rows="5" aria-label="首尾帧提示词"></textarea>
     <button id="rfMotion">本镜转白模</button>
     <small>建议选单人全身镜头。按 24 fps 截取本镜，最长 15 秒。</small>
    </div>
   </div>
 </div>
 </div>
 <div class="rfRow rfFoot">
   <span id="rfInfo" role="status">支持浏览器可解码的 MP4、WebM 等本地视频</span>
   <button id="rfApply" hidden>套用节奏</button>
   <button id="rfSheet" hidden title="单张 JPG 最多 6 镜，完整联系表在拉片包内">联系表 JPG</button>
   <button id="rfPack" hidden class="primary">导出拉片包</button>
 </div>
 <div id="rfBusy" hidden><strong id="rfTask"></strong><progress id="rfProgress" max="1"></progress><button id="rfStop">取消</button></div>`
  document.body.append(root)
  const $ = (id) => document.getElementById('rf' + id)
  const vid = $('Player')
  for (const [id, opts] of [
    ['Move', Object.entries(moves)],
    ['Scale', scales.map((a) => [a, a])],
  ])
    for (const [value, label] of opts) $(id).add(new Option(label, value))
  const info = (t) => ($('Info').textContent = t)
  const on = (id, f) => ($(id).onclick = f)
  let file,
    url,
    data,
    start = 0,
    frame = 0,
    selected = -1,
    shots = [],
    undo = [],
    busy,
    stripTask,
    trioTask,
    clock,
    loop = false,
    dirty = false
  const sourceFrames = () => Math.floor(vid.duration * fps + 0.001)
  const count = () => data?.total ?? sourceFrames()
  const current = () => shots[selected]
  const format = (f) => timecode(start + f)
  const settings = () => {
    const r = vid.videoWidth / vid.videoHeight
    const aspect = Object.keys(aspects).sort((a, b) => Math.abs(aspects[a] - r) - Math.abs(aspects[b] - r))[0]
    return {
      sourceName: file.name,
      name: cleanName(file.name.replace(/\.[^.]+$/, ''), 40) || '参考片',
      subject: $('Subject').value,
      style: $('Style').value,
      aspect,
      startFrame: start,
    }
  }
  const release = (v) => {
    v.removeAttribute('src')
    v.load()
  }
  function stop() {
    cancelAnimationFrame(clock)
    vid.pause()
    $('Play').textContent = '播放'
  }
  function visibility() {
    const ready = !!data
    $('Welcome').hidden = !!file
    $('Work').hidden = !file
    $('Load').hidden = $('Choose').hidden = !file
    $('Before').hidden = ready
    $('Edit').hidden =
      $('Options').hidden =
      $('Apply').hidden =
      $('Sheet').hidden =
      $('Pack').hidden =
      $('Strip').hidden =
        !ready
    $('Loop').disabled = $('Cut').disabled = !ready
    $('Scan').textContent = ready ? '重新拉片' : '开始拉片'
    $('Sheet').textContent = shots.length > 6 ? '首页 JPG' : '联系表 JPG'
  }
  function progress(label) {
    $('Task').textContent = label
    $('Progress').removeAttribute('value')
    return (n, total) => {
      $('Progress').value = n / total
      $('Task').textContent = label + ' · ' + Math.round((n / total) * 100) + '%'
    }
  }
  async function task(fn) {
    if (busy) return
    stop()
    const controller = new AbortController()
    busy = controller
    $('Busy').hidden = false
    $('Stop').focus()
    for (const node of root.children) node.inert = node !== $('Busy')
    try {
      await fn(controller.signal)
    } catch (e) {
      info(controller.signal.aborted ? '已取消' : e.message)
    } finally {
      busy = null
      $('Busy').hidden = true
      for (const node of root.children) node.inert = false
    }
  }
  on('Stop', () => busy?.abort())
  root.oncancel = (e) => {
    if (busy) {
      e.preventDefault()
      busy.abort()
    }
  }
  on('Close', () => root.close())
  root.onclose = () => {
    stop()
    stripTask?.abort()
    trioTask?.abort()
    close()
  }
  async function decoder(src, signal, fn) {
    const v = document.createElement('video')
    v.muted = true
    v.preload = 'auto'
    v.src = src
    try {
      const offset = start
      return await fn(async (f, extent = 1600) => {
        await seek(v, (offset + f + 0.1) / fps, signal)
        signal.throwIfAborted()
        const c = document.createElement('canvas')
        const scale = Math.min(1, extent / Math.max(v.videoWidth, v.videoHeight))
        c.width = Math.max(1, Math.round(v.videoWidth * scale))
        c.height = Math.max(1, Math.round(v.videoHeight * scale))
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height)
        return c
      })
    } finally {
      release(v)
    }
  }

  const thumbs = new Map()
  function previews(container, frames, extent, control) {
    const buttons = frames.map(([at, label], i) => {
      const button = document.createElement('button'),
        im = document.createElement('img'),
        caption = document.createElement('span')
      im.alt = ''
      caption.textContent = label
      button.title = label + ' · ' + format(at)
      button.append(im, caption)
      button.onclick = () => go(at)
      return button
    })
    container.replaceChildren(...buttons)
    decoder(url, control.signal, async (capture) => {
      for (const [i, [at]] of frames.entries()) {
        const key = extent + '-' + (start + at)
        if (!thumbs.has(key)) {
          const pic = await capture(at, extent)
          control.signal.throwIfAborted()
          if (thumbs.size > 144) thumbs.delete(thumbs.keys().next().value)
          thumbs.set(key, pic.toDataURL('image/jpeg', 0.88))
        }
        buttons[i].firstChild.src = thumbs.get(key)
      }
    }).catch((e) => {
      if (!control.signal.aborted) info(e.message)
    })
  }
  function trio() {
    trioTask?.abort()
    if (!current()) return
    const { from, to } = current()
    trioTask = new AbortController()
    previews(
      $('Trio'),
      [
        [from, '首'],
        [Math.floor((from + to) / 2), '中'],
        [to - 1, '尾'],
      ],
      280,
      trioTask,
    )
  }
  function updatePrompt() {
    $('Prompt').value = referencePrompt(current(), settings())
    $('Score').textContent = current().manual ? '手动' : Math.round(current().confidence * 100) + '%'
  }
  async function copy(value) {
    try {
      await navigator.clipboard.writeText(value)
      info('已复制 ' + (value.startsWith('#') ? value : '本镜提示词'))
    } catch {
      if (value.startsWith('#')) info(value)
      else {
        $('Prompt').select()
        info('已选中提示词，按 Ctrl+C 复制')
      }
    }
  }
  on('Copy', () => copy($('Prompt').value))
  function select(i) {
    selected = i
    const s = current()
    const tiles = $('Strip').children
    for (const [j, el] of [...tiles].entries()) {
      el.setAttribute('aria-pressed', String(i === j))
      $('Bars').children[j].classList.toggle('rfActive', i === j)
    }
    const x = tiles[i].offsetLeft,
      track = $('Strip')
    if (x < track.scrollLeft || x + tiles[i].offsetWidth > track.scrollLeft + track.clientWidth)
      track.scrollLeft = x - (track.clientWidth - tiles[i].offsetWidth) / 2
    $('ID').textContent = 'SHOT ' + two(i + 1)
    $('Span').textContent = format(s.from) + ' → ' + format(s.to)
    $('Duration').textContent = length(s) + ' 帧 · ' + seconds(length(s) / fps) + ' s'
    $('Title').value = s.title
    $('Action').value = s.action
    $('Move').value = s.motion
    $('Scale').value = s.scale
    $('Merge').disabled = !i
    $('Motion').disabled = length(s) < fps / 2
    $('Motion').textContent =
      length(s) < fps / 2
        ? '不足半秒，无法转白模'
        : '本镜转白模 · ' + seconds(Math.min(15, length(s) / fps)) + ' s'
    $('Colors').replaceChildren(
      ...s.palette.map((hex) => {
        const b = document.createElement('button')
        b.title = '复制 ' + hex
        b.setAttribute('aria-label', b.title)
        b.style.background = hex
        b.onclick = () => copy(hex)
        return b
      }),
    )
    updatePrompt()
    trio()
  }
  function update(f) {
    frame = clamp(f, 0, count() - 1)
    const i = shots.findIndex((s) => frame < s.to)
    if (i >= 0 && i !== selected) select(i)
    $('Now').textContent = format(frame)
    $('Seek').value = frame
    $('Seek').style.setProperty('--pos', (100 * frame) / Math.max(1, count() - 1) + '%')
    $('Cut').disabled = !current() || frame === current()?.from || shots.length >= 36
    $('Shift').disabled = !current() || frame === current()?.from || shots.length < 2
  }
  function go(f) {
    stop()
    update(f)
    vid.currentTime = (start + frame + 0.1) / fps
  }
  function redraw(f = frame) {
    visibility()
    $('Seek').max = count() - 1
    $('Undo').disabled = !undo.length
    $('Bars').replaceChildren(
      ...shots.map((s) => {
        const bar = document.createElement('div')
        bar.style.width = (100 * length(s)) / count() + '%'
        return bar
      }),
    )
    selected = -1
    stripTask?.abort()
    if (shots.length) {
      $('Stats').textContent = shots.length + ' 镜 · 平均 ' + (count() / fps / shots.length).toFixed(2) + ' s'
      stripTask = new AbortController()
      previews(
        $('Strip'),
        shots.map((s, i) => [
          Math.floor((s.from + s.to) / 2),
          two(i + 1) + '   ' + seconds(length(s) / fps) + 's',
        ]),
        310,
        stripTask,
      )
    }
    go(f)
  }
  function play() {
    if (!vid.paused) return stop()
    const range = loop && current() ? current() : { from: 0, to: count() }
    if (frame >= range.to - 1) go(range.from)
    const tick = () => {
      const f = Math.floor(vid.currentTime * fps + 0.001) - start
      if (f >= range.to || vid.ended) {
        if (!loop || !current()) return go(range.to - 1)
        vid.currentTime = (start + range.from + 0.1) / fps
        if (vid.paused) vid.play().catch(stop)
        update(range.from)
      } else update(f)
      clock = requestAnimationFrame(tick)
    }
    $('Play').textContent = '暂停'
    vid.play().catch((e) => {
      if (e.name !== 'AbortError') {
        stop()
        info('播放失败，请换用浏览器支持的格式。')
      }
    })
    clock = requestAnimationFrame(tick)
  }
  on('Player', play)
  on('Play', play)
  on('Loop', () => {
    stop()
    loop = !loop
    $('Loop').setAttribute('aria-pressed', loop)
    if (loop) go(current().from)
  })
  on('Sound', () => {
    vid.muted = !vid.muted
    $('Sound').textContent = vid.muted ? '静音' : '有声'
  })
  on('Back', () => go(frame - 1))
  on('Next', () => go(frame + 1))
  $('Seek').oninput = (e) => go(+e.target.value)
  root.onkeydown = (e) => {
    if (
      busy ||
      !file ||
      /^(TEXTAREA|SELECT)$/.test(e.target.tagName) ||
      e.target.matches('input:not([type=range])') ||
      e.ctrlKey ||
      e.metaKey
    )
      return
    const id = { ' ': 'Play', ArrowLeft: 'Back', ArrowRight: 'Next', c: 'Cut' }[e.key]
    if (id && typeof id === 'string') {
      e.preventDefault()
      $(id).click()
    }
  }
  for (const [id, key] of Object.entries({
    Title: 'title',
    Action: 'action',
    Scale: 'scale',
    Move: 'motion',
    Subject: null,
    Style: null,
  })) {
    $(id).oninput = () => {
      if (key) current()[key] = $(id).value
      if (key === 'motion') current().manual = true
      dirty = true
      updatePrompt()
    }
  }
  function rangeShot(from, to, prev, i) {
    const { title, action = '', scale = '未标注', motion, manual } = prev ?? {}
    const shot = {
      from,
      to,
      ...describeRange(data, from, to),
      title: !title || /^镜头 \d+$/.test(title) ? titleFor(i) : title,
      action,
      scale,
    }
    if (manual) Object.assign(shot, { motion, manual: true })
    return shot
  }
  function recut() {
    const cuts = [0, ...cutsFor(data, +$('Sense').value), count()]
    const old = new Set(shots)
    return cuts.slice(1).map((to, i) => {
      const from = cuts[i],
        score = (s) => Math.min(s.to, to) - Math.max(s.from, from)
      const prev = [...old].filter((s) => score(s) > 0).sort((a, b) => score(b) - score(a))[0]
      old.delete(prev)
      return rangeShot(from, to, prev, i)
    })
  }
  function edit(fn) {
    stop()
    undo.push({ shots: structuredClone(shots), frame })
    if (undo.length > 32) undo.shift()
    dirty = true
    fn()
    shots = shots.map((s, i) => rangeShot(s.from, s.to, s, i))
    redraw()
    info('切点已更新，时码以 24 fps 计算。可以撤销切点。')
  }
  on('Undo', () => {
    const prev = undo.pop()
    if (prev) {
      shots = prev.shots
      redraw(prev.frame)
      info('已恢复上一次切点编辑前的镜头表。')
    }
  })
  $('Sense').oninput = () => $('Sense').style.setProperty('--pos', $('Sense').value + '%')
  on('Recut', () => edit(() => (shots = recut())))
  on('Cut', () =>
    edit(() => {
      shots.splice(selected + 1, 0, { from: frame, to: current().to })
      current().to = frame
    }),
  )
  on('Merge', () =>
    edit(() => {
      shots[selected - 1].to = current().to
      shots.splice(selected, 1)
    }),
  )
  on('Shift', () =>
    edit(() => {
      const i =
        !selected || (selected < shots.length - 1 && frame - current().from > current().to - frame)
          ? selected + 1
          : selected
      shots[i - 1].to = shots[i].from = frame
    }),
  )
  function setRange(offset, n) {
    $('Start').value = seconds(offset / fps)
    $('Length').value = seconds(n / fps)
  }
  on('In', () => setRange(frame, Math.min(fps * 90, count() - frame)))
  async function analyze(signal, restore) {
    const offset = restore?.start ?? clamp(Math.round(+$('Start').value * fps), 0, sourceFrames() - 1)
    const n =
      restore?.total ??
      clamp(Math.round(+$('Length').value * fps), 1, Math.min(90 * fps, sourceFrames() - offset))
    const label = progress('检测切点与画面运动')
    const work = document.createElement('video')
    work.muted = true
    work.src = url
    let result
    try {
      await seek(work, (offset + 0.1) / fps, signal)
      result = await scanVideo(work, { start: offset / fps, duration: n / fps, signal, onProgress: label })
    } finally {
      release(work)
    }
    signal.throwIfAborted()
    start = offset
    data = result
    shots = []
    undo = []
    shots = restore ? restore.notes.map((s, i) => rangeShot(s.from, s.to, s, i)) : recut()
    if (restore) {
      $('Subject').value = restore.subject
      $('Style').value = restore.style
    }
    dirty = false
    setRange(offset, n)
    redraw(0)
    info(
      (restore ? '已载入笔记 · ' : '') +
        shots.length +
        ' 镜 · ← → 逐帧，C 切开。画面运动为估计值，可手动改。',
    )
  }
  const proceed = () => !dirty || confirm('当前拉片表有未保存的修改，继续会替换这些笔记。要继续吗？')
  on('Scan', () => {
    if (proceed()) task((signal) => analyze(signal))
  })
  on('Load', () => $('Json').click())
  $('Json').onchange = (e) => {
    const f = e.target.files[0]
    e.target.value = ''
    if (f && proceed())
      task(async (signal) => {
        if (f.size > 512 * 1024) throw Error('请选择拉片包内的 analysis.json')
        const sheet = restoreSheet(await f.text(), settings().sourceName, sourceFrames())
        await analyze(signal, sheet)
      })
  }
  async function load(f, signal) {
    const src = URL.createObjectURL(f)
    const v = document.createElement('video')
    try {
      progress('正在读取视频')
      v.muted = true
      v.src = src
      await seek(v, 0.001, signal)
      signal.throwIfAborted()
      if (!v.videoWidth || !Number.isFinite(v.duration) || v.duration < 1 / fps || v.duration >= 86400)
        throw Error('请选择具有明确时长、少于 24 小时的本地视频。')
      stripTask?.abort()
      trioTask?.abort()
      thumbs.clear()
      release(vid)
      if (url) URL.revokeObjectURL(url)
      file = f
      url = src
      data = null
      shots = []
      undo = []
      start = 0
      dirty = false
      $('Subject').value = $('Style').value = ''
      $('Name').textContent = f.name
      $('Sense').value = 50
      $('Sense').oninput()
      vid.src = url
      await seek(vid, 0.001)
      $('Dims').textContent = vid.videoWidth + ' × ' + vid.videoHeight + ' · ' + seconds(vid.duration) + ' s'
      setRange(0, Math.min(90 * fps, sourceFrames()))
      redraw(0)
      signal.throwIfAborted()
      info('单次最多 90 秒。建议先选一场戏，拉片后可编辑每一镜。')
    } finally {
      release(v)
      if (url !== src) URL.revokeObjectURL(src)
    }
  }
  function choose(f) {
    if (f && !busy && proceed()) task((signal) => load(f, signal))
  }
  $('File').onchange = (e) => {
    choose(e.target.files[0])
    e.target.value = ''
  }
  on('Browse', () => $('File').click())
  on('Choose', () => $('File').click())
  root.ondragover = (e) => e.preventDefault()
  root.ondrop = (e) => {
    e.preventDefault()
    choose(e.dataTransfer.files[0])
  }
  on('Demo', () =>
    task(async (signal) => {
      const f = await sample(signal, progress('本机渲染 10 秒示例'))
      await load(f, signal)
      await analyze(signal)
    }),
  )
  function download(pack) {
    task(async (signal) => {
      const config = settings()
      const blob = await decoder(url, signal, (capture) =>
        (pack ? referencePack : referenceSheet)(shots, config, {
          capture,
          signal,
          onProgress: progress(pack ? '整理帧图与分镜脚本' : '绘制联系表'),
        }),
      )
      signal.throwIfAborted()
      save(blob, config.name + (pack ? '-拉片包.zip' : '-联系表.jpg'))
      if (pack) dirty = false
      info(
        pack
          ? '已导出首中尾帧、联系表、提示词、CSV、EDL 和笔记。'
          : '已导出前 ' + Math.min(6, shots.length) + ' 镜的联系表。',
      )
    })
  }
  on('Pack', () => download(true))
  on('Sheet', () => download(false))
  on('Motion', () => {
    root.close()
    openMotion(file, (start + current().from) / fps, Math.min(15, length(current()) / fps))
  })
  on('Apply', () => {
    const p = matchRhythm(get(), shots, settings())
    const capped = shots.some((s) => length(s) > 360) || shots.length > limit
    if (
      !confirm(
        '将用 ' +
          p.shots.length +
          ' 镜替换当前分镜，保留场景和角色。可撤销。' +
          (capped ? '只取前 12 镜，每镜最多 15 秒。' : '') +
          '\n按节奏和景别估算机位，不复制原片人物与动作。',
      )
    )
      return
    apply(p)
    root.close()
  })
  return () => {
    pause()
    visibility()
    root.showModal()
    if (!file && !$('Posters').children.length) {
      $('Posters').append(...stills())
    }
    if (data) redraw(frame)
  }
}
