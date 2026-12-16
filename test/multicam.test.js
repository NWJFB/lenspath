import test from 'node:test'
import assert from 'node:assert/strict'
import {
  actorPose,
  aspects,
  cameraAt,
  cameraFields,
  demo,
  locate,
  mark,
  motions,
  nightDemo,
  parseProject,
  pose,
  total,
  upgrade,
} from '../src/model.js'
import { cameraBank, cutShots, moveCut, switchAt, trialCuts } from '../src/multicam.js'

const read = (p) => parseProject(JSON.stringify(p))
const cut = (frame, cam) => ({ frame, cam })
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-9, `${x} != ${y}`)
function sameFrame(project, shot, phase, source, t) {
  for (const a of project.actors) {
    const here = actorPose(a, shot, phase)
    const there = actorPose(a, source, t)
    for (const field of ['x', 'z', 'yaw']) near(here[field], there[field])
  }
  for (const field of cameraFields) near(cameraAt(shot, phase)[field], cameraAt(source, t)[field])
  const view = pose(shot, phase, project.aspect)
  const ref = pose(source, t, project.aspect)
  near(view.fov, ref.fov)
  for (let i = 0; i < 3; i++) {
    near(view.eye[i], ref.eye[i])
    near(view.target[i], ref.target[i])
  }
}

test('cut edits preserve downstream transitions and respect remaining project capacity', () => {
  const original = [cut(0, 0), cut(23, 1), cut(57, 0)]
  assert.equal(switchAt(original, 2, 0, 3), original)
  assert.equal(switchAt(original, 3, 2, 3), null)
  assert.deepEqual(switchAt(original, 3, 2, 4), [cut(0, 0), cut(3, 2), cut(23, 1), cut(57, 0)])
  assert.deepEqual(switchAt(original, 0, 1, 3), [cut(0, 1), cut(57, 0)])
  assert.deepEqual(switchAt(original, 23, 0, 3), [cut(0, 0)])
  assert.deepEqual(switchAt(original, 23, 3, 3), [cut(0, 0), cut(23, 3), cut(57, 0)])
  assert.deepEqual(switchAt([cut(0, 1)], 0, 3, 1), [cut(0, 3)])
  assert.deepEqual(original, [cut(0, 0), cut(23, 1), cut(57, 0)])
})

test('rolling a cut is frame-aligned and cannot erase either neighbouring shot', () => {
  const original = [cut(0, 0), cut(23, 1), cut(57, 2)]
  assert.equal(moveCut(original, 0, 12, 120), original)
  assert.equal(moveCut(original, 1, 22.9, 120), original)
  assert.deepEqual(moveCut(original, 1, 23.65, 120), [cut(0, 0), cut(24, 1), cut(57, 2)])
  assert.deepEqual(moveCut(original, 1, -1, 120), [cut(0, 0), cut(1, 1), cut(57, 2)])
  assert.deepEqual(moveCut(original, 1, 100, 120), [cut(0, 0), cut(56, 1), cut(57, 2)])
  assert.deepEqual(moveCut(original, 2, 130, 120), [cut(0, 0), cut(23, 1), cut(119, 2)])
  assert.deepEqual(original, [cut(0, 0), cut(23, 1), cut(57, 2)])
})

test('trial edit fits even a one-frame source and never invents frames', () => {
  const p = nightDemo()
  for (const size of [1, 7, 23, 36, 96, 148, 359, 360]) {
    p.shots[0].duration = size / 24
    const bank = cameraBank(p, 0)
    for (const capacity of [1, 2, 4, 8]) {
      const cuts = trialCuts(size, capacity)
      assert.equal(cuts[0].frame, 0)
      assert.ok(cuts.length <= capacity)
      const edit = read({ ...p, shots: cutShots(bank, cuts) })
      assert.equal(total(edit), size / 24)
      assert.ok(edit.shots.every((s) => s.duration >= 1 / 24))
    }
  }
})

test('v2 validates trim domains and accepts durations only at 24 fps', () => {
  const p = nightDemo()
  const withShot = (change) => read({ ...p, shots: [{ ...p.shots[0], ...change }] })
  for (const duration of [1 / 24, 47 / 24, 359 / 24, 15]) {
    const s = withShot({ duration, trim: [0.02, 0.7], cameraTrim: [0.4, 1] }).shots[0]
    assert.deepEqual(s.trim, [0.02, 0.7])
    assert.deepEqual(s.cameraTrim, [0.4, 1])
    near(s.duration, duration)
  }
  for (const duration of [0, 1 / 48, 2.7, 15 + 1 / 24, '3', null]) assert.throws(() => withShot({ duration }))
  for (const field of ['trim', 'cameraTrim']) {
    for (const range of [
      null,
      false,
      {},
      'bad',
      [],
      [0],
      [0, 0.5, 1],
      [0, '1'],
      [0, null],
      [0, 0],
      [0.8, 0.2],
      [-0.1, 0.5],
      [0, 1.1],
    ]) {
      assert.throws(() => withShot({ [field]: range }))
    }
  }
  const legacy = demo()
  legacy.shots[0].duration = 3 / 24
  assert.throws(() => read(legacy))
})

test('the angle bank follows marked subjects and preserves the source and independent camera settings', () => {
  const p = nightDemo()
  const bank = cameraBank(p, 0)
  assert.deepEqual(bank[0], p.shots[0])
  assert.equal(bank[1].focus, p.actors[0].id)
  assert.equal(bank[2].focus, p.actors[1].id)
  assert.ok(bank[1].azimuth > 0 && bank[2].azimuth < 0 && bank[3].elevation > 30)
  bank[1].blocking[0].x = 9
  assert.deepEqual(bank[2].blocking, bank[0].blocking)
  assert.deepEqual(p, nightDemo())
  const studio = upgrade(demo())
  studio.set = 'studio'
  Object.assign(studio.actors[0], { asset: 'custom_mocap', height: 1.8 })
  const solo = cameraBank(studio, 0)
  assert.ok(solo.slice(1).every((s) => s.focus === 'a'))
  assert.ok(Math.abs(solo[2].azimuth) < 20)
  assert.deepEqual(read({ ...studio, shots: solo }).shots, solo)
})

test('every frame of each applied camera matches the preview after a project round trip', () => {
  const p = nightDemo()
  const cuts = [cut(0, 0), cut(1, 1), cut(35, 2), cut(68, 3), cut(83, 0), cut(119, 2)]
  p.shots[0].line = '摄影机保持在轴线一侧。'
  for (const aspect of Object.keys(aspects)) {
    p.aspect = aspect
    const bank = cameraBank(p, 0)
    const result = read({ ...p, shots: cutShots(bank, cuts) })
    assert.equal(total(result), 5)
    assert.ok(result.shots.every((s) => s.line === p.shots[0].line))
    for (let f = 0; f <= 120; f++) {
      const { index, phase } = locate(result.shots, f / 24)
      assert.equal(
        index,
        cuts.findLastIndex((c) => c.frame <= f),
      )
      sameFrame(p, result.shots[index], phase, bank[cuts[index].cam], f / 120)
    }
  }
})

test('nested cuts retain original easing on all six motions and multi-key tracks', () => {
  for (const motion of [...Object.keys(motions), 'keys']) {
    const project = nightDemo()
    const s = project.shots[0]
    s.focus = 'a'
    Object.assign(mark(s, project.actors[0]), { yaw: 92, toYaw: 160, toZ: 3 })
    if (motion === 'keys') {
      s.keys.splice(1, 0, { ...s.keys[0], t: 0.43, lens: 62, azimuth: 123 })
    } else {
      delete s.keys
      s.motion = motion
    }
    const first = cutShots(cameraBank(project, 0), [cut(0, 1), cut(13, 0), cut(94, 2)])
    const copy = read({ ...project, shots: first })
    const second = cutShots(cameraBank(copy, 1), [cut(0, 2), cut(9, 0), cut(57, 3)])
    const middle = read({ ...copy, shots: second }).shots[1]
    assert.equal(middle.duration, 48 / 24)
    for (let f = 0; f <= 48; f++) sameFrame(project, middle, f / 48, s, (13 + 9 + f) / 120)
  }
})
