import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mannequinGLB } from '../src/mannequin.js'
import { inspectGLB, makeActors } from '../src/actors.js'

// Start in a squat, extend the knees, then translate and lift both feet.
function sample(progress) {
  const x = progress * 0.6,
    y = Math.max(0, progress - 0.5) * 0.4,
    z = -progress * 0.23
  const h = 0.64 + 0.3 * progress
  const at = (a, b, c = 0) => [a + x, b + y, c + z]
  const p = Array.from({ length: 33 }, () => at(0, h + 0.73))
  p[0] = at(0, h + 0.72, 0.09)
  for (const i of [0, 1]) {
    const sign = i ? -1 : 1
    p[2 + i * 3] = at(sign * 0.035, h + 0.75, 0.065)
    p[7 + i] = at(sign * 0.07, h + 0.72)
    p[11 + i] = at(sign * 0.2, h + 0.53)
    p[13 + i] = at(sign * 0.36, h + 0.68, 0.17)
    p[15 + i] = at(sign * 0.38, h + 0.86, 0.29)
    p[17 + i] = at(sign * 0.41, h + 0.95, 0.34)
    p[19 + i] = at(sign * 0.36, h + 0.95, 0.34)
    p[21 + i] = at(sign * 0.34, h + 0.91, 0.34)
    p[23 + i] = at(sign * 0.11, h)
    p[25 + i] = at(sign * 0.13, h / 2 + 0.05, 0.27 * (1 - progress))
    p[27 + i] = at(sign * 0.15, 0.08)
    p[29 + i] = at(sign * 0.15, 0, -0.05)
    p[31 + i] = at(sign * 0.15, 0, 0.15)
  }
  return p
}

const track = (duration = 1) => ({
  duration,
  fps: 12,
  frames: Array.from({ length: duration * 12 }, (_, i) => sample(i / (duration * 12 - 1))),
})
const near = (a, b, eps = 0.0002) => assert.ok(Math.abs(a - b) < eps, a + ' is not near ' + b)

test('baked GLB has a neutral standing bind, an actual skin and one complete clip', async () => {
  const input = track(15),
    before = structuredClone(input)
  const binary = await mannequinGLB(input)
  assert.ok(binary instanceof ArrayBuffer)
  assert.deepEqual(input, before)
  const stats = inspectGLB(new Uint8Array(binary))
  assert.ok(stats.triangles > 1000)
  assert.equal(stats.pixels, 0)
  const gltf = await new GLTFLoader().parseAsync(binary, '')
  gltf.scene.updateMatrixWorld(true)
  const box = new Box3().setFromObject(gltf.scene, true)
  near(box.min.y, 0)
  near(box.max.y, 1.8)
  near(box.getCenter(new Vector3()).z, 0)
  assert.ok(gltf.scene.getObjectByName('Mannequin').isSkinnedMesh)
  assert.equal(gltf.animations.length, 1)
  const clip = gltf.animations[0]
  assert.equal(clip.duration, 15)
  for (const key of clip.tracks) {
    assert.equal(key.times.length, 181)
    near(key.times[179], 179 / 12)
    assert.equal(key.times.at(-1), 15)
    const n = key.getValueSize()
    assert.deepEqual(key.values.slice(-n), key.values.slice(-2 * n, -n))
    assert.ok(key.values.every(Number.isFinite))
    if (key.name.endsWith('.quaternion')) {
      for (let j = 0; j < key.values.length; j += 4) {
        near(Math.hypot(...key.values.slice(j, j + 4)), 1)
        if (j > 0)
          assert.ok(key.values.slice(j, j + 4).reduce((v, q, i) => v + q * key.values[j + i - 4], 0) > -1e-6)
      }
    }
  }
})

test('stage importer keeps the initial squat, root travel, jump height and seek timing', async () => {
  const input = track()
  const cast = makeActors()
  const file = new File([await mannequinGLB(input)], 'take.glb')
  const { id } = await cast.importGLB(file)
  cast.setCast([{ id: 'a', asset: id, x: 0, z: 0, yaw: 0, height: 1.8, visible: true }])
  const at = (t) => {
    cast.update({}, t, t)
    cast.layer.updateMatrixWorld(true)
    const hip = cast.layer.getObjectByName('Hips').getWorldPosition(new Vector3())
    const box = new Box3().setFromObject(cast.layer, true)
    return { hip, box }
  }
  const start = at(0)
  near(start.hip.y, 0.64)
  near(start.box.min.y, 0)
  near(start.hip.x, 0)
  near(start.hip.z, 0)
  const end = at(0.999)
  near(end.hip.x, 0.6)
  near(end.hip.z, -0.23)
  near(end.hip.y, 1.14)
  near(end.box.min.y, 0.2, 0.001)
  near(at(6 / 12).hip.x, (0.6 * 6) / 11)
  assert.deepEqual(at(0), start)
})

test('invalid duration, missing frames and non-finite coordinates are rejected', async () => {
  await assert.rejects(mannequinGLB({ ...track(), duration: 16 }))
  await assert.rejects(mannequinGLB({ ...track(), frames: [] }))
  const broken = track()
  broken.frames[4][15][0] = NaN
  await assert.rejects(mannequinGLB(broken), /33/)
})
