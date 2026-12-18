import test from 'node:test'
import assert from 'node:assert/strict'
import { strFromU8, unzipSync } from 'fflate'
import { makeClip } from '../src/editModel.js'
import { losslessFile, readLossless, hyperPack } from '../src/editBridge.js'

const video = {
  id: 'm',
  type: 'video',
  frames: 240,
  width: 1920,
  height: 1080,
  audio: {},
  file: new File(['movie'], 'scene.mp4', { type: 'video/mp4' }),
}
const movie = { ...makeClip('camera', video, 'V1', 0), offset: 24, frames: 48, speed: 1.5, name: '镜头一' }
const overlay = {
  id: 'still',
  type: 'image',
  frames: 72,
  width: 1000,
  height: 1000,
  file: new File(['picture'], '../<iframe>.png', { type: 'image/png' }),
}
const insert = { ...makeClip('detail', overlay, 'V2', 12), frames: 24, scale: 0.5, filter: 'warm' }
const sub = { ...makeClip('title', null, 'T1', 2), frames: 24, text: '<img src=x onerror="bad()"> & 你好' }
const project = {
  title: '</title><script>bad()</script>',
  clips: [movie, insert, sub],
  assets: { m: video, still: overlay },
  width: 1280,
  height: 720,
}

test('LosslessCut source time uses speed, not placement, and includes only the chosen asset', () => {
  const second = {
    ...movie,
    id: 'b',
    start: 72,
    offset: 238,
    frames: 2,
    speed: 1.5,
    sourceSpan: 2,
    name: '最后两帧',
  }
  const file = losslessFile([second, insert, sub, movie], video, 'V1')
  const data = JSON.parse(file)
  assert.equal(data.mediaFileName, 'scene.mp4')
  assert.equal(data.version, 2)
  assert.equal(data.cutSegments[0].selected, true)
  assert.equal(data.cutSegments[0].start, 1)
  assert.equal(data.cutSegments[0].end, 4)
  assert.equal(data.cutSegments[1].end, 10)
  assert.deepEqual(readLossless(file, video), [
    { start: 24, frames: 72, name: '镜头一' },
    { start: 238, frames: 2, name: '最后两帧' },
  ])
  assert.throws(() => losslessFile([sub], video, 'V1'))
  assert.throws(() => losslessFile([insert], overlay, 'V2'))
})

test('LosslessCut avoids duplicating detached audio but keeps repeated shots on the chosen track', () => {
  const audio = { ...movie, id: 'sound', track: 'A1', speed: 1, frames: 72 }
  const repeat = { ...movie, id: 'repeat', start: 48 }
  const list = [movie, audio, repeat]
  assert.equal(readLossless(losslessFile(list, video, 'A1'), video).length, 1)
  assert.equal(readLossless(losslessFile(list, video, 'V1'), video).length, 2)
})

test('LLC v1/v2 JSON5 accepts comments and trailing commas, skips markers and deselected segments', () => {
  const data = "{version:1,mediaFileName:'scene.mp4',cutSegments:[// v1\n{end:1,name:'初见',},]}"
  assert.deepEqual(readLossless(data, video), [{ start: 0, frames: 24, name: '初见' }])
  const selected =
    "{version:2,cutSegments:[{start:1,end:2,name:'A',selected:false},{start:3,name:'mark'},{start:3.25,end:4.5,name:'B'}]}"
  assert.deepEqual(readLossless(selected, video), [{ start: 78, frames: 30, name: 'B' }])
  for (const invalid of [
    data.replace('scene', 'other'),
    data.replace('end:1', 'end:Infinity'),
    data.replace('end:1', 'end:12'),
    data.replace('end:1', 'end:0.002'),
    data.replace('version:1', 'version:2'),
    '{version:2,cutSegments:[]}',
    'alert(1)',
  ])
    assert.throws(() => readLossless(invalid, video))
})

async function unpack(job) {
  const blob = await hyperPack(job)
  assert.equal(blob.type, 'application/zip')
  const pack = unzipSync(new Uint8Array(await blob.arrayBuffer()))
  return { pack, html: strFromU8(pack['index.html']) }
}

test('HyperFrames declarative clips keep timing, media trims and dimensions with no executable source input', async () => {
  const { pack, html } = await unpack(project)
  assert.equal(strFromU8(pack['media/001.mp4']), 'movie')
  assert.equal(strFromU8(pack['media/002.png']), 'picture')
  assert.match(
    html,
    /data-composition-id="main" data-no-timeline data-start="0" data-duration="2" data-width="1280" data-height="720"/,
  )
  assert.match(html, /data-media-start="1" data-playback-rate="1.5"/)
  assert.match(html, /data-has-audio="true"/)
  assert.match(html, /data-track-index="1" data-start="0.5" data-duration="1"/)
  assert.match(html, /width:360px;height:360px/)
  assert.match(html, /&lt;img src=x onerror=&quot;bad\(\)&quot;&gt; &amp; 你好/)
  assert.ok(!html.includes('<script') && !html.includes('src=x onerror="'))
  assert.deepEqual(Object.keys(pack).sort(), ['README.txt', 'index.html', 'media/001.mp4', 'media/002.png'])
})

test('Independent audio from a repeated source keeps the original video muted and linked, with a single media file', async () => {
  const sound = { ...makeClip('sound', video, 'A2', 6), frames: 24, offset: 48, volume: 0.3, fadeOut: 6 }
  const { html, pack } = await unpack({ ...project, clips: [movie, sound] })
  assert.match(html, /<video [^>]* muted playsinline>/)
  assert.equal(html.match(/data-link="pair-0"/g).length, 2)
  assert.equal(html.match(/<audio /g).length, 2)
  assert.match(
    html,
    /data-media-start="2" data-playback-rate="1" data-volume="0.3" data-fade-in="0" data-fade-out="0.25"/,
  )
  assert.equal(Object.keys(pack).filter((path) => path.startsWith('media/')).length, 1)
})

test('HyperFrames rejects missing files, unsafe values and empty tracks', async () => {
  await assert.rejects(hyperPack({ ...project, clips: [] }))
  await assert.rejects(hyperPack({ ...project, width: '"><script>' }))
  await assert.rejects(hyperPack({ ...project, clips: [{ ...sub, color: 'red;position:absolute' }] }))
  await assert.rejects(hyperPack({ ...project, assets: { m: { ...video, file: null } }, clips: [movie] }))
})
