import { detachBlocking, actor, mark, clamp, pose } from './model.js'
import { actorPose } from './actors.js'

export function blockingPanel({ get, begin, refresh, edited, seekPhase, notify }) {
  const $ = (id) => document.getElementById(id)
  const press = (id, active) => $(id).setAttribute('aria-pressed', String(active))
  const map = $('map'),
    ctx = map.getContext('2d')
  let selected,
    end = false,
    scale = 36,
    relink = false
  const active = () => get().project.actors.find((a) => a.id === selected) ?? get().project.actors[0]
  const point = (x, z) => [320 + x * scale, 220 + z * scale]
  function selectTab(blocking) {
    $('cameraPanel').hidden = blocking
    $('actorPanel').hidden = !blocking
    press('shotTab', !blocking)
    press('blockTab', blocking)
    update()
  }
  $('blockTab').onclick = () => selectTab(true)
  $('shotTab').onclick = () => selectTab(false)
  function endpoint(isEnd) {
    end = isEnd
    seekPhase(+end)
    update()
  }
  $('from').onclick = () => endpoint(false)
  $('to').onclick = () => endpoint(true)
  $('actor').onchange = (e) => {
    selected = e.target.value
    endpoint(end)
  }
  function create(asset, name) {
    const p = get().project
    if (p.actors.length >= 4) return notify('最多 4 个角色，可以替换现有模型')
    begin()
    selected = ['a', 'b', 'c', 'd'].find((id) => !p.actors.some((a) => a.id === id))
    const next = actor(selected, name, asset)
    next.z = p.actors.length === 1 ? -1.4 : p.actors.length === 2 ? 1.6 : -2.8
    p.actors.push(next)
    refresh()
    selectTab(true)
    endpoint(false)
  }
  $('newActor').onclick = () =>
    create(
      get().project.actors.length % 2 ? 'partner' : 'explorer',
      '角色 ' + (get().project.actors.length + 1),
    )
  $('visible').onclick = () => {
    begin()
    const a = active()
    a.visible = !a.visible
    if (!a.visible) for (const s of get().project.shots) if (s.focus === a.id) delete s.focus
    refresh()
  }
  $('dropActor').onclick = () => {
    const p = get().project
    if (p.actors.length < 2) return
    begin()
    const id = active().id
    p.actors = p.actors.filter((a) => a.id !== id)
    for (const s of p.shots) {
      if (s.focus === id) delete s.focus
      if (s.blocking) s.blocking = s.blocking.filter((b) => b.id !== id)
    }
    refresh()
    notify('已从全部镜头移除，可撤销')
  }
  $('hold').onclick = () => {
    begin()
    detachBlocking(get().shot, get().project.actors)
    const b = mark(get().shot, active())
    Object.assign(b, { toX: b.x, toZ: b.z, toYaw: b.yaw })
    endpoint(false)
    edited()
  }
  $('follow').onclick = () => {
    begin()
    const { shot } = get()
    const a = active()
    if (shot.focus === a.id) delete shot.focus
    else {
      mark(shot, a)
      shot.focus = a.id
    }
    edited()
  }
  $('carry').onclick = () => {
    const { index, project, shot } = get()
    if (!index) return
    begin()
    detachBlocking(shot, project.actors)
    for (const a of project.actors) {
      const pos = actorPose(a, project.shots[index - 1], 1)
      const old = shot.blocking?.find((b) => b.id === a.id)
      const b = mark(shot, a)
      if (!old) Object.assign(b, { toX: pos.x, toZ: pos.z, toYaw: pos.yaw })
      Object.assign(b, pos)
    }
    endpoint(false)
    edited()
  }
  $('mapZoom').onclick = () => {
    scale = scale === 36 ? 18 : 36
    $('mapZoom').textContent = scale === 36 ? '缩小' : '放大'
    draw()
  }
  const inputs = {}
  for (const [field, label, min, max, step, unit] of [
    ['x', '横向 X', -10, 10, 0.1, 'm'],
    ['z', '纵深 Z', -10, 10, 0.1, 'm'],
    ['yaw', '朝向', -180, 180, 1, '°'],
    ['height', '高度', 0.2, 8, 0.05, 'm'],
  ]) {
    const row = document.createElement('div')
    row.className = 'parameter'
    row.innerHTML =
      '<label for="actor-' +
      field +
      '">' +
      label +
      '</label><input id="actor-' +
      field +
      '"><div class="number"><input aria-label="' +
      label +
      '数值"><span>' +
      unit +
      '</span></div>'
    $('coords').append(row)
    const [range, box] = row.querySelectorAll('input')
    inputs[field] = [range, box]
    Object.assign(range, { type: 'range', min, max, step })
    Object.assign(box, { type: 'number', min, max, step })
    function set(el) {
      if (!el.value) return update()
      begin('actor' + get().index + active().id + field + end)
      const value = clamp(+el.value, min, max)
      if (field === 'height') {
        active().height = value
        refresh()
      } else {
        change(field, value)
        seekPhase(+end)
        edited()
      }
    }
    range.oninput = () => set(range)
    box.onchange = () => set(box)
  }
  function change(field, v) {
    detachBlocking(get().shot, get().project.actors)
    const b = mark(get().shot, active())
    const dest = { x: 'toX', z: 'toZ', yaw: 'toYaw' }[field]
    if (!end && b[dest] === b[field]) b[dest] = v
    b[end ? dest : field] = v
  }
  function update() {
    const { shot, index, project, stage } = get()
    const missing = stage ? project.actors.filter((a) => !stage.hasAsset(a.asset)) : []
    $('assetsNotice').hidden = !missing.length
    $('assetsNotice').textContent =
      '缺少 ' + missing.map((a) => a.name).join('、') + ' 的模型。打开完整 ZIP 或在走位中替换模型。'
    $('loadModel').disabled = !stage
    if ($('actorPanel').hidden) return
    const a = active()
    selected = a.id
    $('actor').replaceChildren(
      ...project.actors.map((a) => new Option(a.name + (a.visible ? '' : ' · 隐藏'), a.id)),
    )
    $('actor').value = selected
    $('visible').textContent = a.visible ? '隐藏' : '显示'
    $('newActor').disabled = project.actors.length >= 4
    $('dropActor').disabled = project.actors.length < 2
    $('follow').disabled = !a.visible
    $('carry').disabled = !index
    press('from', !end)
    press('to', end)
    press('follow', shot.focus === selected)
    $('follow').textContent = shot.focus === selected ? '已跟随' : '跟随'
    const values = { ...actorPose(a, shot, +end), height: a.height }
    for (const [field, [range, box]] of Object.entries(inputs)) {
      range.value = box.value = +values[field].toFixed(2)
      range.style.setProperty('--pos', (100 * (range.value - range.min)) / (range.max - range.min) + '%')
    }
    draw()
  }
  function draw() {
    if ($('actorPanel').hidden) return
    const { project, shot, phase } = get()
    const c = ctx
    c.fillStyle = '#111318'
    c.fillRect(0, 0, 640, 440)
    function line(x, y, x2, y2, color, w = 1) {
      c.beginPath()
      c.moveTo(x, y)
      c.lineTo(x2, y2)
      c.lineWidth = w
      c.strokeStyle = color
      c.stroke()
    }
    for (let i = -18; i <= 18; i++) {
      const [x, z] = point(i, i)
      const color = i ? '#282c32' : '#485361'
      line(x, 0, x, 440, color)
      line(0, z, 640, z, color)
    }
    const { eye, target, fov, ratio } = pose(shot, phase, project.aspect)
    const [x, y] = point(eye[0], eye[2]),
      [tx, ty] = point(target[0], target[2])
    const half = Math.atan(Math.tan((fov * Math.PI) / 360) * ratio),
      angle = Math.atan2(ty - y, tx - x)
    c.fillStyle = '#71c1ff19'
    c.beginPath()
    c.moveTo(x, y)
    c.arc(x, y, Math.hypot(x - tx, y - ty) + scale * 2, angle - half, angle + half)
    c.closePath()
    c.fill()
    line(x, y, tx, ty, '#619fc5', 2)
    c.fillStyle = '#80ccff'
    c.fillRect(x - 9, y - 9, 18, 18)
    for (const a of project.actors) {
      const start = actorPose(a, shot, 0),
        finish = actorPose(a, shot, 1),
        pos = actorPose(a, shot, phase)
      const col = !a.visible ? '#919398' : a.id === selected ? '#c3fa65' : '#ffd69c'
      const [sx, sz] = point(start.x, start.z),
        [ex, ez] = point(finish.x, finish.z)
      const [ax, az] = point(pos.x, pos.z)
      const [u, v] = end ? [ex, ez] : [sx, sz]
      c.lineWidth = 2
      c.setLineDash([6, 5])
      line(sx, sz, ex, ez, col, 2)
      c.setLineDash([])
      c.beginPath()
      c.arc(u, v, 18, 0, Math.PI * 2)
      c.strokeStyle = col
      c.stroke()
      c.fillStyle = col
      c.beginPath()
      c.arc(ax, az, 12, 0, Math.PI * 2)
      c.fill()
      c.font = 'bold 21px sans-serif'
      c.textAlign = 'center'
      c.fillText(a.name, clamp(u, 60, 580), clamp(v - 29, 25, 431), 132)
      const dir = (pos.yaw * Math.PI) / 180
      line(ax, az, ax - 27 * Math.sin(dir), az - 27 * Math.cos(dir), col, 5)
    }
    c.textAlign = 'left'
    c.font = '19px monospace'
    c.fillStyle = '#86cfff'
    c.fillText('■ CAM', 15, 423)
  }
  let moving = null
  map.onpointerdown = (e) => {
    const rect = map.getBoundingClientRect()
    const x = ((e.clientX - rect.left) * 640) / rect.width,
      z = ((e.clientY - rect.top) * 440) / rect.height
    const choices = get()
      .project.actors.map((a) => {
        const p = actorPose(a, get().shot, +end)
        const [ax, az] = point(p.x, p.z)
        return { id: a.id, d: Math.hypot(ax - x, az - z) }
      })
      .sort((a, b) => a.d - b.d)
    if (choices[0].d > 40) return
    selected = choices[0].id
    endpoint(end)
    moving = { id: e.pointerId, started: false }
    map.setPointerCapture(e.pointerId)
  }
  map.onlostpointercapture = () => {
    moving = null
  }
  map.onpointermove = (e) => {
    if (moving?.id !== e.pointerId) return
    if (!moving.started) {
      begin()
      moving.started = true
    }
    const r = map.getBoundingClientRect()
    change('x', clamp(+((((e.clientX - r.left) * 640) / r.width - 320) / scale).toFixed(1), -10, 10))
    change('z', clamp(+((((e.clientY - r.top) * 440) / r.height - 220) / scale).toFixed(1), -10, 10))
    edited()
  }
  async function load(file, replace = false) {
    const { stage, project } = get()
    if (!file || !stage) return
    const original = active()
    if (!replace && project.actors.length >= 4) return notify('至多 4 个角色，请使用替换模型')
    try {
      const { id, name } = await stage.importGLB(file)
      if (get().project !== project || !project.actors.includes(original))
        return notify('工程已变化，请重新导入')
      if (replace) {
        begin()
        original.asset = id
        original.visible = true
        refresh()
      } else create(id, name.slice(0, 20))
      notify('模型已导入。请保存完整 ZIP 保留模型。')
    } catch (e) {
      notify(e.message || '无法载入此模型')
    }
  }
  $('loadModel').onclick = () => {
    relink = false
    $('glb').click()
  }
  $('relink').onclick = () => {
    relink = true
    $('glb').click()
  }
  $('glb').onchange = (e) => {
    load(e.target.files[0], relink)
    e.target.value = ''
  }
  $('matte').ondragover = (e) => e.preventDefault()
  $('matte').ondrop = (e) => {
    e.preventDefault()
    load(e.dataTransfer.files[0])
  }
  return { draw, update }
}
