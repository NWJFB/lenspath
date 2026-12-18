import { ArrayBufferTarget as MP4Target, Muxer as MP4Muxer } from 'mp4-muxer'
import { ArrayBufferTarget as WebMTarget, Muxer as WebMMuxer } from 'webm-muxer'
import { aspects, clamp, frameTime, two } from './model.js'
import { videoSupport } from './video.js'
import { save } from './export.js'

const fps = 24
const rate = 48000
const samples = rate / fps
const maxCards = 24
const maxFrames = 15 * fps
const tick = (frame) => Math.round((frame * 1e6) / fps)
const seconds = (frames) => Number((frames / fps).toFixed(3))
const wait = () => new Promise((resolve) => setTimeout(resolve, 0))

export const lengthOf = (clips) => clips.reduce((n, c) => n + c.frames, 0)

// Each card owns its full time slot. A dissolve uses the outgoing final
// image underneath the incoming frames and does not shorten the audio edit.
export function animaticAt(clips, frame) {
  let start = 0
  for (let i = 0; i < clips.length; i++) {
    const clip = clips[i]
    if (frame < start + clip.frames || i === clips.length - 1) {
      const local = clamp(frame - start, 0, clip.frames - 1)
      const blend = i && clip.fade ? Math.min(8, Math.floor(clip.frames / 2)) : 0
      return {
        index: i,
        start,
        phase: local / Math.max(1, clip.frames - 1),
        alpha: Math.min(1, (local + 1) / (blend + 1)),
      }
    }
    start += clip.frames
  }
  throw Error('请先加入画面。')
}

export function orderCards(clips, from, to) {
  if (![from, to].every((i) => Number.isInteger(i) && i >= 0 && i < clips.length)) return clips
  const next = clips.slice()
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}

// Estimate transient attacks, not a fixed tempo. Accumulate energy per
// video frame and reject broad swells or silence against a local baseline.
export function audioMap(channels) {
  const count = Math.ceil(channels[0].length / samples)
  const peaks = new Float32Array(count)
  const attacks = new Float32Array(count)
  let prior = 0
  for (let i = 0; i < count; i++) {
    let sum = 0
    for (const data of channels) {
      const end = Math.min(data.length, (i + 1) * samples)
      for (let j = i * samples; j < end; j++) {
        const s = data[j]
        sum += s * s
        if (Math.abs(s) > peaks[i]) peaks[i] = Math.abs(s)
      }
    }
    const rms = Math.sqrt(sum / (samples * channels.length))
    attacks[i] = Math.max(0, rms - prior)
    prior = rms
  }
  const beats = []
  for (let i = 0; i < count; i++) {
    let sum = 0
    const a = Math.max(0, i - 12),
      b = Math.min(count, i + 13)
    for (let j = a; j < b; j++) sum += attacks[j]
    if (
      attacks[i] < Math.max(0.009, (2.1 * sum) / (b - a)) ||
      attacks[i] < (attacks[i - 1] ?? 0) ||
      attacks[i] <= (attacks[i + 1] ?? 0)
    )
      continue
    const last = beats.at(-1)
    if (last === undefined || i - last >= 5) beats.push(i)
    else if (attacks[i] > attacks[last]) beats[beats.length - 1] = i
  }
  return { peaks, beats }
}

// Keep the total duration and avoid clusters. Do not move a cut if
// there is no transient within one third of a second of its original time.
export function snapToBeats(clips, beats, offset = 0) {
  const result = clips.map((clip) => ({ ...clip }))
  let cut = 0
  for (let i = 0; i < result.length - 1; i++) {
    cut += clips[i].frames
    let delta = 0,
      distance = 9
    for (const beat of beats) {
      const diff = beat + offset - cut
      if (diff >= distance) break
      if (Math.abs(diff) >= distance) continue
      const left = result[i].frames + diff,
        right = result[i + 1].frames - diff
      if (left < 3 || right < 3 || left > maxFrames || right > maxFrames) continue
      delta = diff
      distance = Math.abs(diff)
    }
    result[i].frames += delta
    result[i + 1].frames -= delta
  }
  return result
}

function channelPair(buffer) {
  const l = buffer.getChannelData(0)
  return [l, buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : l]
}

// Positive offset delays playback. Negative offset trims the source.
// Both the WAV export and the encoded soundtrack use this exact edit.
export function audioFrame(channels, frame, offset, gain) {
  const out = new Float32Array(samples * 2)
  const first = (frame - offset) * samples
  if (first < 0 || first >= channels[0].length) return out
  for (let k = 0; k < 2; k++) {
    const channel = channels[k] ?? channels[0]
    for (let j = 0; j < samples && first + j < channel.length; j++)
      out[k * samples + j] = clamp(channel[first + j] * gain, -1, 1)
  }
  return out
}

export function soundtrackWav(audio, frames) {
  const size = frames * samples * 4
  const bytes = new Uint8Array(44 + size)
  const view = new DataView(bytes.buffer)
  const u32 = (i, n) => view.setUint32(i, n, true),
    u16 = (i, n) => view.setUint16(i, n, true)
  const write = (i, str) => bytes.set(new TextEncoder().encode(str), i)
  write(0, 'RIFF')
  u32(4, 36 + size)
  write(8, 'WAVEfmt ')
  u32(16, 16)
  u16(20, 1)
  u16(22, 2)
  u32(24, rate)
  u32(28, rate * 4)
  u16(32, 4)
  u16(34, 16)
  write(36, 'data')
  u32(40, size)
  const channels = channelPair(audio.buffer)
  let index = 44
  for (let i = 0; i < frames; i++) {
    const block = audioFrame(channels, i, audio.offset, audio.gain)
    for (let j = 0; j < samples; j++) {
      view.setInt16(index, Math.round(block[j] * 32767), true)
      view.setInt16(index + 2, Math.round(block[j + samples] * 32767), true)
      index += 4
    }
  }
  return new Blob([bytes], { type: 'audio/wav' })
}

// Built-in original metronome and bass pattern, synthesized locally.
function demoScore() {
  const buffer = new AudioBuffer({ length: 90 * rate, numberOfChannels: 1, sampleRate: rate })
  const data = buffer.getChannelData(0)
  const roots = [110, 130.813, 98, 82.407]
  const turn = 2 * Math.PI
  for (let i = 0; i < data.length; i++) {
    const beat = Math.floor(i / (rate / 2))
    const t = (i % (rate / 2)) / rate
    const freq = roots[Math.floor(beat / 4) % roots.length]
    const bass = Math.sin(turn * freq * t) * Math.min(1, t * 160) * Math.exp(-7 * t)
    const kick = Math.sin(turn * (49 * t + 2.2 * (1 - Math.exp(-38 * t)))) * Math.exp(-18 * t)
    const pluck = Math.sin(turn * freq * [4, 6, 8, 6][beat % 4] * t) * Math.exp(-14 * t)
    const tick = Math.sin(turn * 5801 * t) * Math.sin(turn * 1877 * t) * Math.exp(-86 * t)
    data[i] = (0.25 * bass + 0.5 * kick + 0.17 * pluck + 0.08 * tick) * Math.min(1, (0.5 - t) * 100)
  }
  return buffer
}

function drawStill(ctx, clip, t) {
  const { width: w, height: h } = ctx.canvas
  const { image, motion } = clip
  const s = t * t * (3 - 2 * t)
  const zoom =
    motion === 'push'
      ? 1 + 0.16 * s
      : motion === 'pull'
        ? 1.16 - 0.16 * s
        : ['left', 'right'].includes(motion)
          ? 1.16
          : 1
  const pan = motion === 'left' ? 1 - s : motion === 'right' ? s : 0.5
  const k = (clip.cover ? Math.max : Math.min)(w / image.width, h / image.height) * zoom
  const dw = k * image.width,
    dh = k * image.height
  // Crossfade both letterbox and picture as a single layer. Keep the
  // original aspect ratio even on a portrait sheet.
  const x = (w - dw) * 0.5 + (pan - 0.5) * Math.min(w * 0.16, Math.abs(w - dw))
  const y = (h - dh) / 2
  ctx.drawImage(image, x, y, dw, dh)
}

// Wrapping changes only the rendered text. The original editable string
// survives aspect changes, including manual line breaks.
export function captionPages(text, width, measure) {
  const rows = []
  let row = ''
  for (const ch of text.trim()) {
    if (ch === '\n') {
      if (row) rows.push(row)
      row = ''
      continue
    }
    if (row && measure(row + ch) > width) {
      const breakAt = row.lastIndexOf(' ')
      if (breakAt > row.length / 2) {
        rows.push(row.slice(0, breakAt + 1))
        row = row.slice(breakAt + 1)
      } else {
        rows.push(row)
        row = ''
      }
    }
    row += ch
  }
  if (row) rows.push(row)
  return Array.from({ length: Math.ceil(rows.length / 2) }, (_, i) => rows.slice(i * 2, i * 2 + 2))
}

function subtitles(ctx) {
  const { width: w, height: h } = ctx.canvas
  const size = Math.round(Math.min(w / 21, h / 18))
  ctx.font = '600 ' + size + 'px "Microsoft YaHei UI","PingFang SC","Noto Sans CJK SC",sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  let previous, pages
  return (text, phase) => {
    if (!text.trim()) return 0
    if (previous !== text) {
      previous = text
      pages = captionPages(text, w * 0.86, (value) => ctx.measureText(value).width)
    }
    const rows = pages[Math.min(pages.length - 1, Math.floor(phase * pages.length))]
    for (let i = 0; i < rows.length; i++) {
      const y = h * 0.91 - size * 1.3 * (rows.length - 1 - i)
      ctx.lineWidth = size * 0.17
      ctx.strokeStyle = 'rgba(0,0,0,.8)'
      ctx.strokeText(rows[i], w / 2, y)
      ctx.fillStyle = 'white'
      ctx.fillText(rows[i], w / 2, y)
    }
    return pages.length
  }
}

function compositor(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false })
  const layer = document.createElement('canvas')
  layer.width = canvas.width
  layer.height = canvas.height
  const temp = layer.getContext('2d', { alpha: false })
  const subtitle = subtitles(ctx)
  for (const c of [ctx, temp]) c.imageSmoothingQuality = 'high'
  function paint(c, clip, t) {
    c.fillStyle = '#08090c'
    c.fillRect(0, 0, canvas.width, canvas.height)
    drawStill(c, clip, t)
  }
  return (clips, frame) => {
    const pos = animaticAt(clips, frame)
    const shot = clips[pos.index]
    if (pos.alpha < 1) {
      paint(ctx, clips[pos.index - 1], 1)
      paint(temp, shot, pos.phase)
      ctx.globalAlpha = pos.alpha
      ctx.drawImage(layer, 0, 0)
      ctx.globalAlpha = 1
    } else paint(ctx, shot, pos.phase)
    pos.pages = subtitle(shot.caption, pos.phase)
    return pos
  }
}

async function availableEncoding(aspect, sound, formats) {
  for (const format of formats) {
    const spec = await videoSupport(aspect, 1280, format)
    if (!spec) continue
    if (!sound) return spec
    if (!globalThis.AudioEncoder?.isConfigSupported || !globalThis.AudioData) continue
    const audio = {
      codec: format === 'mp4' ? 'mp4a.40.2' : 'opus',
      numberOfChannels: 2,
      sampleRate: rate,
      bitrate: 160000,
    }
    try {
      if ((await AudioEncoder.isConfigSupported(audio)).supported) return { ...spec, audio }
    } catch {
      /* The next container may be available. */
    }
  }
  throw Error(
    sound
      ? '当前浏览器缺少音视频编码器，可单独下载 WAV 和无声视频。'
      : '浏览器无法编码视频，请使用桌面 Chrome 或 Edge。',
  )
}

// The bundled WebM muxer writes the timestamp of the last block, rather
// than its end. Replace only the fixed-size duration value in Segment Info.
function setWebmDuration(buffer, frames) {
  const view = new DataView(buffer)
  for (let pos = 0; pos + 11 <= Math.min(view.byteLength, 512); pos++) {
    if (view.getUint16(pos) === 0x4489 && view.getUint8(pos + 2) === 0x88) {
      view.setFloat64(pos + 3, (frames * 1000) / fps)
      return
    }
  }
}

export async function encodeAnimatic(
  clips,
  aspect,
  sound,
  { signal, onProgress, formats = ['mp4', 'webm'] } = {},
) {
  signal?.throwIfAborted()
  const spec = await availableEncoding(aspect, sound, formats)
  const frames = lengthOf(clips)
  const { width, height, format } = spec
  const mp4 = format === 'mp4'
  const options = {
    target: mp4 ? new MP4Target() : new WebMTarget(),
    video: { width, height, frameRate: fps, codec: mp4 ? 'avc' : 'V_VP9' },
  }
  if (sound) options.audio = { codec: mp4 ? 'aac' : 'A_OPUS', numberOfChannels: 2, sampleRate: rate }
  const muxer = mp4 ? new MP4Muxer({ ...options, fastStart: 'in-memory' }) : new WebMMuxer(options)
  const channels = sound ? channelPair(sound.buffer) : null
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const render = compositor(canvas)
  let failure,
    encoded = 0,
    audioEnd = 0
  const fail = (error) => {
    failure ??= error
  }
  function check() {
    signal?.throwIfAborted()
    if (failure) throw failure
  }
  const video = new VideoEncoder({
    error: fail,
    output(chunk, meta) {
      try {
        if (mp4) muxer.addVideoChunk(chunk, meta)
        else muxer.addVideoChunk(chunk, meta, Math.round(chunk.timestamp / 1000) * 1000)
        encoded++
      } catch (e) {
        fail(e)
      }
    },
  })
  let audio
  function close() {
    for (const enc of [video, audio]) if (enc && enc.state !== 'closed') enc.close()
  }
  signal?.addEventListener('abort', close)
  try {
    check()
    video.configure(spec.config)
    if (sound) {
      audio = new AudioEncoder({
        error: fail,
        output(chunk, meta) {
          try {
            const remaining = tick(frames) - chunk.timestamp
            if (remaining <= 0) return
            const duration = Math.min(remaining, chunk.duration)
            if (mp4 && duration < chunk.duration) {
              const bytes = new Uint8Array(chunk.byteLength)
              chunk.copyTo(bytes)
              muxer.addAudioChunkRaw(bytes, chunk.type, chunk.timestamp, duration, meta)
            } else muxer.addAudioChunk(chunk, meta)
            audioEnd = chunk.timestamp + duration
          } catch (e) {
            fail(e)
          }
        },
      })
      audio.configure(spec.audio)
    }
    let last = performance.now(),
      previous = -1
    for (let i = 0; i < frames; i++) {
      check()
      const pending = () => video.encodeQueueSize > 4 || audio?.encodeQueueSize > 8
      if (pending() || performance.now() - last > 32) {
        const timeout = performance.now() + 30000
        do {
          await wait()
          check()
          if (performance.now() > timeout) throw Error('编码超时，请缩短样片后重试。')
        } while (pending())
        last = performance.now()
      }
      const { index } = render(clips, i)
      const frame = new VideoFrame(canvas, { timestamp: tick(i), duration: tick(i + 1) - tick(i) })
      try {
        video.encode(frame, { keyFrame: index !== previous || i % (2 * fps) === 0 })
      } finally {
        frame.close()
      }
      previous = index
      if (audio) {
        const block = new AudioData({
          format: 'f32-planar',
          numberOfChannels: 2,
          numberOfFrames: samples,
          sampleRate: rate,
          timestamp: tick(i),
          data: audioFrame(channels, i, sound.offset, sound.gain),
        })
        try {
          audio.encode(block)
        } finally {
          block.close()
        }
      }
      onProgress?.(i + 1, frames)
    }
    check()
    await Promise.all([video.flush(), audio?.flush()])
    check()
    if (encoded !== frames || (sound && (!audioEnd || audioEnd < tick(frames) - 22000)))
      throw Error('音视频帧不完整，请重试导出。')
    muxer.finalize()
    const buffer = muxer.target.buffer
    if (!mp4) setWebmDuration(buffer, frames)
    return { blob: new Blob([buffer], { type: 'video/' + format }), format, frames }
  } catch (e) {
    check()
    throw e
  } finally {
    signal?.removeEventListener('abort', close)
    close()
    canvas.width = 0
  }
}

const styles = `
#animatic {--blue:#0a84ff;--label:#b2b5bd;--hair:#ffffff19;width:min(1500px,97vw);height:min(1040px,95dvh);max-width:100vw;max-height:100dvh;overflow:auto;background:#191a1ded;color:#f4f5f8;backdrop-filter:blur(28px);border:1px solid #ffffff28;box-shadow:0 20px 85px #0009;padding:0;border-radius:17px;font:13px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei UI",sans-serif}
#animatic::backdrop {background:#08090dcf}
#animatic .amApp {display:grid;grid-template:56px minmax(402px,1fr) auto / minmax(0,1fr) 300px;grid-template-areas:"head head" "monitor inspector" "edit edit";height:100%;min-height:744px;position:relative}
#animatic button,#animatic select,#animatic input:not([type=range]),#animatic textarea {color:#f3f4f7;background:#ffffff11;border:1px solid #ffffff0d;border-radius:7px;min-width:0;min-height:30px;padding:5px 10px;font:inherit;outline-offset:2px}
#animatic button {display:inline-flex;align-items:center;justify-content:center;gap:6px;font-size:12px;white-space:nowrap;cursor:pointer}
#animatic button:disabled {opacity:.38;cursor:default}
#animatic button:not(:disabled):hover {background:#ffffff21}
#animatic :is(button,input,select,textarea):focus-visible {outline:2px solid var(--blue)}
#animatic select option {background:#212226}
#animatic button svg,#animatic strong svg {width:17px;height:17px;flex:none;vertical-align:middle}
#animatic button.blue {background:var(--blue);font-weight:600;color:white;border:1px solid #ffffff24}
#animatic button.blue:not(:disabled):hover {background:#3199ff}
#animatic .clear {background:transparent;border:0;padding-inline:7px}
#animatic .lineup {display:flex;align-items:center;gap:7px;min-width:0}
#animatic strong {font-weight:600;letter-spacing:.2px}
#animatic .grow {flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#animatic .code {font:13px Consolas,monospace;font-variant-numeric:tabular-nums;white-space:nowrap}
#animatic .faint {color:var(--label);font-size:12px}
#animatic input[type=range] {appearance:auto;background:none;accent-color:var(--blue);cursor:pointer;height:18px;min-width:0;padding:0;margin:0}
#animatic input[type=range]::-webkit-slider-thumb {appearance:auto;background:var(--blue);margin-top:-5px}
#animatic input[type=range]::-webkit-slider-runnable-track {background:#63666e;border-radius:5px;height:5px}
#animatic .amHead {grid-area:head;padding:0 15px 0 20px;border-bottom:1px solid var(--hair);background:#ffffff05}
#animatic .amHead strong {font-size:17px;white-space:nowrap;display:flex;align-items:center}
#animatic .amHead strong svg {color:#4aa3ff;width:23px;height:23px;margin-right:8px}
#animatic #amProject {padding-left:13px;margin-left:8px;border-left:1px solid var(--hair)}
#animatic .amHead button {height:33px;padding-inline:13px}
#animatic #amClose {border-radius:50%;width:32px;min-width:32px;margin-left:4px;padding:0}
#animatic .amMonitor {grid-area:monitor;display:grid;grid-template-rows:minmax(0,1fr) 46px;background:#0c0d10;min-width:0;min-height:0}
#animatic .amScreen {position:relative;min-height:0;margin:12px 12px 8px}
#animatic #amCanvas {position:absolute;inset:0;width:100%;height:100%;object-fit:contain;max-width:none;max-height:none}
#animatic .amTransport {display:grid;grid-template-columns:1fr auto 1fr;align-items:center;padding:0 18px;background:#202124;border-block:1px solid var(--hair)}
#animatic #amTime {color:#a5d2ff;font-size:14px}
#animatic #amPlay {width:38px;background:#f1f1f4;color:#131419;border-radius:16px}
#animatic #amStatus {text-align:right;margin-left:10px;font-size:12px;color:var(--label)}
#animatic .amInspector {grid-area:inspector;overflow:auto;padding:14px 16px;background:#242529;border-left:1px solid var(--hair);border-bottom:1px solid var(--hair);scrollbar-width:thin}
#animatic .amInspector h3 {font-size:14px;font-weight:600;margin:0}
#animatic .amFields {display:grid;gap:10px;margin:11px 0}
#animatic .amFields label {display:grid;align-items:center;grid-template-columns:60px minmax(0,1fr);color:var(--label);font-size:12px}
#animatic .amFields textarea {resize:none;line-height:1.55}
#animatic .amFields select {padding-left:6px}
#animatic .amFields input[type=number] {max-width:84px;font-variant-numeric:tabular-nums}
#animatic .amFields .num {color:#91c6ff;font:12px Consolas,monospace}
#animatic .amDivider {border-top:1px solid var(--hair);padding-top:12px;margin-top:12px}
#animatic #amMusicName {max-width:160px;text-align:right;font-size:11px}
#animatic .amEdit {grid-area:edit;padding:10px 16px 13px;min-width:0;background:#191a1e}
#animatic .amEditTop {gap:9px}
#animatic #amCards {display:flex;gap:7px;overflow-x:auto;scrollbar-width:thin;padding:8px 0 9px;scroll-snap-type:x proximity}
#animatic #amCards .amClip {position:relative;display:block;flex:1 0 126px;max-width:218px;min-height:0;height:88px;padding:0;overflow:hidden;cursor:grab;border:2px solid transparent;scroll-snap-align:start;text-align:left;background:#090b0d;isolation:isolate}
#animatic #amCards .amClip[aria-pressed=true] {border-color:#3b9fff}
#animatic #amCards .amClip.drop {border-color:#ffd06b}
#animatic .amClip img {width:100%;height:100%;display:block;object-fit:cover}
#animatic .amClip span {position:absolute;bottom:0;left:0;right:0;padding:18px 7px 6px;font-size:12px;background:linear-gradient(transparent,#000e);overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:white}
#animatic .amClip b,#animatic .amClip i {position:absolute;top:5px;left:5px;color:white;background:#111a;border-radius:4px;padding:2px 5px;font:12px Consolas,monospace}
#animatic .amClip i {left:auto;right:5px}
#animatic .amClip[aria-pressed=true] b {background:#0878e7}
#animatic #amRail {position:relative;background:#111317;border-radius:7px;cursor:crosshair;touch-action:none;overflow:hidden;user-select:none}
#animatic #amWave {width:100%;height:77px;display:block}
#animatic #amHead {position:absolute;width:2px;top:0;bottom:0;background:white;pointer-events:none}
#animatic #amHead:after {position:absolute;content:"";left:-4px;top:0;width:10px;height:7px;clip-path:polygon(0 0,100% 0,100% 42%,50% 100%,0 42%);background:white}
#animatic .amFooter {margin-top:7px}
#animatic #amNote {color:#c0c3ce;font-size:12px}
#animatic #amBusy {position:absolute;z-index:2;inset:0;background:#0d0e12cf;display:grid;place-items:center;backdrop-filter:blur(9px)}
#animatic #amBusy div {display:grid;gap:14px;padding:24px;border:1px solid var(--hair);border-radius:13px;background:#25262b;width:min(340px,90%)}
#animatic progress {accent-color:var(--blue);width:100%}
@media(max-width:930px) {
 #animatic .amApp {grid-template-columns:minmax(0,1fr) 262px}
 #animatic #amProject,#animatic .amDetail {display:none}
 #animatic .amHead strong {flex:1}
 #animatic .amTransport {padding:0 10px}
 #animatic .amEdit {padding-inline:11px}
}
@media(max-width:730px) {
 #animatic {width:100%;height:100dvh;border-radius:0}
 #animatic .amApp {height:auto;min-height:100dvh;display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(238px,38dvh) auto auto;grid-template-areas:"head" "monitor" "edit" "inspector"}
 #animatic .amHead {padding:10px;flex-wrap:wrap;gap:5px}
 #animatic .amHead strong {font-size:15px}
 #animatic .amHead strong svg {width:18px;margin-right:5px}
 #animatic .amHead button {padding-inline:8px}
 #animatic .amHead button svg {display:none}
 #animatic #amClose svg {display:block}
 #animatic .amEditTop,#animatic .amFooter {flex-wrap:wrap;gap:4px}
 #animatic #amNote {flex-basis:100%;white-space:normal}
 #animatic .amInspector {border:0;overflow:visible}
 #animatic .amTransport {display:flex;justify-content:space-between}
 #animatic #amStatus {display:none}
 #animatic #amBusy {position:fixed}
}
`

const svg = (d) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`
const playIcon = svg('M7 4 20 12 7 20Z')
const template = `
<style>${styles}</style>
<div class="amApp">
  <div class="lineup amHead">
    <strong>${svg('M3 5h18v14H3z M8 5v14m8-14v14M3 10h5m-5 4h5m8-4h5m-5 4h5')}样片剪辑台</strong>
    <span class="grow faint" id="amProject"></span>
    <button id="amImages">${svg('M3 4h18v16H3zM4 17l6-6 4 4 3-3 4 4M15 8h.2')}加图片</button>
    <button id="amMusic">${svg('M8 17V6l12-3v11M8 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0m12-3a3 3 0 1 1-6 0 3 3 0 1 1 6 0')}导入音频</button>
    <button id="amExport" class="blue">${svg('M12 15V3m-5 5 5-5 5 5M4 14v6h16v-6')}导出视频</button>
    <button id="amClose" aria-label="关闭样片剪辑台" title="关闭 · 保留到刷新页面前">${svg('M6 6l12 12M18 6 6 18')}</button>
  </div>
  <div class="amMonitor">
   <div class="amScreen"><canvas id="amCanvas" aria-label="样片预览"></canvas></div>
   <div class="amTransport">
    <div class="code"><span id="amTime"></span><span class="faint amDetail" id="amTotal"></span></div>
    <div class="lineup">
     <button class="clear" id="amPrev" title="上一帧 (←)" aria-label="上一帧">${svg('M5 5v14M19 5 8 12l11 7Z')}</button>
     <button id="amPlay" aria-label="播放或暂停" title="播放或暂停 (空格)">${playIcon}</button>
     <button class="clear" id="amNext" title="下一帧 (→)" aria-label="下一帧">${svg('M19 5v14M5 5l11 7-11 7Z')}</button>
    </div>
    <span id="amStatus" class="grow"></span>
   </div>
  </div>
  <section class="amInspector">
    <div class="lineup"><h3 class="grow" id="amFocus">画面</h3><button id="amReplace" class="clear">替换图片</button></div>
    <div class="amFields">
      <label>时长<div class="lineup"><input id="amDuration" type="number" min="0.042" max="15" step="any" aria-label="镜头秒数"> 秒 <span class="num" id="amCount"></span></div></label>
      <label>运动<select id="amMotion"><option value="still">静止</option><option value="push">缓慢推进</option><option value="pull">缓慢拉远</option><option value="left">画面左移</option><option value="right">画面右移</option></select></label>
      <label>画幅<select id="amFit"><option value="fit">保留完整画面</option><option value="cover">裁切铺满</option></select></label>
      <label>入场<select id="amTransition"><option value="cut">硬切</option><option value="fade">叠化 · 最多 8 帧</option></select></label>
      <label>字幕<textarea id="amCaption" rows="2" maxlength="240" placeholder="最多 240 字 · 长句自动分屏" title="最多 240 字，按时长自动分页并烧录到画面"></textarea></label>
    </div>
    <div class="lineup amDivider"><h3 class="grow">配乐 / 对白</h3><span class="grow faint" id="amMusicName"></span></div>
    <div class="amFields">
      <label>音量<div class="lineup"><input aria-label="音量" type="range" min="0" max="100" value="85" id="amGain" class="grow"><span id="amPercent" class="num"></span></div></label>
      <label>偏移<div class="lineup"><input id="amOffset" type="number" step="any" aria-label="音频偏移秒数"> 秒 <button id="amAlign" title="把声音起点移到播放头">对齐此帧</button></div></label>
    </div>
    <div class="lineup"><button id="amSample" class="grow">试用节拍配乐</button><button id="amClear" class="grow">移除音轨</button></div>
  </section>
  <section class="amEdit">
    <div class="lineup amEditTop">
      <strong id="amLength"></strong>
      <button id="amLeft" title="镜头前移" aria-label="镜头前移">${svg('m15 5-7 7 7 7')}</button>
      <button id="amRight" title="镜头后移" aria-label="镜头后移">${svg('m9 5 7 7-7 7')}</button>
      <button id="amRemove">删除</button><button id="amUndo">撤销</button>
      <span class="faint grow amDetail">拖动镜头换序 · 点时间线定位 · 拖动波形对齐声音</span>
      <button id="amReset" title="重新提取当前三维工程的分镜中帧，替换画面轨">重新取帧</button>
      <button id="amSnap">${svg('M3 10v4m5-9v14m4-11v8m4-13v18m5-12v6')}自动踩点</button>
    </div>
    <div id="amCards"></div>
    <div id="amRail" role="slider" tabindex="0" aria-label="样片时间线" aria-valuemin="0">
      <canvas id="amWave"></canvas><div id="amHead"></div>
    </div>
    <div class="lineup amFooter">
      <span id="amNote" class="grow" role="status"></span>
      <button class="clear" id="amSilent">无声视频</button><button class="clear" id="amWav">导出 WAV</button>
    </div>
  </section>
  <div id="amBusy" hidden><div><strong id="amTask"></strong><progress id="amProgress"></progress><button id="amCancel">取消</button></div></div>
  <input id="amFiles" type="file" accept="image/png,image/jpeg,image/webp" multiple hidden>
  <input id="amSound" type="file" accept="audio/*,.wav,.m4a,.mp3,.flac,.ogg,.aac" hidden>
</div>
`

function makeCard(image, name, frames = 72, caption = '', motion = 'push') {
  const thumb = document.createElement('canvas')
  thumb.width = 320
  thumb.height = Math.max(1, Math.round((image.height * 320) / image.width))
  if (thumb.height > 420) {
    thumb.height = 420
    thumb.width = Math.max(1, Math.round((image.width * 420) / image.height))
  }
  thumb.getContext('2d').drawImage(image, 0, 0, thumb.width, thumb.height)
  return {
    image,
    thumb: thumb.toDataURL('image/jpeg', 0.84),
    name,
    frames,
    caption,
    motion,
    cover: false,
    fade: false,
  }
}
async function readImage(file) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
    throw Error('请选择 PNG、JPEG 或 WebP 图片。')
  const bitmap = await createImageBitmap(file)
  try {
    const image = document.createElement('canvas')
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
    image.width = Math.max(1, Math.round(bitmap.width * scale))
    image.height = Math.max(1, Math.round(bitmap.height * scale))
    image.getContext('2d').drawImage(bitmap, 0, 0, image.width, image.height)
    return makeCard(image, file.name.replace(/\.[^.]+$/, ''))
  } finally {
    bitmap.close()
  }
}

function paintTimeline(canvas, clips, audio) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight
  if (!w || !h) return
  const scale = Math.min(2, devicePixelRatio)
  canvas.width = Math.round(w * scale)
  canvas.height = Math.round(h * scale)
  const c = canvas.getContext('2d')
  c.scale(scale, scale)
  const k = w / lengthOf(clips)
  let x = 0
  c.font = '11px Consolas,monospace'
  clips.forEach((clip, i) => {
    const width = clip.frames * k
    c.fillStyle = i % 2 ? '#215992' : '#1769af'
    c.fillRect(x, 0, Math.max(1, width - 2), 24)
    c.fillStyle = '#f3f7ff'
    if (width > 28) c.fillText(two(i + 1) + (width > 91 ? '   ' + seconds(clip.frames) + 's' : ''), x + 8, 16)
    x += width
  })
  const mid = (h + 24) / 2
  if (!audio) {
    c.textAlign = 'center'
    c.fillStyle = '#a3a4ad'
    c.font = '12px "Microsoft YaHei",sans-serif'
    c.fillText('导入音频或试用节拍配乐，查看波形', w / 2, mid + 5)
    return
  }
  const { offset, peaks, gain, beats } = audio
  c.fillStyle = '#112e2c'
  c.fillRect(offset * k, 26, peaks.length * k, h - 26)
  c.fillStyle = '#46cfac'
  for (let left = 0; left < w; left += 3) {
    const first = Math.floor(left / k) - offset
    const end = Math.ceil((left + 3) / k) - offset
    if (first >= peaks.length || end <= 0) continue
    let peak = 0
    for (let i = Math.max(0, first); i < Math.min(end, peaks.length); i++) peak = Math.max(peak, peaks[i])
    const size = Math.max(0.6, (peak * gain * (h - 30)) / 2)
    c.fillRect(left, mid - size, 2, size * 2)
  }
  c.fillStyle = '#ffbd62'
  for (const beat of beats) c.fillRect((offset + beat) * k, 26, 1.5, 8)
}

export function setupAnimatic({ get, pause, close, notify }) {
  const dialog = document.createElement('dialog')
  dialog.id = 'animatic'
  dialog.setAttribute('aria-label', '样片剪辑台')
  dialog.innerHTML = template
  document.body.append(dialog)
  const $ = (name) => dialog.querySelector('#am' + name)
  const on = (id, fn) => {
    $(id).onclick = fn
  }
  const note = (text) => {
    $('Note').textContent = text
  }
  const clipsEl = $('Cards'),
    canvas = $('Canvas'),
    rail = $('Rail')
  let clips = [],
    frame = 0,
    index = -1,
    aspect = '16:9',
    name = '',
    sound = null
  let animation, clock, source, ctx, volume, render, busy, drag, grab
  const history = []
  const count = () => lengthOf(clips)
  const start = (i) => lengthOf(clips.slice(0, i))
  const active = () => clips[index]
  const clampOffset = (n) => clamp(Math.round(n), 1 - sound.peaks.length, count() - 1)
  const wave = () => paintTimeline($('Wave'), clips, sound)
  const observer = new ResizeObserver(() => {
    if (dialog.open) wave()
  })

  function stop() {
    clock = null
    cancelAnimationFrame(animation)
    if (source) {
      source.stop()
      source.disconnect()
      source = null
    }
    $('Play').innerHTML = playIcon
  }
  function snapshot() {
    stop()
    history.push({ clips: clips.map((c) => ({ ...c })), frame, aspect, name, offset: sound?.offset })
    if (history.length > 12) history.shift()
    $('Undo').disabled = false
  }
  function inspector() {
    const c = active()
    $('Focus').textContent = '镜头 ' + two(index + 1)
    $('Duration').value = seconds(c.frames)
    $('Count').textContent = c.frames + ' 帧'
    $('Motion').value = c.motion
    $('Transition').value = c.fade ? 'fade' : 'cut'
    $('Transition').disabled = index === 0
    $('Fit').value = c.cover ? 'cover' : 'fit'
    $('Caption').value = c.caption
    $('Left').disabled = index === 0
    $('Right').disabled = index === clips.length - 1
    $('Remove').disabled = clips.length < 2
    ;[...clipsEl.children].forEach((el, i) => el.setAttribute('aria-pressed', String(i === index)))
    const chosen = clipsEl.children[index]
    if (chosen) {
      const x = chosen.getBoundingClientRect().left - clipsEl.getBoundingClientRect().left
      if (x < 0 || x + chosen.offsetWidth > clipsEl.clientWidth) clipsEl.scrollLeft += x
    }
  }

  function show(n, force = false) {
    if (!clips.length) return
    frame = clamp(Math.round(n), 0, count() - 1)
    const pos = render(clips, frame)
    if (pos.pages > clips[pos.index].frames)
      note('字幕多于当前镜头帧数，请将时长增加到至少 ' + pos.pages + ' 帧。')
    if (index !== pos.index || force) {
      index = pos.index
      inspector()
    }
    $('Head').style.left = 'min(calc(100% - 2px),' + (100 * frame) / count() + '%)'
    $('Time').textContent = frameTime(frame / fps)
    rail.setAttribute('aria-valuenow', frame)
    rail.setAttribute('aria-valuetext', frameTime(frame / fps))
  }
  function jump(n) {
    stop()
    show(n)
  }
  function play() {
    if (!clips.length) return
    if (clock) {
      stop()
      return
    }
    if (frame >= count() - 1) show(0)
    const first = frame
    try {
      if (sound) {
        ctx ??= new AudioContext()
        ctx.resume().catch((e) => {
          stop()
          note(e.message)
        })
        volume ??= ctx.createGain()
        volume.disconnect()
        volume.connect(ctx.destination)
        volume.gain.value = sound.gain
        const offset = first - sound.offset
        const now = ctx.currentTime
        if (offset < sound.peaks.length) {
          source = ctx.createBufferSource()
          source.buffer = sound.buffer
          source.connect(volume)
          source.start(now + Math.max(0, -offset / fps), Math.max(0, offset / fps))
          source.stop(now + (count() - first) / fps)
        }
        clock = () => ctx.currentTime - now
      } else {
        const now = performance.now()
        clock = () => (performance.now() - now) / 1000
      }
    } catch (e) {
      stop()
      note('播放失败，' + e.message)
      return
    }
    $('Play').innerHTML = svg('M8 5v14m8-14v14')
    function update() {
      const n = first + Math.floor(clock() * fps)
      if (frame !== n) show(n)
      if (n >= count()) {
        stop()
        return
      }
      animation = requestAnimationFrame(update)
    }
    animation = requestAnimationFrame(update)
  }

  function musicUI() {
    for (const id of ['Clear', 'Wav', 'Offset', 'Gain', 'Snap', 'Align']) $(id).disabled = !sound
    $('Silent').hidden = !sound
    $('MusicName').textContent = sound ? sound.name : '未添加'
    $('MusicName').title = sound ? sound.name : ''
    $('Gain').value = sound ? Math.round(sound.gain * 100) : 0
    $('Percent').textContent = $('Gain').value + '%'
    $('Offset').value = seconds(sound?.offset ?? 0)
    $('Offset').min = seconds(1 - (sound?.peaks.length ?? 1))
    $('Offset').max = seconds(count() - 1)
    wave()
  }
  function move(from, to) {
    if (from === to || !clips[from] || !clips[to]) return
    snapshot()
    clips = orderCards(clips, from, to)
    rebuild(start(to))
  }
  function rebuild(at = frame) {
    stop()
    const empty = !clips.length
    for (const selector of [
      '.amInspector',
      '.amTransport',
      '.amEditTop',
      '#amWav',
      '#amSilent',
      '#amExport',
      '#amMusic',
    ])
      dialog.querySelector(selector).inert = empty
    if (empty) {
      $('Length').textContent = '尚未添加画面'
      return
    }
    const ratio = aspects[aspect]
    const w = Math.floor(Math.round(Math.min(1, ratio) * 1280) / 2) * 2
    const h = Math.floor(Math.round(1280 / Math.max(1, ratio)) / 2) * 2
    if (!render || canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
      render = compositor(canvas)
    }
    clipsEl.replaceChildren()
    clips.forEach((clip, i) => {
      const card = document.createElement('button')
      card.className = 'amClip'
      card.draggable = true
      card.innerHTML = '<img draggable="false" alt=""><b></b><i></i><span></span>'
      card.children[0].src = clip.thumb
      card.children[1].textContent = two(i + 1)
      card.children[2].textContent = seconds(clip.frames) + 's'
      card.children[3].textContent = clip.name
      card.title = clip.name
      card.onclick = () => jump(start(i))
      card.ondragstart = (e) => {
        stop()
        drag = i
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('text/plain', String(i))
      }
      card.ondragover = (e) => {
        if (drag != null) {
          e.preventDefault()
          card.classList.add('drop')
        }
      }
      card.ondragleave = () => card.classList.remove('drop')
      card.ondragend = () => {
        drag = null
        for (const el of clipsEl.children) el.classList.remove('drop')
      }
      card.ondrop = (e) => {
        e.preventDefault()
        card.classList.remove('drop')
        move(drag, i)
        drag = null
      }
      clipsEl.append(card)
    })
    $('Project').textContent = name + '  ·  ' + aspect + '  ·  24 fps'
    $('Length').textContent = clips.length + ' 镜 · ' + seconds(count()) + ' 秒'
    $('Total').textContent = ' / ' + frameTime(count() / fps)
    $('Undo').disabled = !history.length
    $('Images').disabled = clips.length >= maxCards
    $('Status').textContent = w + ' × ' + h + '   ·   24 fps'
    rail.setAttribute('aria-valuemax', count() - 1)
    if (sound) sound.offset = clampOffset(sound.offset)
    musicUI()
    show(at, true)
  }

  async function task(label, fn) {
    if (busy) return
    stop()
    const controller = new AbortController()
    busy = controller
    $('Busy').hidden = false
    const locked = [...dialog.querySelectorAll('.amApp> :not(#amBusy)')].filter((el) => !el.inert)
    for (const el of locked) el.inert = true
    $('Cancel').focus({ preventScroll: true })
    $('Progress').removeAttribute('value')
    const progress = (n, total) => {
      $('Task').textContent = label + (total ? ' · ' + n + ' / ' + total : '')
      if (total) {
        $('Progress').max = total
        $('Progress').value = n
      }
    }
    progress()
    try {
      await wait()
      await fn(controller.signal, progress)
    } catch (e) {
      const text = controller.signal.aborted ? '已取消。' : e.message || '处理失败，请重试。'
      note(text)
      if (!clips.length) {
        rebuild()
        note(text + ' 可点「加图片」开始剪辑。')
        notify(text)
      }
    } finally {
      busy = null
      $('Busy').hidden = true
      for (const el of locked) el.inert = false
      if (!clips.length) rebuild()
    }
  }
  async function importShots(signal, progress) {
    const { project, stage, index: current } = get()
    if (!stage) throw Error('三维预览不可用，请检查 WebGL 2。')
    const cards = []
    let elapsed = 0
    for (const s of project.shots) {
      signal.throwIfAborted()
      const frames = Math.max(1, Math.round(s.duration * fps))
      const mid = Math.floor(frames / 2)
      const image = stage.snapshot(s, mid / frames, project.aspect, (elapsed + mid) / fps, 1280)
      const motion = ['push', 'pull'].includes(s.motion) ? s.motion : 'still'
      cards.push(makeCard(image, s.name, frames, s.line || '', motion))
      elapsed += frames
      progress(cards.length, project.shots.length)
      await wait()
    }
    signal.throwIfAborted()
    if (clips.length) snapshot()
    clips = cards
    name = project.title
    aspect = project.aspect
    rebuild(start(current ?? 0))
    note('每镜取三维中帧，可用图片替换。剪辑仅在本页暂存，刷新前请导出。')
  }

  function loadFiles(files, replace = false) {
    if (!files.length) return
    task('读取图片', async (signal, progress) => {
      const batch = files.slice(0, replace ? 1 : maxCards - clips.length)
      if (!batch.length) throw Error('最多 24 镜。')
      const images = []
      for (const file of batch) {
        images.push(await readImage(file))
        signal.throwIfAborted()
        progress(images.length, batch.length)
      }
      if (clips.length) snapshot()
      const before = count()
      if (replace && active()) {
        const { image, thumb, name } = images[0]
        Object.assign(active(), { image, thumb, name })
      } else clips.push(...images)
      rebuild(replace ? start(index) : before)
      note(
        '已加入 ' +
          batch.length +
          ' 张图片。' +
          (batch.length < files.length ? '最多 24 镜。' : '拖动镜头换序。'),
      )
    })
  }
  function setSound(buffer, label) {
    const map = audioMap(channelPair(buffer))
    sound = { buffer, ...map, name: label, offset: 0, gain: 0.85 }
    musicUI()
    note(
      '已载入 ' +
        Number(buffer.duration.toFixed(2)) +
        ' 秒音频，识别到 ' +
        map.beats.length +
        ' 个重拍。橙线标记估算位置，拖波形可对齐。',
    )
  }
  function loadMusic(file) {
    if (!file) return
    task('解码本地音频', async (signal) => {
      if (file.size > 80 * 1024 * 1024) throw Error('请选择不超过 80 MB 的音频。')
      const offline = new OfflineAudioContext(2, 1, rate)
      const buffer = await offline.decodeAudioData(await file.arrayBuffer())
      signal.throwIfAborted()
      if (buffer.duration > 600) throw Error('请选择 10 分钟以内的音频。')
      setSound(buffer, file.name)
    })
  }

  function exportMovie(silent = false) {
    if (!clips.length) return
    task('逐帧渲染', async (signal, progress) => {
      const track = silent ? null : sound
      if (track && track.gain === 0) throw Error('音量为零，请调高音量或选「无声视频」。')
      const result = await encodeAnimatic(clips, aspect, track, { signal, onProgress: progress })
      signal.throwIfAborted()
      save(result.blob, name + '-样片.' + result.format)
      note(
        '已导出 ' +
          result.format.toUpperCase() +
          ' · ' +
          result.frames +
          ' 帧 · ' +
          (track ? '双声道 48 kHz' : '无声'),
      )
    })
  }
  on('Export', () => exportMovie())
  on('Silent', () => exportMovie(true))
  on('Wav', () => {
    stop()
    save(soundtrackWav(sound, count()), name + '-音轨.wav')
    note('已导出与样片等长的 48 kHz 双声道 WAV。')
  })
  on('Sample', () => task('生成 120 BPM 节拍配乐', async () => setSound(demoScore(), '节拍练习 · 120 BPM')))
  on('Clear', () => {
    stop()
    sound = null
    musicUI()
    note('音轨已移除。')
  })
  on('Align', () => {
    stop()
    sound.offset = frame
    musicUI()
  })
  on('Music', () => {
    stop()
    $('Sound').click()
  })
  $('Sound').onchange = (e) => {
    loadMusic(e.target.files[0])
    e.target.value = ''
  }
  let replacing = false
  function browse(replace) {
    stop()
    replacing = replace
    $('Files').multiple = !replace
    $('Files').click()
  }
  on('Images', () => browse(false))
  on('Replace', () => browse(true))
  $('Files').onchange = (e) => {
    loadFiles([...e.target.files], replacing)
    e.target.value = ''
  }
  dialog.ondragover = (e) => e.preventDefault()
  dialog.ondrop = (e) => {
    e.preventDefault()
    if (busy) return
    const files = [...e.dataTransfer.files]
    if (clips.length && files.length === 1 && files[0].type.startsWith('audio/')) loadMusic(files[0])
    else loadFiles(files)
  }
  $('Gain').oninput = (e) => {
    sound.gain = Number(e.target.value) / 100
    $('Percent').textContent = e.target.value + '%'
    if (volume) volume.gain.value = sound.gain
    wave()
  }
  $('Offset').onchange = (e) => {
    stop()
    sound.offset = clampOffset(Number(e.target.value) * fps)
    musicUI()
  }
  on('Snap', () => {
    const next = snapToBeats(clips, sound.beats, sound.offset)
    const changed = next.filter((c, i) => c.frames !== clips[i].frames).length
    if (!changed) {
      note('切点已对齐或附近没有明显重拍。可拖动波形后再试。')
      return
    }
    snapshot()
    clips = next
    rebuild()
    note('已按邻近重拍微调 ' + changed + ' 镜，单切点最多移动 8 帧，总时长不变。')
  })
  on('Play', play)
  on('Prev', () => jump(frame - 1))
  on('Next', () => jump(frame + 1))
  on('Left', () => move(index, index - 1))
  on('Right', () => move(index, index + 1))
  on('Undo', () => {
    const old = history.pop()
    if (!old) return
    clips = old.clips
    name = old.name
    aspect = old.aspect
    if (sound && old.offset != null) sound.offset = old.offset
    rebuild(old.frame)
  })
  on('Remove', () => {
    if (clips.length < 2) return
    snapshot()
    clips.splice(index, 1)
    rebuild(start(Math.min(index, clips.length - 1)))
  })
  $('Duration').onchange = (e) => {
    const n = Number(e.target.value)
    if (!Number.isFinite(n) || n <= 0) {
      inspector()
      return
    }
    snapshot()
    const newFrames = clamp(Math.round(n * fps), 1, maxFrames)
    active().frames = newFrames
    rebuild(start(index))
    note('时长已对齐到 24 fps，每镜最多 15 秒。')
  }
  for (const [key, prop, parse] of [
    ['Motion', 'motion', (v) => v],
    ['Fit', 'cover', (v) => v === 'cover'],
    ['Transition', 'fade', (v) => v === 'fade'],
  ])
    $(key).onchange = (e) => {
      snapshot()
      active()[prop] = parse(e.target.value)
      show(key === 'Transition' ? start(index) : frame)
    }
  $('Caption').onfocus = () => stop()
  let writing = false
  $('Caption').oninput = (e) => {
    if (!writing) snapshot()
    writing = true
    active().caption = e.target.value
    show(frame)
  }
  $('Caption').onblur = () => {
    writing = false
  }
  on('Reset', () => task('提取三维分镜中帧', importShots))

  function seekAt(e) {
    const rect = rail.getBoundingClientRect()
    jump(Math.floor(((e.clientX - rect.left) / rect.width) * count()))
  }
  rail.onpointerdown = (e) => {
    if (e.button !== 0 || !clips.length) return
    stop()
    rail.setPointerCapture(e.pointerId)
    const sliding = sound && e.clientY - rail.getBoundingClientRect().top > 25
    grab = { x: e.clientX, offset: sound?.offset, sliding, moved: false }
    if (!sliding) seekAt(e)
  }
  rail.onpointermove = (e) => {
    if (!grab) return
    if (!grab.sliding) {
      seekAt(e)
      return
    }
    if (Math.abs(e.clientX - grab.x) < 3 && !grab.moved) return
    grab.moved = true
    sound.offset = clampOffset(grab.offset + ((e.clientX - grab.x) * count()) / rail.clientWidth)
    musicUI()
  }
  rail.onpointerup = (e) => {
    if (grab?.sliding && !grab.moved) seekAt(e)
    grab = null
  }
  rail.onlostpointercapture = () => {
    grab = null
  }
  dialog.onkeydown = (e) => {
    if (busy || e.isComposing || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return
    if (e.code === 'Space') {
      e.preventDefault()
      play()
    }
    if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault()
      jump(frame + (e.key === 'ArrowRight' ? 1 : -1))
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      $('Undo').click()
    }
  }
  on('Cancel', () => busy?.abort())
  on('Close', () => dialog.close())
  dialog.oncancel = (e) => {
    if (busy) {
      e.preventDefault()
      busy.abort()
    }
  }
  dialog.onclose = () => {
    stop()
    observer.disconnect()
    if (ctx) ctx.close()
    ctx = volume = null
    close()
  }
  return function open() {
    if (dialog.open) return
    pause()
    dialog.showModal()
    observer.observe(rail)
    if (!clips.length) task('提取三维分镜中帧', importShots)
    else {
      rebuild()
      note('已恢复本页暂存的样片。点「重新取帧」可换成当前三维分镜。')
    }
  }
}
