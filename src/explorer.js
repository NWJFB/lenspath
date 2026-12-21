import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// All dimensions are in metres. The explorer looks down -Z with the camera at +Z.
export function createExplorer(T, partner = false) {
  const body = new T.Group()
  const root = new T.Group()
  root.name = partner ? 'Ridge' : 'Ember'
  const { sin, cos, PI } = Math
  const coat = partner ? 0x428089 : 0xd53b14
  const trim = partner ? 0x1e434c : 0x812016
  const black = 0x101416,
    rubber = 0x262a2b,
    slate = 0x353d40
  const fabric = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.84 })
  const shell = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 })
  const metal = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.38 })
  function pivot(parent, xyz, rotation = [0, 0, 0]) {
    const group = new T.Group()
    parent.add(group)
    group.position.set(...xyz)
    group.rotation.set(...rotation)
    return group
  }

  function limb(base, top) {
    const joint = pivot(body, base)
    const axis = new T.Vector3(...top).sub(joint.position)
    joint.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), axis.normalize())
    return joint
  }

  function add(parent, geometry, tint, material, xyz = [0, 0, 0], rotation = [0, 0, 0]) {
    const mesh = new T.Mesh(geometry, material)
    mesh.position.set(...xyz)
    mesh.rotation.set(...rotation)
    mesh.userData.tint = tint
    parent.add(mesh)
    return mesh
  }

  function panel(parent, xyz, size, tint, radius = 0, material = shell, rotation) {
    const geometry = radius ? new RoundedBoxGeometry(...size, 1, radius) : new T.BoxGeometry(...size)
    return add(parent, geometry, tint, material, xyz, rotation)
  }

  function band(parent, y, xRadius, zRadius, height, tint, material = shell) {
    const geometry = new T.CylinderGeometry(xRadius, xRadius, height, 20)
    geometry.scale(1, 1, zRadius / xRadius)
    add(parent, geometry, tint, material, [0, y, 0])
  }

  function tube(parent, path, width, tint, material = fabric) {
    const curve = new T.CatmullRomCurve3(path.map((p) => new T.Vector3(...p)))
    add(parent, new T.TubeGeometry(curve, 18, width, 7, false), tint, material)
  }

  // Each row gives height, lateral radius, depth radius, and an optional Z offset.
  // Vary both the bias and amplitude of wrinkles so folds flow around each joint.
  function tailored(parent, rows, tint, fold = 0, material = fabric, sides = 20) {
    const vertices = [],
      indices = [],
      colors = []
    const color = new T.Color(tint)
    function ring(y, rx, rz, offset = 0) {
      const start = vertices.length / 3
      for (let j = 0; j < sides; j++) {
        const a = (j * PI * 2) / sides
        const crease =
          0.55 * sin(y * 62 + 2.8 * cos(2 * a + y * 8) + 1.4 * sin(y * 28)) +
          0.21 * cos(108 * y - 3 * a + sin(7 * a)) +
          0.51 * sin(6 * a + sin(3 * a - y * 13) + y * 8)
        const bump = fold * crease * Math.min(rx * 23, 1)
        const shade = 1 + 29 * Math.min(0, bump)
        vertices.push((rx + bump) * cos(a), y, offset + (rz + bump) * sin(a))
        colors.push(color.r * shade, color.g * shade, color.b * shade)
        if (start) {
          const i = start + j,
            n = start + ((j + 1) % sides)
          indices.push(i - sides, i, n, i - sides, n, n - sides)
        }
      }
    }
    ring(...rows[0])
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1],
        b = rows[i]
      const count = fold ? Math.ceil((b[0] - a[0]) / 0.011) : 1
      for (let j = 1; j <= count; j++) {
        const interpolate = (k) => T.MathUtils.lerp(a[k] ?? 0, b[k] ?? 0, j / count)
        ring(interpolate(0), interpolate(1), interpolate(2), interpolate(3))
      }
    }
    const geometry = new T.BufferGeometry()
    geometry.setIndex(indices)
    geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geometry.computeVertexNormals()
    add(parent, geometry, tint, material)
  }

  const bones = [],
    sides = []
  // Garment sections follow the skeleton. Group by material to limit draw calls.
  function joint(position, ...parts) {
    const node = new T.Bone()
    node.position.copy(position)
    for (const part of parts)
      part.traverse((child) => {
        child.userData.joint = bones.length
      })
    root.add(node)
    bones.push(node)
    return node
  }
  const spine = joint(new T.Vector3())

  const torso = pivot(body, [0.012, 0, 0], [0, -0.065, 0])
  // Weatherproof parka. The belt pinches the waist above the flared hem.
  tailored(
    torso,
    [
      [0.87, 0.05, 0.04],
      [0.919, 0.179, 0.115],
      [0.97, 0.182, 0.118],
      [1, 0.16, 0.107],
    ],
    0x303639,
    0.004,
  )
  tailored(
    torso,
    [
      [0.953, 0.002, 0.002],
      [0.958, 0.236, 0.187],
      [0.979, 0.234, 0.17],
      [1.024, 0.217, 0.151],
      [1.1, 0.181, 0.125],
      [1.18, 0.171, 0.116],
      [1.26, 0.191, 0.122, -0.011],
      [1.42, 0.216, 0.145, -0.02],
      [1.495, 0.221, 0.135, -0.025],
      [1.539, 0.193, 0.115, -0.028],
      [1.583, 0.112, 0.1, -0.025],
      [1.601, 0.035, 0.048, -0.022],
    ],
    coat,
    0.005,
    fabric,
    36,
  )
  band(torso, 1.145, 0.186, 0.136, 0.045, black, fabric)
  band(torso, 1.145, 0.187, 0.137, 0.031, slate, fabric)
  panel(torso, [0, 1.145, -0.14], [0.064, 0.047, 0.01], black, 0.005)
  panel(torso, [0, 1.145, -0.146], [0.041, 0.031, 0.007], 0x736c5d, 0.003, metal)
  for (const path of [
    [
      [0, 1.16, -0.122],
      [0, 1.27, -0.14],
      [0, 1.43, -0.17],
      [0, 1.505, -0.165],
      [0, 1.602, -0.193],
    ],
    [
      [0, 0.96, -0.18],
      [0, 1.025, -0.154],
      [0, 1.11, -0.128],
    ],
  ])
    tube(torso, path, 0.007, trim)
  for (const s of [-1, 1]) {
    const leading = s < 0
    const x = leading ? -0.157 : 0.144,
      z = leading ? -0.054 : 0.022
    const boot = pivot(body, [x, 0, z], [0, -s * 0.18, 0])
    panel(boot, [0, 0.027, -0.027], [0.127, 0.041, 0.297], black, 0.019)
    panel(boot, [0, 0.071, -0.027], [0.125, 0.075, 0.291], rubber, 0.033)
    panel(boot, [0, 0.086, -0.123], [0.128, 0.057, 0.113], black, 0.026)
    panel(boot, [0, 0.138, 0.012], [0.12, 0.173, 0.166], 0x34302c, 0.047)
    panel(boot, [0, 0.124, -0.058], [0.104, 0.083, 0.163], 0x39332d, 0.035, shell, [-0.56, 0, 0])
    for (let k = 0; k < 7; k++) panel(boot, [0, 0.008, k * 0.042 - 0.151], [0.125, 0.016, 0.026], black)
    for (let k = 0; k < 4; k++)
      panel(boot, [0, 0.131 + k * 0.012, -0.122 + k * 0.014], [0.097, 0.008, 0.009], black)
    const ankle = [x, 0.133, z + 0.022]
    const knee = [leading ? -0.123 : 0.136, 0.54, leading ? -0.078 : -0.027]
    const calf = limb(ankle, knee)
    tailored(
      calf,
      [
        [-0.017, 0.064, 0.071],
        [0.04, 0.072, 0.079],
        [0.13, 0.068, 0.069],
        [0.243, 0.078, 0.09],
        [0.328, 0.073, 0.081],
        [0.409, 0.071, 0.075],
        [0.434, 0.001, 0.001],
      ],
      slate,
      0.006,
    )
    band(calf, 0.053, 0.076, 0.084, 0.024, black)
    panel(calf, [s * 0.072, 0.052, 0], [0.017, 0.028, 0.043], rubber, 0.004)
    const hip = [s * 0.094 + 0.012, 0.993, 0]
    const thigh = limb(knee, hip)
    tailored(
      thigh,
      [
        [-0.081, 0.001, 0.001],
        [-0.056, 0.072, 0.083],
        [0.018, 0.078, 0.081],
        [0.09, 0.086, 0.091],
        [0.224, 0.094, 0.098],
        [0.325, 0.097, 0.109],
        [0.418, 0.079, 0.084],
        [0.45, 0.001, 0.001],
      ],
      0x303639,
      0.005,
    )
    tube(
      thigh,
      [
        [s * 0.075, 0, -0.007],
        [s * 0.09, 0.119, 0],
        [s * 0.103, 0.28, 0],
      ],
      0.005,
      rubber,
    )
    // The outer seam of each pocket doubles as a storm flap.
    for (const path of [
      [
        [s * 0.116, 1.437, -0.147],
        [s * 0.094, 1.369, -0.15],
        [s * 0.073, 1.276, -0.128],
      ],
      [
        [s * 0.15, 1.093, -0.078],
        [s * 0.138, 1.029, -0.119],
        [s * 0.122, 0.981, -0.151],
      ],
    ]) {
      tube(torso, path, 0.007, trim)
      panel(torso, path[0], [0.012, 0.029, 0.012], black, 0.003)
    }
    const wrist = [0.01 + s * 0.264, leading ? 0.925 : 0.912, leading ? -0.007 : -0.121]
    const elbow = [0.012 + s * 0.266, 1.195, leading ? 0.045 : -0.008]
    const shoulder = [0.012 + s * 0.198, 1.495, -0.018]
    const arm = limb(elbow, shoulder)
    tailored(
      arm,
      [
        [-0.052, 0.068, 0.066],
        [0.037, 0.075, 0.086],
        [0.118, 0.077, 0.087],
        [0.245, 0.082, 0.101],
        [0.299, 0.078, 0.096],
        [0.335, 0.059, 0.075],
        [0.36, 0.032, 0.045],
        [0.369, 0.001, 0.001],
      ],
      coat,
      0.006,
      fabric,
      24,
    )
    tube(
      arm,
      [
        [s * 0.078, 0.115, 0.013],
        [s * 0.086, 0.185, 0.01],
        [s * 0.078, 0.264, 0.013],
      ],
      0.004,
      trim,
    )
    panel(arm, [s * 0.082, 0.235, 0.011], [0.007, 0.028, 0.014], black, 0.003)
    if (leading) {
      panel(arm, [s * 0.082, 0.205, 0.002], [0.014, 0.069, 0.073], trim, 0.007, fabric)
      for (const dir of [-1, 1])
        panel(arm, [s * 0.09, 0.206, dir * 0.011], [0.003, 0.024, 0.006], 0xebe0c9, 0.001, fabric, [
          dir * 0.57,
          0,
          0,
        ])
    }
    const forearm = limb(wrist, elbow)
    tailored(
      forearm,
      [
        [-0.001, 0.053, 0.053],
        [0.064, 0.066, 0.07],
        [0.16, 0.073, 0.077],
        [0.235, 0.072, 0.084],
        [0.3, 0.068, 0.077],
      ],
      coat,
      0.006,
      fabric,
      24,
    )
    band(forearm, 0.029, 0.066, 0.067, 0.045, trim, fabric)
    band(forearm, 0.025, 0.067, 0.068, 0.014, black)
    const hand = pivot(body, wrist, [leading ? 0.04 : 0.24, -s * 0.21, -s * 0.04])
    panel(hand, [0, -0.044, 0], [0.076, 0.121, 0.107], black, 0.032)
    panel(hand, [s * 0.019, -0.049, 0], [0.051, 0.083, 0.094], rubber, 0.024)
    panel(hand, [-s * 0.024, -0.071, -0.049], [0.039, 0.081, 0.04], black, 0.018, fabric, [
      0.34,
      0,
      -s * 0.38,
    ])
    for (let i = 0; i < 4; i++) {
      const length = [0.077, 0.085, 0.082, 0.065][i]
      panel(
        hand,
        [-s * 0.007, -0.083 - length / 2, -0.036 + i * 0.024],
        [0.037, length, 0.023],
        black,
        0.011,
        fabric,
        [0, 0, -s * 0.54],
      )
    }
    const [h, k, a, r] = [hip, knee, ankle, shoulder].map((p) => new T.Vector3(...p))
    sides.push({
      h,
      k,
      a,
      r,
      upper: k.clone().sub(h),
      lower: a.clone().sub(k),
      thigh: joint(h, thigh),
      calf: joint(k, calf),
      boot: joint(a, boot),
      arm: joint(r, arm, forearm, hand),
    })
  }

  // The chest fastening hugs the shell beneath the raised collar.
  for (const s of [-1, 1]) {
    const strap = [
      [s * 0.123, 1.557, -0.003],
      [s * 0.134, 1.531, -0.127],
      [s * 0.145, 1.432, -0.14],
      [s * 0.14, 1.284, -0.1],
      [s * 0.145, 1.15, -0.076],
    ]
    for (let i = -2; i <= 2; i++)
      tube(
        torso,
        strap.map(([x, y, z]) => [x + s * i * 0.006, y, z + i * 0.004]),
        0.0047,
        i === 2 || i === -2 ? black : rubber,
      )
    panel(torso, [s * 0.143, 1.348, -0.126], [0.05, 0.038, 0.014], black, 0.004, shell, [-0.24, -s * 0.44, 0])
    panel(torso, [s * 0.143, 1.348, -0.134], [0.034, 0.017, 0.009], 0x59534b, 0.002, metal, [
      -0.24,
      -s * 0.44,
      0,
    ])
  }
  // The hood is cut in transverse sections. A raised brim and recessed face
  // leave a deep shadow between the goggles and the outer storm shell.
  const base = new T.Vector3(0.012, 1.598, -0.054)
  const head = pivot(body, base.toArray())
  const liner = new T.SphereGeometry(1, 32, 24).scale(0.094, 0.119, 0.093)
  add(head, liner, black, fabric, [0, 0.136, -0.052])
  const sections = [
    [0.135, 0.001, 0.001, 0.132],
    [0.127, 0.051, 0.08, 0.127],
    [0.105, 0.083, 0.114, 0.129],
    [0.055, 0.113, 0.149, 0.137],
    [0.005, 0.12, 0.158, 0.14],
    [-0.064, 0.118, 0.155, 0.147],
    [-0.103, 0.112, 0.14, 0.15],
    [-0.133, 0.098, 0.105, 0.146],
    [-0.154, 0.09, 0.088, 0.147],
    [-0.147, 0.083, 0.082, 0.144],
    [-0.042, 0.067, 0.074, 0.154],
  ]
  const hood = new T.PlaneGeometry(1, 1, 56, sections.length - 1)
  const attr = hood.attributes.position
  const shade = new T.Float32BufferAttribute(new Float32Array(attr.count * 3), 3)
  const row = []
  for (let i = 0; i < attr.count; i++) {
    const j = Math.floor(i / 57),
      a = ((i % 57) * PI) / 28
    const [z, w, h, mid] = sections[j]
    const ripple = Math.min(1, w * 25) * (0.003 * sin(6 * a + z * 32) + 0.0016 * cos(11 * a - z * 19))
    const x = (w + ripple) * cos(a),
      y = mid + (h + ripple) * sin(a)
    const brim = Math.max(0, sin(a)) ** 2 * Math.max(0, -z - 0.07) * 0.75
    attr.setXYZ(i, x, y, z - brim)
    const c = new T.Color(j === 10 ? black : j === 9 ? trim : coat).multiplyScalar(1 + ripple * 57)
    shade.setXYZ(i, c.r, c.g, c.b)
    if (j === 8) row.push([x, y, z - brim])
  }
  hood.setAttribute('color', shade)
  hood.computeVertexNormals()
  add(head, hood, coat, fabric)
  tube(head, row, 0.005, trim)
  for (const s of [-1, 1]) {
    const points = sections
      .slice(1, 9)
      .map(([z, w, h, y]) => [s * w * 0.58, y + h * 0.808, z + 0.005 - Math.max(0, -z - 0.07) * 0.51])
    tube(head, points, 0.002, trim)
  }
  tailored(
    head,
    [
      [0.036, 0.044, 0.063, -0.042],
      [0.055, 0.073, 0.083, -0.045],
      [0.074, 0.079, 0.089, -0.065],
      [0.105, 0.077, 0.098, -0.058],
      [0.134, 0.055, 0.082, -0.085],
      [0.147, 0.003, 0.01, -0.089],
    ],
    0x393b39,
    0.003,
    fabric,
    26,
  )
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++)
      panel(
        head,
        [s * (0.021 + i * 0.009), 0.091, -0.158 + i * 0.004],
        [0.004, 0.012, 0.006],
        black,
        0.001,
        metal,
        [0, -s * 0.45, s * 0.18],
      )
  }
  const visor = visorMaterial(T)
  for (const [extent, radius, tint, material] of [
    [1.24, 0.115, rubber, shell],
    [1.076, 0.119, 0x51493e, metal],
    [1, 0.122, 0xffffff, visor],
  ]) {
    const lens = new T.PlaneGeometry(1, 1, 36, 14)
    const v = lens.attributes.position
    for (let i = 0; i < v.count; i++) {
      const x = v.getX(i) * 2,
        y = v.getY(i) * 2
      const a = x * extent * 1.008 * (1 - 0.084 * y ** 6)
      const b = y * extent * 0.313 * (1 - 0.315 * x ** 6) + 0.18 * Math.exp(-x * x * 29) * Math.max(-y, 0)
      const r = material !== visor && Math.max(Math.abs(x), Math.abs(y)) === 1 ? radius - 0.014 : radius
      v.setXYZ(i, -r * sin(a) * cos(b), 0.148 + r * sin(b) + 0.006 * x * x, -0.054 - r * cos(a) * cos(b))
    }
    lens.computeVertexNormals()
    add(head, lens, tint, material)
  }
  // A rigid head pivot follows the spine without changing the nine-bone walking rig.
  const neck = pivot(spine, base.toArray())
  const collar = pivot(torso, [0, 1.592, -0.021], [-0.248, 0, -0.082])
  tailored(
    collar,
    [
      [-0.112, 0.075, 0.075],
      [-0.081, 0.149, 0.161],
      [-0.061, 0.17, 0.177],
      [-0.04, 0.155, 0.15],
      [-0.018, 0.179, 0.18],
      [0.011, 0.157, 0.155],
      [0.027, 0.165, 0.166],
      [0.049, 0.151, 0.151],
      [0.067, 0.135, 0.131],
      [0.069, 0.085, 0.085],
      [0.071, 0.002, 0.002],
    ],
    coat,
    0.008,
    fabric,
    36,
  )
  for (const side of [-1, 1]) {
    tube(
      torso,
      [
        [side * 0.056, 1.634, -0.158],
        [side * 0.061, 1.6, -0.197],
        [side * 0.067, 1.55, -0.19],
        [side * 0.074, 1.484, -0.178],
      ],
      0.003,
      black,
    )
    panel(torso, [side * 0.074, 1.484, -0.178], [0.009, 0.026, 0.009], 0x6a645a, 0.003, metal)
  }

  root.updateMatrixWorld(true)
  const skeleton = new T.Skeleton(bones)
  body.updateMatrixWorld(true)
  const bodyParts = new Map(),
    hoodParts = new Map()
  body.traverse((node) => {
    if (!node.isMesh) return
    const geometry = node.geometry.index ? node.geometry.toNonIndexed() : node.geometry
    geometry.applyMatrix4(node.matrixWorld)
    geometry.deleteAttribute('uv')
    const batches = node.parent === head ? hoodParts : bodyParts
    if (batches === bodyParts) {
      const size = geometry.attributes.position.count * 4
      const indices = new Uint16Array(size),
        weights = new Float32Array(size)
      for (let i = 0; i < size; i += 4) {
        indices[i] = node.userData.joint ?? 0
        weights[i] = 1
      }
      geometry.setAttribute('skinIndex', new T.BufferAttribute(indices, 4))
      geometry.setAttribute('skinWeight', new T.BufferAttribute(weights, 4))
    }
    if (!geometry.hasAttribute('color')) {
      const color = new T.Color(node.userData.tint)
      const data = new Float32Array(geometry.attributes.position.count * 3)
      for (let i = 0; i < data.length; i += 3) color.toArray(data, i)
      geometry.setAttribute('color', new T.BufferAttribute(data, 3))
    }
    if (!batches.has(node.material)) batches.set(node.material, [])
    batches.get(node.material).push(geometry)
  })
  const dust = fabricTexture(T)
  for (const batches of [bodyParts, hoodParts])
    for (const [material, parts] of batches) {
      const merged = mergeGeometries(parts)
      if (material === shell || material === fabric) {
        material.map = dust
        weatherSuit(T, merged)
      }
      const rigid = batches === hoodParts
      const mesh = rigid ? new T.Mesh(merged, material) : new T.SkinnedMesh(merged, material)
      if (rigid) {
        merged.translate(-base.x, -base.y, -base.z)
        neck.add(mesh)
      } else {
        mesh.bind(skeleton, new T.Matrix4())
        root.add(mesh)
      }
      mesh.frustumCulled = false
      mesh.castShadow = true
      mesh.receiveShadow = true
    }
  const wind = mantle(T, spine, coat, dust)
  root.userData.update = (seconds, phase = 0, dx = 0, dz = 0) => {
    const distance = Math.hypot(dx, dz)
    const traveled = distance * phase ** 2 * (3 - 2 * phase)
    const stride = 1.04,
      cycle = traveled / stride
    const weight = Math.max(0, Math.min(1, traveled * 6, (distance - traveled) * 6))
    const sway = spine.position.set(-0.022 * sin(cycle * PI * 2), -0.041 - 0.018 * cos(cycle * PI * 4), 0)
    sway.multiplyScalar(weight)
    neck.position.y = base.y + 0.003 * sin(seconds * 1.91)
    neck.rotation.set(
      -0.026 + 0.026 * sin(seconds * 1.13),
      -0.16 + 0.098 * sin(seconds * 0.85) + 0.025 * cos(seconds * 1.5),
      0.018,
    )
    const direction = new T.Vector3(dx, 0, dz).normalize()
    for (const [i, leg] of sides.entries()) {
      // Linear planted phase cancels forward motion. Swing phase lifts the toe.
      const step = ((cycle + i / 2) % 1) * 2
      const f = Math.max(0, step - 1)
      const offset = (((step < 1 ? 0.5 - step : f * f * (3 - 2 * f) - 0.5) * stride) / 2) * weight
      const lift = 0.122 * sin(PI * f) ** 2 * weight
      const hip = leg.thigh.position.copy(leg.h).add(sway)
      const ankle = leg.boot.position.copy(leg.a).addScaledVector(direction, offset)
      ankle.y += lift
      leg.boot.rotation.x = -lift * 1.6 * sin(2 * PI * f)
      leg.arm.position.copy(leg.r).add(sway)
      leg.arm.rotation.set(offset * direction.z * 1.33, 0, -offset * direction.x * 0.42)
      // Two-link IK, with knees bending toward local -Z. Fade to the exact rest
      // pose at both ends, even when the traveled distance isn't a whole stride.
      const axis = ankle.clone().sub(hip)
      const d = axis.length()
      axis.normalize()
      const along = (leg.upper.lengthSq() - leg.lower.lengthSq() + d * d) / (2 * d)
      const bend = new T.Vector3(0, 0, -1).addScaledVector(axis, axis.z).normalize()
      const target = hip
        .clone()
        .addScaledVector(axis, along)
        .addScaledVector(bend, Math.sqrt(Math.max(0, leg.upper.lengthSq() - along ** 2)))
      const knee = leg.calf.position.copy(leg.k).lerp(target, weight)
      leg.thigh.quaternion.setFromUnitVectors(
        leg.upper.clone().normalize(),
        knee.clone().sub(hip).normalize(),
      )
      leg.calf.quaternion.setFromUnitVectors(
        leg.lower.clone().normalize(),
        ankle.clone().sub(knee).normalize(),
      )
    }
    wind(seconds)
  }
  root.userData.update(0)
  return root
}

// A seeded fabric swatch and soft contact shading on the inner seams.
function fabricTexture(T) {
  const size = 128
  const data = new Uint8Array(size * size * 4)
  let seed = 71
  for (let i = 0; i < data.length; i += 4) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    const shade = 242 - (seed >>> 26) + 12 * ((i >> 2) & 1)
    data.set([shade, shade, shade, 255], i)
  }
  const texture = new T.DataTexture(data, size, size)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.generateMipmaps = texture.needsUpdate = true
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.magFilter = T.LinearFilter
  return texture
}

function weatherSuit(T, geometry) {
  const { position, color } = geometry.attributes
  const uv = new T.BufferAttribute(new Float32Array(position.count * 2), 2)
  geometry.setAttribute('uv', uv)
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i)
    uv.setXY(i, (x + z * 0.66) * 3, (y + z * 0.54) * 3)
    const inset = Math.abs(x - 0.018)
    const legs = Math.max(0, 1 - y) * Math.max(0, 1 - 3 * inset)
    const joint = Math.max(0, 1 - Math.abs(y - 0.53) * 6) * 0.25
    const seam = Math.max(0, 1 - inset * 13) * Math.max(0, 1 - Math.abs(y - 0.8) * 2.4)
    const dust = Math.max(0, 1 - y * 1.7)
    const underHood = Math.max(0, 1 - Math.abs(y - 1.6) * 9) * Math.max(0, 1 - inset * 4)
    const underArm = Math.max(0, 1 - Math.abs(y - 1.28) * 4) * Math.max(0, 1 - Math.abs(inset - 0.191) * 22)
    const shade = 1 - 0.42 * legs - 0.52 * seam - joint - 0.44 * underHood - 0.47 * underArm
    color.setXYZ(
      i,
      color.getX(i) * shade,
      color.getY(i) * shade * (1 - 0.14 * dust),
      color.getZ(i) * shade * (1 - 0.28 * dust),
    )
  }
}

// A small sky gradient on the goggle lens, without a live cube capture.
function visorMaterial(T) {
  const visor = new T.MeshPhongMaterial({ color: 0x061217, specular: 0x60554a, shininess: 110 })
  visor.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      vec3 ray=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
      float ridge=.093+.052*sin(11.*ray.x)+.029*cos(ray.x*24.+ray.z*17.)+.012*sin(ray.x*52.);
      float sky=smoothstep(ridge-.098,ridge+.041,ray.y)*exp(-4.*abs(ray.y));
      float rim=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
      outgoingLight+=vec3(.061,.111,.128)*sky+vec3(.035,.09,.11)*rim;
      outgoingLight+=vec3(.13,.062,.023)*exp(-abs(ray.y)*17.)*max(0.,-ray.z);
      #include <opaque_fragment>
    `,
    )
  }
  return visor
}

// A weather cape hangs from the yoke. Folds propagate downwind, with the
// windward seam anchored while the leeward hem can swing away from the body.
function mantle(T, spine, color, swatch) {
  const geometry = new T.PlaneGeometry(1, 1, 38, 44)
  const { position, uv } = geometry.attributes
  const fabric = new T.MeshLambertMaterial({
    color,
    vertexColors: true,
    side: T.DoubleSide,
    map: swatch,
  })
  const shades = []
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i),
      v = uv.getY(i)
    const hem = Math.min(u, 1 - u, v) < 0.017
    const c =
      (hem ? 0.49 : 0.94) *
      (0.33 + 0.67 * Math.min(1, 4 * (1 - v))) *
      (0.86 + 0.14 * Math.sin(20 * u - 3 * v))
    shades.push(c, c, c)
    uv.setXY(i, u * 2, v * 3)
  }
  geometry.setAttribute('color', new T.Float32BufferAttribute(shades, 3))
  const mesh = new T.Mesh(geometry, fabric)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.frustumCulled = false
  spine.add(mesh)
  return (seconds) => {
    for (let i = 0; i < position.count; i++) {
      const u = uv.getX(i) / 2,
        v = 1 - uv.getY(i) / 3
      const t = seconds * 2.4,
        wave = v * 7.7 + u * 4.9 - t
      const fold = Math.sin(21 * u + v * 7 + 1.34 * Math.sin(wave)) + 0.41 * Math.sin(u * 36 + wave)
      const loose = v ** 1.7 * (0.52 + u * 0.48)
      const x = (u - 0.5) * (0.286 + v * 0.32) + loose * (0.382 + 0.068 * Math.sin(wave))
      const y =
        1.571 - 0.9 * v + loose * (0.14 + 0.065 * Math.cos(wave) + 0.033 * fold) - 0.1 * (u - 0.5) ** 2
      const z =
        0.088 +
        0.086 * Math.min(1, v * 8) +
        (0.016 + 0.046 * v) * fold +
        loose * (0.28 + 0.077 * Math.cos(wave))
      position.setXYZ(i, x, y, z)
    }
    position.needsUpdate = true
    geometry.computeVertexNormals()
  }
}
