import { editLength, snapEdit } from './editModel.js'
import { frameTime, clamp } from './model.js'
import { waveform } from './editView.js'
import { rulerSteps, snapDistance, zoomScale } from './editRuler.js'

export const rows = [
  ['T1', '字幕'],
  ['V2', '叠画'],
  ['V1', '主画面'],
  ['A1', '原声'],
  ['A2', '配乐'],
]
const laneName = (t) => (t[0] === 'V' ? 'video' : t[0] === 'A' ? 'sound' : 'type')
const make = (parent, kind, cls, txt) => {
  const node = document.createElement(kind)
  node.className = cls
  if (txt !== undefined) node.textContent = txt
  parent.append(node)
  return node
}
export function mountTimeline(root, { get, select, seek, run, put, stop, notice }) {
  const $ = (id) => root.querySelector('#ed' + id)
  const scroll = $('Scroll'),
    ruler = $('Ruler'),
    area = $('Tracks'),
    needle = $('Needle')
  let px = 2,
    drag,
    magnet = true,
    zoom = 0,
    length = 1
  const lanes = {}
  for (const [track, name] of rows) {
    const row = make(area, 'div', 'edLane ' + laneName(track))
    row.dataset.track = track
    const label = make(row, 'div', 'edLabel')
    make(label, 'b', '', track)
    make(label, 'span', '', name)
    row.ondragover = (e) => {
      if (e.dataTransfer.types.includes('application/x-lenspath')) {
        e.preventDefault()
        row.classList.add('drop')
      }
    }
    row.ondragleave = () => row.classList.remove('drop')
    row.ondrop = (e) => {
      row.classList.remove('drop')
      const id = e.dataTransfer.getData('application/x-lenspath')
      if (!id) return
      e.preventDefault()
      e.stopPropagation()
      put(id, track, rounded('', at(e), false))
    }
    lanes[track] = make(row, 'div', 'edSegments')
  }
  const gutter = () => ruler.offsetLeft
  const at = (e) => Math.max(0, Math.round((e.clientX - ruler.getBoundingClientRect().left) / px))
  const rounded = (id, n, include = true) =>
    magnet ? snapEdit(get().clips, id, n, snapDistance(px), include ? get().frame : -9999) : n
  function cursor(follow = false) {
    const { frame, selection } = get()
    needle.style.left = gutter() + frame * px + 'px'
    $('Time').textContent = frameTime(frame / 24)
    $('End').textContent = frameTime(length / 24)
    if (follow) {
      const x = frame * px - scroll.scrollLeft
      if (x > scroll.clientWidth - gutter() - 3 || x < 0) scroll.scrollLeft = Math.max(0, frame * px - 40)
    }
    for (const el of area.querySelectorAll('.edClip'))
      el.classList.toggle('chosen', el.dataset.id === selection)
  }
  function draw() {
    const { clips, assets } = get()
    length = editLength(clips)
    const width = Math.max(180, scroll.clientWidth - gutter() - 34)
    px = zoomScale(width / Math.max(length, 24 * 6), zoom)
    const max = Math.max(width, length * px + 32)
    $('Board').style.width = gutter() + max + 'px'
    const { tick, label } = rulerSteps(px)
    ruler.replaceChildren()
    for (let f = 0; f * px < max; f += tick) {
      const el = make(ruler, 'span', f % label ? '' : 'major', f % label ? '' : frameTime(f / 24))
      el.style.left = f * px + 'px'
    }
    for (const container of Object.values(lanes)) container.replaceChildren()
    for (const c of clips) {
      const a = assets[c.asset],
        w = c.frames * px
      const el = make(lanes[c.track], 'button', 'edClip')
      el.dataset.id = c.id
      el.style.left = c.start * px + 'px'
      el.style.width = Math.max(2, w - 1) + 'px'
      const name = c.text || c.name || a?.name || '字幕'
      el.title = c.track + ' · ' + name + ' · ' + frameTime(c.frames / 24)
      el.setAttribute('aria-label', el.title)
      if (a?.poster && c.track[0] === 'V') {
        const bg = make(el, 'div', 'edTiles')
        if (a.tiles?.length) {
          const count = Math.min(24, Math.max(1, Math.round(w / 72)))
          for (let i = 0; i < count; i++) {
            const pos = c.offset + ((i + 0.5) / count) * c.frames * c.speed
            const t = make(bg, 'img', '')
            t.alt = ''
            t.draggable = false
            t.src = a.tiles[Math.min(a.tiles.length - 1, Math.floor((pos / a.frames) * a.tiles.length))]
          }
        } else bg.style.backgroundImage = 'url("' + a.poster + '")'
      }
      if (a?.audio && c.track[0] === 'A') {
        const wave = make(el, 'canvas', 'edWave')
        wave.width = clamp(Math.round(w), 2, 2048)
        wave.height = 48
        waveform(wave, a.audio, c.offset, c.offset + c.frames * c.speed)
      }
      make(el, 'span', 'edClipName', (c.speed !== 1 ? c.speed + '×  ' : '') + name)
      for (const edge of ['left', 'right']) {
        const h = make(el, 'i', 'edGrip')
        h.dataset.edge = edge
      }
      el.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          select(c.id)
          seek(c.start)
        }
      }
    }
    cursor()
  }
  const zoomTo = (n) => {
    const f = get().frame
    const fixed = f * px - scroll.scrollLeft
    zoom = clamp(n, 0, 100)
    $('Zoom').value = zoom
    draw()
    scroll.scrollLeft = zoom ? f * px - clamp(fixed, 0, scroll.clientWidth - gutter()) : 0
    cursor(true)
  }
  $('Zoom').oninput = (e) => zoomTo(+e.target.value)
  $('ZoomIn').onclick = () => zoomTo(zoom + 10)
  $('ZoomOut').onclick = () => zoomTo(zoom - 10)
  $('Fit').onclick = () => zoomTo(0)
  $('Magnet').onclick = () => {
    magnet = !magnet
    $('Magnet').setAttribute('aria-pressed', magnet)
    notice(magnet ? '吸附开启 · 拖动时按住 Shift 暂时关闭' : '吸附已关闭')
  }
  scroll.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      zoomTo(zoom - Math.sign(e.deltaY) * 5)
    },
    { passive: false },
  )
  const pointer = $('Board')
  pointer.onpointerdown = (e) => {
    if (e.button !== 0 || e.target.closest('.edLabel') || drag) return
    stop()
    const btn = e.target.closest('.edClip')
    const c = btn && get().clips.find((c) => c.id === btn.dataset.id)
    if (c) select(c.id)
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, btn, c, edge: e.target.dataset.edge, at: at(e) }
    pointer.setPointerCapture(e.pointerId)
    if (!c) seek(at(e))
    cursor()
  }
  pointer.onpointermove = (e) => {
    if (!drag || e.pointerId !== drag.id) return
    const { btn, c, edge } = drag
    if (!c) {
      seek(at(e))
      return
    }
    if (!drag.op && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 3) return
    const df = Math.round((e.clientX - drag.x) / px)
    const end = c.start + c.frames
    const snap = (n) => (e.shiftKey ? n : rounded(c.id, n))
    let start = c.start,
      last = end
    if (edge) {
      if (edge === 'left') start = clamp(snap(c.start + df), 0, end - 1)
      else last = Math.max(c.start + 1, snap(end + df))
      drag.op = { type: 'trim', id: c.id, edge, at: edge === 'left' ? start : last }
    } else {
      const left = snap(c.start + df),
        right = snap(end + df)
      start = Math.max(0, left !== c.start + df ? left : right - c.frames)
      last = start + c.frames
      const target =
        Object.keys(lanes).find((k) => {
          const box = lanes[k].getBoundingClientRect()
          return e.clientY >= box.top && e.clientY < box.bottom && k[0] === c.track[0]
        }) || c.track
      drag.op = { type: 'move', id: c.id, start, track: target }
      const neighbor =
        target === c.track &&
        get().clips.find(
          (other) =>
            other.id !== c.id &&
            other.track === target &&
            at(e) >= other.start &&
            at(e) < other.start + other.frames,
        )
      if (neighbor && start < neighbor.start + neighbor.frames && last > neighbor.start) {
        drag.op = { type: 'reorder', id: c.id, target: neighbor.id }
      }
      for (const el of area.querySelectorAll('.edClip'))
        el.classList.toggle('insertHere', el.dataset.id === drag.op.target)
      btn.style.transform =
        'translateY(' +
        (lanes[target].getBoundingClientRect().top - lanes[c.track].getBoundingClientRect().top) +
        'px)'
    }
    btn.classList.add('moving')
    btn.style.left = start * px + 'px'
    btn.style.width = (last - start) * px + 'px'
    notice(
      drag.op.type === 'reorder'
        ? '松开鼠标换序，其他轨道保持原位。'
        : frameTime(start / 24) + '  –  ' + frameTime(last / 24) + '   ·   ' + (last - start) + ' 帧',
    )
  }
  pointer.onpointerup = (e) => {
    if (!drag || e.pointerId !== drag.id) return
    const { c, op, at: pos } = drag
    drag = null
    if (op) {
      run(op)
      draw()
    } else if (c) seek(clamp(pos, c.start, c.start + c.frames - 1))
  }
  pointer.onlostpointercapture = () => {
    if (drag) {
      drag = null
      draw()
    }
  }
  const observer = new ResizeObserver(() => {
    if (!drag && scroll.clientWidth) draw()
  })
  observer.observe(scroll)
  return { draw, cursor, reset: () => zoomTo(0), destroy: () => observer.disconnect() }
}
