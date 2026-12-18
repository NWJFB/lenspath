import {locationText,lookName} from './film.js'
import { seconds, detachBlocking, localKeys, actor, mark, limit, parseProject } from './model.js'
// Two small, supervised nearest-neighbour models. The labelled examples are
// original training data and ship with the planner, so inference also works offline.
const stem = (word) => word.replace(/^([a-z]{3,}?)(ing|ed|es|s)$/, '$1').replace(/e$/, '')
const stop = new Set(
  'a an the to of at on in out from and or as for with by it off is up down over toward into camera shot frame view astronaut subject image hero left right back move around'
    .split(' ')
    .map(stem),
)
const context = new Set(
  '机位 镜头 人物 宇航员 宇航 航员 画面 环形 头盔 面罩 运动 移动 以上 侧拍 头到 运镜'.split(' '),
)

function features(text) {
  const result = new Set()
  for (const run of text.match(/[\p{Script=Han}]+|[a-z]+(?:[ -][a-z]+)*/gu) ?? []) {
    if (/[a-z]/.test(run)) {
      // Match e.g. "sliding" to "slide". Direction words matter in pairs:
      // "dolly in" and "dolly out" are different commands.
      const words = run.split(/[ -]/).map(stem)
      for (const [i, word] of words.entries()) {
        if (word.length > 1 && !stop.has(word)) result.add(word)
        if (i > 0) result.add(words[i - 1] + ' ' + word)
      }
    } else {
      // Character n-grams do not require a Chinese word segmentation dictionary.
      for (let n = 2; n <= 4; n++) {
        for (let i = 0; i <= run.length - n; i++) {
          const term = run.slice(i, i + n)
          if (!context.has(term)) result.add(term)
        }
      }
    }
  }
  return result
}

function train(examples) {
  const documents = []
  const frequencies = new Map()
  for (const [label, phrases] of Object.entries(examples)) {
    for (const phrase of phrases.split('|')) {
      const terms = features(phrase)
      documents.push({ label, terms })
      for (const term of terms) frequencies.set(term, (frequencies.get(term) ?? 0) + 1)
    }
  }

  // Binary term frequency, smoothed inverse document frequency. A dot
  // product needs the squared IDF because both vectors use the same weights.
  const weights = new Map()
  for (const [term, count] of frequencies) {
    weights.set(term, (1 + Math.log((1 + documents.length) / (1 + count))) ** 2)
  }
  const norm = (terms) => Math.sqrt([...terms].reduce((sum, t) => sum + (weights.get(t) ?? 0), 0))
  for (const doc of documents) doc.norm = norm(doc.terms)

  return (query) => {
    const length = norm(query)
    if (!length) return null
    const scores = new Map()
    for (const { label, terms, norm } of documents) {
      let dot = 0
      for (const t of terms) if (query.has(t)) dot += weights.get(t)
      const score = dot / (length * norm)
      if (score > (scores.get(label) ?? 0)) scores.set(label, score)
    }
    const [best, second] = [...scores].sort((a, b) => b[1] - a[1])
    // Decline weak or tied matches rather than choosing by training order.
    if (!best || best[1] < 0.34 || best[1] - (second?.[1] ?? 0) < 0.02) return null
    return best[0]
  }
}

const predictMove = train({
  still:
    '定格|不动|静止|固定|静态|静帧|锁定机位|停住|锁死|保持原位|locked off|hold still|fixed camera|stationary|static|freeze frame|tripod',
  push: '推进|推近|推镜|慢推|缓推|推入|快推|推向|前推|推到|靠近|拉近|前移|向前走|往前走|向前移动|逼近|接近|走近|由远及近|从远到近|dolly in|push in|push forward|move closer|move in|approach|creep toward|zoom in|track in|advance|move forward|go closer',
  pull: '拉远|拉开|拉出|拉镜|慢拉|缓拉|后拉|后退|后移|撤离|远离|退后|倒退|退远|由近及远|从近到远|dolly out|pull back|pull away|move away|move back|move out|retreat|back up|zoom out|track out|recede|move backward',
  orbit:
    '环绕|环拍|围绕|环行|绕拍|绕行|绕着|绕宇航员|绕人物|环视|绕一圈|转一圈|绕半圈|绕过|环形运镜|弧线运镜|弧形移动|环运镜|orbit|circle around|arc around|sweep around|rotate around|move around',
  track:
    '横移|横向移动|平移|侧移|横向跟拍|横向滑动|横向运动|左右移动|左向右|向右平移|向左平移|横跟|横摇|横向平滑|滑轨侧拍|slide sideways|truck right|track right|track left|tracking shot|track|lateral move|pan across|move horizontally|sideways|left to right|strafe',
  rise: '升高|抬升|升起|升降|上升|升镜|摇臂升|摇臂上|向上移动|往上走|上移|升空|拔高|升至|拉高|腾空|crane up|boom up|rise|lift up|move upward|ascend|elevate|pedestal up',
})

const predictSize = train({
  wide: '远景|大远景|超远景|大全景|远眺|建立镜头|环境全貌|交代环境|环境镜头|大场面|宽景|广角|wide shot|long shot|establishing shot|panorama|vista|ultrawide',
  full: '全身|全景|全身入画|人物全貌|从头到脚|脚到头|全身像|full body|full length|full shot|head to toe|whole body|entire figure',
  medium:
    '中景|半身|腰部以上|腰部入画|腰以上|半身像|上半身|中全景|medium shot|mid shot|waist up|waist level|half body',
  portrait:
    '近景|中近景|肩部以上|胸像|头肩|胸部以上|胸前以上|portrait|medium close up|medium closeup|bust shot|head and shoulders|chest up',
  close:
    '特写|大特写|面部细节|头盔占满|面罩占满|细节镜头|close up|closeup|extreme close up|detail shot|fill the frame',
})

// [display label, nominal focal length in mm, vertical field at the target
// in metres for a 36 × 20.25 mm gate, target height in metres]
const sizes = {
  wide: ['远景', 35, 4.98, 1.35],
  full: ['全景', 40, 3.05, 1.05],
  medium: ['中景', 50, 1.64, 1.25],
  portrait: ['近景', 65, 1.05, 1.5],
  close: ['特写', 85, 0.72, 1.7],
}

const moves = {
  still: ['定格', '机位锁定，保持构图'],
  push: ['推进', '沿视线平稳推进，结束时与主体的距离为起始的 68%'],
  pull: ['拉远', '沿视线后拉，结束时与主体的距离为起始的 145%'],
  orbit: ['环绕', '围绕宇航员沿水平圆弧转过 65°，视线跟随主体'],
  track: ['横移', '摄影机从左向右横移约 22% 画宽，保持朝向'],
  rise: ['升高', '摄影机垂直升高约起始距离的 22%，持续对准主体'],
}

const lights = {
  dusk: '黄昏的暖橙斜阳，岩壁背光面泛冷色',
  day: '白昼的清透天光，青蓝天空衬出砂岩的层理',
  night: '深蓝夜色，冷月光勾出头盔与岩脊的边缘',
}

const clamp = (v, min, max) => Math.min(max, Math.max(min, v))

function chineseNumber(value) {
  const digit = (char) => '零一二三四五六七八九'.indexOf(char)
  let total = 0
  let unit = 0
  for (const char of value.replaceAll('两', '二')) {
    if (char === '十' || char === '百') {
      total += (unit || 1) * (char === '百' ? 100 : 10)
      unit = 0
    } else unit = unit * 10 + digit(char)
  }
  return String(total + unit)
}

const words =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen'.split(' ')
function splitShots(text, count = 8) {
  // Decimal points belong to their numbers. Avoid making a separate shot
  // out of a list marker, a transition word or punctuation on an empty line.
  return text
    .slice(0, 4096)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\b[a-z]+(?=\s+seconds?\b)/g, (word) =>
      words.includes(word) ? String(words.indexOf(word)) : word,
    )
    .replace(/[零一二两三四五六七八九十百]{1,5}(?=\s*(?:秒|毫米|mm\b))/g, chineseNumber)
    .replace(/(?:镜头|shot)\s*[一二三四五六七八\d]{1,2}\s*[:、.)](?!\d)/g, ';')
    .replace(/(?:^|[\n;])\s*\d{1,2}[.)、](?!\d)/g, ';')
    .split(
      /(?:[;。!?\n]|\.(?!\d)|→|->|紧?接着|接下来|然后|随后|最后|切到|切至|再切|,\s*再|\b(?:then|next|finally|cut to|followed by)\b)+/u,
    )
    .filter((part) => /[\p{Script=Han}a-z\d]/u.test(part))
    .slice(0, count)
}

function illumination(text, previous) {
  if (/夜|月光|星空|深蓝|\b(?:night|nighttime|midnight|moonlight|moonlit|dark)\b/.test(text)) return 'night'
  if (
    /黄昏|日落|暮|夕阳|落日|晚霞|傍晚|日出|清晨|黎明|晨曦|\b(?:sunset|sunrise|twilight|dusk|dawn|golden hour)\b/.test(
      text,
    )
  )
    return 'dusk'
  if (
    /白天|白昼|日间|日光|晴天|正午|中午|午后|上午|下午|白日|\b(?:day|daytime|daylight|sunny|noon|midday|morning|afternoon)\b/.test(
      text,
    )
  )
    return 'day'
  return previous
}

function bearing(text) {
  const value = text.match(/(?:方位角?|azimuth|yaw)\s*[:=]?\s*([+-]?\d+(?:\.\d+)?)/)
  if (value) return clamp(Math.round(Number(value[1])), -180, 180)
  const side = /左|\bleft\b/.test(text) ? -1 : 1
  if (/侧前|斜前|前侧|前方斜|[左右]前|front[ -](?:left|right)/.test(text)) return side * 135
  if (/侧后|斜后|后侧|后方斜|[左右]后|rear[ -](?:left|right)/.test(text)) return side * 45
  if (
    /正面|前方|迎面|面对镜头|面向镜头|\b(?:front|frontal|face[ -]on|head[ -]on|facing the camera)\b/.test(
      text,
    )
  )
    return 180
  if (/侧面|侧身|侧拍|侧脸|[左右]侧|\b(?:side|profile)\b/.test(text)) return side * 90
  return 0
}

function elevation(text) {
  const value = text.match(/(?:仰角|俯角|高度角|elevation)\s*[:=]?\s*([+-]?\d+(?:\.\d+)?)/)
  if (value) {
    const degrees = Math.round(Number(value[1]))
    return clamp(value[0].startsWith('仰角') ? -Math.abs(degrees) : degrees, -10, 65)
  }
  if (/鸟瞰|顶拍|航拍|垂直俯|overhead|bird.s eye|top[ -]down|aerial/.test(text)) return 55
  if (/俯拍|俯视|俯瞰|高机位|高角度|high[ -]angle|from above/.test(text)) return 24
  if (/仰拍|仰视|贴地|低机位|低角度|low[ -]angle|from below/.test(text)) return -8
  return 0
}

function cameraInstructions(text) {
  // Suppress a few common actor/sky actions that share camera verbs.
  const camera = text
    .replace(/(?:宇航员|人物|主角)(?:站在原地|保持|站着)?(?:不动|静止|向前走)/g, ' ')
    .replace(/(?:太阳|月亮|行星)(?:缓缓|慢慢)?升起/g, ' ')
  // Ignore simple negated clauses, preserving the requested correction.
  return camera.replace(
    /(?:不要|不需要|避免|无需|别用|别再|禁止|[不别](?=推|拉|环绕|横移|移动|后退|升高|定格|固定)|\b(?:do not|don['’]t|avoid|without|no|never)\b).*?(?=[,、]|改为|改用|改成|而是|只要|换成|\b(?:instead|but|rather)\b|$)/g,
    ' ',
  )
}

/** Compile one to eight shot descriptions. Each shot has one camera motion. */
export function planShots(text) {
  const parts = splitShots(typeof text === 'string' ? text : '')
  let light = 'dusk'
  return (parts.length ? parts : ['']).map((part) => {
    const positive = cameraInstructions(part)
    light = illumination(positive, light)
    const terms = features(positive)
    const motion = predictMove(terms) ?? 'still'
    const mm =
      positive.match(/(\d+(?:\.\d+)?)\s*(?:毫米|mm\b)/) ??
      positive.match(/(?:焦距|lens)\s*[:=]?\s*(\d+(?:\.\d+)?)/)
    const seconds = positive.match(/(\d+(?:\.\d+)?)\s*(?:秒|s(?:ec(?:ond)?s?)?\b)/)
    const hint = /长焦|telephoto/.test(positive) ? 85 : /广角|wide[ -]angle/.test(positive) ? 24 : 0
    const focal = mm ? clamp(Math.round(Number(mm[1])), 18, 120) : hint
    const scale =
      predictSize(terms) ??
      (focal >= 65 ? 'portrait' : focal >= 48 ? 'medium' : motion === 'orbit' ? 'full' : 'wide')
    const [label, defaultLens, span, targetY] = sizes[scale]
    const lens = focal || defaultLens
    const distance = clamp(Math.round(((span * lens) / 20.25) * 10) / 10, 1.5, 24)
    const pace = /缓慢|慢慢|缓缓|[慢缓][推拉]|slow/.test(positive)
      ? 6
      : /快速|迅速|快推|fast|quick/.test(positive)
        ? 2
        : 4
    const duration = seconds ? clamp(Math.round(Number(seconds[1])), 1, 15) : pace
    return {
      name: label + moves[motion][0],
      motion,
      lens,
      duration,
      light,
      azimuth: bearing(positive),
      elevation: elevation(positive),
      distance,
      targetY,
    }
  })
}

/** Render the current values, including edits made after planning. */
export function shotPrompt(shot, aspect = '16:9', project) {
  if (project?.version === 2) return studioPrompt(shot, project)
  const { lens, duration, motion, light, azimuth, elevation, distance, targetY } = shot
  const angle = Math.abs(azimuth)
  const side = azimuth < 0 ? '左' : '右'
  const view =
    angle === 0
      ? '正后方'
      : angle === 180
        ? '正前方'
        : angle === 90
          ? side + '侧'
          : angle < 90
            ? side + '后方'
            : side + '前方'
  const tilt = elevation > 0 ? '俯拍' : elevation < 0 ? '仰拍' : '平视'
  const ease = motion === 'still' ? '' : '，平缓起步，逐渐停稳'
  return [
    '@图1 用本镜首帧锁定宇航员造型、峡谷环境、光向与起始构图。',
    '',
    `${aspect} 画幅，${duration} 秒，${lens}mm 定焦，单镜头。${lights[light]}。`,
    `起始机位在人物${view}（从背后计 ${azimuth}°），距离 ${distance} 米，${tilt}${elevation ? ' ' + Math.abs(elevation) + '°' : ''}，对准离地 ${targetY} 米处。`,
    `${moves[motion][1]}${ease}。宇航员面朝环形遗迹站定，红色飘带随风摆动。服装细节、人物朝向和地貌保持一致，全程不切镜。`,
  ].join('\n')
}

const brief = (n) => Number(n.toFixed(2))
function studioPrompt(s, p) {
  if (s.trim) {
    s = structuredClone(s)
    detachBlocking(s, p.actors)
    for (const b of s.blocking ?? [])
      for (const k of ['x', 'z', 'yaw', 'toX', 'toZ', 'toYaw']) b[k] = brief(b[k])
  }
  const cast = p.actors.filter((a) => a.visible)
  const set = locationText[p.set]
  const view = (k) =>
    brief(k.lens) +
    'mm，距目标 ' +
    brief(k.distance) +
    ' 米，方位 ' +
    brief(k.azimuth) +
    '°，俯角 ' +
    brief(k.elevation) +
    '°，目标高 ' +
    brief(k.targetY) +
    ' 米'
  const focus = cast.find((a) => a.id === s.focus)
  const path = s.keys
    ? localKeys(s)
        .map((k) => brief(s.duration * k.t) + ' 秒 · ' + view(k))
        .join('。平滑过渡至 ')
    : view(s) + '。' + moves[s.motion][1].replace('宇航员', '主体')
  const actors = cast.map((a) => {
    const b = s.blocking?.find((b) => b.id === a.id) ?? a
    const move = b.toX != null && (b.toX !== b.x || b.toZ !== b.z || b.toYaw !== b.yaw)
    return (
      a.name +
      ' 从 (' +
      b.x +
      ', ' +
      b.z +
      ') 朝向 ' +
      b.yaw +
      '°，' +
      (move ? '移动至 (' + b.toX + ', ' + b.toZ + ') 朝向 ' + b.toYaw + '°' : '原地停留') +
      '。'
    )
  })
  return [
    '@图1 锁定本镜首帧构图、人物造型与光线。',
    '@图2 对齐本镜末帧位置、视线与构图。',
    '',
    p.aspect +
      ' 画幅，' +
      seconds(s.duration) +
      ' 秒，24 fps。' +
      set +
      '。' +
      { night: '深蓝夜色', day: '白昼', dusk: '黄昏' }[s.light] +
      '。',
    ...cast.filter(a=>a.continuity).map(a=>a.name+' 的造型与道具保持 '+a.continuity+'。'),
    ...(p.styleNote?['全片风格采用 '+p.styleNote+'。']:[]),
    ...(s.grade?['色调为'+lookName(s.grade)+'。'+(s.grade.blur?'焦平面清晰，前后景平滑虚化。':'')]:[]),
    ...(s.action?['动作安排为 '+s.action+'。']:[]),
    '摄影机以世界 +Z 为 0°，向 +X 为正。' +
      (focus ? '跟随 ' + focus.name + '。' : '围绕场景中心。') +
      path +
      '。',
    '走位以米计 (X, Z)，面向 −Z 为 0°，向 −X 为正。' + actors.join(''),
    s.line ? '台词原文「' + s.line + '」。' : '',
    '保持造型和场景连续，单镜到底。',
  ].join('\n')
}

export function planDialogue(text, project) {
  const rows = text
    .trim()
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (!rows.length || rows.length > limit) throw Error('每次输入 1 至 12 行台词')
  const names = []
  const lines = rows.map((line) => {
    const match = line.match(/^([^：:]{1,20})[：:]\s*(.+)$/)
    if (!match || !match[1].trim() || !match[2].trim() || line.length > 240)
      throw Error('每行请写“角色名：台词”，最多 240 字')
    const name = match[1].trim()
    if (!names.includes(name)) names.push(name)
    return { line, side: names.indexOf(name), words: match[2] }
  })
  if (names.length !== 2) throw Error('正反打需要两名说话人')
  const actors = names.map((name, i) => ({
    ...(project.actors[i] ?? actor(i ? 'b' : 'a', name, i ? 'partner' : 'explorer')),
    id: i ? 'b' : 'a',
    name,
    visible: true,
    x: i ? 1.1 : -1.1,
    z: 0,
    yaw: i ? 90 : -90,
  }))
  const shots = lines.map(({ line, side, words }, i) => {
    const a = actors[side]
    const count = (words.match(/[\p{Script=Han}]|[a-zA-Z0-9]+/gu) ?? []).length
    const tight = i > 1 && i % 3 === 2
    const shot = {
      name: a.name + (tight ? ' · 反应近景' : ' · 过肩'),
      motion: tight ? 'push' : 'still',
      focus: a.id,
      azimuth: tight ? (side ? -44 : 44) : side ? -75 : 62,
      elevation: 1,
      targetY: clamp(+(a.height * 0.8).toFixed(2), 0.5, 1.9),
      lens: tight ? 72 : 58,
      distance: tight ? 3.2 : 3.4,
      line,
      duration: clamp(Math.ceil(count / 4 + 0.6), 2, 15),
      light: project.shots[0].light,
    }
    mark(shot, a)
    return shot
  })
  return parseProject(JSON.stringify({ ...project, actors, shots }))
}
export function planWithNotes(text) {
  const messages = []
  const parts = splitShots(text)
  const shots = planShots(text)
  parts.forEach((part, i) => {
    const cue = (pattern, min, max, unit) => {
      const m = part.match(pattern)
      if (m && (Number(m[1]) < min || Number(m[1]) > max))
        messages.push(
          '第 ' + (i + 1) + ' 镜 ' + m[1] + unit + ' 调整为 ' + clamp(Number(m[1]), min, max) + unit,
        )
    }
    cue(/(\d+(?:\.\d+)?)\s*(?:毫米|mm\b)/, 18, 120, 'mm')
    cue(/(\d+(?:\.\d+)?)\s*(?:秒|s(?:ec(?:ond)?s?)?\b)/, 1, 15, '秒')
  })
  if (splitShots(text, 9).length > 8) messages.push('仅采用前 8 镜')
  return { shots, messages }
}
