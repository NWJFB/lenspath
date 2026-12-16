import * as T from 'three'
import { sampleCount } from './track.js'

// Local axes are Y along a link, Z toward its front. Coordinates are metres.
// Each rigid shell has its own joint. Only the long shells stretch, never the
// joint bearings or descendants, so rotating a bent elbow cannot shear a hand.
const vec = (...v) => new T.Vector3(...v)
const X = vec(1, 0, 0),
  Y = vec(0, 1, 0),
  Z = vec(0, 0, 1)
const clamp = T.MathUtils.clamp
const sub = (a, b) => a.clone().sub(b)
const mix = (a, b, t = 0.5) => a.clone().lerp(b, t)
const unit = (v, backup) => (v.lengthSq() > 1e-8 ? v.normalize() : backup.clone())
const project = (v, n) => v.clone().addScaledVector(n, -n.dot(v))
const rot = (x, y, z) => new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z))
const axis = (q, a) => a.clone().applyQuaternion(q)

function orientation(up, side, front = Z) {
  const y = unit(up, Y)
  const x = project(side, y)
  if (x.lengthSq() < 1e-6) x.crossVectors(y, front)
  if (x.lengthSq() < 1e-6) x.crossVectors(y, Math.abs(y.x) < 0.7 ? X : Y)
  x.normalize()
  return rot(x, y, vec().crossVectors(x, y))
}

// A neutral bind pose provides the app and Blender with a 1.80 m standing
// reference, regardless of whether the recording begins crouched or airborne.
function standing() {
  const points = Array.from({ length: 33 }, () => [0, 1.67, 0])
  points[0] = [0, 1.664, 0.105]
  for (const i of [0, 1]) {
    const s = i ? -1 : 1
    points[2 + 3 * i] = [s * 0.033, 1.69, 0.078]
    points[7 + i] = [s * 0.075, 1.664, 0]
    points[11 + i] = [s * 0.2, 1.47, 0]
    points[13 + i] = [s * 0.307, 1.175, 0]
    points[15 + i] = [s * 0.378, 0.935, 0.042]
    points[17 + i] = [s * 0.398, 0.829, 0.014]
    points[19 + i] = [s * 0.398, 0.829, 0.081]
    points[21 + i] = [s * 0.392, 0.86, 0.096]
    points[23 + i] = [s * 0.102, 0.94, 0]
    points[25 + i] = [s * 0.116, 0.507, 0.019]
    points[27 + i] = [s * 0.125, 0.082, -0.0635]
    points[29 + i] = [s * 0.125, 0, -0.0985]
    points[31 + i] = [s * 0.125, 0, 0.0915]
  }
  return points
}

// Recover an anatomical frame at each joint. MediaPipe indices are left,
// right pairs, with +X pointing screen right and +Z toward the camera.
function solve(frame, previous) {
  const points = frame.map((p) => vec(...p))
  const pose = {}
  const place = (name, parent, p, q, s = vec(1, 1, 1)) => {
    pose[name] = { parent, p, q, s }
  }
  const hips = mix(points[23], points[24])
  const shoulders = mix(points[11], points[12])
  const span = sub(shoulders, hips)
  const length = clamp(span.length() / 0.53, 0.4, 1.55)
  const up = unit(span.clone(), Y)
  const shoulderLine = sub(points[11], points[12])
  const hipLine = sub(points[23], points[24])
  const chest = orientation(up, shoulderLine)
  const pelvis = orientation(up, hipLine, axis(chest, Z))
  const trunk = pelvis.clone().slerp(chest, 0.55)
  const width = clamp(shoulderLine.length() / 0.4, 0.77, 1.19)
  const hipWidth = clamp(hipLine.length() / 0.204, 0.8, 1.22)
  place('Hips', null, hips, pelvis, vec(hipWidth, length, 1))
  place('Spine', 'Hips', hips, trunk, vec((width + hipWidth) / 2, length, 1))
  place('Chest', 'Spine', mix(hips, shoulders, 0.42), chest, vec(width, length, 1))

  const ears = mix(points[7], points[8])
  const eyes = mix(points[2], points[5])
  const headX = unit(sub(points[7], points[8]), axis(chest, X))
  const gaze = unit(project(sub(points[0], ears), headX), axis(chest, Z))
  const headY = unit(vec().crossVectors(gaze, headX), up)
  // Keep the cranium over the ears even as the head turns. The small eye
  // contribution reduces vertical jitter in foreshortened profile views.
  const skull = ears
    .clone()
    .addScaledVector(headY, clamp(sub(eyes, ears).dot(headY) - 0.026, -0.02, 0.02) * 0.4)
  const neck = sub(skull, shoulders)
  place(
    'Neck',
    'Chest',
    shoulders,
    orientation(neck.clone(), shoulderLine),
    vec(1, clamp(neck.length() / 0.194, 0.35, 1.8), 1),
  )
  place('Head', 'Neck', skull, orientation(headY, headX, gaze))

  function link(name, parent, start, end, front, standard) {
    const delta = sub(end, start)
    const dir = unit(delta.clone(), vec(0, -1, 0))
    const side = vec().crossVectors(dir, front)
    const prev = previous?.[name]
    if (prev) {
      const last = project(axis(prev.q, X), dir)
      if (side.dot(last) < 0) side.negate()
      if (side.length() < 0.25) side.lerp(last, 1 - side.length() * 4)
    }
    place(
      name,
      parent,
      start,
      orientation(dir, side, front),
      vec(1, clamp(delta.length() / standard, 0.12, 1.85), 1),
    )
  }
  for (const i of [0, 1]) {
    const side = i ? '_R' : '_L'
    const arm = 'UpperArm' + side,
      fore = 'Forearm' + side
    const thigh = 'Thigh' + side,
      shin = 'Shin' + side
    const shoulder = points[11 + i],
      elbow = points[13 + i],
      wrist = points[15 + i]
    const pinky = points[17 + i],
      finger = points[19 + i],
      thumb = points[21 + i]
    const hip = points[23 + i],
      knee = points[25 + i],
      ankle = points[27 + i]
    const heel = points[29 + i],
      toe = points[31 + i]
    const forward = axis(chest, Z)
    place('Shoulder' + side, 'Chest', shoulder, chest)
    link(arm, 'Shoulder' + side, shoulder, elbow, forward, 0.315)
    link(fore, arm, elbow, wrist, forward, 0.26)
    const palm = unit(sub(mix(pinky, finger), wrist), axis(pose[fore].q, Y))
    const across = sub(finger, pinky).addScaledVector(sub(thumb, wrist), 0.42)
    place('Hand' + side, fore, wrist, orientation(palm, unit(across, forward)))

    const footDir = unit(sub(toe, heel), axis(pelvis, Z))
    const footX = unit(vec().crossVectors(Y, footDir), axis(pelvis, X))
    const footUp = unit(vec().crossVectors(footDir, footX), Y)
    const footQ = orientation(footUp, footX)
    // Anchor the lower end of the sole to the measured heel/toe line. The
    // absolute contact level is retained, including the flight phase of a jump.
    const foot = ankle.clone()
    const lowest = Math.min(-0.073 * footDir.y, 0.192 * footDir.y) - 0.082 * footUp.y
    foot.y = Math.min(heel.y, toe.y) - lowest
    const front = axis(pelvis, Z)
    link(thigh, 'Hips', hip, knee, front, 0.434)
    link(shin, thigh, knee, foot, front, 0.429)
    place('Foot' + side, shin, foot, footQ)
  }
  return pose
}

const white = 0xf4f5f3,
  pearl = 0xdde2e4,
  shadow = 0xb2bdc5,
  alloy = 0x89959f,
  gasket = 0x414d59,
  core = 0x5a6874,
  amber = 0xff762c

// Build one indexed, vertex-coloured skin. Cross sections describe the
// asymmetric profiles of the actual parts rather than a set of stick capsules.
function sculpt(joints) {
  const positions = [],
    normals = [],
    indices = [],
    colors = [],
    bones = [],
    weights = []
  let joint
  const part = (name) => {
    joint = joints.findIndex((j) => j.name === name)
  }
  function append(g, color, offset = [0, 0, 0], turn = new T.Quaternion()) {
    const { p, q } = joints[joint]
    const start = positions.length / 3
    const rgb = new T.Color(color).toArray().map((c) => Math.round(c * 255))
    const position = g.getAttribute('position'),
      normal = g.getAttribute('normal')
    const a = vec(),
      b = vec(),
      t = vec(...offset)
    for (let i = 0; i < position.count; i++) {
      a.fromBufferAttribute(position, i).applyQuaternion(turn).add(t).applyQuaternion(q).add(p)
      b.fromBufferAttribute(normal, i).applyQuaternion(turn).applyQuaternion(q)
      positions.push(a.x, a.y, a.z)
      normals.push(b.x, b.y, b.z)
      colors.push(...rgb, 255)
      bones.push(joint, 0, 0, 0)
      weights.push(255, 0, 0, 0)
    }
    for (const i of g.index.array) indices.push(start + i)
    g.dispose()
  }
  function ball(c, xyz, radii, segments = 18) {
    append(new T.SphereGeometry(1, segments, 12).scale(...radii), c, xyz)
  }
  function tube(c, from, to, r1, r2 = r1, n = 16) {
    const a = vec(...from),
      b = vec(...to)
    const direction = sub(b, a)
    append(
      new T.CylinderGeometry(r2, r1, direction.length(), n),
      c,
      mix(a, b).toArray(),
      new T.Quaternion().setFromUnitVectors(Y, direction.normalize()),
    )
  }
  // [height, half-width, half-depth, front shift, lateral shift] in local space.
  function shell(c, rows, power = 0.92, n = 24) {
    const coords = [],
      faces = []
    const round = (x) => Math.sign(x) * Math.abs(x) ** power
    for (const [j, [y, w, d, z = 0, x = 0]] of rows.entries()) {
      for (let k = 0; k < n; k++) {
        const angle = (2 * Math.PI * k) / n
        coords.push(x + w * round(Math.sin(angle)), y, z + d * round(Math.cos(angle)))
        const a = j * n + k,
          b = j * n + ((k + 1) % n)
        if (j) faces.push(a - n, b - n, a, b - n, b, a)
      }
    }
    const top = (rows.length - 1) * n
    for (let i = 1; i < n - 1; i++) faces.push(0, i + 1, i, top, top + i, top + i + 1)
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(coords, 3))
    g.setIndex(faces)
    g.computeVertexNormals()
    append(g, c)
  }
  function seam(y, w, d, z = 0, color = alloy, h = 0.009) {
    shell(color, [
      [y - h / 2, w * 0.98, d * 0.98, z],
      [y - h * 0.33, w, d, z],
      [y + h * 0.33, w, d, z],
      [y + h / 2, w * 0.98, d * 0.98, z],
    ])
  }
  function bearing(size) {
    ball(core, [0, 0, 0], [size, size * 0.94, size])
    for (const side of [-1, 1]) {
      const disc = (a, b, r, c) =>
        tube(c, [side * a * size, 0, 0], [side * b * size, 0, 0], r * size, r * size, 24)
      disc(0.74, 0.94, 0.62, gasket)
      disc(0.92, 0.99, 0.51, shadow)
      disc(0.98, 1.02, 0.36, pearl)
      disc(1.015, 1.04, 0.14, amber)
    }
  }

  part('Hips')
  shell(
    pearl,
    [
      [-0.098, 0.042, 0.044, 0],
      [-0.083, 0.071, 0.072, -0.006],
      [-0.053, 0.126, 0.105, -0.012],
      [-0.013, 0.16, 0.116, -0.014],
      [0.03, 0.168, 0.117, -0.013],
      [0.068, 0.16, 0.107, -0.007],
      [0.094, 0.149, 0.098],
      [0.105, 0.136, 0.093],
    ],
    0.85,
    32,
  )
  seam(0.102, 0.138, 0.094, 0, gasket, 0.012)
  part('Spine')
  shell(core, [
    [0.095, 0.122, 0.08],
    [0.206, 0.12, 0.083],
    [0.26, 0.129, 0.091],
  ])
  for (const [y, w, d] of [
    [0.11, 0.137, 0.094],
    [0.155, 0.132, 0.092],
    [0.2, 0.137, 0.098],
  ]) {
    shell(
      y === 0.155 ? pearl : white,
      [
        [y, w - 0.008, d - 0.005],
        [y + 0.006, w, d],
        [y + 0.025, w, d],
        [y + 0.036, w - 0.005, d - 0.004],
        [y + 0.039, w - 0.011, d - 0.01],
      ],
      0.9,
    )
  }
  part('Chest')
  shell(
    white,
    [
      [0.01, 0.13, 0.09],
      [0.025, 0.14, 0.098],
      [0.078, 0.155, 0.108, 0.005],
      [0.148, 0.17, 0.123, 0.009],
      [0.19, 0.181, 0.127, 0.006],
      [0.232, 0.19, 0.121, 0.003],
      [0.267, 0.199, 0.111, 0],
      [0.293, 0.201, 0.097, -0.002],
      [0.312, 0.186, 0.08, -0.004],
      [0.327, 0.136, 0.069, -0.006],
      [0.349, 0.084, 0.06, -0.003],
      [0.353, 0.065, 0.055],
    ],
    0.91,
    36,
  )
  seam(0.025, 0.142, 0.099, 0, shadow, 0.008)
  // Twin enamel registration stripes on the sternum, matching the knee pins.
  for (const s of [-1, 1]) {
    tube(s === 1 ? amber : alloy, [s * 0.006, 0.184, 0.133], [s * 0.006, 0.223, 0.126], 0.004, 0.004, 10)
    tube(shadow, [s * 0.009, 0.172, -0.111], [s * 0.009, 0.275, -0.11], 0.004)
  }
  part('Neck')
  shell(core, [
    [0.017, 0.064, 0.063],
    [0.055, 0.052, 0.055],
    [0.1, 0.045, 0.051],
    [0.163, 0.056, 0.06],
  ])
  seam(0.054, 0.059, 0.058, 0, alloy, 0.011)
  seam(0.075, 0.052, 0.055, 0, pearl, 0.017)
  seam(0.096, 0.05, 0.053, 0, shadow, 0.012)
  part('Head')
  shell(
    white,
    [
      [-0.108, 0.025, 0.028, 0.044],
      [-0.104, 0.037, 0.042, 0.036],
      [-0.091, 0.05, 0.061, 0.023],
      [-0.07, 0.062, 0.075, 0.014],
      [-0.04, 0.072, 0.088, 0.007],
      [-0.015, 0.076, 0.096, 0.003],
      [0.023, 0.079, 0.102, 0],
      [0.057, 0.081, 0.1, -0.004],
      [0.083, 0.076, 0.091, -0.006],
      [0.102, 0.066, 0.079, -0.007],
      [0.117, 0.053, 0.063, -0.006],
      [0.129, 0.033, 0.041, -0.004],
      [0.134, 0.017, 0.021, -0.002],
      [0.136, 0.005, 0.006, 0],
    ],
    0.92,
    40,
  )
  for (const s of [-1, 1]) {
    tube(shadow, [s * 0.069, 0.002, -0.008], [s * 0.079, 0.002, -0.008], 0.026, 0.021, 24)
    tube(pearl, [s * 0.078, 0.002, -0.008], [s * 0.081, 0.002, -0.008], 0.019, 0.016, 24)
    tube(amber, [s * 0.08, 0.002, -0.008], [s * 0.082, 0.002, -0.008], 0.006, 0.006, 20)
  }

  for (const [tag, s] of [
    ['_L', 1],
    ['_R', -1],
  ]) {
    part('Shoulder' + tag)
    ball(core, [0, 0, 0], [0.059, 0.058, 0.061])
    part('UpperArm' + tag)
    shell(white, [
      [-0.061, 0.018, 0.019],
      [-0.051, 0.044, 0.044],
      [-0.028, 0.064, 0.065],
      [0.008, 0.071, 0.074],
      [0.05, 0.069, 0.073],
      [0.088, 0.06, 0.063],
      [0.126, 0.055, 0.06, 0.004],
      [0.17, 0.053, 0.063, 0.004],
      [0.212, 0.05, 0.057],
      [0.253, 0.043, 0.048, -0.003],
      [0.274, 0.041, 0.043],
      [0.28, 0.039, 0.039],
    ])
    seam(0.276, 0.042, 0.043, 0, alloy)
    seam(0.092, 0.061, 0.063, 0, shadow, 0.006)
    part('Forearm' + tag)
    bearing(0.045)
    shell(pearl, [
      [0.025, 0.035, 0.036],
      [0.042, 0.045, 0.046],
      [0.072, 0.05, 0.051, -0.002],
      [0.105, 0.048, 0.047],
      [0.162, 0.039, 0.039],
      [0.21, 0.031, 0.032],
      [0.236, 0.029, 0.03],
    ])
    seam(0.221, 0.032, 0.033, 0, white, 0.016)
    seam(0.238, 0.03, 0.031, 0, gasket, 0.012)
    seam(0.246, 0.029, 0.029, 0, amber, 0.005)
    part('Hand' + tag)
    ball(alloy, [0, 0, 0], [0.029, 0.028, 0.024])
    shell(
      white,
      [
        [0.006, 0.027, 0.021],
        [0.033, 0.037, 0.025],
        [0.066, 0.044, 0.02],
        [0.087, 0.042, 0.017],
        [0.094, 0.038, 0.014],
      ],
      0.77,
      18,
    )
    for (const [k, len] of [0.063, 0.077, 0.085, 0.078].entries()) {
      const x = (k - 1.5) * 0.02,
        end = x * 1.06
      const mid = [x, 0.085 + 0.54 * len, -s * 0.006]
      tube(white, [x, 0.085, 0], mid, 0.01, 0.009)
      ball(shadow, mid, [0.009, 0.01, 0.009], 10)
      const tip = [end, 0.085 + len, -s * 0.018]
      tube(pearl, mid, tip, 0.0088, 0.0076)
      ball(pearl, tip, [0.0076, 0.0076, 0.0076], 10)
    }
    const knuckle = [0.055, 0.063, -s * 0.017],
      tip = [0.06, 0.095, -s * 0.024]
    tube(white, [0.026, 0.029, 0], knuckle, 0.016, 0.012)
    ball(shadow, knuckle, [0.012, 0.012, 0.012], 12)
    tube(white, knuckle, tip, 0.011, 0.009)
    ball(white, tip, [0.009, 0.009, 0.009], 12)

    part('Thigh' + tag)
    ball(core, [0, 0, 0], [0.075, 0.074, 0.074])
    shell(
      white,
      [
        [-0.016, 0.068, 0.069],
        [0.014, 0.083, 0.091, -0.008],
        [0.061, 0.092, 0.106, -0.01],
        [0.117, 0.089, 0.103, -0.003],
        [0.163, 0.085, 0.099, 0.008],
        [0.22, 0.078, 0.091, 0.012],
        [0.264, 0.071, 0.082, 0.011],
        [0.317, 0.062, 0.071, 0.009],
        [0.363, 0.057, 0.063, 0.005],
        [0.383, 0.054, 0.056, 0.004],
        [0.393, 0.049, 0.049, 0.004],
      ],
      0.9,
      28,
    )
    seam(0.382, 0.055, 0.058, 0.004, shadow, 0.012)
    part('Shin' + tag)
    bearing(0.056)
    ball(pearl, [0, 0.005, 0.044], [0.044, 0.049, 0.022])
    shell(
      white,
      [
        [0.037, 0.048, 0.046],
        [0.057, 0.054, 0.056, -0.002],
        [0.095, 0.06, 0.065, -0.008],
        [0.139, 0.062, 0.069, -0.014],
        [0.178, 0.059, 0.065, -0.014],
        [0.232, 0.05, 0.056, -0.01],
        [0.288, 0.041, 0.044, -0.006],
        [0.348, 0.034, 0.035],
        [0.388, 0.033, 0.033],
      ],
      0.89,
    )
    seam(0.377, 0.035, 0.035, 0, shadow, 0.017)
    seam(0.39, 0.034, 0.034, 0, gasket, 0.009)
    part('Foot' + tag)
    ball(core, [0, 0, 0], [0.037, 0.043, 0.041])
    shell(
      pearl,
      [
        [-0.073, 0.053, 0.131, 0.0595],
        [-0.058, 0.053, 0.129, 0.059],
        [-0.043, 0.052, 0.125, 0.057],
        [-0.03, 0.048, 0.099, 0.035],
        [-0.009, 0.044, 0.068, 0.006],
        [0.007, 0.042, 0.05, -0.005],
        [0.015, 0.04, 0.042],
      ],
      0.68,
      28,
    )
    shell(
      core,
      [
        [-0.082, 0.05, 0.1325, 0.0595],
        [-0.079, 0.055, 0.133, 0.0595],
        [-0.071, 0.055, 0.132, 0.0595],
        [-0.068, 0.052, 0.131, 0.0595],
      ],
      0.68,
      28,
    )
    tube(amber, [0, -0.05, -0.065], [0, -0.05, -0.071], 0.011, 0.011)
  }
  return { positions, normals, indices, colors, bones, weights }
}

// Write GLB 2.0 directly: one skin, one PBR material and one baked clip. This
// keeps the exporter independent of FileReader, network resources and textures.
function pack(bind, poses, times) {
  const names = Object.keys(bind)
  const joints = names.flatMap((name) => [
    { ...bind[name], name: name + '_pivot' },
    { ...bind[name], name },
  ])
  const mesh = sculpt(joints)
  const nodes = []
  const doc = {
    asset: { version: '2.0', generator: 'Lenspath' },
    scene: 0,
    scenes: [{ nodes: [0, joints.length] }],
    nodes,
    meshes: [],
    accessors: [],
    bufferViews: [],
    materials: [
      { name: 'Porcelain', pbrMetallicRoughness: { metallicFactor: 0.065, roughnessFactor: 0.49 } },
    ],
    skins: [],
    animations: [],
    buffers: [],
  }
  const chunks = []
  let length = 0
  function accessor(type, values, extras = {}) {
    const itemSize = { SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16 }[type]
    const componentType =
      values instanceof Float32Array
        ? 5126
        : values instanceof Uint8Array
          ? 5121
          : values instanceof Uint16Array
            ? 5123
            : 5125
    const bufferView = doc.bufferViews.length
    doc.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: values.byteLength })
    doc.accessors.push({ bufferView, componentType, type, count: values.length / itemSize, ...extras })
    chunks.push(new Uint8Array(values.buffer, values.byteOffset, values.byteLength))
    length += Math.ceil(values.byteLength / 4) * 4
    return doc.accessors.length - 1
  }
  const positions = new Float32Array(mesh.positions)
  const box = new T.Box3().setFromArray(positions)
  const attrs = {
    POSITION: accessor('VEC3', positions, { min: box.min.toArray(), max: box.max.toArray() }),
    NORMAL: accessor('VEC3', new Float32Array(mesh.normals)),
    COLOR_0: accessor('VEC4', new Uint8Array(mesh.colors), { normalized: true }),
    JOINTS_0: accessor('VEC4', new Uint8Array(mesh.bones)),
    WEIGHTS_0: accessor('VEC4', new Uint8Array(mesh.weights), { normalized: true }),
  }
  const indices = accessor(
    'SCALAR',
    positions.length / 3 < 65536 ? new Uint16Array(mesh.indices) : new Uint32Array(mesh.indices),
  )
  for (const index of Object.values(attrs)) doc.bufferViews[doc.accessors[index].bufferView].target = 34962
  doc.bufferViews[doc.accessors[indices].bufferView].target = 34963
  doc.meshes.push({ name: 'Motion study', primitives: [{ attributes: attrs, indices, material: 0 }] })
  const inverse = joints.flatMap((j) =>
    new T.Matrix4()
      .compose(j.p, j.q, vec(1, 1, 1))
      .invert()
      .toArray(),
  )
  doc.skins.push({
    skeleton: 0,
    joints: joints.map((_, i) => i),
    inverseBindMatrices: accessor('MAT4', new Float32Array(inverse)),
  })
  const clock = new Float32Array(times)
  const input = accessor('SCALAR', clock, { min: [0], max: [clock.at(-1)] })
  const clip = { name: 'Performance', channels: [], samplers: [] }
  function channel(node, path, values) {
    const output = accessor(path === 'rotation' ? 'VEC4' : 'VEC3', new Float32Array(values))
    clip.channels.push({ sampler: clip.samplers.length, target: { node, path } })
    clip.samplers.push({ input, output, interpolation: 'LINEAR' })
  }
  for (const [i, name] of names.entries()) {
    const local = (pose) => {
      const { p, q, s, parent } = pose[name]
      if (!parent) return { p, q, s }
      const base = pose[parent],
        inv = base.q.clone().invert()
      return { p: sub(p, base.p).applyQuaternion(inv), q: inv.clone().multiply(q), s }
    }
    const rest = local(bind)
    const index = 2 * i
    nodes.push({ name, translation: rest.p.toArray(), rotation: rest.q.toArray(), children: [index + 1] })
    nodes.push({ name: name + '_shell' })
    if (bind[name].parent) nodes[2 * names.indexOf(bind[name].parent)].children.push(index)
    const positions = [],
      rotations = [],
      scales = []
    let previous
    for (const pose of poses) {
      const { p, q, s } = local(pose)
      // q and -q are the same orientation. Keep consecutive keys in the
      // same quaternion hemisphere for readers that interpolate components.
      const sign = previous && previous.dot(q) < 0 ? -1 : 1
      previous = new T.Quaternion(q.x * sign, q.y * sign, q.z * sign, q.w * sign).normalize()
      positions.push(...p.toArray())
      rotations.push(...previous.toArray())
      scales.push(...s.toArray())
    }
    channel(index, 'translation', positions)
    channel(index, 'rotation', rotations)
    if (scales.some((s) => Math.abs(s - 1) > 1e-6)) channel(index + 1, 'scale', scales)
  }
  nodes.push({ name: 'Mannequin', mesh: 0, skin: 0 })
  doc.animations.push(clip)
  doc.buffers.push({ byteLength: length })
  const json = new TextEncoder().encode(JSON.stringify(doc))
  const padded = Math.ceil(json.length / 4) * 4
  const out = new Uint8Array(28 + padded + length)
  new Uint32Array(out.buffer, 0, 5).set([0x46546c67, 2, out.length, padded, 0x4e4f534a])
  out.fill(32, 20, 20 + padded)
  out.set(json, 20)
  new Uint32Array(out.buffer, 20 + padded, 2).set([length, 0x004e4942])
  let offset = 28 + padded
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += Math.ceil(chunk.length / 4) * 4
  }
  return out.buffer
}

export async function mannequinGLB(track) {
  const { duration, fps = 12, frames } = track ?? {}
  const count = sampleCount(duration, fps)
  if (!Array.isArray(frames) || frames.length !== count) throw Error('动作帧数与时长不一致，请重新提取。')
  const bind = solve(standing())
  const poses = [],
    times = []
  for (const [index, frame] of frames.entries()) {
    if (
      !Array.isArray(frame) ||
      frame.length !== 33 ||
      !frame.every(
        (p) =>
          Array.isArray(p) && p.length === 3 && p.every((v) => Number.isFinite(v) && Math.abs(v) <= 1000),
      )
    )
      throw Error('动作骨架必须包含 33 个有效空间坐标。')
    poses.push(solve(frame, poses.at(-1)))
    times.push(index / fps)
  }
  // Hold the final sample only to the actual cut, even for half an interval.
  poses.push(poses.at(-1))
  times.push(duration)
  return pack(bind, poses, times)
}
