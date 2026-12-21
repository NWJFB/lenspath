import { aspects, clamp, two } from './model.js'
import { save } from './export.js'
import { zipSync, strToU8 } from 'fflate'

const $ = (id) => document.getElementById('vf' + id)
const ratios = { ...aspects, '4:5': 0.8 }
const reset = () => ({ lens: 24, aspect: '16:9', x: 0.5, y: 0.5 })
const shots = []
let imported = null
// Source rectangle for a digital crop. Never sample beyond a source edge.
export function cropFor(w, h, { lens, aspect, x, y }) {
  const ratio = ratios[aspect],
    width = (Math.min(w, h * ratio) * 24) / lens,
    height = width / ratio
  return {
    left: clamp(w * x - width / 2, 0, w - width),
    top: clamp(h * y - height / 2, 0, h - height),
    width,
    height,
  }
}
function canvas(w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}
function fit(w, h, r) {
  const cw = Math.min(w, h * r)
  return [Math.round(cw), Math.round(cw / r)]
}
function contact() {
  const cols = Math.min(shots.length, 3),
    rows = Math.ceil(shots.length / cols)
  const c = canvas(60 + cols * 700, 165 + rows * 468),
    ctx = c.getContext('2d')
  ctx.fillStyle = '#121214'
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.fillStyle = '#fff'
  ctx.font = 'bold 45px Arial'
  ctx.fillText('Lenspath', 50, 87)
  ctx.textAlign = 'right'
  ctx.fillStyle = '#aaa'
  ctx.font = '26px Arial'
  ctx.fillText('取景分镜表   /   ' + shots.length + ' 镜', c.width - 50, 85)
  ctx.textAlign = 'left'
  shots.forEach(({ pic, caption }, i) => {
    const x = 50 + (i % cols) * 700,
      y = 135 + Math.floor(i / cols) * 468
    const [w, h] = fit(660, 380, pic.width / pic.height)
    ctx.fillStyle = '#050505'
    ctx.fillRect(x, y, 660, 380)
    ctx.drawImage(pic, x + (660 - w) / 2, y + (380 - h) / 2, w, h)
    ctx.fillStyle = '#eee'
    ctx.font = '25px Arial'
    ctx.fillText(two(i + 1) + '    ' + caption, x, y + 422, 655)
  })
  return c
}
const jpg = (c) =>
  new Promise((resolve, reject) =>
    c.toBlob((blob) => (blob ? resolve(blob) : reject(Error('图像编码失败'))), 'image/jpeg', 0.945),
  )
export function openFinder(plates, start, initial) {
  if (document.getElementById('vfPanel')) return
  const d = document.createElement('dialog')
  d.id = 'vfPanel'
  d.setAttribute('aria-label', '导演取景器')
  d.innerHTML = `<div class="vfTop"><strong>导演取景器</strong><span id="vfNote" role="status">拖动画面调整构图，或使用方向键</span><button id="vfClose" aria-label="关闭取景器">${ICONS.x}</button></div>
 <div class="vfBody"><div class="vfFrame"><canvas id="vfPreview" tabindex="0" aria-label="取景画面，方向键移动"></canvas></div>
 <div class="vfPanel">
   <div class="vfRow"><span>参考图</span><button id="vfUpload">${ICONS.photo} 导入图片</button><input type="file" id="vfFile" accept="image/jpeg,image/webp,image/png" hidden></div>
   <div class="vfGroup" id="vfSources"></div>
   <div class="vfRow"><span>画幅</span><button id="vfGrid" aria-pressed="true">${ICONS['grid-3x3']} 三分线</button></div>
   <div class="vfGroup" id="vfRatio">${Object.keys(ratios)
     .map((a) => '<button>' + a + '</button>')
     .join('')}</div>
   <div class="vfRow"><span>模拟焦距</span><output id="vfMm"></output></div>
   <input type="range" aria-label="模拟焦距" min="24" max="120" value="24" id="vfZoom">
   <div class="vfGroup" id="vfLens">${[24, 35, 50, 85, 120].map((l) => '<button>' + l + '</button>').join('')}</div>
   <p>按 24 mm 底图模拟裁切，透视不变。试拍结果仅在本页暂存，最多 12 镜。</p>
   <div class="vfGroup"><button id="vfReset">复位</button><button id="vfSingle">存单帧</button><button id="vfSnap" class="primary">${ICONS.camera} 拍一镜</button></div>
 </div></div>
 <div class="vfRail"><div id="vfStrip"></div><div class="vfExport"><button id="vfBoard">分镜表 JPG</button><button id="vfPack">下载镜头包</button></div></div>`
  document.body.append(d)
  const view = $('Preview'),
    ctx = view.getContext('2d'),
    msg = (v) => ($('Note').textContent = v)
  let grid = true,
    state = reset(),
    im,
    src,
    drag,
    rev = 0
  function render() {
    const { aspect, lens } = state
    $('Zoom').value = lens
    $('Mm').textContent = lens + ' mm'
    for (const b of $('Lens').children) b.setAttribute('aria-pressed', +b.textContent === lens)
    for (const b of $('Ratio').children) b.setAttribute('aria-pressed', b.textContent === aspect)
    if (!im) return
    const [w, h] = fit(1920, 1920, ratios[aspect])
    if (view.width !== w || view.height !== h) {
      view.width = w
      view.height = h
    }
    const rect = cropFor(im.width, im.height, state)
    state.x = (rect.left + rect.width / 2) / im.width
    state.y = (rect.top + rect.height / 2) / im.height
    ctx.fillStyle = '#111'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(im, rect.left, rect.top, rect.width, rect.height, 0, 0, w, h)
    view.classList.toggle('hasGrid', grid)
    if (grid) {
      ctx.beginPath()
      for (const v of [1 / 3, 2 / 3]) {
        ctx.moveTo(v * w, 0)
        ctx.lineTo(v * w, h)
        ctx.moveTo(0, v * h)
        ctx.lineTo(w, v * h)
      }
      ctx.lineWidth = 2
      ctx.strokeStyle = '#ffffff77'
      ctx.stroke()
    }
  }
  async function select(item, framing) {
    const v = ++rev,
      next = new Image()
    next.src = item.src
    try {
      await next.decode()
    } catch {
      if (v === rev) msg('图片无法解码，请选择其他文件')
      return
    }
    if (v !== rev || !d.open) return
    src = item
    im = next
    state = { ...reset(), aspect: state.aspect, ...framing }
    render()
    for (const b of $('Sources').children) b.setAttribute('aria-pressed', b.title === src.name)
    msg(item.name + ' · 拖动画面或用方向键构图')
  }
  function sources() {
    $('Sources').replaceChildren()
    for (const item of [...plates, ...(imported ? [imported] : [])]) {
      const button = document.createElement('button'),
        thumb = new Image()
      thumb.src = item.src
      thumb.alt = item.name
      button.title = item.name
      button.append(thumb)
      button.onclick = () => select(item)
      $('Sources').append(button)
    }
  }
  $('Upload').onclick = () => $('File').click()
  $('File').onchange = async (e) => {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    if (file.size > 24 * 1024 * 1024 || !['image/png', 'image/webp', 'image/jpeg'].includes(file.type))
      return msg('请选择 24 MB 以内的 PNG、WebP 或 JPEG')
    const url = URL.createObjectURL(file)
    const test = new Image()
    test.src = url
    try {
      await test.decode()
      if (!d.open || test.width * test.height > 44000000) throw Error()
      if (imported) URL.revokeObjectURL(imported.src)
      imported = { src: url, name: '本机图片' }
      sources()
      select(imported)
    } catch {
      URL.revokeObjectURL(url)
      if (d.open) msg('图片过大或损坏，请换一张图片')
    }
  }
  function cleanFrame() {
    const original = grid
    grid = false
    render()
    const c = canvas(view.width, view.height)
    c.getContext('2d').drawImage(view, 0, 0)
    grid = original
    render()
    return c
  }
  function strip() {
    const row = $('Strip')
    row.replaceChildren()
    $('Board').disabled = $('Pack').disabled = !shots.length
    $('Snap').disabled = shots.length >= 12
    if (!shots.length) row.textContent = '拍下第一镜，开始排列分镜。'
    shots.forEach(({ pic, caption }, i) => {
      const box = document.createElement('div'),
        badge = document.createElement('small'),
        del = document.createElement('button')
      badge.textContent = two(i + 1)
      box.title = caption
      del.textContent = '×'
      del.setAttribute('aria-label', '移除第 ' + (i + 1) + ' 镜')
      del.onclick = () => {
        shots.splice(i, 1)
        strip()
        msg('已移除第 ' + (i + 1) + ' 镜')
      }
      box.append(pic, badge, del)
      row.append(box)
    })
    row.scrollLeft = row.scrollWidth
  }
  $('Snap').onclick = () => {
    if (!im || shots.length >= 12) return
    shots.push({
      pic: cleanFrame(),
      caption: src.name + '   /   ' + state.aspect + '   /   ' + state.lens + ' mm',
      ...state,
    })
    strip()
    msg('已拍 ' + shots.length + ' / 12 镜 · 导出不含辅助线')
  }
  $('Board').onclick = async () => save(await jpg(contact()), 'Lenspath-分镜表.jpg')
  $('Single').onclick = async () => {
    if (im) save(await jpg(cleanFrame()), 'Lenspath-' + state.lens + 'mm.jpg')
  }
  $('Pack').onclick = async () => {
    const frames = [...shots],
      sheet = contact()
    $('Pack').disabled = true
    try {
      const files = { 'board.jpg': new Uint8Array(await (await jpg(sheet)).arrayBuffer()) }
      const lines = ['# Lenspath 取景记录', '', '模拟焦距以 24 mm 为起点，仅数字裁切。', '']
      for (const [i, { pic, caption, x, y }] of frames.entries()) {
        const name = two(i + 1) + '.jpg'
        files[name] = new Uint8Array(await (await jpg(pic)).arrayBuffer())
        lines.push(
          '## ' + two(i + 1) + '  ' + caption,
          '',
          '中心坐标（从左上起） ' + Math.round(x * 100) + '% / ' + Math.round(y * 100) + '%',
          '',
          '![](' + name + ')',
          '',
        )
      }
      files['shots.md'] = strToU8(lines.join('\n'))
      save(new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' }), 'Lenspath-取景镜头包.zip')
    } catch {
      if (d.open) msg('打包失败，请尝试分批导出')
    } finally {
      if (d.open) $('Pack').disabled = !shots.length
    }
  }
  view.onpointerdown = (e) => {
    if (!im) return
    const { width, height } = cropFor(im.width, im.height, state)
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      cx: state.x,
      cy: state.y,
      sx: width / im.width / view.clientWidth,
      sy: height / im.height / view.clientHeight,
    }
    view.setPointerCapture(e.pointerId)
  }
  view.onpointermove = (e) => {
    if (!drag || drag.id !== e.pointerId) return
    state.x = drag.cx + (drag.x - e.clientX) * drag.sx
    state.y = drag.cy + (drag.y - e.clientY) * drag.sy
    render()
  }
  view.onlostpointercapture = () => {
    drag = null
  }
  view.onkeydown = (e) => {
    const dir = { ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowRight: [1, 0], ArrowDown: [0, 1] }[e.key]
    if (dir) {
      e.preventDefault()
      state.x += dir[0] * 0.02
      state.y += dir[1] * 0.02
      render()
    }
  }
  for (const b of $('Ratio').children)
    b.onclick = () => {
      state.aspect = b.textContent
      render()
    }
  for (const b of $('Lens').children)
    b.onclick = () => {
      state.lens = +b.textContent
      render()
    }
  $('Zoom').oninput = (e) => {
    state.lens = +e.target.value
    render()
  }
  $('Grid').onclick = () => {
    grid = !grid
    $('Grid').setAttribute('aria-pressed', grid)
    render()
  }
  $('Reset').onclick = () => {
    state = reset()
    render()
  }
  $('Close').onclick = () => d.close()
  d.onclose = () => {
    rev++
    d.remove()
  }
  d.showModal()
  sources()
  strip()
  select(plates[start], initial)
}
