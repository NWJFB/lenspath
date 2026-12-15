import * as THREE from 'three'
import { createLandscape } from './landscape.js'
import { createExplorer } from './explorer.js'
import { pose, aspects } from './model.js'

export function makeStage(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.04, 500)
  const world = createLandscape(scene, THREE)
  const hero = createExplorer(THREE)
  scene.add(hero)
  let light
  function render(s, phase, aspect, time, extent) {
    const p = pose(s, phase, aspect)
    const w = Math.round(extent * Math.min(1, p.ratio))
    const h = Math.round(extent / Math.max(1, p.ratio))
    if (w !== canvas.width || h !== canvas.height) renderer.setSize(w, h, false)
    if (light !== s.light) {
      world.setLight(s.light)
      light = s.light
    }
    camera.position.set(...p.eye)
    camera.lookAt(...p.target)
    camera.fov = p.fov
    camera.aspect = p.ratio
    camera.updateProjectionMatrix()
    hero.userData.update?.(time)
    world.update(time)
    renderer.render(scene, camera)
  }
  function draw(s, phase, aspect, time, playing = false) {
    const needed = Math.max(canvas.clientWidth, canvas.clientHeight) * Math.min(2, devicePixelRatio)
    render(s, phase, aspect, time, Math.max(320, Math.min(playing ? 1100 : 1920, Math.round(needed))))
  }
  // Always copy during the render pass. WebGL can discard its buffer on the next tick.
  function snapshot(s, phase, aspect, time, extent = 1920) {
    render(s, phase, aspect, time, extent)
    const out = document.createElement('canvas')
    out.width = canvas.width
    out.height = canvas.height
    out.getContext('2d').drawImage(canvas, 0, 0)
    return out
  }
  return { draw, snapshot }
}
