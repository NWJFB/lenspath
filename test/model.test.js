import test from 'node:test'
import assert from 'node:assert/strict'
import {
  aspects,
  controls,
  demo,
  frameTime,
  limit,
  locate,
  motions,
  parseProject,
  pose,
  total,
} from '../src/model.js'

const read = (project) => parseProject(JSON.stringify(project))
const shot = (changes) => ({ ...demo().shots[0], ...changes })
const single = (changes) => ({ ...demo(), shots: [shot(changes)] })
const near = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `Expected ${expected}, got ${actual}`)

test('each demo is independent and survives saving and loading', () => {
  const p = demo()
  assert.equal(p.shots.length, 5)
  assert.equal(total(p), 24)
  assert.deepEqual(read(p), p)
  p.shots[0].duration = 1
  p.shots.pop()
  assert.equal(total(demo()), 24)
})

test('version 1 accepts one to twelve shots and known aspect ratios only', () => {
  assert.equal(limit, 12)
  for (const aspect of ['16:9', '2.39:1', '9:16', '1:1']) {
    for (const count of [1, limit]) {
      const p = { ...demo(), aspect, shots: Array.from({ length: count }, () => shot()) }
      assert.deepEqual(read(p), p)
    }
  }
  for (const change of [
    { version: '1' },
    { version: 2 },
    { aspect: '4:3' },
    { aspect: 'constructor' },
    { shots: [] },
    { shots: {} },
    { shots: Array(limit + 1).fill(shot()) },
  ])
    assert.throws(() => read({ ...demo(), ...change }))
})

test('malformed, oversized, and partial imports fail as a whole', () => {
  const raw = JSON.stringify(demo())
  assert.throws(() => parseProject(demo()))
  assert.throws(() => parseProject(raw.slice(0, -1)))
  assert.throws(() => parseProject(raw.padEnd(65537)))
  assert.deepEqual(parseProject(raw.padEnd(65536)), demo())
  for (const key of Object.keys(demo())) {
    const p = demo()
    delete p[key]
    assert.throws(() => read(p), key)
  }
  for (const key of Object.keys(shot())) {
    const p = demo()
    delete p.shots[2][key]
    assert.throws(() => read(p), key)
  }
  for (const invalid of [
    null,
    {},
    { name: 'partial' },
    shot({ motion: '__proto__' }),
    shot({ light: 'toString' }),
    shot({ motion: ['push'] }),
    shot({ light: 'rain' }),
  ]) {
    assert.throws(() => read({ ...demo(), shots: [shot(), invalid, shot()] }))
  }
})

test('names are trimmed and only allowlisted properties survive import', () => {
  const p = single({ name: '  云海  ', note: 'preview', ['__proto__']: { injected: true } })
  p.title = '  天际  '
  p.constructor = 'extra'
  assert.deepEqual(read(p), { ...single({ name: '云海' }), title: '天际' })
  for (const value of [null, 1, ' ', 'a\tb', 'a\x7fb', 'a'.repeat(41)]) {
    assert.throws(() => read({ ...demo(), title: value }))
    assert.throws(() => read(single({ name: value })))
  }
  assert.throws(() => read(single({ name: 'a'.repeat(31) })))
})

test('all numeric controls enforce finite values, endpoints and integer fields', () => {
  for (const [key, [, lo, hi, step]] of Object.entries(controls)) {
    for (const value of [lo, hi]) assert.equal(read(single({ [key]: value })).shots[0][key], value)
    const invalid = [null, true, String(lo), lo - step, hi + step]
    if (step === 1) invalid.push(lo + 0.5)
    for (const value of invalid) assert.throws(() => read(single({ [key]: value })), key)
  }
  // JSON.parse can produce Infinity for a syntactically valid number.
  assert.throws(() => parseProject(JSON.stringify(single({ lens: 37 })).replace('"lens":37', '"lens":1e999')))
})

test('timeline cuts belong to the next shot, except the final endpoint', () => {
  const { shots } = demo()
  for (const [time, index, phase] of [
    [-1, 0, 0],
    [0, 0, 0],
    [2.5, 0, 0.5],
    [5, 1, 0],
    [9, 2, 0],
    [13, 3, 0],
    [18, 4, 0],
    [21, 4, 0.5],
    [24, 4, 1],
    [99, 4, 1],
  ])
    assert.deepEqual(locate(shots, time), { index, phase })
  assert.deepEqual(locate([shot()], 5), { index: 0, phase: 1 })
})

test('24 fps timecode counts full frames, carrying seconds and minutes', () => {
  assert.equal(frameTime(0), '00:00:00')
  assert.equal(frameTime(23.9 / 24), '00:00:23')
  assert.equal(frameTime(1), '00:01:00')
  assert.equal(frameTime(60 - 1 / 24), '00:59:23')
  assert.equal(frameTime(60 + 1 / 24), '01:00:01')
  assert.equal(frameTime(limit * 15), '03:00:00')
})

test('film gate crops width in portrait and height in scope', () => {
  for (const [aspect, width, height] of [
    ['16:9', 36, 20.25],
    ['1:1', 20.25, 20.25],
    ['9:16', (20.25 * 9) / 16, 20.25],
    ['2.39:1', 36, 36 / 2.39],
  ]) {
    const { ratio, fov } = pose(shot({ lens: 50 }), 0, aspect)
    const vertical = 100 * Math.tan((fov * Math.PI) / 360)
    near(vertical, height)
    near(vertical * ratio, width)
  }
  assert.ok(pose(shot({ lens: 18 }), 0, '16:9').fov > pose(shot({ lens: 120 }), 0, '16:9').fov)
})

test('all motion and aspect combinations stay finite, above ground, and clamp phase', () => {
  for (const motion of Object.keys(motions)) {
    for (const aspect of Object.keys(aspects)) {
      const s = shot({ motion, distance: 24, elevation: -10, targetY: 0.5 })
      assert.deepEqual(pose(s, -1, aspect), pose(s, 0, aspect))
      assert.deepEqual(pose(s, 2, aspect), pose(s, 1, aspect))
      for (const t of [0, 0.5, 1]) {
        const { eye, target, fov, ratio } = pose(s, t, aspect)
        assert.ok([...eye, ...target, fov, ratio].every(Number.isFinite))
        assert.ok(eye[1] >= 0.25)
        assert.equal(target[1], 0.5)
      }
    }
  }
})

test('still holds position, push and pull ease in depth, rise changes height', () => {
  const at = (motion, t) => pose(shot({ motion, distance: 10 }), t, '16:9')
  assert.deepEqual(at('still', 0), at('still', 1))
  near(at('push', 1).eye[2], 6.8)
  near(at('pull', 1).eye[2], 14.5)
  near(at('push', 0.5).eye[2], 8.4)
  assert.ok(at('push', 0.25).eye[2] > 9.2)
  const start = at('rise', 0),
    end = at('rise', 1)
  near(end.eye[1] - start.eye[1], 2.2)
  near(end.eye[2], start.eye[2])
  assert.deepEqual(end.target, start.target)
})

test('orbit sweeps 65° at constant radius, tracking translates both eye and target', () => {
  const at = (motion, t) => pose(shot({ motion, distance: 10, lens: 36 }), t, '16:9')
  const {
    eye: [x, , z],
  } = at('orbit', 1)
  near(Math.hypot(x, z), 10)
  near((Math.atan2(x, z) * 180) / Math.PI, 65)
  const start = at('track', 0),
    end = at('track', 1)
  near(end.eye[0] - start.eye[0], 2.2)
  near(end.target[0] - start.target[0], 2.2)
  near(start.eye[2], end.eye[2])
  assert.deepEqual(at('track', 0.5), at('still', 0.5))
})
