import test from 'node:test'
import assert from 'node:assert/strict'
import {
  upgrade,
  demo,
  nightDemo,
  parseProject,
  keyFrom,
  cameraAt,
  pose,
  addKey,
  initKeys,
  movement,
  mark,
} from '../src/model.js'
import { planDialogue, planShots, planWithNotes, shotPrompt } from '../src/director.js'
const read = (p) => parseProject(JSON.stringify(p))
test('first release projects upgrade without changing the camera', () => {
  const old = demo()
  const p = upgrade(read(old))
  assert.equal(p.version, 2)
  assert.equal(p.set, 'desert')
  assert.deepEqual(p.shots, old.shots)
  assert.deepEqual(read(p), p)
  assert.deepEqual(read(nightDemo()), nightDemo())
})
test('malformed marks, duplicate actor IDs and out-of-order keys are rejected', () => {
  for (const change of [
    (p) => p.actors.push(p.actors[0]),
    (p) => (p.set = 'other'),
    (p) => (p.actors[0].asset = '../bad'),
    (p) => (p.actors[0].height = 12),
    (p) => (p.shots[0].focus = 'missing'),
    (p) => (p.shots[1].blocking[0].toZ = -12),
    (p) => (p.shots[0].keys[0].lens = 130),
    (p) => (p.shots[0].keys[0].t = 0.1),
    (p) => p.shots[0].keys.push(p.shots[0].keys[1]),
    (p) => (p.shots[0].line = 'one\ntwo'),
  ]) {
    const p = nightDemo()
    change(p)
    assert.throws(() => read(p))
  }
})
test('orbit through 180 degrees uses the short arc, and inserted keys are independent', () => {
  const s = demo().shots[0]
  s.keys = [keyFrom({ ...s, azimuth: 170 }, 0), keyFrom({ ...s, azimuth: -170 }, 1)]
  assert.equal(Math.abs(cameraAt(s, 0.5).azimuth), 180)
  const k = addKey(s, 0.5)
  k.lens = 42
  assert.equal(addKey(s, 0.501), k)
  assert.equal(cameraAt(s, 0.5).lens, 42)
  assert.equal(s.keys[0].lens, 35)
  for (const t of [0.1, 0.2, 0.3, 0.4, 0.6]) assert.ok(addKey(s, t))
  assert.equal(addKey(s, 0.7), null)
  assert.equal(s.keys.length, 8)
  assert.equal(movement(s), '关键帧')
})
test('dolly zoom preserves magnification and translates with the actor', () => {
  const p = upgrade(demo()),
    s = p.shots[0]
  initKeys(s, true)
  s.focus = p.actors[0].id
  Object.assign(mark(s, p.actors[0]), { toZ: -4, toX: 1 })
  for (const t of [0, 0.1, 0.3, 0.45, 0.5, 0.8, 1]) {
    const k = cameraAt(s, t)
    const { eye, target } = pose(s, t, p.aspect)
    assert.ok(Math.abs(k.lens / k.distance - 10) < 1e-9)
    assert.ok(Math.abs(eye[2] - target[2] - k.distance) < 1e-9)
  }
  assert.deepEqual(pose(s, 1, p.aspect).target, [1, s.targetY, -4])
})
test('two speaker dialogue preserves wording and cameras stay on one side', () => {
  const input = '林岚：还有三秒……\n周野: Wait, don’t go!\n林岚：快！'
  const p = planDialogue(input, nightDemo())
  assert.deepEqual(
    p.shots.map((s) => s.line),
    input.split('\n'),
  )
  assert.deepEqual(
    p.shots.map((s) => s.focus),
    ['a', 'b', 'a'],
  )
  assert.ok(p.shots.every((s) => pose(s, 0, p.aspect).eye[2] > 0))
  const prompt = shotPrompt(p.shots[0], p.aspect, p)
  assert.ok(prompt.startsWith('@图1 ') && prompt.includes('\n@图2 ') && prompt.includes('林岚：还有三秒……'))
  assert.doesNotMatch(prompt, /荒漠|undefined/)
  for (const text of ['A: Only me', 'A: 1\nB: 2\nC: 3', 'A: 1\nB: 2\nmissing', 'A: 1\nB: 2\n'.repeat(7)])
    assert.throws(() => planDialogue(text, p))
})
test('English duration words and clamping feedback distinguish count and timing', () => {
  assert.deepEqual(
    planShots('Push in for five seconds; orbit for twelve seconds; hold on two people').map(
      (s) => s.duration,
    ),
    [5, 12, 4],
  )
  assert.equal(planWithNotes('0mm 20秒').messages.length, 2)
  assert.equal(planWithNotes('推进 3秒；'.repeat(9)).messages.length, 1)
  assert.equal(planWithNotes('18mm 15s').messages.length, 0)
})

test('preset orbit crosses the front without a jump at the ±180° seam', () => {
  const s = { ...demo().shots[0], motion: 'orbit', duration: 4 }
  const view = (azimuth, i) => pose({ ...s, azimuth }, i / 96, '16:9')
  let last = 150
  for (let i = 0; i <= 96; i++) {
    const a = view(180, i), b = view(-180, i)
    for (const key of ['eye', 'target']) {
      assert.ok(a[key].every((v, j) => Math.abs(v - b[key][j]) < 1e-6))
    }
    const { eye } = view(150, i)
    const angle = Math.atan2(eye[0], eye[2]) * 180 / Math.PI
    const step = (angle - last + 540) % 360 - 180
    if (i) assert.ok(step > 0 && step < 2)
    last = angle
  }
  assert.ok(Math.abs(last + 145) < 1e-6)
})
