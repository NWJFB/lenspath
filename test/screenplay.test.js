import test from 'node:test'
import assert from 'node:assert/strict'
import { actorPose, demo, nightDemo, parseProject, pose, total } from '../src/model.js'
import {
  exampleScreenplay,
  parseScreenplay,
  planScreenplay,
  rolesFor,
  screenplayMarkdown,
  screenplaySrt,
} from '../src/screenplay.js'

const srt = [
  '1',
  '00:01:20,481 --> 00:01:22,312',
  '林岚：怎么了？',
  '下一句。',
  '',
  '2',
  '00:01:23,611 --> 00:01:25,355',
  '周野:  Everything is fine.',
  '',
].join('\r\n')

test('Chinese sample keeps script lines, action and time of day, with continuous same-scene blocking', () => {
  const base = nightDemo(),
    script = parseScreenplay(exampleScreenplay)
  const before = structuredClone({ base, script })
  const plan = planScreenplay(script, base)
  const p = plan.project
  assert.deepEqual({ base, script }, before)
  assert.deepEqual(parseProject(JSON.stringify(p)), p)
  assert.equal(script.scenes.length, 2)
  assert.equal(p.title, '末班电车')
  assert.equal(p.shots.length, 9)
  assert.equal(p.shots[0].duration, 3)
  assert.equal(p.shots[0].action, '△ 林岚和周野从两侧走近。')
  assert.equal(p.shots[0].line, undefined)
  assert.equal(p.shots[3].action, '低声')
  assert.equal(p.shots[3].line, '林岚（低声）：那你手里的票，为什么是明天？')
  assert.equal(p.shots[4].lens, 85)
  assert.equal(p.shots[5].light, 'night')
  assert.equal(p.shots[6].light, 'dusk')
  assert.equal(p.shots[8].motion, 'pull')
  assert.match(p.shots[8].marker, /第二场/)
  assert.equal(p.shots.filter((s) => s.line).length, 5)
  for (const a of p.actors) {
    assert.notEqual(actorPose(a, p.shots[0], 1).x, a.x)
    assert.deepEqual(actorPose(a, p.shots[0], 1), actorPose(a, p.shots[1], 0))
    assert.ok(actorPose(a, p.shots[8], 1).z < actorPose(a, p.shots[8], 0).z)
  }
  assert.ok(p.shots[1].azimuth > 0 && p.shots[2].azimuth < 0)
  for (const s of p.shots.slice(1, 3)) {
    const { eye, target } = pose(s, 0, p.aspect)
    assert.ok(eye[2] > target[2])
    assert.equal(target[0], s.blocking.find((b) => b.id === s.focus).x)
  }
})

test('Markdown, Fountain headings, stage cues and duration tags do not rewrite spoken content', () => {
  const text =
    '\uFEFF# A scene\n## INT. STUDIO - DAY\n- [2.5s] **Lin**: Wait 30 seconds, Jim.\nEXT. PARK - NIGHT\n△ 两人走远。\n周野：不要后退。'
  const script = parseScreenplay(text)
  assert.equal(script.scenes.length, 2)
  assert.deepEqual(script.roles, ['Lin', '周野'])
  const { project: p } = planScreenplay(script, demo())
  assert.equal(p.version, 2)
  assert.equal(p.shots[0].line, '**Lin**: Wait 30 seconds, Jim.')
  assert.equal(p.shots[0].duration, 2.5)
  assert.equal(p.shots[0].light, 'day')
  assert.equal(p.shots[2].light, 'night')
  assert.equal(p.shots[2].action, undefined)
  for (const b of p.shots[2].blocking) assert.equal(b.toX, b.x)
})

test('selected beats remain ordered, title, lens strategy, scene, role assets and continuity survive validation', () => {
  const base = nightDemo()
  base.actors[1].asset = 'custom_glb'
  base.actors[1].height = 1.72
  base.actors[1].continuity = '右袖有刺绣'
  base.styleNote = '逆光'
  base.shots[0].grade = { warmth: 23 }
  const script = parseScreenplay('黎青：走吗？\n小汐：走。\n黎青：等一下。')
  const plan = planScreenplay(script, base, {
    selection: [2, 0, 0],
    title: '换一班车',
    strategy: 'intimate',
    set: 'villa',
    aspect: '9:16',
    durations: new Map([[0, 55]]),
    names: new Map([[0, '回头']]),
    bindings: new Map([['黎青', 'id:b']]),
  })
  const p = plan.project
  assert.equal(p.title, '换一班车')
  assert.equal(p.styleNote, '逆光')
  assert.equal(p.actors.length, 1)
  assert.equal(p.actors[0].name, '黎青')
  assert.equal(p.actors[0].asset, 'custom_glb')
  assert.equal(p.actors[0].height, 1.72)
  assert.equal(p.actors[0].continuity, '右袖有刺绣')
  assert.deepEqual(p.shots[0].grade, { warmth: 23 })
  assert.equal(p.set, 'villa')
  assert.equal(p.aspect, '9:16')
  assert.equal(p.shots[0].duration, 55 / 24)
  assert.equal(p.shots[0].name, '回头')
  assert.equal(p.shots[0].lens, 75)
  assert.deepEqual(
    p.shots.map((s) => s.line),
    ['黎青：走吗？', '黎青：等一下。'],
  )
  const master = planScreenplay(script, base, { strategy: 'master', set: 'orbital' }).project
  assert.ok(master.shots.every((s) => s.motion === 'still' && !s.focus))
  assert.equal(master.set, 'orbital')
})

test('SRT source round trip preserves milliseconds, multiline text, punctuation and spaces', () => {
  const script = parseScreenplay('\uFEFF' + srt)
  const plan = planScreenplay(script, nightDemo(), { keepGaps: true })
  assert.equal(script.srt, true)
  assert.equal(screenplaySrt(plan, true), srt + '\r\n')
  assert.equal(plan.project.shots.length, 3)
  assert.equal(plan.project.shots[0].line, '林岚：怎么了？ 下一句。')
  assert.equal(plan.project.shots[1].line, undefined)
  assert.equal(plan.project.shots[1].action, undefined)
  assert.equal(total(plan.project), Math.round((85355 - 80481) * 0.024) / 24)
  assert.match(screenplaySrt(plan), /00:00:00,000 --> 00:00:01,833/)
  assert.match(screenplaySrt(plan), /00:00:03,125 --> 00:00:04,875/)
  const cut = planScreenplay(script, demo(), { keepGaps: false, durations: new Map([[0, 24]]) })
  assert.equal(cut.project.shots.length, 2)
  assert.match(screenplaySrt(cut), /00:00:01,000 --> /)
  assert.equal(screenplaySrt(cut, true), srt + '\r\n')
})

test('SRT overlap or long gaps prompt explicit editing choices', () => {
  const overlap = parseScreenplay(srt.replace('23,611', '22,000'))
  assert.throws(() => planScreenplay(overlap, demo(), { keepGaps: true }), /重叠/)
  assert.equal(planScreenplay(overlap, demo(), { keepGaps: false }).project.shots.length, 2)
  const split = parseScreenplay(srt.replace('23,611', '42,100').replace('25,355', '45,355'))
  const plan = planScreenplay(split, demo(), { keepGaps: true })
  assert.equal(plan.entries.filter((b) => b.gap).length, 2)
  assert.equal(plan.project.shots[1].duration, 15)
  const huge = parseScreenplay(srt.replace('01:23,611', '42:23,611').replace('01:25,355', '42:25,355'))
  assert.throws(() => planScreenplay(huge, demo(), { keepGaps: true }), /间隔/)
  assert.throws(() => parseScreenplay('1\nbad timing\nignored', 'srt'), /时间无效/)
  assert.throws(() => parseScreenplay(srt.replace('22,312', '19,500')), /时间无效/)
  assert.throws(() => parseScreenplay(srt.replace('\r\n\r\n', '\r\n')), /空行/)
})

test('cast budget keeps offscreen dialogue, including characters who have no matching asset', () => {
  const script = parseScreenplay('甲：一。\n乙：二。\n丙：三。\n丁：四。\n戊：五。\n旁白：完。')
  assert.deepEqual(rolesFor(script, [1, 4]), ['乙', '戊'])
  const plan = planScreenplay(script, demo())
  assert.equal(plan.project.actors.length, 4)
  assert.equal(plan.project.shots[4].line, '戊：五。')
  assert.equal(plan.project.shots[4].focus, undefined)
  assert.match(screenplaySrt(plan), /旁白：完。/)
  assert.throws(
    () => planScreenplay(script, demo(), { bindings: new Map([['戊', 'model:partner']]) }),
    /四名/,
  )
})

test('no silent truncation of selections, shot text or duration', () => {
  const script = parseScreenplay(Array.from({ length: 13 }, (_, i) => '甲：第' + i + '段').join('\n'))
  assert.throws(() => planScreenplay(script, demo()), /12 镜/)
  assert.throws(() => planScreenplay(script, demo(), { selection: [] }), /至少/)
  assert.throws(() => planScreenplay(script, demo(), { selection: [16] }), /不存在/)
  assert.equal(planScreenplay(script, demo(), { selection: [12] }).project.shots[0].line, '甲：第12段')
  assert.throws(() => parseScreenplay(''), /粘贴/)
  assert.throws(() => parseScreenplay('# 标题\n## 第一场'), /未找到/)
  assert.throws(() => parseScreenplay('A\x00B'), /UTF-8/)
  assert.throws(() => parseScreenplay('字'.repeat(350000)), /MiB/)
  assert.throws(() => planScreenplay(parseScreenplay('甲：' + '字'.repeat(240)), demo()), /240/)
  assert.throws(() => planScreenplay(parseScreenplay('△' + '字'.repeat(480)), demo()), /480/)
  assert.throws(() => planScreenplay(parseScreenplay('[16秒] △ 停留。'), demo()), /15 秒/)
})

test('shooting list escapes inline markup and keeps action out of subtitles', () => {
  const input = '## 第一场\n△ 向左走。\n甲：<svg onload=alert(1)> | [x](test)'
  const plan = planScreenplay(parseScreenplay(input), demo())
  const md = screenplayMarkdown(plan)
  assert.match(md, /向左走/)
  assert.match(md, /&#124;/)
  assert.doesNotMatch(md, /<svg|\[x\]\(test\)/)
  assert.doesNotMatch(screenplaySrt(plan), /向左走/)
  assert.throws(() => screenplaySrt(plan, true), /原始字幕时间/)
})
