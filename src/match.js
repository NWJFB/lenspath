import { getPaletteSync } from 'colorthief'
import { strToU8, zipSync } from 'fflate'
import { workspace, scenePicture } from './suite.js'
import { grading, readGrade } from './film.js'
import { cube, pixels, fitColor, mixGrade } from './colorfit.js'
import { save } from './export.js'
import { total, two } from './model.js'

function scaled(pic, width, height) {
  const c = document.createElement('canvas')
  c.width = width
  c.height = height || Math.max(1, Math.round((width * pic.height) / pic.width))
  c.getContext('2d').drawImage(pic, 0, 0, c.width, c.height)
  return c
}
function sample(pic) {
  return pixels(scaled(pic, 48, 28).getContext('2d').getImageData(0, 0, 48, 28).data)
}
const load = async (key) => {
  const image = new Image()
  image.src = scenePicture(key)
  await image.decode()
  return image
}
export function setupMatch({ pause, close, notify, get, apply }) {
  return () => {
    const { project, index, phase, stage } = get()
    if (!stage) return notify('实时试色需要 WebGL 2')
    pause()
    const shot = project.shots[index],
      base = shot.grade || {}
    const { dialog, body, foot, note } = workspace(
      '参考图配色',
      '镜头 ' + two(index + 1) + '　' + shot.name,
      close,
    )
    dialog.id = 'colorMatch'
    body.innerHTML =
      '<div class="cmLeft"><div id="cmView"><canvas id="cmPreview"></canvas><div><span>原镜</span><span>试色</span></div></div>' +
      '<label>左右对比<input id="cmWipe" type="range" min="0" max="100" value="36"></label>' +
      '<label>匹配强度<input id="cmMix" type="range" min="0" max="100" value="85"><output>85%</output></label><div id="cmValues"></div></div>' +
      '<section class="cmSide"><div class="cmLine"><strong>参考画面</strong><button id="cmOpen">选择本机图片</button>' +
      '<input id="cmFile" hidden type="file" accept="image/jpeg,image/png,image/webp,image/avif"></div>' +
      '<div id="cmRef"></div><div class="cmLine" id="cmChoices"></div><h3>主色卡</h3><div id="cmColors"></div>' +
      '<p>根据明暗、冷暖和饱和度拟合参考图。景深、暗角和颗粒沿用每镜原值。</p></section>'
    foot.insertAdjacentHTML(
      'beforeend',
      '<button id="cmCube">导出 .cube</button><button id="cmPack">配色包</button><button id="cmAll">全片套用</button><button id="cmOne" class="primary">应用本镜</button>',
    )
    const $ = (id) => dialog.querySelector('#' + id)
    const t = total({ shots: project.shots.slice(0, index) }) + shot.duration * phase
    const snap = (g, size = 1120) => stage.snapshot({ ...shot, grade: g }, phase, project.aspect, t, size)
    const original = scaled(snap(base), 1040)
    const raw = sample(snap(mixGrade(base, {}, 100), 480))
    const canvas = $('cmPreview'),
      ctx = canvas.getContext('2d')
    canvas.width = original.width
    canvas.height = original.height
    let ticket = 0,
      match,
      result,
      palette,
      graded,
      currentRef,
      raf
    const ready = (on) => {
      for (const el of dialog.querySelectorAll('.lpFoot button,input[type=range]')) el.disabled = !on
    }
    function wipe() {
      if (!graded) return
      const x = Math.round((canvas.width * +$('cmWipe').value) / 100)
      ctx.drawImage(graded, 0, 0)
      if (x) ctx.drawImage(original, 0, 0, x, canvas.height, 0, 0, x, canvas.height)
      ctx.fillStyle = '#fff'
      ctx.fillRect(x - 1, 0, 2, canvas.height)
    }
    function refresh() {
      if (!match || !dialog.open) return
      result = mixGrade(base, match, +$('cmMix').value)
      graded = scaled(snap(result), canvas.width, canvas.height)
      wipe()
      $('cmValues').replaceChildren(
        ...['exposure', 'contrast', 'warmth', 'saturation', 'split', 'lift'].map((key) => {
          const el = document.createElement('span')
          el.textContent = grading[key][0] + ' ' + (result[key] || 0)
          return el
        }),
      )
    }
    async function choose(key, file) {
      const id = ++ticket
      ready(false)
      note.textContent = '正在分析参考色彩…'
      let image
      try {
        if (file && (file.size > 32 * 1024 * 1024 || !/^image\/(jpeg|png|webp|avif)$/.test(file.type)))
          throw Error('请选择 32 MB 以内的 JPG、PNG、WebP 或 AVIF')
        image = file ? await createImageBitmap(file) : await load(key)
        if (id !== ticket || !dialog.open) return
        const ref = scaled(image, Math.max(1, Math.round(780 * Math.min(1, image.width / image.height))))
        const target = sample(ref)
        const colors = getPaletteSync(ref, { colorCount: 6, quality: 5, ignoreWhite: false }).map((color) =>
          color.hex(),
        )
        if (!colors.length) throw Error('请换一张有可见画面的图片')
        match = fitColor(raw, target)
        currentRef = ref
        palette = colors
        $('cmRef').replaceChildren(ref)
        $('cmColors').replaceChildren(
          ...colors.map((hex) => {
            const b = document.createElement('button')
            b.style.setProperty('--chip', hex)
            b.textContent = hex
            b.title = '复制 ' + hex
            b.onclick = async () => {
              try {
                await navigator.clipboard.writeText(hex)
                note.textContent = '已复制 ' + hex
              } catch {
                note.textContent = hex
              }
            }
            return b
          }),
        )
        for (const el of $('cmChoices').children)
          el.setAttribute('aria-pressed', String(el.dataset.key === key))
        refresh()
        note.textContent = '导出 33³ sRGB LUT，点击色卡可复制色值。'
      } catch (err) {
        if (id === ticket) note.textContent = (file ? '图片读取失败。' : '') + err.message
      } finally {
        image?.close?.()
        if (id === ticket) ready(!!match)
      }
    }
    for (const [key, name] of [
      ['rain', '雨夜'],
      ['desert', '暖沙'],
      ['tide', '暮色'],
      ['silver', '黑白'],
    ]) {
      const el = document.createElement('button')
      el.textContent = name
      el.dataset.key = key
      el.onclick = () => choose(key)
      $('cmChoices').append(el)
    }
    $('cmOpen').onclick = () => $('cmFile').click()
    $('cmFile').onchange = (e) => {
      const f = e.target.files[0]
      if (f) choose('', f)
      e.target.value = ''
    }
    $('cmWipe').oninput = wipe
    $('cmMix').oninput = () => {
      dialog.querySelector('output').textContent = $('cmMix').value + '%'
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(refresh)
    }
    dialog.addEventListener('close', () => {
      ++ticket
      cancelAnimationFrame(raf)
    })
    const prefix = 'Lenspath-' + two(index + 1)
    $('cmCube').onclick = () => {
      refresh()
      save(new Blob([cube(result)], { type: 'text/plain' }), prefix + '.cube')
    }
    $('cmPack').onclick = async () => {
      refresh()
      const file = {
        'grade.cube': strToU8(cube(result)),
        'palette.json': strToU8(
          JSON.stringify({ colors: palette, grade: result, aspect: project.aspect }, null, 2),
        ),
        'notes.txt': strToU8(
          '色彩参考 ' +
            palette.join(' · ') +
            '\n' +
            $('cmValues').innerText +
            '\nLUT 用于 sRGB 显示空间，不包含暗角、颗粒或景深。',
        ),
      }
      const frames = { 'preview.png': graded, 'reference.png': currentRef }
      try {
        for (const [name, c] of Object.entries(frames)) {
          const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/png'))
          file[name] = new Uint8Array(await blob.arrayBuffer())
        }
        if (dialog.open)
          save(new Blob([zipSync(file, { level: 1 })], { type: 'application/zip' }), prefix + '-colors.zip')
      } catch {
        note.textContent = '配色包导出失败，请重试。'
      }
    }
    function commit(all) {
      const next = structuredClone(project)
      const intent = mixGrade(base, match, +$('cmMix').value)
      next.shots.forEach((s, i) => {
        if (all || index === i) s.grade = readGrade(mixGrade(s.grade || {}, intent, 100))
      })
      dialog.close()
      apply(next, index)
    }
    $('cmOne').onclick = () => commit(false)
    $('cmAll').onclick = () => commit(true)
    choose('desert')
  }
}
