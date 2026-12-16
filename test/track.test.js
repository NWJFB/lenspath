import test from 'node:test'
import assert from 'node:assert/strict'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { detectVideo } from '../src/detect.js'
import { mannequinGLB } from '../src/mannequin.js'
import { sampleCount, solveTrack } from '../src/track.js'

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`)
const center = (p, axis) => 0.5 * (p[23][axis] + p[24][axis])
const floor = (p) => Math.min(...p.slice(27, 33).map((v) => v[1]))
const opts = { duration: 1 }

// Coordinates in metres relative to the hips, anatomical left at screen right.
function sample(x = 0, lift = 0, zoom = 1) {
  const p = Array.from({ length: 33 }, () => [0, 0.72, 0.065])
  for (const k of [0, 1]) {
    const sign = k ? -1 : 1
    p[7 + k] = [0.08 * sign, 0.72, 0]
    p[11 + k] = [0.2 * sign, 0.54, 0]
    p[13 + k] = [0.28 * sign, 0.25, 0.025]
    p[15 + k] = [0.28 * sign, 0.03, 0.175]
    for (const i of [17, 19, 21]) p[i + k] = [0.28 * sign, -0.05, 0.22]
    p[23 + k] = [0.12 * sign, 0, 0]
    p[25 + k] = [0.125 * sign, -0.45, 0.015]
    p[27 + k] = [0.13 * sign, -0.88, 0]
    p[29 + k] = [0.13 * sign, -0.95, -0.04]
    p[31 + k] = [0.13 * sign, -0.95, 0.17]
  }
  const aspect = 16 / 9
  const worldLandmarks = p.map(([a, b, c]) => ({ x: a, y: -b, z: -c, visibility: 0.99 }))
  const landmarks = p.map(([a, b, c]) => ({
    x: 0.5 + ((x + a * zoom) * 0.4) / aspect,
    y: 0.5 - (lift + b * zoom) * 0.4,
    z: (-c * 0.4 * zoom) / aspect,
    visibility: 0.99,
  }))
  return { worldLandmarks, landmarks, aspect }
}
const clip = (fn = () => sample()) => Array.from({ length: 12 }, (_, i) => fn(i))

test('half-second, odd-frame and five-second motion clips hold their final pose until the exact cut', async () => {
  for (const [duration, count] of [
    [0.5, 6],
    [13 / 24, 7],
    [5, 60],
  ]) {
    assert.equal(sampleCount(duration), count)
    const samples = Array.from({ length: count }, (_, i) => sample(i / count))
    const { frames } = solveTrack(samples, { duration })
    assert.equal(frames.length, count)
    const binary = await mannequinGLB({ frames, duration })
    const { animations } = await new GLTFLoader().parseAsync(binary, '')
    near(animations[0].duration, duration)
    for (const key of animations[0].tracks) {
      assert.equal(key.times.length, count + 1)
      near(key.times.at(-2), (count - 1) / 12)
      near(key.times.at(-1), duration)
      const size = key.getValueSize()
      assert.deepEqual(key.values.slice(-size), key.values.slice(-2 * size, -size))
    }
  }
})

test('all motion stages reject unaligned durations, missing samples and out-of-video seeks', async () => {
  for (const duration of [11 / 24, 0.51, 361 / 24, NaN, '1']) {
    assert.throws(() => solveTrack(clip(), { duration }), /0.5 至 15 秒/)
    await assert.rejects(mannequinGLB({ duration, frames: [] }), /0.5 至 15 秒/)
    await assert.rejects(detectVideo({}, { duration }), /0.5 至 15 秒/)
  }
  const duration = 13 / 24
  const video = { duration: 2, videoWidth: 320, videoHeight: 240 }
  await assert.rejects(detectVideo(video, { start: 1.5, duration }), /视频内/)
  assert.throws(() => solveTrack(clip().slice(0, 6), { duration }), /7 帧/)
  await assert.rejects(mannequinGLB({ duration, frames: Array(6) }), /帧数/)
  assert.equal(sampleCount(duration, 24), 13)
  assert.equal(sampleCount(duration, 30), 17)
  assert.equal(sampleCount(15), 180)
  for (const fps of [0, 2.5, 61, NaN]) assert.throws(() => sampleCount(duration, fps), /采样率/)
})

test('poses use a metric Y-up basis, keep camera-facing left/right and put soles on the floor', () => {
  const source = clip()
  const copy = structuredClone(source)
  const track = solveTrack(source, opts)
  assert.deepEqual(source, copy)
  assert.deepEqual(track, solveTrack(copy, opts))
  assert.equal(track.duration, 1)
  assert.equal(track.fps, 12)
  assert.equal(track.detected, 12)
  assert.equal(track.missing, 0)
  assert.equal(track.frames.length, 12)
  for (const p of track.frames) {
    assert.equal(p.length, 33)
    assert.ok(p.every((v) => v.length === 3 && v.every(Number.isFinite)))
    near(floor(p), 0)
    near(center(p, 0), 0)
    assert.ok(p[11][0] > p[12][0] && p[11][1] > p[23][1])
    assert.ok(p[0][2] > p[7][2])
    assert.ok(p[0][1] > 1.54 && p[0][1] < 1.79)
  }
})

test('screen travel respects aspect ratio, optional in-place playback retains jump height', () => {
  const source = clip((i) => sample(i * 0.06, i >= 4 && i < 8 ? 0.24 : 0))
  const moving = solveTrack(source, opts).frames
  const fixed = solveTrack(source, { ...opts, travel: false }).frames
  near(center(moving.at(-1), 0), 0.66, 0.04)
  near(center(fixed.at(-1), 0), 0)
  near(floor(fixed[6]), 0.24, 0.04)
  near(floor(moving[6]), floor(fixed[6]))
  near(floor(moving[0]), 0)
  near(floor(moving.at(-1)), 0)
})

test('mirroring reverses lateral travel, interchanges left/right joints and preserves facing', () => {
  const source = clip((i) => sample(i * 0.03))
  source.forEach((s) => {
    s.worldLandmarks[15].x += 0.15
  })
  const p = solveTrack(source, opts).frames.at(-1)
  const q = solveTrack(source, { ...opts, mirror: true }).frames.at(-1)
  for (const [a, b] of [
    [0, 0],
    [1, 4],
    [3, 6],
    [7, 8],
    [11, 12],
    [16, 15],
    [31, 32],
  ]) {
    near(p[a][0], -q[b][0])
    near(p[a][1], q[b][1])
    near(p[a][2], q[b][2])
  }
  assert.ok(q[11][0] > q[12][0])
  assert.ok(center(q, 0) < 0)
})

test('tracks interpolate interior gaps, hold edges, and repair occluded wrists and absent feet', () => {
  const source = clip((i) => sample(i * 0.06))
  for (const s of source) {
    for (const i of [29, 30, 31, 32]) s.worldLandmarks[i].visibility = 0
  }
  source[7].worldLandmarks[15] = { x: 99, y: NaN, z: 0, visibility: 0.01 }
  source[0] = source[4] = source[5] = source[11] = null
  const { frames, observed, detected, missing } = solveTrack(source, opts)
  assert.equal(detected, 8)
  assert.equal(missing, 4)
  assert.deepEqual(observed, [false, true, true, true, false, false, true, true, true, true, true, false])
  near(center(frames[0], 0), center(frames[1], 0), 0.01)
  near(center(frames[11], 0), center(frames[10], 0), 0.01)
  near(center(frames[4], 0), (center(frames[3], 0) + center(frames[5], 0)) * 0.5)
  for (const [i, p] of frames.entries()) {
    assert.ok(p.flat().every(Number.isFinite))
    near(floor(p), 0)
    near(p[15][0] - center(p, 0), frames[0][15][0])
  }
})

test('image-only and metric-only clips work, and local depth comes from the metric observations', () => {
  const image = clip(() => ({ ...sample(), worldLandmarks: undefined }))
  const world = clip(() => ({ ...sample(), landmarks: undefined }))
  const frame = solveTrack(image, opts).frames[0]
  near(frame[0][1], 1.67, 0.12)
  near(floor(solveTrack(world, opts).frames[0]), 0)
  const conflicting = clip()
  for (const s of conflicting) s.landmarks[0].z = 1
  assert.ok(solveTrack(conflicting, opts).frames[0][0][2] > 0)
})

test('smoothing reduces alternating lateral jitter and depth follows a sustained size change', () => {
  const source = clip((i) => sample(i % 2 ? 0.04 : 0, 0, 1 + i * 0.015))
  const noisy = solveTrack(source, { ...opts, smoothing: 0 }).frames
  const smooth = solveTrack(source, { ...opts, smoothing: 1 }).frames
  assert.ok(
    Math.abs(center(smooth[6], 0) - center(smooth[5], 0)) <
      Math.abs(center(noisy[6], 0) - center(noisy[5], 0)),
  )
  assert.ok(center(smooth.at(-1), 2) > 0)
  near(center(solveTrack(source, { ...opts, travel: false }).frames.at(-1), 2), 0)
})

test('empty, malformed and unobservable tracks fail with actionable Chinese errors', () => {
  assert.throws(() => solveTrack([], opts), /帧数/)
  assert.throws(() => solveTrack(clip(), { duration: 16 }), /15 秒/)
  assert.throws(() => solveTrack(clip(), { ...opts, smoothing: NaN }), /平滑/)
  assert.throws(
    () =>
      solveTrack(
        clip(() => null),
        opts,
      ),
    /未识别/,
  )
  assert.throws(
    () =>
      solveTrack(
        clip(() => ({ landmarks: [] })),
        opts,
      ),
    /未识别/,
  )
  assert.throws(
    () =>
      solveTrack(
        clip(() => {
          const p = sample()
          p.landmarks[11].visibility = 0.01
          return p
        }),
        opts,
      ),
    /未识别/,
  )
})
