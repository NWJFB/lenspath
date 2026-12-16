import {
  actorPose,
  cameraAt,
  cameraFields,
  clamp,
  controls,
  frameTime,
  limit,
  mark,
  movement,
  two,
  wrap,
} from './model.js'

const FPS = 24
const ids = 'ABCD'
const tints = ['#c3fa65', '#80d5ff', '#ffc48d', '#cca3ff']
const startCuts = () => [{ frame: 0, cam: 0 }]
const selected = (cuts, frame) => cuts.findLastIndex((c) => c.frame <= frame)
const frames = (shot) => Math.round(shot.duration * FPS)

function aim(shot, actor) {
  if (actor) {
    shot.focus = actor.id
    mark(shot, actor)
  } else delete shot.focus
}

// Pick the side of the dialogue axis nearest the original camera for both close-ups.
export function cameraBank(project, index) {
  const master = structuredClone(project.shots[index])
  const cast = project.actors.filter((a) => a.visible)
  const original = cameraAt(master, 0.5)
  const pair = cast.slice(0, 2).map((a) => actorPose(a, master, 0.5))
  const duo = pair.length === 2 && Math.hypot(pair[1].x - pair[0].x, pair[1].z - pair[0].z) > 0.2
  const axis = duo
    ? (Math.atan2(pair[1].x - pair[0].x, pair[1].z - pair[0].z) * 180) / Math.PI
    : original.azimuth
  const side = wrap(original.azimuth - axis) >= 0 ? 1 : -1
  const front = (pair[0]?.yaw ?? 0) + (['explorer', 'partner'].includes(cast[0]?.asset) ? 180 : 0)
  const rig = (actor, lens, distance, azimuth, elevation, height) => {
    const shot = structuredClone(master)
    delete shot.keys
    delete shot.cameraTrim
    aim(shot, actor)
    const scale = (actor?.height ?? 1.9) / 1.9
    const crop = project.aspect === '2.39:1' ? 1.34 : 1
    return Object.assign(shot, {
      motion: 'still',
      lens,
      distance: clamp(Math.round(distance * scale * crop * 10) / 10, 1.5, 24),
      targetY: clamp(Math.round(height * scale * 20) / 20, 0.5, 1.9),
      azimuth: wrap(Math.round(azimuth)),
      elevation,
    })
  }
  const one = cast[0]
  const low = rig(one, 40, 5.5, front + 54, -4, 1)
  const detail = rig(one, 55, 3.5, front - 12, 3, 1.42)
  if (project.set === 'studio' && cast.length === 1) {
    // Motion Lab fits the source to the take's reach, which can exceed a
    // standing person's height. Keep that margin on the low action camera.
    const span = original.distance / original.lens
    low.targetY = master.targetY
    low.distance = clamp(Math.max(low.distance, 6.3, Math.ceil(11 * low.lens * span) / 10), 1.5, 24)
    detail.targetY = clamp(Math.round(one.height * 0.83 * 20) / 20, 0.5, 1.9)
    detail.distance = clamp(Math.max(detail.distance, 4, Math.ceil(6 * detail.lens * span) / 10), 1.5, 24)
  }
  return [
    master,
    duo ? rig(one, 58, 3.6, axis + side * 27, 2, 1.48) : low,
    duo ? rig(cast[1], 58, 3.6, axis + 180 - side * 27, 2, 1.48) : detail,
    rig(
      cast.length === 1 ? one : null,
      30,
      project.aspect === '9:16' && duo ? 14 : 8.6,
      original.azimuth - 34,
      43,
      1,
    ),
  ]
}

// Editing a cut replaces its angle up to the next cut. Never leave a zero-length
// or same-angle transition. A full project still permits replacement and deletion.
export function switchAt(cuts, frame, cam, capacity) {
  const active = selected(cuts, frame)
  if (cuts[active].cam === cam) return cuts
  const next = cuts.slice()
  if (next[active].frame === frame) next[active] = { frame, cam }
  else next.splice(active + 1, 0, { frame, cam })
  const merged = next.filter((cut, i) => !i || cut.cam !== next[i - 1].cam)
  return merged.length > capacity ? null : merged
}

export function moveCut(cuts, i, target, count) {
  if (i <= 0 || i >= cuts.length) return cuts
  const frame = clamp(Math.round(target), cuts[i - 1].frame + 1, (cuts[i + 1]?.frame ?? count) - 1)
  if (frame === cuts[i].frame) return cuts
  const next = cuts.slice()
  next[i] = { ...next[i], frame }
  return next
}

export function trialCuts(count, capacity) {
  const angles = count >= 8 * FPS ? [0, 1, 2, 3, 0] : count >= 4 * FPS ? [0, 1, 2, 3] : [0, 1, 2]
  const sequence = angles.slice(0, Math.min(capacity, Math.max(1, Math.floor(count / 18))))
  return sequence.map((cam, i) => ({ cam, frame: Math.round((i * count) / sequence.length) }))
}

// Retain the full source curves. Repeated cuts compose on the original time
// domain so easing, actor blocking, follow targets and keyframes stay continuous.
export function cutShots(bank, cuts) {
  const count = frames(bank[0])
  return cuts.map(({ frame, cam }, i) => {
    const s = structuredClone(bank[cam])
    const end = cuts[i + 1]?.frame ?? count
    if (cuts.length > 1) {
      const trim = ([lo, hi] = [0, 1]) => [
        frame === 0 ? lo : lo + ((hi - lo) * frame) / count,
        end === count ? hi : lo + ((hi - lo) * end) / count,
      ]
      s.trim = trim(s.trim)
      if (s.keys || s.motion !== 'still' || s.cameraTrim) s.cameraTrim = trim(s.cameraTrim)
    }
    s.duration = (end - frame) / FPS
    if (cam || cuts.length > 1)
      s.name =
        s.name
          .replace(/ · [A-D]$/, '')
          .slice(0, 26)
          .replace(/[\ud800-\udbff]$/, '')
          .trimEnd() +
        ' · ' +
        ids[cam]
    return s
  })
}

const styles = `
#multicam {width:min(96vw,1520px);height:min(94dvh,1030px);max-width:100vw;max-height:100dvh;padding:0;font-size:13px;overflow:auto;scrollbar-width:thin}
#multicam::backdrop{background:#030407da}
#multicam .mc-app {display:grid;grid-template-columns:minmax(0,1fr) 262px;grid-template-rows:auto minmax(286px,1fr) auto auto;grid-template-areas:"head head" "grid settings" "bar bar" "foot foot";height:100%}
#multicam .mc-head {grid-area:head;padding:10px 16px;border-bottom:1px solid var(--stroke)}
#multicam .mc-head strong{font-size:16px;white-space:nowrap}
#multicam .mc-head .tabs button{padding:0 14px}
#multicam #mcTitle {color:var(--mute);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
#multicam #mcGrid {grid-area:grid;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:repeat(2,minmax(0,1fr));gap:7px;padding:10px;background:#0e0e10;min-height:0}
#multicam #mcGrid.single{grid-template-columns:1fr;grid-template-rows:1fr}
#multicam [data-switch]{position:relative;padding:0;overflow:hidden;min-height:0;border:1px solid #43444b;background:#07080a;isolation:isolate}
#multicam [data-switch] canvas{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;z-index:-1}
#multicam [data-switch]:hover{border-color:#b9c2cc}
#multicam [data-switch][aria-pressed=true]{box-shadow:inset 0 0 0 2px var(--lime);border-color:var(--lime)}
#multicam .mc-id,#multicam .mc-on,#multicam .mc-meta {position:absolute;display:flex;align-items:center;gap:7px;border-radius:4px;color:#fff;background:#101115cf;font-size:12px;line-height:23px;white-space:nowrap}
#multicam .mc-id {left:10px;top:10px;padding-right:8px}
#multicam .mc-id b {width:23px;background:var(--tint);color:#12131a;font:700 14px/23px var(--mono);border-radius:4px}
#multicam .mc-on {right:10px;top:10px;background:var(--lime);color:#1a2412;padding:0 7px;font-weight:600}
#multicam .mc-meta {left:10px;bottom:10px;padding:0 7px;font:12px/22px var(--mono)}
#multicam .mc-settings {grid-area:settings;display:flex;flex-direction:column;gap:13px;padding:17px;border-left:1px solid var(--stroke);overflow:auto;scrollbar-width:thin}
#multicam .mc-settings .tabs button{font:600 15px var(--mono)}
#multicam .mc-settings .tabs button[aria-pressed=true]{color:var(--tint)}
#multicam #mcSettingsTitle{font-size:14px}
#multicam .mc-help {color:var(--mute);line-height:1.65;font-size:12px}
#multicam .mc-params{display:grid;gap:10px}
#multicam .mc-params label {display:grid;grid-template-columns:52px 1fr 58px;gap:6px;align-items:center}
#multicam .mc-params output{text-align:right;font:13px var(--mono)}
#multicam .mc-params input:disabled {opacity:.4;cursor:default}
#multicam select{background:var(--soft);border:1px solid #3d4047;border-radius:5px;padding:5px;font:inherit;color:var(--fg)}
#multicam #mcFollow {grid-column:2/4}
#multicam #mcRestore:not(:disabled){color:var(--lime)}
#multicam .mc-bar{grid-area:bar;border-block:1px solid var(--stroke);background:#141519;padding:10px 18px 14px}
#multicam .mc-tools{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin:0 0 12px}
#multicam .mc-tools button{color:#dddde1}
#multicam #mcPlay{background:var(--fg);color:var(--bg);width:36px}
#multicam .mc-time{display:flex;align-items:center;gap:9px;margin:0 8px;font:14px var(--mono);white-space:nowrap;color:var(--mute)}
#multicam #mcTime{color:var(--lime);font-size:17px}
#multicam .mc-track{position:relative;margin:0 5px;height:56px;font:11px var(--mono)}
#multicam #mcCuts{display:flex;position:absolute;inset:18px 0 0;overflow:hidden;border-radius:5px}
#multicam #mcCuts span{display:flex;align-items:center;gap:9px;color:var(--tint);padding-left:0;overflow:hidden;white-space:nowrap;background:color-mix(in srgb,var(--tint) 17%,#121317);border-block:2px solid transparent;box-shadow:inset 2px 0 var(--tint)}
#multicam #mcCuts span.current{border-top-color:var(--tint);background:color-mix(in srgb,var(--tint) 30%,#121317)}
#multicam #mcCuts b{margin-left:9px;font-size:14px}
#multicam #mcRuler{display:flex;justify-content:space-between;color:var(--mute)}
#multicam #mcHead{position:absolute;top:2px;bottom:-4px;width:2px;background:#fff;box-shadow:0 1px 4px #000b;transform:translateX(-50%)}
#multicam #mcHead:before{content:"";position:absolute;left:-5px;width:12px;height:14px;clip-path:polygon(0 0,100% 0,100% 58%,50% 100%,0 58%);background:white}
#multicam #mcSeek{position:absolute;inset:0 -6px;width:calc(100% + 12px);height:100%;opacity:0}
#multicam .mc-track:focus-within{outline:1px solid #777;outline-offset:5px}
#multicam #mcHandles button{position:absolute;bottom:0;transform:translateX(-50%);height:38px;width:16px;padding:0;border-radius:3px;cursor:ew-resize;touch-action:none}
#multicam #mcHandles button:after{content:"";height:15px;width:2px;border-inline:2px solid #fff9;border-radius:1px}
#multicam #mcHandles button:hover,#multicam #mcHandles button.dragging{background:#ffffff36}
#multicam #mcHandles button:hover:after,#multicam #mcHandles button.dragging:after{border-color:white}
#multicam .mc-foot{grid-area:foot;padding:11px 16px}
#multicam #mcHint {color:#b7b8bd;min-width:0}
#multicam #mcHint.warning{color:#ffc48d}
#multicam #mcApply{white-space:nowrap}
#multicam .mc-alt {border:1px solid #474950;color:var(--fg);white-space:nowrap}
#multicam .mc-tip {padding-top:12px;border-top:1px solid var(--stroke);margin-top:auto}
#multicam .mc-tip b {color:var(--fg);font-weight:500}
#multicam .mc-actions{display:flex;gap:4px;margin-left:auto}
#multicam #mcReview{overflow:auto}
#multicam #mcReview button{display:flex;width:100%;justify-content:flex-start;gap:10px;font:13px var(--mono);min-height:34px}
#multicam #mcReview button span {margin-left:auto}
#multicam #mcReview button b {color:var(--tint)}
#multicam #mcReview button[aria-pressed=true]{background:var(--soft);color:white}
@media(max-width:900px){
  #multicam .mc-app{grid-template-columns:minmax(0,1fr) 230px}
  #multicam .mc-settings{padding:12px}
  #multicam .mc-tools{gap:3px}
  #multicam .mc-tools button{padding:0 5px}
  #multicam .mc-id,#multicam .mc-meta{left:5px}
  #multicam .mc-id,#multicam .mc-on{top:5px}
  #multicam .mc-on{right:5px}
  #multicam .mc-meta{bottom:5px}
}
@media(max-width:740px){
  #multicam {width:100vw;height:100dvh;border:0;border-radius:0}
  #multicam .mc-app{height:auto;min-height:100%;grid-template-columns:100%;grid-template-rows:auto clamp(228px,42dvh,480px) auto auto 1fr;grid-template-areas:"head" "grid" "bar" "foot" "settings"}
  #multicam .mc-settings {border:0;border-top:1px solid var(--stroke);overflow:visible}
  #multicam .mc-head{padding:6px 8px;gap:4px}
  #multicam .mc-head strong{font-size:14px}
  #multicam .mc-head .tabs button{padding:0 8px}
  #multicam .mc-head .sep,#multicam #mcTitle,#multicam .mc-optional{display:none}
  #multicam #mcGrid{padding:5px;gap:5px}
  #multicam .mc-bar{padding:8px}
  #multicam .mc-actions{width:100%;justify-content:space-between}
  #multicam .mc-tools{justify-content:space-between;margin-bottom:8px}
  #multicam .mc-time{font-size:11px;gap:3px;margin:0}
  #multicam #mcTime{font-size:14px}
  #multicam .mc-foot{flex-wrap:wrap;justify-content:flex-end;padding:10px}
  #multicam #mcHint{flex:1 1 120px;font-size:12px}
  #multicam #mcApply{padding:0 10px}
  #multicam .mc-id,#multicam .mc-meta,#multicam .mc-on{font-size:10px;line-height:19px}
  #multicam .mc-id b{width:19px;line-height:19px}
}
`

const icon = (d) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`
const playIcon = icon('M6 4 20 12 6 20Z')
const pauseIcon = icon('M6 4H9V20H6Z M15 4H18V20H15Z')
function markup() {
  return `<style>${styles}</style>
  <div class="mc-app">
    <div class="mc-head line">
      <strong id="mcLabel">多机位导演台</strong><div class="sep"></div><span id="mcTitle"></span>
      <div class="grow"></div>
      <div class="tabs">
        <button id="mcLive">${icon('M3 3H10V10H3Z M14 3H21V10H14Z M3 14H10V21H3Z M14 14H21V21H14Z')}四机导播</button>
        <button id="mcPreview">${playIcon}成片回放</button>
      </div>
      <button id="mcClose" title="退出，放弃未应用的修改 (Esc)" aria-label="关闭导演台">${icon('M6 6 18 18 M18 6 6 18')}</button>
    </div>
    <div id="mcGrid">${tints
      .map(
        (tint, i) => `
      <button data-switch="${i}" style="--tint:${tint}" title="切至 ${ids[i]} 机位 (${i + 1})">
        <canvas></canvas><span class="mc-id"><b>${ids[i]}</b><span></span></span>
        <span class="mc-on">主画面</span><span class="mc-meta"></span>
      </button>`,
      )
      .join('')}
    </div>
    <div class="mc-settings">
      <div id="mcSettingsTitle" class="line"><strong>机位设置</strong><span class="grow"></span><button id="mcRestore">恢复默认</button></div>
      <div id="mcTabs" class="tabs">${tints.map((tint, i) => `<button data-rig="${i}" style="--tint:${tint}" title="设置 ${ids[i]} 机位">${ids[i]}</button>`).join('')}</div>
      <div id="mcParams" class="mc-params">
        <label>跟随<select id="mcFollow"></select></label>
        ${cameraFields
          .map((field) => {
            const [label, min, max, step] = controls[field]
            return `<label>${label}<input type="range" data-field="${field}" min="${min}" max="${max}" step="${step}"><output></output></label>`
          })
          .join('')}
      </div>
      <div id="mcNote" class="mc-help"></div>
      <div id="mcReview" hidden></div>
      <div class="mc-tip mc-help" id="mcGuide"></div>
    </div>
    <div class="mc-bar">
      <div class="mc-tools">
        <button id="mcPrev" title="上一帧 (←)" aria-label="上一帧">${icon('M5 5V19 M18 5 8 12 18 19Z')}</button>
        <button id="mcPlay" title="播放或暂停 (空格)" aria-label="播放">${playIcon}</button>
        <button id="mcNext" title="下一帧 (→)" aria-label="下一帧">${icon('M19 5V19 M6 5 16 12 6 19Z')}</button>
        <div class="mc-time"><output id="mcTime"></output> / <span id="mcTotal"></span></div>
        <select id="mcSpeed" aria-label="播放速度"><option value="0.25">0.25×</option><option value="0.5">0.5×</option><option value="1" selected>1×</option></select>
        <span class="mc-optional mc-help">24 fps</span>
        <div class="mc-actions">
          <button id="mcAuto" class="mc-alt" title="自动编排切点，替换当前剪辑，可撤销">${icon('M4 16 16 4 20 8 8 20Z M13 7 17 11 M5 3V9 M2 6H8 M18 15V21 M15 18H21')}一键试剪</button>
          <button id="mcUndo" title="撤销切点 (Ctrl+Z)">${icon('M9 4 3 10 9 16 M4 10H15Q21 10 21 19')}撤销</button>
          <button id="mcRemove" title="删除当前片段起点，延长前一段 (Delete)">删除切点</button>
          <button id="mcReset" title="清除所有切点，恢复 A 机位">重置</button>
        </div>
      </div>
      <div class="mc-track">
        <div id="mcRuler"></div><div id="mcCuts"></div><div id="mcHead"></div>
        <input id="mcSeek" type="range" min="0" step="1" aria-label="定位到帧">
        <div id="mcHandles"></div>
      </div>
    </div>
    <div class="mc-foot line">
      <div id="mcHint" class="grow" role="status"></div>
      <button class="mc-alt" id="mcCancel">取消</button>
      <button class="primary" id="mcApply"></button>
    </div>
  </div>`
}

export function setupMulticam({ get, pause, apply, notify, close }) {
  return function open() {
    if (document.getElementById('multicam')) return
    const { project: source, index, stage } = get()
    if (!stage) return notify('3D 场景尚未就绪，请稍后再试')
    pause()
    const project = structuredClone(source)
    const shot = project.shots[index]
    const count = frames(shot)
    const offset = project.shots.slice(0, index).reduce((n, s) => n + frames(s), 0)
    const capacity = limit - project.shots.length + 1
    const defaults = cameraBank(project, index)
    const bank = structuredClone(defaults)
    const cast = project.actors.filter((a) => a.visible)
    const names = ['原镜头', cast.length > 1 ? '正打' : '低角度', cast.length > 1 ? '反打' : '近景', '俯拍']
    let cuts = startCuts(),
      frame = 0,
      rig = 0,
      playing = false,
      preview = false
    let clock, animation, renderRequest, messageTimer
    const undo = []
    const dialog = document.createElement('dialog')
    dialog.id = 'multicam'
    dialog.setAttribute('aria-labelledby', 'mcLabel')
    dialog.innerHTML = markup()
    const $ = (id) => dialog.querySelector('#mc' + id)
    const all = (selector) => Array.from(dialog.querySelectorAll(selector))
    const screens = all('[data-switch]')
    const tabs = all('[data-rig]')
    const fields = all('[data-field]')
    const pressed = (el, on) => el.setAttribute('aria-pressed', String(on))
    const current = () => selected(cuts, frame)
    const cam = () => cuts[current()].cam

    $('Title').textContent = two(index + 1) + '  /  ' + shot.name + '  ·  ' + project.aspect
    $('Total').textContent = frameTime(count / FPS)
    $('Seek').max = count - 1
    $('Seek').style.width = `calc(${(100 * (count - 1)) / count}% + 12px)`
    $('Follow').add(new Option('场景中心', ''))
    for (const actor of project.actors)
      $('Follow').add(new Option(actor.name + (actor.visible ? '' : '（隐藏）'), actor.id))
    const ticks = Math.min(4, count)
    for (let i = 0; i <= ticks; i++) {
      const stamp = document.createElement('span')
      stamp.textContent = frameTime(Math.round((count * i) / ticks) / FPS).slice(3)
      $('Ruler').append(stamp)
    }
    function hint(warning = '') {
      clearTimeout(messageTimer)
      $('Hint').classList.toggle('warning', !!warning)
      $('Hint').textContent =
        warning || `${cuts.length} / ${capacity} 镜 · ${count} 帧 · 仅替换第 ${index + 1} 镜`
      if (warning) messageTimer = setTimeout(() => hint(), 3400)
    }

    // The inspector has its own selection. Editing a lens must never write a cut.
    function inspect(i) {
      rig = i
      tabs.forEach((tab, k) => pressed(tab, k === i))
      $('Follow').value = bank[i].focus ?? ''
      $('Follow').disabled = $('Restore').disabled = i === 0
      $('Note').textContent =
        i === 0
          ? 'A 保留原镜头设置（' + movement(shot) + '）。选 B、C、D 可独立调节参数。'
          : '调整会更新所有 ' + ids[i] + ' 机位片段。切换设置页不会增加切点。'
      const at = cameraAt(bank[i], frame / count)
      for (const field of fields) {
        const key = field.dataset.field
        field.disabled = i === 0
        field.value = at[key]
        field.style.setProperty('--pos', (100 * (field.value - field.min)) / (field.max - field.min) + '%')
        field.nextElementSibling.textContent = +at[key].toFixed(2) + controls[key][4]
      }
    }

    // Dragging a boundary is a rolling edit. Both neighbours retain at least
    // one frame, and the entire drag becomes a single undo step.
    let drag
    function handleCut(handle, i) {
      handle.onpointerdown = (e) => {
        if (drag || e.button !== 0 || preview) return
        handle.setPointerCapture(e.pointerId)
        handle.classList.add('dragging')
        drag = { id: e.pointerId, start: e.clientX, width: $('Cuts').clientWidth, original: cuts }
        seek(cuts[i].frame, true)
      }
      handle.onpointermove = (e) => {
        if (drag?.id !== e.pointerId) return
        const target = drag.original[i].frame + ((e.clientX - drag.start) * count) / drag.width
        const next = moveCut(drag.original, i, target, count)
        if (next[i].frame === cuts[i].frame) return
        cuts = next
        timeline()
        seek(cuts[i].frame, true)
      }
      handle.onlostpointercapture = (e) => {
        if (drag?.id !== e.pointerId) return
        handle.classList.remove('dragging')
        if (cuts !== drag.original) undo.push(drag.original)
        drag = null
        timeline()
        seek(cuts[i].frame)
      }
      handle.onkeydown = (e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
        e.preventDefault()
        e.stopPropagation()
        change(moveCut(cuts, i, cuts[i].frame + (e.key === 'ArrowLeft' ? -1 : 1), count))
        seek(cuts[i].frame)
        $('Handles').children[i - 1].focus({ preventScroll: true })
      }
    }
    function timeline() {
      $('Cuts').replaceChildren()
      $('Review').replaceChildren()
      if (!drag) $('Handles').replaceChildren()
      cuts.forEach(({ frame: f, cam: k }, i) => {
        const length = (cuts[i + 1]?.frame ?? count) - f
        const block = document.createElement('span')
        block.style.width = (100 * length) / count + '%'
        block.style.setProperty('--tint', tints[k])
        block.innerHTML = `<b>${ids[k]}</b>${length} f`
        $('Cuts').append(block)
        const row = document.createElement('button')
        row.style.setProperty('--tint', tints[k])
        row.innerHTML = `<b>${ids[k]}</b> ${frameTime(f / FPS)} <span>${length} f</span>`
        row.onclick = () => seek(f)
        $('Review').append(row)
        if (i && !preview) {
          const handle = drag ? $('Handles').children[i - 1] : document.createElement('button')
          handle.style.left = (100 * f) / count + '%'
          handle.title = '拖动切点 · ' + frameTime(f / FPS) + ' · ← → 微调'
          if (!drag) {
            handleCut(handle, i)
            $('Handles').append(handle)
          }
        }
      })
      $('Undo').disabled = preview || !undo.length
      $('Reset').disabled = preview || (cuts.length === 1 && cuts[0].cam === 0)
      $('Auto').disabled = preview || capacity < 2 || count < 36
      $('Apply').textContent = '应用 ' + cuts.length + ' 镜'
      $('Apply').disabled = cuts.length === 1 && cuts[0].cam === 0
      hint()
    }

    function refresh() {
      const active = current()
      $('Seek').value = frame
      $('Time').textContent = frameTime(frame / FPS)
      $('Seek').setAttribute('aria-valuetext', $('Time').textContent)
      $('Head').style.left = (frame / count) * 100 + '%'
      $('Remove').disabled = preview || !active
      $('Prev').disabled = frame === 0
      $('Next').disabled = frame === count - 1
      cuts.forEach((_, i) => {
        $('Cuts').children[i].classList.toggle('current', i === active)
        pressed($('Review').children[i], i === active)
      })
      screens.forEach((screen, i) => {
        const on = i === cam()
        screen.hidden = preview && !on
        screen.querySelector('.mc-on').hidden = !on
        pressed(screen, on)
        const at = cameraAt(bank[i], frame / count)
        screen.querySelector('.mc-meta').textContent =
          Math.round(at.lens) + ' mm · ' + at.distance.toFixed(1) + ' m'
      })
      if (!rig && !preview && shot.keys) inspect(0)
    }

    // All four renders use one source frame and one project clock. Reusing the
    // stage keeps imported GLB clips and procedural scene motion in sync too.
    function render(quick = false, only = -1) {
      cancelAnimationFrame(renderRequest)
      if (!dialog.open) return
      const size = preview ? (quick ? 640 : 1280) : quick ? 320 : 768
      try {
        screens.forEach((screen, i) => {
          if (screen.hidden || (only >= 0 && i !== only)) return
          const canvas = stage.snapshot(bank[i], frame / count, project.aspect, (offset + frame) / FPS, size)
          screen.querySelector('canvas').replaceWith(canvas)
        })
      } catch (e) {
        stop()
        hint('预览失败，' + e.message)
      }
    }
    function redraw(quick = false, only = -1) {
      cancelAnimationFrame(renderRequest)
      renderRequest = requestAnimationFrame(() => render(quick, only))
    }
    function stop() {
      cancelAnimationFrame(animation)
      playing = false
      $('Play').innerHTML = playIcon
      $('Play').setAttribute('aria-label', '播放')
    }
    function seek(f, quick = false) {
      stop()
      frame = clamp(f, 0, count - 1)
      refresh()
      redraw(quick)
    }
    function tick() {
      if (!playing || !dialog.open) return
      const next = clock.frame + Math.floor(((performance.now() - clock.time) * FPS * clock.speed) / 1000)
      if (next >= count) return seek(count - 1)
      if (next !== frame) {
        frame = next
        refresh()
        render(true)
      }
      if (playing) animation = requestAnimationFrame(tick)
    }
    function play() {
      if (playing) return seek(frame)
      if (frame === count - 1) frame = 0
      refresh()
      playing = true
      $('Play').innerHTML = pauseIcon
      $('Play').setAttribute('aria-label', '暂停')
      render(true)
      clock = { frame, time: performance.now(), speed: Number($('Speed').value) }
      if (playing) animation = requestAnimationFrame(tick)
    }
    function mode(single) {
      stop()
      preview = single
      pressed($('Live'), !single)
      pressed($('Preview'), single)
      $('Grid').classList.toggle('single', single)
      for (const name of ['SettingsTitle', 'Tabs', 'Params']) $(name).hidden = single
      $('Review').hidden = !single
      $('Guide').innerHTML = single
        ? '回放时不会录入切点。<br>点列表可跳到对应片段，返回四机导播继续调整。'
        : '<b>按 1–4、A–D 或点画面</b>切机位。空格播放或暂停，← → 逐帧定位。<br>拖动色块交界处可调整切点。'
      if (single) {
        frame = 0
        $('Note').textContent = '成片顺序 · 点击定位'
      } else inspect(rig)
      timeline()
      if (single) play()
      else seek(frame)
    }
    function change(next) {
      if (drag) return
      if (!next) return hint('本工程最多 ' + limit + ' 镜。先删除切点或替换已有机位。')
      if (
        next === cuts ||
        (next.length === cuts.length &&
          next.every((c, i) => c.frame === cuts[i].frame && c.cam === cuts[i].cam))
      )
        return
      undo.push(cuts)
      cuts = next
      timeline()
      refresh()
    }
    function take(i) {
      if (preview) return
      change(switchAt(cuts, frame, i, capacity))
      inspect(i)
    }
    function remove() {
      if (preview || !current()) return
      change(switchAt(cuts, cuts[current()].frame, cuts[current() - 1].cam, capacity))
    }

    screens.forEach((screen, i) => {
      screen.querySelector('.mc-id span').textContent = names[i]
      screen.onclick = () => take(i)
    })
    tabs.forEach((tab, i) => (tab.onclick = () => inspect(i)))
    for (const field of fields) {
      field.oninput = () => {
        if (!rig || preview) return
        bank[rig][field.dataset.field] = Number(field.value)
        inspect(rig)
        refresh()
        if (!playing) redraw(true, rig)
      }
      field.onchange = () => {
        if (!playing) redraw()
      }
    }
    $('Restore').onclick = () => {
      bank[rig] = structuredClone(defaults[rig])
      inspect(rig)
      refresh()
      if (!playing) redraw()
    }
    $('Follow').onchange = () => {
      aim(
        bank[rig],
        project.actors.find((a) => a.id === $('Follow').value),
      )
      if (!playing) redraw()
    }
    $('Live').onclick = () => {
      if (preview) mode(false)
    }
    $('Preview').onclick = () => mode(true)
    $('Seek').oninput = () => seek(Number($('Seek').value), true)
    $('Seek').onchange = () => seek(Number($('Seek').value))
    $('Play').onclick = play
    $('Next').onclick = () => seek(frame + 1)
    $('Prev').onclick = () => seek(frame - 1)
    $('Speed').onchange = () => {
      if (playing) clock = { time: performance.now(), frame, speed: Number($('Speed').value) }
      $('Play').focus({ preventScroll: true })
    }
    $('Auto').onclick = () => {
      seek(0)
      change(trialCuts(count, capacity))
      inspect(0)
    }
    $('Undo').onclick = () => {
      if (!preview && undo.length) {
        cuts = undo.pop()
        timeline()
        refresh()
      }
    }
    $('Remove').onclick = remove
    $('Reset').onclick = () => change(startCuts())
    $('Apply').onclick = () => {
      stop()
      try {
        apply(cutShots(bank, cuts))
        dialog.close()
      } catch (e) {
        hint('无法应用，' + e.message)
      }
    }
    $('Cancel').onclick = $('Close').onclick = () => dialog.close()
    dialog.onclose = () => {
      stop()
      clearTimeout(messageTimer)
      cancelAnimationFrame(renderRequest)
      document.removeEventListener('keydown', shortcut)
      dialog.remove()
      close()
    }
    // Replacing a focused boundary on a timeline edit can send focus to body.
    function shortcut(e) {
      if (!dialog.open || e.defaultPrevented || e.isComposing || e.altKey || drag) return
      const key = e.key.toUpperCase()
      if (e.ctrlKey || e.metaKey) {
        if (key === 'Z') {
          e.preventDefault()
          $('Undo').click()
        }
        return
      }
      if (
        (e.target.tagName === 'SELECT' && !/^[ABCD1-4]$/.test(key)) ||
        (e.target.matches?.('[data-field]') && key.startsWith('ARROW'))
      )
        return
      const i = ['A', 'B', 'C', 'D', '1', '2', '3', '4'].indexOf(key)
      if (i >= 0) {
        if (!e.repeat) take(i % 4)
      } else if (key === ' ') {
        if (!e.repeat) play()
      } else if (key === 'ARROWLEFT') seek(frame - 1)
      else if (key === 'ARROWRIGHT') seek(frame + 1)
      else if (key === 'HOME') seek(0)
      else if (key === 'END') seek(count - 1)
      else if (key === 'DELETE') remove()
      else return
      e.preventDefault()
    }
    document.body.append(dialog)
    dialog.showModal()
    document.addEventListener('keydown', shortcut)
    mode(false)
  }
}
