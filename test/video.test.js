import test from 'node:test'
import assert from 'node:assert/strict'
import { aspects, demo, locate, pose, total } from '../src/model.js'
import { exportBlender, renderVideo, videoSupport } from '../src/video.js'

function payload(project) {
  const script = exportBlender(project)
  const literal = script.match(/^data = json\.loads\((.+)\)$/mu)[1]
  return JSON.parse(JSON.parse(literal))
}

test('Blender cameras preserve each frame, vertical FOV, axis mapping, and one-based cut markers', () => {
  for (const [aspect, ratio] of Object.entries(aspects)) {
    const project = { ...demo(), aspect }
    const data = payload(project)
    assert.equal(data.fps, 24)
    assert.equal(data.keys.length, total(project) * 24)
    assert.equal(data.sensor, Math.min(20.25, 36 / ratio))
    assert.ok(Math.abs(data.width / data.height - ratio) < 0.005)
    let frame = 1
    assert.deepEqual(
      data.markers,
      project.shots.map((shot) => {
        const marker = [frame, shot.name]
        frame += shot.duration * 24
        return marker
      }),
    )
    for (const [i, [eye, target, lens]] of data.keys.entries()) {
      const { index, phase } = locate(project.shots, i / 24)
      const expected = pose(project.shots[index], phase, aspect)
      const fromBlender = ([x, y, z]) => [x, z, -y || 0]
      const clean = (a) => a.map((v) => v || 0)
      assert.deepEqual(fromBlender(eye), clean(expected.eye))
      assert.deepEqual(fromBlender(target), clean(expected.target))
      const fov = (360 * Math.atan(data.sensor / (2 * lens))) / Math.PI
      assert.ok(Math.abs(fov - expected.fov) < 1e-9)
    }
  }
})

test('quotes and backslashes in project and marker names are preserved as data', () => {
  const project = demo()
  project.title = '山 " \\ \\n ) #'
  project.shots[0].name = '"); assert False; ("'
  const data = payload(project)
  assert.equal(data.title, project.title)
  assert.equal(data.markers[0][1], project.shots[0].name)
})

test('cancelling before setup takes no snapshots, even without WebCodecs', async () => {
  const signal = AbortSignal.abort()
  await assert.rejects(
    renderVideo(demo(), () => assert.fail(), { signal }),
    { name: 'AbortError' },
  )
})

test('support check skips unavailable AVC and trims scope to even VP9 dimensions', async () => {
  const encoder = globalThis.VideoEncoder
  const frame = globalThis.VideoFrame
  try {
    globalThis.VideoFrame = class {}
    globalThis.VideoEncoder = undefined
    assert.equal(await videoSupport('16:9'), null)
    const tried = []
    globalThis.VideoEncoder = {
      async isConfigSupported(config) {
        tried.push(config.codec.split('.')[0])
        if (config.avc) throw new TypeError('Unsupported codec')
        return { supported: true }
      },
    }
    const spec = await videoSupport('2.39:1', 1920)
    assert.deepEqual(tried, ['avc1', 'vp09'])
    assert.deepEqual([spec.format, spec.width, spec.height, spec.config.framerate], ['webm', 1920, 802, 24])
    assert.equal(await videoSupport('16:9', 1280, 'mp4'), null)
    await assert.rejects(videoSupport('16:9', Infinity))
  } finally {
    if (frame) globalThis.VideoFrame = frame
    else delete globalThis.VideoFrame
    if (encoder) globalThis.VideoEncoder = encoder
    else delete globalThis.VideoEncoder
  }
})
