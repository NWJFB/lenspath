import test from 'node:test'
import assert from 'node:assert/strict'
import { cropFor } from '../src/finder.js'
import { applyOptics } from '../src/opticalShot.js'
import { nightDemo, cameraAt, parseProject } from '../src/model.js'

test('viewfinder covers each aspect without sampling outside the reference', () => {
  for (const [aspect, r] of Object.entries({
    '16:9': 16 / 9,
    '4:5': 0.8,
    '1:1': 1,
    '2.39:1': 2.39,
    '9:16': 9 / 16,
  })) {
    for (const [w, h] of [
      [300, 1800],
      [1280, 720],
      [1024, 1024],
    ]) {
      for (let lens = 24; lens <= 120; lens += 2) {
        for (const k of [-0.5, 0, 0.5, 1, 200]) {
          const a = cropFor(w, h, { aspect, x: k, y: k, lens })
          assert.ok(a.left >= -1e-8 && a.top >= -1e-8)
          assert.ok(a.left + a.width <= w + 1e-8 && a.top + a.height <= h + 1e-8)
          assert.ok(Math.abs(a.width / a.height - r) < 1e-8)
          assert.ok(Math.abs(a.width / Math.min(w, h * r) - 24 / lens) < 1e-8)
        }
      }
    }
  }
})
test('fixed position and dolly zoom preserve unaffected shots and import with valid keys', () => {
  const p = nightDemo(),
    copy = structuredClone(p)
  for (const lens of [18, 24, 35, 50, 85, 120]) {
    const a = applyOptics(p, 1, lens, 'dolly'),
      b = applyOptics(p, 1, lens, 'fixed')
    assert.deepEqual(a.shots[0], copy.shots[0])
    assert.deepEqual(a.shots[1].blocking, copy.shots[1].blocking)
    const s = parseProject(JSON.stringify(a)).shots[1]
    assert.equal(cameraAt(s, 1).lens, lens)
    assert.notEqual(cameraAt(s, 0).lens, lens)
    for (let i = 0; i <= 100; i++) {
      const k = cameraAt(s, i / 100)
      assert.ok(Math.abs(k.lens / k.distance - 10) < 1e-7)
    }
    const fixed = parseProject(JSON.stringify(b)).shots[1]
    assert.equal(fixed.keys, undefined)
    assert.equal(fixed.distance, 5)
    assert.equal(fixed.lens, lens)
  }
  assert.deepEqual(p, copy)
  assert.throws(() => applyOptics(p, 1, 999, 'dolly'))
  assert.throws(() => applyOptics(p, 1, 24, 'unknown'))
})
