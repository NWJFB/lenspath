import { test } from 'node:test'
import assert from 'node:assert/strict'
import { unzipSync, strFromU8 } from 'fflate'
import { referencePack, referencePrompt, referenceSheet } from '../src/shotpack.js'
import { restoreSheet } from '../src/reference.js'

const settings = {
  name: '桥边',
  sourceName: 'scene  2.mp4',
  aspect: '16:9',
  startFrame: 24 * 60 - 1,
  subject: '蓝衣行人',
  style: '低饱和度',
}
const shot = {
  from: 0,
  to: 30,
  title: '回头',
  action: '她向后看。',
  scale: '近景',
  palette: ['#101113', '#abcdef', '#203040', '#a03cf0', '#b22a5a'],
  motion: 'left',
  confidence: 0.72,
  manual: false,
}

// Test the export with a reusable source canvas. The tiny fake encoder
// records the frame number so a stale capture or an off-by-one is visible.
function setup(t) {
  const frames = [],
    drawn = [],
    progress = [],
    labels = []
  const context = {
    beginPath() {},
    moveTo() {},
    lineTo() {},
    fill() {},
    fillRect() {},
    fillText(text) {
      labels.push(text)
    },
    measureText(text) {
      return { width: text.length * 20 }
    },
    drawImage(canvas) {
      drawn.push(canvas.frame)
    },
  }
  const canvas = () => ({
    width: 1280,
    height: 720,
    getContext: () => context,
    toBlob(callback, type) {
      callback(new Blob([String(this.frame ?? 'sheet')], { type }))
    },
  })
  const source = canvas()
  globalThis.document = { createElement: canvas }
  t.after(() => {
    delete globalThis.document
  })
  return {
    frames,
    drawn,
    progress,
    labels,
    source,
    options: {
      async capture(frame) {
        frames.push(frame)
        source.frame = frame
        return source
      },
      onProgress: (done, total) => progress.push([done, total]),
    },
  }
}

async function unpack(blob) {
  assert.equal(blob.type, 'application/zip')
  return unzipSync(new Uint8Array(await blob.arrayBuffer()))
}

test('prompt binds both references, preserves annotation and describes image-space movement', () => {
  const prompt = referencePrompt(shot, settings)
  assert.match(prompt, /^@图1 为首帧.*\n@图2 为尾帧/)
  for (const token of ['1.25 秒', '30 帧', '画面左移', '近景', shot.action, settings.subject, settings.style])
    assert.ok(prompt.includes(token))
  assert.doesNotMatch(prompt, /。。|镜头左移|摄影机左移/)
  const blank = referencePrompt({ ...shot, action: '', scale: '未标注', motion: 'mixed' }, {})
  assert.match(blank, /局部或复杂运动/)
  assert.doesNotMatch(blank, /未标注|undefined|蓝衣行人|向后看/)
})

test('7 shots produce two sheets, three frames each and a round-trippable edit list', async (t) => {
  const { options, frames, drawn, progress } = setup(t)
  const shots = Array.from({ length: 7 }, (_, i) => ({
    ...shot,
    from: i * 30,
    to: (i + 1) * 30,
    manual: i === 1,
  }))
  const files = await unpack(await referencePack(shots, settings, options))
  assert.equal(Object.keys(files).length, 27)
  assert.deepEqual(
    frames,
    shots.flatMap(({ from, to }) => [from, from + 15, to - 1]),
  )
  assert.deepEqual(
    drawn,
    shots.map((s) => s.from + 15),
  )
  assert.deepEqual(
    progress,
    frames.map((_, i) => [i + 1, 21]),
  )
  assert.equal(strFromU8(files['frames/01-first.jpg']), '0')
  assert.equal(strFromU8(files['frames/07-mid.jpg']), '195')
  assert.equal(strFromU8(files['frames/07-last.jpg']), '209')
  assert.ok(files['sheet-01.jpg'] && files['sheet-02.jpg'])
  assert.deepEqual(JSON.parse(strFromU8(files['analysis.json'])), { version: 1, settings, shots })
  const restored = restoreSheet(
    strFromU8(files['analysis.json']),
    settings.sourceName,
    settings.startFrame + 210,
  )
  assert.equal(restored.start, settings.startFrame)
  assert.equal(restored.total, 210)
  assert.equal(restored.notes[1].manual, true)
  assert.equal(restored.notes[1].action, shot.action)
  const edl = strFromU8(files['timeline.edl'])
  assert.match(edl, /FCM: NON-DROP FRAME\r\n/)
  assert.match(edl, /001  LPREF001 V     C        00:00:59:23 00:01:01:05 01:00:00:00 01:00:01:06\r\n/)
  assert.match(edl, /002  LPREF001 V     C        00:01:01:05 00:01:02:11 01:00:01:06 01:00:02:12\r\n/)
  assert.equal(edl.match(/\* FROM CLIP NAME: scene  2\.mp4/g).length, 7)
  const md = strFromU8(files['storyboard.md'])
  assert.match(md, /估计置信度 72%/)
  assert.match(md, /手动标注/)
  assert.match(md, /sheet-02\.jpg/)
  assert.match(md, /frames\/07-last\.jpg/)
  const csv = files['shots.csv']
  assert.deepEqual([...csv.slice(0, 3)], [239, 187, 191])
  assert.match(strFromU8(csv), /"画面左移","手动"/)
})

test('standalone portrait contact sheet only reads six middle frames', async (t) => {
  const { source, options, frames, drawn, progress } = setup(t)
  source.width = 405
  const shots = Array.from({ length: 10 }, (_, i) => ({ ...shot, from: i * 5, to: i * 5 + 5 }))
  const blob = await referenceSheet(shots, { ...settings, aspect: '9:16' }, options)
  assert.equal(blob.type, 'image/jpeg')
  assert.deepEqual(frames, [2, 7, 12, 17, 22, 27])
  assert.deepEqual(drawn, frames)
  assert.deepEqual(progress.at(-1), [6, 6])
})

test('single frames stay within range and file paths or private metadata are not copied', async (t) => {
  const { options, frames } = setup(t)
  const files = await unpack(
    await referencePack(
      [{ ...shot, to: 1, preview: 'hidden' }],
      { ...settings, sourceName: 'C:\\private\\clip.mp4', url: 'blob:hidden' },
      options,
    ),
  )
  assert.deepEqual(frames, [0, 0, 0])
  assert.doesNotMatch(strFromU8(files['analysis.json']), /private|hidden/)
  assert.match(strFromU8(files['timeline.edl']), /FROM CLIP NAME: clip\.mp4/)
  assert.ok(!Object.keys(files).some((path) => path.endsWith('.mp4')))
})

test('user prose stays inert in Markdown, CSV and EDL, long labels are clipped on the sheet only', async (t) => {
  const { options, labels } = setup(t)
  const title = '\t=SUM(1,2)"\n![alt](https://example.org)' + '镜'.repeat(120)
  const action = '\u200b+2\r\n\x60\x60\x60<img src=x> ' + '动'.repeat(33000)
  const files = await unpack(
    await referencePack(
      [{ ...shot, title, action }],
      {
        ...settings,
        name: '<script>',
        sourceName: 'clip.mp4\n002  EXTRA',
      },
      options,
    ),
  )
  assert.ok(labels.some((text) => text.endsWith('…')))
  const md = strFromU8(files['storyboard.md'])
  assert.doesNotMatch(md, /<script>|!\[alt\]|^<img|^\x60\x60\x60/m)
  assert.match(md, /^    \+2 \x60\x60\x60<img/m)
  const csv = strFromU8(files['shots.csv'])
  assert.match(csv, /"'=SUM\(1,2\)""/)
  assert.match(csv, /"'\+2 /)
  assert.ok(csv.includes('…"'))
  assert.equal(csv.split('\r\n').length, 3)
  assert.doesNotMatch(strFromU8(files['timeline.edl']), /^002/m)
  assert.equal(JSON.parse(strFromU8(files['analysis.json'])).shots[0].action, action)
})

test('cancel and encoding errors reject without returning incomplete downloads', async (t) => {
  const { options, source, frames } = setup(t)
  const ctrl = new AbortController()
  await assert.rejects(
    referencePack([shot], settings, { ...options, signal: ctrl.signal, onProgress: () => ctrl.abort() }),
    { name: 'AbortError' },
  )
  assert.deepEqual(frames, [0])
  source.toBlob = (callback) => callback(null)
  await assert.rejects(referencePack([shot], settings, options), /JPEG/)
  await assert.rejects(referenceSheet([], settings, options), /有效片段/)
  await assert.rejects(referencePack([{ ...shot, to: 0 }], settings, options), /时间码/)
})
