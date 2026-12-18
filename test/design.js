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
    await page.waitForFunction(
      () => document.getElementById('lpHero').style.getPropertyValue('--open') === '0',
    )
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'overflow ' + width,
    )
    const menu = page.locator('#lpMore:visible, #lpHamburger:visible')
    await menu.click()
    assert.ok(await page.locator('#lpLinks').isVisible())
    await page.keyboard.press('Escape')
    assert.ok(await page.locator('#lpLinks').isHidden())
    if (![1440, 390].includes(width)) continue
    await page.evaluate(() => scrollTo(0, document.querySelector('#opening').clientHeight * 0.36))
    await page.waitForFunction(() => {
      const f = +document.querySelector('#lpHero').style.getPropertyValue('--open')
      return f > 0.1 && f < 0.6 && document.querySelector('.lensIntro').inert
    })
    assert.match(await page.locator('#irisGate').evaluate((el) => el.style.clipPath), /^ellipse/)
    await page.evaluate(() => scrollTo(0, 0))
    await page.waitForFunction(() => !document.querySelector('.lensIntro').inert)
    await page.locator('#enterGate').click()
    await page.waitForFunction(
      () =>
        Math.abs(
          document.querySelector('#projection').getBoundingClientRect().top -
            document.querySelector('.lpNav').offsetHeight,
        ) < 2 && document.querySelector('#irisGate').style.clipPath === 'none',
    )
    await page.locator('#lpTop').click()
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.waitForFunction(
    () =>
      getComputedStyle(document.querySelector('#opening')).position === 'relative' &&
      getComputedStyle(document.querySelector('#irisGate')).clipPath === 'none',
  )
  await page.locator('.benchToggle[data-show="4"]').click()
  assert.ok(await page.locator('#benchPicture').isVisible())
  await page.keyboard.press('ArrowDown')
  assert.ok(await page.locator('#lpWipe').isVisible())
  assert.ok(await page.locator('#benchPicture').isHidden())
  assert.deepEqual(errors, [])
  console.log(
    'Design OK: six viewports, menus, reversible iris, navigation, reduced motion and keyboard previews',
  )
} finally {
  await browser.close()
}
