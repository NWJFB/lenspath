import {
  actor,
  aspects,
  clamp,
  frameTime,
  lights,
  limit,
  mark,
  movement,
  parseProject,
  seconds,
  total,
  two,
  wrap,
} from './model.js'
import { save } from './export.js'
import { planShots } from './director.js'
import { venues } from './film.js'

export const orbitalScript = `# 提前十秒
## 第一场 · 内景 · 星际回廊 · 夜
[3秒] △ 全景。许舟和白榆从两侧走近，脚步声停下。
[2秒] 许舟：你刚才喊我了？
[1.5秒] 白榆：没有。
[2秒] △ 许舟侧耳听，头顶的扬声器传来一声电流响。近景。
[1.5秒] 广播：许舟，别回头！
[2秒] 白榆：这是我的声音。
[2秒] △ 白榆后退一步。近景，缓慢推进。
[3秒] 许舟：广播比我们快了十秒。
[1.5秒] △ 白榆的视线越过对方肩头，瞳孔猛地收紧。特写。
[1.5秒] 白榆：许舟，别回头！`

export const exampleScreenplay = `# 末班电车
## 第一场 · 外景 · 城北天台 · 夜
[3秒] △ 林岚和周野从两侧走近。
林岚：你说，最后一班几点？
周野：十一点四十。
林岚（低声）：那你手里的票，为什么是明天？
△ 周野后退一步。特写。
周野：我想留你再看一次日出。

## 第二场 · 外景 · 天台边缘 · 清晨
△ 林岚转身，望向远处。
林岚：明天，换我来等你。
[4秒] △ 两人并肩走远。拉远。`

const maxBytes = 1024 * 1024
const maxBeats = 5000
const fps = 24
const frames = (s) => Math.round(s * fps)
const sceneHeader =
  /^(?:第[一二三四五六七八九十百零〇两\d]+场|场景|场次|(?:场|镜)\s*[\d一二三四五六七八九十]+|(?:int|ext|int\/ext)\b|scene\b|内景|外景|\d+[-－.]\d+(?=\s|[、.·：:]))/i
const voice = /^(?:旁白|画外音|独白|广播|旁述|VO|V\.O\.|narrator)$/i
const short = (s, n) => s.slice(0, n).replace(/[\uD800-\uDBFF]$/, '')
const singleLine = (text) => text.replace(/[\n\t]+/g, ' ').trim()
const normalize = (source) => source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
const speech = (text) => {
  // Inspect markup for speaker recognition, but keep the original text for subtitles.
  const visible = text.replace(/<\/?(?:b|i|u|font)(?:\s[^>]{0,100})?>|\*\*/gi, '').replace(/^[-–—]\s*/, '')
  const match = visible.match(
    /^([\p{L}\p{N}_·.\- ][\p{L}\p{N}_·.\- ]{0,19}?)(?:\s*[（(]([^()（）\n]{1,50})[）)])?\s*[：:]\s*(\S[\s\S]*)$/u,
  )
  const role = match?.[1].trim()
  if (
    !role ||
    /^(?:动作|画面|运镜|镜头|说明|场记|时间|地点|人物|角色|音效|音乐|转场|切至|备注|时长|https?|\d+|action|sfx|cut to)$/i.test(
      role,
    )
  )
    return null
  return { role, direction: match[2] || '', words: match[3] }
}

function estimate(words, dialogue) {
  if (!dialogue) return frames(3)
  const count = (words.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[a-zA-Z0-9]+/gu) || [])
    .length
  const pauses = (words.match(/[,，。！!？?、…]/g) || []).length
  return frames(clamp(0.65 + count / 4 + pauses * 0.16, 1.25, 15))
}

function timeMs(stamp) {
  const m = stamp.match(/^(\d{1,3}):([0-5]\d):([0-5]\d)[,.](\d{1,3})$/)
  if (!m) return NaN
  return (+m[1] * 3600 + +m[2] * 60 + +m[3]) * 1000 + Number(m[4].padEnd(3, '0'))
}

function timestamp(ms) {
  return (
    [Math.floor(ms / 3600000), Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60].map(two).join(':') +
    ',' +
    String(ms % 1000).padStart(3, '0')
  )
}

function readCues(text, add) {
  let previous = -1
  for (const [i, block] of text
    .trim()
    .split(/\n[ \t]*\n+/)
    .entries()) {
    const lines = block.trim().split('\n')
    if (/^\d+$/.test(lines[0].trim())) lines.shift()
    const m = lines
      .shift()
      ?.trim()
      .match(/^(\S+)\s*-->\s*(\S+)(?:\s+.*)?$/)
    const start = m ? timeMs(m[1]) : NaN,
      end = m ? timeMs(m[2]) : NaN
    if (!(end > start) || start < previous)
      throw Error(`第 ${i + 1} 条字幕时间无效，请按起点排序，并使用 00:00:01,000 --> 00:00:03,000 格式。`)
    const value = lines.join('\n').trim()
    if (!value || lines.some((line) => /^\s*\d+:\d+:\d+[,.]\d+\s*-->/.test(line)))
      throw Error(`第 ${i + 1} 条字幕缺少正文或空行分隔。`)
    add(value, { start, end, frames: Math.max(1, frames((end - start) / 1000)) })
    previous = start
  }
}

/** Line-based scripts and SRT share one beat graph. SRT positions remain integer milliseconds. */
export function parseScreenplay(source, format = 'auto') {
  if (typeof source !== 'string' || !source.trim()) throw Error('请先粘贴剧本或导入文件。')
  if (source.length > maxBytes || new TextEncoder().encode(source).length > maxBytes)
    throw Error('剧本超过 1 MiB，请按场次拆分。')
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(source)) throw Error('存在不可读字符，请使用 UTF-8 文本。')
  const text = normalize(source)
  const srt = format === 'srt' || (format === 'auto' && /^\s*\d+:\d+:\d+[,.]\d+\s*-->/m.test(text))
  const scenes = [],
    beats = [],
    roles = new Set()
  let title = '',
    heading = srt ? '字幕时间线' : '第一场',
    scene = null
  function add(value, timing) {
    if (beats.length >= maxBeats) throw Error('超过 5000 段，请拆分文件。')
    if (!scene) {
      scene = { name: heading, first: beats.length, count: 0 }
      scenes.push(scene)
    }
    const d = speech(value)
    if (d) roles.add(d.role)
    const dialogue = !!d || srt
    const count = timing?.frames ?? estimate(d?.words || value, dialogue)
    beats.push({
      index: beats.length,
      scene: scenes.length - 1,
      text: value,
      role: d?.role || '',
      direction: d?.direction || '',
      dialogue,
      frames: count,
      estimated: !timing,
      ...timing,
    })
    scene.count++
  }
  if (srt) readCues(text, add)
  else
    for (const raw of text.split('\n')) {
      const line = raw
        .trim()
        .replace(/^[>]\s*/, '')
        .replace(/^[-*+]\s+/, '')
      if (!line || /^(?:-{3,}|\*{3,}|```.*)$/.test(line)) continue
      const h = line.match(/^(#{1,6})\s+(.+)/)
      const label = (h?.[2] || line).replace(/^\*\*(.+)\*\*$/, '$1')
      if (
        !beats.length &&
        !title &&
        ((h?.[1] === '#' && !sceneHeader.test(label)) || /^(?:片名|剧名)[：:]|^《[^》]+》$/.test(label))
      ) {
        title = label.replace(/^(片名|剧名)[：:]\s*/, '').trim()
        continue
      }
      if (h || sceneHeader.test(label)) {
        heading = label
        scene = null
        continue
      }
      // Only a leading production tag supplies duration. Numbers spoken by actors stay in the line.
      const tag = line.match(/^[\[【（(]\s*(\d+(?:\.\d+)?)\s*(?:s|秒)\s*[\]】）)]\s*/i)
      const value = line.slice(tag?.[0].length || 0).trim()
      if (tag && (!value || !Number.isFinite(+tag[1]) || +tag[1] <= 0))
        throw Error('时长标签后需有动作或对白，时长须大于零。')
      add(value, tag ? { frames: Math.max(1, frames(+tag[1])) } : null)
    }
  if (!beats.length) throw Error('未找到可拍的内容。请在场次标题后写动作或“角色名：对白”。')
  return { title, scenes, beats, roles: [...roles], srt }
}

export function rolesFor(script, selection) {
  const known = new Set()
  for (const i of selection) {
    const beat = script.beats[i]
    if (beat.role) known.add(beat.role)
    if (!beat.dialogue) for (const name of script.roles) if (beat.text.includes(name)) known.add(name)
  }
  return [...known]
}

const models = ['explorer', 'partner']
const fallback = (i) => models[i % 2]

function casting(script, selection, base, bindings) {
  const pool = base.actors ?? []
  const actors = [],
    assignments = new Map()
  for (const role of rolesFor(script, selection)) {
    const match = pool.find((a) => a.name === role)
    const choice =
      bindings?.get(role) ??
      (voice.test(role) || actors.length >= 4
        ? 'voice'
        : match
          ? 'id:' + match.id
          : 'model:' + fallback(actors.length))
    assignments.set(role, choice)
    if (choice === 'voice') continue
    const source = pool.find((a) => 'id:' + a.id === choice)
    const model = models.find((id) => 'model:' + id === choice)
    const item = actor('sp' + (actors.length + 1), role, source?.asset || model || fallback(actors.length))
    item.height = source?.height ?? 1.9
    if (source?.continuity?.trim()) item.continuity = source.continuity
    actors.push(item)
  }
  if (!actors.length) {
    const current = pool.find((a) => a.visible)
    actors.push(current ? { ...current } : actor('sp1', '主角'))
  }
  return { actors, assignments }
}

function lightFor(scene, base) {
  if (/黄昏|日落|夕阳|黎明|清晨|晨曦|日出|dusk|dawn/i.test(scene)) return 'dusk'
  if (/夜|晚|night/i.test(scene)) return 'night'
  if (/日|白天|午|昼|day/i.test(scene)) return 'day'
  return base.shots[0]?.light || 'day'
}

function layout(actors) {
  return actors.map((a, i) => {
    const x = (i - (actors.length - 1) / 2) * (actors.length > 2 ? 1.35 : 2.1)
    return { ...a, x, z: 0, yaw: x ? Math.sign(x) * 90 : 180 }
  })
}

function moveActor(b, a, text, group) {
  const direction = /向左|往左|左移/.test(text) ? -1 : /向右|往右|右移/.test(text) ? 1 : 0
  if (/转身|转过身|回头/.test(text)) b.toYaw = wrap(b.yaw + 180)
  if (/走远|离开|远去|走向远处|跑远|远行/.test(text)) {
    b.toZ = clamp(b.z - 2, -8, 8)
    b.toYaw = 0
  } else if (direction) {
    b.toX = clamp(b.x + direction * 0.9, -6, 6)
    b.toYaw = -direction * 90
  } else if (/后退|退后|退开|退了/.test(text)) {
    if (group && a.x) b.toX = clamp(b.x + Math.sign(a.x) * 0.6, -6, 6)
    else b.toZ = clamp(b.z - 0.7, -8, 8)
  } else if (/靠近|走近|走向|上前|走来|向前|跑来/.test(text)) {
    if (group && a.x) b.toX = Math.sign(a.x) * Math.max(0.56, Math.abs(b.x) - 0.42)
    else b.toZ = clamp(b.z + 0.85, -8, 8)
  }
}

function camera(beat, actors, target, strategy, aspect) {
  const ratio = aspects[aspect],
    gate = Math.min(20.25, 36 / ratio)
  const wide = !target || strategy === 'master'
  const cues =
    !beat.dialogue &&
    strategy !== 'master' &&
    beat.text.match(/远景|全景|中景|近景|特写|横移|拉远|推进|升高|俯拍|仰拍|\d+\s*(?:mm|毫米)/gi)
  const explicit = cues ? planShots(cues.join(' '))[0] : null
  const close = strategy === 'intimate' || /特写|近景/.test(explicit?.name || '')
  const lens = explicit?.lens || (wide ? 32 : close ? 75 : 55)
  const height = target?.height || Math.max(...actors.map((a) => a.height))
  const span = wide
    ? Math.max(height * 1.55, (actors.length * 1.6 + 1.15) / ratio)
    : height * (close ? 0.51 : 0.74)
  const distance = clamp(+(explicit?.distance ?? (span * lens) / gate).toFixed(2), 1.5, 24)
  const side = target?.x < 0 ? 1 : -1
  const azimuth = wide ? 0 : actors.length === 1 || !target.x ? 12 : side * (close ? 48 : 66)
  const motion =
    strategy === 'master'
      ? 'still'
      : explicit?.motion ||
        (beat.dialogue
          ? close && beat.frames > 72
            ? 'push'
            : 'still'
          : strategy === 'intimate'
            ? 'push'
            : 'still')
  const shot = {
    name: '',
    lens,
    motion,
    distance,
    azimuth,
    elevation: explicit?.elevation || (wide ? 3 : 0),
    targetY: clamp(+(explicit?.targetY ?? height * (wide ? 0.57 : close ? 0.82 : 0.76)).toFixed(2), 0.5, 1.9),
    duration: beat.frames / fps,
  }
  if (!wide) shot.focus = target.id
  const framing = wide ? '全景' : close ? '近景' : actors.length > 1 ? '正反打' : '中景'
  const subject = beat.role || beat.text.replace(/^[△▲\s]+/, '') || '空拍'
  shot.name = short(subject, 30 - framing.length - 3) + ' · ' + framing
  return shot
}

function timing(script, indices, { keepGaps, durations }) {
  const entries = []
  let cursor = 0,
    previous = null
  for (const i of indices) {
    const beat = script.beats[i]
    let duration = durations?.get(i) ?? beat.frames
    if (script.srt && keepGaps) {
      const origin = script.beats[indices[0]].start
      if (previous && beat.start < previous.end) throw Error('所选字幕重叠。请改用“仅对白”或取消重叠的条目。')
      const startFrame = frames((beat.start - origin) / 1000)
      if (startFrame < cursor) throw Error('字幕比一帧更短并发生碰撞，请使用“仅对白”。')
      if (startFrame - cursor > (limit - entries.length) * 360)
        throw Error('字幕间隔超出镜头容量，请改用“仅对白”或缩小选段。')
      while (cursor < startFrame) {
        const length = Math.min(360, startFrame - cursor)
        entries.push({
          ...beat,
          role: '',
          text: '',
          dialogue: false,
          gap: true,
          frames: length,
          offset: cursor,
        })
        cursor += length
      }
      duration = Math.max(1, frames((beat.end - origin) / 1000) - cursor)
    }
    if (!Number.isInteger(duration) || duration < 1 || duration > 360)
      throw Error(`第 ${i + 1} 段须在 1 帧到 15 秒内，请拆分或调整时长。`)
    if (beat.dialogue && singleLine(beat.text).length > 240)
      throw Error(`第 ${i + 1} 段对白超过 240 字，请在原文里拆分。`)
    entries.push({ ...beat, offset: cursor, frames: duration })
    cursor += duration
    previous = beat
  }
  if (entries.length > limit)
    throw Error(`含间隔共 ${entries.length} 镜，最多 ${limit} 镜。请改用“仅对白”或缩小选段。`)
  return entries
}

/** Assemble a fresh, validated project. Neither the source beats nor the editing project is mutated. */
export function planScreenplay(script, base, options = {}) {
  const selection = [...new Set(options.selection ?? script.beats.map((b) => b.index))].sort((a, b) => a - b)
  if (!selection.length) throw Error('请勾选至少一个段落。')
  if (selection.length > limit) throw Error('一次最多生成 12 镜，请缩小选段。')
  if (!selection.every((i) => Number.isInteger(i) && script.beats[i])) throw Error('选段不存在，请重新解析。')
  const cast = casting(script, selection, base, options.bindings)
  if (cast.actors.length > 4) throw Error('最多四名出镜演员，请将其他角色改为画外音。')
  const aspect = options.aspect || base.aspect
  const actors = layout(cast.actors)
  const entries = timing(script, selection, options)
  const strategy = options.strategy || 'coverage'
  let positions,
    current = -1
  const shots = entries.map((b) => {
    const scene = script.scenes[b.scene]
    if (current !== b.scene) {
      positions = actors.map((a) => ({ ...a }))
      current = b.scene
    }
    const speaking = actors.find((a) => a.name === b.role && cast.assignments.get(b.role) !== 'voice')
    const names = positions.filter((a) => b.text.includes(a.name))
    const group = /两人|两位|两侧|众人|所有人|大家|同时|并肩/.test(b.text)
    const actionTarget = group || names.length !== 1 ? null : names[0]
    const speaker = positions.find((a) => a.id === speaking?.id)
    const target = b.dialogue
      ? speaker || (!b.role && positions.length === 1 ? positions[0] : null)
      : /全景|远景|拉远/.test(b.text)
        ? null
        : actionTarget
    const shot = camera(b, actors, target, strategy, aspect)
    shot.light = lightFor(scene.name, base)
    if (base.shots[0]?.grade) shot.grade = base.shots[0].grade
    if (scene.name.trim()) shot.marker = short(singleLine(scene.name), 60)
    const action = singleLine(b.dialogue ? b.direction : b.text)
    if (action.length > 480) throw Error('第 ' + (b.index + 1) + ' 段动作超过 480 字，请在原文里拆分。')
    if (action) shot.action = action
    if (!b.gap && options.names?.get(b.index)?.trim()) shot.name = options.names.get(b.index).trim()
    if (b.dialogue) shot.line = singleLine(b.text)
    for (const a of positions) {
      const block = mark(shot, a)
      const involved = b.dialogue
        ? a.id === speaker?.id
        : group || (names.length ? names[0].id === a.id : positions.length === 1)
      if (!b.gap && involved) moveActor(block, a, b.dialogue ? b.direction : b.text, positions.length > 1)
      a.x = block.toX
      a.z = block.toZ
      a.yaw = block.toYaw
    }
    return shot
  })
  const project = parseProject(
    JSON.stringify({
      version: 2,
      title: options.title ?? (script.title || base.title),
      set: options.set || base.set || 'studio',
      aspect,
      actors,
      shots,
      styleNote: base.styleNote?.trim() || undefined,
    }),
  )
  return { project, entries, scenes: script.scenes, assignments: cast.assignments, srt: script.srt }
}

function cell(s) {
  return String(s)
    .replace(/[\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/g, '')
    .replace(/[&<>\\|\x60*_[\]~!]/g, (ch) => '&#' + ch.charCodeAt(0) + ';')
    .replace(/\n/g, '<br>')
}

export function screenplayMarkdown({ project: p, entries, scenes, assignments }) {
  const rows = [
    '# ' + cell(p.title) + ' · 拍摄清单',
    '',
    `${p.aspect} · ${p.shots.length} 镜 · ${seconds(total(p))} 秒 · 24 fps · 时码为分、秒、帧`,
    '',
    p.actors.map((a) => cell(a.name) + '（' + cell(a.asset) + '）').join(' / '),
    '',
  ]
  const offscreen = [...assignments].filter(([, choice]) => choice === 'voice').map(([role]) => cell(role))
  rows.push('场景 · ' + venues[p.set], '')
  if (p.styleNote) rows.push('风格 · ' + cell(p.styleNote), '')
  for (const a of p.actors) if (a.continuity) rows.push(cell(a.name) + ' · ' + cell(a.continuity), '')
  if (offscreen.length) rows.push('画外音 · ' + offscreen.join(' / '), '')
  let current = -1
  entries.forEach((b, i) => {
    if (b.scene !== current) {
      current = b.scene
      rows.push(
        '## ' + cell(scenes[current].name),
        '',
        '| 镜号 | 开始 | 时长 | 镜头 | 焦距与机位 | 光线 | 动作或对白原文 | 原字幕时间 |',
        '| --- | --- | --- | --- | --- | --- | --- | --- |',
      )
    }
    const s = p.shots[i]
    const reference = !b.gap && b.start != null ? timestamp(b.start) + ' → ' + timestamp(b.end) : '—'
    rows.push(
      '| ' +
        [
          two(i + 1),
          frameTime(b.offset / fps),
          seconds(s.duration) + ' s',
          cell(s.name),
          `${s.lens} mm · ${s.azimuth}° · ${movement(s)}`,
          lights[s.light],
          b.gap ? '（字幕间隔）' : cell(b.text),
          reference,
        ].join(' | ') +
        ' |',
    )
    if (entries[i + 1]?.scene !== b.scene) rows.push('')
  })
  rows.push('## 走位核对', '', '坐标为 X、Z，单位为米。未列出的角色保持原位。', '')
  p.shots.forEach((s, i) => {
    for (const b of s.blocking)
      if (b.x !== b.toX || b.z !== b.toZ || b.yaw !== b.toYaw) {
        const who = p.actors.find((a) => a.id === b.id).name
        rows.push(
          `- ${two(i + 1)} · ${cell(who)} · (${seconds(b.x)}, ${seconds(b.z)}) ${b.yaw}° → (${seconds(b.toX)}, ${seconds(b.toZ)}) ${b.toYaw}°`,
        )
      }
  })
  return rows.join('\n') + '\n'
}

/** Source mode keeps exact milliseconds. Editorial mode follows the cuts, including any silent gaps. */
export function screenplaySrt(plan, source = false) {
  if (source && !plan.srt) throw Error('当前剧本没有原始字幕时间。')
  const cues = []
  for (const b of plan.entries) {
    if (!b.dialogue) continue
    const start = source ? b.start : Math.round((b.offset * 1000) / fps)
    const end = source ? b.end : Math.round(((b.offset + b.frames) * 1000) / fps)
    cues.push(`${cues.length + 1}\n${timestamp(start)} --> ${timestamp(end)}\n${b.text}\n\n`)
  }
  return cues.join('').replace(/\n/g, '\r\n')
}

const studioMarkup = `
<style>
#spStudio {
  --blue:#0a84ff; --edge:#ffffff18; --hint:#b8bac2;
  color-scheme:dark; padding:0; color:#f7f8fa; background:#202125fa;
  border:1px solid #ffffff29; border-radius:18px; box-shadow:0 40px 140px #0009;
  width:min(1360px,95vw); height:min(862px,93dvh); max-width:100vw; max-height:100dvh;
  overflow:hidden; font:13px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei UI",sans-serif;
}
#spStudio[open]{display:flex;flex-direction:column}
#spStudio::backdrop{background:#07080ad9;backdrop-filter:blur(12px)}
#spStudio * {box-sizing:border-box;min-width:0;scrollbar-width:thin;scrollbar-color:#ffffff2e transparent}
#spStudio [hidden]{display:none!important}
#spStudio .spBar,#spStudio .spRow{display:flex;align-items:center;gap:9px}
#spStudio .spBar{padding:16px 21px;border-bottom:1px solid var(--edge);flex:none;gap:16px;background:#ffffff03}
#spStudio h2{font-size:22px;font-weight:650;letter-spacing:.3px;color:white;white-space:nowrap;margin:0}
#spStudio h3{font-size:14px;font-weight:600;color:#fff;white-space:nowrap;margin:0}
#spStudio .spFill{flex:1}
#spStudio .spInfo,#spStudio small{color:var(--hint);font-size:12px;line-height:1.65}
#spStudio button,#spStudio select,#spStudio input,#spStudio textarea{
  color:inherit; font:inherit; margin:0; border:1px solid var(--edge); border-radius:7px;
  padding:6px 9px; background:#1112168f; height:auto; min-height:32px; line-height:1.42;
}
#spStudio select{cursor:pointer;max-width:100%}
#spStudio option{background:#292a2f;color:#fff}
#spStudio button {
  display:inline-flex; align-items:center; justify-content:center; white-space:nowrap;cursor:pointer;
  padding:6px 12px; background:#ffffff0b; font-weight:550; gap:6px;
}
#spStudio button:hover:not(:disabled){color:white;background:#ffffff1e}
#spStudio button:disabled{opacity:.4;cursor:default}
#spStudio button.spAccent{background:var(--blue);color:white;border-color:#ffffff18;font-weight:650}
#spStudio button.spAccent:hover:not(:disabled){background:#258fff}
#spStudio :focus-visible{outline:2px solid #5cb0ff;outline-offset:1px}
#spStudio #spClose{border-radius:50%;width:32px;font-size:21px;padding:0;line-height:1}
#spStudio #spTitle{font-size:15px;flex:1;max-width:355px}
#spStudio #spMain{flex:1;display:grid;grid-template-columns:minmax(258px,28fr) minmax(340px,45fr) minmax(265px,27fr);min-height:0}
#spStudio .spCol{display:flex;flex-direction:column;gap:13px;padding:18px;overflow:auto}
#spStudio #spMiddle{background:#101115aa;border-inline:1px solid var(--edge)}
#spStudio #spText{
  flex:1; width:100%; min-height:170px; padding:16px; background:#121316; color:#e5e7ec;
  resize:none; line-height:1.95;font-size:14px;
}
#spStudio #spCount,#spStudio #spStats{font-variant-numeric:tabular-nums;color:#8ec9ff;white-space:nowrap}
#spStudio #spScene{max-width:100%;flex:1}
#spStudio #spSceneName{width:100%;background:none;border-color:transparent;font-size:15px;font-weight:600;padding-inline:2px}
#spStudio #spSceneName:hover{border-color:var(--edge)}
#spStudio #spRows{overflow:auto;flex:1;min-height:150px;display:flex;flex-direction:column;gap:7px;padding:2px}
#spStudio .spBeat{border:1px solid var(--edge);border-radius:10px;background:#ffffff06;padding:10px 11px;display:grid;grid-template-columns:18px 1fr;gap:11px;align-items:start}
#spStudio .spBeat[data-on=true]{background:#25262a}
#spStudio .spBeat[data-focus=true]{border-color:#419cffb0;background:#0a84ff14}
#spStudio input[type=checkbox]{accent-color:var(--blue);min-height:0;width:16px;height:16px;padding:0;margin-top:7px;cursor:pointer}
#spStudio .spID{font:12px var(--mono,monospace);color:#a6aab2}
#spStudio .spBeat .spName{flex:1;background:transparent;border-color:transparent;font-weight:600;padding:3px;color:#fff;min-height:28px}
#spStudio .spBeat .spName:hover{border-color:var(--edge)}
#spStudio .spLen{font-variant-numeric:tabular-nums;max-width:76px;text-align:right;padding:4px 5px;min-height:27px;font-size:12px}
#spStudio .spBody{display:block;cursor:pointer;width:100%;background:none;border:0;padding:4px 0;text-align:left;white-space:pre-wrap;font-weight:400;line-height:1.65;color:#d6d9e0;overflow-wrap:anywhere;min-height:0}
#spStudio .spBody:hover:not(:disabled){background:none;color:#89c9ff}
#spStudio .spBlue{color:#72bcff}
#spStudio #spMonitor{background:#111216;position:relative;border-radius:9px;overflow:hidden;aspect-ratio:16/9;flex:none;display:grid;place-items:center}
#spStudio #spMonitor canvas{position:absolute;width:100%;height:100%;inset:0;object-fit:contain;display:block}
#spStudio #spMonitor small{padding:10px;text-align:center}
#spStudio .spPair{display:grid;grid-template-columns:1fr 1fr;gap:8px}
#spStudio .spField{display:flex;flex-direction:column;gap:5px;color:var(--hint);font-size:12px}
#spStudio .spField select{font-size:13px;color:#fff}
#spStudio #spCast{display:grid;gap:8px}
#spStudio .spActor{display:grid;grid-template-columns:minmax(55px,1fr) minmax(118px,62%);align-items:center;gap:9px}
#spStudio .spActor span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
#spStudio #spFoot{border-bottom:none;border-top:1px solid var(--edge);gap:10px;flex-wrap:wrap}
#spStudio #spStatus{flex:1;line-height:1.55;overflow-wrap:anywhere}
#spStudio #spStatus[data-error=true]{color:#ffb080}
#spStudio #spApply{padding:9px 20px}
#spStudio #spTabs{display:none}
#spStudio .spTiny{padding:3px 8px;min-height:27px;font-size:12px}
#spStudio #spView button[aria-pressed=true],#spStudio #spTabs button[aria-pressed=true]{background:#0a84ff2b;color:#85c5ff;border-color:#0a84ff66}
@media(max-width:1080px){
 #spStudio .spCol{padding:12px;gap:10px}
 #spStudio .spBar{padding:13px;gap:10px}
 #spStudio #spFoot #spStatus{flex-basis:100%;order:2}
 #spStudio #spFoot #spApply{margin-left:auto}
}
@media(max-width:922px){
 #spStudio{width:100vw;height:100dvh;border-radius:0}
 #spStudio #spMain{display:flex}
 #spStudio #spTabs{display:flex;padding:9px 12px;gap:6px;border-bottom:1px solid var(--edge)}
 #spStudio #spTabs button{flex:1}
 #spStudio .spCol{display:none;flex:1;padding:15px}
 #spStudio .spCol[data-current=true]{display:flex}
 #spStudio #spMonitor{max-height:30dvh}
 #spStudio .spBar{gap:8px}
 #spStudio .spHideSmall{display:none}
 #spStudio h2{font-size:18px}
 #spStudio #spFoot{gap:6px}
 #spStudio #spFoot button{padding:7px;font-size:12px}
 #spStudio #spFoot #spApply{padding:8px 12px}
 #spStudio #spFoot #spStatus{max-height:10dvh;overflow:auto}
 #spStudio #spRows,#spStudio #spText{min-height:170px}
}
@media(max-height:480px){#spStudio .spBar{padding:6px 12px}#spStudio #spTabs{padding-block:3px}}
</style>
<div class="spBar">
  <h2 id="spHeading">剧本工作室</h2><input id="spTitle" maxlength="40" placeholder="工程片名" aria-label="工程片名">
  <div class="spFill spHideSmall"></div><span id="spStats" class="spHideSmall"></span>
  <button id="spClose" aria-label="关闭剧本工作室" title="关闭">×</button>
</div>
<div id="spTabs"><button data-tab="spInput">原文</button><button data-tab="spMiddle">分场选段</button><button data-tab="spSettings">镜头与演员</button></div>
<div id="spMain">
  <div class="spCol" id="spInput">
    <div class="spRow"><h3>原文</h3><div class="spFill"></div><button id="spExample" class="spTiny">末班电车</button><button id="spOrbital" class="spTiny">提前十秒</button><button id="spImport" class="spTiny">导入文件</button></div>
    <input type="file" id="spFile" accept=".txt,.md,.srt" hidden>
    <textarea id="spText" aria-label="剧本原文" spellcheck="false" placeholder="粘贴剧本，每行一段动作或对白。"></textarea>
    <small>每行一段。用 ## 标记场次，用“角色名：原话”标记对白，行首 [3秒] 指定时长。支持 UTF-8 编码的 TXT、MD、SRT，文件不超过 1 MiB。</small>
    <div class="spRow"><button id="spSave">保存原文</button><button id="spParse" class="spAccent spFill">解析剧本</button></div>
  </div>
  <div class="spCol" id="spMiddle">
    <div class="spRow"><h3>分场选段</h3><div class="spFill"></div><span id="spCount"></span><button id="spOnly" class="spTiny">只选本组</button><button id="spNone" class="spTiny">清空选择</button></div>
    <div class="spRow">
      <select id="spScene" aria-label="选择场次"></select>
      <button id="spPrev" class="spTiny" aria-label="上一组">上一组</button><button id="spNext" class="spTiny" aria-label="下一组">下一组</button>
    </div>
    <input id="spSceneName" aria-label="场次名" title="编辑场次名，写入拍摄清单">
    <div id="spRows"></div>
    <small id="spGuide">勾选跨场段落，按原文顺序生成。单击正文预览，镜头名和秒数可以直接编辑。</small>
  </div>
  <div class="spCol" id="spSettings">
    <div class="spRow" id="spView"><h3>镜头预览</h3><div class="spFill"></div><button class="spTiny" id="spIn" aria-pressed="true">首帧</button><button class="spTiny" id="spOut" aria-pressed="false">末帧</button></div>
    <div id="spMonitor"></div>
    <small id="spCaption"></small>
    <label class="spField">镜头策略
      <select id="spStrategy"><option value="coverage">对白正反打</option><option value="intimate">情绪近景</option><option value="master">固定全景</option></select>
    </label>
    <div class="spPair">
      <label class="spField">场景<select id="spSet"></select></label>
      <label class="spField">画幅<select id="spAspect"><option>16:9</option><option>9:16</option><option>2.39:1</option><option>1:1</option></select></label>
    </div>
    <label class="spField" id="spTiming">字幕节奏<select id="spTimingMode"><option value="gaps">保留间隔 · 首条归零</option><option value="trim">仅对白 · 逐条连排</option></select></label>
    <h3>角色绑定</h3><div id="spCast"></div>
    <small>使用现有演员的模型和身高，或选内置角色。最多 4 人出镜，其他角色可用画外音。自动走位只处理基础移动与转身。</small>
  </div>
</div>
<div id="spFoot" class="spBar">
  <div class="spInfo" id="spStatus" role="status" aria-live="polite"></div>
  <button id="spMD">拍摄清单</button><button id="spSourceSRT" hidden>原时码 SRT</button><button id="spSRT">剪辑 SRT</button>
  <button id="spApply" class="spAccent">生成 3D 分镜</button>
</div>`

function node(tag, text, className) {
  const el = document.createElement(tag)
  if (text !== undefined) el.textContent = text
  if (className) el.className = className
  return el
}

export function setupScreenplay({ get, pause, apply, close, notify }) {
  let dialog
  return () => {
    pause()
    if (!dialog) dialog = makeScreenplay({ get, apply, close, notify })
    dialog()
  }
}

function makeScreenplay({ get, apply, close, notify }) {
  const dialog = node('dialog')
  dialog.id = 'spStudio'
  dialog.setAttribute('aria-labelledby', 'spHeading')
  dialog.innerHTML = studioMarkup
  document.body.append(dialog)
  const $ = (id) => dialog.querySelector('#sp' + id)
  const source = $('Text')
  for (const [id, name] of Object.entries(venues)) $('Set').add(new Option(name, id))
  const bindings = new Map(),
    durations = new Map(),
    names = new Map()
  let script,
    base,
    selection,
    plan,
    page,
    pages,
    active,
    timer,
    lastFrame = false,
    dirty = true
  let importing = 0

  function status(message, error = false) {
    $('Status').textContent = message
    $('Status').dataset.error = String(error)
  }
  function tab(id) {
    for (const col of dialog.querySelectorAll('.spCol')) col.dataset.current = String(col.id === id)
    for (const button of dialog.querySelectorAll('[data-tab]'))
      button.setAttribute('aria-pressed', String(button.dataset.tab === id))
  }
  const keepGaps = () => script?.srt && $('TimingMode').value === 'gaps'
  function availableActors(project) {
    const { stage } = get()
    return (project.actors || []).filter((a) => models.includes(a.asset) || stage?.hasAsset?.(a.asset))
  }
  function showCast() {
    const { assignments } = casting(script, selection, base, bindings)
    const container = $('Cast')
    container.replaceChildren()
    for (const [role, choice] of assignments) {
      const row = node('label', undefined, 'spActor')
      const label = node('span', role)
      label.title = role
      const select = node('select')
      select.setAttribute('aria-label', '绑定演员 · ' + role)
      for (const a of base.actors) select.add(new Option('现有 · ' + a.name, 'id:' + a.id))
      select.add(new Option('内置 · 领航员', 'model:explorer'))
      select.add(new Option('内置 · 搭档', 'model:partner'))
      select.add(new Option('仅画外音', 'voice'))
      select.value = choice
      select.onchange = () => {
        bindings.set(role, select.value)
        refresh()
      }
      row.append(label, select)
      container.append(row)
    }
    if (!assignments.size) container.append(node('small', '没有带姓名的对白，将沿用首位可见演员或内置主角。'))
  }
  function monitorText(value) {
    $('Monitor').replaceChildren(node('small', value))
  }
  function renderFrame() {
    clearTimeout(timer)
    const i = plan?.entries.findIndex((b) => b.index === active && !b.gap) ?? -1
    if (i < 0) {
      $('Caption').textContent = ''
      monitorText('选择段落后显示预览')
      return
    }
    const { project, entries } = plan
    const shot = project.shots[i]
    $('Caption').textContent =
      `${two(i + 1)}  ·  ${shot.lens} mm  ·  ${movement(shot)}  ·  ${shot.azimuth}°  ·  ${lights[shot.light]}`
    if (getComputedStyle($('Settings')).display === 'none') return
    timer = setTimeout(() => {
      if (!dialog.open || project !== plan?.project) return
      const { stage, project: original } = get()
      if (!stage?.snapshot) return monitorText('WebGL 暂不可用，仍可生成工程和清单。')
      try {
        const n = lastFrame ? entries[i].frames - 1 : 0
        stage.setProject(project)
        const frame = stage.snapshot(
          shot,
          n / entries[i].frames,
          project.aspect,
          (entries[i].offset + n) / fps,
          620,
        )
        frame.setAttribute('aria-label', shot.name + (lastFrame ? '末帧' : '首帧'))
        $('Monitor').replaceChildren(frame)
      } catch {
        monitorText('此镜无法预览，请检查演员模型。')
      } finally {
        stage.setProject(original)
      }
    }, 100)
  }
  function enable() {
    $('Apply').disabled = $('MD').disabled = !plan
    $('SRT').disabled = !plan?.entries.some((b) => b.dialogue)
    $('SourceSRT').hidden = !script?.srt
    $('SourceSRT').disabled = !plan
  }
  function refresh(rebuildCast = true) {
    plan = null
    $('Stats').textContent = ''
    if (dirty) status('原文已修改，请重新解析后再生成。')
    else {
      $('Count').textContent = `已选 ${selection.size} / ${limit}`
      if (rebuildCast) showCast()
      try {
        plan = planScreenplay(script, base, {
          title: $('Title').value,
          selection,
          strategy: $('Strategy').value,
          aspect: $('Aspect').value,
          set: $('Set').value,
          keepGaps: keepGaps(),
          bindings,
          durations,
          names,
        })
        const info = `${plan.project.shots.length} 镜 · ${seconds(total(plan.project))} 秒`
        const partial = selection.size < script.beats.length
        $('Stats').textContent = info + ' · 24 fps'
        status(
          `${info}。${partial ? '仅生成勾选的 ' + selection.size + '/' + script.beats.length + ' 段。' : ''}将替换当前工程，可撤销。`,
        )
      } catch (err) {
        status(err.message, true)
      }
      if (!selection.has(active)) active = selection.values().next().value
      for (const row of $('Rows').children) {
        const index = +row.dataset.index
        row.dataset.focus = String(index === active)
        row.dataset.on = String(selection.has(index))
        row.querySelector('input[type=checkbox]').checked = selection.has(index)
        const name = row.querySelector('.spName')
        const i = plan?.entries.findIndex((b) => b.index === index && !b.gap) ?? -1
        if (name !== document.activeElement)
          name.value = names.get(index) || (i >= 0 ? plan.project.shots[i].name : '')
      }
    }
    enable()
    renderFrame()
  }

  function showPage() {
    const p = pages[page]
    $('Scene').value = String(page)
    $('Prev').disabled = page === 0
    $('Next').disabled = page + 1 === pages.length
    $('SceneName').value = script.scenes[p.scene].name
    $('Rows').replaceChildren()
    $('Rows').scrollTop = 0
    for (const i of p.ids) {
      const beat = script.beats[i]
      const row = node('div', undefined, 'spBeat')
      row.dataset.index = i
      const check = node('input')
      check.type = 'checkbox'
      check.setAttribute('aria-label', '选择第 ' + (i + 1) + ' 段')
      check.onchange = () => {
        if (check.checked) {
          if (selection.size >= limit) {
            check.checked = false
            return status('已选满 12 段，请先取消一段或点击“只选本组”。', true)
          }
          selection.add(i)
          active = i
        } else selection.delete(i)
        refresh()
      }
      const body = node('div'),
        tools = node('div', undefined, 'spRow')
      const name = node('input', undefined, 'spName')
      name.maxLength = 30
      name.setAttribute('aria-label', '第 ' + (i + 1) + ' 段镜头名')
      name.placeholder = beat.role || (beat.dialogue ? '字幕' : '动作')
      name.oninput = () => {
        if (name.value.trim()) names.set(i, name.value)
        else names.delete(i)
        refresh(false)
      }
      const len = node('input', undefined, 'spLen')
      len.type = 'number'
      len.setAttribute('aria-label', '第 ' + (i + 1) + ' 段时长，秒')
      len.min = '0.041'
      len.max = '15'
      len.step = 'any'
      len.disabled = keepGaps()
      len.title = keepGaps() ? '保留字幕间隔时，时长按原时间确定。' : '时长按 24 fps 取整'
      const sync = () => {
        len.value = seconds((durations.get(i) ?? beat.frames) / fps)
      }
      sync()
      len.onchange = () => {
        if (!len.value || +len.value < 0.041 || +len.value > 15) {
          sync()
          return status('请填写 0.042 到 15 秒，已恢复之前的值。', true)
        }
        durations.set(i, frames(+len.value))
        sync()
        refresh(false)
      }
      tools.append(node('span', two(i + 1), 'spID'), name, len, node('small', '秒'))
      const line = node('button', beat.text, 'spBody')
      line.title = '预览本段'
      line.onclick = () => {
        if (!selection.has(i)) check.click()
        if (!selection.has(i)) return
        active = i
        tab('spSettings')
        refresh(false)
      }
      body.append(tools, line)
      if (script.srt) body.append(node('small', timestamp(beat.start) + ' → ' + timestamp(beat.end)))
      row.append(check, body)
      $('Rows').append(row)
    }
    const first = p.ids.find((i) => selection.has(i))
    if (first !== undefined) active = first
    refresh()
  }
  function parse(format = 'auto', filename = '', example = false) {
    try {
      script = parseScreenplay(source.value, format)
      names.clear()
      bindings.clear()
      durations.clear()
      dirty = false
      $('Middle').inert = $('Settings').inert = false
      $('Title').value = short(singleLine(script.title || filename || base.title), 40)
      $('Scene').replaceChildren()
      $('Timing').hidden = !script.srt
      $('TimingMode').value = 'gaps'
      $('Guide').textContent = script.srt
        ? '原时码 SRT 保留时间和换行。工程按 24 fps 取整，多行合并显示。切换“仅对白”可改时长。'
        : '对白按字数估时，动作默认 3 秒。勾选可跨场，按原文顺序生成。点击正文预览，镜头名和秒数可编辑。'
      if (example) $('Set').value = example
      pages = []
      script.scenes.forEach((scene, index) => {
        for (let start = scene.first; start < scene.first + scene.count; start += limit) {
          const length = Math.min(limit, scene.first + scene.count - start)
          pages.push({ scene: index, ids: Array.from({ length }, (_, i) => start + i) })
        }
      })
      for (const [index, { scene, ids }] of pages.entries()) {
        const title = `${two(scene + 1)}  ·  ${short(script.scenes[scene].name, 32)}  /  ${ids[0] + 1}–${ids.at(-1) + 1}`
        $('Scene').add(new Option(title, String(index)))
      }
      selection = new Set(script.beats.slice(0, limit).map((b) => b.index))
      page = 0
      tab('spMiddle')
      showPage()
    } catch (err) {
      dirty = true
      plan = null
      enable()
      $('Middle').inert = $('Settings').inert = true
      tab('spInput')
      status(err.message, true)
    }
  }
  for (const button of dialog.querySelectorAll('[data-tab]'))
    button.onclick = () => {
      if (dirty && button.dataset.tab !== 'spInput') return status('请先解析当前原文。', true)
      tab(button.dataset.tab)
      renderFrame()
    }
  source.oninput = () => {
    importing++
    dirty = true
    $('Middle').inert = $('Settings').inert = true
    refresh(false)
  }
  $('Example').onclick = () => {
    importing++
    source.value = exampleScreenplay
    parse('auto', '', 'city')
  }
  $('Orbital').onclick = () => {
    importing++
    source.value = orbitalScript
    parse('auto', '', 'orbital')
  }
  $('Parse').onclick = () => parse()
  $('Import').onclick = () => $('File').click()
  $('File').onchange = async () => {
    const file = $('File').files?.[0]
    $('File').value = ''
    if (!file) return
    const current = ++importing
    try {
      if (!/\.(txt|md|srt)$/i.test(file.name)) throw Error('仅支持 TXT、MD、SRT。')
      if (file.size > maxBytes) throw Error('文件超过 1 MiB，请按场次拆分。')
      const data = await file.arrayBuffer()
      if (current !== importing || !dialog.open) return
      source.value = new TextDecoder('utf-8', { fatal: true }).decode(data)
      parse(/\.srt$/i.test(file.name) ? 'srt' : 'auto', file.name.replace(/\.[^.]*$/, ''))
    } catch (err) {
      status(err instanceof TypeError ? '文件编码错误，请另存为 UTF-8 后导入。' : err.message, true)
    }
  }
  $('Title').oninput = () => refresh(false)
  $('Scene').onchange = () => {
    page = +$('Scene').value
    showPage()
  }
  $('SceneName').oninput = () => {
    const p = pages[page]
    const text = $('SceneName').value.trim() || '第 ' + (p.scene + 1) + ' 场'
    script.scenes[p.scene].name = text
    for (const [i, group] of pages.entries())
      if (group.scene === p.scene)
        $('Scene').options[i].text =
          `${two(p.scene + 1)} · ${short(text, 32)} / ${group.ids[0] + 1}–${group.ids.at(-1) + 1}`
    refresh(false)
  }
  $('Prev').onclick = () => {
    page--
    showPage()
  }
  $('Next').onclick = () => {
    page++
    showPage()
  }
  $('Only').onclick = () => {
    selection = new Set(pages[page].ids)
    active = pages[page].ids[0]
    refresh()
  }
  $('None').onclick = () => {
    selection.clear()
    refresh()
  }
  $('TimingMode').onchange = showPage
  for (const key of ['Strategy', 'Set', 'Aspect']) $(key).onchange = () => refresh(false)
  for (const key of ['In', 'Out'])
    $(key).onclick = () => {
      lastFrame = key === 'Out'
      $('In').setAttribute('aria-pressed', String(!lastFrame))
      $('Out').setAttribute('aria-pressed', String(lastFrame))
      renderFrame()
    }
  function download(text, type, suffix) {
    save(new Blob([text], { type: type + ';charset=utf-8' }), ($('Title').value.trim() || '剧本') + suffix)
  }
  $('Save').onclick = () => download(source.value, 'text/plain', '-原文.txt')
  $('MD').onclick = () => download(screenplayMarkdown(plan), 'text/markdown', '-拍摄清单.md')
  $('SourceSRT').onclick = () => download(screenplaySrt(plan, true), 'application/x-subrip', '-原时码.srt')
  $('SRT').onclick = () => download(screenplaySrt(plan), 'application/x-subrip', '-剪辑.srt')
  $('Apply').onclick = () => {
    if (!plan || dirty) return
    try {
      apply(plan.project)
      dialog.close()
      notify?.(`已生成 ${plan.project.shots.length} 镜 · 可撤销`)
    } catch (err) {
      status(err.message, true)
    }
  }
  $('Close').onclick = () => dialog.close()
  dialog.onclose = () => {
    importing++
    clearTimeout(timer)
    $('Monitor').replaceChildren()
    close?.()
  }
  return () => {
    if (dialog.open) return
    const { project } = get()
    base = { ...project, actors: availableActors(project) }
    for (const [role, id] of bindings)
      if (id.startsWith('id:') && !base.actors.some((a) => 'id:' + a.id === id)) bindings.delete(role)
    dialog.showModal()
    if (!script && !source.value) {
      $('Aspect').value = project.aspect
      $('Example').click()
    } else {
      tab(dirty ? 'spInput' : 'spMiddle')
      refresh()
    }
    $('Close').focus()
  }
}
