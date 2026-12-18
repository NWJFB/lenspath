import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { readFile } from 'node:fs/promises'
import { unzipSync, strFromU8 } from 'fflate'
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
  const errors = []
  page.setDefaultTimeout(35000)
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.message)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('dialog', (d) => d.accept())
  const $ = (id) => page.locator('#' + id)
  const click = (id) => $(id).click()
  const value = (id) => $(id).inputValue()
  const snap = async (name) => {
    if (process.env.AUDIT_DIR)
      await page.screenshot({ path: process.env.AUDIT_DIR + '/' + name + '.jpg', quality: 90 })
  }
  const range = async (id, f) =>
    $(id).evaluate((el, f) => {
      el.value = f
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }, f)
  const idle = async () => {
    await $('rfBusy').waitFor({ state: 'hidden', timeout: 150000 })
    console.log(await $('rfInfo').textContent())
    assert.deepEqual(errors, [])
  }
  const download = async (action) => {
    const [d] = await Promise.all([page.waitForEvent('download', { timeout: 180000 }), action()])
    return readFile(await d.path())
  }
  await page.goto(url.split('#')[0]+'#studio')
  await page.locator('.card img[src]').nth(4).waitFor()
  await click('openRef')
  await snap('rf-in')
  const sample = !process.env.REEL
  if (sample) await click('rfDemo')
  else {
    await $('rfFile').setInputFiles(process.env.REEL)
    await idle()
    await click('rfScan')
  }
  await idle()
  await page.locator('#rfStrip img[src]').nth(4).waitFor()
  await page.locator('#rfTrio img[src]').nth(2).waitFor()
  assert.equal(await page.locator('#rfStrip img').count(), 5)
  await $('rfSubject').fill('林岚与周野')
  await $('rfStyle').fill('冷蓝雨夜，霓虹逆光')
  await $('rfTitle').fill('雨幕会合')
  await $('rfScale').selectOption('全景')
  await $('rfAction').fill('两人从画面两侧走向天台中央，停下对视')
  await $('rfMove').selectOption('push')
  assert.match(await value('rfPrompt'), /林岚与周野/)
  await snap('rf-work')
  await page.setViewportSize({ width: 390, height: 844 })
  await snap('rf-small')
  assert.equal(await $('reference').evaluate((el) => el.scrollWidth <= el.clientWidth), true)
  await page.setViewportSize({ width: 1440, height: 900 })
  await range('rfSeek', 25)
  await click('rfCut')
  assert.equal(await page.locator('#rfStrip img').count(), 6)
  await click('rfNext')
  await click('rfShift')
  assert.match(await $('rfSpan').textContent(), /^00:01:02/)
  await click('rfMerge')
  assert.equal(await page.locator('#rfStrip img').count(), 5)
  await click('rfUndo')
  await click('rfUndo')
  await click('rfUndo')
  assert.equal(await page.locator('#rfStrip img').count(), 5)
  await click('rfPack')
  await click('rfStop')
  await idle()
  assert.match(await $('rfInfo').textContent(), /已取消/)
  const z = unzipSync(await download(() => click('rfPack')))
  const analysis = JSON.parse(strFromU8(z['analysis.json']))
  assert.equal(Object.keys(z).length, 20)
  assert.deepEqual(
    analysis.shots.map((s) => s.from),
    sample ? [0, 48, 96, 144, 192] : [0, 120, 216, 312, 432],
  )
  assert.equal(analysis.shots[0].title, '雨幕会合')
  assert.equal(analysis.shots[0].manual, true)
  assert.match(strFromU8(z['storyboard.md']), /首帧/)
  assert.ok(z['frames/05-last.jpg'].length > 5000)
  await $('rfJson').setInputFiles({
    name: 'analysis.json',
    mimeType: 'application/json',
    buffer: Buffer.from(z['analysis.json']),
  })
  await idle()
  assert.equal(await value('rfTitle'), '雨幕会合')
  assert.equal(await value('rfSubject'), '林岚与周野')
  await page.locator('#rfStrip button').nth(1).click()
  await click('rfMotion')
  await page.waitForFunction(() => !document.querySelector('#processVideo').disabled)
  assert.equal(+(await value('clipStart')), sample ? 2 : 5)
  assert.equal(+(await value('clipLength')), sample ? 2 : 4)
  await click('exitLab')
  await click('openRef')
  await range('rfSeek', 25)
  await click('rfCut')
  await click('rfMotion')
  await page.waitForFunction(() => !document.querySelector('#processVideo').disabled)
  assert.ok(Math.abs(+(await value('clipStart')) - 25 / 24) < 0.00001)
  assert.ok(Math.abs(+(await value('clipLength')) - ((sample ? 48 : 120) - 25) / 24) < 0.00001)
  await click('exitLab')
  await click('openRef')
  await click('rfApply')
  const draft = async () => parseProject(await page.evaluate(() => localStorage.getItem('lenspath:draft:v2')))
  const p = await draft()
  assert.equal(p.shots.length, 6)
  assert.equal(p.shots[0].duration, 25 / 24)
  assert.equal(total(p), sample ? 10 : 24)
  await click('undo')
  assert.equal((await draft()).shots.length, 5)
  await click('openMulti')
  await $('mcPlay').waitFor()
  await snap('multi')
  await range('mcSeek', 31)
  await page.keyboard.press('2')
  await range('mcSeek', 78)
  await page.keyboard.press('3')
  await click('mcPreview')
  await snap('multi-cut')
  await click('mcApply')
  await $('multicam').waitFor({ state: 'hidden' })
  const result = await draft()
  assert.equal(total(result), 24)
  assert.equal(result.shots.length, 7)
  assert.equal(result.shots[0].duration, 31 / 24)
  assert.equal(result.shots[1].duration, 47 / 24)
  await page.reload()
  await page.locator('.card img[src]').nth(6).waitFor()
  assert.deepEqual(await draft(), result)
  await snap('multi-finished')
  assert.deepEqual(errors, [])
  console.log('PASS · cuts, shot pack, note restore, motion handoff, 24 fps, four-angle edit and reload')
} finally {
  await browser.close()
}
