// Neutral set for judging silhouettes against a metre grid.
export function createStudio(scene, T) {
  const fog = new T.FogExp2(0x30353d, 0.042)
  scene.fog = fog
  scene.background = fog.color
  const floor = new T.Mesh(
    new T.PlaneGeometry(180, 180),
    new T.MeshStandardMaterial({ color: 0x525b65, roughness: 0.91 }),
  )
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  scene.add(floor)
  const grid = new T.GridHelper(46, 46, 0xa0b3c4, 0x9ba7b5)
  grid.material.transparent = true
  grid.material.opacity = 0.22
  grid.position.y = 0.002
  scene.add(grid)
  for (const radius of [1.4, 1.44]) {
    const ring = new T.Mesh(
      new T.RingGeometry(radius, radius + 0.007, 144),
      new T.MeshBasicMaterial({ color: 0xc2dca6, transparent: true, opacity: 0.48 }),
    )
    ring.rotation.x = -Math.PI / 2
    ring.position.y = 0.004
    scene.add(ring)
  }
  const sky = new T.HemisphereLight(0xe3efff, 0x9695a0, 1.35)
  const key = new T.DirectionalLight(0xfff5e3, 2.55)
  key.position.set(4, 7, 3)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  Object.assign(key.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 0.2, far: 28 })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.bias = -0.0003
  key.shadow.normalBias = 0.008
  const rim = new T.DirectionalLight(0xc4dfff, 2.1)
  rim.position.set(-4, 2, -5)
  scene.add(sky, key, rim)
  function setLight(light) {
    sky.intensity = light === 'day' ? 1.4 : light === 'dusk' ? 0.92 : 0.48
    key.color.set(light === 'dusk' ? 0xffb67b : light === 'night' ? 0x8eb8ff : 0xfff4e6)
    key.intensity = light === 'night' ? 1.58 : 2.45
    rim.color.set(light === 'dusk' ? 0x779aff : light === 'night' ? 0x68ffe1 : 0xc2dfff)
    fog.color.set(light === 'day' ? 0x303741 : light === 'dusk' ? 0x3c2b2a : 0x11151c)
  }
  return { setLight, update() {} }
}
