import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3 } from 'three'
import { actorPose, inspectGLB, makeActors } from '../src/actors.js'

const actor = { id: 'a', asset: 'explorer', x: 2, z: 0, yaw: 30, height: 1.9, visible: true }
const shot = { blocking: [{ id: 'a', x: -1, z: 2, yaw: 170, toX: 1, toZ: 6, toYaw: -170 }] }

test('blocking eases between absolute marks over the shortest turn and leaves other actors alone', () => {
  assert.deepEqual(actorPose(actor, shot, -1), { x: -1, z: 2, yaw: 170 })
  assert.deepEqual(actorPose(actor, shot, 0.25), { x: -0.6875, z: 2.625, yaw: 173.125 })
  assert.deepEqual(actorPose(actor, shot, 0.5), { x: 0, z: 4, yaw: -180 })
  assert.deepEqual(actorPose(actor, shot, 1.1), { x: 1, z: 6, yaw: -170 })
  assert.deepEqual(actorPose({ ...actor, id: 'b' }, shot, 0.5), { x: 2, z: 0, yaw: 30 })
})

test('walking pose can be scrubbed deterministically and cast changes reuse live rigs', () => {
  const cast = makeActors()
  cast.setCast([actor])
  const model = cast.layer.children[0].children[0]
  const at = (t) => {
    cast.update(shot, t, t * 3)
    model.updateMatrixWorld(true)
    return model.getObjectsByProperty('isBone', true).map((obj) => obj.matrix.toArray())
  }
  const still = at(0),
    walking = at(0.37)
  assert.equal(walking.length, 9)
  assert.notDeepEqual(still, walking)
  assert.deepEqual(at(1), still)
  assert.deepEqual(at(0.37), walking)
  cast.setCast([{ ...actor, visible: false }])
  assert.equal(cast.layer.children[0].children[0], model)
  assert.deepEqual(cast.update(shot, 0.5, 2), [])
  cast.setCast([])
  assert.equal(cast.layer.children.length, 0)
})

// A triangle with a one-second local translation track. No network fixtures.
function fixture(edit = () => {}) {
  const bin = new Float32Array([-1, 1, 2, 0, 3, 2, 1, 1, 2, 0, 1, 0, 0, 0, 0, 1, 0])
  const g = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    buffers: [{ byteLength: bin.byteLength }],
    bufferViews: [
      { buffer: 0, byteLength: 36 },
      { buffer: 0, byteOffset: 36, byteLength: 8 },
      { buffer: 0, byteOffset: 44, byteLength: 24 },
    ],
    accessors: [
      { bufferView: 0, type: 'VEC3', componentType: 5126, count: 3, min: [-1, 1, 2], max: [1, 3, 2] },
      { bufferView: 1, type: 'SCALAR', componentType: 5126, count: 2, min: [0], max: [1] },
      { bufferView: 2, type: 'VEC3', componentType: 5126, count: 2 },
    ],
    animations: [
      {
        channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }],
        samplers: [{ input: 1, output: 2 }],
      },
    ],
  }
  edit(g)
  const json = new TextEncoder().encode(JSON.stringify(g))
  const len = Math.ceil(json.length / 4) * 4
  const bytes = new Uint8Array(len + 28 + bin.byteLength)
  bytes.fill(32)
  new Uint32Array(bytes.buffer, 0, 5).set([0x46546c67, 2, bytes.length, len, 0x4e4f534a])
  bytes.set(json, 20)
  new Uint32Array(bytes.buffer, 20 + len, 2).set([bin.byteLength, 0x004e4942])
  bytes.set(new Uint8Array(bin.buffer), 28 + len)
  return bytes
}

test('GLB preflight rejects remote buffers/images, invalid ranges, excessive counts, cycles and compressed data', () => {
  assert.deepEqual(inspectGLB(fixture()), { triangles: 1, vertices: 3, pixels: 0 })
  for (const edit of [
    (g) => (g.buffers[0].uri = 'https://example.org/data.bin'),
    (g) => (g.images = [{ uri: 'data:image/svg+xml,test' }]),
    (g) => (g.bufferViews[0].byteOffset = 9999),
    (g) => (g.accessors[0].count = 100000000),
    (g) => (g.nodes[0].children = [0]),
    (g) => (g.extensionsRequired = ['KHR_draco_mesh_compression']),
    (g) => (g.meshes[0].primitives[0].mode = 0),
  ])
    assert.throws(() => inspectGLB(fixture(edit)))
  assert.throws(() => inspectGLB(fixture().subarray(0, 31)))
  assert.throws(() => inspectGLB(new Uint8Array(32 * 1024 * 1024 + 1)), /32 MiB/)
})

test('embedded GLB roundtrip, grounding, cloning, true timeline seek, and identifier collision checks', async () => {
  const cast = makeActors(),
    bytes = fixture()
  const { id, name } = await cast.importGLB(new File([bytes], 'Visitor.glb'))
  assert.equal(name, 'Visitor')
  assert.equal(cast.hasAsset(id), true)
  assert.deepEqual(cast.assetBytes(id), bytes)
  const other = makeActors()
  await other.registerGLB(cast.assetBytes(id).buffer, id, name)
  await assert.rejects(
    other.registerGLB(
      fixture((g) => (g.nodes[0].name = 'Different')),
      id,
      name,
    ),
    /冲突/,
  )
  other.setCast([
    { ...actor, asset: id, height: 4 },
    { ...actor, asset: id, id: 'b', height: 1 },
  ])
  const box = (t) => {
    other.update({}, 0.25, t)
    return other.layer.children.map((root) => new Box3().setFromObject(root, true))
  }
  const start = box(0)
  assert.equal(start[0].min.y, 0)
  assert.equal(start[0].max.y, 4)
  assert.equal(start[1].max.y, 1)
  assert.equal(box(0.75)[0].min.y, 1.5)
  assert.equal(box(0.25)[0].min.y, 0.5)
  assert.deepEqual(box(0), start)
})
