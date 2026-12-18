import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { createVilla, createOrbital } from '../src/sets.js'

for (const create of [createVilla, createOrbital]) {
  test(create.name + ' supports project time, independent lighting and four contacts', () => {
    const scene = new T.Scene()
    const world = create(scene, T)
    const floor = scene.getObjectByProperty('isReflector', true)
    const { actors, clock, day, dusk } = floor.material.uniforms
    for (const [mode, expected] of [
      ['day', [1, 0]],
      ['night', [0, 0]],
      ['dusk', [0, 1]],
    ]) {
      world.setLight(mode)
      assert.deepEqual([day.value, dusk.value], expected)
    }
    const marks = Array.from({ length: 4 }, (_, i) => ({ x: i, z: -i, height: 1.85 }))
    world.contacts(marks)
    assert.deepEqual(
      actors.value.map((v) => v.toArray()),
      marks.map((m) => [m.x, m.z, 1]),
    )
    world.contacts([])
    assert.ok(actors.value.every((v) => v.x > 10 && v.z > 0))
    for (const time of [0, 6.75, 1.25, 6.75]) {
      world.update(time)
      assert.equal(clock.value, time)
    }
    world.dispose()
  })

  test(create.name + ' batches geometry and releases its own resources only', () => {
    const scene = new T.Scene()
    const actors = new T.Group()
    scene.add(actors)
    const world = create(scene, T)
    let meshes = 0,
      released = 0
    scene.traverse((obj) => {
      if (!obj.isMesh) return
      meshes++
      const geo = obj.geometry
      geo.computeBoundingSphere()
      assert.ok(Number.isFinite(geo.boundingSphere.radius))
      for (const attr of Object.values(geo.attributes)) {
        assert.equal(attr.count, geo.attributes.position.count)
        assert.ok(attr.array.every(Number.isFinite))
      }
      assert.ok(geo.index.array.every((i) => i < geo.attributes.position.count))
      geo.addEventListener('dispose', () => released++)
      obj.material.addEventListener('dispose', () => released++)
    })
    assert.ok(meshes > 1 && meshes <= 6)
    world.dispose()
    assert.equal(released, 2 * meshes)
    assert.deepEqual(scene.children, [actors])
  })
}
