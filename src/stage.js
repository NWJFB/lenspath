import { createVilla,createOrbital } from './sets.js'
import { makeFinishingPass } from './grade.js'
import { createStudio } from './studio.js'
import * as THREE from 'three'
import { createLandscape } from './landscape.js'
import { createCity } from './city.js'
import { createGlacier } from './glacier.js'
import { makeActors } from './actors.js'
import { pose } from './model.js'

export function makeStage(canvas, onLoad) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  const camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.04, 500)
  const roster = makeActors()
  const sets = new Map()
  let scene, world, light, finish
  function setProject(project = {}) {
    const factories={city:createCity,studio:createStudio,desert:createLandscape,villa:createVilla,orbital:createOrbital,glacier:createGlacier}
    const key = Object.hasOwn(factories,project.set)?project.set:'desert'
    if (!sets.has(key)) {
      const next = new THREE.Scene()
      const create = factories[key]
      sets.set(key, { scene: next, world: create(next, THREE, onLoad) })
    }
    const chosen = sets.get(key)
    if (scene !== chosen.scene) {
      scene = chosen.scene
      world = chosen.world
      light = null
      scene.add(roster.layer)
    }
    roster.setCast(project.actors)
  }
  function render(s, phase, aspect, time, extent) {
    if (!scene) setProject()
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
    const subjects = roster.update(s, phase, time)
    world.contacts?.(subjects)
    world.update(time)
    if(s.grade&&Object.values(s.grade).some(Boolean)){
      finish??=makeFinishingPass(renderer)
      finish(scene,camera,p,s.grade,time,w,h)
    }else renderer.render(scene, camera)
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
  const { importGLB, registerGLB, assetBytes, hasAsset } = roster
  return { draw, snapshot, setProject, importGLB, registerGLB, assetBytes, hasAsset }
}
