import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { actorPose } from '../src/actors.js'
import { fitAll, review } from '../src/check.js'
import { actor, initKeys, mark, nightDemo, parseProject, pose } from '../src/model.js'

function simple() {
  const p = nightDemo()
  p.shots = [
    {
      name: '平台',
      light: 'night',
      motion: 'still',
      duration: 1,
      targetY: 1,
      distance: 2,
      azimuth: 0,
      elevation: 0,
      lens: 50,
    },
  ]
  p.actors = [actor('a', '甲')]
  return p
}

// Independent projection through Three's actual camera, including the last
// rendered frame, every authored key and the terminal pose.
function assertFramed(p, s) {
  assert.ok(s)
  const camera = new PerspectiveCamera(30, 1, 0.04, 500)
  const n = s.duration * 24
  const times = new Set(Array.from({ length: n + 1 }, (_, i) => i / n))
  for (const k of s.keys ?? []) times.add(k.t)
  for (const t of times) {
    const { eye, target, fov, ratio } = pose(s, t, p.aspect)
    camera.position.set(...eye)
    camera.lookAt(...target)
    camera.fov = fov
    camera.aspect = ratio
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    for (const a of p.actors.filter((a) => a.visible)) {
      const { x, z } = actorPose(a, s, t)
      for (const y of [0, a.height]) {
        const ndc = new Vector3(x, y, z).project(camera)
        assert.ok(
          Math.abs(ndc.x) < 1 && Math.abs(ndc.y) < 1 && Math.abs(ndc.z) < 1,
          a.name + ' at ' + t + ' projected to ' + ndc.toArray(),
        )
      }
    }
  }
}

test('180-degree cut checks the line of action, not camera angle alone', () => {
  const p = simple()
  p.actors = [actor('a', '甲', 'explorer', -0.5), actor('b', '乙', 'partner', 0.5)]
  p.shots.push({ ...p.shots[0], azimuth: 180 })
  const result = review(p)
  assert.equal(result.length, 1)
  assert.equal(result[0].index, 1)
  assert.equal(result[0].phase, 0)
  assert.match(result[0].message, /180°/)
  p.shots[1].azimuth = 90
  assert.deepEqual(review(p), [])
  p.shots[1].azimuth = 180
  p.actors[1].visible = false
  assert.deepEqual(review(p), [])
})

test('jump warning compares the outgoing mark to the incoming mark', () => {
  const p = simple()
  p.shots[0].distance = 6
  p.shots.push({ ...p.shots[0] })
  mark(p.shots[0], p.actors[0]).toX = 1.2
  const result = review(p)
  assert.equal(result.length, 1)
  assert.match(result[0].message, /甲.*跳位.*1.2/)
  mark(p.shots[1], p.actors[0]).x = 1.2
  assert.deepEqual(review(p), [])
})

test('earliest missing frame is exact at 24 fps and hidden actors are excluded', () => {
  const p = simple()
  p.actors.push({ ...actor('b', '乙'), visible: false })
  mark(p.shots[0], p.actors[0]).toX = 10
  const result = review(p)
  assert.equal(result.length, 1)
  assert.equal(result[0].phase, 4 / 24)
  assert.match(result[0].message, /出画/)
  p.actors[1].visible = true
  assert.deepEqual(review(p), [])
  delete p.shots[0].blocking
  for (const a of p.actors) a.z = 3
  assert.equal(review(p)[0].phase, 0)
})

test('visible companion cannot hide an out-of-frame follow target', () => {
  const p = simple(),
    s = p.shots[0]
  p.actors[0].height = 4
  p.actors.push(actor('b', '乙'))
  mark(s, p.actors[0])
  assert.deepEqual(review(p), [])
  s.focus = 'a'
  assert.match(review(p)[0].message, /跟随目标.*甲.*出画/)
  assertFramed(p, fitAll(p, 0))
})

test('portrait rooftop walk-in fits both actors at every frame and preserves the camera move', () => {
  const p = nightDemo()
  assert.deepEqual(review(p), [])
  p.aspect = '9:16'
  const pristine = structuredClone(p)
  assert.ok(review(p).some((w) => w.index === 0 && w.phase === 0))
  const fitted = fitAll(p, 0)
  assertFramed(p, fitted)
  assert.deepEqual(p, pristine)
  assert.deepEqual(fitted.blocking, p.shots[0].blocking)
  assert.ok(fitted.keys[0].distance > fitted.keys[1].distance)
  for (const [i, k] of fitted.keys.entries()) {
    for (const key of ['azimuth', 'elevation', 't', 'targetY']) assert.equal(k[key], p.shots[0].keys[i][key])
  }
  p.shots[0] = fitted
  assert.ok(!review(parseProject(JSON.stringify(p))).some((w) => w.index === 0))
})

test('fit covers key times between frames, fallback limits and unkeyed animated poses', () => {
  const p = simple(),
    s = p.shots[0]
  s.distance = 24
  initKeys(s)
  s.keys.splice(1, 0, { ...s.keys[0], t: 0.011, distance: 1.5, lens: 120 })
  const fitted = fitAll(p, 0)
  assertFramed(p, fitted)
  assert.ok(fitted.keys[1].distance > 1.5)
  delete s.keys
  s.distance = 2
  for (const motion of ['push', 'orbit', 'rise', 'track']) {
    s.motion = motion
    const fixed = fitAll(p, 0)
    assertFramed(p, fixed)
    assert.equal(fixed.motion, motion)
  }
})

test('impossible width and empty cast return null without changing the project', () => {
  const p = simple()
  p.aspect = '9:16'
  p.actors = [actor('a', '甲', 'explorer', -10), actor('b', '乙', 'partner', 10)]
  const pristine = structuredClone(p)
  assert.equal(fitAll(p, 0), null)
  assert.deepEqual(p, pristine)
  for (const a of p.actors) a.visible = false
  assert.equal(fitAll(p, 0), null)
  assert.deepEqual(review(p), [])
})
