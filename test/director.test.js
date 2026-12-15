import test from 'node:test'
import assert from 'node:assert/strict'
import { planShots, shotPrompt } from '../src/director.js'

test('blank input or an unfamiliar subject gives one establishing shot', () => {
  const fallback = {
    name: '远景定格',
    motion: 'still',
    lens: 35,
    duration: 4,
    light: 'dusk',
    azimuth: 0,
    elevation: 0,
    distance: 8.6,
    targetY: 1.35,
  }
  for (const input of ['', null, '；。；', 'The gate in the desert', '宇航员望向环形遗迹']) {
    assert.deepEqual(planShots(input), [fallback])
  }
})

test('Chinese shot order, transitions and camera numerals', () => {
  const shots = planShots(
    '黄昏，24mm 远景缓慢推进 5 秒；接着从侧面环绕宇航员 4 秒；最后用 85mm 正面特写定格 3 秒。',
  )
  assert.deepEqual(
    shots.map((s) => [s.name, s.motion, s.lens, s.duration, s.azimuth]),
    [
      ['远景推进', 'push', 24, 5, 0],
      ['全景环绕', 'orbit', 40, 4, 90],
      ['特写定格', 'still', 85, 3, 180],
    ],
  )
  assert.equal(shots[2].targetY, 1.7)
  assert.equal(shots[2].distance, 3)
})

test('English modifiers, list markers, decimals and lighting continuity', () => {
  const shots = planShots(
    '1. At night, 28.5mm low-angle dolly in for 4.5s.\n2) Circle around from the left side.\n3. Daytime, 85 mm front close-up, locked off for 3 seconds.',
  )
  assert.deepEqual(
    shots.map((s) => s.light),
    ['night', 'night', 'day'],
  )
  assert.deepEqual(
    shots.map((s) => s.motion),
    ['push', 'orbit', 'still'],
  )
  assert.equal(shots[0].lens, 29)
  assert.equal(shots[0].duration, 5)
  assert.ok(shots[0].elevation < 0)
  assert.equal(shots[1].azimuth, -90)
  assert.equal(shots[2].azimuth, 180)
})

test('predicts motion independently of framing across both languages', () => {
  const cases = [
    ['贴地广角，朝角色缓缓前移', 'push'],
    ['从宇航员身边逐渐远离', 'pull'],
    ['人物站在原地不动，摄影机绕着他转', 'orbit'],
    ['摄影机沿着滑轨向右平移', 'track'],
    ['穿过沙尘，镜头向上抬升', 'rise'],
    ['太阳缓缓升起，低机位保持原位', 'still'],
    ['Slowly approaching the astronaut in the desert', 'push'],
    ['The camera gently pulls away from the gate', 'pull'],
    ['Circling the explorer at noon', 'orbit'],
    ['A lateral tracking shot in the canyon', 'track'],
    ['Crane up above the explorer', 'rise'],
    ['Back view of the astronaut, camera locked off', 'still'],
  ]
  for (const [text, expected] of cases) assert.equal(planShots(text)[0].motion, expected, text)
})

test('simple negative commands remove unwanted movement and lighting', () => {
  const shots = planShots(
    '不要环绕，改为缓推；别推进，只要横移；不要白天，改为夜景；No orbit, pull back. Avoid tracking, hold still.',
  )
  assert.deepEqual(
    shots.map((s) => s.motion),
    ['push', 'track', 'still', 'pull', 'still'],
  )
  assert.deepEqual(
    shots.map((s) => s.light),
    ['dusk', 'dusk', 'night', 'night', 'night'],
  )
})

test('lens changes alter dolly distance to preserve nominal subject size', () => {
  const [a, b] = planShots('三十五毫米中景五秒，再用７０ｍｍ中景十二秒')
  assert.deepEqual([a.lens, b.lens, a.duration, b.duration], [35, 70, 5, 12])
  for (const shot of [a, b]) {
    assert.ok(Math.abs((shot.distance * 20.25) / shot.lens - 1.64) <= 0.03)
  }
})

test('numeric limits, many transitions, giant numbers and empty markers', () => {
  const [a, b] = planShots('0mm 0s，方位角 -800°，仰角 70°；999mm 20秒，方位角 360°，俯角 89°。')
  assert.deepEqual([a.lens, a.duration, a.azimuth, a.elevation], [18, 1, -180, -10])
  assert.deepEqual([b.lens, b.duration, b.azimuth, b.elevation], [120, 15, 180, 65])
  const shots = planShots(
    '镜头1：' + '9'.repeat(400) + 'mm 特写，再来一镜；；' + '然后 18mm 特写；'.repeat(50),
  )
  assert.equal(shots.length, 8)
  assert.equal(shots[0].lens, 120)
  assert.equal(shots[7].distance, 1.5)
  assert.equal(planShots('120mm 远景')[0].distance, 24)
})

test('the output prompt binds a real start frame and reflects edited values', () => {
  const [s] = planShots('黄昏，远景升高')
  assert.match(shotPrompt(s), /^@图1 [^\n]+\n\n16:9/)
  const edited = { ...s, motion: 'orbit', light: 'night', lens: 75, duration: 8, azimuth: -90 }
  const prompt = shotPrompt(edited, '9:16')
  for (const cue of ['9:16', '8 秒', '75mm', '夜色', '左侧', '65°']) assert.ok(prompt.includes(cue), cue)
  assert.doesNotMatch(prompt, /黄昏|垂直升高|undefined|NaN/)
})
