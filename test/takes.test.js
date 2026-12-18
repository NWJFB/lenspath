import assert from 'node:assert/strict'
import test from 'node:test'
import { aspects, parseProject, actorPose } from '../src/model.js'
import { sampleProject, rigNames } from '../src/presets.js'
import { takeClock, takeLayout, takeShots } from '../src/takes.js'

test('synchronizes capture time across odd cuts, single frame clips and the last frame', () => {
  const p = sampleProject('city')
  p.shots[0].duration = 27 / 24
  p.shots[1].duration = 1 / 24
  p.shots[2].duration = 49 / 24
  const t = takeClock(p, 2)
  assert.deepEqual(t.grid, [0, 24, 48])
  assert.deepEqual(t.at(49), { frame: 48, phase: 48 / 49, time: 76 / 24 })
  assert.deepEqual(t.at(-1), { frame: 0, phase: 0, time: 28 / 24 })
  assert.deepEqual(takeClock(p, 1).at(1), { frame: 0, phase: 0, time: 27 / 24 })
})

test('each chosen motion can be applied and parsed without changing the performance or other takes', () => {
  const p = sampleProject('city')
  const s = p.shots[1]
  s.line = '带上那封信。'
  s.action = '回头挥手'
  s.grade = { contrast: 5 }
  s.cameraTrim = [0.25, 0.75]
  s.trim = [0.1, 0.9]
  const before = structuredClone(p)
  for (const id of Object.keys(rigNames)) {
    const [a, b, c] = takeShots(s, ['original', id, 'sweep'])
    assert.deepEqual(a, s)
    assert.equal(b.cameraTrim, undefined)
    assert.deepEqual(b.blocking, s.blocking)
    assert.deepEqual(b.trim, s.trim)
    assert.deepEqual(b.line, s.line)
    assert.deepEqual(b.grade, s.grade)
    assert.deepEqual(b.action, s.action)
    const copy = parseProject(JSON.stringify({ ...p, shots: [b] })).shots[0]
    assert.deepEqual(copy.keys, b.keys)
    b.grade.contrast = -5
    assert.deepEqual(c.grade, s.grade)
    assert.deepEqual(p, before)
  }
})

test('each camera can target another actor without disturbing its neighbours or moving its actor', () => {
  const p = sampleProject('city')
  const s = p.shots.find((s) => s.focus)
  assert.ok(s)
  const actor = p.actors.find((a) => a.id !== s.focus)
  const [a, b, c] = takeShots(s, undefined, [undefined, actor, null])
  assert.equal(a.focus, s.focus)
  assert.equal(b.focus, actor.id)
  assert.equal(c.focus, undefined)
  const copy = parseProject(JSON.stringify({ ...p, shots: [a, b, c] }))
  for (const t of [0, 0.4, 0.75, 1]) {
    assert.deepEqual(actorPose(actor, s, t), actorPose(actor, copy.shots[1], t))
  }
})

test('JPEG layouts keep all three camera gates in bounds, including vertical footage', () => {
  for (const [aspect, ratio] of Object.entries(aspects)) {
    for (const rows of [1, 3]) {
      const sheet = takeLayout(aspect, rows)
      assert.ok(Math.abs(sheet.w / sheet.h - ratio) < 0.005)
      assert.ok(sheet.width <= 4096 && sheet.height <= 4096)
      assert.ok(sheet.x(2) + sheet.w < sheet.width)
      assert.ok(sheet.y(rows - 1) + sheet.h + 39 < sheet.height)
    }
  }
})
