import assert from 'node:assert/strict'
import test from 'node:test'
import { demo, nightDemo, parseProject, limit, actorPose, cameraAt, total } from '../src/model.js'
import { review } from '../src/check.js'
import { editWall, makeWall, wallFrames, wallProject, wallTasks } from '../src/wallmodel.js'

test('wall cuts retain actor blocking, camera trim, model links and grade, without changing the source', () => {
  const source = nightDemo()
  Object.assign(source.shots[0], {
    trim: [0.1, 0.75],
    cameraTrim: [0.2, 0.98],
    action: '垂下手臂',
    marker: 'A-3',
    grade: { blur: 30 },
  })
  source.actors[0].asset = 'glb-source'
  const initial = makeWall(source)
  const copy = editWall(initial, 'copy')
  const moved = editWall(copy, 'move', 3)
  const renamed = editWall(moved, 'rename', '反应')
  const retimed = editWall(renamed, 'frames', 33)
  const out = wallProject(retimed)
  assert.equal(retimed.selected, 3)
  assert.equal(out.shots[3].duration, 33 / 24)
  assert.equal(out.shots[3].name, '反应')
  assert.equal(out.actors[0].asset, 'glb-source')
  assert.deepEqual(out.shots[3], { ...out.shots[0], duration: 33 / 24, name: '反应' })
  assert.notEqual(out.shots[0].keys, out.shots[3].keys)
  assert.notEqual(out.shots[0].blocking, out.shots[3].blocking)
  for (const t of [0, 0.5, 1]) {
    assert.deepEqual(cameraAt(out.shots[3], t), cameraAt(source.shots[0], t))
    assert.deepEqual(
      actorPose(out.actors[0], out.shots[3], t),
      actorPose(source.actors[0], source.shots[0], t),
    )
  }
  assert.deepEqual(wallProject(initial), parseProject(JSON.stringify(source)))
  assert.deepEqual(wallProject(editWall(retimed, 'remove')), wallProject(initial))
  assert.equal(wallProject(moved).shots[3].name, '雨幕会合')
  assert.deepEqual(review(wallProject(initial)), review(source))
})

test('wall frames use integer 24 fps offsets after reordering, also for a one-frame shot', () => {
  let state = makeWall(demo())
  state = editWall(state, 'frames', 1)
  state = editWall(state, 'move', 1)
  state = editWall(state, 'frames', 35, 0)
  const project = wallProject(state)
  assert.equal(project.version, 2)
  const middle = wallFrames(project.shots)
  const tail = wallFrames(project.shots, 2)
  assert.equal(middle[0].phase, 17 / 35)
  assert.equal(middle[1].phase, 0)
  assert.equal(tail[1].phase, 0)
  assert.equal(tail[0].at, 34 / 24)
  assert.equal(tail[0].end, '00:01:11')
  assert.equal(tail[1].start, tail[0].end)
  assert.equal(tail[2].start, '00:01:12')
  assert.equal(wallFrames(project.shots, 0)[2].at, 1.5)
  assert.equal(tail.at(-1).at, total(project) - 1 / 24)
})

test('wall edit boundaries cannot produce empty, oversized or invalid projects', () => {
  let state = makeWall(nightDemo())
  for (let i = 0; i < 15; i++) state = editWall(state, 'copy')
  assert.equal(state.cards.length, limit)
  assert.equal(editWall(state, 'copy'), state)
  assert.equal(editWall(state, 'move', -1), state)
  assert.equal(editWall(state, 'move', 12), state)
  for (const value of ['', '   ', 'x'.repeat(31), 'a\nb'])
    assert.equal(editWall(state, 'rename', value), state)
  assert.equal(editWall(state, 'frames', NaN), state)
  for (let i = 0; i < 15; i++) state = editWall(state, 'remove')
  assert.equal(state.cards.length, 1)
  assert.equal(state.selected, 0)
  assert.equal(editWall(state, 'remove'), state)
  assert.equal(wallProject(editWall(state, 'frames', 0)).shots[0].duration, 1 / 24)
  assert.equal(wallProject(editWall(state, 'frames', 800)).shots[0].duration, 15)
})

test('AI tasks preserve dialogue, escaped user text, image bindings and old vs new cut times', () => {
  const p = nightDemo()
  p.actors[0].continuity = '手持旧票'
  const renamed = editWall(makeWall(p, 1), 'rename', '<script>alert(1)</script>')
  const state = editWall(editWall(renamed, 'move', 0), 'frames', 25)
  const task = wallTasks(state)
  assert.match(
    task,
    /01 \| 02 \| 00:05:00 \| 00:09:00 \| 00:00:00 \| 00:01:01 \| 25 \| 01\.png \| 01-end\.png/,
  )
  assert.match(task, /林岚：车还会来吗？/)
  assert.match(task, /手持旧票/)
  assert.match(task, /@图1/)
  assert.match(task, /@图2/)
  assert.doesNotMatch(task, /<script>/)
  assert.equal(task.match(/- \[ \] 镜/g).length, p.shots.length)
})
