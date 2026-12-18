import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { readFile } from 'node:fs/promises'
import { unzipSync } from 'fflate'
const url = process.env.DEMO_URL || new URL('../dist/index.html', import.meta.url).href
const b = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const p = await b.newPage({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
    offline: url.startsWith('file:'),
    acceptDownloads: true,
  })
  const errors = []
  p.setDefaultTimeout(28000)
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.message)
  })
  p.on('console', (m) => {
    if (m.type() === 'error') {
      console.error(m.text().slice(0, 250))
      errors.push(m.text().slice(0, 150))
    }
  })
  const loc = (s) => p.locator(s)
  const click = (s) => loc(s).click()
  const project = () => p.evaluate(() => JSON.parse(localStorage.getItem('lenspath:draft:v2')))
  async function download(s, file) {
    const wait = p.waitForEvent('download', { timeout: 60000 })
    await click(s)
    const d = await wait
    if (process.env.AUDIT_DIR) await d.saveAs(process.env.AUDIT_DIR + '/' + file)
    return readFile(await d.path())
  }
  const shot = async (name) => {
    if (process.env.AUDIT_DIR)
      await p.screenshot({ path: process.env.AUDIT_DIR + '/' + name + '.jpg', quality: 94 })
  }
  await p.goto(url)
  await p.waitForFunction(() => document.querySelector('#heroLens img')?.naturalWidth > 0)
  await click('#coverNext')
  await loc('#lpHero[data-shot=rain]').waitFor()
  await click('[data-slide="2"]')
  await loc('#lpHero[data-shot=tide]').waitFor()
  await click('#lpAmbience')
  await loc('#lpAmbience[aria-pressed=true]').waitFor()
  await click('#findFrame')
  await p.waitForFunction(() => document.querySelector('#vfPreview').width === 1920)
  await click('#vfSnap')
  await p.getByRole('button', { name: '9:16', exact: true }).click()
  await loc('#vfZoom').fill('45')
  await loc('#vfPreview').press('ArrowDown')
  await click('#vfSnap')
  assert.equal(await loc('#vfPreview').evaluate((c) => c.height), 1920)
  await loc('#vfFile').setInputFiles(fileURLToPath(new URL('../src/cover-villa.webp', import.meta.url)))
  await p.waitForFunction(() => document.querySelector('#vfNote').textContent.includes('本机图片'))
  await click('#vfRatio button:first-child')
  await click('#vfSnap')
  await shot('contact5')
  const zip = unzipSync(await download('#vfPack', 'Finder.zip'))
  assert.equal(Object.keys(zip).length, 5)
  assert.ok(zip['board.jpg'].length > 12000)
  assert.match(new TextDecoder().decode(zip['shots.md']), /45 mm/)
  await click('#vfClose')
  await click('#lpAmbience')
  console.log('Verified finder, photo import, 3 crops, clean JPEG, sheet and Markdown export.')
  const before = await project()
  await click('#tourToggle')
  await p.waitForFunction(() => document.querySelector('#tourClip').currentTime > 0.12)
  await click('#tourToggle')
  await loc('#tourSeek').fill('96')
  await p.waitForFunction(() => document.querySelector('#tourLens').textContent === '43 mm')
  await shot('arc5')
  await click('#tryTakes')
  await loc('#takes').waitFor()
  await click('#takeClose')
  await loc('#takes').waitFor({ state: 'detached' })
  assert.deepEqual(await project(), before)
  await click('#tryTakes')
  await loc('#takeSeek').fill('52')
  await click('#takeB')
  await loc('#takeRigB').selectOption('surge')
  await shot('compare5')
  const sheet = await download('#takeGrid', 'Takes.jpg')
  assert.ok(sheet.byteLength > 30000)
  await click('#takeApply')
  await loc('#takes').waitFor({ state: 'detached' })
  const adopted = await project()
  assert.equal(adopted.title, '天台回响')
  assert.equal(adopted.shots.length, 1)
  assert.ok(adopted.shots[0].keys.length > 2)
  await click('#undo')
  console.log(
    'Verified synchronized demo, cancel without draft changes, 3 camera takes, grid export and adoption.',
  )
  await click('#homeBtn')
  await click('#optics [data-mode=fixed]')
  await click('#optics [data-lens="120"]')
  await click('#optics [data-use]')
  await loc('#homeBtn').waitFor()
  assert.equal((await project()).shots[0].lens, 120)
  assert.equal((await project()).shots[0].distance, 5)
  await click('#homeBtn')
  await click('#optics [data-mode=dolly]')
  await click('#optics [data-lens="18"]')
  await click('#optics [data-use]')
  assert.equal((await project()).shots[0].keys.at(-1).lens, 18)
  await click('#openTakes')
  await click('#takeClose')
  await click('#homeBtn')
  await p.setViewportSize({ width: 390, height: 844 })
  await click('#findFrame')
  await loc('#vfSnap').waitFor()
  await shot('vfmobile5')
  await click('#vfClose')
  assert.deepEqual(errors, [])
  console.log(
    'Verified fixed position and dolly zoom from optical demo to active shot and editor entry point.',
  )
} finally {
  await b.close()
}
