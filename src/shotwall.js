import Sortable from 'sortablejs'
import { workspace } from './suite.js'
import { aspects, limit, movement, seconds, total, two } from './model.js'
import { review } from './check.js'
import { shotPrompt } from './director.js'
import { exportPack, save } from './export.js'
import { makeWall, editWall, wallProject, wallFrames, wallTasks } from './wallmodel.js'

const positions = ['首帧', '中帧', '尾帧']
const tick = () => new Promise((resolve) => requestAnimationFrame(resolve))
const summary = (p) => [p.shots.length + ' 镜', seconds(total(p)) + ' 秒', p.aspect, '24 fps'].join('  ·  ')

async function sheet(project, position, snapshot, progress) {
  const ratio = aspects[project.aspect]
  const frames = wallFrames(project.shots, position)
  const cols = Math.min(frames.length, ratio < 1 ? 4 : 3)
  const rows = Math.ceil(frames.length / cols)
  const h = Math.round(Math.min(1080, 3280 / rows - 132, (3080 / cols - 32) / ratio))
  const w = Math.round(h * ratio)
  const margin = 56
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(990, margin * 2 + cols * (w + 32) - 32)
  canvas.height = 172 + rows * (h + 132)
  const ctx = canvas.getContext('2d')
  const text = (line, x, y, font, color, width) => {
    ctx.fillStyle = color
    ctx.font = font + 'px "Segoe UI", "Microsoft YaHei", sans-serif'
    ctx.fillText(line, x, y, width)
  }
  ctx.fillStyle = '#111217'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  text(project.title, margin, 70, '600 44', '#fff', canvas.width - 340)
  text('Lenspath', canvas.width - 225, 69, '600 34', '#a1caff', 185)
  text(
    positions[position] + '联系表     ' + summary(project),
    margin,
    122,
    '30',
    '#bdc1cb',
    canvas.width - 120,
  )
  for (const [i, item] of frames.entries()) {
    progress(i + 1, frames.length)
    await tick()
    const x = Math.round((canvas.width - cols * (w + 32) + 32) / 2) + (i % cols) * (w + 32)
    const y = 170 + Math.floor(i / cols) * (h + 132)
    const { shot, phase, at, lens, start } = item
    const pic = snapshot(shot, phase, project.aspect, at, Math.max(w, h))
    ctx.drawImage(pic, x, y, w, h)
    text(two(i + 1) + '    ' + shot.name, x, y + h + 43, '600 31', '#fff', w)
    const detail = [start, seconds(shot.duration) + ' 秒', lens + ' mm', movement(shot)].join('   ·   ')
    text(detail, x, y + h + 84, '26', '#bdc1cb', w)
  }
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (png) => (png ? resolve(png) : reject(Error('联系表编码失败，请减少镜头后重试'))),
      'image/png',
    ),
  )
}

export function setupShotWall({ get, pause, close, notify, apply }) {
  return () => {
    pause()
    const { project, index, stage } = get()
    let state = makeWall(project, index)
    let position = 1,
      preview = 0,
      busy = false,
      dragging = false
    const history = [],
      future = [],
      cache = new Map()
    const { dialog, body, note, foot } = workspace('分镜墙', project.title, () => {
      preview++
      sortable.destroy()
      cache.clear()
      close()
    })
    dialog.id = 'shotWall'
    const $ = (id) => dialog.querySelector('#' + id)
    const button = (id, label, icon = '') =>
      '<button id="' + id + '">' + (icon ? ICONS[icon] : '') + label + '</button>'
    // Only constant strings and build-time icons are inserted into markup.
    body.innerHTML = [
      '<div class="swBar"><strong id="swStats"></strong><div id="swPosition">',
      ...positions.map((label, i) => button('swFrame' + i, label)),
      '</div><span class="grow"></span>',
      button('swUndo', '撤销', 'arrow-back-up'),
      button('swRedo', '重做', 'arrow-forward-up'),
      '</div><div class="swDesk"><div id="swGrid" aria-label="分镜顺序"></div>',
      '<div id="swInspector"><div class="swLine"><strong id="swSelection"></strong>',
      '<span id="swOrigin"></span></div>',
      '<input id="swName" maxlength="30" aria-label="镜头名称">',
      '<div class="swActions">',
      button('swPrev', '前移', 'chevron-left'),
      button('swNext', '后移', 'chevron-right'),
      button('swDuplicate', '复制', 'copy'),
      button('swRemove', '移除', 'trash'),
      '</div>',
      '<div class="swLine swTime"><span>时长</span><input type="number" min="0.041" max="15" step="any" id="swSeconds" aria-label="镜头秒数">秒',
      '<span class="grow"></span><input type="number" min="1" max="360" step="1" id="swFrames" aria-label="镜头帧数">帧</div>',
      '<div id="swDetail"></div><div class="swLine swAdvice"><div id="swCheck" role="status"></div>',
      button('swCopy', '复制提示词'),
      '</div>',
      '<textarea id="swPrompt" readonly aria-label="当前镜头的 AI 视频提示词"></textarea>',
      '<div id="swHint">拖动镜头可调整顺序。更改时长会同步调整运镜与走位速度。关闭窗口放弃本次编排。</div>',
      '</div></div>',
    ].join('')
    foot.insertAdjacentHTML(
      'beforeend',
      [
        button('swPng', '联系表 PNG'),
        button('swMd', '任务单 MD'),
        button('swPack', '首尾帧 ZIP'),
        '<button class="primary" id="swApply">应用编排</button>',
      ].join(''),
    )
    $('swPack').title = '含工程、模型、首尾帧、提示词和 Blender 相机'
    $('swMd').title = 'AI 视频任务单，含镜号对应表、时码和逐镜提示词'
    const grid = $('swGrid')
    const sortable = new Sortable(grid, {
      animation: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 160,
      draggable: '.swCard',
      ghostClass: 'swGhost',
      chosenClass: 'swChosen',
      delay: 210,
      delayOnTouchOnly: true,
      touchStartThreshold: 5,
      forceFallback: true,
      fallbackTolerance: 4,
      fallbackClass: 'swLift',
      onStart() {
        dragging = true
      },
      onEnd({ oldIndex, newIndex }) {
        dragging = false
        if (oldIndex !== newIndex) change('move', newIndex, oldIndex)
      },
    })

    function select(i, reveal = false) {
      state = { ...state, selected: i }
      const { origin, name, frames } = state.cards[i]
      const shot = state.project.shots[origin]
      const card = grid.children[i]
      for (const item of grid.children) item.setAttribute('aria-pressed', String(item === card))
      if (reveal) card.scrollIntoView({ block: 'nearest' })
      $('swSelection').textContent = '镜头 ' + two(i + 1)
      $('swOrigin').textContent = '原镜 ' + two(origin + 1)
      $('swName').value = name
      $('swSeconds').value = seconds(frames / 24)
      $('swFrames').value = frames
      $('swPrev').disabled = i === 0
      $('swNext').disabled = i === state.cards.length - 1
      $('swDuplicate').disabled = state.cards.length >= limit
      $('swRemove').disabled = state.cards.length < 2
      $('swDetail').textContent = [shot.line, shot.action].filter(Boolean).join('\n')
      $('swPrompt').value = shotPrompt(
        { ...shot, name, duration: frames / 24 },
        project.aspect,
        state.project,
      )
      $('swCheck').textContent = card.dataset.warning || '本镜暂无连续性提示'
      $('swCheck').classList.toggle('swAttention', !!card.dataset.warning)
    }

    function showHint() {
      note.textContent = stage ? '长按或拖动卡片排序，应用后仍可撤销。' : '请启用 WebGL 2 查看和导出画面。'
    }
    async function previewCards(batch, token) {
      for (const { row, key, img } of batch) {
        if (token !== preview || !dialog.open) return
        if (!cache.has(key)) {
          await tick()
          if (token !== preview || !dialog.open) return
          const canvas = stage.snapshot(row.shot, row.phase, project.aspect, row.at, 680)
          if (cache.size >= 36) cache.delete(cache.keys().next().value)
          cache.set(key, canvas.toDataURL('image/jpeg', 0.92))
        }
        img.src = cache.get(key)
      }
    }
    function render(reveal = false) {
      const p = wallProject(state)
      const alerts = review(p)
      const rows = wallFrames(p.shots, position)
      $('swStats').textContent = summary(p)
      $('swUndo').disabled = !history.length
      $('swRedo').disabled = !future.length
      $('swPng').disabled = $('swPack').disabled = !stage
      positions.forEach((_, i) => $('swFrame' + i).setAttribute('aria-pressed', String(i === position)))
      grid.style.setProperty('--swRatio', aspects[p.aspect])
      grid.classList.toggle('swPortrait', aspects[p.aspect] < 1)
      const batch = []
      const cards = rows.map((row, i) => {
        const { shot, lens, start } = row
        const card = document.createElement('button')
        card.className = 'swCard'
        const warnings = alerts
          .filter((a) => a.index === i)
          .map((a) => a.message)
          .join(' · ')
        card.dataset.warning = warnings
        card.title = warnings || shot.name
        card.innerHTML =
          '<span class="swPic"><img alt="" draggable="false"><b></b><small></small></span>' +
          '<span class="swInfo"><strong></strong><span></span></span><span class="swLens"></span>'
        card.querySelector('b').textContent = two(i + 1)
        card.querySelector('small').textContent = warnings ? '需检查' : ''
        card.querySelector('strong').textContent = shot.name
        card.querySelector('.swInfo span').textContent = seconds(shot.duration) + ' s'
        card.querySelector('.swLens').textContent = start + '  ·  ' + lens + ' mm  ·  ' + movement(shot)
        card.onclick = () => select(i)
        card.onkeydown = (e) => {
          const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
          if (!step || !state.cards[i + step]) return
          e.preventDefault()
          if (e.altKey) change('move', i + step, i)
          else select(i + step, true)
          grid.children[i + step].focus()
        }
        const key = [state.cards[i].origin, row.frames, row.at, position].join('/')
        const img = card.querySelector('img')
        if (cache.has(key)) img.src = cache.get(key)
        else batch.push({ row, key, img })
        return card
      })
      grid.replaceChildren(...cards)
      select(state.selected, reveal)
      showHint()
      if (stage)
        previewCards(batch, ++preview).catch(() => {
          if (dialog.open && !busy) note.textContent = '画面读取失败，请检查 WebGL 状态。'
        })
    }

    function change(type, value, from) {
      if (busy) return
      const next = editWall(state, type, value, from)
      if (next === state) return select(state.selected)
      history.push(state)
      if (history.length > 64) history.shift()
      future.length = 0
      state = next
      render(true)
    }
    function undo(from, to) {
      if (busy || !from.length) return
      to.push(state)
      state = from.pop()
      render(true)
    }
    dialog.addEventListener('keydown', (e) => {
      if (e.isComposing || e.target.tagName === 'INPUT' || dragging) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) undo(future, history)
        else undo(history, future)
      }
    })
    $('swUndo').onclick = () => undo(history, future)
    $('swRedo').onclick = () => undo(future, history)
    $('swPrev').onclick = () => change('move', state.selected - 1)
    $('swNext').onclick = () => change('move', state.selected + 1)
    $('swDuplicate').onclick = () => change('copy')
    $('swRemove').onclick = () => change('remove')
    $('swSeconds').onchange = (e) => change('frames', e.target.valueAsNumber * 24)
    $('swFrames').onchange = (e) => change('frames', e.target.valueAsNumber)
    $('swName').onchange = (e) => change('rename', e.target.value)
    for (const input of body.querySelectorAll('input')) {
      input.onkeydown = (e) => {
        if (!e.isComposing && e.key === 'Enter') input.blur()
      }
    }
    positions.forEach((_, i) => {
      $('swFrame' + i).onclick = () => {
        position = i
        render()
      }
    })
    $('swApply').onclick = () => {
      apply(wallProject(state), state.selected)
      dialog.close()
    }
    $('swCopy').onclick = async () => {
      const field = $('swPrompt')
      const i = state.selected
      try {
        await navigator.clipboard.writeText(field.value)
        note.textContent = '镜头 ' + two(i + 1) + ' 的提示词已复制。'
      } catch {
        if (!dialog.open) return
        field.classList.add('swManual')
        field.focus()
        field.select()
        note.textContent = '请使用系统复制命令复制所选文字。'
      }
    }
    $('swMd').onclick = () => {
      save(
        new Blob([wallTasks(state)], { type: 'text/markdown;charset=utf-8' }),
        project.title + '-AI视频任务单.md',
      )
      note.textContent = '任务单已导出。请用相同编排的 ZIP 绑定首尾帧。'
    }

    async function download(pack) {
      if (busy || !stage) return
      busy = body.inert = foot.inert = true
      preview++
      const p = wallProject(state)
      const guard = () => {
        if (!dialog.open) throw Error('已取消导出')
      }
      const progress = (i, n) => {
        guard()
        note.textContent = (pack ? '渲染首尾帧 ' : '生成联系表 ') + i + ' / ' + n + ' · 关闭可取消'
      }
      let lastSingle, singleImage
      const snapshot = (shot, ...args) => {
        guard()
        // A one-frame cut has a single reference. Avoid resampling animated scenery.
        if (shot.duration !== 1 / 24) return stage.snapshot(shot, ...args)
        if (shot !== lastSingle) {
          lastSingle = shot
          singleImage = stage.snapshot(shot, ...args)
        }
        return singleImage
      }
      let message
      try {
        const file = pack
          ? await exportPack(p, snapshot, progress, stage.assetBytes)
          : await sheet(p, position, snapshot, progress)
        guard()
        save(file, p.title + (pack ? '-分镜包.zip' : '-' + positions[position] + '联系表.png'))
        message = (pack ? '分镜包' : '联系表') + '已导出。'
      } catch (err) {
        message = err.message
      } finally {
        if (dialog.open) {
          busy = body.inert = foot.inert = false
          render()
          note.textContent = message
        }
      }
    }
    $('swPng').onclick = () => download(false)
    $('swPack').onclick = () => download(true)
    try {
      stage?.setProject(state.project)
      render(true)
    } catch (err) {
      dialog.close()
      notify('无法打开分镜墙。' + err.message)
    }
  }
}
