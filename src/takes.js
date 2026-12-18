import { aspects, cameraAt, clamp, frameTime, mark, pose, total, two } from './model.js'
import { rigFor, rigNames } from './presets.js'
import { save } from './export.js'

const fps = 24
const names = { original: '原镜头', ...rigNames }
const letters = ['A', 'B', 'C']
const defaults = ['original', 'sweep', 'rise']

// All cameras share one clock. The renderable final frame is one tick before the cut.
export function takeClock(project, index) {
  const count = Math.round(project.shots[index].duration * fps)
  const first = Math.round(total({ shots: project.shots.slice(0, index) }) * fps)
  return {
    count,
    first,
    grid: [0, Math.floor(count / 2), count - 1],
    at: (n) => {
      const frame = clamp(Math.round(n), 0, count - 1)
      return { frame, phase: frame / count, time: (first + frame) / fps }
    },
  }
}

// Derive every candidate from the unedited shot, never from a previously tested camera.
export function takeShots(source, ids = defaults, targets = []) {
  return ids.map((id, i) => {
    const take = id === 'original' ? structuredClone(source) : rigFor(source, id)
    const actor = targets[i]
    if (actor) {
      mark(take, actor)
      take.focus = actor.id
    } else if (actor === null) delete take.focus
    return take
  })
}

export function takeLayout(aspect, rows) {
  const ratio = aspects[aspect]
  const w = Math.round(Math.min(1100, 1100 * ratio))
  const h = Math.round(w / ratio)
  const pad = 42,
    gap = 20
  const x = (i) => pad + i * (w + gap)
  const y = (i) => 206 + i * (h + 70)
  return { w, h, x, y, width: x(2) + w + pad, height: y(rows - 1) + h + 92 }
}

const style = `
#takes{
 color-scheme:dark;--line:#ffffff19;--blue:#54a8ff;--sub:#a3a6ae;
 margin:auto;padding:0;background:#18181bd9;backdrop-filter:blur(24px) saturate(135%);color:#f5f5f7;
 border:1px solid #ffffff29;border-radius:24px;width:min(1640px,96vw);max-width:100vw;max-height:94dvh;
 box-shadow:0 36px 150px #0009;overflow:hidden;letter-spacing:0;
}
#takes[open]{display:flex;flex-direction:column}
#takes button,#takes select{color:inherit;cursor:pointer;font:inherit;white-space:nowrap}
#takes button{border-radius:30px;padding:0 13px;background:#ffffff10;font-size:13px;min-height:34px;gap:7px}
#takes button:hover:not(:disabled){background:#ffffff20}
#takes button:focus-visible,#takes select:focus-visible{outline:2px solid var(--blue);outline-offset:2px}
#takes .tkHead,#takes .tkFoot,#takes .tkRail,#takes .tkChoice,#takes .tkName,#takes .tkData{display:flex;align-items:center;gap:10px}
#takes .tkHead,#takes .tkFoot{padding:15px 24px;flex:none}
#takes .tkHead{border-bottom:1px solid var(--line)}
#takes .tkName{min-width:0;flex:1}
#takes h2{font-size:18px;font-weight:600;white-space:nowrap}
#takeLabel{color:var(--sub);text-overflow:ellipsis;white-space:nowrap;overflow:hidden;font-size:13px}
#takes .tkName svg{width:23px;height:23px;flex:none;stroke:var(--blue)}
#takes button svg{width:16px;height:16px}
#takes #takeClose{padding:0;width:34px;flex:none}
#takes .tkBody{overflow:auto;overscroll-behavior:contain;min-height:0;scrollbar-width:thin}
#takes .tkViews{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:clamp(10px,1.2vw,22px);padding:22px 24px 14px}
#takes .tkCard{min-width:0;display:grid;grid-template-rows:auto 1fr auto;gap:12px;align-items:center}
#takes .tkChoice{gap:10px}
#takes .tkLetter{display:grid;place-items:center;width:26px;height:26px;border-radius:50%;font:600 14px -apple-system,BlinkMacSystemFont,Arial,sans-serif;background:#37373d;color:#ddd;flex:none}
#takes .tkCard[data-picked] .tkLetter{background:#007aff;color:white}
#takes select{border:1px solid transparent;background:transparent;border-radius:7px;padding:4px 6px;max-width:100%;min-width:0;font-size:15px}
#takes select:hover{background:#ffffff0d}
#takes option{background:#27272a;color:white}
#takes .tkChoice span:last-child{margin-left:auto;color:#69b6ff;font-size:12px;display:flex;gap:5px;align-items:center;white-space:nowrap}
#takes .tkChoice span:last-child svg{width:16px;height:16px;stroke-width:2.5}
#takes .tkCard:not([data-picked]) .tkChoice span:last-child{visibility:hidden}
#takes button.tkPick{border-radius:11px;align-self:stretch;overflow:hidden;position:relative;background:#060607;padding:0;width:100%;min-height:0;aspect-ratio:var(--takeRatio);max-height:max(172px,calc(90dvh - 362px));outline:1px solid #ffffff1a;outline-offset:0px;transition:outline-color .18s}
#takes button.tkPick:hover{outline-color:#ffffff80}
#takes button.tkPick[aria-pressed=true]{outline:2px solid #2997ff;outline-offset:2px}
#takes button.tkPick:focus-visible{outline:2px solid white;outline-offset:3px}
#takes .tkPick canvas{width:100%;height:100%;object-fit:contain;position:absolute;inset:0}
#takes .tkData{gap:0;justify-content:space-between;min-width:0}
#takes .tkData>span{display:flex;flex-direction:column;text-align:center;flex:1;min-width:0;font-size:12px;gap:4px;color:#9a9ba2}
#takes .tkData b{font-family:var(--mono,monospace);font-variant-numeric:tabular-nums;color:#ebebee;font-weight:500;letter-spacing:-.3px;font-size:clamp(12px,1vw,16px)}
#takes .tkData canvas{width:30%;height:70px;border-radius:10px;background:#0003}
#takes .tkRail{padding:10px 24px 18px;gap:12px}
#takes .tkRail button{padding:0;width:31px;background:none;flex:none}
#takes .tkRail button svg{width:18px;height:18px;stroke-width:1.65}
#takes #takePlay{color:#17171a;background:white;width:39px;height:39px}
#takes #takePlay:hover{background:#dadade}
#takes output,#takes .tkTime{font:12px var(--mono,monospace);font-variant-numeric:tabular-nums;letter-spacing:.2px}
#takes .tkTime{color:var(--sub)}
#takes #takeSpeed{font-size:13px;padding:4px}
#takes #takeLoop[aria-pressed=true]{color:var(--blue);background:#0984ff21}
#takes .tkFoot{border-top:1px solid var(--line);justify-content:flex-end}
#takes #takeApply{padding:0 19px;min-height:38px;background:#0071e3;color:white;font-weight:500;font-size:14px}
#takes #takeApply:hover{background:#1e89f6}
#takeNote{margin-right:auto;min-width:0;color:var(--sub);font-size:13px}
#takes #takeFocus{font-size:13px;max-width:185px;background:#ffffff0a;border:1px solid var(--line);padding:7px 8px}
#takes #takeSeek{--lime:#2997ff;flex:1;min-width:40px}
@media(max-width:1000px){
 #takes .tkData canvas{width:27%;height:54px}
 #takes .tkHead,#takes .tkFoot,#takes .tkViews,#takes .tkRail{padding-left:14px;padding-right:14px;gap:8px}
 #takes .tkChoice{gap:1px}
 #takes .tkChoice span:last-child{font-size:0}
 #takes .tkData>span{font-size:11px}
 #takes select{font-size:14px}
}
@media(max-width:740px){
 #takes{width:calc(100vw - 8px);max-height:calc(100dvh - 10px);border-radius:16px}
 #takes .tkHead,#takes .tkFoot,#takes .tkRail,#takes .tkViews{padding:10px 12px;gap:7px}
 #takes h2{font-size:16px}
 #takes .tkHead button{padding:0 9px;font-size:12px}
 #takes .tkName svg,#takeLabel,#takes .tkHead button svg,#takeReset{display:none}
 #takes #takeClose svg{display:block}
 #takes .tkFoot{gap:7px;flex-wrap:wrap;justify-content:space-between}
 #takes #takeFocus{max-width:54%;font-size:12px}
 #takeNote{font-size:12px;line-height:1.5;flex-basis:100%}
 #takes #takeApply{font-size:13px;padding:0 13px}
 #takes .tkRail{display:grid;grid-template-columns:1fr 28px 34px 28px 1fr 28px;gap:5px;border-top:1px solid var(--line)}
 #takes #takeSeek{grid-row:1;grid-column:1/-1;height:19px}
 #takes #takeClock{grid-column:1;grid-row:2}
 #takes #takePlay{width:34px;height:34px}
 #takes #takeSpeed{justify-self:end}
 #takes .tkTime{display:none}
 #takes .tkData canvas{display:none}
 #takes .tkChoice span:last-child{display:none}
 #takes .tkViews{gap:12px}
 #takes .tkViews:not(.tkTall){grid-template-columns:1fr;padding-block:14px}
 #takes .tkViews:not(.tkTall) .tkCard{grid-template-columns:minmax(0,1fr) minmax(114px,33%);grid-template-rows:auto auto;column-gap:10px;row-gap:2px;align-content:center}
 #takes .tkViews:not(.tkTall) .tkPick{grid-column:1;grid-row:1/3;max-height:clamp(90px,calc((100dvh - 301px)/3),28dvh);align-self:center}
 #takes .tkChoice{align-self:end;gap:2px}
 #takes .tkLetter{width:20px;height:20px;font-size:12px}
 #takes .tkChoice select{padding:2px;font-size:13px}
 #takes .tkViews:not(.tkTall) .tkData{align-self:start;padding-left:6px;gap:3px;flex-wrap:wrap;justify-content:flex-start}
 #takes .tkData>span{font-size:0;flex:none;gap:0;padding-right:4px}
 #takes .tkData>span b{font-size:11px;color:#d6d6dd}
 #takes .tkTall .tkChoice,#takes .tkTall .tkData{flex-direction:column;align-items:center;gap:4px}
 #takes .tkTall{padding-block:16px}
 #takes .tkTall .tkPick{max-height:40dvh}
}
@media(max-width:375px){#takes .tkHead button{font-size:11px;padding:0 6px}#takes h2{font-size:14px}#takes #takeClose{width:26px}#takes .tkHead{gap:4px}#takes .tkTall select{font-size:11px}}
`

// Top-down traces share the same metres-per-pixel scale across all three cameras.
function traceRenderer(shots, aspect) {
  const tracks = shots.map((s) => Array.from({ length: 51 }, (_, i) => pose(s, i / 50, aspect)))
  const xs = [],
    zs = []
  for (const { eye, target } of tracks.flat())
    for (const p of [eye, target]) {
      xs.push(p[0])
      zs.push(p[2])
    }
  const minX = Math.min(...xs),
    maxX = Math.max(...xs),
    minZ = Math.min(...zs),
    maxZ = Math.max(...zs)
  const scale = Math.min(94 / Math.max(0.01, maxX - minX), 50 / Math.max(0.01, maxZ - minZ))
  return (canvas, i, view) => {
    const ctx = canvas.getContext('2d'),
      w = canvas.width,
      h = canvas.height
    ctx.clearRect(0, 0, w, h)
    const xy = ([x, , z]) => [
      w / 2 + (x - (minX + maxX) / 2) * scale * 2,
      h / 2 + (z - (minZ + maxZ) / 2) * scale * 2,
    ]
    const [x, z] = xy(view.eye),
      [a, b] = xy(view.target)
    const angle = Math.atan2(b - z, a - x)
    const half = Math.atan(Math.tan((view.fov * Math.PI) / 360) * view.ratio)
    ctx.beginPath()
    ctx.moveTo(x, z)
    ctx.arc(x, z, Math.hypot(x - a, z - b), angle - half, angle + half)
    ctx.fillStyle = '#2997ff2e'
    ctx.fill()
    ctx.beginPath()
    for (const point of tracks[i]) ctx.lineTo(...xy(point.eye))
    ctx.strokeStyle = '#56b3ff'
    ctx.lineWidth = 3
    ctx.stroke()
    for (const [u, v, r, c] of [
      [a, b, 4, '#b6b9c2'],
      [x, z, 6, '#fff'],
    ]) {
      ctx.fillStyle = c
      ctx.beginPath()
      ctx.arc(u, v, r, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

function icon(path) {
  return (
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">' +
    path +
    '</svg>'
  )
}
const play = icon('<path fill="currentColor" d="M7 4L20 12L7 20Z"/>')
const pauseIcon = icon('<path fill="currentColor" d="M6 5h3v14H6zM15 5h3v14h-3z"/>')
const check = icon('<path d="m4 12 5 5L20 6"/>')
const markup = `
<style>${style}</style>
<div class="tkHead">
 <div class="tkName">${icon('<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M9 5v14M15 5v14"/>')}<h2 id="takeHeading">运镜对照</h2><span id="takeLabel"></span></div>
 <button id="takeExport" title="导出当前帧的三幅同步画面">${icon('<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>')}对照 JPG</button>
 <button id="takeGrid" title="把三种运镜的首帧、中帧和尾帧导出为一张 JPG">${icon('<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18"/>')}九宫格 JPG</button>
 <button id="takeClose" aria-label="关闭运镜对照">${icon('<path d="M5 5l14 14M19 5 5 19"/>')}</button>
</div>
<div class="tkBody"><div class="tkViews">
 ${letters
   .map(
     (k) => `
 <div class="tkCard">
   <div class="tkChoice"><label for="takeRig${k}" class="tkLetter">${k}</label>
    <select id="takeRig${k}" aria-label="方案 ${k} 运镜"></select>
    <span>${check}已选择</span>
   </div>
   <button id="take${k}" class="tkPick" aria-label="选择方案 ${k}"><canvas></canvas></button>
   <div class="tkData">
    <canvas width="228" height="140" aria-label="相机轨迹俯视图" title="俯视图 · 白点为机位，灰点为目标，蓝线为路径"></canvas>
    <span>焦距<b></b></span><span>目标距离<b></b></span><span>机位高度<b></b></span>
   </div>
 </div>`,
   )
   .join('')}
</div></div>
<div class="tkRail">
 <button id="takePrev" aria-label="上一帧" title="上一帧 (←)">${icon('<path d="M5 5v14M19 5 8 12l11 7Z"/>')}</button>
 <button id="takePlay" aria-label="同步播放">${play}</button>
 <button id="takeNext" aria-label="下一帧" title="下一帧 (→)">${icon('<path d="M19 5v14M5 5l11 7-11 7Z"/>')}</button>
 <output id="takeClock" for="takeSeek" aria-live="off"></output>
 <input id="takeSeek" type="range" min="0" step="1" aria-label="同步预览时间轴">
 <span class="tkTime"></span>
 <select id="takeSpeed" aria-label="预览速度"><option value=".25">0.25×</option><option value=".5">0.5×</option><option value="1" selected>1×</option><option value="2">2×</option></select>
 <button id="takeLoop" aria-label="循环播放" aria-pressed="true" title="循环播放">${icon('<path d="M16 2l4 4-4 4M4 11V9a3 3 0 013-3h13M8 22l-4-4 4-4M20 13v2a3 3 0 01-3 3H4"/>')}</button>
</div>
<div class="tkFoot">
 <span role="status" id="takeNote">点画面选择方案。应用后保留走位和台词。</span>
 <select id="takeFocus" aria-label="当前方案跟随目标"></select>
 <button id="takeReset">重置方案</button><button id="takeApply"></button>
</div>
`

async function exportSheet({ project, index, clock, blocks, ids, shots, selected, stage, dialog, report }) {
  const { aspect } = project
  const sheet = takeLayout(aspect, blocks.length)
  const canvas = document.createElement('canvas')
  canvas.width = sheet.width
  canvas.height = sheet.height
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#131315'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  const text = (s, x, y, size, fill = '#efeff4', max = canvas.width - 370) => {
    ctx.fillStyle = fill
    ctx.font = '500 ' + size + 'px system-ui, "Microsoft YaHei", sans-serif'
    ctx.fillText(s, x, y, max)
  }
  text('Lenspath', 42, 78, 48)
  text(project.title + '    /    ' + two(index + 1) + '   ' + project.shots[index].name, 304, 76, 35)
  text(aspect + '    ·    24 fps', 42, 121, 24, '#aab1bb')
  ids.forEach((id, i) => {
    const actor = project.actors.find((a) => a.id === shots[i].focus)
    text(
      letters[i] +
        '    ' +
        names[id] +
        (i === selected ? '     ✓' : '') +
        (actor ? '   ·   ' + actor.name : ''),
      sheet.x(i),
      175,
      32,
      i === selected ? '#59b7ff' : '#eee',
      sheet.w,
    )
  })
  for (const [r, frame] of blocks.entries()) {
    const { phase, time } = clock.at(frame)
    for (const [i, s] of shots.entries()) {
      report('正在导出 ' + (r * 3 + i + 1) + ' / ' + blocks.length * 3)
      await new Promise((resolve) => setTimeout(resolve, 10))
      if (!dialog.open) return
      const image = stage.snapshot(s, phase, aspect, time, 1100)
      const x = sheet.x(i),
        top = sheet.y(r)
      ctx.drawImage(image, x, top, sheet.w, sheet.h)
      image.width = 0
      text(
        frameTime(frame / fps) + '     ·     ' + +cameraAt(s, phase).lens.toFixed(1) + ' mm',
        x,
        top + sheet.h + 39,
        23,
        '#afb4bd',
      )
    }
  }
  const jpg = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.95))
  if (!jpg) throw Error('浏览器无法编码 JPG')
  if (!dialog.open) return
  save(
    jpg,
    project.title +
      '-' +
      two(index + 1) +
      '-' +
      (blocks.length > 1 ? '九宫格' : '运镜对照-' + blocks[0]) +
      '.jpg',
  )
  report(blocks.length > 1 ? '已导出三组首帧、中帧和尾帧。' : '已导出当前帧的三个运镜方案。')
}

export function setupTakes(api) {
  return () => {
    if (document.querySelector('#takes[open]')) return
    api.pause()
    const { project, index, stage, phase = 0 } = api.get()
    if (!stage) return api.notify('开启 WebGL 2 后可以对照三种运镜。')
    const source = project.shots[index],
      { aspect } = project
    const clock = takeClock(project, index)
    const last = clock.count - 1
    const dialog = document.createElement('dialog')
    dialog.id = 'takes'
    dialog.setAttribute('aria-labelledby', 'takeHeading')
    dialog.innerHTML = markup
    document.body.append(dialog)
    const el = (id) => dialog.querySelector('#take' + id)
    const views = dialog.querySelector('.tkViews')
    views.style.setProperty('--takeRatio', String(aspects[aspect]))
    views.classList.toggle('tkTall', aspects[aspect] < 1)
    const cards = [...dialog.querySelectorAll('.tkCard')]
    const rigs = letters.map((k) => el('Rig' + k))
    const seek = el('Seek')
    const follow = el('Focus')
    // undefined inherits the source's target. null explicitly releases a tracking shot.
    const targets = [undefined, null, ...project.actors.filter((a) => a.visible)]
    const picks = [0, 0, 0]
    const report = (message) => (el('Note').textContent = message)
    let ids = [...defaults],
      chosen = 0,
      shots,
      trace
    let frame = clock.at(phase * clock.count).frame
    let playing = false,
      loop = true,
      anim = 0,
      refresh = 0,
      settle = 0,
      origin = 0,
      fast = 416,
      busy = false
    el('Label').textContent = two(index + 1) + '  ' + source.name + '   ·   ' + aspect
    dialog.querySelector('.tkTime').textContent = frameTime(clock.count / fps)
    seek.max = String(last)
    function pick(i) {
      chosen = i
      cards.forEach((c, n) => {
        c.toggleAttribute('data-picked', i === n)
        el(letters[n]).setAttribute('aria-pressed', String(n === i))
      })
      follow.replaceChildren()
      targets.forEach((actor, n) =>
        follow.add(
          new Option(
            letters[i] + ' · ' + (actor ? '跟随 ' + actor.name : n === 0 ? '沿用原跟随' : '不跟随'),
            n,
          ),
        ),
      )
      follow.value = String(picks[i])
      el('Apply').textContent = api.example
        ? '用方案 ' + letters[i] + ' 创建工程'
        : unchanged(i)
          ? '保留原镜头'
          : '应用方案 ' + letters[i]
    }
    function unchanged(i) {
      return ids[i] === 'original' && shots[i].focus === source.focus
    }
    function rebuild(i) {
      shots = takeShots(
        source,
        ids,
        picks.map((n) => targets[n]),
      )
      trace = traceRenderer(shots, aspect)
      rigs.forEach((r, n) => (r.value = ids[n]))
      pick(i)
    }
    function stop() {
      playing = false
      cancelAnimationFrame(anim)
      el('Play').innerHTML = play
      el('Play').setAttribute('aria-label', '同步播放')
    }
    function render(quick = false) {
      if (!dialog.open || busy) return
      const { phase, time } = clock.at(frame)
      const started = performance.now()
      const size = quick
        ? fast
        : Math.round(
            clamp(
              Math.max(cards[0].offsetWidth, cards[0].offsetHeight) * Math.min(2, devicePixelRatio),
              600,
              1120,
            ),
          )
      seek.value = String(frame)
      seek.style.setProperty('--pos', (100 * frame) / Math.max(1, last) + '%')
      el('Clock').textContent = frameTime(frame / fps)
      try {
        if (!api.get().stage) throw Error('三维引擎不可用。')
        for (const [i, s] of shots.entries()) {
          const c = cards[i]
          const image = stage.snapshot(s, phase, aspect, time, size)
          const before = c.querySelector('.tkPick canvas')
          before.replaceWith(image)
          before.width = 0
          const lens = +cameraAt(s, phase).lens.toFixed(1)
          const view = pose(s, phase, aspect)
          const distance = Math.hypot(...view.eye.map((v, k) => v - view.target[k]))
          const [f, d, y] = c.querySelectorAll('b')
          f.textContent = lens + ' mm'
          d.textContent = distance.toFixed(1) + ' m'
          y.textContent = view.eye[1].toFixed(2) + ' m'
          trace(c.querySelector('.tkData canvas'), i, view)
        }
        if (quick) {
          const cost = performance.now() - started
          fast = clamp(fast + (cost > 49 ? -48 : cost < 28 ? 24 : 0), 272, 544)
        }
        el('Export').disabled = el('Grid').disabled = el('Apply').disabled = false
      } catch (error) {
        stop()
        report('预览失败，' + error.message)
        el('Export').disabled = el('Grid').disabled = el('Apply').disabled = true
      }
    }
    function request(quick = false) {
      cancelAnimationFrame(refresh)
      clearTimeout(settle)
      refresh = requestAnimationFrame(() => render(quick || playing))
      if (quick) setTimeoutHQ()
    }
    function setTimeoutHQ() {
      settle = setTimeout(() => {
        if (!playing) request()
      }, 160)
    }
    function seekTo(n, quick = false) {
      stop()
      frame = clock.at(n).frame
      seek.value = String(frame)
      request(quick)
    }
    function start() {
      if (busy) return
      if (playing) {
        stop()
        request()
        return
      }
      if (frame === last) frame = 0
      playing = true
      cancelAnimationFrame(refresh)
      clearTimeout(settle)
      el('Play').innerHTML = pauseIcon
      el('Play').setAttribute('aria-label', '暂停')
      const rate = (fps * Number(el('Speed').value)) / 1000
      origin = performance.now() - frame / rate
      let previous = -1
      const tick = (now) => {
        if (!dialog.open || !playing) return
        const next = Math.max(0, Math.floor((now - origin) * rate))
        if (!loop && next > last) return seekTo(last)
        frame = next % clock.count
        if (frame !== previous) {
          previous = frame
          render(true)
        }
        if (playing) anim = requestAnimationFrame(tick)
      }
      anim = requestAnimationFrame(tick)
    }
    rigs.forEach((r, i) => {
      for (const [id, label] of Object.entries(names)) r.add(new Option(label, id))
      r.onchange = () => {
        ids[i] = r.value
        rebuild(i)
        request()
      }
      el(letters[i]).onclick = () => pick(i)
    })
    follow.onchange = () => {
      picks[chosen] = Number(follow.value)
      rebuild(chosen)
      request()
    }
    seek.oninput = () => seekTo(Number(seek.value), true)
    seek.onchange = () => request()
    el('Prev').onclick = () => seekTo(frame - 1)
    el('Next').onclick = () => seekTo(frame + 1)
    el('Play').onclick = start
    el('Loop').onclick = () => {
      loop = !loop
      el('Loop').setAttribute('aria-pressed', String(loop))
    }
    el('Speed').onchange = () => {
      if (playing) {
        stop()
        start()
      }
    }
    el('Reset').onclick = () => {
      ids = [...defaults]
      picks.fill(0)
      rebuild(0)
      seekTo(0)
    }
    el('Apply').onclick = () => {
      stop()
      if (api.example || !unchanged(chosen)) {
        const next = structuredClone(project)
        next.shots[index] = shots[chosen]
        try {
          api.apply(next, index)
        } catch (error) {
          report(error.message)
          return
        }
      }
      dialog.close()
    }
    async function exportJPEG(blocks) {
      stop()
      if (busy) return
      busy = true
      const controls = dialog.querySelectorAll('button:not(#takeClose),select,input')
      for (const el of controls) el.disabled = true
      try {
        await exportSheet({
          project,
          index,
          clock,
          blocks,
          ids,
          shots,
          selected: chosen,
          stage,
          dialog,
          report,
        })
      } catch (error) {
        report('导出失败，' + error.message)
      } finally {
        busy = false
        for (const el of controls) el.disabled = false
        if (dialog.open) request()
      }
    }
    el('Export').onclick = () => exportJPEG([frame])
    el('Grid').onclick = () => exportJPEG(clock.grid)
    el('Close').onclick = () => dialog.close()
    dialog.onkeydown = (e) => {
      if (busy || e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.target.tagName === 'SELECT') return
      const action = {
        ArrowLeft: () => seekTo(frame - 1, true),
        ArrowRight: () => seekTo(frame + 1, true),
        Digit1: () => pick(0),
        Digit2: () => pick(1),
        Digit3: () => pick(2),
        Space: start,
      }[e.code]
      if (!action) return
      e.preventDefault()
      if (e.code !== 'Space' || !e.repeat) action()
    }
    const visibility = () => {
      if (document.hidden && playing) {
        stop()
        request()
      }
    }
    const resize = () => {
      if (!playing) request()
    }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('resize', resize)
    dialog.onclose = () => {
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('resize', resize)
      stop()
      clearTimeout(settle)
      cancelAnimationFrame(refresh)
      dialog.remove()
      api.close()
    }
    dialog.showModal()
    rebuild(0)
    el('Play').focus()
    request()
  }
}
