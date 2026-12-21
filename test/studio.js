import assert from 'node:assert/strict'
import { chromium } from 'playwright'
const url = process.env.DEMO_URL || new URL('../dist/index.html', import.meta.url).href
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
    offline: url.startsWith('file:'),
  })
  const p = await ctx.newPage()
  p.setDefaultTimeout(28000)
  const errors = [],
    urls = []
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.message)
  })
  p.on('console', (m) => {
    if (m.type() === 'error') {
      errors.push(m.text().slice(0, 300))
      console.log(errors.at(-1))
    }
  })
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) urls.push(r.url())
  })
  p.on('dialog', (d) => d.accept())
  const get = (id) => p.locator('#' + id)
  const click = (id) => get(id).click()
  const snap = async (name) => {
    if (process.env.AUDIT_DIR)
      await p.screenshot({ path: process.env.AUDIT_DIR + '/' + name + '.jpg', quality: 90 })
  }
  const draft = () => p.evaluate(() => JSON.parse(localStorage.getItem('lenspath:draft:v2')))
  const noScroll = async () =>
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  await p.goto(url)
  if (url.startsWith('file:')) {
    // The player and timeline share the same two embedded MP4s.
    const movies = await p.evaluate(() =>
      document.querySelector('script:not([type])').text.match(/data:video\/mp4;base64,/g),
    )
    assert.equal(movies.length, 2)
  }
  await p.waitForFunction(() => document.querySelector('#heroLens img')?.naturalWidth > 0)
  await noScroll()
  assert.equal(
    urls.some((u) => u.includes('capture-') || u.split('?')[0].endsWith('.mp4')),
    false,
  )
  await click('watchReel')
  await p.waitForFunction(() => document.querySelector('#lpReel video')?.currentTime > 0)
  const media = await p
    .locator('#lpReel video')
    .evaluate((v) => [Math.round(v.duration), v.videoWidth, v.videoHeight])
  assert.deepEqual(media, [14, 1280, 720])
  await p.locator('#lpReel > button').click()
  await click('lpNext')
  await p.locator('[data-dot=orbital][aria-pressed=true]').waitFor()
  await p.locator('#lpHero [data-go=studio]').click()
  await p.locator('.card img[src]').nth(4).waitFor()
  await noScroll()
  const baseline = await draft()
  assert.ok(await get('onion').isDisabled())
  await click('next')
  await p.keyboard.press('o')
  assert.ok(await get('onionLayer').isVisible())
  assert.equal(await get('onionSource').textContent(), '前镜 01')
  await get('onionMix').fill('65')
  assert.equal(await get('onionLayer').evaluate((el) => el.style.opacity), '0.65')
  await click('play')
  assert.ok(await get('onion').isDisabled())
  assert.equal(await get('onionLayer').count(), 0)
  await click('play')
  await click('onion')
  await click('previous')
  assert.ok(await get('onion').isDisabled())
  assert.equal(await get('onionLayer').count(), 0)
  assert.deepEqual(await draft(), baseline)
  await click('openFinish')
  await p.locator('[data-look=toy]').click()
  await get('grade-focus').fill('9')
  await click('lookCompare')
  await snap('grade4')
  await click('lookRig')
  await p.locator('[data-rig=surge]').click()
  await click('lookApply')
  await p.locator('#lpFinish').waitFor({ state: 'detached' })
  const after = await draft()
  assert.equal(after.shots[0].grade.focus, 9)
  assert.ok(after.shots[0].keys.length >= 3)
  await click('undo')
  assert.deepEqual((await draft()).shots[0], baseline.shots[0])
  await click('redo')
  await click('notesLaunch')
  await get('noteAction').fill('抬起右手')
  await get('noteStyle').fill('街角的风吹向画面左侧')
  assert.match(await p.locator('.lpNotePreview>textarea').inputValue(), /右手/)
  await snap('notes4')
  await click('noteApply')
  assert.equal((await draft()).shots[0].action, '抬起右手')
  await p.keyboard.press('Control+k')
  await p.locator('#lpSearch input').fill('资料库')
  await p.locator('#lpSearch input').press('Enter')
  await get('versionName').fill('第二稿')
  await click('versionSave')
  await p.locator('.lpVersion strong').waitFor()
  await snap('shelf4')
  await p.locator('#lpShelf [data-scene=villa]').click()
  assert.equal((await draft()).set, 'villa')
  await click('openSearch')
  await p.getByRole('button', { name: /项目资料库/ }).click()
  await p.locator('.lpVersion button').first().click()
  await get('lpShelf').waitFor({ state: 'detached' })
  assert.equal((await draft()).title, '第二稿')
  assert.equal((await draft()).shots[0].grade.focus, 9)
  for (const [tool, dlg] of [
    ['openScript', 'spStudio'],
    ['openDraw', 'drawboard'],
    ['openAnimatic', 'animatic'],
  ]) {
    if (tool === 'openAnimatic') {
      await click('openSearch')
      await p.getByRole('button', { name: /样片剪辑台/ }).click()
    } else await click(tool)
    await get(dlg).waitFor()
    if (dlg === 'spStudio') {
      await click('spOrbital')
      assert.equal(await get('spSet').inputValue(), 'orbital')
      assert.equal(await get('spTitle').inputValue(), '提前十秒')
      await p.locator('#spMonitor canvas').waitFor()
      await snap('spStudio4')
      await click('spApply')
      await get(dlg).waitFor({ state: 'hidden' })
      const short = await draft()
      assert.equal(short.set, 'orbital')
      assert.equal(short.shots.length, 10)
      assert.equal(
        short.shots.reduce((sum, shot) => sum + shot.duration, 0),
        20,
      )
      await click('undo')
      continue
    }
    if (dlg === 'animatic') await get('amBusy').waitFor({ state: 'hidden' })
    await snap(dlg + '5')
    await p.keyboard.press('Escape')
    await get(dlg).waitFor({ state: 'hidden' })
  }
  await click('homeBtn')
  for (const width of [320, 375, 390, 768, 1024, 1440, 1920]) {
    await p.setViewportSize({ width, height: 844 })
    await noScroll()
  }
  await p.setViewportSize({ width: 390, height: 844 })
  await click('lpHamburger')
  await p.locator('#lpLinks [data-go=finish]').click()
  await get('lookRig').waitFor()
  await noScroll()
  await snap('mobilegrade4')
  await p.keyboard.press('Escape')
  await click('homeBtn')
  await p.locator('[data-place=orbital] button').click()
  assert.equal((await draft()).set, 'orbital')
  await noScroll()
  await p.reload()
  await get('homeBtn').waitFor()
  assert.equal((await draft()).set, 'orbital')
  assert.equal(
    urls.some((u) => u.includes('capture-')),
    false,
  )
  await click('homeBtn')
  await click('watchReel')
  await p.locator('#lpReel [data-scene=glacier]').click()
  assert.equal(await get('lpReel').isVisible(), false)
  const crossing = await draft()
  assert.equal(crossing.set, 'glacier')
  assert.deepEqual(
    crossing.shots.map((s) => s.duration),
    [4, 3, 3, 4],
  )
  await p.locator('.card img[src]').nth(3).waitFor()
  await click('next')
  await click('onion')
  assert.ok(await get('onionLayer').isVisible())
  await noScroll()
  await click('undo')
  assert.equal((await draft()).set, 'orbital')
  if (url.startsWith('file:')) assert.deepEqual(urls, [])
  assert.deepEqual(errors, [])
  console.log(
    'PASS: product page, 14s reel, previous-shot overlay, 3D grading, keyframes, undo, notes, local versions, tools, seven widths, mobile deep links and reload',
  )
} finally {
  await browser.close()
}
