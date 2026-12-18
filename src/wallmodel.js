import { cameraAt, clamp, frameTime, limit, parseProject, two, upgrade } from './model.js'
import { markdown } from './export.js'

// Keep a shot's source index independent of its position, even for duplicates.
export function makeWall(source, selected = 0) {
  const project = upgrade(parseProject(JSON.stringify(source)))
  const cards = project.shots.map(({ duration, name }, origin) => ({
    origin,
    name,
    frames: Math.round(duration * 24),
  }))
  return { project, cards, selected: clamp(selected, 0, cards.length - 1) }
}

export function editWall(state, type, value, from = state.selected) {
  const cards = state.cards.slice()
  const source = cards[from]
  if (!source || !Number.isInteger(from)) return state
  let selected = from
  switch (type) {
    case 'move':
      if (!Number.isInteger(value) || value === from || !cards[value]) return state
      cards.splice(from, 1)
      cards.splice(value, 0, source)
      selected = value
      break
    case 'copy':
      if (cards.length >= limit) return state
      cards.splice(++selected, 0, { ...source })
      break
    case 'remove':
      if (cards.length === 1) return state
      cards.splice(from, 1)
      selected = Math.min(from, cards.length - 1)
      break
    case 'frames': {
      if (!Number.isFinite(value)) return state
      const frames = clamp(Math.round(value), 1, 360)
      if (frames === source.frames) return state
      cards[from] = { ...source, frames }
      break
    }
    case 'rename': {
      if (typeof value !== 'string') return state
      const name = value.trim()
      if (!name || name === source.name || name.length > 30 || /[\x00-\x1f\x7f]/.test(name)) return state
      cards[from] = { ...source, name }
      break
    }
    default:
      return state
  }
  return { ...state, cards, selected }
}

export function wallProject({ project, cards }) {
  const shots = cards.map(({ origin, frames, name }) => ({
    ...project.shots[origin],
    duration: frames / 24,
    name,
  }))
  // Use the same validation as the editor. Repeated shots own independent keys and blocking.
  return parseProject(JSON.stringify({ ...project, shots }))
}

export function wallFrames(shots, position = 1) {
  let offset = 0
  return shots.map((shot) => {
    const count = Math.round(shot.duration * 24)
    const frame = [0, Math.floor(count / 2), count - 1][position]
    const phase = frame / count
    const row = {
      shot,
      phase,
      at: (offset + frame) / 24,
      frames: count,
      start: frameTime(offset / 24),
      end: frameTime((offset + count) / 24),
      lens: Math.round(cameraAt(shot, phase).lens * 10) / 10,
    }
    offset += count
    return row
  })
}

export function wallTasks(state) {
  const project = wallProject(state)
  const original = wallFrames(state.project.shots)
  const rows = wallFrames(project.shots)
  return [
    '# AI 视频任务单',
    '',
    '按新镜号配对同一版 ZIP 内的首尾帧。原镜号和原时码对应打开分镜墙时的工程。时码按 24 fps 记录为 分:秒:帧，出点不含该帧。',
    '',
    '| 新镜号 | 原镜号 | 原入点 | 原出点 | 新入点 | 新出点 | 帧数 | @图1 | @图2 |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...rows.map(({ start, end, frames }, i) => {
      const n = two(i + 1)
      const { origin } = state.cards[i]
      const old = original[origin]
      return (
        '| ' +
        [n, two(origin + 1), old.start, old.end, start, end, frames, n + '.png', n + '-end.png'].join(' | ') +
        ' |'
      )
    }),
    '',
    ...rows.map((_, i) => '- [ ] 镜 ' + two(i + 1) + ' · 核对造型、动作、视线和切点'),
    '',
    markdown(project),
  ].join('\n')
}
