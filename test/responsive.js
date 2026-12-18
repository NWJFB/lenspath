import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'

const webKit = process.env.BROWSER_ENGINE === 'webkit'
const browser = webKit
  ? await webkit.launch()
  : await chromium.launch({
      channel: process.env.BROWSER_CHANNEL || 'chrome',
      args: ['--enable-unsafe-swiftshader'],
    })
const url = (process.env.DEMO_URL || new URL('../dist/index.html', import.meta.url).href).split('#')[0]
const errors = []
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
    offline: url.startsWith('file:'),
  })
  page.setDefaultTimeout(15000)
  page.on('pageerror', (e) => errors.push(e.message))
  const find = (s) => page.locator(s)
  const touch = (s) => find(s).tap()
  const size = async (width, height) => {
    await page.setViewportSize({ width, height })
    await page.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [width, height])
    await page.evaluate(
      () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok()))),
    )
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      'overflow at ' + width,
    )
  }
  // An element can have a box while hidden underneath a fixed drawer.
  const accessible = async (...selectors) => {
    for (const s of selectors) {
      const ok = await find(s).evaluate((el) => {
        const r = el.getBoundingClientRect()
        return (
          r.width >= 27 &&
          r.height >= 27 &&
          r.left >= -1 &&
          r.right <= innerWidth + 1 &&
          r.top >= -1 &&
          r.bottom <= innerHeight + 1 &&
          el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
        )
      })
      assert.ok(ok, s + ' unreachable at ' + JSON.stringify(page.viewportSize()))
    }
  }
  await page.goto(url, { timeout: 60000 })
  await page.waitForFunction(() => document.querySelector('#lpGlass')?.naturalWidth > 0)
  for (const [w, h] of [
    [320, 568],
    [375, 667],
    [430, 932],
    [768, 1024],
    [568, 320],
    [844, 390],
    [390, 844],
  ]) {
    await size(w, h)
    await accessible('#lpHamburger', '#watchReel', '#enterGate', '.lensIntro [data-go=studio]')
    if (w < h)
      await accessible(
        '.pocketRail [data-go=edit]',
        '.pocketRail [data-go=motion]',
        '.pocketRail [data-go=screenplay]',
      )
  }
  await touch('#enterGate')
  await touch('#coverNext')
  await page.waitForFunction(() => document.getElementById('chapterCount').textContent.startsWith('02'))
  await size(844, 390)
  await accessible('#coverNext', '#findFrame')
  assert.match(await find('#chapterCount').textContent(), /^02/)
  await touch('#lpTop')
  await size(390, 844)
  await touch('.lensIntro [data-go=studio]')
  const pane = (id) => '#studioDock [data-pane=' + id + ']'
  await accessible('#homeBtn', '#openSearch', '#canvas', ...['camera', 'actors', 'board', 'edit'].map(pane))
  await touch(pane('camera'))
  await find('#cameraPanel').waitFor()
  await size(844, 390)
  assert.equal(await find(pane('camera')).getAttribute('aria-pressed'), 'true')
  await accessible('#canvas', pane('actors'))
  await touch(pane('actors'))
  await find('#actorPanel').waitFor()
  await touch(pane('board'))
  await size(390, 844)
  await touch(pane('edit'))
  const main = find('#edBoard [data-track=V1] .edClip')
  await main.first().waitFor({ timeout: 45000 })
  await find('#edBusy').waitFor({ state: 'hidden' })
  assert.equal(await main.count(), 3)
  const cut = ['#edPlay', '#edUndo', '#edSplit', '#edShowBin', '#edShowProps', '#edExport', '#edExit']
  await accessible(...cut)
  await touch('#edSplit')
  assert.equal(await main.count(), 4)
  await size(844, 390)
  await accessible(...cut)
  assert.equal(await main.count(), 4)
  await touch('#edUndo')
  assert.equal(await main.count(), 3)
  await touch('#edShowProps')
  await accessible('#edHideProps')
  await touch('#edHideProps')
  await size(320, 568)
  await accessible(...cut)
  await touch('#edShowBin')
  await accessible('#edHideBin')
  await touch('#edHideBin')
  await size(1440, 900)
  assert.ok((await find('#edProps').isVisible()) && (await find('#edBin').isVisible()))
  assert.equal(await main.count(), 3)
  await touch('#edExit')
  assert.ok(await find('#studioDock').isHidden())
  await accessible('#canvas', '#homeBtn')
  await size(390, 844)
  await touch('#homeBtn')
  await accessible('#lpHamburger')
  assert.deepEqual(errors, [])
  console.log(
    'Touch controls, framing, 3D tabs, rotation, split, undo, drawers and desktop restore passed in',
    webKit ? 'WebKit' : 'Chrome',
  )
} finally {
  await browser.close()
}
