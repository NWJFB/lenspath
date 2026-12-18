import Cropper from 'cropperjs'
import { zipSync, strToU8 } from 'fflate'
import { scenePicture, workspace } from './suite.js'
import { aspects, clamp, frameTime } from './model.js'
import { renderVideo } from './video.js'
import { save } from './export.js'
import { paths, speeds, presetBoxes, frameBox, samplePhoto, photoPrompt } from './photopath.js'

const options = (items) =>
  Object.entries(items)
    .map(([k, v]) => '<option value="' + k + '">' + v + '</option>')
    .join('')
const pictures = { rain: '雨夜来信', tide: '鲸与星海', villa: '海岸客厅', desert: '荒星来信' }
const fps = 24
const png = (canvas) =>
  new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob.arrayBuffer()) : reject(Error('静帧编码失败'))), 'image/png')
  })
function draw(canvas, image, crop, ratio, extent) {
  const w = Math.round(extent * Math.min(1, ratio)),
    h = Math.round(extent / Math.max(1, ratio))
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
  const ctx = canvas.getContext('2d', { alpha: false })
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, w, h)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, 0, w, h)
  return canvas
}
export function setupPhotoMove({ pause, close, get }) {
  return () => {
    if (document.getElementById('pmDialog')) return
    pause()
    const { dialog, body, foot, note } = workspace('照片运镜', '静态图取景 · 24 fps', close)
    dialog.id = 'pmDialog'
    const $ = (key) => dialog.querySelector('#pm' + key)
    const say = (s) => {
      note.textContent = s
    }
    body.innerHTML = `
      <div class="pmView">
        <div class="pmRow pmSourceRow">
          <button id="pmUpload">${ICONS.photo} 导入图片</button>
          <input id="pmFile" type="file" hidden accept="image/jpeg,image/webp,image/png">
          <select id="pmSource" aria-label="图片来源">${options(pictures)}<option value="shot">工作台当前帧</option><option value="file" hidden>本机图片</option></select>
          <span class="grow"></span><span id="pmPixels"></span>
        </div>
        <div id="pmStage">
          <div id="pmSourceBox" tabindex="0" role="group" aria-label="取景框，方向键移动，加减键缩放"></div>
          <canvas id="pmScreen" hidden aria-label="运镜回放"></canvas>
        </div>
        <div class="pmRow pmBar">
          <button id="pmPlay" aria-label="播放运镜">${ICONS['player-play']}</button>
          <input id="pmScrub" aria-label="预览帧" type="range" min="0" value="0" step="1">
          <output id="pmCounter"></output>
        </div>
        <div class="pmRow pmHint">
          <span id="pmMode"></span><span class="grow"></span>
          <button id="pmPreview">预览画面</button>
        </div>
      </div>
      <div class="pmControls">
        <div class="pmRow"><strong>画幅</strong>
          <div id="pmAspect">${['16:9', '9:16', '1:1'].map((r) => '<button>' + r + '</button>').join('')}</div>
        </div>
        <div class="pmPair">
          <button id="pmStart" aria-label="编辑起幅"><canvas></canvas><span>起幅</span></button>
          <button id="pmSwap" aria-label="交换起幅和落幅" title="交换起幅和落幅">${ICONS['arrows-exchange']}</button>
          <button id="pmEnd" aria-label="编辑落幅"><canvas></canvas><span>落幅</span></button>
        </div>
        <div class="pmRow"><strong>运镜预设</strong><span id="pmZoom"></span></div>
        <div id="pmPaths">${Object.entries(paths)
          .map(([key, label]) => '<button data-path="' + key + '">' + label + '</button>')
          .join('')}</div>
        <div class="pmRow"><strong>时长</strong><output id="pmDuration"></output></div>
        <input id="pmTime" type="range" min="1" max="15" value="5" step="0.5" aria-label="运镜时长（秒）">
        <div class="pmRow"><strong>速度曲线</strong><select id="pmEase" aria-label="速度曲线">${options(speeds)}</select></div>
        <div class="pmRow"><strong>输出长边</strong><select id="pmSize" aria-label="输出长边"><option value="1280">1280 px</option><option value="1920">1920 px</option></select></div>
        <details><summary>图生视频提示词</summary><textarea id="pmPrompt" rows="5" readonly aria-label="图生视频提示词"></textarea>
          <button id="pmCopy">复制提示词</button>
        </details>
        <p>以裁切模拟运镜，原图透视保持不变。首尾帧包包含两张 PNG、提示词和取景参数。</p>
      </div>`
    foot.insertAdjacentHTML(
      'beforeend',
      `
      <button id="pmCancel" hidden>取消</button>
      <button id="pmPack">首尾帧包</button>
      <button class="primary" id="pmVideo">${ICONS.download} 导出视频</button>`,
    )
    let source = 'rain',
      url = '',
      image,
      cropper,
      w,
      h,
      boxes,
      ready = false,
      version = 0
    let aspect = '16:9',
      ratio = aspects[aspect],
      preset = 'push',
      selected = 0
    let preview = false,
      frame = 0,
      raf = 0,
      controller
    const endpoints = [$('Start'), $('End')]
    $('Source').querySelector('[value="shot"]').disabled = !get?.().stage
    const duration = () => Number($('Time').value)
    const frames = () => duration() * fps
    const easing = () => $('Ease').value
    const params = () => ({
      boxes,
      aspect,
      duration: duration(),
      easing: easing(),
      fps,
      sourcePixels: [w, h],
    })
    const active = (btn, on) => btn.setAttribute('aria-pressed', String(on))
    const disable = (busy) => {
      body.inert = busy
      for (const el of body.querySelectorAll('.pmControls, .pmBar, .pmHint, #pmStage')) el.inert = !ready
      $('Video').disabled = $('Pack').disabled = !ready || busy
      $('Cancel').hidden = !busy
    }
    function position(i) {
      frame = clamp(Math.round(i), 0, frames() - 1)
      $('Scrub').max = frames() - 1
      $('Scrub').value = frame
      $('Counter').textContent = frameTime(frame / fps)
      if (preview && ready)
        draw($('Screen'), image, samplePhoto(boxes, frame, frames(), easing()), ratio, 1280)
    }
    function refresh() {
      if (!ready) return
      endpoints.forEach((b, i) => {
        draw(b.querySelector('canvas'), image, boxes[i], ratio, 320)
        active(b, selected === i && !preview)
      })
      for (const b of $('Paths').children) active(b, preset === b.dataset.path)
      for (const b of $('Aspect').children) active(b, aspect === b.textContent)
      $('Duration').textContent = duration() + ' 秒 · ' + frames() + ' 帧'
      $('Zoom').textContent = (boxes[0].width / boxes[1].width).toFixed(2) + '×'
      $('Prompt').value = photoPrompt(params())
    }
    function stop() {
      cancelAnimationFrame(raf)
      raf = 0
      $('Play').innerHTML = ICONS['player-play']
      $('Play').setAttribute('aria-label', '播放运镜')
    }
    function mode(playback, index) {
      if (!ready) return
      stop()
      preview = playback
      $('Screen').hidden = !preview
      $('SourceBox').style.visibility = preview ? 'hidden' : ''
      $('Preview').textContent = preview ? '返回取景' : '预览画面'
      $('Mode').textContent = preview
        ? '回放 · 拖动进度条逐帧查看'
        : (selected ? '落幅' : '起幅') + ' · 拖动选框或四角调整构图'
      if (!preview) cropper.setData(boxes[selected])
      position(index)
      refresh()
    }
    function edit(i) {
      selected = i
      mode(false, i ? frames() - 1 : 0)
    }
    function reset() {
      boxes = presetBoxes(w, h, ratio, preset)
      edit(0)
    }
    let dragging = false
    function adjust() {
      if (!ready || !dragging) return
      const r = cropper.getData()
      if (r.width <= 0) return
      boxes[selected] = frameBox(w, h, ratio, r.x + r.width / 2, r.y + r.height / 2, r.width)
      preset = ''
      refresh()
    }
    async function load(key, file) {
      stop()
      const revision = ++version
      const next = new Image()
      const local = file ? URL.createObjectURL(file) : ''
      next.alt = '取景原图'
      say('正在载入…')
      $('Source').disabled = $('Upload').disabled = true
      body.inert = true
      $('Video').disabled = $('Pack').disabled = true
      try {
        if (key === 'shot') {
          const { project, index, phase, stage } = get()
          const shot = project.shots[index]
          const time =
            project.shots.slice(0, index).reduce((n, s) => n + s.duration, 0) + phase * shot.duration
          next.src = stage.snapshot(shot, phase, project.aspect, time).toDataURL()
        } else next.src = local || scenePicture(key)
        await next.decode()
        if (revision !== version) {
          if (local) URL.revokeObjectURL(local)
          return
        }
        cropper?.destroy()
        if (url) URL.revokeObjectURL(url)
        url = local
        source = key
        $('Source').value = source
        image = next
        w = image.naturalWidth
        h = image.naturalHeight
        $('Pixels').textContent = w + ' × ' + h
        ready = dragging = false
        $('SourceBox').replaceChildren(image)
        cropper = new Cropper(image, {
          aspectRatio: ratio,
          viewMode: 1,
          dragMode: 'none',
          toggleDragModeOnDblclick: false,
          background: false,
          movable: false,
          zoomable: false,
          rotatable: false,
          scalable: false,
          minContainerWidth: 1,
          minContainerHeight: 1,
          minCropBoxWidth: 10,
          minCropBoxHeight: 10,
          checkOrientation: false,
          responsive: false,
          ready() {
            if (revision !== version) return
            ready = true
            preset ||= 'push'
            reset()
            $('Source').disabled = $('Upload').disabled = false
            disable(false)
            say('图片仅在本机处理，关闭后不保留。')
          },
          cropstart() {
            dragging = true
          },
          crop: adjust,
          cropend() {
            adjust()
            dragging = false
          },
        })
      } catch {
        if (local) URL.revokeObjectURL(local)
        if (revision !== version) return
        $('Source').value = source
        $('Source').disabled = $('Upload').disabled = false
        disable(false)
        say('图片读取失败，请换用 JPG、PNG 或 WebP。')
      }
    }
    const resize = new ResizeObserver(() => {
      if (ready && dialog.open && !dragging) {
        cropper.resize()
        cropper.setData(boxes[selected])
      }
    })
    resize.observe($('SourceBox'))
    $('SourceBox').onkeydown = (e) => {
      if (!ready || preview || e.ctrlKey || e.metaKey || e.altKey) return
      const keys = {
        ArrowLeft: [-1, 0, 1],
        ArrowRight: [1, 0, 1],
        ArrowUp: [0, -1, 1],
        ArrowDown: [0, 1, 1],
        '+': [0, 0, 0.96],
        '=': [0, 0, 0.96],
        '-': [0, 0, 1.04],
      }
      if (!Object.hasOwn(keys, e.key)) return
      e.preventDefault()
      const [dx, dy, scale] = keys[e.key]
      const r = boxes[selected],
        step = e.shiftKey ? 10 : 1
      const rect = frameBox(
        w,
        h,
        ratio,
        r.x + r.width / 2 + dx * step,
        r.y + r.height / 2 + dy * step,
        r.width * scale,
      )
      cropper.setData(rect)
      dragging = true
      adjust()
      dragging = false
    }
    $('Upload').onclick = () => $('File').click()
    $('File').onchange = (e) => {
      const file = e.target.files[0]
      e.target.value = ''
      if (!file) return
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return say('请选择 JPG、PNG 或 WebP 图片。')
      load('file', file)
    }
    $('Source').onchange = (e) => load(e.target.value)
    endpoints.forEach((b, i) => {
      b.onclick = () => edit(i)
    })
    $('Swap').onclick = () => {
      boxes.reverse()
      preset = ''
      edit(0)
    }
    for (const b of $('Paths').children)
      b.onclick = () => {
        preset = b.dataset.path
        reset()
      }
    for (const b of $('Aspect').children)
      b.onclick = () => {
        if (aspect === b.textContent) return
        const oldMax = Math.min(w, h * ratio)
        aspect = b.textContent
        ratio = aspects[aspect]
        cropper.setAspectRatio(ratio)
        if (preset) return reset()
        const scale = Math.min(w, h * ratio) / oldMax
        boxes = boxes.map((r) =>
          frameBox(w, h, ratio, r.x + r.width / 2, r.y + r.height / 2, r.width * scale),
        )
        edit(selected)
      }
    $('Time').oninput = $('Ease').onchange = () => {
      if (preview) mode(true, frame)
      else edit(selected)
    }
    $('Preview').onclick = () => (preview ? edit(selected) : mode(true, frame))
    $('Scrub').oninput = (e) => {
      if (!preview) mode(true, Number(e.target.value))
      else {
        stop()
        position(Number(e.target.value))
      }
    }
    $('Play').onclick = () => {
      if (raf) return stop()
      mode(true, !preview || frame === frames() - 1 ? 0 : frame)
      const origin = performance.now() - (frame * 1000) / fps
      $('Play').innerHTML = ICONS['player-pause']
      $('Play').setAttribute('aria-label', '暂停运镜')
      const tick = (now) => {
        const f = Math.floor(((now - origin) * fps) / 1000)
        if (f >= frames()) {
          position(frames() - 1)
          stop()
          return
        }
        if (f >= 0 && f !== frame) position(f)
        raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
    }
    $('Copy').onclick = async () => {
      try {
        await navigator.clipboard.writeText($('Prompt').value)
        say('提示词已复制。')
      } catch {
        $('Prompt').select()
        say('已选中提示词，请手动复制。')
      }
    }
    async function deliver(video) {
      if (!ready || controller) return
      stop()
      disable(true)
      controller = new AbortController()
      const { signal } = controller
      const extent = Number($('Size').value)
      const c = document.createElement('canvas')
      const name = 'Lenspath-' + aspect.replace(':', 'x') + '-' + duration() + 's'
      try {
        say(video ? '正在准备视频…' : '正在准备首尾帧…')
        if (video) {
          const result = await renderVideo(
            { aspect, shots: [{ duration: duration() }] },
            (_s, _p, _a, t) =>
              draw(c, image, samplePhoto(boxes, Math.round(t * fps), frames(), easing()), ratio, extent),
            { extent, signal, onProgress: (i, n) => say('编码中 · ' + i + ' / ' + n) },
          )
          signal.throwIfAborted()
          save(result.blob, name + '.' + result.format)
          say(
            result.format.toUpperCase() +
              ' · ' +
              result.width +
              ' × ' +
              result.height +
              ' · ' +
              result.frames +
              ' 帧 · 无声',
          )
        } else {
          const entries = {
            'prompt.txt': strToU8(photoPrompt(params())),
            'motion.json': strToU8(JSON.stringify({ ...params(), extent }, null, 2)),
          }
          for (const [i, f] of ['start.png', 'end.png'].entries()) {
            entries[f] = new Uint8Array(await png(draw(c, image, boxes[i], ratio, extent)))
            signal.throwIfAborted()
          }
          save(new Blob([zipSync(entries, { level: 0 })], { type: 'application/zip' }), name + '.zip')
          say('已导出首尾帧包。')
        }
      } catch (e) {
        say(signal.aborted ? '已取消。' : '导出失败。' + e.message)
      } finally {
        controller = null
        disable(false)
      }
    }
    $('Pack').onclick = () => deliver(false)
    $('Video').onclick = () => deliver(true)
    $('Cancel').onclick = () => controller?.abort()
    dialog.addEventListener('close', () => {
      version++
      stop()
      controller?.abort()
      resize.disconnect()
      cropper?.destroy()
      if (url) URL.revokeObjectURL(url)
    })
    load(source)
  }
}
