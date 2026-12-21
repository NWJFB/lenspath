import { panel, inspector, button } from './editPanel.js'
import { mountTimeline, rows } from './editTimeline.js'
import { loadMedia, encodeEdit } from './editMedia.js'
import { checkEdit, editClip, makeClip, editLength, mixEdit } from './editModel.js'
import { loadEditPack, saveEditPack, importEditSRT, exportEditSRT } from './editArchive.js'
import { hyperPack, losslessFile, readLossless } from './editBridge.js'
import { composite, dimensions, liveAt, waveform } from './editView.js'
import { voiceRegions } from './editRuler.js'
import { save } from './export.js'
import { clamp, frameTime } from './model.js'

const uid = () => crypto.randomUUID()
const canvas = () => document.createElement('canvas')
const png = (pic) =>
  new Promise((yes, no) => pic.toBlob((b) => (b ? yes(b) : no(Error('无法保存画面。'))), 'image/png'))
const safe = (s) =>
  s
    .trim()
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '-')
    .slice(0, 80) || '未命名剪辑'
const defaults = (a) => (a.type === 'audio' ? 'A2' : 'V1')
const dispose = (assets) => Object.values(assets).forEach((a) => a.dispose())
const endOf = (clips, track) => editLength(clips.filter((c) => c.track === track))
const clip = (a, track, start, patch = {}) => ({ ...makeClip(uid(), a, track, start), ...patch })

// Sample actual frames for the filmstrip, without retaining decoded full-size frames.
async function filmstrip(a) {
  if (a.type !== 'video') return
  const t = canvas()
  t.width = 176
  t.height = 100
  const ctx = t.getContext('2d'),
    n = Math.min(16, Math.ceil(a.frames / 24))
  const scale = Math.max(t.width / a.width, t.height / a.height),
    w = a.width * scale,
    h = a.height * scale
  const tiles = []
  for (let i = 0; i < n; i++) {
    const pic = await a.frame(Math.floor(((i + 0.5) * a.frames) / n))
    ctx.drawImage(pic, (t.width - w) / 2, (t.height - h) / 2, w, h)
    tiles.push(t.toDataURL('image/jpeg', 0.75))
  }
  a.tiles = tiles
  a.poster = tiles[Math.floor(n / 3)]
}
async function readMedia(file) {
  const media = await loadMedia(file)
  try {
    await filmstrip(media)
  } catch {
    /* A missing thumbnail should not prevent editing. */
  }
  return media
}
export function setupEdit(api) {
  const root = document.createElement('dialog')
  root.id = 'editor'
  root.setAttribute('aria-label', '多轨剪辑')
  root.innerHTML = panel()
  const output = document.createElement('dialog')
  output.id = 'edExports'
  output.setAttribute('aria-label', '导出剪辑')
  output.innerHTML =
    '<div class="edHeader"><strong>导出剪辑</strong><span class="edFlex"></span>' +
    button('Dismiss', '关闭', 'x', false) +
    '</div>' +
    '<p id="edReport"></p><label>成片长边<select id="edSize"><option value="1280">1280 px</option><option value="1920">1920 px</option></select></label>' +
    button('Render', '导出视频', 'file-export', true, 'edAccent') +
    '<small>24 帧 / 秒 · 优先 MP4，编码器不支持时尝试 WebM。字幕会合成进画面。</small>' +
    '<hr>' +
    button('OutSrt', '字幕文件 · SRT', 'text-caption') +
    button('OutLLC', 'LosslessCut · 源文件选段', 'scissors') +
    button('OutHF', 'HyperFrames · 工程包', 'movie') +
    '<small>选段只导出所选轨道上当前素材的源时间码。工程包包含使用的原片，淡化和文字样式可能有差异。</small>'
  root.append(output)
  document.body.append(root)
  const $ = (id) => root.querySelector('#ed' + id)
  const on = (id, fn) => {
    $(id).onclick = fn
  }
  const notice = (message) => {
    $('Info').textContent = message
  }
  const report = (e) => notice(e.name === 'AbortError' ? '已取消导出。' : e.message || '操作失败。')
  const screen = $('Canvas'),
    back = canvas(),
    app = root.querySelector('.edApp')
  let assets = Object.create(null),
    clips = [],
    frame = 0,
    selection = '',
    aspect = '16:9'
  let undo = [],
    redo = [],
    initialized = false,
    demo = false,
    dirty = false,
    busy = false,
    playing = false,
    muted = false
  let context,
    sound,
    epoch = 0,
    raf,
    paintPending,
    painting = false
  const current = () => clips.find((c) => c.id === selection)
  // Preview marks are local to the current cut, never part of project or undo data.
  let review = {}
  const view = () => ({ clips, assets, selection, frame, review })
  const snapshot = () => ({ clips, selection, frame, aspect })
  const project = () => ({ title: safe($('Title').value), assets, clips, aspect })
  const timeline = mountTimeline(root, { get: view, select, seek, run, put, stop, notice })
  const total = () => editLength(clips)
  const canReplace = () => !dirty || confirm('替换当前剪辑？未保存的改动会丢失。')
  const compact = matchMedia('(max-width: 850px), (max-height: 550px)')
  const drawer = (name) => {
    app.dataset.drawer = compact.matches ? name : ''
    for (const key of ['Bin', 'Props']) {
      $('Show' + key).setAttribute('aria-controls', 'ed' + key)
      $('Show' + key).setAttribute('aria-expanded', app.dataset.drawer === key.toLowerCase())
    }
  }
  compact.addEventListener('change', () => drawer(''))
  drawer('')
  function paint(list = clips) {
    paintPending = { list, assets, aspect, at: Math.min(frame, Math.max(0, total() - 1)) }
    if (!painting) flush()
  }
  async function flush() {
    painting = true
    while (paintPending) {
      const task = paintPending
      paintPending = null
      const [w, h] = dimensions(task.aspect, 960)
      if (back.width !== w || back.height !== h) {
        back.width = w
        back.height = h
      }
      try {
        await composite(back, task.list, task.assets, task.at)
        if (task.assets !== assets || !root.open) continue
        if (screen.width !== w || screen.height !== h) {
          screen.width = w
          screen.height = h
        }
        screen.getContext('2d').drawImage(back, 0, 0)
      } catch (e) {
        if (assets === task.assets) report(e)
      }
    }
    painting = false
  }
  function stop() {
    epoch++
    cancelAnimationFrame(raf)
    playing = false
    sound?.stop()
    sound = null
    $('Play').innerHTML = ICONS['player-play']
    $('Play').title = '播放'
    $('Play').setAttribute('aria-label', '播放')
  }
  function seek(at) {
    stop()
    frame = clamp(Math.round(at), 0, total())
    timeline.cursor()
    paint()
  }
  function reviewTools() {
    const { start, end, active } = review
    $('MarkIn').disabled = $('MarkOut').disabled = $('Loop').disabled = !total()
    $('ClearLoop').disabled = start == null && end == null
    $('MarkIn').setAttribute('aria-pressed', start != null)
    $('MarkOut').setAttribute('aria-pressed', end != null)
    $('Loop').setAttribute('aria-pressed', !!active)
    $('Codec').textContent =
      start == null && end == null
        ? '24 FPS'
        : frameTime((start ?? 0) / 24) + ' – ' + frameTime((end ?? total()) / 24)
  }
  function mark(start, end, active = false) {
    if (!total()) return
    if ((start ?? 0) >= (end ?? total())) return notice('出点需晚于入点。请移动播放头，或清除已有标记。')
    if (active) seek(start)
    else stop()
    review = { start, end, active }
    reviewTools()
    timeline.reviewBand()
    notice(
      $('ClearLoop').disabled
        ? '已清除预览标记。'
        : '仅预览 · ' + $('Codec').textContent + ' · 导出完整时间线',
    )
    if (active) {
      timeline.cursor(true)
      play()
    }
  }
  on('MarkIn', () => mark(frame, review.end))
  on('MarkOut', () => mark(review.start, frame))
  on('ClearLoop', () => mark())
  on('Loop', () => {
    const { start, end, active } = review
    const selected = start == null && end == null ? current() : null
    mark(
      start ?? selected?.start ?? 0,
      end ?? (selected ? selected.start + selected.frames : total()),
      !active,
    )
  })
  async function play() {
    if (playing) return stop()
    if (!total()) return
    const { start, end, active } = review
    if (active && (frame < start || frame >= end)) seek(start)
    else if (frame >= total()) frame = 0
    const token = ++epoch
    playing = true
    $('Play').innerHTML = ICONS['player-pause']
    $('Play').title = '暂停'
    $('Play').setAttribute('aria-label', '暂停')
    try {
      context ??= new AudioContext()
      await context.resume()
      if (token !== epoch) return
      const buffer = muted ? null : await mixEdit(clips, assets)
      if (token !== epoch) return
      const origin = context.currentTime,
        first = frame
      if (buffer) {
        sound = context.createBufferSource()
        sound.buffer = buffer
        sound.connect(context.destination)
        if (active) {
          sound.loop = true
          sound.loopStart = start / 24
          sound.loopEnd = end / 24
        }
        sound.start(origin, first / 24)
      }
      const tick = () => {
        if (token !== epoch) return
        const at = first + Math.floor((context.currentTime - origin) * 24)
        const next = active ? start + ((at - start) % (end - start)) : at
        if (next >= total()) {
          seek(total())
          return
        }
        if (next !== frame) {
          frame = next
          timeline.cursor(true)
          paint()
        }
        raf = requestAnimationFrame(tick)
      }
      tick()
    } catch (e) {
      if (token === epoch) {
        stop()
        report(e)
      }
    }
  }
  async function task(label, fn, canCancel = false) {
    if (busy) return
    stop()
    busy = true
    const controller = new AbortController()
    const layer = $('Busy'),
      p = layer.querySelector('progress'),
      message = layer.querySelector('strong')
    message.textContent = label
    p.removeAttribute('value')
    $('Cancel').hidden = !canCancel
    on('Cancel', () => controller.abort())
    layer.hidden = false
    app.inert = true
    try {
      await fn(controller.signal, (t) => {
        p.value = t
        message.textContent = label + ' · ' + Math.round(t * 100) + '%'
      })
    } catch (e) {
      report(e)
    } finally {
      app.inert = false
      layer.hidden = true
      busy = false
    }
  }
  function select(id) {
    selection = id
    props()
    timeline.cursor()
  }
  function refresh(resetReview = false) {
    if (resetReview) review = {}
    reviewTools()
    frame = clamp(frame, 0, total())
    $('Aspect').value = aspect
    $('Undo').disabled = !undo.length
    $('Redo').disabled = !redo.length
    $('Empty').hidden = !!total()
    $('Play').disabled = $('Export').disabled = $('Still').disabled = !total()
    props()
    timeline.draw()
    paint()
  }
  function change(list, id = selection, at = frame, ratio = aspect) {
    checkEdit(list, assets)
    stop()
    undo.push(snapshot())
    if (undo.length > 80) undo.shift()
    redo = []
    clips = list
    frame = at
    selection = id
    aspect = ratio
    demo = false
    dirty = true
    refresh(true)
    notice(clips.length + ' 个片段 · ' + frameTime(total() / 24) + ' · 已暂存于此页面')
  }
  function history(from, to) {
    if (!from.length) return
    stop()
    to.push(snapshot())
    ;({ clips, selection, frame, aspect } = from.pop())
    dirty = true
    refresh(true)
    notice(from === undo ? '已撤销' : '已重做')
  }
  function run(op) {
    try {
      const list = editClip(clips, assets, op)
      const target = op.clip?.id || op.newId || op.id
      const c = list.find((c) => c.id === target)
      change(list, c?.id || '', c && (op.type === 'reorder' || !liveAt(c, frame)) ? c.start : frame)
      timeline.cursor(true)
      return true
    } catch (e) {
      report(e)
      refresh()
      return false
    }
  }
  function put(id, track, start) {
    const a = assets[id]
    if (!a) return
    const lane = track || defaults(a)
    const c = clip(a, lane, start ?? endOf(clips, lane))
    if (run({ type: 'add', clip: c })) {
      seek(c.start)
      timeline.cursor(true)
      drawer('')
    }
  }
  function split() {
    const c = current()
    const inCut = (x) => x && x.start < frame && liveAt(x, frame)
    const chosen = inCut(c) ? c : clips.find((x) => x.track === (c?.track || 'V1') && inCut(x))
    if (!chosen) return notice('请将播放头移到所选轨道的片段内部。')
    run({ type: 'split', id: chosen.id, at: frame, newId: uid() })
  }
  function remove(ripple) {
    if (current()) run({ type: 'remove', id: selection, ripple })
  }
  function addTitle() {
    const t = clip(null, 'T1', frame)
    const next = clips.filter((c) => c.track === 'T1' && c.start > frame).sort((a, b) => a.start - b.start)[0]
    if (next) t.frames = Math.min(next.start - frame, t.frames)
    if (run({ type: 'add', clip: t })) {
      drawer('props')
      $('Caption').select()
    }
  }
  function separate(c) {
    const a = assets[c.asset]
    if (!a?.audio || !c.volume) return notice('当前画面没有可分离的原声或已静音。')
    const track = ['A1', 'A2'].find(
      (k) =>
        !clips.some((o) => o.track === k && o.start < c.start + c.frames && c.start < o.start + o.frames),
    )
    if (!track) return notice('同一时间两条音轨都已占用，请先腾出位置。')
    const audio = { ...c, id: uid(), track }
    change([...clips.map((o) => (o === c ? { ...o, volume: 0 } : o)), audio], audio.id)
    notice('已将原声移到 ' + track + '，可独立移动、变速或调节音量。')
  }
  function silence(c) {
    if (c.speed !== 1) return notice('请还原为 1 倍速再剪除静音。')
    const parts = voiceRegions(assets[c.asset].audio, c.offset, c.frames)
    if (!parts.length) return notice('所选片段全为低音量，已保留原片。')
    let at = c.start
    const next = parts.map(({ start, end }) => {
      const cut = {
        ...c,
        id: uid(),
        start: at,
        offset: c.offset + start,
        frames: end - start,
        fadeIn: 0,
        fadeOut: 0,
      }
      for (const k of ['sourceSpan', 'fadeInCurve', 'fadeOutCurve']) delete cut[k]
      at += cut.frames
      return cut
    })
    const delta = c.start + c.frames - at
    if (!delta) return notice('没有找到可以剪除的静音间隔。')
    if (
      !confirm(
        '低于 -40 dB 的停顿将剪去 ' +
          (delta / 24).toFixed(2) +
          ' 秒，保留 ' +
          parts.length +
          ' 段。仅收拢当前轨道，重置所选片段淡化，其他轨道不动。',
      )
    )
      return
    try {
      change(
        next.concat(
          clips
            .filter((o) => o !== c)
            .map((o) => (o.track === c.track && o.start > c.start ? { ...o, start: o.start - delta } : o)),
        ),
        next[0].id,
        c.start,
      )
      notice('已剪除 ' + delta + ' 帧，可撤销。')
    } catch (e) {
      report(e)
    }
  }

  function props() {
    const c = current(),
      a = assets[c?.asset],
      el = $('Inspector')
    const prev = el.scrollTop
    const same = el.dataset.clip === selection
    for (const card of $('Shelf').children)
      card.classList.toggle('inUse', !!c?.asset && card.dataset.asset === c.asset)
    el.dataset.clip = selection
    el.innerHTML = inspector(c, a)
    $('Kind').textContent = c ? rows.find((row) => row[0] === c.track).join(' · ') : ''
    for (const k of ['Reset', 'Delete', 'Copy', 'Ripple']) $(k).disabled = !c
    if (!c) return
    $('ClipTitle').textContent = c.text || c.name || a?.name || '字幕'
    if ($('Caption')) $('Caption').value = c.text
    const patch = (patch) => run({ type: 'update', id: c.id, patch })
    const preview = (patch) => paint(clips.map((o) => (o === c ? { ...o, ...patch } : o)))
    for (const input of el.querySelectorAll('input,textarea,select')) {
      const key =
        input.dataset.key ||
        {
          edCaption: 'text',
          edOffset: 'offset',
          edStart: 'start',
          edDuration: 'frames',
          edSpeed: 'speed',
          edFadeIn: 'fadeIn',
          edFadeOut: 'fadeOut',
        }[input.id]
      const val = () =>
        ['text', 'color', 'filter', 'fit'].includes(key)
          ? input.value
          : key === 'frames'
            ? Math.round(input.valueAsNumber * 24)
            : input.valueAsNumber
      input.oninput = () => {
        stop()
        if (input.type === 'number') return
        if (input.type === 'range')
          input.previousElementSibling.textContent =
            +(val() * +input.dataset.factor).toFixed(2) + input.dataset.unit
        preview({ [key]: val() })
      }
      input.onchange = () => {
        if (current() === c) patch({ [key]: val() })
      }
    }
    if ($('Separate')) on('Separate', () => separate(c))
    if ($('Silence')) on('Silence', () => silence(c))
    if ($('ImportLLC')) on('ImportLLC', () => $('LLC').click())
    on('Reset', () => {
      const { x, y, scale, opacity, fit, filter, volume, color, fontSize } = makeClip(
        'new',
        a,
        c.track,
        c.start,
      )
      patch({ x, y, scale, opacity, fit, filter, volume, color, fontSize, fadeIn: 0, fadeOut: 0 })
    })
    el.scrollTop = same ? prev : 0
  }
  function shelf() {
    const list = Object.values(assets),
      bin = $('Shelf')
    bin.replaceChildren()
    $('Count').textContent = list.length
    $('Import').title = demo ? '导入素材并替换示例' : '选择视频、图片或声音，追加到时间线'
    if (!list.length) bin.innerHTML = '<p>把视频、音频或图片拖到这里。<br>所有剪辑都在本机完成。</p>'
    for (const a of list) {
      const card = document.createElement('div')
      card.className = 'edAsset'
      card.dataset.asset = a.id
      card.draggable = true
      card.ondragstart = (e) => e.dataTransfer.setData('application/x-lenspath', a.id)
      card.innerHTML =
        '<button class="edThumb">' +
        (a.poster ? '<img alt="">' : '<canvas width="250" height="90"></canvas>') +
        '<small></small><i>' +
        ICONS.plus +
        '</i></button><div><span></span><button></button></div>'
      if (a.poster) card.querySelector('img').src = a.poster
      else waveform(card.querySelector('canvas'), a.audio)
      const main = card.querySelector('button')
      main.title = '追加到' + (a.type === 'audio' ? '配乐' : '主画面') + ' · ' + a.name
      main.setAttribute('aria-label', main.title)
      main.onclick = () => put(a.id)
      card.querySelector('small').textContent = a.type === 'image' ? '图片' : frameTime(a.frames / 24)
      const name = card.querySelector('span')
      name.textContent = name.title = a.name
      const alt = card.querySelector(':scope > div > button')
      const track = a.type === 'audio' ? 'A1' : 'V2'
      alt.innerHTML = ICONS[a.type === 'audio' ? 'wave-sine' : 'stack-2']
      alt.title = '在播放头添加' + (track === 'A1' ? '原声' : '画中画')
      alt.setAttribute('aria-label', alt.title)
      alt.onclick = () => put(a.id, track, frame)
      bin.append(card)
    }
  }
  function replace({ title, aspect: ratio, assets: bin, clips: list }, isDemo = false) {
    checkEdit(list, bin)
    stop()
    dispose(assets)
    assets = bin
    clips = list
    aspect = ratio
    $('Title').value = title
    undo = []
    redo = []
    dirty = false
    demo = isDemo
    initialized = true
    frame = demo ? 56 : 0
    selection = list.find((c) => c.track === 'V1')?.id || list[0]?.id || ''
    drawer('')
    shelf()
    refresh(true)
    timeline.reset()
    const tip = compact.matches
      ? '导入将替换示例。双指缩放时间线，拖动标尺预览。'
      : '示例 · 导入素材将替换示例。拖动片段换序，拖动两端裁剪。'
    notice(demo ? tip : '素材保留在此页面，离开前请保存工程 ZIP。')
  }
  async function gather(files, existing = []) {
    const items = Object.create(null)
    const list = [...existing, ...files.map((file) => ({ file }))]
    if (list.length > 36 || list.reduce((n, a) => n + a.file.size, 0) > 400 * 1024 * 1024)
      throw Error('素材库最多 36 个文件，合计不超过 400 MiB。')
    let duration = existing.reduce((n, a) => n + (a.type === 'image' ? 0 : a.frames), 0)
    try {
      for (const file of files) {
        const id = uid()
        items[id] = { ...(await readMedia(file)), file, id, name: file.name }
        if (items[id].type !== 'image') duration += items[id].frames
        if (duration > 14400) throw Error('音视频原素材合计不能超过 10 分钟。')
      }
      return items
    } catch (e) {
      dispose(items)
      throw e
    }
  }
  async function importFiles(files, durations = [], ratio) {
    if (!files.length) return
    const fresh = demo || (!clips.length && !Object.keys(assets).length)
    const items = await gather(files, demo ? [] : Object.values(assets))
    const bin = Object.assign(Object.create(null), demo ? {} : assets, items)
    const list = demo ? [] : [...clips],
      index = list.length
    Object.values(items).forEach((a, i) => {
      const track = defaults(a)
      list.push(clip(a, track, endOf(list, track), { frames: durations[i] || a.frames }))
    })
    try {
      checkEdit(list, bin)
    } catch (e) {
      dispose(items)
      throw e
    }
    if (fresh) {
      replace({
        clips: [],
        assets: bin,
        title: safe(files[0].name.replace(/\.[^.]+$/, '')),
        aspect: ratio || (!demo ? aspect : '16:9'),
      })
    } else {
      assets = bin
      shelf()
    }
    change(list, list[index].id, list[index].start)
    drawer('')
    timeline.cursor(true)
    notice('已加入 ' + files.length + ' 个素材。可拖到轨道指定位置，或点叠放图标加画中画。')
  }
  const openDemo = () =>
    task('载入示例素材', async () => {
      const sample = async (url, name, type = 'video/mp4') => {
        const response = await fetch(url)
        if (!response.ok) throw Error('示例暂时无法读取，请导入本地素材。')
        return new File([await response.blob()], name, { type })
      }
      // Some browsers can play the reel in a <video> but cannot decode it
      // frame by frame. Offer an editable storyboard only for our own demo.
      let bin
      if (typeof VideoDecoder !== 'undefined') {
        const files = await Promise.all([
          sample(GALLERY.reel, '晨昏线.mp4'),
          sample(GALLERY.arcFilm, '天台回响.mp4'),
        ])
        try {
          bin = await gather(files)
        } catch {
          // gather disposes any partially decoded clips.
        }
      }
      const stills = !bin
      if (stills) {
        const pictures = ['glacier', 'arc', 'glacier', 'city']
        const files = await Promise.all(
          pictures.map((key) => sample(GALLERY[key], key + '.webp', 'image/webp')),
        )
        bin = await gather(files)
      }
      const media = Object.values(bin)
      const [a, b] = media
      const list = [0, 96, 216].map((start, i) =>
        clip(stills ? media[i] : a, 'V1', start, {
          frames: [96, 120, 120][i],
          offset: stills ? 0 : start,
          volume: 0,
        }),
      )
      list.push(
        clip(stills ? media[3] : b, 'V2', 144, {
          offset: stills ? 0 : 24,
          frames: 96,
          fadeIn: 8,
          fadeOut: 8,
        }),
        ...(stills ? [] : [clip(a, 'A1', 0, { frames: 336 })]),
        clip(null, 'T1', 18, { text: '晨　昏　线', frames: 68, fadeIn: 8, fadeOut: 12, fontSize: 6.5 }),
        clip(null, 'T1', 245, {
          text: '越过这道光，天就亮了。',
          frames: 76,
          fadeIn: 6,
          fadeOut: 10,
          fontSize: 5.5,
        }),
      )
      try {
        const title = stills ? '晨昏线 · 静帧分镜' : '晨昏线 · 剪辑示例'
        replace({ title, aspect: '16:9', assets: bin, clips: list }, true)
        if (stills) notice('示例视频解码不可用，已载入静帧。导入将替换示例。')
      } catch (e) {
        dispose(bin)
        throw e
      }
    })
  function importShots() {
    const { project, stage } = api.get()
    if (!stage) return notice('当前浏览器无法渲染三维分镜。')
    task('提取三维分镜中帧', async () => {
      const files = [],
        lengths = []
      let t = 0
      for (const s of project.shots) {
        const b = await png(stage.snapshot(s, 0.5, project.aspect, t + s.duration * 0.5, 1280))
        files.push(
          new File([b], String(files.length + 1).padStart(2, '0') + '-' + safe(s.name || '分镜') + '.png', {
            type: 'image/png',
          }),
        )
        lengths.push(Math.max(1, Math.round(s.duration * 24)))
        t += s.duration
      }
      await importFiles(files, lengths, project.aspect)
    })
  }
  function choose(id, fn) {
    $(id).onchange = (e) => {
      const files = Array.from(e.target.files)
      e.target.value = ''
      if (files.length && !busy) fn(files)
    }
  }
  choose('Files', (files) => task('正在解码素材', () => importFiles(files)))
  choose('PackInput', ([file]) => {
    if (canReplace()) task('正在还原工程', async () => replace(await loadEditPack(file, readMedia)))
  })
  choose('Srt', ([file]) =>
    task('正在读取字幕', async () => {
      if (file.size > 2000000) throw Error('字幕文件过大。')
      const titles = importEditSRT(await file.text()).map((t) => clip(null, 'T1', t.start, t))
      if (clips.some((c) => c.track === 'T1') && !confirm('用导入的字幕替换当前字幕轨？可以撤销。')) return
      change([...clips.filter((c) => c.track !== 'T1'), ...titles], titles[0].id, titles[0].start)
      drawer('')
    }),
  )
  choose('LLC', ([file]) =>
    task('读取 LosslessCut 选段', async () => {
      if (file.size > 2000000) throw Error('选段文件过大。')
      const c = current(),
        a = assets[c.asset]
      const parts = readLossless(await file.text(), a)
      let pos = c.start
      const cuts = parts.map((p) => {
        const o = clip(a, c.track, pos, {
          offset: p.start,
          frames: p.frames,
          name: p.name || a.name,
          volume: c.volume,
        })
        pos += p.frames
        return o
      })
      const delta = pos - c.start - c.frames
      const rest = clips
        .filter((o) => o !== c)
        .map((o) => (o.track === c.track && o.start > c.start ? { ...o, start: o.start + delta } : o))
      if (confirm('按原速将当前片段替换为 ' + parts.length + ' 个选段，并移动同轨后续片段？可撤销。'))
        change([...rest, ...cuts], cuts[0].id, c.start)
    }),
  )
  root.ondragover = (e) => e.preventDefault()
  root.ondrop = (e) => {
    e.preventDefault()
    if (e.dataTransfer.files.length && !busy && !output.open) {
      const files = Array.from(e.dataTransfer.files)
      task('正在解码素材', () => importFiles(files))
    }
  }

  on('Export', () => {
    stop()
    $('Report').textContent = aspect + '　·　' + frameTime(total() / 24) + '　·　' + clips.length + ' 个片段'
    $('OutSrt').disabled = !exportEditSRT(clips)
    $('OutLLC').disabled = !['video', 'audio'].includes(assets[current()?.asset]?.type)
    output.showModal()
  })
  on('Dismiss', () => output.close())
  function exportTask(key, label, fn) {
    on(key, () => {
      output.close()
      task(
        label,
        async (signal, progress) => {
          const data = project(),
            [width, height] = dimensions(aspect, +$('Size').value)
          const [blob, name] = await fn({ ...data, width, height, signal, progress })
          save(blob, name)
          notice('已生成 ' + name + ' · ' + (blob.size / 1048576).toFixed(2) + ' MiB')
        },
        key === 'Render',
      )
    })
  }
  exportTask('Render', '正在合成视频', async ({ title, width, height, signal, progress }) => {
    const target = canvas()
    target.width = width
    target.height = height
    const audio = await mixEdit(clips, assets)
    const { blob, ext } = await encodeEdit({
      canvas: target,
      frames: total(),
      audio,
      signal,
      progress,
      draw: (i) => composite(target, clips, assets, i),
    })
    return [blob, title + '.' + ext]
  })
  exportTask('OutSrt', '生成字幕', async ({ title }) => [
    new Blob([exportEditSRT(clips)], { type: 'text/plain;charset=utf-8' }),
    title + '.srt',
  ])
  exportTask('OutLLC', '生成 LosslessCut 选段', async () => {
    const a = assets[current().asset]
    return [
      new Blob([losslessFile(clips, a, current().track)], { type: 'application/json' }),
      safe(a.name) + '-project.llc',
    ]
  })
  exportTask('OutHF', '打包原片与 HyperFrames 工程', async (data) => [
    await hyperPack(data),
    data.title + '-HyperFrames.zip',
  ])
  on('Still', () =>
    task('保存当前帧', async () => {
      const target = canvas()
      ;[target.width, target.height] = dimensions(aspect, 1920)
      const at = Math.min(frame, total() - 1)
      await composite(target, clips, assets, at)
      save(await png(target), project().title + '-' + at + '.png')
      notice('已保存第 ' + (at + 1) + ' 帧。')
    }),
  )
  on('Save', () =>
    task('正在打包工程与全部原素材', async () => {
      const data = project()
      save(await saveEditPack(data), data.title + '-Lenspath.zip')
      dirty = false
      notice('工程 ZIP 包含全部原素材，可通过「打开」继续剪辑。')
    }),
  )
  on('New', () => {
    if (canReplace()) replace({ title: '未命名剪辑', aspect: '16:9', clips: [], assets: Object.create(null) })
  })
  on('Open', () => $('PackInput').click())
  on('Demo', () => {
    if (canReplace()) openDemo()
  })
  on('Import', () => $('Files').click())
  on('Sub', () => $('Srt').click())
  on('Shots', importShots)
  on('Empty', () => $('Files').click())
  on('Exit', () => root.close())
  on('Legacy', () => {
    root.close()
    document.getElementById('openAnimatic').click()
  })
  for (const key of ['Bin', 'Props']) {
    const name = key.toLowerCase()
    on('Show' + key, () => drawer(app.dataset.drawer === name ? '' : name))
    on('Hide' + key, () => {
      drawer('')
      $('Show' + key).focus({ preventScroll: true })
    })
  }
  on('Play', play)
  on('Back', () => {
    seek(frame - 1)
    timeline.cursor(true)
  })
  on('Forward', () => {
    seek(frame + 1)
    timeline.cursor(true)
  })
  const monitor = root.querySelector('.edMonitor')
  function syncMax() {
    const full = document.fullscreenElement === monitor || app.classList.contains('edTheater')
    $('Max').innerHTML = ICONS[full ? 'minimize' : 'maximize']
    $('Max').title = full ? '退出全屏' : '全屏预览'
    $('Max').setAttribute('aria-label', $('Max').title)
  }
  document.addEventListener('fullscreenchange', syncMax)
  on('Max', async () => {
    if (app.classList.contains('edTheater')) app.classList.remove('edTheater')
    else if (document.fullscreenElement === monitor) await document.exitFullscreen()
    else {
      try {
        await monitor.requestFullscreen()
      } catch {
        // Some phone browsers only offer native fullscreen for video elements.
        app.classList.add('edTheater')
      }
    }
    syncMax()
  })
  on('Mute', () => {
    const resume = playing
    stop()
    muted = !muted
    $('Mute').innerHTML = ICONS[muted ? 'volume-off' : 'volume']
    $('Mute').setAttribute('aria-pressed', muted)
    notice(muted ? '预览已静音，导出保留声音。' : '已开启预览声音。')
    if (resume) play()
  })
  on('Split', split)
  on('Text', addTitle)
  on('Copy', () => {
    const c = current()
    if (c) run({ type: 'add', clip: { ...c, id: uid(), start: endOf(clips, c.track) } })
  })
  on('Delete', () => remove(false))
  on('Ripple', () => remove(true))
  on('Undo', () => history(undo, redo))
  on('Redo', () => history(redo, undo))
  root.querySelector('.edCuts').addEventListener('click', (e) => {
    if (e.target.closest('#edSplit,#edDelete,#edRipple,#edCopy')) drawer('')
  })
  $('Title').oninput = () => {
    dirty = true
    demo = false
  }
  $('Aspect').onchange = () => change(clips, selection, frame, $('Aspect').value)
  $('Magnet').setAttribute('aria-pressed', 'true')
  let drag
  screen.onpointerdown = (e) => {
    const c = current()
    if (!c || c.track[0] === 'A' || !liveAt(c, frame) || e.button !== 0) return
    stop()
    screen.setPointerCapture(e.pointerId)
    drag = { c, x: e.clientX, y: e.clientY }
  }
  screen.onpointermove = (e) => {
    if (!drag) return
    const { c, x, y } = drag
    drag.patch = {
      x: clamp(c.x + (e.clientX - x) / screen.clientWidth, 0, 1),
      y: clamp(c.y + (e.clientY - y) / screen.clientHeight, 0, 1),
    }
    paint(clips.map((o) => (o === c ? { ...c, ...drag.patch } : o)))
  }
  screen.onpointerup = () => {
    if (drag?.patch) run({ type: 'update', id: drag.c.id, patch: drag.patch })
    drag = null
  }
  screen.onlostpointercapture = () => {
    if (drag) {
      drag = null
      paint()
    }
  }
  root.onkeydown = (e) => {
    e.stopPropagation()
    if (output.open || busy || e.isComposing || e.target.closest('input,select,textarea')) return
    const key = e.key.toLowerCase(),
      mod = e.metaKey || e.ctrlKey
    if (mod && key === 'z') $(e.shiftKey ? 'Redo' : 'Undo').click()
    else if (mod && key === 'y') $('Redo').click()
    else if (mod && key === 's') $('Save').click()
    else if (e.altKey && ['arrowleft', 'arrowright'].includes(key) && current()) {
      const lane = clips.filter((c) => c.track === current().track).sort((a, b) => a.start - b.start)
      const target = lane[lane.indexOf(current()) + (key === 'arrowleft' ? -1 : 1)]
      if (target) run({ type: 'reorder', id: selection, target: target.id })
    } else if (mod || e.altKey) return
    else if (key === ' ' && !e.defaultPrevented) play()
    else if (key === 'arrowleft') $('Back').click()
    else if (key === 'arrowright') $('Forward').click()
    else if (key === 'i') $('MarkIn').click()
    else if (key === 'o') $('MarkOut').click()
    else if (key === 's') split()
    else if (key === 'delete' || key === 'backspace') remove(e.shiftKey)
    else return
    e.preventDefault()
  }
  root.oncancel = (e) => {
    if (busy) {
      e.preventDefault()
      $('Cancel').click()
    } else if (app.classList.contains('edTheater')) {
      e.preventDefault()
      $('Max').click()
    } else if (app.dataset.drawer) {
      e.preventDefault()
      drawer('')
    }
  }
  root.onclose = () => {
    stop()
    drawer('')
    app.classList.remove('edTheater')
    syncMax()
    context?.close()
    context = null
    api.close()
  }
  addEventListener('beforeunload', (e) => {
    if (dirty) {
      e.preventDefault()
      e.returnValue = true
    }
  })
  return () => {
    if (root.open) return
    api.pause()
    root.showModal()
    $('Play').focus()
    if (!initialized) {
      initialized = true
      refresh()
      openDemo()
    } else {
      refresh()
      notice('已恢复本页的剪辑。离开页面前请保存工程。')
    }
  }
}
