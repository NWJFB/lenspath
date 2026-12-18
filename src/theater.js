import { openFinder } from './finder.js'
import { clamp, cameraAt, frameTime } from './model.js'
import demo from './arc.json'
const $ = (id) => document.getElementById(id)
export const plates = [
  { key: 'eclipse', name: '日蚀之境', desc: '红披风的旅人在漠北沙丘上眺望日食' },
  { key: 'rain', name: '雨夜来信', desc: '霓虹灯下，一位撑伞的行人站在雨夜的街口' },
  { key: 'tide', name: '鲸与星海', desc: '巨鲸从星空中掠过，白裙旅人站在如镜的湖面' },
]
export const heroBar = () => `
 <div class="lpSceneBar">
  <div class="lpSceneId"><button id="coverBack" aria-label="上一幕">${ICONS['chevron-left']}</button>
   <span aria-live="polite"><small id="chapterCount">01 / 03</small><strong id="chapterTitle">日蚀之境</strong></span>
   <button id="coverNext" aria-label="下一幕">${ICONS['chevron-right']}</button>
  </div>
  <div id="coverTabs" role="group" aria-label="选择概念分镜">
    ${plates.map(({ key, name }, i) => `<button aria-label="${name}" aria-pressed="${!i}" data-slide="${i}"><img width="71" height="40" alt="" data-preview="${key}"></button>`).join('')}
  </div>
  <div class="lpSceneOptions">
    <button id="findFrame" aria-label="打开取景器">${ICONS['focus-centered']} <span>取景试拍</span></button>
    <button id="lpAmbience" title="环境音" aria-label="环境音" aria-pressed="false">${ICONS['volume-off']}</button>
    <button id="pauseSky" aria-label="暂停氛围动画">${ICONS['player-pause']}</button>
  </div>
 </div>`
// A separate perspective particle volume. The concept plates stay still.
function atmosphere(el) {
  const ctx = el.getContext('2d'),
    reduce = matchMedia('(prefers-reduced-motion: reduce)')
  let seed = 9773
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const motes = Array.from({ length: 1000 }, () => ({
    x: rand(),
    y: rand(),
    z: 0.24 + rand() * 1.85,
    phase: rand() * 6.28,
  }))
  let active = false,
    playing = !reduce.matches,
    scene = 0,
    frame = 0,
    last = 0,
    t = 0
  const pause = $('pauseSky')
  function paint() {
    const w = el.width,
      h = el.height,
      rain = scene === 1,
      tide = scene === 2
    ctx.clearRect(0, 0, w, h)
    ctx.globalCompositeOperation = 'lighter'
    ctx.fillStyle = tide ? '#d3dfff' : '#ffb74f'
    ctx.strokeStyle = '#adf1ff'
    for (let i = 0; i < (rain ? 1000 : 480); i++) {
      const m = motes[i],
        size = 1 / m.z
      const u = ((m.x + size * t * (rain ? 0.012 : tide ? 0.002 : 0.019)) % 1.06) - 0.03
      const v = rain
        ? ((m.y + t * 0.51 * size) % 1.16) - 0.09
        : ((m.y + 999 - t * size * (tide ? 0.007 : 0.014)) % 1) + 0.013 * Math.sin(1.3 * t + m.phase)
      const x = u * w,
        y = v * h
      if (rain) {
        ctx.globalAlpha = 0.08 + 0.13 * Math.sin(m.phase) ** 2
        ctx.lineWidth = Math.min(2, size * 0.53)
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x + 0.7 * size, y + size * h * 0.023)
        ctx.stroke()
      } else {
        const weight = Math.max(0, 1 - Math.abs(v - (tide ? 0.54 : 0.75)) * (tide ? 1.9 : 3.8))
        if (weight < 0.05) continue
        const opacity = weight * (0.37 + 0.26 * Math.sin(m.phase + t * 1.6))
        const r = size * (tide ? 0.7 : 0.55)
        ctx.globalAlpha = opacity
        ctx.beginPath()
        ctx.arc(x, y, r, 0, Math.PI * 2)
        ctx.fill()
        ctx.globalAlpha = opacity * 0.13
        ctx.beginPath()
        ctx.arc(x, y, r * 2.3, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    ctx.globalAlpha = 1
  }
  function tick(now) {
    if (now - last > 32) {
      t += Math.min(68, now - last) * 0.001
      last = now
      paint()
    }
    frame = requestAnimationFrame(tick)
  }
  function update() {
    cancelAnimationFrame(frame)
    if (playing && active && !document.hidden && !document.querySelector('dialog[open]'))
      frame = requestAnimationFrame(tick)
    pause.innerHTML = ICONS[playing ? 'player-pause' : 'player-play']
    pause.setAttribute('aria-label', playing ? '暂停氛围动画' : '播放氛围动画')
  }
  pause.onclick = () => {
    playing = !playing
    update()
  }
  reduce.onchange = () => {
    playing = !reduce.matches
    update()
  }
  new ResizeObserver(() => {
    if (!el.offsetWidth) return
    el.width = Math.min(2048, Math.round(el.offsetWidth * devicePixelRatio))
    el.height = Math.round((el.width * el.offsetHeight) / el.offsetWidth)
    paint()
  }).observe(el)
  return {
    set(i) {
      scene = i
      paint()
    },
    visibility(v) {
      active = v
      update()
    },
    update,
  }
}
// Ambient sound is synthesized on demand. No audio is started on page load.
function sound() {
  let ctx,
    master,
    noiseGain,
    filter,
    voices = [],
    enabled = false,
    index = 0,
    visible = false
  const button = $('lpAmbience')
  const Ctx = window.AudioContext || window.webkitAudioContext
  if (!Ctx) button.hidden = true
  function init() {
    ctx = new Ctx()
    master = ctx.createGain()
    master.gain.value = 0
    master.connect(ctx.destination)
    const noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    const src = ctx.createBufferSource()
    src.buffer = noise
    src.loop = true
    noiseGain = ctx.createGain()
    filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    src.connect(filter).connect(noiseGain).connect(master)
    src.start()
    for (const f of [1, 1.501, 2.004, 3, 4]) {
      const v = ctx.createOscillator(),
        g = ctx.createGain()
      g.gain.value = 0.085 / f
      v.connect(g).connect(master)
      v.start()
      voices.push([v, f])
    }
  }
  function update() {
    if (!ctx) return
    const at = ctx.currentTime
    master.gain.setTargetAtTime(
      enabled && visible && !document.hidden && !document.querySelector('dialog[open]') ? 0.9 : 0,
      at,
      0.14,
    )
    filter.frequency.setTargetAtTime([260, 4600, 520][index], at, 0.6)
    noiseGain.gain.setTargetAtTime([0.53, 0.11, 0.19][index], at, 0.6)
    for (const [osc, f] of voices) osc.frequency.setTargetAtTime(f * [65.41, 82.41, 110][index], at, 0.16)
  }
  button.onclick = async () => {
    try {
      if (!ctx) init()
      enabled = !enabled
      if (enabled) await ctx.resume()
      button.setAttribute('aria-pressed', enabled)
      button.innerHTML = ICONS[enabled ? 'volume' : 'volume-off']
      update()
    } catch {
      button.hidden = true
      enabled = false
    }
  }
  return {
    scene(i) {
      index = i
      update()
    },
    visibility(v) {
      visible = v
      update()
    },
    update,
  }
}
export function setupTheater(pause) {
  const hero = $('lpHero'),
    sky = atmosphere($('lpWeather')),
    ambience = sound(),
    back = $('heroLens')
  const photos = [back.querySelector('img')]
  const tabs = [...$('coverTabs').querySelectorAll('button')]
  let at = 0,
    visible = true,
    token = 0
  for (const [i, p] of plates.entries()) {
    if (i) {
      const im = new Image()
      im.alt = p.desc
      im.src = GALLERY[p.key]
      im.decoding = 'async'
      back.append(im)
      photos.push(im)
    }
    tabs[i].querySelector('img').src = photos[i].src
    tabs[i].onclick = () => choose(i)
  }
  photos[0].classList.add('current')
  async function choose(index) {
    const id = ++token
    const i = (index + plates.length) % plates.length
    if (!photos[i].naturalWidth)
      try {
        await photos[i].decode()
      } catch {
        return
      }
    if (id !== token) return
    at = i
    hero.dataset.shot = plates[i].key
    tabs.forEach((tab, j) => {
      tab.setAttribute('aria-pressed', i === j)
      photos[j].classList.toggle('current', i === j)
    })
    $('chapterTitle').textContent = plates[i].name
    $('chapterCount').textContent = '0' + (i + 1) + ' / 03'
    sky.set(i)
    ambience.scene(i)
  }
  $('coverBack').onclick = () => choose(at - 1)
  $('coverNext').onclick = () => choose(at + 1)
  $('projection').onkeydown = (e) => {
    if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault()
      choose(at + (e.key === 'ArrowLeft' ? -1 : 1))
    }
  }
  let touch
  $('projection').ontouchstart = (e) => {
    touch = e.touches.length === 1 ? e.touches[0] : null
  }
  $('projection').ontouchend = (e) => {
    if (!touch) return
    const { clientX: x, clientY: y } = e.changedTouches[0]
    if (Math.abs(touch.clientX - x) > 60 && Math.abs(touch.clientY - y) < 46)
      choose(at + Math.sign(touch.clientX - x))
    touch = null
  }
  const sync = () => {
    sky.visibility(visible)
    ambience.visibility(visible)
  }
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting
    sync()
  }).observe($('projection'))
  document.addEventListener('visibilitychange', sync)
  const view = () => {
    pause()
    openFinder(
      plates.map((p, i) => ({ ...p, src: photos[i].src })),
      at,
    )
  }
  $('findFrame').onclick = view
  $('openFinder').onclick = view
  return sync
}
export const tourMarkup = () => `
<section id="tour" aria-label="实拍运镜演示">
 <div class="tourTitle"><div><h2>一镜，三种拍法。</h2><p>先看这一镜，再给同一段表演换个机位。</p></div>
 <button id="tryTakes">试试运镜对照 ${ICONS['chevron-right']}</button></div>
 <div class="tourFrame">
  <video id="tourClip" muted playsinline preload="none" aria-label="天台回响，三维实机预演"></video>
  <div class="tourTag"><b></b> 3D 实机预演</div>
  <div class="tourData"><span id="tourLens">28 mm</span><span id="tourAngle">−88°</span><span id="tourDist">6.2 m</span></div>
  <div class="tourPlay"><button aria-label="播放" id="tourToggle">${ICONS['player-play']}</button><span id="tourTime">00:00:00</span><input id="tourSeek" type="range" min="0" max="191" value="0" aria-label="逐帧查看运镜"><span>00:08:00</span>
  <button id="tourEdit">打开工程 ${ICONS['arrow-up-right']}</button></div>
 </div>
</section>`
export function tour(onEdit) {
  const film = $('tourClip'),
    slider = $('tourSeek'),
    toggle = $('tourToggle')
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  film.poster = GALLERY.arc
  let userStop = reduce.matches,
    visible = false
  function paint() {
    const i = clamp(Math.floor(film.currentTime * 24 + 0.0001), 0, 191)
    const frame = cameraAt(demo.shots[0], i / 192)
    slider.value = i
    $('tourLens').textContent = Math.round(frame.lens) + ' mm'
    $('tourAngle').textContent = Math.round(frame.azimuth) + '°'
    $('tourDist').textContent = frame.distance.toFixed(1) + ' m'
    $('tourTime').textContent = frameTime(i / 24)
    slider.style.setProperty('--at', (i * 100) / 191 + '%')
  }
  // Serve an in-memory clip so frame scrubbing also works on static hosts
  // that send 200 for Range requests. Defer loading until view or first seek.
  let loading,
    intent = 0
  function ensure() {
    if (!loading)
      loading = (async () => {
        let src = ARC_FILM
        if (WEB_BUILD) {
          const r = await fetch(ARC_FILM, { mode: 'same-origin' })
          if (!r.ok) throw Error('Clip is unavailable')
          src = URL.createObjectURL(await r.blob())
        }
        film.preload = 'auto'
        film.src = src
        await new Promise((ok, fail) => {
          film.addEventListener('loadedmetadata', ok, { once: true })
          film.addEventListener('error', fail, { once: true })
        })
      })()
    return loading
  }
  async function play() {
    const seq = ++intent
    try {
      await ensure()
    } catch {
      film.onerror()
      return
    }
    if (seq !== intent || userStop || !visible || document.hidden || document.querySelector('dialog[open]'))
      return
    film.play().catch(() => {})
  }
  function update() {
    if (visible && !document.hidden && !userStop && !document.querySelector('dialog[open]')) play()
    else film.pause()
  }
  new IntersectionObserver(
    ([e]) => {
      visible = e.isIntersecting
      update()
    },
    { threshold: 0.25 },
  ).observe(film)
  document.addEventListener('visibilitychange', update)
  reduce.addEventListener('change', () => {
    if (reduce.matches) {
      userStop = true
      film.pause()
    }
  })
  let raf
  function state() {
    toggle.innerHTML = ICONS[film.paused ? 'player-play' : 'player-pause']
    toggle.setAttribute('aria-label', film.paused ? '播放' : '暂停')
    cancelAnimationFrame(raf)
    function step() {
      paint()
      if (!film.paused) raf = requestAnimationFrame(step)
    }
    step()
  }
  film.onplay = film.onpause = state
  film.onended = () => {
    userStop = true
    state()
  }
  film.onclick = toggle.onclick = () => {
    userStop = !film.paused
    if (userStop) film.pause()
    else {
      visible = true
      play()
    }
  }
  slider.oninput = async () => {
    userStop = true
    const v = +slider.value,
      seq = ++intent
    film.pause()
    try {
      await ensure()
    } catch {
      film.onerror()
      return
    }
    if (seq !== intent) return
    film.currentTime = v / 24
    paint()
  }
  film.onseeked = paint
  film.onloadedmetadata = () => {
    if (!userStop) paint()
  }
  film.onerror = () => {
    $('tourTime').textContent = '请打开工程预览'
    toggle.disabled = true
  }
  $('tryTakes').onclick = () => onEdit(structuredClone(demo), true)
  $('tourEdit').onclick = () => onEdit(structuredClone(demo), false)
  return update
}
