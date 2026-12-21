import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { strFromU8, unzipSync } from 'fflate'
import { chromium } from 'playwright'

const url = process.env.DEMO_URL || new URL('../dist/index.html', import.meta.url).href
const audit = process.env.AUDIT_DIR
if (audit) await mkdir(audit, { recursive: true })
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
    offline: url.startsWith('file:'),
    acceptDownloads: true,
  })
  page.setDefaultTimeout(45000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 160))
  })
  page.on('dialog', (dialog) => dialog.accept())
  const loc = (s) => page.locator(s)
  const click = (s) => loc(s).click()
  const idle = () => loc('#edBusy').waitFor({ state: 'hidden' })
  const main = loc('#edBoard [data-track="V1"] .edClip')
  const titles = loc('#edBoard [data-track="T1"] .edClip')
  const ruler = loc('#edRuler')
  const time = () => loc('#edTime').textContent()
  const shot = async (name) => {
    if (audit) await page.screenshot({ path: join(audit, name + '.jpg'), quality: 94 })
  }
  async function download(selector) {
    const [file] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), click(selector)])
    if (audit) await file.saveAs(join(audit, file.suggestedFilename()))
    const bytes = await readFile(await file.path())
    await idle()
    return { bytes, name: file.suggestedFilename() }
  }
  async function clear() {
    await click('#edNew')
    await loc('#edBoard .edClip').first().waitFor({ state: 'detached' })
    await idle()
  }

  await page.goto(url.split('#')[0] + '#edit')
  await main.first().waitFor()
  await idle()
  assert.equal(await main.count(), 3)
  assert.equal(await loc('#edEnd').textContent(), '00:14:00')
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll('.edThumb img')].filter((i) => i.naturalWidth).length === 2 &&
      document.querySelector('#edCanvas').getContext('2d').getImageData(100, 50, 1, 1).data[0] > 20,
  )
  await shot('editor-demo')

  // Mark half a second of the demo and observe the playhead wrap around.
  await loc('#edPlay').focus()
  await page.keyboard.press('i')
  const from = await time()
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight')
  const middle = await time()
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight')
  const to = await time()
  await page.keyboard.press('o')
  await click('#edLoop')
  assert.equal(await loc('#edLoop').getAttribute('aria-pressed'), 'true')
  assert.equal(await loc('#edCodec').textContent(), from + ' – ' + to)
  await page.waitForFunction((mid) => document.querySelector('#edTime').textContent >= mid, middle)
  await page.waitForFunction((mid) => document.querySelector('#edTime').textContent < mid, middle)
  await click('#edPlay')
  const inside = await time()
  assert.ok(inside >= from && inside < to)
  await click('#edClearLoop')
  assert.equal(await loc('.edReviewBand').count(), 0)
  assert.equal(await loc('#edEnd').textContent(), '00:14:00')

  const start = await time()
  await click('#edPlay')
  await page.waitForFunction((initial) => document.querySelector('#edTime').textContent !== initial, start)
  await click('#edPlay')
  const paused = await time()
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  assert.equal(await time(), paused)
  assert.notEqual(paused, start)

  // Select a video clip, then seek on the ruler to a point inside it.
  await main.first().click()
  const box = await main.first().boundingBox()
  const x = box.x + box.width * 0.35 - (await ruler.boundingBox()).x
  await ruler.click({ position: { x, y: 6 } })
  const cut = await time()
  assert.notEqual(cut, '00:00:00')
  await click('#edMarkIn')
  await click('#edSplit')
  assert.ok(await loc('#edClearLoop').isDisabled())
  assert.equal(await main.count(), 4)
  assert.ok((await main.first().getAttribute('title')).endsWith(cut))
  await click('#edUndo')
  assert.equal(await main.count(), 3)
  await click('#edRedo')
  assert.equal(await main.count(), 4)
  await click('#edUndo')

  // Use the real pointer handler and trim the first shot's right handle.
  const grip = await main.first().locator('.edGrip[data-edge="right"]').boundingBox()
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2)
  await page.mouse.down()
  await page.mouse.move(grip.x - 38, grip.y + grip.height / 2, { steps: 6 })
  await page.mouse.up()
  assert.ok((await main.first().boundingBox()).width < box.width - 15)
  await click('#edUndo')
  assert.ok(Math.abs((await main.first().boundingBox()).width - box.width) < 1)
  const next = await main.nth(1).boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(next.x + next.width / 2, box.y + box.height / 2, { steps: 8 })
  await page.mouse.up()
  assert.ok(Math.abs((await main.first().boundingBox()).x - box.x - next.width) < 3)
  await click('#edUndo')
  await loc('.edThumb').first().click()
  assert.equal(await main.count(), 4)
  assert.equal(await loc('#edEnd').textContent(), '00:28:00')
  await click('#edUndo')
  console.log('Editor demo: 14 s, I/O loop, play/pause, ruler, split, undo/redo, pointer trim and restore.')

  const video = fileURLToPath(new URL('../src/arc.mp4', import.meta.url))
  await clear()
  await loc('#edFiles').setInputFiles(video)
  await main.first().waitFor()
  await idle()
  assert.equal(await main.count(), 1)
  assert.equal(await loc('#edEnd').textContent(), '00:08:00')
  await main.first().click()
  await loc('#edDuration').fill('1')
  await loc('#edDuration').blur()
  assert.equal(await loc('#edEnd').textContent(), '00:01:00')
  await ruler.click({ position: { x: 1, y: 6 } })
  assert.equal(await time(), '00:00:00')
  await click('#edText')
  const caption = 'Lenspath · 幕后测试'
  await loc('#edCaption').fill(caption)
  await loc('#edCaption').blur()
  await titles.filter({ hasText: caption }).waitFor()
  assert.equal(await loc('#edEnd').textContent(), '00:03:00')
  await shot('editor-caption')

  const archive = await download('#edSave')
  assert.match(archive.name, /\.zip$/i)
  const files = unzipSync(archive.bytes)
  const manifest = JSON.parse(strFromU8(files['edit.json']))
  assert.equal(manifest.fps, 24)
  assert.equal(manifest.assets.length, 1)
  assert.equal(manifest.assets[0].filename, 'arc.mp4')
  assert.ok((await readFile(video)).equals(files['media/' + manifest.assets[0].id + '.bin']))
  const first = manifest.clips.find((c) => c.track === 'V1')
  const subtitle = manifest.clips.find((c) => c.track === 'T1')
  assert.equal(first.frames, 24)
  assert.equal(subtitle.text, caption)
  assert.equal(subtitle.start, 0)
  assert.equal(subtitle.frames, 72)

  await clear()
  await loc('#edPackInput').setInputFiles({
    name: archive.name,
    mimeType: 'application/zip',
    buffer: archive.bytes,
  })
  await titles.filter({ hasText: caption }).waitFor()
  await idle()
  assert.equal(await main.count(), 1)
  assert.equal(await loc('#edEnd').textContent(), '00:03:00')
  console.log('Editor project: arc.mp4, 1 s cut, 3 s caption, original media bytes, ZIP reload.')

  await click('#edExport')
  const movie = await download('#edRender')
  assert.match(movie.name, /\.(mp4|webm)$/i)
  assert.ok(movie.bytes.length > 10000)
  // Decode independently with a native <video>. After the shot stops, only
  // the burned-in white caption should remain against the blank background.
  const evidence = await page.evaluate(
    async ({ base64, type }) => {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
      const v = document.createElement('video')
      const url = URL.createObjectURL(new Blob([bytes], { type }))
      const canvas = document.createElement('canvas')
      canvas.width = 320
      canvas.height = 180
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      const wait = (event) =>
        new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(Error('Video read timeout: ' + event)), 10000)
          v['on' + event] = () => {
            clearTimeout(timer)
            resolve()
          }
          v.onerror = () => {
            clearTimeout(timer)
            reject(Error(v.error?.message || 'Cannot decode the rendered file'))
          }
        })
      async function sample(seconds) {
        const ready = wait('seeked')
        // A seek can complete before Chrome presents the decoded frame to
        // drawImage. Wait for this timestamp, even if the frame is black.
        const presented = new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(Error('Frame not presented at ' + seconds)), 10000)
          const check = (_, frame) => {
            if (Math.abs(frame.mediaTime - seconds) >= 1 / 24) {
              v.requestVideoFrameCallback(check)
              return
            }
            clearTimeout(timer)
            resolve()
          }
          v.requestVideoFrameCallback(check)
        })
        v.currentTime = seconds
        await Promise.all([ready, presented])
        ctx.clearRect(0, 0, 320, 180)
        ctx.drawImage(v, 0, 0, 320, 180)
        const pixels = ctx.getImageData(0, 0, 320, 180).data
        let picture = 0,
          ink = 0
        for (let i = 0; i < pixels.length; i += 4) {
          if (i < 320 * 125 * 4) {
            if (Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) > 32) picture++
          } else if (Math.min(pixels[i], pixels[i + 1], pixels[i + 2]) > 180) ink++
        }
        return { picture, ink }
      }
      try {
        const ready = wait('loadeddata')
        v.src = url
        await ready
        return {
          duration: v.duration,
          width: v.videoWidth,
          height: v.videoHeight,
          early: await sample(0.5),
          late: await sample(2),
        }
      } finally {
        v.removeAttribute('src')
        v.load()
        URL.revokeObjectURL(url)
      }
    },
    {
      base64: movie.bytes.toString('base64'),
      type: movie.name.endsWith('.mp4') ? 'video/mp4' : 'video/webm',
    },
  )
  assert.ok(Math.abs(evidence.duration - 3) < 1 / 24, JSON.stringify(evidence))
  assert.equal(evidence.width / evidence.height, 16 / 9)
  assert.ok(evidence.early.picture > 1000, JSON.stringify(evidence))
  assert.ok(evidence.late.picture < 50 && evidence.late.ink > 20, JSON.stringify(evidence))
  assert.deepEqual(errors, [])
  console.log('Editor render:', movie.name, evidence)
} finally {
  await browser.close()
}
