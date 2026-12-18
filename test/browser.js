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
  page.setDefaultTimeout(60000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  const click = (id) => page.locator('#' + id).click()
  const pick = async (label) => page.getByRole('button', { name: label }).click()
  async function download(action) {
    const event = page.waitForEvent('download', { timeout: 120000 })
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
  await page.goto(url.split('#')[0]+'#studio')
  await page.locator('.card img[src]').nth(4).waitFor()
  assert.deepEqual(errors, [])
  if (process.env.PREVIEW) await page.screenshot({ path: process.env.PREVIEW })
  console.log('Rendered five demo shots', url)
  const file = await download(() => click('capture'))
  checkPNG(file)
  await page.locator('#aspect').selectOption('9:16')
  await click('check')
  assert.match(await page.locator('#content').innerText(), /出画/)
  await pick('全员入画')
  await click('check')
  assert.doesNotMatch(await page.locator('#content').innerText(), /01 · [^\n]*出画/)
  await click('close')
  await click('undo')
  await click('undo')
  assert.equal(await page.locator('#aspect').inputValue(), '16:9')
  await click('play')
  await page.waitForFunction(() => Number(document.querySelector('#scrub').value) > 0.1)
  await click('play')
  await click('safe')
  assert.ok(await page.locator('#safety').isVisible())
  await click('safe')
  await click('generate')
  assert.equal(await page.locator('#count').innerText(), '3 镜 · 12 秒')
  await click('undo')
  assert.equal(await page.locator('.card').count(), 5)
  await click('redo')
  await click('export')
  const archive = await download(() => pick('完整分镜包'))
  const pack = unzipSync(archive)
  const project = parseProject(strFromU8(pack['project.json']))
  assert.deepEqual(
    project.shots.map((s) => s.motion),
    ['push', 'orbit', 'still'],
  )
  assert.equal(total(project), 12)
  assert.equal(Object.keys(pack).length, 9)
  for (const name of ['01.png', '02.png', '03.png', '01-end.png', '02-end.png', '03-end.png'])
    checkPNG(pack[name])
  const md = strFromU8(pack['storyboard.md'])
  assert.equal(md.match(/@图1 /g).length, 3)
  assert.ok(md.includes('85mm'))
  console.log('Verified PNG dimensions, ZIP and shot parameters')
  await click('duplicate')
  await click('right')
  assert.equal(await page.locator('.card').count(), 4)
  await page.locator('#input').setInputFiles({
    name: 'readback.json',
    mimeType: 'application/json',
    buffer: Buffer.from(pack['project.json']),
  })
  await page.locator('.card').nth(3).waitFor({ state: 'detached' })
  await click('export')
  const saved = await download(() => pick('可编辑工程'))
  assert.deepEqual(parseProject(saved.toString()), project)
  await click('blockTab')
  await click('to')
  const coord = page.getByLabel('横向 X数值')
  await coord.fill('-2')
  await coord.press('Tab')
  await click('follow')
  assert.equal(await page.locator('#follow').innerText(), '已跟随')
  if (process.env.BLOCKING) await page.screenshot({ path: process.env.BLOCKING })
  await click('shotTab')
  await click('dolly')
  await page.locator('#scrub').evaluate((el) => {
    el.value = '2.5'
    el.dispatchEvent(new Event('input'))
  })
  await click('keyframe')
  assert.equal(await page.locator('#keys [data-t]').count(), 3)
  await click('switchMode')
  await click('generate')
  await page.locator('.card').nth(1).click()
  assert.match(await page.locator('#subtitle').innerText(), /周野/)
  await click('export')
  const srt = await download(() => pick('对白字幕'))
  assert.match(srt.toString(), /林岚：你听见了吗/)
  await page.locator('#set').selectOption('desert')
  await page
    .locator('#input')
    .setInputFiles({ name: 'restore.zip', mimeType: 'application/zip', buffer: archive })
  await page.waitForFunction(() => document.querySelector('#set').value === 'city')
  await click('export')
  assert.deepEqual(parseProject((await download(() => pick('可编辑工程'))).toString()), project)
  console.log('Verified actor controls, dolly zoom, keyframes, shot/reverse shot, SRT and ZIP restoration')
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
  if (process.env.MODEL) {
    await page.locator('#glb').setInputFiles(process.env.MODEL)
    await page.locator('#actor option').nth(2).waitFor({ state: 'attached' })
    await click('export')
    const modelProject = parseProject((await download(() => pick('可编辑工程'))).toString())
    assert.match(modelProject.actors[2].asset, /^glb-/)
    console.log('Imported custom GLB through the app')
  }
  if (process.env.CLIP) {
    const one = { ...project, aspect: '16:9', shots: [{ ...project.shots[0], duration: 1 }] }
    await page
      .locator('#input')
      .setInputFiles({
        name: 'one.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(one)),
      })
    await page.locator('.card').nth(1).waitFor({ state: 'detached' })
    await click('export')
    const event = page.waitForEvent('download', { timeout: 120000 })
    await pick('预演视频 · 1280')
    await (await event).saveAs(process.env.CLIP)
    console.log('Rendered one second of video through the app')
  }
  assert.deepEqual(errors, [])
  console.log('Verified editing, round trip, persistence and portrait output')
} finally {
  await browser.close()
}
