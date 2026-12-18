import WaveSurfer from 'wavesurfer.js'
import { workspace } from './suite.js'
import { audioMap, soundtrackWav } from './animatic.js'
import { save } from './export.js'
import { clamp, frameTime, two, total } from './model.js'
import { beatGrid, cueCSV, guessTempo, planMusicCuts } from './musicgrid.js'

// Eight measures of original music at 96 BPM, repeated with a higher counterpoint.
function score() {
  const rate = 48000,
    length = 40 * rate,
    beat = rate * 0.625
  const buffer = new AudioBuffer({ length, sampleRate: rate, numberOfChannels: 2 })
  const left = buffer.getChannelData(0),
    right = buffer.getChannelData(1)
  const chords = [
    [55, 220, 261.63, 329.63],
    [43.65, 220, 261.63, 349.23],
    [65.41, 196, 261.63, 329.63],
    [49, 196, 246.94, 293.66],
  ]
  const sin = (cycles) => Math.sin(2 * Math.PI * cycles)
  for (let i = 0; i < length; i++) {
    const b = Math.floor(i / beat),
      t = (i % beat) / rate
    const chord = chords[Math.floor(b / 8) % chords.length]
    const note = chord[[1, 2, 3, 2, 1, 3, 2, 3][b % 8]]
    const kick = 0.38 * sin(48 * t + 1.8 * (1 - Math.exp(-45 * t))) * Math.exp(-17 * t)
    const attack = Math.min(1, 90 * t)
    const bass = 0.19 * sin(chord[0] * t) * Math.exp(-5 * t) * attack
    const bell = 0.15 * (sin(note * t) + 0.35 * sin(note * 2.002 * t)) * Math.exp(-8 * t) * attack
    const air = Math.min(1, (length - i) / rate) * Math.min(1, i / rate)
    const echo = (i >= beat * 0.75 ? left[i - beat * 0.75] : 0) * 0.16
    const tick = 0.065 * sin(4952 * t) * sin(8200 * t) * Math.exp(-46 * t)
    const tail = Math.min(1, (length - i) / (rate * 0.6))
    left[i] = tail * (kick + bass + tick + bell + echo + air * 0.04 * sin((220 * i) / rate))
    right[i] =
      tail *
      (kick +
        bass +
        tick +
        bell * 0.82 +
        echo * 1.7 +
        air * 0.04 * sin((220.45 * i) / rate) +
        (b >= 32 ? bell * 0.4 * sin(note * t) : 0))
  }
  return soundtrackWav({ buffer, offset: 0, gain: 0.94 }, 40 * 24)
}

function markup() {
  return (
    '<div class="mcLine mcSource"><strong id="mcName">读取音乐…</strong>' +
    '<button id="mcSample">示例音乐</button><button id="mcLoad">导入音频</button>' +
    '<input id="mcFile" type="file" accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac" hidden></div>' +
    '<div class="mcTrack"><div id="mcWave"></div></div>' +
    '<div class="mcLine mcTransport"><button id="mcPlay" aria-label="播放">' +
    ICONS['player-play'] +
    '</button>' +
    '<button id="mcPrev" aria-label="上一帧">' +
    ICONS['chevron-left'] +
    '</button>' +
    '<button id="mcNext" aria-label="下一帧">' +
    ICONS['chevron-right'] +
    '</button>' +
    '<output id="mcClock">00:00:00</output><span id="mcLength"></span>' +
    '<span class="grow"></span><label>缩放<input id="mcZoom" type="range" min="1" max="12" step="1" value="1"></label>' +
    '<button id="mcMark">打点 M</button><button id="mcUndo">撤销打点</button><button id="mcClear">清空</button></div>' +
    '<div class="mcLine mcGrid"><label>速度 <input id="mcBpm" type="number" min="30" max="300" step="0.1" value="96"> BPM</label>' +
    '<label>每 <select id="mcStep">' +
    [0.5, 1, 2, 4, 8, 16]
      .map((v) => '<option' + (v === 4 ? ' selected' : '') + '>' + v + '</option>')
      .join('') +
    '</select> 拍一镜</label><button id="mcGrid">按节拍排点</button><button id="mcAttack">提取重音</button>' +
    '<span class="grow"></span><small id="mcInfo"></small></div>' +
    '<div class="mcSplit"><div class="mcMonitor"><div id="mcPicture"></div><div id="mcCaption"></div></div>' +
    '<div class="mcResults"><div class="mcSummary"><strong id="mcTotal"></strong><span id="mcCount"></span></div>' +
    '<div id="mcList"></div><small id="mcHint"></small></div></div>'
  )
}

const label = (f) => frameTime(f / 24)
const seconds = (f) => +(f / 24).toFixed(3)
const button = (parent, id, text) => {
  const node = document.createElement('button')
  node.id = 'mc' + id
  node.textContent = text
  parent.append(node)
  return node
}
export function setupMusicCut({ get, pause, close, apply }) {
  return () => {
    pause()
    const { project, index, stage } = get()
    const { dialog, body, note, foot } = workspace('音乐卡点', '24 fps · 空格播放 · M 打点 · ← → 逐帧', close)
    dialog.classList.add('mcPanel')
    body.innerHTML = markup()
    const $ = (key) => dialog.querySelector('#mc' + key)
    const wav = button(foot, 'Wav', '示例 WAV')
    const csv = button(foot, 'Csv', '导出 CSV')
    const use = button(foot, 'Apply', '套用镜头时长')
    use.className = 'primary'
    const ws = WaveSurfer.create({
      container: $('Wave'),
      height: 108,
      barWidth: 2,
      barGap: 1,
      barRadius: 2,
      waveColor: '#7d9abc',
      progressColor: '#67ead4',
      cursorColor: '#fff',
      cursorWidth: 2,
      sampleRate: 48000,
      normalize: true,
      dragToSeek: true,
      autoScroll: true,
    })
    const ruler = document.createElement('div')
    ruler.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:3;overflow:hidden'
    ws.getWrapper().append(ruler)
    const edits = []
    let marks = [],
      attacks = [],
      length = 0,
      sample,
      ready = false
    let plan = planMusicCuts(project, []),
      frame = -1,
      active = -1,
      painting = 0
    let loading = false,
      canRender = !!stage
    const say = (s) => {
      note.textContent = s
    }
    const decorate = () => {
      ruler.replaceChildren()
      for (const [i, f] of marks.entries()) {
        const line = document.createElement('div')
        line.style.cssText =
          'position:absolute;top:0;bottom:0;border-left:1px solid #ffbf61;color:#151617;font:11px/17px monospace;left:' +
          Math.min(99.96, (100 * (f / 24)) / ws.getDuration()) +
          '%'
        if (i < plan.shots.length) {
          const number = document.createElement('span')
          number.style.cssText = 'background:#ffbf61;padding:2px 3px;border-radius:0 0 4px 0'
          number.textContent = two(i + 1)
          line.append(number)
        } else line.style.opacity = '0.36'
        ruler.append(line)
      }
    }
    function preview() {
      painting = 0
      if (!dialog.open || !ready) return
      const pos = Math.floor(ws.getCurrentTime() * 24 + 1e-6)
      if (frame === pos) return
      frame = pos
      $('Clock').textContent = label(frame)
      const shot = plan.shots.findIndex((s) => s.end > frame)
      if (active !== shot) {
        active = shot
        const selected = $('List').querySelector('.mcCurrent')
        selected?.classList.remove('mcCurrent')
        if (shot >= 0) $('List').children[shot]?.classList.add('mcCurrent')
        $('Caption').textContent =
          shot >= 0 ? two(shot + 1) + '   ' + project.shots[shot].name : '分镜结束 · 后续音频可继续标记'
      }
      const box = $('Picture')
      if (shot < 0 || !canRender) {
        box.textContent = shot < 0 ? '片尾' : '开启 WebGL 2 可预览三维画面'
        return
      }
      const s = plan.shots[shot]
      try {
        box.replaceChildren(
          stage.snapshot(
            plan.project.shots[shot],
            (frame - s.start) / s.frames,
            project.aspect,
            frame / 24,
            ws.isPlaying() ? 420 : 680,
          ),
        )
      } catch {
        canRender = false
        box.textContent = '当前设备无法预览三维画面'
      }
    }
    function tick() {
      if (!painting && ready) painting = requestAnimationFrame(preview)
    }
    function seek(f) {
      if (!ready) return
      ws.setTime(clamp(f, 0, length) / 24)
      tick()
    }
    function render() {
      plan = planMusicCuts(project, marks)
      marks = plan.marks
      frame = active = -2
      const list = $('List')
      list.replaceChildren()
      const mismatches = plan.shots.filter((s) => s.error).length
      const changed = plan.shots.filter((s) => s.frames !== s.previous).length
      const used = Math.min(marks.length, plan.shots.length)
      $('Total').textContent = '全片 ' + +total(project).toFixed(3) + ' → ' + seconds(plan.total) + ' 秒'
      $('Count').textContent = marks.length + ' 个标记 · ' + used + ' 镜匹配'
      const hints = ['标记依次对应每镜结束，超出镜数的点仅导出。']
      if (mismatches) hints.push(mismatches + ' 镜受单镜 15 秒上限影响，偏差见上表。')
      if (used < plan.shots.length) hints.push('未标记镜头保留原时长。')
      if (length < plan.total) hints.push('音频短于全片。')
      $('Hint').textContent = hints.join('')
      for (let i = 0; i < Math.max(marks.length, plan.shots.length); i++) {
        const s = plan.shots[i],
          f = marks[i]
        const row = document.createElement('div')
        row.className = 'mcRow'
        const title = document.createElement('button')
        title.textContent = two(i + 1) + '  ' + (s ? project.shots[i].name : '额外标记')
        title.title = s ? '定位到镜头开头' : '定位标记'
        title.onclick = () => seek(s ? s.start : f)
        title.disabled = !!s && s.start > length
        const duration = document.createElement('span')
        duration.textContent = s ? seconds(s.frames) + ' s' : '—'
        const jump = document.createElement('button')
        jump.textContent = f ? label(f) : '未标记'
        jump.disabled = !f
        jump.onclick = () => seek(f)
        const delta = document.createElement('span')
        delta.textContent = !s || !f ? '—' : s.error ? s.error + ' 帧' : '准'
        delta.className = s?.error ? 'mcDiff' : ''
        const del = document.createElement('button')
        del.textContent = '×'
        del.setAttribute('aria-label', '删除标记 ' + (i + 1))
        del.disabled = !f
        del.onclick = () => replace(marks.filter((v) => v !== f))
        row.append(title, duration, jump, delta, del)
        list.append(row)
      }
      $('Undo').disabled = !edits.length
      $('Clear').disabled = !marks.length
      $('Attack').disabled = !attacks.length
      use.disabled = !changed
      csv.disabled = !marks.length
      decorate()
      tick()
      say('只修改镜头时长，动作和字幕随之重定时。音乐不写入工程。')
    }
    function replace(next) {
      edits.push(marks)
      if (edits.length > 30) edits.shift()
      renderMarks(next)
    }
    function renderMarks(next) {
      marks = next
      render()
    }
    function mark() {
      const f = Math.round(ws.getCurrentTime() * 24)
      if (!f) return say('第 0 帧是固定起点。播放或点选波形，再按 M 标记镜尾。')
      if (marks.includes(f)) return say('该帧已有标记。')
      replace([...marks, f])
    }
    function grid() {
      const next = beatGrid(Number($('Bpm').value), Number($('Step').value), length)
      if (!next.length) return say('速度应在 30–300 BPM 之间。若音频太短，请减小拍数。')
      replace(next)
    }
    function enable(on) {
      for (const b of dialog.querySelectorAll('.lpBody button,.lpBody input,select,.lpFoot button'))
        b.disabled = !on
      if (!on) $('Load').disabled = $('Sample').disabled = loading
    }
    function zoom() {
      if (ready) ws.zoom(($('Wave').clientWidth * Number($('Zoom').value)) / ws.getDuration())
    }
    async function load(file) {
      if (loading) return
      if (file && file.size > 32 * 1024 * 1024) return say('请选择 32 MB 以内的音频。')
      ws.pause()
      loading = true
      enable(false)
      say('正在本机读取音乐…')
      try {
        if (file) {
          const audio = document.createElement('audio')
          const url = URL.createObjectURL(file)
          try {
            await new Promise((resolve, reject) => {
              audio.onloadedmetadata = resolve
              audio.onerror = reject
              audio.preload = 'metadata'
              audio.src = url
            })
            if (!(audio.duration > 0 && audio.duration <= 180)) throw Error('请选择 3 分钟以内的音乐。')
          } finally {
            audio.removeAttribute('src')
            URL.revokeObjectURL(url)
          }
        }
        if (!dialog.open) return
        ready = false
        sample = file ? null : (sample ?? score())
        await ws.loadBlob(file ?? sample)
        if (!dialog.open) return
        const buffer = ws.getDecodedData()
        length = Math.round(ws.getDuration() * 24)
        if (!buffer || !length) throw Error('音频太短，请重新选择。')
        attacks = audioMap([
          buffer.getChannelData(0),
          buffer.getChannelData(Math.min(1, buffer.numberOfChannels - 1)),
        ]).beats.filter((f) => f <= length)
        const bpm = file ? guessTempo(attacks) : 96
        $('Info').textContent =
          (file ? (bpm ? '估算 ' + bpm + ' BPM' : '未识别稳定速度') : '原曲 96 BPM') +
          ' · ' +
          attacks.length +
          ' 个重音'
        $('Name').textContent = file ? file.name : '晚风过桥 · 原创示例'
        $('Length').textContent = '/ ' + label(length)
        $('Bpm').value = bpm || 120
        $('Zoom').value = 1
        edits.length = 0
        ready = true
        zoom()
        ws.setTime(0)
        marks = bpm ? beatGrid(bpm, Number($('Step').value), length) : []
        say('')
      } catch (e) {
        if (!dialog.open) return
        if (!ready) {
          ruler.replaceChildren()
          $('Name').textContent = '请重新选择音乐'
          $('List').replaceChildren()
          $('Picture').replaceChildren()
          for (const k of ['Total', 'Count', 'Hint', 'Length', 'Info', 'Caption', 'Clock'])
            $(k).textContent = ''
        }
        say(e.message?.startsWith('请选择') ? e.message : '无法读取音频，请尝试 MP3 或 WAV。')
      } finally {
        loading = false
        if (dialog.open) {
          enable(ready)
          if (ready) {
            const message = note.textContent
            render()
            if (message) say(message)
          }
          wav.hidden = !sample
        }
      }
    }
    ws.on('timeupdate', tick)
    ws.on('play', () => {
      $('Play').innerHTML = ICONS['player-pause']
      $('Play').setAttribute('aria-label', '暂停')
    })
    ws.on('pause', () => {
      $('Play').innerHTML = ICONS['player-play']
      $('Play').setAttribute('aria-label', '播放')
      frame = -1
      tick()
    })
    ws.on('resize', zoom)
    ws.on('error', () => say('无法读取音频，请尝试 MP3 或 WAV。'))
    $('Play').onclick = () => ws.playPause().catch(() => say('播放失败，请重新读取音频。'))
    $('Load').onclick = () => $('File').click()
    $('File').onchange = (e) => {
      const file = e.target.files[0]
      e.target.value = ''
      if (file) load(file)
    }
    $('Sample').onclick = () => load()
    $('Grid').onclick = grid
    $('Attack').onclick = () => replace(attacks.filter((f) => f > 0))
    $('Mark').onclick = mark
    $('Clear').onclick = () => replace([])
    $('Undo').onclick = () => {
      if (edits.length) renderMarks(edits.pop())
    }
    $('Zoom').oninput = zoom
    for (const [key, delta] of [
      ['Prev', -1],
      ['Next', 1],
    ]) {
      $(key).onclick = () => {
        ws.pause()
        seek(Math.round(ws.getCurrentTime() * 24) + delta)
      }
    }
    dialog.addEventListener('keydown', (e) => {
      if (
        !ready ||
        loading ||
        e.isComposing ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        /INPUT|SELECT/.test(e.target.tagName)
      )
        return
      const actions = { ' ': 'Play', m: 'Mark', ArrowLeft: 'Prev', ArrowRight: 'Next' }
      const key = actions[e.key === 'M' ? 'm' : e.key]
      if (!key) return
      e.preventDefault()
      if (!e.repeat || key === 'Prev' || key === 'Next') $(key).click()
    })
    wav.onclick = () => {
      if (sample) save(sample, 'Lenspath-晚风过桥-96bpm.wav')
    }
    csv.onclick = () =>
      save(new Blob([cueCSV(plan)], { type: 'text/csv;charset=utf-8' }), project.title + '-音乐卡点.csv')
    use.onclick = () => {
      try {
        apply(plan.project, index)
        dialog.close()
      } catch (e) {
        say(e.message)
      }
    }
    dialog.addEventListener('close', () => {
      ws.destroy()
      cancelAnimationFrame(painting)
    })
    load()
  }
}
