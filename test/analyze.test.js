import { restoreSheet, matchRhythm } from '../src/reference.js'
import { nightDemo, parseProject } from '../src/model.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { scanVideo, cutsFor, describeRange } from '../src/analyze.js'

// Feed synthetic decoded frames through the same seek and canvas path as a browser.
async function scan(length, pixel, opts = {}) {
  let t = 0,
    currentTime = 0
  const video = Object.assign(new EventTarget(), {
    videoWidth: 96,
    videoHeight: 64,
    duration: length / 24,
    pause() {},
    readyState: 2,
  })
  Object.defineProperty(video, 'currentTime', {
    get() {
      return currentTime
    },
    set(v) {
      currentTime = v
      t = Math.floor(v * 24)
      queueMicrotask(() => video.dispatchEvent(new Event('seeked')))
    },
  })
  const ctx = {
    drawImage(source) {
      assert.equal(source, video)
    },
    getImageData(left, top, w, h) {
      const data = new Uint8ClampedArray(w * h * 4)
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const c = pixel(t, x, y)
          const offset = (y * w + x) * 4
          data[offset] = c[0]
          data[offset + 1] = c[1]
          data[offset + 2] = c[2]
          data[offset + 3] = 255
        }
      return { data }
    },
  }
  const original = globalThis.document
  globalThis.document = {
    createElement() {
      return {
        getContext() {
          return ctx
        },
      }
    },
  }
  try {
    return await scanVideo(video, { duration: length / 24, ...opts })
  } finally {
    if (original === undefined) delete globalThis.document
    else globalThis.document = original
  }
}

const red = [215, 25, 25],
  blue = [15, 30, 204],
  white = [254, 254, 254]

test('frame refinement respects start offset, cuts at minimum length and ignores isolated flashes', async () => {
  const progress = []
  const data = await scan(
    120,
    (t) => {
      if (t === 40 || t === 69) return white
      return t < 36 || t >= 95 ? red : blue
    },
    {
      start: 1,
      duration: 84 / 24,
      onProgress: (done, total) => {
        assert.equal(total, 84)
        progress.push(done)
      },
    },
  )
  assert.deepEqual(cutsFor(data), [12, 71])
  assert.deepEqual(cutsFor(data, 100), [12, 71])
  assert.equal(progress.at(-1), 84)
  assert.deepEqual(
    progress,
    [...progress].sort((a, b) => a - b),
  )
  assert.deepEqual(describeRange(data, 0, 12).palette, Array(5).fill('#d71919'))
  assert.equal(describeRange(data, 12, 71).palette[0], '#0f1ecc')
  assert.equal(describeRange(data, 14, 15).confidence, 0)
  assert.throws(() => describeRange(data, 12, 85))
  assert.throws(() => describeRange(data, 11, 11))
})

test('an isolated flash in a single static take is never a cut', async () => {
  const data = await scan(60, (t) => (t === 24 ? white : red))
  assert.deepEqual(cutsFor(data, 100), [])
  assert.equal(describeRange(data, 0, 60).motion, 'still')
})

test('a small color change can be recovered by sensitivity adjustment without decoding again', async () => {
  const data = await scan(48, (t) => (t < 23 ? [33, 33, 33] : [45, 45, 45]))
  assert.deepEqual(cutsFor(data, 0), [])
  assert.deepEqual(cutsFor(data, 100), [23])
  assert.deepEqual(cutsFor(data, 0), [])
})

test('ranked selection enforces edge duration, strongest nearby peak, order, uniqueness and limit', () => {
  const candidates = Array.from({ length: 70 }, (_, i) => ({ t: (i + 1) * 12, score: 0.5 }))
  candidates.push({ t: 26, score: 0.8 }, { t: 26, score: 0.8 }, { t: 11, score: 1 }, { t: 853, score: 1 })
  const cuts = cutsFor({ total: 864, candidates })
  assert.equal(cuts.length, 35)
  assert.deepEqual(cuts.slice(0, 3), [12, 26, 48])
  assert.ok(cuts.every((t, i) => t >= 12 && t <= 852 && (!i || t - cuts[i - 1] >= 12)))
})

function texture(x, y) {
  const v =
    127 +
    52 * Math.sin(x * 0.38 + y * 0.53) +
    38 * Math.cos(y * 0.7 - x * 0.18) +
    32 * Math.cos(x * 0.91 + y * 0.08)
  return [v, v, v]
}
test('screen motion follows textured translation and expansion without false cuts', async () => {
  for (const [expected, dx, dy, dz] of [
    ['right', 1, 0, 0],
    ['left', -1, 0, 0],
    ['up', 0, -1, 0],
    ['down', 0, 1, 0],
    ['push', 0, 0, 0.022],
    ['pull', 0, 0, -0.022],
    ['still', 0, 0, 0],
  ]) {
    const data = await scan(72, (t, x, y) => {
      const scale = Math.exp((-dz * t) / 4)
      return texture((x - 48 - (dx * t) / 4) * scale, (y - 32 - (dy * t) / 4) * scale)
    })
    const { motion, confidence, palette } = describeRange(data, 0, 72)
    assert.equal(motion, expected)
    assert.ok(confidence > 0.5, expected + ' confidence ' + confidence)
    assert.equal(new Set(palette).size, 5)
    assert.deepEqual(cutsFor(data), [], expected)
  }
})

test('reject invalid windows before decoding and stop when cancelled', async () => {
  await assert.rejects(
    scan(24, () => red, { duration: 91 }),
    /90/,
  )
  await assert.rejects(
    scan(24, () => red, { start: 0.1 }),
    /90/,
  )
  const controller = new AbortController()
  await assert.rejects(
    scan(48, () => red, { signal: controller.signal, onProgress: () => controller.abort() }),
    { name: 'AbortError' },
  )
})

test('relink only an unbroken frame timeline inside this source', () => {
  const settings = { name: 'Scene', subject: '', style: '', startFrame: 100, sourceName: 'a.mp4' }
  const first = { from: 0, to: 25, title: 'A', motion: 'left', manual: true, scale: '中景', action: '躲雨' }
  const pack = (last, source = 'a.mp4') =>
    restoreSheet(JSON.stringify({ version: 1, settings, shots: [first, last] }), source, 150)
  const last = { ...first, from: 25, to: 50 }
  assert.equal(pack(last).notes[0].manual, true)
  for (const patch of [
    { from: 23 },
    { from: 26 },
    { to: 51 },
    { to: 25 },
    { to: 42.2 },
    { motion: 'constructor' },
  ]) {
    assert.throws(() => pack({ ...last, ...patch }))
  }
  assert.throws(() => pack(last, 'b.mp4'))
})

test('match a long cut list without modifying the current cast or exceeding project limits', () => {
  const p = nightDemo(),
    before = structuredClone(p)
  const refs = Array.from({ length: 18 }, (_, i) => ({
    from: 0,
    to: i ? 25 : 401,
    title: '同一镜',
    motion: ['left', 'right', 'up', 'down', 'pull', 'push'][i % 6],
    scale: i ? '特写' : '未标注',
  }))
  const next = parseProject(JSON.stringify(matchRhythm(p, refs, { name: '新片', aspect: '9:16' })))
  assert.equal(next.shots.length, 12)
  assert.equal(next.shots[0].duration, 15)
  assert.equal(next.shots[1].duration, 25 / 24)
  assert.equal(next.shots[1].focus, p.actors[0].id)
  assert.equal(next.aspect, '9:16')
  assert.deepEqual(p, before)
})
