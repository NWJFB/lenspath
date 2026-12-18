import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { unzipSync, strFromU8 } from 'fflate'

const url = process.env.DEMO_URL || new URL('../dist/index.html', import.meta.url).href
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
    offline: url.startsWith('file:'),
  })
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.message)
  })
  page.on('request', (r) => {
    if (r.method() !== 'GET' || (url.startsWith('file:') && r.url().startsWith('http')))
      errors.push(r.method() + r.url().slice(0, 90))
  })
  page.setDefaultTimeout(45000)
  const grab = async (id) => {
    const event = page.waitForEvent('download', { timeout: 120000 })
    await page.click('#' + id)
    return readFile(await (await event).path())
  }
  const snap = async (name) => {
    if (process.env.AUDIT_DIR)
      await page.screenshot({ path: process.env.AUDIT_DIR + '/' + name + '.jpg', quality: 88 })
  }
  const draft = () => page.evaluate(() => JSON.parse(localStorage.getItem('lenspath:draft:v2')))
  const screen = async (w) => {
    await page.setViewportSize({ width: w, height: w === 1440 ? 900 : 844 })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
    if (await page.locator('.lpPanel[open]').count())
      assert.ok(
        await page.locator('.lpPanel[open] .lpBody').evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      )
  }
  await page.goto(url + '#create')
  await page.waitForFunction(() => document.querySelector('#labPic')?.naturalWidth > 0)
  assert.equal(await page.locator('#lab').count(), 1)
  assert.ok(
    await page.locator('#create').evaluate((el) => el.clientWidth === document.documentElement.clientWidth),
  )
  await snap('lab6')
  await screen(390)
  await snap('labMobile6')
  await screen(1440)
  for (const name of ['musiccut', 'workflow', 'shotwall', 'photomove', 'match']) {
    await page.click('#labPick [data-tool=' + name + ']')
    assert.equal(await page.getAttribute('#labOpen', 'data-go'), name)
  }
  await page.click('#labOpen')
  await page.waitForSelector('#cmColors button')
  const before = await draft()
  await page.click('#cmChoices [data-key=rain]')
  await page.waitForSelector('#cmOne:enabled')
  await page.locator('#cmFile').setInputFiles('src/cover-tide.webp')
  await page.waitForSelector('#cmOne:enabled')
  await page.locator('#cmMix').fill('76')
  await page.locator('#cmWipe').fill('47')
  await snap('match6')
  const palette = unzipSync(await grab('cmPack'))
  assert.ok(JSON.parse(strFromU8(palette['palette.json'])).colors.length >= 2)
  assert.ok(palette['preview.png'].length > 2500)
  assert.equal(strFromU8(palette['grade.cube']).trim().split('\n').length, 33 ** 3 + 4)
  assert.deepEqual(Buffer.from(palette['grade.cube']), await grab('cmCube'))
  await screen(390)
  await snap('matchMobile6')
  await screen(1440)
  await page.click('#cmAll')
  const after = await draft()
  assert.ok(after.shots.every((s) => s.grade?.warmth === after.shots[0].grade.warmth))
  assert.notDeepEqual(after, before)
  await page.click('#undo')
  assert.deepEqual(await draft(), before)
  await page.click('#homeBtn')
  await page.click('#labPick [data-tool=workflow]')
  await page.click('#labOpen')
  const upload = (template) =>
    page
      .locator('#wfFile')
      .setInputFiles({
        name: 'test.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(template)),
      })
  await upload({ nodes: [] })
  await page.getByText(/普通画布 JSON/).waitFor()
  const mock = {
    1: { class_type: 'CLIPTextEncode', inputs: { text: 'old' } },
    2: { class_type: 'KSampler', inputs: { seed: 123, positive: ['1', 0] } },
    3: { class_type: 'LoadImage', inputs: { image: 'old.png' } },
  }
  await upload(mock)
  await page.waitForSelector('#wfText:visible')
  assert.equal(await page.inputValue('#wfText'), '1')
  await page.selectOption('#wfStart', '3')
  await page.selectOption('#wfSeed', '2')
  await page.fill('#wfNumber', '666')
  await page.fill('#wfPrompt', '日落，缓慢推进。')
  await snap('workflow6')
  await screen(390)
  await snap('workflowMobile6')
  await screen(1440)
  const pack = unzipSync(await grab('wfAll'))
  const manifest = JSON.parse(strFromU8(pack['manifest.json']))
  assert.equal(manifest.jobs.length, after.shots.length)
  for (const item of manifest.jobs) {
    const graph = JSON.parse(strFromU8(pack[item.graph]))
    assert.equal(graph[1].inputs.text, item.prompt)
    assert.equal(graph[2].inputs.seed, 666)
    assert.equal(graph[3].inputs.image, item.start)
    for (const name of [item.start, item.end]) assert.ok(pack['input/' + name].length > 3000)
  }
  assert.equal(manifest.jobs[0].prompt, '日落，缓慢推进。')
  assert.deepEqual(await draft(), before)
  assert.deepEqual(errors, [])
  console.log(
    'PASS: lab, LUT, local import, grade all + undo, ComfyUI graph maps and PNG pairs for ' +
      manifest.jobs.length +
      ' shots',
  )
} finally {
  await browser.close()
}
