import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { readFile } from 'node:fs/promises'
import { unzipSync, strFromU8 } from 'fflate'

const url = process.env.DEMO_URL || new URL('../dist/index.html', import.meta.url).href
if (!process.env.REFERENCE) throw Error('Set REFERENCE to a local full-body clip (at least 5 seconds).')
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const context = await browser.newContext({ viewport: { width: 1500, height: 960 }, acceptDownloads: true })
  if (url.startsWith('file:')) await context.setOffline(true)
  const page = await context.newPage()
  page.setDefaultTimeout(60000)
  const errors = [],
    requests = []
  page.on('pageerror', (e) => {
    console.error(e.message)
    errors.push(e.message)
  })
  const el = (id) => page.locator('#' + id)
  const click = (id) => el(id).click()
  const snap = async (file) => {
    if (process.env.MOTION_OUT) await page.screenshot({ path: process.env.MOTION_OUT + file + '.png' })
  }
  async function download(action, name) {
    const event = page.waitForEvent('download', { timeout: 90000 })
    await action()
    const data = await event
    if (process.env.MOTION_OUT) await data.saveAs(process.env.MOTION_OUT + name)
    return readFile(await data.path())
  }
  await page.goto(url.split('#')[0] + '#studio')
  await page.locator('.card img[src]').nth(4).waitFor()
  page.on('request', (r) => {
    if (!/^https?:/.test(r.url())) return
    const path = new URL(r.url())
    if (
      path.origin === new URL(url).origin &&
      r.method() === 'GET' &&
      /\/(?:capture-(?:model|loader|wasm)-[0-9a-f]{12}\.bin|cover-\w+\.webp)$/.test(path.pathname)
    )
      return
    requests.push(r.url())
  })
  await click('openLab')
  await el('referenceFile').setInputFiles(process.env.REFERENCE)
  await page.waitForFunction(() => !document.querySelector('#processVideo').disabled)
  await el('clipStart').fill(process.env.START || '0')
  await el('clipStart').press('Tab')
  await click('processVideo')
  await page.waitForFunction(
    () => document.querySelector('#labInfo').textContent.match(/已识别|失败|取消提取/),
    null,
    { timeout: 120000 },
  )
  const info = await el('labInfo').innerText()
  console.log(info)
  await snap('Lab')
  assert.match(info, /已识别/)
  await click('compare')
  await page.waitForFunction(() => +document.querySelector('#syncTime').value > 0.33)
  await click('compare')
  await click('sidePose')
  await snap('Side')
  await click('resetPose')
  const glb = await download(() => click('whiteFile'), 'Motion.glb')
  assert.equal(glb.toString('ascii', 0, 4), 'glTF')
  const joint = JSON.parse((await download(() => click('landmarkFile'), 'Motion.json')).toString())
  assert.equal(joint.frames.length, 60)
  assert.equal(joint.frames[0].length, 33)
  assert.ok(new Set(joint.frames.map((f) => f[15][1])).size > 3)
  await click('applyClip')
  await el('lab').waitFor({ state: 'hidden' })
  assert.equal(await el('set').inputValue(), 'studio')
  await snap('Stage')
  await click('export')
  const pack = await download(() => page.getByRole('button', { name: /完整分镜包/ }).click(), 'Motion.zip')
  const files = unzipSync(pack)
  const p = JSON.parse(strFromU8(files['project.json']))
  assert.equal(p.shots[0].duration, 5)
  assert.ok(glb.equals(files['assets/' + p.actors[0].asset + '.glb']))
  assert.ok(!Object.keys(files).some((x) => /\.(mp4|webm|mov)$/i.test(x)))
  await click('undo')
  assert.equal(await el('set').inputValue(), 'city')
  await el('input').setInputFiles({ name: 'motion.zip', mimeType: 'application/zip', buffer: pack })
  await page.waitForFunction(() => document.querySelector('#set').value === 'studio')
  await click('export')
  const movie = await download(
    () => page.getByRole('button', { name: /预演视频 · 1280/ }).click(),
    'Motion.mp4',
  )
  assert.ok(movie.length > 10000)
  assert.deepEqual(errors, [])
  assert.deepEqual(requests, [])
  console.log('Verified local reference, 3D preview, animation, joint track, ZIP readback and video render')
} finally {
  await browser.close()
}
