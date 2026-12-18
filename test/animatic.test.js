import assert from 'node:assert/strict'
import test from 'node:test'
import {
  audioMap,
  audioFrame,
  orderCards,
  animaticAt,
  snapToBeats,
  lengthOf,
  soundtrackWav,
  encodeAnimatic,
  captionPages,
} from '../src/animatic.js'

const stereo = (l, r) => ({ numberOfChannels: 2, getChannelData: (i) => (i ? r : l) })
const clips = [24, 24, 12].map((frames, i) => ({ frames, fade: i === 1, name: String(i) }))

test('long captions preserve all 240 characters and wrap into two-line pages', () => {
  const text = '星门还在等我们'.repeat(35).slice(0, 240)
  const pages = captionPages(text, 20, (s) => Array.from(s).length)
  assert.equal(pages.length, 6)
  assert.ok(pages.every((page) => page.length === 2))
  assert.equal(pages.flat().join(''), text)
  assert.deepEqual(
    captionPages('起点\n🚀到达\n结尾', 3, (s) => Array.from(s).length),
    [['起点', '🚀到达'], ['结尾']],
  )
})

test('dissolves fit inside the incoming shot, including tiny clips and the final frame', () => {
  assert.deepEqual(animaticAt(clips, 23), { index: 0, start: 0, phase: 1, alpha: 1 })
  assert.deepEqual(animaticAt(clips, 24), { index: 1, start: 24, phase: 0, alpha: 1 / 9 })
  assert.equal(animaticAt(clips, 32).alpha, 1)
  assert.equal(animaticAt(clips, 47).phase, 1)
  assert.equal(animaticAt(clips, 48).index, 2)
  const tiny = [
    { frames: 1, fade: true },
    { frames: 1, fade: true },
  ]
  assert.deepEqual(animaticAt(tiny, 1), { index: 1, start: 1, phase: 0, alpha: 1 })
  assert.throws(() => animaticAt([], 0), /请先加入画面/)
})

test('card moves preserve content, duration and original ordering for undo', () => {
  const moved = orderCards(clips, 0, 2)
  assert.deepEqual(
    moved.map((c) => c.name),
    ['1', '2', '0'],
  )
  assert.equal(lengthOf(moved), 60)
  assert.deepEqual(orderCards(moved, 2, 0), clips)
  assert.equal(orderCards(moved, -1, 2), moved)
})

test('attack estimates ignore silence, preserve right-channel-only transients and do not double-trigger', () => {
  const l = new Float32Array(48000 * 2),
    r = new Float32Array(l.length)
  assert.deepEqual(audioMap([l, r]).beats, [])
  for (const i of [0, 12, 24, 36]) {
    r.fill(0.7, i * 2000, i * 2000 + 900)
    r.fill(0.15, i * 2000 + 2200, i * 2000 + 2600)
  }
  const { beats, peaks } = audioMap([l, r])
  assert.deepEqual(beats, [0, 12, 24, 36])
  assert.equal(peaks.length, 48)
  assert.ok(peaks[12] > 0.69 && peaks[12] < 0.71)
})

test('beat alignment accounts for source offset, caps drift and preserves timeline length', () => {
  const next = snapToBeats(clips, [22, 44], 3)
  assert.deepEqual(
    next.map((c) => c.frames),
    [25, 22, 13],
  )
  assert.equal(lengthOf(next), lengthOf(clips))
  assert.deepEqual(
    clips.map((c) => c.frames),
    [24, 24, 12],
  )
  assert.deepEqual(snapToBeats(clips, [10, 36]), clips)
  assert.deepEqual(
    snapToBeats([{ frames: 360 }, { frames: 20 }], [362]).map((c) => c.frames),
    [360, 20],
  )
  assert.deepEqual(
    snapToBeats([{ frames: 3 }, { frames: 4 }], [1]).map((c) => c.frames),
    [3, 4],
  )
})

test('snap leaves all legal cards bounded over many adjacent offsets and irregular beats', () => {
  const input = Array.from({ length: 24 }, (_, i) => ({ frames: [1, 2, 5, 333, 360, 14][i % 6] }))
  const beats = Array.from({ length: 620 }, (_, i) => i * 5)
  for (let i = -20; i < 20; i++) {
    const next = snapToBeats(input, beats, i)
    assert.equal(lengthOf(next), lengthOf(input))
    let drift = 0
    next.forEach((clip, i) => {
      assert.ok(clip.frames > 0 && clip.frames <= 360)
      drift += clip.frames - input[i].frames
      assert.ok(Math.abs(drift) <= 8)
    })
  }
})

test('48 kHz stereo PCM pads, delays or trims by exactly 2000 samples per video frame', () => {
  const l = new Float32Array(3000),
    r = new Float32Array(3000)
  l.fill(0.5)
  r.fill(-0.5)
  l[2000] = 1
  const delayed = audioFrame([l, r], 0, 1, 0.5)
  assert.equal(delayed.length, 4000)
  assert.ok(delayed.every((x) => x === 0))
  const sound = audioFrame([l, r], 1, 1, 0.5)
  assert.equal(sound[0], 0.25)
  assert.equal(sound[2000], -0.25)
  const trim = audioFrame([l], 0, -1, 1)
  assert.equal(trim[0], 1)
  assert.equal(trim[2000], 1)
  assert.equal(trim[999], 0.5)
  assert.equal(trim[1000], 0)
})

test('WAV file has exactly the timeline duration, channel order, sample rate and gain', async () => {
  const l = new Float32Array([0.5]),
    r = new Float32Array([-0.5])
  const file = soundtrackWav({ buffer: stereo(l, r), offset: 1, gain: 0.5 }, 3)
  const raw = await file.arrayBuffer()
  const view = new DataView(raw)
  assert.equal(file.type, 'audio/wav')
  assert.equal(new TextDecoder().decode(raw.slice(0, 4)), 'RIFF')
  assert.equal(view.getUint16(22, true), 2)
  assert.equal(view.getUint32(24, true), 48000)
  assert.equal(view.getUint32(40, true), 3 * 2000 * 4)
  assert.equal(raw.byteLength, 44 + 3 * 2000 * 4)
  assert.equal(view.getInt16(44, true), 0)
  assert.equal(view.getInt16(44 + 8000, true), 8192)
  assert.equal(view.getInt16(44 + 8002, true), -8192)
  assert.equal(view.getInt16(44 + 8004, true), 0)
})

test('cancel before encoding does not initialize browser codecs', async () => {
  await assert.rejects(encodeAnimatic(clips, '16:9', null, { signal: AbortSignal.abort() }), {
    name: 'AbortError',
  })
})
