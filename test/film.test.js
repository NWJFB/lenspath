import test from 'node:test'
import assert from 'node:assert/strict'
import { grading, looks, lookName, readGrade, venues } from '../src/film.js'
import { rigFor, rigNames, sampleProject } from '../src/presets.js'
import { actorPose, cameraAt, demo, locate, nightDemo, parseProject, pose, upgrade } from '../src/model.js'
import { shotPrompt } from '../src/director.js'

const read = (p) => parseProject(JSON.stringify(p))

test('all sample projects round-trip and describe the correct location in each shot', () => {
  const scenes = { city: '天台', villa: '海面', orbital: '空间站', studio: '动作棚', desert: '峡谷', glacier: '冰川' }
  for (const [id, cue] of Object.entries(scenes)) {
    assert.ok(Object.hasOwn(venues, id))
    const source = sampleProject(id)
    const p = read(source)
    assert.deepEqual(p, source)
    assert.equal(p.set, id)
    let start = 0
    for (const [index, shot] of p.shots.entries()) {
      const prompt = shotPrompt(shot, p.aspect, p)
      assert.ok(prompt.includes(cue), id)
      assert.doesNotMatch(prompt, /undefined|NaN/)
      assert.deepEqual(locate(p.shots, start), { index, phase: 0 })
      start += shot.duration
      assert.equal(locate(p.shots, start - 1 / 24).index, index)
    }
  }
})

test('each rig produces a distinct editable path and remains importable in every sample', () => {
  const names = Object.keys(rigNames)
  assert.equal(names.length, 12)
  for (const id of Object.keys(venues)) {
    const p = sampleProject(id)
    const paths = new Set()
    for (const name of names) {
      const shots = p.shots.map((s) => rigFor(s, name))
      assert.deepEqual(read({ ...p, shots }).shots, shots)
      paths.add(JSON.stringify(shots[0].keys))
      for (const s of shots) {
        assert.equal(s.motion, 'still')
        assert.equal(s.keys[0].t, 0)
        assert.equal(s.keys.at(-1).t, 1)
        for (const phase of [0, 0.25, 0.5, 0.75, 1]) {
          const { eye, target, fov } = pose(s, phase, p.aspect)
          assert.ok([...eye, ...target, fov].every(Number.isFinite), name)
        }
      }
    }
    assert.equal(paths.size, names.length)
  }
})

test('applying a new rig to a cut uses the local start and preserves trimmed actor motion', () => {
  const p = nightDemo()
  const source = {
    ...p.shots[0],
    trim: [0.15, 0.8],
    cameraTrim: [0.25, 0.9],
    duration: 49 / 24,
    focus: p.actors[0].id,
    line: '林岚：停！',
    action: '攥紧车票',
    marker: '天台',
    grade: { grain: 12 },
  }
  const original = structuredClone(source)
  const expected = cameraAt(source, 0).distance
  for (const name of Object.keys(rigNames)) {
    const shot = rigFor(source, name)
    assert.equal(shot.cameraTrim, undefined)
    for (const key of ['trim', 'duration', 'focus', 'line', 'action', 'marker', 'grade', 'blocking'])
      assert.deepEqual(shot[key], original[key], name + ' ' + key)
    for (const a of p.actors)
      for (const phase of [0, 0.5, 1])
        assert.deepEqual(actorPose(a, shot, phase), actorPose(a, original, phase))
    assert.equal(shot.distance, expected)
    shot.blocking[0].x = 7
    shot.grade.grain = 3
    assert.deepEqual(source, original)
  }
})

test('rig offsets clamp at camera limits and wrap past the azimuth seam', () => {
  const p = sampleProject('desert')
  for (const boundary of [
    { distance: 1.5, elevation: -10, targetY: 0.5, lens: 18, azimuth: -180 },
    { distance: 24, elevation: 65, targetY: 1.9, lens: 120, azimuth: 180 },
  ]) {
    const source = { ...p.shots[0], ...boundary }
    for (const kind of Object.keys(rigNames)) {
      const shot = rigFor(source, kind)
      assert.deepEqual(read({ ...p, shots: [shot] }).shots[0], shot)
    }
    const orbit = rigFor(source, 'orbit')
    assert.equal(Math.abs(cameraAt(orbit, 0.5).azimuth), 180)
  }
})

test('all eight grading presets survive persistence and a manual tweak changes the label', () => {
  assert.equal(Object.keys(looks).length, 8)
  const p = sampleProject('villa')
  for (const [label, values] of Object.values(looks)) {
    p.shots[0].grade = { ...values, focus: 0 }
    const grade = read(p).shots[0].grade
    assert.deepEqual(grade, values)
    assert.equal(lookName(grade), label)
    assert.equal(lookName({ ...grade, focus: 1 }), '自定义')
  }
})

test('grade controls enforce integer limits and discard neutral or unrecognized fields', () => {
  assert.equal(Object.keys(grading).length, 11)
  for (const [key, [, lo, hi]] of Object.entries(grading)) {
    for (const n of [lo, 0, hi]) assert.deepEqual(readGrade({ [key]: n }), n ? { [key]: n } : {})
    for (const n of [lo - 1, hi + 1, 0.5, '1', false, null, NaN, Infinity])
      assert.throws(() => readGrade({ [key]: n }), /调色参数越界/, key)
  }
  assert.deepEqual(readGrade(Object.create({ grain: 15 })), {})
  const p = nightDemo()
  p.shots[0].grade = JSON.parse('{"__proto__":{"grain":15},"constructor":2,"extra":42,"focus":-10}')
  assert.deepEqual(read(p).shots[0].grade, { focus: -10 })
  for (const value of [null, [], 'warm', true, { exposure: 101 }]) {
    p.shots[0].grade = value
    assert.throws(() => read(p), /调色/)
  }
})

test('unknown and inherited names cannot select scenes or camera rigs', () => {
  const p = nightDemo()
  for (const name of ['toString', 'constructor', '__proto__', 'unknown', '', null, ['villa'], ['vertigo']]) {
    assert.throws(() => read({ ...p, set: name }), /未知场景/)
    assert.throws(() => sampleProject(name), /未知场景/)
    assert.throws(() => rigFor(p.shots[0], name), /未知镜头预设/)
  }
})

test('notes and markers have separate import limits and cannot inject line breaks', () => {
  const p = nightDemo()
  for (const [obj, key, limit] of [
    [p, 'styleNote', 400],
    [p.actors[0], 'continuity', 280],
    [p.shots[0], 'action', 480],
    [p.shots[0], 'marker', 60],
  ]) {
    obj[key] = '景'.repeat(limit)
    assert.deepEqual(read(p), p)
    for (const invalid of ['景'.repeat(limit + 1), '  ', 'a\nb', 'a\x00b', 'a\x7fb', 3, {}]) {
      obj[key] = invalid
      assert.throws(() => read(p), /名称/, key)
    }
    delete obj[key]
  }
})

test('continuity and grade are reflected in prompts without leaking hidden cast or other shots', () => {
  const p = nightDemo()
  p.styleNote = '蓝灰色夜景，招牌在左侧'
  p.actors[0].continuity = '右手腕佩戴银表'
  Object.assign(p.actors[1], { visible: false, continuity: '红色雨伞' })
  Object.assign(p.shots[1], { action: '停半拍后抬头', grade: looks.toy[1] })
  const restored = read(p)
  const prompt = (index) => shotPrompt(restored.shots[index], restored.aspect, restored)
  const current = prompt(1)
  for (const cue of [p.styleNote, p.actors[0].continuity, p.shots[1].action, p.shots[1].line, '微缩', '虚化'])
    assert.ok(current.includes(cue), cue)
  assert.doesNotMatch(current, /周野|红色雨伞/)
  assert.doesNotMatch(prompt(0), /微缩|虚化|停半拍|车还会来吗/)
  assert.deepEqual(restored, p)
})

test('opening old files adds no implicit grade, action, or continuity instructions', () => {
  const legacy = demo()
  legacy.shots[0].grade = { grain: 15 }
  assert.deepEqual(read(legacy), demo())
  for (const project of [upgrade(read(legacy)), nightDemo()]) {
    const p = read(project)
    assert.deepEqual(p, project)
    assert.doesNotMatch(shotPrompt(p.shots[0], p.aspect, p), /色调为|动作安排|全片风格|造型与道具/)
  }
})
