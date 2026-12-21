import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const url = (process.env.DEMO_URL || new URL('../dist/index.html', import.meta.url).href).split('#')[0]
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
const errors = []
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    offline: url.startsWith('file:'),
    reducedMotion: 'no-preference',
  })
  page.on('pageerror', (err) => errors.push(err.message))
  page.setDefaultTimeout(12000)
  await page.goto(url, { timeout: 60000 })
  await page.waitForFunction(() => document.querySelector('#lpGlass')?.naturalWidth > 0)
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [320, 648],
    [768, 1024],
    [1024, 768],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => scrollTo(0, 0))
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'overflow ' + width,
    )
    const menu = page.locator('#lpMore:visible, #lpHamburger:visible')
    await menu.click()
    assert.ok(await page.locator('#lpLinks').isVisible())
    await page.keyboard.press('Escape')
    assert.ok(await page.locator('#lpLinks').isHidden())

    await page.click('#enterGate')
    for (const key of ['16:9', '1:1', '2.39:1', '9:16']) {
      await page.click('#framings [data-ratio="' + key + '"]')
      const rect = await page.locator('#heroMatte').boundingBox()
      if (width === 390 && key === '9:16') assert.ok(rect.width > 280)
      const [w, h] = key.split(':').map(Number)
      assert.ok(Math.abs(rect.width / rect.height - w / h) < 0.01, key)
      assert.ok(rect.x >= -1 && rect.x + rect.width <= width + 1)
    }
    if ([1440, 390].includes(width)) {
      await page.click('#findFrame')
      await page.waitForFunction(() => document.querySelector('#vfPreview').height === 1920)
      assert.equal(await page.textContent('#vfRatio [aria-pressed=true]'), '9:16')
      await page.click('#vfClose')
    }
    await page.keyboard.press('Escape')
    assert.ok(await page.isHidden('#framings'))
    await page.click('#lpTop')
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const expected = ['screenplay', 'shotwall', 'photomove', 'match']
  for (const [i, id] of expected.entries()) {
    await page.locator('#steps button').nth(i).click()
    assert.equal(await page.locator('#toolGrid button').count(), 4)
    assert.ok(await page.isVisible('#toolGrid [data-go=' + id + ']'))
    if (i)
      await page.waitForFunction(() =>
        [...document.querySelectorAll('#toolGrid img')].every((im) => im.naturalWidth),
      )
  }
  assert.deepEqual(errors, [])
  console.log(
    'Design OK: six viewports, menus, aspect ratios, finder handoff, stage filters and reduced motion',
  )
} finally {
  await browser.close()
}
