import test from 'node:test'
import assert from 'node:assert/strict'
import { checkEdit, clipGain, editClip, editLength, makeClip, mixEdit, snapEdit } from '../src/editModel.js'
import { rulerSteps, snapDistance, voiceRegions, zoomScale } from '../src/editRuler.js'

const assets = {
  scene: { id: 'scene', type: 'video', frames: 150 },
  still: { id: 'still', type: 'image', frames: 72 },
  music: { id: 'music', type: 'audio', frames: 120 },
  silent: { id: 'silent', type: 'video', frames: 10, audio: null },
}
const make = (id, start = 0, track = 'V1', asset = 'scene') => makeClip(id, assets[asset], track, start)
const change = (list, op) => editClip(list, assets, { id: 'v', ...op })

test('reorder across unequal shots preserves gaps, endpoints and other tracks', () => {
  const first = { ...make('v', 4), frames: 30, offset: 3 }
  const middle = make('w', 40, 'V1', 'still')
  const final = { ...make('z', 122), frames: 40 }
  const score = make('m', 0, 'A2', 'music')
  const items = [middle, final, first, score]
  const moved = change(items, { type: 'reorder', target: 'z' })
  assert.deepEqual(
    moved.map((c) => c.start),
    [4, 82, 132, 0],
  )
  assert.equal(editLength(moved), 162)
  assert.deepEqual(change(moved, { type: 'reorder', target: 'w' }), items)
  assert.throws(() => change(items, { type: 'reorder', target: 'm' }), /同一轨道/)
})

test('track boundaries are half-open and the longest layer determines the final duration', () => {
  const first = make('v')
  const second = make('w', 150)
  const title = makeClip('t', null, 'T1', 0)
  let all = [second, title, first, make('overlay', 33, 'V2', 'still')]
  assert.equal(editLength([]), 0)
  assert.equal(editLength(all), 300)
  assert.deepEqual(checkEdit(all, assets), all)
  all = change(all, { type: 'add', clip: make('score', 200, 'A1', 'music') })
  assert.equal(editLength(all), 320)
  assert.throws(() => change(all, { type: 'move', start: 1 }), /重叠/)
  assert.throws(() => change(all, { type: 'add', clip: title }), /重复/)
  assert.equal(first.start, 0)
  assert.equal(all[0].id, 'w')
})

test('only legal track and asset combinations are accepted, even after a move', () => {
  assert.throws(() => checkEdit([make('m', 0, 'V2', 'music')], assets), /视频轨/)
  assert.throws(() => checkEdit([make('m', 0, 'A2', 'still')], assets), /声音轨/)
  assert.throws(() => checkEdit([make('m', 0, 'A1', 'silent')], assets), /声音轨/)
  assert.throws(() => checkEdit([make('m', 0, 'T1')], assets), /字幕轨/)
  assert.throws(() => checkEdit([make('m', 0, 'V7')], assets), /轨道/)
  assert.throws(() => checkEdit([{ ...make('m'), asset: 'toString' }], assets), /素材/)
  assert.equal(change([make('v')], { type: 'move', start: 2, track: 'V2' })[0].track, 'V2')
  assert.throws(() => change([make('v', 0, 'A2', 'music')], { type: 'move', start: 1, track: 'V1' }))
})

test('invalid numbers, end limits, unrelated clip IDs and malformed styling are rejected', () => {
  const clip = make('v')
  for (const patch of [
    { frames: 0 },
    { frames: 1.25 },
    { offset: -1 },
    { offset: NaN },
    { offset: 1 },
    { sourceSpan: -1 },
    { volume: -1 },
    { volume: 2.01 },
    { speed: 4.1 },
    { speed: 0.249 },
    { speed: Infinity },
    { start: -1 },
    { start: 7200 - 149 },
    { fadeIn: 151 },
    { fadeOut: 0.1 },
    { fadeInCurve: [1, 0] },
    { x: 1.01 },
    { y: -1 },
    { opacity: '1' },
    { scale: 4.1 },
    { fit: 'fill' },
    { filter: 'unknown' },
    { color: '#abc' },
    { fontSize: 26 },
    { text: null },
  ])
    assert.throws(() => checkEdit([{ ...clip, ...patch }], assets), Error, JSON.stringify(patch))
  assert.throws(() => change([clip], { type: 'remove', id: 'other' }))
  assert.equal(editLength(checkEdit([make('last', 7200 - 150)], assets)), 7200)
  const full = Array.from({ length: 120 }, (_, i) => ({ ...make(String(i), i), frames: 1 }))
  assert.equal(checkEdit(full, assets).length, 120)
  assert.throws(() => change(full, { type: 'add', clip: make('other', 120) }), /120/)
})

test('splits preserve source time on fractional frames and never create zero-length clips', () => {
  const clip = Object.freeze({ ...make('v', 11), speed: 1.25, frames: 50, offset: 2.5 })
  const op = { type: 'split', newId: 'new', at: 16 }
  const result = change(Object.freeze([clip]), op)
  assert.deepEqual(
    result.map((c) => [c.id, c.start, c.frames, c.offset]),
    [
      ['v', 11, 5, 2.5],
      ['new', 16, 45, 8.75],
    ],
  )
  assert.equal(editLength(result), 61)
  assert.equal(clip.frames, 50)
  for (const at of [10, 11, 11.5, 61, 62]) assert.throws(() => change([clip], { ...op, at }))
  assert.throws(() => change([clip], { ...op, newId: 'v' }))
})

test('fades crossing a split keep their gain on both halves at every half frame', () => {
  const clip = { ...make('v'), frames: 32, fadeIn: 21, fadeOut: 18 }
  for (let at = 1; at < clip.frames; at++) {
    const [left, right] = change([clip], { type: 'split', at, newId: 'new' })
    for (let t = 0; t <= clip.frames; t += 0.5) {
      const actual = t <= at ? clipGain(left, t) : clipGain(right, t - at)
      assert.ok(Math.abs(clipGain(clip, t) - actual) < 1e-10)
    }
    assert.ok(Math.abs(clipGain(left, at) - clipGain(right, 0)) < 1e-10)
  }
})

test('trim uses timeline boundaries and scaled source handles; stills can be extended', () => {
  const v = { ...make('v', 12), frames: 60, offset: 18, speed: 1.5, fadeOut: 10 }
  const left = (at) => change([v], { type: 'trim', edge: 'left', at })[0]
  const right = (at) => change([v], { type: 'trim', edge: 'right', at })[0]
  assert.equal(left(0).offset, 0)
  assert.equal(left(16).offset, 24)
  assert.equal(left(16).frames, 56)
  assert.equal(right(13).fadeOut, 1)
  assert.equal(right(100).frames, 88)
  assert.throws(() => right(101), /素材/)
  assert.throws(() => left(72))
  assert.throws(() => right(12))
  assert.throws(() => change([make('v', 10)], { type: 'trim', edge: 'left', at: 9 }), /入点/)
  assert.equal(
    change([make('v', 10, 'V2', 'still')], { type: 'trim', edge: 'right', at: 250 })[0].frames,
    240,
  )
})

test('repeat speed changes keep source coverage, gaps and other tracks fixed', () => {
  const original = [make('v'), make('later', 152), make('overlay', 83, 'V2')]
  const update = (list, speed) => change(list, { type: 'update', patch: { speed } })
  const fast = update(original, 4)
  assert.equal(fast[0].frames, 38)
  assert.equal(fast[1].start, 40)
  assert.equal(fast[2].start, 83)
  const slow = update(fast, 0.25)
  assert.equal(slow[0].frames, 600)
  assert.equal(slow[1].start, 602)
  assert.equal(slow[2].start, 83)
  assert.equal(update(slow, 1)[0].frames, 150)
  assert.equal(original[1].start, 152)
  assert.throws(() => update([make('v', 6900)], 0.25), /5 分钟/)
})

test('ripple removal moves downstream clips only on the original track', () => {
  const list = [make('first'), make('v', 150), make('last', 310), make('other', 320, 'V2')]
  assert.deepEqual(
    change(list, { type: 'remove', ripple: true }).map((c) => c.start),
    [0, 160, 320],
  )
  assert.deepEqual(
    change(list, { type: 'remove', ripple: false }).map((c) => c.start),
    [0, 310, 320],
  )
})

test('snap uses nearby edit points, including the playhead and zero but never the moving clip itself', () => {
  const all = [make('v', 50), make('b', 220)]
  assert.equal(snapEdit(all, 'v', 49, 2, 120), 49)
  assert.equal(snapEdit(all, 'v', 219, 2, 218), 218)
  assert.equal(snapEdit(all, 'v', 221, 2, 123), 220)
  assert.equal(snapEdit(all, 'v', 368, 2, 123), 370)
  assert.equal(snapEdit(all, 'v', 1, 2), 0)
})

test('silent or fully muted edits never allocate an offline audio context', async () => {
  assert.equal(await mixEdit([], {}), null)
  assert.equal(await mixEdit([make('v', 0, 'V2', 'silent')], assets), null)
  assert.equal(await mixEdit([{ ...make('v'), volume: 0 }], { scene: { ...assets.scene, audio: {} } }), null)
})

function stereo(rate, frameCount) {
  const length = Math.floor((rate * frameCount) / 24)
  const channels = [new Float32Array(length), new Float32Array(length)]
  return {
    sampleRate: rate,
    length,
    numberOfChannels: 2,
    getChannelData: (channel) => channels[channel],
    write(channel, start, end, amplitude) {
      channels[channel].fill(amplitude, Math.floor((start * rate) / 24), Math.floor((end * rate) / 24))
    },
  }
}

test('silence detection uses both channels, preserves short gaps and bounds padding to the trimmed clip', () => {
  const sound = stereo(48000, 60)
  assert.deepEqual(voiceRegions(sound, 12, 38), [])
  sound.write(0, 0, 10, 0.5)
  sound.write(0, 15, 20, 0.2)
  sound.write(1, 30, 33, -0.3)
  sound.write(1, 45, 49, 0.4)
  sound.write(1, 51, 60, 0.3)
  // A 10-frame pause is kept. An exact 12-frame pause opens a new region.
  assert.deepEqual(voiceRegions(sound, 12, 38), [
    { start: 0, end: 24 },
    { start: 30, end: 38 },
  ])
  assert.deepEqual(voiceRegions(sound, 12, 38, -40, 10, 0), [
    { start: 3, end: 8 },
    { start: 18, end: 21 },
    { start: 33, end: 37 },
  ])
})

test('silence detection respects dB threshold and fractional source offsets at 44.1 kHz', () => {
  const sound = stereo(44100, 18)
  sound.write(0, 0, 18, 0.009)
  sound.write(1, 5.25, 8.25, 0.011)
  assert.deepEqual(voiceRegions(sound, 2.25, 16, -40, 12, 0), [{ start: 3, end: 6 }])
  assert.deepEqual(voiceRegions(sound, 2.25, 16, -36), [])
})

test('ruler intervals fit labels, subdivide into integer frames and reach single-frame precision', () => {
  for (const px of [0.02, 0.1, 0.5, 1, 3, 10, 20, 48, 64]) {
    const { label, tick } = rulerSteps(px)
    assert.ok(label * px >= 120 && tick * px >= 18)
    assert.ok(Number.isInteger(tick) && tick > 0)
    assert.equal(label % tick, 0)
  }
  assert.deepEqual(rulerSteps(1), { label: 120, tick: 24 })
  assert.deepEqual(rulerSteps(64), { label: 2, tick: 1 })
})

test('zoom follows a geometric scale and magnets stay within ten screen pixels', () => {
  assert.equal(zoomScale(0.001, -10), 0.02)
  assert.equal(zoomScale(50, 0), 10)
  assert.equal(zoomScale(1, 50), 8)
  assert.equal(zoomScale(1, 110), 64)
  for (const px of [0.25, 1, 2.5, 5, 10, 64]) {
    const radius = snapDistance(px)
    const inside = Math.floor(radius)
    assert.equal(px * radius, 10)
    assert.equal(snapEdit([], null, 100 + inside, radius, 100), 100)
    assert.equal(snapEdit([], null, 101 + inside, radius, 100), 101 + inside)
  }
})
