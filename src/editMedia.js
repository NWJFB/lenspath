import {
  ADTS,
  FLAC,
  MATROSKA,
  MP3,
  MP4,
  OGG,
  QTFF,
  WAVE,
  WEBM,
  AudioBufferSink,
  AudioBufferSource,
  BlobSource,
  BufferTarget,
  CanvasSink,
  CanvasSource,
  Input,
  Mp4OutputFormat,
  Output,
  Quality,
  WebMOutputFormat,
  canEncodeAudio,
  canEncodeVideo,
} from 'mediabunny'

const fps = 24
const limit = 300
const formats = [MP4, QTFF, WEBM, MATROSKA, MP3, WAVE, OGG, FLAC, ADTS]
const yieldTask = () => new Promise((resolve) => setTimeout(resolve, 0))
const unsupported = () => Error('素材格式不受支持、文件不完整或没有可读取的音视频轨道。')

function poster(image) {
  const canvas = document.createElement('canvas')
  const scale = Math.min(1, 320 / Math.max(image.width, image.height))
  canvas.width = Math.max(1, Math.round(image.width * scale))
  canvas.height = Math.max(1, Math.round(image.height * scale))
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.82)
}

async function imageFile(file) {
  const image = await createImageBitmap(file)
  try {
    return {
      type: 'image',
      width: image.width,
      height: image.height,
      frames: 3 * fps,
      poster: poster(image),
      audio: null,
      async frame() {
        return image
      },
      dispose() {
        image.close()
      },
    }
  } catch (error) {
    image.close()
    throw error
  }
}

function durationOf(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) throw unsupported()
  if (seconds > limit + 1 / fps) throw Error('单个音视频素材最长 5 分钟，请先截取所需片段。')
  return Math.min(limit, seconds)
}

// Each decoded chunk has its own source timestamp. Preserve gaps and delayed
// audio starts relative to the first picture instead of concatenating samples.
async function decodeAudio(track, origin, duration) {
  if (!(await track.canDecode())) throw Error('浏览器无法解码原声，请转换成 AAC、Opus 或 WAV 后重试。')
  let audio
  for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers(origin, origin + duration)) {
    const { numberOfChannels, sampleRate, length } = buffer
    if (numberOfChannels > 2 || sampleRate > 96000)
      throw Error('请先将音频转换为单声道或立体声，采样率不超过 96 kHz。')
    audio ??= new AudioBuffer({ numberOfChannels, sampleRate, length: Math.ceil(duration * sampleRate) })
    if (sampleRate !== audio.sampleRate || numberOfChannels !== audio.numberOfChannels)
      throw Error('素材中的声道或采样率发生了变化，请先统一格式。')
    const pos = Math.round((timestamp - origin) * sampleRate)
    const from = Math.max(0, -pos)
    const end = Math.min(length, audio.length - pos)
    if (from >= end) continue
    for (let k = 0; k < numberOfChannels; k++) {
      audio.copyToChannel(buffer.getChannelData(k).subarray(from, end), k, pos + from)
    }
  }
  if (!audio) throw Error('原声轨道为空或无法读取，请检查素材。')
  return audio
}

// A canvas at the requested source time is the last frame whose presentation
// timestamp does not exceed that time. Read forward once for playback, restart
// at a keyframe on seek, and drop an idle decoder while retaining the still.
function videoReader(track, origin, duration, timeScale) {
  const sink = new CanvasSink(track, { alpha: true })
  // Matroska commonly stores milliseconds: 4 / 24 s may appear at 167 ms.
  // Allow half a timestamp tick plus WebCodecs' microsecond rounding.
  const tolerance = Math.min(0.0005, 0.5 / timeScale) + 1e-6
  let iterator, current, next, idle
  let previousTime = -Infinity
  let closed = false
  let queue = Promise.resolve()
  async function stop() {
    clearTimeout(idle)
    const last = iterator
    next = iterator = null
    await last?.return()
  }
  async function read(sourceFrame) {
    if (closed) throw Error('视频素材已关闭。')
    clearTimeout(idle)
    if (!Number.isFinite(sourceFrame)) throw Error('视频帧位置无效。')
    const time = origin + Math.min(duration - 1e-7, Math.max(0, sourceFrame) / fps + tolerance)
    if (current && time === previousTime && !iterator) return current.canvas
    if (!iterator || time < previousTime || time > previousTime + 0.5) {
      await stop()
      iterator = sink.canvases(time)
      current = (await iterator.next()).value
      if (!current) throw Error('无法解码当前视频帧。')
      next = (await iterator.next()).value
    }
    while (next && next.timestamp <= time) {
      current = next
      next = (await iterator.next()).value
    }
    previousTime = time
    idle = setTimeout(() => {
      queue = queue.then(stop).catch(() => {})
    }, 1800)
    return current.canvas
  }
  return {
    frame(frame) {
      const pending = queue.then(() => read(frame))
      queue = pending.catch(() => stop().catch(() => {}))
      return pending
    },
    dispose() {
      closed = true
      current = null
      queue = queue.then(stop).catch(() => {})
    },
  }
}

export async function loadMedia(file) {
  if (!(file instanceof Blob) || !file.size) throw unsupported()
  if (/^image\//i.test(file.type) || /\.(png|webp|jpe?g|avif|bmp|gif)$/i.test(file.name || '')) {
    try {
      return await imageFile(file)
    } catch {
      throw Error('无法解码图片，请换用 JPG、PNG 或 WebP。')
    }
  }
  // Accept untyped image Blobs produced by canvas and clipboard adapters.
  if (!file.type) {
    const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer())
    const signature = String.fromCharCode(...bytes)
    if (/^\x89PNG|^\xff\xd8\xff|^GIF8|^RIFF....WEBP|^....ftypavif/.test(signature)) return imageFile(file)
  }
  const input = new Input({ formats, source: new BlobSource(file) })
  let reader
  try {
    const video = await input.getPrimaryVideoTrack()
    const sound = await input.getPrimaryAudioTrack()
    const track = video || sound
    if (!track) throw unsupported()
    if (video && !(await video.canDecode()))
      throw Error('浏览器无法解码该视频，请换用 H.264 MP4 或 VP9 WebM。')
    const origin = Math.max(0, await track.getFirstTimestamp())
    const duration = durationOf((await track.computeDuration()) - origin)
    if (video && sound) durationOf((await sound.computeDuration()) - origin)
    const frames = Math.max(1, Math.round(duration * fps))
    const audio = sound ? await decodeAudio(sound, origin, duration) : null
    if (!video) {
      input.dispose()
      return {
        type: 'audio',
        width: 0,
        height: 0,
        frames,
        audio,
        poster: '',
        async frame() {
          return null
        },
        dispose() {},
      }
    }
    reader = videoReader(video, origin, duration, await video.getTimeResolution())
    const image = await reader.frame(0)
    return {
      type: 'video',
      width: image.width,
      height: image.height,
      frames,
      audio,
      poster: poster(image),
      frame: reader.frame,
      dispose() {
        reader.dispose()
        input.dispose()
      },
    }
  } catch (error) {
    reader?.dispose()
    input.dispose()
    if (/[\u4e00-\u9fff]/.test(error.message)) throw error
    throw unsupported()
  }
}

async function chooseEncoding(canvas, audio) {
  const { width, height } = canvas
  const picture = new Quality({ bitrate: Math.max(1200000, Math.min(18000000, width * height * 6)) })
  const sound = new Quality({ bitrate: 160000 })
  for (const [ext, videoCodec, audioCodec] of [
    ['mp4', 'avc', 'aac'],
    ['webm', 'vp9', 'opus'],
    ['webm', 'vp8', 'opus'],
  ]) {
    try {
      if (!(await canEncodeVideo(videoCodec, { width, height, frameRate: fps, quality: picture }))) continue
      if (
        audio &&
        !(await canEncodeAudio(audioCodec, {
          sampleRate: audio.sampleRate,
          numberOfChannels: audio.numberOfChannels,
          quality: sound,
        }))
      )
        continue
      return { ext, videoCodec, audioCodec, picture, sound }
    } catch {
      /* An unsupported codec may throw instead of returning false. */
    }
  }
  throw Error(
    audio ? '浏览器无法编码带声视频，请换用桌面 Chrome 或 Edge。' : '浏览器不支持此尺寸的视频编码。',
  )
}

// Feed sound in lockstep with video. This bounds encoder queues and avoids
// writing an audio tail when the mix is longer than the edited timeline.
export async function encodeEdit({ canvas, frames, draw, audio, signal, progress }) {
  signal?.throwIfAborted()
  if (!Number.isInteger(frames) || frames < 1) throw Error('时间线上没有可导出的画面。')
  const { ext, videoCodec, audioCodec, picture, sound } = await chooseEncoding(canvas, audio)
  const target = new BufferTarget()
  const format = ext === 'mp4' ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat()
  const output = new Output({ format, target })
  const video = new CanvasSource(canvas, { codec: videoCodec, quality: picture })
  output.addVideoTrack(video, { frameRate: fps })
  const track = audio ? new AudioBufferSource({ codec: audioCodec, quality: sound }) : null
  if (track) output.addAudioTrack(track)
  try {
    signal?.throwIfAborted()
    await output.start()
    for (let i = 0; i < frames; i++) {
      signal?.throwIfAborted()
      await draw(i)
      signal?.throwIfAborted()
      await video.add(i / fps, 1 / fps)
      if (track && i % 6 === 0) {
        const { sampleRate, numberOfChannels } = audio
        const start = Math.round((i * sampleRate) / fps)
        const end = Math.round((Math.min(i + 6, frames) * sampleRate) / fps)
        const part = new AudioBuffer({ sampleRate, numberOfChannels, length: end - start })
        for (let c = 0; c < numberOfChannels; c++) {
          part.copyToChannel(audio.getChannelData(c).subarray(start, end), c)
        }
        await track.add(part)
      }
      progress?.((i + 1) / frames)
      if (i % 6 === 5) await yieldTask()
    }
    signal?.throwIfAborted()
    await output.finalize()
    signal?.throwIfAborted()
    return { blob: new Blob([target.buffer], { type: 'video/' + ext }), ext }
  } catch (error) {
    await output.cancel().catch(() => {})
    throw error
  }
}
