import { openFinder, cropFor } from './finder.js'
import { clamp, cameraAt, frameTime } from './model.js'
import demo from './arc.json'
const $ = (id) => document.getElementById(id)
export const plates = [
  { key: 'crossing', name: '极昼之门', desc: '探险者在冰川间遥望橙红色的光环' },
  { key: 'rain', name: '雨夜来信', desc: '霓虹灯下，一位撑伞的行人站在雨夜的街口' },
  { key: 'tide', name: '鲸与星海', desc: '巨鲸从星空中掠过，白裙旅人站在如镜的湖面' },
]
export const heroBar = () => `
 <div class="lpSceneBar">
  <div class="lpSceneId"><button id="coverBack" aria-label="上一幕">${ICONS['chevron-left']}</button>
   <span aria-live="polite"><small id="chapterCount">01 / 03</small><strong id="chapterTitle">极昼之门</strong></span>
   <button id="coverNext" aria-label="下一幕">${ICONS['chevron-right']}</button>
  </div>
  <div id="coverTabs" role="group" aria-label="选择概念分镜">
    ${plates.map(({ key, name }, i) => `<button aria-label="${name}" aria-pressed="${!i}" data-slide="${i}"><img width="71" height="40" alt="" data-preview="${key}"></button>`).join('')}
  </div>
  <div class="lpSceneOptions">
    <button id="findFrame" aria-label="打开取景器">${ICONS['focus-centered']} <span>取景试拍</span></button>
    <button id="lpAmbience" title="环境音" aria-label="环境音" aria-pressed="false">${ICONS['volume-off']}</button>
    <button id="enterGate" aria-expanded="false" aria-controls="framings">${ICONS['aspect-ratio']}画幅</button>
  </div>
 </div>`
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
    frame()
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
    ambience.visibility(visible)
  }
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting
    sync()
  }).observe($('projection'))
  document.addEventListener('visibilitychange', sync)
  const options = $('framings'),
    trigger = $('enterGate'),
    mask = $('heroMatte')
  let aspect = '16:9'
  // The preview and the finder share one source-space crop, even across rotation.
  const framing = () => ({ aspect, lens: 24, x: at === 0 ? 0.725 : 0.5, y: 0.5 })
  function frame() {
    const { naturalWidth: w, naturalHeight: h } = photos[at]
    if (options.hidden || !w || !back.clientWidth) return
    const { left, top, width, height } = cropFor(w, h, framing())
    const scale = Math.min((back.clientWidth - 24) / width, back.clientHeight / height)
    const x = (back.clientWidth - width * scale) / 2
    const y = (back.clientHeight - height * scale) / 2
    // On tall screens fit the selected shot, letting the dimmed sides overflow.
    back.style.setProperty('--plate-width', w * scale + 'px')
    back.style.setProperty('--plate-height', h * scale + 'px')
    back.style.setProperty('--plate-x', x - left * scale + 'px')
    back.style.setProperty('--plate-y', y - top * scale + 'px')
    Object.assign(mask.style, {
      left: x + 'px',
      top: y + 'px',
      width: width * scale + 'px',
      height: height * scale + 'px',
    })
  }
  for (const b of options.querySelectorAll('[data-ratio]'))
    b.onclick = () => {
      aspect = b.dataset.ratio
      for (const item of options.querySelectorAll('[data-ratio]'))
        item.setAttribute('aria-pressed', item === b)
      frame()
    }
  function show(open) {
    hero.classList.toggle('framing', open)
    options.hidden = !open
    trigger.setAttribute('aria-expanded', open)
    if (open) {
      const button = options.querySelector('[data-ratio="' + aspect + '"]')
      button.click()
      button.focus({ preventScroll: true })
      hero.scrollIntoView({ block: 'start' })
    } else trigger.focus({ preventScroll: true })
  }
  trigger.onclick = () => show(options.hidden)
  $('exitGate').onclick = () => show(false)
  document.addEventListener('keydown', (e) => {
    if (
      e.key === 'Escape' &&
      !options.hidden &&
      !$('home').hidden &&
      !document.querySelector('dialog[open]') &&
      $('lpLinks').hidden
    )
      show(false)
  })
  new ResizeObserver(frame).observe(back)
  for (const im of photos) im.addEventListener('load', frame)
  const view = () => {
    pause()
    openFinder(
      plates.map((p, i) => ({ ...p, src: photos[i].src })),
      at,
      options.hidden ? undefined : framing(),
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
        let src = GALLERY.arcFilm
        if (WEB_BUILD) {
          const r = await fetch(GALLERY.arcFilm, { mode: 'same-origin' })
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
