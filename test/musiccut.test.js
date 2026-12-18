import test from 'node:test'
import assert from 'node:assert/strict'
import { demo, nightDemo, parseProject } from '../src/model.js'
import { beatGrid, cueCSV, guessTempo, planMusicCuts } from '../src/musicgrid.js'

test('tempo grids have no cumulative rounding drift and never exceed the audio end', () => {
  assert.deepEqual(beatGrid(96, 4, 180), [60, 120, 180])
  const marks = beatGrid(123, 0.5, 4320)
  assert.ok(marks.length > 700)
  marks.forEach((f, i) => assert.ok(Math.abs(f - ((i + 1) * 720) / 123) <= 0.5))
  assert.ok(marks.at(-1) <= 4320)
  assert.deepEqual(beatGrid(0, 2, 100), [])
  assert.deepEqual(beatGrid(90, 0, 100), [])
  assert.deepEqual(beatGrid(90, 4, Infinity), [])
})

test('a regular transient sequence recovers tempo, with no tempo invented for silence', () => {
  assert.equal(guessTempo([0, 15, 30, 45, 60]), 96)
  assert.equal(guessTempo([0, 12, 24, 36, 48]), 120)
  assert.equal(guessTempo([]), null)
  assert.equal(guessTempo([0, 2]), null)
})

test('music markers preserve untouched shot lengths and animation while retiming in whole frames', () => {
  const p = nightDemo()
  const copy = structuredClone(p)
  const cut = planMusicCuts(p, [60, 32, -1, 0, 60, NaN, 33.5])
  assert.deepEqual(cut.marks, [32, 60])
  assert.deepEqual(
    cut.shots.slice(0, 2).map((s) => s.frames),
    [32, 28],
  )
  assert.deepEqual(cut.project.shots.slice(2), p.shots.slice(2))
  assert.deepEqual(cut.project.shots[0].blocking, p.shots[0].blocking)
  assert.deepEqual(p, copy)
  assert.deepEqual(parseProject(JSON.stringify(cut.project)).shots, cut.project.shots)
})

test('very late and extra markers expose the true timecode and error at the 15-second limit', () => {
  const p = demo()
  p.shots.length = 2
  p.shots[0].name = '=2+"3"'
  const plan = planMusicCuts(p, [420, 421, 500])
  assert.deepEqual(
    plan.shots.map((s) => s.frames),
    [360, 61],
  )
  assert.equal(plan.shots[0].error, -60)
  assert.equal(plan.shots[1].error, 0)
  assert.equal(plan.total, 421)
  const csv = cueCSV(plan)
  assert.match(csv, /00:00:17:12,"'=2\+""3""",0,360,00:00:15:00,360,-60/)
  assert.match(csv, /03,500,00:00:20:20,,,,,,/)
  assert.equal(parseProject(JSON.stringify(plan.project)).version, 2)
})
