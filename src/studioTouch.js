import { clamp } from './model.js'

// Keep one set of form controls in the DOM. The wrapper uses display:contents
// on desktop, so resizing never destroys a draft, the map or the timeline.
export function setupStudioTouch() {
  const main = document.querySelector('body > main')
  const tray = document.createElement('div')
  tray.id = 'studioTray'
  tray.append(main.querySelector('.board'), main.querySelector('aside'))
  const dock = document.createElement('nav')
  dock.id = 'studioDock'
  dock.setAttribute('aria-label', '工作台分区')
  const options = [
    ['board', '分镜', 'movie'],
    ['camera', '镜头', 'camera'],
    ['actors', '走位', 'route'],
    ['edit', '剪辑', 'scissors'],
  ]
  for (const [id, label, glyph] of options) {
    const button = document.createElement('button')
    button.dataset.pane = id
    button.innerHTML = ICONS[glyph]
    button.append(label)
    if (id !== 'edit') button.setAttribute('aria-controls', tray.id)
    else button.setAttribute('aria-haspopup', 'dialog')
    dock.append(button)
  }
  main.append(tray, dock)
  const $ = (id) => document.getElementById(id)
  const setPane = (pane) => {
    main.dataset.pane = pane
    for (const button of dock.querySelectorAll('[aria-controls]')) {
      button.setAttribute('aria-pressed', String(pane === button.dataset.pane))
    }
    tray.scrollTop = 0
    if (pane === 'board') {
      const selected = tray.querySelector('#strip .selected')
      if (selected && dock.offsetWidth) selected.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
  }
  dock.onclick = (event) => {
    const pane = event.target.closest('button')?.dataset.pane
    if (!pane) return
    if (pane === 'edit') return $('openEdit').click()
    setPane(pane)
    if (pane !== 'board') $(pane === 'camera' ? 'shotTab' : 'blockTab').click()
  }
  // Respect panel changes made by desktop controls or an imported project.
  $('blockTab').addEventListener('click', () => setPane('actors'))
  $('shotTab').addEventListener('click', () => {
    if (main.dataset.pane !== 'board') setPane('camera')
  })
  // Keep the active field (and its submit action, when there is room)
  // visible when the virtual keyboard or a rotation resizes the inspector.
  new ResizeObserver(() => {
    const input = document.activeElement
    if (!tray.clientHeight || !tray.contains(input) || !input.matches('input:not([type=range]), textarea'))
      return
    const group = input.closest('.compose')
    const focus = group && group.offsetHeight + 16 < tray.clientHeight ? group : input
    const field = focus.getBoundingClientRect()
    const bounds = tray.getBoundingClientRect()
    if (field.bottom > bounds.bottom - 8) tray.scrollTop += field.bottom - bounds.bottom + 8
    else if (field.top < bounds.top + 8) tray.scrollTop -= bounds.top - field.top + 8
  }).observe(tray)
  setPane('board')
}

// One drag or pinch produces one undo entry, even when the fingers lift
// separately. An unfinished pinch must not fall through to a one-finger orbit.
export function bindViewGestures(canvas, { pause, camera, begin, editableCamera, edited }) {
  const pointers = new Map()
  let drag
  const span = () => {
    const [a, b] = pointers.values()
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
  }
  canvas.onpointerdown = (event) => {
    if (event.button !== 0 || pointers.size >= 2) return
    if (pointers.size && (event.pointerType !== 'touch' || !drag || drag.type !== 'touch')) return
    pointers.set(event.pointerId, event)
    canvas.setPointerCapture(event.pointerId)
    if (pointers.size === 2) {
      drag.span = Math.max(8, span())
      drag.distance = camera().distance
      return
    }
    pause()
    const pose = camera()
    drag = {
      type: event.pointerType,
      x: event.clientX,
      y: event.clientY,
      a: pose.azimuth,
      h: pose.elevation,
      started: false,
    }
  }
  canvas.onpointermove = (event) => {
    if (!drag || !pointers.has(event.pointerId)) return
    pointers.set(event.pointerId, event)
    const x = event.clientX - drag.x
    const y = event.clientY - drag.y
    const delta = drag.span ? Math.abs(span() - drag.span) : Math.hypot(x, y)
    if (!drag.started) {
      if (delta < 3) return
      begin()
      drag.target = editableCamera()
      drag.started = true
    }
    if (!drag.target) return
    if (drag.span) {
      const distance = (drag.distance * drag.span) / Math.max(8, span())
      drag.target.distance = clamp(Math.round(distance * 10) / 10, 1.5, 24)
    } else {
      drag.target.azimuth =
        ((((Math.round(drag.a - (x * 240) / canvas.clientWidth) + 540) % 360) + 360) % 360) - 180
      drag.target.elevation = clamp(Math.round(drag.h + (y * 100) / canvas.clientHeight), -10, 65)
    }
    edited()
  }
  canvas.onlostpointercapture = (event) => {
    if (pointers.delete(event.pointerId)) drag = null
  }
  canvas.setAttribute('aria-label', '3D 预览，单指拖动旋转，双指捏合或滚轮调整距离')
}
