import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = (process.env.DEMO_URL || new URL('../dist/index.html', import.meta.url).href).split('#')[0]
const audit = process.env.AUDIT_DIR
if (audit) await mkdir(audit, { recursive: true })
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
const errors = []
try {
  for (const [width, height, reducedMotion] of [
    [1440, 960, 'no-preference'],
    [390, 844, 'no-preference'],
    [390, 844, 'reduce'],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      reducedMotion,
      offline: url.startsWith('file:'),
    })
    page.setDefaultTimeout(20000)
    page.on('pageerror', e => errors.push(e.message))
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)) })
    const reel = page.locator('.sceneReel')
    const selected = page.locator('#lpPage [data-dot][aria-pressed=true]')
    const scroll = () => page.evaluate(() => scrollY)
    const choose = async id => {
      await page.locator(id).click()
      await page.mouse.move(2, 2)
    }
    const center = async place => {
      // A long smooth scroll passes through several other active dots.
      await page.waitForFunction(key => {
        const dot = document.querySelector('#lpPage [data-dot][aria-pressed=true]')
        const item = document.querySelector('.sceneFrame[data-place="' + key + '"]')
        const track = document.querySelector('.sceneReel')
        if (dot?.dataset.dot !== key || !item || !track) return false
        const a = item.getBoundingClientRect(), b = track.getBoundingClientRect()
        return Math.abs(a.x + a.width / 2 - b.x - b.width / 2) < 2
      }, place, { timeout: 10000 })
      assert.equal(await selected.count(), 1)
    }
    const stable = async place => {
      // Stay still for a full autoplay interval plus time for a smooth slide.
      const start = await reel.evaluate(e => e.scrollLeft)
      await page.waitForTimeout(5100)
      assert.equal(await selected.getAttribute('data-dot'), place)
      assert.ok(Math.abs(await reel.evaluate(e => e.scrollLeft) - start) <= 2)
    }
    const enter = async () => {
      await page.mouse.move(2, 2)
      await page.locator('#venues').evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'instant' }))
      await page.waitForFunction(() => {
        const r = document.querySelector('.sceneReel').getBoundingClientRect()
        return r.top >= 0 && r.bottom <= innerHeight
      })
      return scroll()
    }
    const screenshot = async name => {
      if (audit) await page.screenshot({ path: join(audit, 'venues-' + name + '.jpg'), quality: 93 })
    }
    await page.goto(url)
    await page.locator('#lpSceneToggle').waitFor({ state: 'attached' })
    await center('glacier')
    assert.ok(await reel.evaluate(e => e.getBoundingClientRect().top >= innerHeight))
    const top = await enter()
    assert.ok(top > 0)
    if (reducedMotion === 'reduce') {
      await stable('glacier')
      await choose('#lpNext')
      await center('orbital')
      await screenshot('reduced')
      console.log('Reduced motion: no automatic movement; manual navigation works.')
    } else {
      await center('orbital')
      assert.equal(await scroll(), top)
      await screenshot(String(width))
      if (width === 1440) {
        await choose('#lpSceneToggle')
        await stable('orbital')
        await choose('#lpPrev')
        await center('glacier')
        await choose('#lpNext')
        await center('orbital')
        await choose('#lpPage [data-dot=studio]')
        await center('studio')
        await screenshot('paused')
        await choose('#lpSceneToggle')
        await center('glacier')
        assert.equal(await scroll(), top)
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
        assert.ok(await reel.evaluate(e => e.getBoundingClientRect().top >= innerHeight))
        await stable('glacier')
        assert.equal(await scroll(), 0)
        const returned = await enter()
        await center('orbital')
        assert.equal(await scroll(), returned)
        console.log('Desktop: autoplay, pause, manual controls, wrap, offscreen stop and return.')
      } else {
        assert.equal(await scroll(), top)
        console.log('390px: carousel enters the next scene without shifting page scroll.')
      }
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
    await page.close()
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
