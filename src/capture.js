import { makeStage } from './stage.js'
import { actor, mark, clamp, parseProject } from './model.js'
import { save } from './export.js'
import { detectVideo } from './detect.js'
import { solveTrack } from './track.js'
import { mannequinGLB } from './mannequin.js'

const fps = 12
const $ = (id) => document.getElementById(id)
const bones = [
  [11, 12],
  [11, 13],
  [12, 14],
  [13, 15],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [24, 26],
  [25, 27],
  [26, 28],
  [27, 31],
  [28, 32],
  [0, 7],
  [0, 8],
]

function newTake(id, track) {
  const body = actor('a', '动作白模', id)
  body.height = 1.8
  const reach = track.frames.flat()
  const height = clamp(Math.max(...reach.map((p) => p[1])) * 0.5, 0.7, 1.8)
  const shot = {
    name: '动作参考',
    motion: 'still',
    light: 'day',
    duration: track.duration,
    lens: 45,
    azimuth: 0,
    elevation: 3,
    targetY: +height.toFixed(2),
    focus: body.id,
  }
  mark(shot, body)
  const distance = Math.max(
    4.7,
    ...reach.map(
      ([x, y, z]) =>
        z + Math.max(((Math.abs(y - height) + 0.17) * 45) / 10.125, ((Math.abs(x) + 0.22) * 45) / 18),
    ),
  )
  shot.distance = clamp(Math.ceil(distance * 10) / 10, 1.5, 24)
  return parseProject(
    JSON.stringify({
      version: 2,
      set: 'studio',
      title: '白模动作预演',
      aspect: '16:9',
      actors: [body],
      shots: [shot],
    }),
  )
}

export function setupMotionLab({ getStage, pause, apply }) {
  const lab = $('lab'),
    video = $('sourceVideo'),
    view = $('modelView')
  const info = (t) => {
    $('labInfo').textContent = t
  }
  const settings = [
    'clipStart',
    'useTime',
    'clipLength',
    'travel',
    'mirror',
    'smooth',
    'browse',
    'chooseVideo',
    'referenceFile',
  ]
  const exports = ['landmarkFile', 'whiteFile', 'applyClip', 'compare', 'syncTime', 'resetPose', 'sidePose']
  let url,
    preview,
    take,
    track,
    asset,
    raw,
    start = 0,
    duration = 0,
    cancel,
    clock = 0,
    pointer,
    rotation = 0,
    tilt = 3,
    ready = false
  let generation = 0
  function lock(ids, disabled) {
    for (const id of ids) $(id).disabled = disabled
  }
  function stop() {
    video.pause()
    cancelAnimationFrame(clock)
    clock = 0
    $('compare').textContent = '对照播放'
  }
  function invalidate() {
    stop()
    $('poseQuality').hidden = true
    $('poseBand').replaceChildren()
    raw = track = asset = take = null
    $('joints').hidden = view.hidden = true
    $('modelHint').hidden = false
    $('syncTime').value = 0
    $('syncLabel').textContent = '0.00 s'
    lock(exports, true)
  }
  function reset() {
    generation++
    cancel?.abort()
    cancel = null
    invalidate()
    ready = false
    if (url) URL.revokeObjectURL(url)
    url = null
    video.removeAttribute('src')
    video.load()
    video.hidden = true
    video.controls = true
    $('chooseVideo').hidden = false
    $('scan').hidden = true
    lock(settings, false)
    $('processVideo').textContent = '提取动作'
    lock(['processVideo', 'useTime'], true)
  }
  $('openLab').onclick = () => {
    pause()
    lab.showModal()
    info('选择单人、全身可见、无切镜的 0.5–15 秒片段。背景固定时，走位估算更准。')
  }
  $('exitLab').onclick = () => lab.close()
  lab.onclose = reset
  $('chooseVideo').onclick = $('browse').onclick = () => $('referenceFile').click()
  let selection
  function load(file, range) {
    if (!file || cancel) return
    reset()
    selection = range
    if (!/^(video\/)/.test(file.type) && !/\.(mp4|webm|m4v|mov)$/i.test(file.name))
      return info('请使用浏览器可播放的视频文件。')
    info('读取视频…')
    url = URL.createObjectURL(file)
    video.src = url
    video.hidden = false
    $('chooseVideo').hidden = true
  }
  $('referenceFile').onchange = (e) => {
    load(e.target.files[0])
    e.target.value = ''
  }
  $('dropVideo').ondragover = (e) => e.preventDefault()
  $('dropVideo').ondrop = (e) => {
    e.preventDefault()
    load(e.dataTransfer.files[0])
  }
  video.onerror = () => {
    if (url) {
      reset()
      info('视频解码失败，请尝试 H.264 MP4 或 VP9 WebM。')
    }
  }
  video.onloadedmetadata = () => {
    if (!url) return
    if (!Number.isFinite(video.duration) || video.duration < 0.5)
      return info('需要至少半秒且有明确时长的视频。')
    ready = true
    $('clipStart').value = 0
    $('clipStart').max = Math.max(0, video.duration - 0.5)
    $('clipLength').value = +Math.min(5, Math.floor(video.duration * 24) / 24).toFixed(5)
    lock(['processVideo', 'useTime'], false)
    if (selection) {
      $('clipStart').value = selection.from
      $('clipLength').value = selection.seconds
      selection = null
      return editRange()
    }
    info(
      video.videoWidth +
        ' × ' +
        video.videoHeight +
        ' · ' +
        video.duration.toFixed(2) +
        ' 秒。播放到想要的动作处，点「用当前帧」设置起点。',
    )
  }
  function range() {
    const from = $('clipStart'),
      length = $('clipLength')
    start = clamp(+from.value, 0, +from.max)
    duration =
      clamp(
        Math.round(+length.value * 24),
        12,
        Math.min(360, Math.floor((video.duration - start) * 24 + 0.0001)),
      ) / 24
    from.value = start
    length.value = +duration.toFixed(6)
  }
  function editRange() {
    if (!ready || cancel) return
    invalidate()
    range()
    video.currentTime = start
    info(
      '已选择 ' +
        start.toFixed(2) +
        ' – ' +
        (start + duration).toFixed(2) +
        ' 秒，共 ' +
        Math.ceil(duration * fps) +
        ' 个动作采样点。',
    )
  }
  $('useTime').onclick = () => {
    $('clipStart').value = video.currentTime.toFixed(2)
    editRange()
  }
  $('clipStart').onchange = $('clipLength').onchange = editRange
  function overlay(sample) {
    const cv = $('joints'),
      points = sample?.landmarks
    cv.hidden = !points
    if (!points) return
    const ar = video.videoWidth / video.videoHeight
    const scale = Math.min(video.clientWidth / ar, video.clientHeight)
    cv.style.width = ar * scale + 'px'
    cv.style.height = scale + 'px'
    cv.width = 960
    cv.height = Math.round(cv.width / ar)
    const c = cv.getContext('2d')
    const pos = (i) => [points[i].x * cv.width, points[i].y * cv.height]
    c.lineWidth = 4
    c.strokeStyle = '#c3fa65'
    c.shadowBlur = 5
    c.shadowColor = '#112200'
    for (const [a, b] of bones) {
      if (points[a].visibility < 0.4 || points[b].visibility < 0.4) continue
      c.beginPath()
      c.moveTo(...pos(a))
      c.lineTo(...pos(b))
      c.stroke()
    }
    c.fillStyle = 'white'
    for (const i of new Set(bones.flat()))
      if (points[i].visibility >= 0.4) {
        c.beginPath()
        c.arc(...pos(i), 5, 0, Math.PI * 2)
        c.fill()
      }
  }
  function jumpSample(i) {
    if (!track || cancel) return
    stop()
    video.currentTime = start + i / fps
    paint(i / fps)
  }
  function showQuality() {
    $('poseQuality').hidden = false
    $('poseNext').disabled = !track.missing
    $('poseBand').replaceChildren(
      ...track.observed.map((seen, i) => {
        const point = document.createElement('button')
        point.title = (i / fps).toFixed(2) + ' s · ' + (seen ? '检测' : '补帧')
        point.setAttribute('aria-label', point.title)
        point.tabIndex = -1
        point.className = seen ? '' : 'gap'
        point.style.flexGrow = Math.min(1, duration * fps - i)
        point.onclick = () => jumpSample(i)
        return point
      }),
    )
  }
  $('poseNext').onclick = () => {
    if (!track?.missing || cancel) return
    const gaps = track.observed.flatMap((seen, i) => (!seen && (!i || track.observed[i - 1]) ? [i] : []))
    const at = Math.round(+$('syncTime').value * fps)
    jumpSample(gaps.find((i) => i > at) ?? gaps[0])
  }
  function paint(t) {
    if (!take) return
    const at = clamp(t, 0, duration - 0.001)
    const s = { ...take.shots[0], azimuth: rotation, elevation: tilt }
    preview.draw(s, at / duration, '16:9', at, true)
    $('syncTime').value = at
    $('syncLabel').textContent = at.toFixed(2) + ' s'
    const sample = clamp(Math.round(at * fps), 0, raw.length - 1)
    const seen = track.observed[sample]
    $('poseStatus').textContent = (seen ? '检测' : '补帧') + ' ' + (sample + 1) + ' / ' + raw.length
    $('poseStatus').style.color = seen ? 'var(--lime)' : '#ffb564'
    $('poseBand').querySelector('[aria-current]')?.removeAttribute('aria-current')
    $('poseBand').children[sample]?.setAttribute('aria-current', 'true')
    overlay(seen ? raw[sample] : null)
  }
  function update() {
    if (!take) return
    const t = video.currentTime - start
    if (t < -0.04 || t >= duration) {
      stop()
      video.currentTime = start
      paint(0)
      return
    }
    paint(t)
    if (!video.paused) clock = requestAnimationFrame(update)
  }
  video.onplay = () => {
    if (!take) return
    if (video.currentTime < start || video.currentTime >= start + duration - 0.02) video.currentTime = start
    $('compare').textContent = '暂停对照'
    cancelAnimationFrame(clock)
    clock = requestAnimationFrame(update)
  }
  video.onpause = () => {
    cancelAnimationFrame(clock)
    clock = 0
    $('compare').textContent = '对照播放'
  }
  video.onseeked = () => {
    if (take && video.paused) {
      if (video.currentTime < start - 0.02 || video.currentTime > start + duration + 0.02) {
        $('joints').hidden = true
        return
      }
      paint(video.currentTime - start)
    }
  }
  $('compare').onclick = () => {
    if (video.paused) {
      if (video.currentTime < start || video.currentTime >= start + duration - 0.02) video.currentTime = start
      video.play().catch(() => info('请点击视频画面播放。'))
    } else stop()
  }
  $('syncTime').oninput = (e) => {
    stop()
    video.currentTime = start + Number(e.target.value)
    paint(Number(e.target.value))
  }
  const redraw = () => paint(Number($('syncTime').value))
  $('resetPose').onclick = () => {
    rotation = 0
    tilt = 3
    redraw()
  }
  $('sidePose').onclick = () => {
    rotation = 90
    tilt = 3
    redraw()
  }
  view.onpointerdown = (e) => {
    pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, rotation, tilt }
    view.setPointerCapture(e.pointerId)
  }
  view.onpointermove = (e) => {
    if (pointer?.id !== e.pointerId) return
    rotation =
      ((((pointer.rotation - (280 * (e.clientX - pointer.x)) / view.clientWidth) % 360) + 540) % 360) - 180
    tilt = clamp(pointer.tilt + (95 * (e.clientY - pointer.y)) / view.clientHeight, -10, 65)
    redraw()
  }
  view.onlostpointercapture = () => {
    pointer = null
  }
  new ResizeObserver(redraw).observe(view)
  async function process(reuse = false) {
    if (!ready) return
    if (cancel) {
      cancel.abort()
      return
    }
    const turn = ++generation
    const controller = (cancel = new AbortController())
    const { signal } = controller
    const progress = $('scan')
    lock(settings, true)
    lock(exports, true)
    $('processVideo').textContent = '取消'
    video.controls = false
    stop()
    try {
      if (!reuse) {
        invalidate()
        range()
        progress.hidden = false
        progress.value = 0
        info('正在本机启动姿态识别模型…')
        raw = await detectVideo(video, {
          start,
          duration,
          fps,
          signal,
          onProgress: (done, total, sample) => {
            if (signal.aborted) return
            progress.max = total
            progress.value = done
            info('识别动作 · ' + done + ' / ' + total + ' 帧')
            overlay(sample)
          },
        })
      }
      signal.throwIfAborted()
      info('解算三维关节与人体朝向…')
      track = solveTrack(raw, {
        duration,
        fps,
        travel: $('travel').checked,
        mirror: $('mirror').checked,
        smoothing: +$('smooth').value,
      })
      const bytes = await mannequinGLB(track)
      signal.throwIfAborted()
      const file = new File([bytes], 'Lenspath-Motion.glb', { type: 'model/gltf-binary' })
      if (!preview) preview = makeStage(view)
      const { id } = await preview.importGLB(file)
      signal.throwIfAborted()
      asset = file
      take = newTake(id, track)
      preview.setProject(take)
      video.currentTime = start
      $('syncTime').max = duration - 1 / 24
      $('modelHint').hidden = true
      view.hidden = false
      if (!reuse) {
        rotation = 0
        tilt = 3
      }
      showQuality()
      paint(0)
      lock(exports, false)
      info(
        '已识别 ' +
          track.detected +
          ' / ' +
          raw.length +
          ' 帧' +
          (track.missing ? '，补齐 ' + track.missing + ' 帧' : '') +
          '。请对照检查手脚与纵深。拖动白模旋转，选定角度后可带入分镜。',
      )
    } catch (e) {
      if (turn !== generation) return
      invalidate()
      info(signal.aborted ? '已取消提取。' : '提取失败 · ' + (e.message || '请换用全身清晰的视频'))
    } finally {
      if (turn === generation) {
        cancel = null
        progress.hidden = true
        video.controls = true
        lock(settings, false)
        $('processVideo').textContent = '重新提取'
      }
    }
  }
  $('processVideo').onclick = () => process()
  for (const id of ['mirror', 'travel', 'smooth'])
    $(id).onchange = () => {
      if (raw && !cancel) process(true)
    }
  $('whiteFile').onclick = () => save(asset, asset.name)
  $('landmarkFile').onclick = () =>
    save(
      new Blob(
        [
          JSON.stringify({
            schema: 'lenspath-motion-v1',
            units: 'm',
            coordinates: 'X right, Y up, Z towards viewer',
            order: 'MediaPipe Pose 0..32',
            ...track,
          }),
        ],
        { type: 'application/json' },
      ),
      'Lenspath-Joints.json',
    )
  $('applyClip').onclick = async () => {
    if (!take || !asset) return
    stop()
    const scene = getStage(),
      p = structuredClone(take),
      turn = generation
    if (!scene) return info('当前浏览器无法显示三维场景，可以下载动画 GLB。')
    try {
      const { id } = await scene.importGLB(asset)
      if (turn !== generation || !lab.open) return
      p.actors[0].asset = id
      Object.assign(p.shots[0], { azimuth: Math.round(rotation), elevation: Math.round(tilt) })
      apply(p)
      lab.close()
    } catch (e) {
      info('未能加入分镜 · ' + e.message)
    }
  }
  lock(exports, true)
  return (file, from, seconds) => {
    $('openLab').click()
    load(file, { from, seconds })
  }
}
