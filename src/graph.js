const object = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
const has = (n, key) => Object.hasOwn(n.inputs, key)

export function readGraph(text) {
  if (text.length > 2_000_000) throw Error('模板超过 2 MB，请精简后重试。')
  const root = JSON.parse(text, (_, v) => {
    if (typeof v === 'number' && (!Number.isFinite(v) || (Number.isInteger(v) && !Number.isSafeInteger(v))))
      throw Error('模板含超大数值，请先把种子改为不超过 15 位的整数。')
    return v
  })
  if (!object(root) || Array.isArray(root.nodes))
    throw Error('请在 ComfyUI 使用 File → Export (API)，普通画布 JSON 无法替换节点。')
  const entries = Object.entries(root)
  if (
    !entries.length ||
    entries.length > 1500 ||
    !entries.every(
      ([id, n]) =>
        /^[\w:.-]{1,128}$/.test(id) && object(n) && typeof n.class_type === 'string' && object(n.inputs),
    )
  )
    throw Error('需要直接包含 class_type 和 inputs 的 API 格式工作流。')
  const textIds = [],
    imageIds = [],
    seedIds = [],
    positive = new Set(),
    negative = new Set()
  for (const [id, node] of entries) {
    const c = node.class_type,
      i = node.inputs
    if (c === 'CLIPTextEncode' && has(node, 'text') && typeof i.text === 'string') textIds.push(id)
    if (c === 'LoadImage' && typeof i.image === 'string') imageIds.push(id)
    if (
      (c === 'KSampler' && Number.isSafeInteger(i.seed)) ||
      (['KSamplerAdvanced', 'RandomNoise'].includes(c) && Number.isSafeInteger(i.noise_seed))
    )
      seedIds.push(id)
    if (Array.isArray(i.positive)) positive.add(String(i.positive[0]))
    if (Array.isArray(i.negative)) negative.add(String(i.negative[0]))
  }
  if (!textIds.length) throw Error('没有可编辑的 CLIPTextEncode 文本节点，已连接的输入不会被覆盖。')
  return {
    root,
    textIds,
    imageIds,
    seedIds,
    positive: textIds.find((id) => positive.has(id) && !negative.has(id)) || '',
  }
}

export function renderGraph(info, { promptId, firstId, lastId, seedId, seed }, task) {
  if (!info.textIds.includes(promptId)) throw Error('请选择需要写入的正向提示词节点。')
  if (firstId && firstId === lastId) throw Error('首帧和尾帧需要使用不同的图片节点。')
  const graph = structuredClone(info.root)
  graph[promptId].inputs.text = task.prompt
  for (const [id, name] of [
    [firstId, task.start],
    [lastId, task.end],
  ])
    if (id) {
      if (!info.imageIds.includes(id)) throw Error('图片节点无效。')
      graph[id].inputs.image = name
    }
  if (seedId) {
    if (!info.seedIds.includes(seedId) || !Number.isSafeInteger(seed) || seed < 0)
      throw Error('请填写合法的非负整数种子。')
    const node = graph[seedId]
    node.inputs[node.class_type === 'KSampler' ? 'seed' : 'noise_seed'] = seed
  }
  return graph
}
