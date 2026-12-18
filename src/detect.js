import { PoseLandmarker } from '@mediapipe/tasks-vision'
import { sampleCount } from './track.js'

// Single-file builds embed the whole detector. On the hosted site the three
// pinned components load only on capture, from this origin, with integrity checks.
async function asset(name, signal) {
  const el = document.getElementById('pose-' + name)
  if (!el) throw Error('姿态模型未打包，请使用完整的 Lenspath 页面。')
  let bytes
  if (WEB_BUILD) {
    const response = await fetch(el.dataset.file, { mode: 'same-origin', redirect: 'error', signal })
    if (!response.ok) throw Error('暂时无法加载动作模型，请检查网络或使用单文件离线版。')
    bytes = new Uint8Array(await response.arrayBuffer())
    const digest = await crypto.subtle.digest('SHA-256', bytes)
    const hash = Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, '0')).join('')
    if (hash !== el.dataset.sha) throw Error('模型文件校验未通过，请刷新后重试。')
  } else {
    const raw = atob(el.textContent)
    bytes = new Uint8Array(raw.length)
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  }
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

async function loadDetector(signal) {
  const [loader, wasm, modelAssetBuffer] = await Promise.all(
    ['loader', 'wasm', 'model'].map((name) => asset(name, signal)),
  )
  signal?.throwIfAborted()
  const wasmLoaderPath = URL.createObjectURL(new Blob([loader], { type: 'text/javascript' }))
  const wasmBinaryPath = URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' }))
  try {
    return await PoseLandmarker.createFromOptions(
      { wasmLoaderPath, wasmBinaryPath },
      {
        baseOptions: { modelAssetBuffer, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numPoses: 1,
        outputSegmentationMasks: false,
      },
    )
  } finally {
    for (const script of Array.from(document.scripts)) if (script.src === wasmLoaderPath) script.remove()
    URL.revokeObjectURL(wasmLoaderPath)
    URL.revokeObjectURL(wasmBinaryPath)
  }
}

function seek(video, time, signal) {
  signal?.throwIfAborted()
  if (!video.seeking && video.readyState >= 2 && Math.abs(video.currentTime - time) < 1e-6) return
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(Error('视频定位超时，请检查源文件。')), 15000)
    const ready = () => {
      if (!video.seeking && video.readyState >= 2) finish()
    }
    const failed = () => finish(Error('视频解码失败，请使用浏览器支持的本地视频。'))
    const abort = () => finish(signal.reason)
    function finish(error) {
      clearTimeout(timer)
      video.removeEventListener('seeked', ready)
      video.removeEventListener('loadeddata', ready)
      video.removeEventListener('error', failed)
      signal?.removeEventListener('abort', abort)
      if (error) reject(error)
      else resolve()
    }
    video.addEventListener('seeked', ready)
    video.addEventListener('loadeddata', ready)
    video.addEventListener('error', failed)
    signal?.addEventListener('abort', abort)
    try {
      video.currentTime = time
    } catch (error) {
      finish(error)
    }
  })
}

function points(landmarks) {
  if (landmarks?.length !== 33) return null
  const result = []
  for (const { x, y, z, visibility } of landmarks) {
    if (![x, y, z, visibility].every(Number.isFinite)) return null
    result.push({ x, y, z, visibility })
  }
  return result
}

export async function detectVideo(video, { start = 0, duration, fps = 12, signal, onProgress } = {}) {
  signal?.throwIfAborted()
  const count = sampleCount(duration, fps)
  if (
    !video.videoWidth ||
    !video.videoHeight ||
    !Number.isFinite(video.duration) ||
    !Number.isFinite(start) ||
    start < 0 ||
    start + (count - 1) / fps >= video.duration
  )
    throw Error('请在视频内选择 0.5 至 15 秒的片段。')
  video.pause()
  const aspect = video.videoWidth / video.videoHeight
  const detector = await loadDetector(signal)
  const samples = []
  try {
    for (let i = 0; i < count; i++) {
      await seek(video, start + i / fps, signal)
      signal?.throwIfAborted()
      const result = detector.detectForVideo(video, Math.round((i * 1000) / fps))
      const landmarks = points(result.landmarks[0])
      const worldLandmarks = points(result.worldLandmarks[0])
      const sample = landmarks && worldLandmarks ? { landmarks, worldLandmarks, aspect } : null
      samples.push(sample)
      onProgress?.(i + 1, count, sample)
      signal?.throwIfAborted()
    }
    return samples
  } finally {
    detector.close()
  }
}
