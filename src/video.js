import { ArrayBufferTarget as MP4Target, Muxer as MP4Muxer } from 'mp4-muxer'
import { ArrayBufferTarget as WebMTarget, Muxer as WebMMuxer } from 'webm-muxer'
import { aspects, locate, pose, total } from './model.js'

const fps = 24
const timestamp = (i) => Math.round((i * 1e6) / fps)
const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0))

function size(aspect, extent) {
  const ratio = aspects[aspect]
  if (!Number.isFinite(ratio) || !Number.isInteger(extent) || extent < 64 || extent > 1920)
    throw Error('无效的视频画幅或尺寸')
  // Match the stage's rounding, then trim at most one pixel for 4:2:0 chroma.
  const even = (x) => Math.floor(Math.round(x) / 2) * 2
  return { width: even(extent * Math.min(1, ratio)), height: even(extent / Math.max(1, ratio)) }
}

export async function videoSupport(aspect, extent = 1280, format = 'auto') {
  if (!globalThis.VideoEncoder?.isConfigSupported || !globalThis.VideoFrame) return null
  const { width, height } = size(aspect, extent)
  const large = Math.ceil(width / 16) * Math.ceil(height / 16) > 8192
  const options = {
    mp4: { codec: large ? 'avc1.420032' : 'avc1.420028', avc: { format: 'avc' } },
    webm: { codec: large ? 'vp09.00.50.08' : 'vp09.00.41.08' },
  }
  for (const [candidate, settings] of Object.entries(options)) {
    if (format !== 'auto' && candidate !== format) continue
    const config = {
      ...settings,
      width,
      height,
      framerate: fps,
      latencyMode: 'quality',
      bitrate: Math.min(18000000, Math.max(1200000, width * height * 6)),
    }
    // Some browsers reject unrecognized codec identifiers instead of returning supported=false.
    try {
      if ((await VideoEncoder.isConfigSupported(config)).supported)
        return { format: candidate, width, height, config }
    } catch {
      /* Try the next container. */
    }
  }
  return null
}

// webm-muxer 5.1.4 writes the last presentation time as Segment Duration,
// excluding the final frame. Only touch its known float64 header in millisecond units.
function completeWebM(buffer, frames) {
  const view = new DataView(buffer)
  const last = Math.round(timestamp(frames - 1) / 1000)
  for (let i = 0; i + 11 <= Math.min(view.byteLength, 512); i++) {
    if (view.getUint16(i) === 0x4489 && view.getUint8(i + 2) === 0x88 && view.getFloat64(i + 3) === last) {
      view.setFloat64(i + 3, (frames * 1000) / fps)
      return
    }
  }
}

export async function renderVideo(
  project,
  snapshot,
  { extent = 1280, signal, onProgress, format = 'auto' } = {},
) {
  signal?.throwIfAborted()
  const copy = structuredClone(project)
  const spec = await videoSupport(copy.aspect, extent, format)
  signal?.throwIfAborted()
  if (!spec) throw Error('当前浏览器不支持此视频编码，请尝试新版 Chrome 或 Edge。')
  const { width, height, config } = spec
  const frames = Math.round(total(copy) * fps)
  const mp4 = spec.format === 'mp4'
  const video = { width, height, frameRate: fps }
  const muxer = mp4
    ? new MP4Muxer({
        target: new MP4Target(),
        video: { ...video, codec: 'avc' },
        fastStart: { expectedVideoChunks: frames },
      })
    : new WebMMuxer({ target: new WebMTarget(), video: { ...video, codec: 'V_VP9' } })
  let written = 0,
    failure,
    crop
  const encoder = new VideoEncoder({
    output(chunk, metadata) {
      if (failure) return
      try {
        if (mp4) muxer.addVideoChunk(chunk, metadata)
        else muxer.addVideoChunk(chunk, metadata, Math.round(chunk.timestamp / 1000) * 1000)
        written++
      } catch (error) {
        failure = error
      }
    },
    error(error) {
      failure = error
    },
  })
  function close() {
    if (encoder.state !== 'closed') encoder.close()
  }
  function check() {
    signal?.throwIfAborted()
    if (failure) throw failure
  }
  signal?.addEventListener('abort', close)
  try {
    encoder.configure(config)
    let lastYield = performance.now(),
      previous = -1
    for (let i = 0; i < frames; i++) {
      check()
      // Keep raw frame memory bounded and allow the UI to process a cancel click.
      if (encoder.encodeQueueSize >= 4 || performance.now() - lastYield >= 32) {
        const deadline = performance.now() + 30000
        do {
          await nextTask()
          check()
          if (performance.now() > deadline && encoder.encodeQueueSize >= 4) throw Error('视频编码超时')
        } while (encoder.encodeQueueSize >= 4)
        lastYield = performance.now()
      }
      const elapsed = i / fps
      const { index, phase } = locate(copy.shots, elapsed)
      let canvas = snapshot(copy.shots[index], phase, copy.aspect, elapsed, extent)
      if (canvas.width !== width || canvas.height !== height) {
        if (!crop) {
          crop = document.createElement('canvas')
          crop.width = width
          crop.height = height
        }
        crop.getContext('2d', { alpha: false }).drawImage(canvas, 0, 0)
        canvas = crop
      }
      const frame = new VideoFrame(canvas, {
        timestamp: timestamp(i),
        duration: timestamp(i + 1) - timestamp(i),
      })
      try {
        encoder.encode(frame, { keyFrame: previous !== index || i % (2 * fps) === 0 })
      } finally {
        frame.close()
      }
      previous = index
      onProgress?.(i + 1, frames)
    }
    check()
    await encoder.flush()
    check()
    if (written !== frames) throw Error('编码帧数与时间线不符，请降低分辨率重试。')
    muxer.finalize()
    const buffer = muxer.target.buffer
    if (!mp4) completeWebM(buffer, frames)
    const blob = new Blob([buffer], { type: 'video/' + spec.format })
    return { blob, format: spec.format, frames, width, height }
  } catch (error) {
    check()
    throw error
  } finally {
    signal?.removeEventListener('abort', close)
    close()
  }
}

export function exportBlender(project) {
  const { width, height } = size(project.aspect, 1920)
  const sensor = Math.min(20.25, 36 / aspects[project.aspect])
  const keys = [],
    markers = []
  const xyz = ([x, y, z]) => [x, -z, y]
  const frames = Math.round(total(project) * fps)
  let previous = -1
  for (let i = 0; i < frames; i++) {
    const { index, phase } = locate(project.shots, i / fps)
    const shot = project.shots[index]
    if (previous !== index) markers.push([i + 1, shot.name])
    previous = index
    const { eye, target, fov } = pose(shot, phase, project.aspect)
    keys.push([xyz(eye), xyz(target), sensor / (2 * Math.tan((fov * Math.PI) / 360))])
  }
  // Encode names as data only. The outer string literal safely escapes quotes and backslashes.
  const payload = JSON.stringify({ title: project.title, width, height, fps, sensor, markers, keys })
  return `# Lenspath | Blender Scripting > Run Script. Creates a separate camera-only scene.
# Positions are metres. Three.js (x, y, z) becomes Blender (x, -z, y).
# Frame 1 corresponds to t=0. Each cut starts on the frame of its timeline marker.
import bpy
import json
from mathutils import Vector

data = json.loads(${JSON.stringify(payload)})
scene = bpy.data.scenes.new("Lenspath - " + data["title"])
scene.unit_settings.system = "METRIC"
scene.render.fps = data["fps"]
scene.render.fps_base = 1.0
scene.render.resolution_x = data["width"]
scene.render.resolution_y = data["height"]
scene.render.resolution_percentage = 100
scene.frame_start = 1
scene.frame_end = len(data["keys"])
lens = bpy.data.cameras.new("Lenspath")
lens.sensor_fit = "VERTICAL"
lens.sensor_height = data["sensor"]
camera = bpy.data.objects.new("Lenspath", lens)
camera.rotation_mode = "QUATERNION"
scene.collection.objects.link(camera)
scene.camera = camera
previous = None
for i, (eye, target, focal) in enumerate(data["keys"], 1):
    camera.location = eye
    direction = Vector(target) - Vector(eye)
    q = direction.to_track_quat("-Z", "Y")
    if previous is not None and previous.dot(q) < 0:
        q.negate()
    previous = q
    camera.rotation_quaternion = q
    lens.lens = focal
    camera.keyframe_insert(data_path="location", frame=i)
    camera.keyframe_insert(data_path="rotation_quaternion", frame=i)
    lens.keyframe_insert(data_path="lens", frame=i)
for i, name in data["markers"]:
    scene.timeline_markers.new(name, frame=i)
scene.frame_set(1)
if bpy.context.window:
    bpy.context.window.scene = scene
`
}
