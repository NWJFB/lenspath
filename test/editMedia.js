// No network, user footage or test server needed. Each run gets a fresh codec
// capability cache, including the test that simulates unavailable AAC encoding.
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { fileURLToPath } from 'node:url'

const bundle = await build({
  entryPoints: [fileURLToPath(new URL('../src/editMedia.js', import.meta.url))],
  bundle: true,
  minify: true,
  write: false,
  format: 'iife',
  globalName: 'editMedia',
})
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' })
try {
  for (const noAAC of [false, true]) {
    const page = await browser.newPage({ offline: true })
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.route('http://127.0.0.1/', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Edit checks</title>' }),
    )
    await page.goto('http://127.0.0.1/')
    await page.addScriptTag({ content: bundle.outputFiles[0].text })
    const result = await page.evaluate(async (forceWebM) => {
      if (forceWebM) {
        const supported = AudioEncoder.isConfigSupported.bind(AudioEncoder)
        AudioEncoder.isConfigSupported = (config) =>
          config.codec.startsWith('mp4a') ? Promise.resolve({ supported: false }) : supported(config)
      }
      const { encodeEdit, loadMedia } = editMedia
      const canvas = document.createElement('canvas')
      canvas.width = 320
      canvas.height = 180
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      const audio = new AudioBuffer({ sampleRate: 48000, numberOfChannels: 2, length: 48000 })
      for (let ch = 0; ch < 2; ch++) {
        const samples = audio.getChannelData(ch)
        for (let i = 0; i < samples.length; i++)
          samples[i] = Math.sin((i * (ch + 1) * Math.PI * 880) / 48000) * 0.3
      }
      const draw = async (i) => {
        ctx.fillStyle = i < 4 ? 'red' : 'blue'
        ctx.fillRect(0, 0, 320, 180)
      }
      const options = { canvas, audio, draw, frames: 24 }
      const ac = new AbortController()
      let aborted
      try {
        await encodeEdit({
          ...options,
          signal: ac.signal,
          progress: (n) => {
            if (n > 0.25) ac.abort()
          },
        })
      } catch (e) {
        aborted = e.name
      }
      let progress = 0
      const { blob, ext } = await encodeEdit({
        ...options,
        progress: (n) => {
          progress = n
        },
      })
      const src = await loadMedia(blob)
      const colors = []
      for (const i of [0, 1, 2, 3, 4, 23, 3, 4, 2.5, 17]) {
        ctx.drawImage(await src.frame(i), 0, 0)
        const [r, , b] = ctx.getImageData(1, 1, 1, 1).data
        colors.push(r > 230 ? 'R' : b > 230 ? 'B' : '?')
      }
      const { audio: mix, width, height, frames } = src
      const audible = [0, 1].every((c) => mix.getChannelData(c).some((v) => Math.abs(v) > 0.1))
      src.dispose()
      const silent = await loadMedia((await encodeEdit({ ...options, audio: null })).blob)
      const silentTrack = silent.audio === null
      silent.dispose()
      const still = await loadMedia(await new Promise((resolve) => canvas.toBlob(resolve)))
      const savedStill = still.type === 'image' && still.frames === 72 && (await still.frame(0)).width === 320
      still.dispose()
      let damaged = false
      try {
        await loadMedia(new Blob(['not media'], { type: 'video/mp4' }))
      } catch (e) {
        damaged = /素材/.test(e.message)
      }
      return {
        aborted,
        progress,
        ext,
        width,
        height,
        frames,
        colors: colors.join(''),
        audible,
        silentTrack,
        savedStill,
        damaged,
      }
    }, noAAC)
    assert.ok(['mp4', 'webm'].includes(result.ext))
    if (noAAC) assert.equal(result.ext, 'webm')
    assert.deepEqual(result, {
      aborted: 'AbortError',
      progress: 1,
      ext: result.ext,
      width: 320,
      height: 180,
      frames: 24,
      colors: 'RRRRBBRBRB',
      audible: true,
      silentTrack: true,
      savedStill: true,
      damaged: true,
    })
    assert.deepEqual(errors, [])
    console.log(
      result.ext +
        ': verified 24 fps, stereo, exact frame 4 cut, seeks, silent output, still, invalid media and cancellation',
    )
    await page.close()
  }
} finally {
  await browser.close()
}
