import { zipSync, strToU8 } from 'fflate'
import { workspace } from './suite.js'
import { shotPrompt } from './director.js'
import { save } from './export.js'
import { two, frameTime } from './model.js'
import { readGraph, renderGraph } from './graph.js'

const stringify = (o) => strToU8(JSON.stringify(o, null, 2))
export function setupWorkflow({ get, pause, close }) {
  return () => {
    pause()
    const { project: p, index, stage } = get()
    const { dialog, body, foot, note } = workspace('ComfyUI 任务包', '本地准备 · 不发送生成请求', close)
    dialog.id = 'workflowLab'
    const $ = (id) => dialog.querySelector('#' + id)
    let start = 0,
      info = null,
      busy = false,
      loading = false
    const list = p.shots.map((s, i) => {
      const row = {
        id: two(i + 1),
        name: s.name,
        startTime: frameTime(start),
        seconds: s.duration,
        prompt: shotPrompt(s, p.aspect, p),
      }
      start += s.duration
      return row
    })
    body.innerHTML =
      '<div class="wfEdit"><label>逐镜检查<select id="wfShot"></select></label><div id="wfFrames"></div>' +
      '<label>本镜正向提示词<textarea spellcheck="false" id="wfPrompt"></textarea></label><button id="wfReset">恢复本镜提示词</button></div>' +
      '<section class="wfMap"><h3>绑定你的工作流</h3><p>在 ComfyUI 里选择 File → Export (API)。导入后，给每个镜头生成独立的 API JSON。也可以直接下载分镜和提示词。</p>' +
      '<input id="wfFile" type="file" accept=".json" hidden><div class="cmLine"><button id="wfImport">导入 API JSON</button><button id="wfClear" hidden>移除模板</button></div>' +
      '<p id="wfName" role="status"></p><div id="wfParams" hidden>' +
      '<label>正向提示词 · CLIPTextEncode<select id="wfText"></select></label><label>首帧 · LoadImage<select id="wfStart"></select></label>' +
      '<label>尾帧 · LoadImage<select id="wfEnd"></select></label><label>固定种子节点<select id="wfSeed"></select></label>' +
      '<label id="wfSeedRow" hidden>全片种子<input type="number" id="wfNumber" min="0" step="1" value="2026"></label></div>' +
      '<p>仅改选中节点，模型、负向提示词和其他设置按原样保留。压缩包包含模板内未修改的参数，分享前请检查私有信息。</p></section>'
    foot.insertAdjacentHTML(
      'beforeend',
      '<button id="wfCurrent">下载本镜</button><button id="wfAll" class="primary">导出全片任务包</button>',
    )
    const names = (el, items, first) => {
      el.replaceChildren(new Option(first, ''))
      for (const id of items) {
        const n = info.root[id]
        el.add(
          new Option(
            '#' +
              id +
              '  ' +
              (n._meta?.title || n.class_type) +
              '  ' +
              String(n.inputs.text ?? n.inputs.image ?? '').slice(0, 42),
            id,
          ),
        )
      }
      el.disabled = !items.length
    }
    function setTemplate(graph) {
      info = graph
      $('wfParams').hidden = $('wfClear').hidden = !info
      $('wfName').textContent = ''
      $('wfSeedRow').hidden = true
      if (info) {
        names($('wfText'), info.textIds, '选择正向文本节点')
        $('wfText').value = info.positive
        names($('wfStart'), info.imageIds, '保持原样')
        names($('wfEnd'), info.imageIds, '保持原样')
        names($('wfSeed'), info.seedIds, '使用模板默认值')
      }
      note.textContent = stage
        ? '含每镜首尾 PNG、提示词和时码。'
        : 'WebGL 2 不可用，只能导出文字和未绑定图片的模板。'
    }
    $('wfSeed').onchange = () => ($('wfSeedRow').hidden = !$('wfSeed').value)
    $('wfClear').onclick = () => setTemplate(null)
    $('wfImport').onclick = () => $('wfFile').click()
    $('wfFile').onchange = async (e) => {
      const file = e.target.files[0]
      if (!file || busy) return
      e.target.value = ''
      setTemplate(null)
      loading = true
      $('wfImport').disabled = true
      try {
        if (file.size > 2_000_000) throw Error('请选择不超过 2 MB 的 API JSON。')
        const parsed = readGraph(await file.text())
        setTemplate(parsed)
        $('wfName').textContent = file.name + ' · ' + Object.keys(info.root).length + ' 个节点'
      } catch (e) {
        $('wfName').textContent = e instanceof SyntaxError ? 'JSON 格式错误，请重新导出。' : e.message
      } finally {
        loading = false
        $('wfImport').disabled = false
      }
    }
    const snap = (i, phase, size) =>
      stage.snapshot(
        p.shots[i],
        phase,
        p.aspect,
        p.shots.slice(0, i).reduce((s, x) => s + x.duration, 0) + phase * p.shots[i].duration,
        size,
      )
    function edit() {
      const i = +$('wfShot').value
      $('wfPrompt').value = list[i].prompt
      $('wfFrames').replaceChildren()
      if (stage)
        for (const phase of [0, 1]) {
          const still = snap(i, phase, 520)
          const img = new Image()
          img.alt = phase ? '尾帧' : '首帧'
          img.src = still.toDataURL('image/jpeg', 0.92)
          $('wfFrames').append(img)
        }
    }
    list.forEach((r) =>
      $('wfShot').add(new Option(r.id + '　' + r.name + ' · ' + r.seconds + ' 秒', Number(r.id) - 1)),
    )
    $('wfShot').selectedIndex = index
    $('wfShot').onchange = edit
    $('wfPrompt').oninput = (e) => (list[+$('wfShot').value].prompt = e.target.value)
    $('wfReset').onclick = () => {
      const i = +$('wfShot').value
      $('wfPrompt').value = list[i].prompt = shotPrompt(p.shots[i], p.aspect, p)
    }
    setTemplate(null)
    edit()
    async function pack(all) {
      if (busy || loading) return
      busy = true
      body.inert = true
      $('wfCurrent').disabled = $('wfAll').disabled = true
      try {
        const map = {
          promptId: $('wfText').value,
          firstId: $('wfStart').value,
          lastId: $('wfEnd').value,
          seedId: $('wfSeed').value,
          seed: $('wfNumber').valueAsNumber,
        }
        if (info && !stage && (map.firstId || map.lastId)) throw Error('绑定参考帧需要 WebGL 2。')
        const files = {},
          jobs = []
        for (const row of all ? list : [list[+$('wfShot').value]]) {
          if (!row.prompt.trim()) throw Error('第 ' + row.id + ' 镜缺少提示词。')
          const task = { ...row }
          if (stage) {
            task.start = 'Lenspath/' + row.id + '-start.png'
            task.end = 'Lenspath/' + row.id + '-end.png'
          }
          if (info) {
            task.graph = 'api/' + row.id + '.json'
            files[task.graph] = stringify(renderGraph(info, map, task))
          }
          files['prompts/' + row.id + '.txt'] = strToU8(row.prompt)
          jobs.push(task)
        }
        for (const job of jobs) {
          if (!stage) break
          note.textContent = '正在导出第 ' + job.id + ' 镜…'
          for (const phase of [0, 1]) {
            if (!dialog.open) return
            const image = snap(Number(job.id) - 1, phase, 1280)
            const blob = await new Promise((resolve) => image.toBlob(resolve, 'image/png'))
            files['input/' + (phase ? job.end : job.start)] = new Uint8Array(await blob.arrayBuffer())
          }
        }
        files['manifest.json'] = stringify({ title: p.title, aspect: p.aspect, fps: 24, jobs })
        files['README.txt'] = strToU8(
          'Lenspath · ' +
            p.title +
            '\n' +
            (stage ? '将 input/Lenspath 放入 ComfyUI 的 input 目录，避免覆盖已有的同名文件。\n' : '') +
            (info
              ? 'api 中每个文件是一个 API 格式的工作流对象。通过本地客户端提交时放在 prompt 字段内。运行前确认模型、节点、分辨率和时长。'
              : '未绑定模板，prompts 按镜号保存文本。') +
            '\n本工具只准备输入，不执行生成。',
        )
        if (dialog.open)
          save(
            new Blob([zipSync(files, { level: 1 })], { type: 'application/zip' }),
            p.title + '-Lenspath-' + (info ? 'ComfyUI' : 'prompts') + '.zip',
          )
        note.textContent =
          '已打包 ' + jobs.length + ' 镜' + (info ? '，包含 API 工作流。' : '，未绑定工作流。')
      } catch (err) {
        note.textContent = err.message
      } finally {
        body.inert = false
        busy = false
        $('wfCurrent').disabled = $('wfAll').disabled = false
      }
    }
    $('wfAll').onclick = () => pack(true)
    $('wfCurrent').onclick = () => pack(false)
  }
}
