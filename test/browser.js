import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { unzipSync, strFromU8 } from 'fflate'
import { readFile } from 'node:fs/promises'
import { parseProject, total } from '../src/model.js'

const url = process.env.DEMO_URL || new URL('../dist/index.html', import.meta.url).href
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
  if (url.startsWith('file:')) await context.setOffline(true)
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  const click = (id) => page.locator('#' + id).click()
  const pick = async (label) => page.getByRole('button', { name: label }).click()
  async function download(action) {
    const event = page.waitForEvent('download', { timeout: 45000 })
    await action()
    const data = await event
    if (process.env.SAMPLE && data.suggestedFilename().endsWith('.zip')) await data.saveAs(process.env.SAMPLE)
    return readFile(await data.path())
  }
  function checkPNG(file) {
    const b = Buffer.from(file)
    assert.equal(b.toString('ascii', 1, 4), 'PNG')
    assert.equal(b.readUInt32BE(16), 1920)
    assert.equal(b.readUInt32BE(20), 1080)
    assert.ok(b.length > 90000, 'Check for empty canvas')
  }
  await page.goto(url)
  await page.locator('.card img[src]').nth(4).waitFor()
  assert.deepEqual(errors, [])
  if (process.env.PREVIEW) await page.screenshot({ path: process.env.PREVIEW })
  console.log('Rendered five demo shots', url)
  const file = await download(() => click('capture'))
  checkPNG(file)
  await click('play')
  await page.waitForFunction(() => Number(document.querySelector('#scrub').value) > 0.1)
  await click('play')
  await click('generate')
  assert.equal(await page.locator('#count').innerText(), '3 镜 · 12 秒')
  await click('undo')
  assert.equal(await page.locator('.card').count(), 5)
  await click('redo')
  await click('export')
  const pack = unzipSync(await download(() => pick('完整分镜包')))
  const project = parseProject(strFromU8(pack['project.json']))
  assert.deepEqual(
    project.shots.map((s) => s.motion),
    ['push', 'orbit', 'still'],
  )
  assert.equal(total(project), 12)
  assert.equal(Object.keys(pack).length, 5)
  for (const name of ['01.png', '02.png', '03.png']) checkPNG(pack[name])
  const md = strFromU8(pack['storyboard.md'])
  assert.equal(md.match(/@图1 /g).length, 3)
  assert.ok(md.includes('85mm'))
  console.log('Verified PNG dimensions, ZIP and shot parameters')
  await click('duplicate')
  await click('right')
  assert.equal(await page.locator('.card').count(), 4)
  await page
    .locator('#input')
    .setInputFiles({
      name: 'readback.json',
      mimeType: 'application/json',
      buffer: Buffer.from(pack['project.json']),
    })
  await page.locator('.card').nth(3).waitFor({ state: 'detached' })
  await click('export')
  const saved = await download(() => pick('可编辑工程'))
  assert.deepEqual(parseProject(saved.toString()), project)
  await page.reload()
  await page.locator('.card img[src]').nth(2).waitFor()
  assert.equal(await page.locator('.card').count(), 3)
  await page.locator('#aspect').selectOption('9:16')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('.matte.vertical').waitFor()
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390)
  const portrait = await download(() => click('capture'))
  assert.equal(portrait.readUInt32BE(16), 1080)
  assert.equal(portrait.readUInt32BE(20), 1920)
  if (process.env.MOBILE) await page.screenshot({ path: process.env.MOBILE, fullPage: true })
  assert.deepEqual(errors, [])
  console.log('Verified editing, round trip, persistence and portrait output')
} finally {
  await browser.close()
}
