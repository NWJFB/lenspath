import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// All dimensions are in metres. The explorer looks down -Z with the camera at +Z.
export function createExplorer(T, partner = false) {
  const body = new T.Group()
  const root = new T.Group()
  root.name = partner ? 'Surveyor 01' : 'Surveyor 07'
  const { sin, cos, PI } = Math
  const bone = partner ? 0xf2bb50 : 0xf6efe0,
    canvas = partner ? 0x39656b : 0xd6cebb,
    smoke = partner ? 0x1a3b44 : 0x807970
  const black = 0x1a2027,
    rubber = 0x32363a,
    alloy = 0x9d9d96
  const rust = partner ? 0xe6a44b : 0xe35719,
    red = partner ? 0x14e3ee : 0xf42b0a,
    ice = 0x93f8fe
  const fabric = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.98 })
  const shell = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.12, roughness: 0.41 })
  const metal = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.46, roughness: 0.32 })
  const led = new T.MeshBasicMaterial({ vertexColors: true })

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
          0.68 * sin(y * 109 + 2.4 * cos(2 * a + y * 9) + 1.2 * sin(y * 33)) +
          0.32 * cos(167 * y - 3 * a + sin(7 * a))
        const bump = fold * crease
        const shade = 1 + 47 * Math.min(0, bump)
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

  // The left foot leads, the right leg carries most of the weight.
  const torso = pivot(body, [0.022, 0, 0], [0, -0.11, 0])
  tailored(
    torso,
    [
      [0.845, 0.09, 0.07],
      [0.894, 0.173, 0.123],
      [0.958, 0.198, 0.147],
      [1.062, 0.186, 0.126],
      [1.205, 0.211, 0.146],
      [1.355, 0.226, 0.155],
      [1.42, 0.206, 0.125],
      [1.486, 0.124, 0.104],
    ],
    canvas,
    0.008,
  )
  band(torso, 1.02, 0.207, 0.153, 0.074, rubber, fabric)
  band(torso, 1.02, 0.211, 0.155, 0.039, black)
  panel(torso, [0, 1.02, -0.155], [0.094, 0.06, 0.022], alloy, 0.008, metal)
  panel(torso, [0, 1.02, -0.168], [0.056, 0.031, 0.01], rubber)
  panel(torso, [0, 1.315, -0.131], [0.265, 0.145, 0.092], bone, 0.028)
  panel(torso, [0, 1.316, -0.176], [0.208, 0.089, 0.017], black, 0.006)
  panel(torso, [-0.031, 1.319, -0.186], [0.108, 0.052, 0.006], 0x335767)
  panel(torso, [-0.04, 1.324, -0.19], [0.06, 0.008, 0.003], ice, 0, led)
  for (let n = 0; n < 3; n++) {
    panel(torso, [0.04 + 0.021 * n, 1.33, -0.187], [0.012, 0.012, 0.005], n ? smoke : rust)
  }
  if (partner) {
    panel(torso, [0, 1.205, -0.151], [0.227, 0.052, 0.027], smoke, 0.008)
    for (let i = 0; i < 5; i++)
      panel(torso, [0.031 * i - 0.062, 1.205, -0.166], [0.017, 0.025, 0.004], ice, 0, led)
  }
  const bones = [],
    sides = []
  // Rigid skin weights keep the suit plates solid and batch all parts by material.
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
  for (const s of [-1, 1]) {
    const leading = s < 0
    const x = leading ? -0.18 : 0.145,
      z = leading ? -0.04 : 0.025
    const boot = pivot(body, [x, 0, z], [0, -s * 0.19, 0])
    panel(boot, [0, 0.026, 0], [0.162, 0.05, 0.302], black, 0.018)
    panel(boot, [0, 0.058, -0.004], [0.166, 0.031, 0.31], smoke, 0.012)
    panel(boot, [0, 0.099, 0], [0.151, 0.116, 0.29], canvas, 0.046)
    panel(boot, [0, 0.087, -0.11], [0.15, 0.062, 0.107], rubber, 0.021)
    panel(boot, [0, 0.117, 0.103], [0.159, 0.112, 0.093], rubber, 0.023)
    for (let i = 0; i < 6; i++) panel(boot, [0, 0.013, -0.117 + i * 0.046], [0.166, 0.026, 0.025], rubber)

    const ankle = [x, 0.109, z + 0.041]
    const knee = [leading ? -0.122 : 0.143, 0.528, leading ? -0.075 : -0.009]
    const calf = limb(ankle, knee)
    tailored(
      calf,
      [
        [0, 0.068, 0.075],
        [0.083, 0.079, 0.084],
        [0.136, 0.087, 0.094],
        [0.164, 0.081, 0.091],
        [0.23, 0.092, 0.104],
        [0.345, 0.089, 0.094],
        [0.42, 0.071, 0.08],
      ],
      canvas,
      0.007,
    )
    band(calf, 0.077, 0.087, 0.096, 0.034, black)
    band(calf, 0.115, 0.093, 0.1, 0.042, bone)
    band(calf, 0.136, 0.094, 0.101, 0.009, rust)
    band(calf, 0.342, 0.099, 0.107, 0.035, rubber)
    panel(calf, [s * 0.08, 0.23, 0.019], [0.04, 0.124, 0.088], smoke, 0.015)
    panel(calf, [s * 0.084, 0.109, 0.012], [0.033, 0.048, 0.052], alloy, 0.01, metal)
    const hip = [s * 0.093 + 0.02, 0.965, 0]
    const thigh = limb(knee, hip)
    tailored(
      thigh,
      [
        [-0.055, 0.076, 0.079],
        [0, 0.085, 0.084],
        [0.099, 0.096, 0.11],
        [0.212, 0.107, 0.116],
        [0.308, 0.112, 0.122],
        [0.405, 0.099, 0.116],
        [0.455, 0.082, 0.104],
      ],
      bone,
      0.007,
    )
    band(thigh, 0.021, 0.099, 0.11, 0.055, rubber, fabric)
    panel(thigh, [0, 0.009, -0.074], [0.162, 0.154, 0.093], rubber, 0.037)
    panel(thigh, [0, 0.012, -0.094], [0.15, 0.127, 0.093], bone, 0.035)
    band(thigh, 0.117, 0.109, 0.122, 0.029, rubber, fabric)
    panel(thigh, [s * 0.1, 0.218, 0.004], [0.075, 0.171, 0.157], canvas, 0.017, fabric)
    panel(thigh, [s * 0.118, 0.263, 0.004], [0.056, 0.064, 0.158], bone, 0.01, fabric)
    panel(thigh, [s * 0.139, 0.223, 0.004], [0.011, 0.053, 0.03], rubber, 0.003)
    panel(torso, [s * 0.175, 1.014, -0.075], [0.089, 0.11, 0.107], smoke, 0.012, fabric)
    panel(torso, [s * 0.175, 1.032, -0.122], [0.09, 0.043, 0.02], canvas, 0.007)

    // Shoulder straps, pressurised sleeves and articulated gloves.
    panel(torso, [s * 0.142, 1.296, -0.107], [0.05, 0.294, 0.052], rubber, 0.012, fabric, [0, 0, -s * 0.15])
    panel(torso, [s * 0.136, 1.215, -0.135], [0.062, 0.047, 0.019], alloy, 0.006, metal)
    const elbow = [0.019 + s * 0.311, leading ? 1.102 : 1.127, leading ? 0.075 : 0.018]
    const shoulder = [0.019 + s * 0.24, 1.383, s * 0.03]
    const arm = limb(elbow, shoulder)
    tailored(
      arm,
      [
        [-0.048, 0.07, 0.075],
        [0.046, 0.079, 0.085],
        [0.13, 0.089, 0.094],
        [0.245, 0.095, 0.107],
        [0.291, 0.074, 0.086],
        [0.334, 0.027, 0.038],
        [0.343, 0.001, 0.001],
      ],
      bone,
      0.006,
    )
    band(arm, 0.016, 0.087, 0.095, 0.045, rubber, fabric)
    band(arm, 0.164, 0.099, 0.11, 0.052, rust, fabric)
    band(arm, 0.198, 0.101, 0.113, 0.009, black)
    panel(arm, [s * 0.067, 0.238, 0], [0.079, 0.129, 0.17], bone, 0.032)
    panel(arm, [s * 0.102, 0.238, 0], [0.018, 0.07, 0.082], black, 0.009)
    panel(arm, [s * 0.113, 0.237, 0], [0.005, 0.031, 0.043], rust)
    const wrist = [0.014 + s * 0.336, leading ? 0.858 : 0.895, leading ? 0.015 : -0.111]
    const forearm = limb(wrist, elbow)
    tailored(
      forearm,
      [
        [-0.01, 0.052, 0.05],
        [0.046, 0.063, 0.069],
        [0.147, 0.079, 0.084],
        [0.214, 0.075, 0.079],
        [0.268, 0.066, 0.072],
      ],
      canvas,
      0.006,
    )
    band(forearm, 0.018, 0.071, 0.074, 0.046, black)
    band(forearm, 0.042, 0.074, 0.076, 0.018, alloy, metal)
    band(forearm, 0.065, 0.079, 0.082, 0.031, rust)
    panel(forearm, [s * 0.062, 0.143, 0], [0.047, 0.118, 0.105], bone, 0.017)
    const hand = pivot(body, wrist, [leading ? 0.06 : 0.21, -s * 0.23, -s * 0.12])
    panel(hand, [0, -0.044, 0], [0.083, 0.122, 0.113], rubber, 0.034)
    panel(hand, [s * 0.029, -0.053, 0], [0.042, 0.081, 0.107], canvas, 0.019)
    panel(hand, [-s * 0.019, -0.083, -0.052], [0.04, 0.083, 0.042], black, 0.017, fabric, [
      0.32,
      0,
      -s * 0.46,
    ])
    for (let i = 0; i < 4; i++) {
      const length = [0.081, 0.092, 0.087, 0.069][i]
      panel(
        hand,
        [-s * 0.004, -0.082 - length / 2, -0.038 + i * 0.026],
        [0.045, length, 0.025],
        black,
        0.011,
        fabric,
        [0, 0, -s * 0.42],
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

  // Life-support chassis, shock guards, spare tanks and two umbilical hoses.
  const pack = pivot(torso, [0, 1.235, 0.203], [-0.027, 0, 0])
  panel(pack, [0, 0, -0.035], [0.378, 0.478, 0.134], black, 0.029)
  panel(pack, [0, 0, 0.011], [0.345, 0.466, 0.178], smoke, 0.022)
  panel(pack, [0, 0.003, 0.02], [0.313, 0.465, 0.19], bone, 0.019)
  panel(pack, [0, -0.153, 0.095], [0.325, 0.122, 0.081], rubber, 0.012)
  panel(pack, [0, -0.025, 0.105], [0.27, 0.153, 0.03], smoke, 0.009)
  panel(pack, [0, -0.025, 0.105], [0.262, 0.145, 0.042], canvas, 0.011)
  panel(pack, [0, 0.169, 0.105], [0.26, 0.082, 0.04], black, 0.009)
  for (let i = 0; i < 4; i++) panel(pack, [0, 0.143 + i * 0.017, 0.126], [0.238, 0.006, 0.009], smoke)
  panel(pack, [0, 0.088, 0.113], [0.31, 0.047, 0.009], rust)
  panel(pack, [0.096, 0.089, 0.119], [0.073, 0.024, 0.011], black, 0.003)
  panel(pack, [0.096, 0.089, 0.126], [0.047, 0.01, 0.004], ice, 0, led)
  // Unit number in stencil strip geometry. No fonts or texture downloads.
  for (const [x, y, w, h, a] of [
    [-0.036, 0.016, 0.046, 0.012],
    [-0.036, -0.06, 0.046, 0.012],
    [-0.058, -0.022, 0.012, 0.067],
    [-0.014, -0.022, 0.012, 0.067],
    partner ? [0.029, 0.007, 0.029, 0.012, 0.58] : [0.038, 0.016, 0.053, 0.012],
    [0.04, -0.025, 0.013, 0.083, partner ? 0 : -0.42],
  ])
    panel(pack, [x, y, 0.127], [w, h, 0.003], partner ? bone : rubber, 0, shell, [0, 0, a ?? 0])
  if (partner) {
    for (const x of [-0.116, 0.116]) {
      panel(pack, [x, -0.025, 0.133], [0.018, 0.112, 0.014], black, 0.004)
      for (const y of [-0.06, -0.025, 0.01]) panel(pack, [x, y, 0.14], [0.01, 0.026, 0.004], ice, 0, led)
    }
  }
  for (let i = 0; i < 7; i++)
    panel(pack, [-0.042 + i * 0.014, -0.152, 0.136], [0.006, 0.051, 0.006], alloy, 0, metal)
  for (const s of [-1, 1]) {
    for (const level of [-0.074, 0.024]) {
      panel(pack, [s * 0.112, level, 0.126], [0.009, 0.009, 0.004], smoke)
    }
    const bottle = pivot(pack, [s * 0.19, -0.02, 0.014])
    band(bottle, 0, 0.046, 0.054, 0.322, alloy, metal)
    band(bottle, 0, 0.047, 0.055, 0.252, canvas)
    for (const end of [-1, 1]) {
      band(bottle, end * 0.126, 0.049, 0.057, 0.041, black)
      band(bottle, end * 0.164, 0.037, 0.042, 0.031, rubber)
      panel(pack, [s * 0.147, end * 0.189, 0.11], [0.032, 0.083, 0.049], rubber, 0.009)
      panel(pack, [s * 0.147, end * 0.195, 0.134], [0.022, 0.024, 0.01], alloy, 0.004, metal)
    }
    band(bottle, 0.067, 0.048, 0.057, 0.052, rust)
    panel(pack, [s * 0.099, -0.154, 0.142], [0.042, 0.058, 0.025], smoke, 0.007, metal)
    tube(
      pack,
      [
        [s * 0.1, -0.15, 0.143],
        [s * 0.108, -0.219, 0.166],
        [s * 0.162, -0.299, 0.092],
        [s * 0.223, -0.315, -0.07],
        [s * 0.221, -0.213, -0.176],
      ],
      0.014,
      black,
    )
    panel(pack, [s * 0.169, 0.234, 0.006], [0.05, 0.065, 0.05], black, 0.006)
    const aerial = pivot(pack, [s * 0.169, 0.257, 0.007], [0, 0, -s * 0.2])
    const length = s > 0 ? 0.346 : 0.125
    band(aerial, length / 2, 0.0045, 0.0045, length, rubber)
    band(aerial, length, 0.007, 0.007, 0.032, s > 0 ? rust : black)
  }

  band(torso, 1.487, 0.164, 0.156, 0.081, black)
  band(torso, 1.529, 0.163, 0.16, 0.024, alloy, metal)
  const head = pivot(torso, [0, 1.696, -0.008], [0.085, -0.34, 0.018])
  add(head, new T.SphereGeometry(1, 32, 24).scale(0.188, 0.2, 0.198), bone, shell)
  for (const s of [-1, 1]) {
    const mount = pivot(head, [s * 0.174, -0.014, 0.013], [0, 0, (-s * PI) / 2])
    band(mount, 0, 0.078, 0.078, 0.033, black)
    band(mount, 0.021, 0.064, 0.064, 0.028, alloy, metal)
    band(mount, 0.037, 0.055, 0.055, 0.018, bone)
    band(mount, 0.047, 0.033, 0.033, 0.007, rust)
    band(mount, 0.053, 0.021, 0.021, 0.008, rubber)
    tube(
      head,
      [
        [s * 0.121, -0.069, 0.098],
        [s * 0.094, -0.142, 0.115],
        [s * 0.073, -0.153, 0.154],
        [s * 0.071, -0.209, 0.17],
      ],
      0.012,
      black,
    )
    const side = []
    for (let i = 0; i <= 10; i++) {
      const a = -0.38 + i * 0.21
      side.push([s * 0.084, sin(a) * 0.179, cos(a) * 0.178])
    }
    tube(head, side, 0.006, canvas, shell)
  }
  panel(head, [0, -0.04, 0.184], [0.137, 0.059, 0.033], rubber, 0.011)
  panel(head, [0, -0.04, 0.203], [0.091, 0.012, 0.004], ice, 0, led)
  panel(head, [0, 0.147, -0.13], [0.098, 0.04, 0.078], rubber, 0.009)
  panel(head, [0, 0.151, -0.168], [0.077, 0.017, 0.006], bone, 0, led)

  const visor = visorMaterial(T)
  if (partner) visor.color.setHex(0x095060)
  // Increasing radii form a gasket, a gilt rim and the domed face shield.
  for (const [extent, radius, tint, material] of [
    [1.14, 0.204, black, shell],
    [1.05, 0.21, 0xb08542, metal],
    [1, 0.214, 0xffffff, visor],
  ]) {
    const lens = new T.PlaneGeometry(1, 1, 40, 26)
    const v = lens.attributes.position
    for (let i = 0; i < v.count; i++) {
      const x = v.getX(i) * 2,
        y = v.getY(i) * 2
      const a = x * extent * 1.115 * (1 - 0.13 * y ** 6)
      const b = y * extent * 0.622 * (1 - 0.22 * x ** 6) - 0.044
      const bevel = material !== visor && Math.max(Math.abs(x), Math.abs(y)) === 1
      const r = bevel ? radius - (material === shell ? 0.027 : 0.008) : radius
      v.setXYZ(i, -r * sin(a) * cos(b), r * sin(b), -r * 1.093 * cos(a) * cos(b))
    }
    lens.computeVertexNormals()
    add(head, lens, tint, material)
  }

  const collar = pivot(torso, [0, 1.487, 0], [0.046, 0, -0.093])
  tailored(
    collar,
    [
      [-0.085, 0.148, 0.148],
      [-0.043, 0.193, 0.178],
      [-0.021, 0.204, 0.188],
      [0.015, 0.188, 0.182],
      [0.043, 0.196, 0.18],
      [0.062, 0.145, 0.141],
    ],
    red,
    0.008,
  )

  root.updateMatrixWorld(true)
  const skeleton = new T.Skeleton(bones)
  body.updateMatrixWorld(true)
  const batches = new Map()
  body.traverse((node) => {
    if (!node.isMesh) return
    const geometry = node.geometry.index ? node.geometry.toNonIndexed() : node.geometry
    geometry.applyMatrix4(node.matrixWorld)
    geometry.deleteAttribute('uv')
    const size = geometry.attributes.position.count * 4
    const indices = new Uint16Array(size),
      weights = new Float32Array(size)
    for (let i = 0; i < size; i += 4) {
      indices[i] = node.userData.joint ?? 0
      weights[i] = 1
    }
    geometry.setAttribute('skinIndex', new T.BufferAttribute(indices, 4))
    geometry.setAttribute('skinWeight', new T.BufferAttribute(weights, 4))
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
  for (const [material, parts] of batches) {
    const merged = mergeGeometries(parts)
    if (material === shell || material === fabric) {
      material.map = dust
      weatherSuit(T, merged)
    }
    const mesh = new T.SkinnedMesh(merged, material)
    mesh.bind(skeleton, new T.Matrix4())
    mesh.frustumCulled = false
    mesh.castShadow = material !== led
    mesh.receiveShadow = true
    root.add(mesh)
  }
  const tails = [ribbon(T, spine, 0.986, 0.146, 0, partner), ribbon(T, spine, 0.669, 0.081, 1, partner)]
  root.userData.update = (seconds, phase = 0, dx = 0, dz = 0) => {
    const distance = Math.hypot(dx, dz)
    const traveled = distance * phase ** 2 * (3 - 2 * phase)
    const stride = 1.04,
      cycle = traveled / stride
    const weight = Math.max(0, Math.min(1, traveled * 6, (distance - traveled) * 6))
    const sway = spine.position.set(-0.022 * sin(cycle * PI * 2), -0.041 - 0.018 * cos(cycle * PI * 4), 0)
    sway.multiplyScalar(weight)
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
    for (const wave of tails) wave(seconds)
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
    const shade = 1 - 0.42 * legs - 0.52 * seam - joint
    color.setXYZ(
      i,
      color.getX(i) * shade,
      color.getY(i) * shade * (1 - 0.14 * dust),
      color.getZ(i) * shade * (1 - 0.28 * dust),
    )
  }
}

// An analytic reflection of the ridge and the crossing avoids six extra passes
// for a live cube map. Match the sky to the warm, neutral or cool key light.
function visorMaterial(T) {
  const visor = new T.MeshPhongMaterial({ color: 0x673208, shininess: 82, specular: 0x513213 })
  visor.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      vec3 ray = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
      float coolness = 0.;
      #if NUM_DIR_LIGHTS > 0
        coolness = directionalLights[0].color.b / max(.001, directionalLights[0].color.r);
      #endif
      float moonlit = smoothstep(1., 1.5, coolness);
      float daylight = smoothstep(.36,.68,coolness) * (1.-moonlit);
      float ridge = .105 + .054*sin(ray.x*13.) + .032*sin(ray.x*25. + ray.z*18.) + .013*cos(ray.x*67.);
      float sky = smoothstep(ridge-.016, ridge+.016, ray.y);
      vec3 reflection = mix(vec3(.035,.009,.004), vec3(.89,.44,.12), sky);
      reflection += vec3(.31,.105,.03) * exp(-abs(ray.y)*7.);
      reflection *= exp(-max(ray.y,0.)*2.5);
      reflection = mix(reflection, reflection.bgr * .7, moonlit);
      vec3 sun = normalize(vec3(.052,.061 + daylight*.48,-.99));
      float d = length(ray-sun);
      reflection += (1.-moonlit) * vec3(1.,.62,.2) * (exp(-d*7.) + 4.*exp(-d*36.));
      vec3 portal = ray - normalize(vec3(10.,1.2,-23.));
      float arc = abs(length(portal)-.205);
      if (ray.y > -.065 && (portal.x < 0. || portal.y < .145 || portal.y > .181)) {
        reflection *= .14 + .86 * smoothstep(.012,.026,arc);
        reflection += vec3(1.,.58,.25) * exp(-abs(length(portal)-.188)*170.);
      }
      float rim = pow(1. - clamp(dot(normal, normalize(vViewPosition)),0.,1.), 4.);
      outgoingLight = outgoingLight * .42 + reflection * (.35 + reflectedLight.indirectDiffuse * 2.) + rim*.28;
      #include <opaque_fragment>
    `,
    )
  }
  return visor
}

// World time is supplied by the timeline, so a scrub or export reproduces a pose.
function ribbon(T, root, length, width, layer, partner) {
  const geometry = new T.PlaneGeometry(1, 1, 42, 6)
  const pos = geometry.attributes.position,
    uv = geometry.attributes.uv
  const colors = []
  for (let i = 0; i < pos.count; i++) {
    const hem = Math.abs(uv.getY(i) - 0.5) > 0.47
    const color = new T.Color(partner ? (layer ? 0x09a5c2 : 0x22f1fa) : layer ? 0xdf1e07 : 0xff320b)
    color.multiplyScalar((hem ? 0.64 : 1) * Math.min(1, 0.49 + 1.8 * uv.getX(i)))
    colors.push(color.r, color.g, color.b)
  }
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  const mat = new T.MeshStandardMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    roughness: 0.96,
    emissive: partner ? 0x002b35 : 0x540400,
  })
  const mesh = new T.Mesh(geometry, mat)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.frustumCulled = false
  root.add(mesh)
  return (t) => {
    for (let i = 0; i < pos.count; i++) {
      const u = uv.getX(i),
        v = uv.getY(i) - 0.5
      const phase = u * 9.8 - t * 3.5 + 0.36 * layer
      const wave = u * Math.sin(phase)
      const twist = 0.2 + 0.77 * Math.sin(phase * 0.82) + layer * 0.12
      const edge = v * width * (0.56 + Math.sin(u * 2.8) * 0.47)
      const tip = u ** 9 * (v * 0.09 - 0.024 * Math.cos(17 * v))
      pos.setXYZ(
        i,
        -0.105 - u * length + tip + edge * 0.15,
        1.506 - u * (0.131 + layer * 0.184) + wave * 0.086 + edge * Math.cos(twist),
        0.123 +
          u * (0.23 + layer * 0.12) +
          u * 0.079 * Math.cos(phase) +
          edge * Math.sin(twist) +
          0.012 * Math.sin(phase + 11 * v),
      )
    }
    pos.needsUpdate = true
    geometry.computeVertexNormals()
  }
}
