import test from 'node:test'
import assert from 'node:assert/strict'
import { strToU8, strFromU8, unzipSync, zipSync } from 'fflate'
import { exportPack, markdown, openPack, subtitles } from '../src/export.js'
import { demo, nightDemo, parseProject } from '../src/model.js'

const canvas = () => ({ toBlob: (cb) => cb(new Blob(['frame'])) })
const json = (p) => strToU8(JSON.stringify(p))
const stored = (files) => zipSync(files, { level: 0 })
const file = (bytes) => new File([bytes], 'lenspath.zip')
const contents = async (blob) => unzipSync(new Uint8Array(await blob.arrayBuffer()))

test('v2 ZIP preserves shot timing, keyframe lenses, dialogue, assets, and the original edit', async () => {
  const p = nightDemo()
  for (const a of p.actors) a.asset = 'model_01'
  p.shots.find((s) => s.keys).keys[0].lens = 67
  const original = structuredClone(p)
  const calls = [],
    progress = [],
    requested = []
  const model = new Uint8Array([1, 2, 3, 4])
  const promise = exportPack(
    p,
    (shot, phase, aspect, time, extent) => {
      calls.push([shot.name, phase, aspect, time, extent])
      return canvas()
    },
    (n, max) => progress.push([n, max]),
    (id) => {
      requested.push(id)
      return model
    },
  )
  p.shots[0].name = 'Export must keep the old name'
  const blob = await promise
  const archive = await contents(blob)
  assert.equal(blob.type, 'application/zip')
  assert.deepEqual(requested, ['model_01'])
  assert.deepEqual(parseProject(strFromU8(archive['project.json'])), original)
  assert.deepEqual(archive['assets/model_01.glb'], model)
  assert.equal(strFromU8(archive['dialogue.srt']), subtitles(original))
  assert.match(strFromU8(archive['camera.py']), /scene\.camera = camera/)
  assert.match(strFromU8(archive['storyboard.md']), /67 mm \| 关键帧/)
  assert.equal(Object.keys(archive).length, 5 + original.shots.length * 2)
  let time = 0
  for (const [i, shot] of original.shots.entries()) {
    const n = String(i + 1).padStart(2, '0')
    assert.deepEqual(progress[i], [i + 1, original.shots.length])
    assert.deepEqual(calls[2 * i], [shot.name, 0, original.aspect, time, 1920])
    const last = shot.duration - 1 / 24
    assert.deepEqual(calls[2 * i + 1], [shot.name, last / shot.duration, original.aspect, time + last, 1920])
    for (const name of [n + '.png', n + '-end.png']) assert.equal(strFromU8(archive[name]), 'frame')
    time += shot.duration
  }
  const models = []
  const restored = await openPack(blob, async (bytes, id, name) =>
    models.push([new Uint8Array(bytes), id, name]),
  )
  assert.deepEqual(models, [[model, 'model_01', 'model_01.glb']])
  assert.deepEqual(restored, original)
})

test('legacy archives and projects without dialogue remain usable', async () => {
  const p = demo()
  const v1 = stored({
    'project.json': json(p),
    'storyboard.md': strToU8('original'),
    '01.png': strToU8('frame'),
  })
  assert.deepEqual(await openPack(file(v1)), p)
  const blob = await exportPack(p, canvas)
  assert.equal((await contents(blob))['dialogue.srt'], undefined)
  assert.deepEqual(await openPack(blob), p)
  assert.equal(subtitles(p), '')
})

test('SubRip includes complete speaker lines, skips silent time and carries minutes', () => {
  const p = {
    shots: [
      { duration: 58 },
      { duration: 4, line: '甲：你好。' },
      { duration: 3 },
      { duration: 2, line: '乙：走吧。' },
    ],
  }
  assert.equal(
    subtitles(p),
    '1\r\n00:00:58,000 --> 00:01:02,000\r\n甲：你好。\r\n\r\n2\r\n00:01:05,000 --> 00:01:07,000\r\n乙：走吧。\r\n\r\n',
  )
})

test('Markdown escapes user text outside fenced prompts', () => {
  const p = demo()
  p.title = '<user>&'
  p.shots[0].name = 'a|[b](c)'
  const md = markdown(p)
  assert.doesNotMatch(md, /<user>|\[b\]\(c\)/)
  assert.match(md, /a&#124;/)
  assert.match(md, /01-end\.png/)
})

test('read only data used by the project, never load unused models or execute scripts', async () => {
  const p = demo()
  const bytes = stored({
    'project.json': json(p),
    '01.png': new Uint8Array(800000),
    'camera.py': strToU8('ignored'),
    'assets/other.glb': new Uint8Array(100000),
  })
  const blob = file(bytes)
  let read = 0
  const source = {
    size: blob.size,
    slice(...args) {
      const part = blob.slice(...args)
      read += part.size
      return part
    },
  }
  assert.deepEqual(await openPack(source, () => assert.fail()), p)
  assert.ok(read < 5000)
})

test('archive reader rejects malformed, duplicate, compressed, oversized and corrupt entries', async () => {
  const entries = { 'project.json': json(demo()) }
  const valid = stored(entries)
  const badCrc = valid.slice()
  badCrc[50] ^= 1
  const dup = Buffer.from(stored({ ...entries, '01.png': new Uint8Array(1), '02.png': new Uint8Array(1) }))
  for (let i = dup.indexOf('02.png'); i >= 0; i = dup.indexOf('02.png')) dup[i + 1] = 49
  const inconsistent = valid.slice()
  inconsistent[30] ^= 1
  const oversized = Buffer.from(stored({ ...entries, 'assets/a.glb': new Uint8Array(1) }))
  const directory = oversized.lastIndexOf('assets/a.glb') - 46
  oversized.writeUInt32LE(32 * 1024 * 1024 + 1, directory + 20)
  oversized.writeUInt32LE(32 * 1024 * 1024 + 1, directory + 24)
  for (const bytes of [
    new Uint8Array(80),
    valid.slice(0, -1),
    badCrc,
    dup,
    inconsistent,
    oversized,
    stored({ ...entries, '../01.png': new Uint8Array() }),
    stored({ '01.png': new Uint8Array() }),
    zipSync(entries, { level: 6 }),
  ])
    await assert.rejects(openPack(file(bytes)), /分镜包/)
  await assert.rejects(openPack({ size: 1024 ** 3 }), /分镜包/)
})

test('missing models and PNG encoding failures do not return partial exports or imports', async () => {
  const p = nightDemo()
  p.actors[0].asset = 'missing'
  await assert.rejects(exportPack(p, canvas), /模型/)
  await assert.rejects(openPack(file(stored({ 'project.json': json(p) }))), /模型/)
  await assert.rejects(
    exportPack(demo(), () => ({ toBlob: (cb) => cb(null) })),
    /PNG/,
  )
})
