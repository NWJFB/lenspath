import test from 'node:test'
import assert from 'node:assert/strict'
import { unzipSync, zipSync, strToU8, strFromU8 } from 'fflate'
import { editClip, makeClip } from '../src/editModel.js'
import { saveEditPack, loadEditPack, importEditSRT, exportEditSRT, zipFiles } from '../src/editArchive.js'

function example() {
  const assets = {
    vid: {
      id: 'vid',
      type: 'video',
      name: '原片',
      frames: 100,
      file: new File([new Uint8Array([42, 78])], '镜头 1.mp4', { type: 'video/mp4' }),
    },
    pic_2: {
      id: 'pic_2',
      type: 'image',
      name: '备用画面',
      frames: 72,
      file: new File(['image'], '封面.png', { type: 'image/png' }),
    },
  }
  const video = { ...makeClip('v', assets.vid, 'V1', 0), fadeIn: 10 }
  const text = { ...makeClip('T', null, 'T1', 0), text: '收工' }
  let clips = editClip([video, text], assets, { type: 'update', id: 'v', patch: { speed: 1.5 } })
  clips = editClip(clips, assets, { type: 'split', id: 'v', at: 8, newId: 'v-2' })
  return { title: '镜头剪辑', aspect: '9:16', assets, clips }
}

async function decode(file) {
  return file.type === 'image/png' ? { type: 'image', frames: 72 } : { type: 'video', frames: 100 }
}

async function entries() {
  const bin = await saveEditPack(example())
  return unzipSync(new Uint8Array(await bin.arrayBuffer()))
}

test('shared ZIP writer omits no bytes and rejects unsafe or duplicate paths', async () => {
  const src = new Blob(['test'])
  const packed = await zipFiles([
    ['index.html', src],
    ['media/01.png', src],
  ])
  const files = unzipSync(new Uint8Array(await packed.arrayBuffer()))
  assert.equal(strFromU8(files['index.html']), 'test')
  assert.equal(strFromU8(files['media/01.png']), 'test')
  await assert.rejects(zipFiles([['../test', src]]), /路径/)
  await assert.rejects(
    zipFiles([
      ['file', src],
      ['file', src],
    ]),
    /重复/,
  )
  await assert.rejects(zipFiles([['file', new Blob()]]), /空/)
})

test('edit project restores source names, bytes, spare media, speed and partial fades', async () => {
  const project = example()
  const packed = await saveEditPack(project)
  assert.equal(packed.type, 'application/zip')
  const { title, aspect, assets, clips } = await loadEditPack(packed, decode)
  assert.equal(title, project.title)
  assert.equal(aspect, project.aspect)
  assert.deepEqual(clips, project.clips)
  assert.equal(Object.getPrototypeOf(assets), null)
  assert.equal(assets.vid.file.name, '镜头 1.mp4')
  assert.equal(assets.vid.name, '原片')
  assert.equal(assets.vid.file.type, 'video/mp4')
  assert.deepEqual(new Uint8Array(await assets.vid.file.arrayBuffer()), new Uint8Array([42, 78]))
  assert.equal(await assets.pic_2.file.text(), 'image')
})

test('empty timeline and multi-chunk files roundtrip', async () => {
  const project = { title: 'test', aspect: '1:1', assets: {}, clips: [] }
  const empty = await loadEditPack(await saveEditPack(project), assert.fail)
  assert.deepEqual(empty.clips, [])
  const bytes = new Uint8Array(2 * 1024 * 1024 + 1)
  bytes[bytes.length - 1] = 23
  project.assets.vid = { ...example().assets.vid, file: new File([bytes], 'a.mp4') }
  const loaded = await loadEditPack(await saveEditPack(project), decode)
  assert.deepEqual(new Uint8Array(await loaded.assets.vid.file.arrayBuffer()), bytes)
})

test('rejects malformed ZIPs, compressed data and extra files before decoding', async () => {
  const files = await entries()
  const store = zipSync(files, { level: 0 })
  const broken = store.slice()
  broken[broken.length - 22] ^= 0xff
  const crc = store.slice()
  crc[40] ^= 0xff
  let decodes = 0
  for (const data of [
    broken,
    crc,
    store.subarray(1),
    zipSync(files),
    zipSync({ ...files, '../bad': new Uint8Array([1]) }, { level: 0 }),
    zipSync({ ...files, 'media/unused.bin': new Uint8Array([1]) }, { level: 0 }),
  ])
    await assert.rejects(
      loadEditPack(new Blob([data]), () => {
        decodes++
      }),
    )
  assert.equal(decodes, 0)
})

test('untrusted project metadata cannot add unknown fields, invalid ids, or break timeline limits', async () => {
  const files = await entries()
  const manifest = JSON.parse(strFromU8(files['edit.json']))
  let decodes = 0
  for (const change of [
    (p) => {
      p.fps = 30
    },
    (p) => {
      p.aspect = '4:3'
    },
    (p) => {
      p.assets[0].bytes++
    },
    (p) => {
      p.assets[0].bytes = 400 * 1024 * 1024 + 1
    },
    (p) => {
      p.assets[0].frames = 24 * 601
    },
    (p) => {
      p.assets[1].id = 'constructor'
    },
    (p) => {
      p.assets[1].id = p.assets[0].id
    },
    (p) => {
      p.assets[1].filename = '../fake.jpg'
    },
    (p) => {
      p.clips[0].id = '__proto__'
    },
    (p) => {
      p.clips[0].start = 7200
    },
    (p) => {
      p.clips[1].sourceSpan = '10'
    },
    (p) => {
      p.clips[1].asset = 'missing'
    },
    (p) => {
      p.clips[2].text = 'a'.repeat(1801)
    },
    (p) => {
      p.clips[1].unknown = 1
    },
    (p) => {
      p.unknown = 1
    },
  ]) {
    const p = structuredClone(manifest)
    change(p)
    const zip = zipSync({ ...files, 'edit.json': strToU8(JSON.stringify(p)) }, { level: 0 })
    await assert.rejects(
      loadEditPack(new Blob([zip]), () => {
        decodes++
      }),
    )
  }
  assert.equal(decodes, 0)
})

test('unsuccessful load disposes every decoded file and does not return a partial project', async () => {
  const packed = await saveEditPack(example())
  let disposed = 0
  const release = () => disposed++
  await assert.rejects(
    loadEditPack(packed, async (file) => {
      if (file.type === 'image/png') throw Error('解码失败')
      return { ...(await decode(file)), dispose: release }
    }),
    /解码失败/,
  )
  assert.equal(disposed, 1)
  await assert.rejects(
    loadEditPack(packed, async (file) => ({
      ...(await decode(file)),
      frames: 100,
      dispose: release,
    })),
    /时长/,
  )
  assert.equal(disposed, 3)
})

test('SRT import accepts UTF-8 BOM and multiline cues, sorts by time, and exports T1 only', () => {
  const cues = importEditSRT(
    '\uFEFF2\r\n00:00:01,000 --> 00:00:02,000\r\n再见\r\n\r\n' +
      '1\r\n00:00:00.125 --> 00:00:01.000\r\n你好\r\n世界\r\n',
  )
  assert.deepEqual(cues, [
    { start: 3, frames: 21, text: '你好\n世界' },
    { start: 24, frames: 24, text: '再见' },
  ])
  const exportText = exportEditSRT([
    ...cues.map((c) => ({ ...c, track: 'T1' })).reverse(),
    { track: 'V1' },
    { track: 'T1', text: '   ' },
  ])
  assert.match(exportText, /^1\r\n00:00:00,125 --> 00:00:01,000/)
  assert.deepEqual(importEditSRT(exportText), cues)
})

test('SRT roundtrips one-frame cues up to the final frame and enforces limits', () => {
  const cues = Array.from({ length: 120 }, (_, i) => ({ start: 7080 + i, frames: 1, text: String(i) }))
  const source = exportEditSRT(cues.map((c) => ({ ...c, track: 'T1' })))
  assert.deepEqual(importEditSRT(source), cues)
  const invalid = [
    '',
    'bad timecodes',
    '00:00:10,000 --> 00:00:00,000\n倒放',
    '00:00:00,000 --> 00:05:00,001\n超长',
    '00:00:00,000 --> 00:00:01,000\n',
    '00:00:00,000 --> 00:00:01,000\n' + 'a'.repeat(1801),
    '00:00:00,000 --> 00:00:01,000\nA\n\n00:00:00,500 --> 00:00:02,000\nB',
    source + '\n00:00:00,000 --> 00:00:01,000\nA',
  ]
  for (const sample of invalid) assert.throws(() => importEditSRT(sample))
})
