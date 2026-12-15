import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { createExplorer } from './explorer.js'

const MiB = 1024 * 1024
const GLB_LIMIT = 32 * MiB
const CACHE_LIMIT = 128 * MiB
const isBuiltIn = (id) => id === 'explorer' || id === 'partner'
const ease = (t) => t * t * (3 - 2 * t)

export function actorPose(actor, shot, phase) {
  const mark = shot.blocking?.find((b) => b.id === actor.id)
  const { x, z, yaw } = mark ?? actor
  if (!mark) return { x, z, yaw }
  const u = ease(Math.max(0, Math.min(1, phase)))
  const turn = ((((mark.toYaw - yaw) % 360) + 540) % 360) - 180
  return {
    x: x + (mark.toX - x) * u,
    z: z + (mark.toZ - z) * u,
    yaw: ((((yaw + turn * u) % 360) + 540) % 360) - 180,
  }
}

function ensure(pass, msg = 'GLB 文件内容不完整或格式不受支持') {
  if (!pass) throw Error(msg)
}
const uint = (v) => Number.isSafeInteger(v) && v >= 0

// Read dimensions before the browser allocates pixels. The file-size cap alone
// cannot bound the memory needed to decode high-resolution textures.
function dimensions(view, mime) {
  if (mime === 'image/png') {
    ensure(
      view.byteLength >= 33 &&
        view.getUint32(0) === 0x89504e47 &&
        view.getUint32(4) === 0x0d0a1a0a &&
        view.getUint32(8) === 13 &&
        view.getUint32(12) === 0x49484452,
      'PNG 贴图损坏',
    )
    return [view.getUint32(16), view.getUint32(20)]
  }
  ensure(
    mime === 'image/jpeg' && view.byteLength >= 4 && view.getUint16(0) === 0xffd8,
    '仅支持内嵌 PNG 或 JPEG 贴图',
  )
  let p = 2
  while (p + 9 < view.byteLength && view.getUint8(p++) === 0xff) {
    while (p + 8 < view.byteLength && view.getUint8(p) === 0xff) p++
    const marker = view.getUint8(p++)
    const n = view.getUint16(p)
    ensure(n >= 2 && p + n <= view.byteLength)
    if ([0xc0, 0xc1, 0xc2].includes(marker)) {
      ensure(n >= 8)
      return [view.getUint16(p + 5), view.getUint16(p + 3)]
    }
    if (marker === 0xda) break
    p += n
  }
  throw Error('JPEG 贴图损坏或格式不受支持')
}

export function inspectGLB(bytes) {
  ensure(bytes.byteLength <= GLB_LIMIT, '模型过大，每个 GLB 最多 32 MiB')
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const at = (p) => v.getUint32(p, true)
  ensure(
    bytes.length >= 32 && at(0) === 0x46546c67 && at(4) === 2 && at(8) === bytes.length,
    '请选择有效的 GLB 2.0 文件',
  )
  const len = at(12),
    bin = 28 + len
  ensure(len > 0 && len <= 2 * MiB && len % 4 === 0 && bin <= bytes.length && at(16) === 0x4e4f534a)
  ensure(at(bin - 4) === 0x004e4942 && at(bin - 8) === bytes.length - bin, '仅支持带内嵌二进制数据的 GLB')
  let g
  try {
    g = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(20, 20 + len)),
      (key, value) => {
        if (key === '__proto__' || key === 'prototype' || key === 'constructor') throw Error()
        return value
      },
    )
  } catch {
    throw Error('GLB 描述格式无效')
  }
  ensure(g.asset?.version === '2.0' && Array.isArray(g.buffers) && g.buffers.length === 1)
  const buffer = g.buffers[0]
  ensure(
    buffer.uri === undefined && (g.images ?? []).every((i) => i.uri === undefined),
    '不能载入外部资源，请重新导出所有贴图均已内嵌的 GLB',
  )
  ensure(uint(buffer.byteLength) && buffer.byteLength <= bytes.length - bin)
  const allowed =
    /^(KHR_materials_(unlit|clearcoat|emissive_strength|ior|iridescence|sheen|specular|transmission|volume|anisotropy|dispersion)|KHR_mesh_quantization|KHR_texture_transform)$/
  ensure(
    (g.extensionsRequired ?? []).every((e) => allowed.test(e)) &&
      !(g.extensionsUsed ?? []).some((e) =>
        /draco|meshopt|gpu_instancing|basisu|KHR_lights|EXT_texture_webp|EXT_texture_avif/.test(e),
      ),
    '不支持压缩网格、实例、内置灯光或特殊扩展，请导出标准 GLB',
  )
  const limits = {
    nodes: 2048,
    meshes: 256,
    materials: 128,
    images: 24,
    textures: 32,
    accessors: 4096,
    bufferViews: 4096,
    animations: 32,
    skins: 32,
    scenes: 8,
  }
  for (const [name, limit] of Object.entries(limits)) {
    const list = g[name] ?? []
    ensure(Array.isArray(list) && list.length <= limit, 'GLB 结构过于复杂，请精简模型、动画或材质')
  }
  let allocation = 0
  for (const b of g.bufferViews) {
    const offset = b.byteOffset ?? 0
    ensure(b.buffer === 0 && uint(offset) && uint(b.byteLength) && offset + b.byteLength <= buffer.byteLength)
    ensure(!b.extensions?.EXT_meshopt_compression)
    if (b.byteStride != null) ensure(uint(b.byteStride) && b.byteStride >= 4 && b.byteStride <= 252)
    allocation += b.byteLength
  }
  for (const a of g.accessors) {
    const count = a.count
    const component = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }[a.componentType]
    const width = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 }[a.type]
    ensure(
      uint(count) && count > 0 && count <= 1500000 && uint(component) && uint(width),
      '模型顶点数或数据类型不受支持',
    )
    const b = g.bufferViews[a.bufferView]
    if (a.bufferView != null) {
      const offset = a.byteOffset ?? 0,
        stride = b?.byteStride ?? width * component
      ensure(b && uint(offset) && offset + (count - 1) * stride + width * component <= b.byteLength)
    }
    if (a.sparse) ensure(uint(a.sparse.count) && a.sparse.count <= count)
    allocation += count * component * width
  }
  ensure(allocation <= 96 * MiB, '模型数据过多，请精简后重试')
  let pixels = 0
  for (const image of g.images ?? []) {
    const b = g.bufferViews[image.bufferView]
    ensure(b, '贴图必须嵌入 GLB 文件')
    const [w, h] = dimensions(
      new DataView(bytes.buffer, bytes.byteOffset + bin + (b.byteOffset ?? 0), b.byteLength),
      image.mimeType,
    )
    pixels += w * h
    ensure(
      w > 0 && h > 0 && w <= 4096 && h <= 4096 && pixels <= 24 * 1024 * 1024,
      '贴图过大，单张最长边 4096，总像素上限 24 Mi',
    )
  }
  let triangles = 0,
    vertices = 0,
    parts = 0
  const parent = new Map()
  for (const [i, node] of g.nodes.entries()) {
    ensure(!node.extensions?.EXT_mesh_gpu_instancing)
    for (const child of node.children ?? []) {
      ensure(uint(child) && child < g.nodes.length && !parent.has(child), '模型节点层级无效')
      parent.set(child, i)
    }
    if (node.mesh == null) continue
    ensure(uint(node.mesh) && g.meshes[node.mesh])
    for (const part of g.meshes[node.mesh].primitives) {
      ensure(!part.extensions?.KHR_draco_mesh_compression)
      const attr = g.accessors[part.attributes.POSITION]
      ensure(attr?.type === 'VEC3' && (part.mode ?? 4) === 4, '仅支持三角形网格，请先进行三角化')
      ensure((part.targets?.length ?? 0) <= 32, '形变目标超过 32 个')
      const count = part.indices == null ? attr.count : g.accessors[part.indices]?.count
      ensure(uint(count) && count % 3 === 0)
      triangles += count / 3
      vertices += attr.count
      parts++
      ensure(
        triangles <= 500000 && vertices <= 750000 && parts <= 384,
        '模型超过 50 万三角面、75 万顶点或 384 个网格批次',
      )
    }
  }
  ensure(parts > 0, 'GLB 未包含可用网格')
  for (let i = 0; i < g.nodes.length; i++) {
    let depth = 0
    for (let n = i; parent.has(n); n = parent.get(n)) ensure(++depth <= 100, '模型层级过深或存在循环')
  }
  for (const scene of g.scenes) {
    const roots = scene.nodes ?? []
    ensure(
      new Set(roots).size === roots.length && roots.every((i) => uint(i) && g.nodes[i] && !parent.has(i)),
      '场景根节点无效',
    )
  }
  for (const s of g.skins ?? []) ensure(s.joints.length <= 256, '骨架超过 256 个关节')
  let samples = 0
  for (const a of g.animations ?? []) {
    for (const channel of a.channels) {
      const sampler = a.samplers[channel.sampler]
      samples += g.accessors[sampler.output].count
      ensure(samples <= 1000000, '动画关键帧过多')
    }
  }
  return { triangles, vertices, pixels }
}

function dispose(root, geometry = true) {
  const resources = new Set()
  root.traverse((obj) => {
    if (obj.skeleton) resources.add(obj.skeleton)
    if (!geometry) return
    if (obj.geometry) resources.add(obj.geometry)
    for (const m of [].concat(obj.material ?? [])) {
      resources.add(m)
      for (const t of Object.values(m)) if (t?.isTexture) resources.add(t)
    }
  })
  for (const r of resources) {
    if (r.isTexture) r.image?.close?.()
    r.dispose()
  }
}

async function parseAsset(bytes) {
  try {
    inspectGLB(bytes)
  } catch (e) {
    if (e instanceof TypeError || e instanceof RangeError) throw Error('GLB 结构不完整，请检查导出设置')
    throw e
  }
  const manager = new T.LoadingManager()
  // Only internal blobs created by GLTFLoader for bufferView-backed images.
  let failed = false
  manager.setURLModifier((url) => {
    if (!url.startsWith('blob:')) throw Error('禁止引用外部资源')
    return url
  })
  manager.onError = () => {
    failed = true
  }
  const loader = new GLTFLoader(manager)
  let model
  try {
    model = await loader.parseAsync(bytes.buffer, '')
    const root = model.scene
    ensure(!failed && root)
    root.updateMatrixWorld(true)
    const bounds = new T.Box3().setFromObject(root, true)
    const size = bounds.getSize(new T.Vector3())
    ensure(Number.isFinite(size.length()) && size.y > 1e-7 && size.length() / size.y < 1000)
    const center = bounds.getCenter(new T.Vector3())
    root.traverse((obj) => {
      if (obj.isMesh) obj.castShadow = obj.receiveShadow = true
    })
    return {
      root,
      clip: model.animations[0],
      offset: new T.Vector3(-center.x, -bounds.min.y, -center.z),
      height: size.y,
      bytes,
    }
  } catch {
    if (model?.scene) dispose(model.scene)
    throw Error('GLB 无法显示，请检查模型高度、网格及内嵌材质')
  }
}

async function fingerprint(bytes) {
  if (!globalThis.crypto?.subtle)
    return (
      'glb-' +
      Array.from(crypto.getRandomValues(new Uint8Array(12)), (v) => v.toString(16).padStart(2, '0')).join('')
    )
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return 'glb-' + Array.from(new Uint8Array(hash, 0, 12), (n) => n.toString(16).padStart(2, '0')).join('')
}

export function makeActors() {
  const layer = new T.Group()
  const live = new Map(),
    assets = new Map()
  let cast = []
  function instantiate(actor) {
    const root = new T.Group()
    const data = assets.get(actor.asset)
    let model, mixer, height
    if (data) {
      model = clone(data.root)
      const anchor = new T.Group()
      anchor.position.copy(data.offset)
      anchor.add(model)
      root.add(anchor)
      height = data.height
      if (data.clip) {
        mixer = new T.AnimationMixer(model)
        mixer.clipAction(data.clip).play()
      }
    } else {
      model = createExplorer(T, actor.asset === 'partner')
      root.add(model)
      height = 1.9
    }
    layer.add(root)
    live.set(actor.id, { root, model, mixer, height, asset: actor.asset })
  }
  function setCast(actors) {
    cast = actors ?? [{ id: 'a', asset: 'explorer', height: 1.9, x: 0, z: 0, yaw: 0, visible: true }]
    for (const [id, entry] of live) {
      if (cast.some((a) => a.id === id && a.asset === entry.asset)) continue
      entry.mixer?.stopAllAction()
      entry.mixer?.uncacheRoot(entry.model)
      layer.remove(entry.root)
      dispose(entry.root, isBuiltIn(entry.asset))
      live.delete(id)
    }
    for (const actor of cast) {
      if (!live.has(actor.id) && hasAsset(actor.asset)) instantiate(actor)
    }
  }
  function update(shot, phase, time) {
    const points = []
    for (const actor of cast) {
      const item = live.get(actor.id)
      if (!item) continue
      const { root, model, height, mixer, asset } = item
      root.visible = actor.visible !== false
      if (!root.visible) continue
      const p = actorPose(actor, shot, phase)
      const radians = (p.yaw * Math.PI) / 180,
        scale = actor.height / height
      root.position.set(p.x, 0, p.z)
      root.rotation.y = radians
      root.scale.setScalar(scale)
      points.push({ ...p, height: actor.height })
      if (isBuiltIn(asset)) {
        const b = shot.blocking?.find((b) => b.id === actor.id)
        const dx = b ? b.toX - b.x : 0,
          dz = b ? b.toZ - b.z : 0
        model.userData.update(
          time,
          phase,
          (dx * Math.cos(radians) - dz * Math.sin(radians)) / scale,
          (dx * Math.sin(radians) + dz * Math.cos(radians)) / scale,
        )
      } else mixer?.setTime(time)
    }
    return points
  }
  const hasAsset = (id) => isBuiltIn(id) || assets.has(id)
  const assetBytes = (id) => assets.get(id)?.bytes
  async function registerGLB(buffer, id, name) {
    ensure(typeof id === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(id) && !isBuiltIn(id), 'GLB 编号无效')
    ensure(
      (buffer instanceof ArrayBuffer || buffer instanceof Uint8Array) && buffer.byteLength <= GLB_LIMIT,
      '每个 GLB 不得超过 32 MiB',
    )
    const bytes = buffer instanceof ArrayBuffer ? new Uint8Array(buffer.slice(0)) : Uint8Array.from(buffer)
    const result = {
      id,
      name:
        String(name ?? '模型')
          .replace(/\.glb$/i, '')
          .replace(/[\x00-\x1f\x7f]/g, '')
          .trim()
          .slice(0, 28) || '模型',
    }
    const prior = assets.get(id)
    if (prior) {
      ensure(
        prior.bytes.length === bytes.length && bytes.every((v, i) => v === prior.bytes[i]),
        'GLB 编号冲突，请重新导入',
      )
      return result
    }
    const data = await parseAsset(bytes)
    if (assets.has(id)) {
      dispose(data.root)
      return registerGLB(buffer, id, name)
    }
    let used = bytes.length
    for (const a of assets.values()) used += a.bytes.length
    for (const [key, entry] of assets) {
      if (used <= CACHE_LIMIT && assets.size < 8) break
      if (cast.some((a) => a.asset === key)) continue
      used -= entry.bytes.length
      dispose(entry.root)
      assets.delete(key)
    }
    if (used > CACHE_LIMIT || assets.size >= 8) {
      dispose(data.root)
      throw Error('已达到模型缓存上限，请先移除不用的模型')
    }
    assets.set(id, data)
    setCast(cast)
    return result
  }
  async function importGLB(file) {
    ensure(file && /\.glb$/i.test(file.name), '请选择 .glb 模型')
    ensure(file.size <= GLB_LIMIT, '模型过大，每个 GLB 最多 32 MiB')
    const bytes = await file.arrayBuffer()
    return registerGLB(bytes, await fingerprint(bytes), file.name)
  }
  return { layer, setCast, update, hasAsset, assetBytes, importGLB, registerGLB }
}
