import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { strFromU8, unzipSync } from 'fflate'

const url = process.env.DEMO_URL || new URL('../dist/index.html', import.meta.url).href
const audit = process.env.AUDIT_DIR
if (audit) await mkdir(audit, { recursive: true })
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
    offline: url.startsWith('file:'),
    acceptDownloads: true,
  })
  page.setDefaultTimeout(45000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 160))
  })
  const loc = (s) => page.locator(s)
  const click = (s) => loc(s).click()
  const project = () => page.evaluate(() => JSON.parse(localStorage.getItem('lenspath:draft:v2')))
  async function tool(id, name) {
    assert.equal(await loc(id).count(), 1)
    await click('#openSearch')
    await loc('#lpSearch input').fill(name)
    await loc('#lpSearch button').filter({ hasText: name }).click()
    await loc('#lpSearch').waitFor({ state: 'detached' })
  }
  async function download(s, file) {
    const wait = page.waitForEvent('download', { timeout: 90000 })
    await click(s)
    const d = await wait
    if (audit) await d.saveAs(join(audit, file))
    return readFile(await d.path())
  }
  async function shot(name) {
    if (audit) await page.screenshot({ path: join(audit, name + '.jpg'), quality: 94 })
  }
  function png(data) {
    const bytes = Buffer.from(data)
    assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
    assert.ok(bytes.length > 30000)
    return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)]
  }
  await page.goto(url.split('#')[0] + '#studio')
  await loc('.card img[src]').nth(4).waitFor()
  const before = await project()
  assert.ok(before.shots.length >= 5)
  await tool('#openMusicCut', '音乐卡点')
  await loc('#mcPicture canvas').waitFor()
  assert.ok(await loc('#mcPicture canvas').evaluate((c) => c.toDataURL().length > 10000))
  assert.equal(await loc('#mcBpm').inputValue(), '96')
  assert.equal(await loc('#mcList .mcRow').count(), 16)
  await shot('music')
  await click('#mcClear')
  await click('#mcNext')
  await click('#mcMark')
  assert.match(await loc('#mcCount').textContent(), /^1 个标记/)
  await click('#mcUndo')
  assert.match(await loc('#mcCount').textContent(), /^0 个标记/)
  await click('#mcGrid')
  const wav = await download('#mcWav', 'music.wav')
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF')
  assert.equal(wav.readUInt32LE(24), 48000)
  assert.equal(wav.readUInt32LE(40), wav.length - 44)
  await loc('#mcFile').setInputFiles({ name: 'fixture.wav', mimeType: 'audio/wav', buffer: wav })
  await page.waitForFunction(() => document.querySelector('#mcName')?.textContent === 'fixture.wav')
  assert.match(await loc('#mcInfo').textContent(), /96 BPM/)
  const csv = await download('#mcCsv', 'cuts.csv')
  assert.match(csv.toString(), /01,60,00:00:02:12,.+,0,60,00:00:02:12,60,0/)
  await click('#mcApply')
  await loc('.mcPanel').waitFor({ state: 'detached' })
  assert.ok((await project()).shots.every((s) => s.duration === 2.5))
  await click('#undo')
  assert.deepEqual(await project(), before)
  console.log('Music: 3D monitor, manual cues, WAV round trip, 96 BPM, timing CSV, apply and undo.')

  await tool('#openPhotoMove', '照片运镜')
  await loc('#pmPack:enabled').waitFor()
  await click('#pmAspect button:nth-child(2)')
  await loc('#pmTime').fill('3')
  await click('#pmSwap')
  await shot('photo')
  const frames = unzipSync(await download('#pmPack', 'photo.zip'))
  for (const name of ['start.png', 'end.png']) assert.deepEqual(png(frames[name]), [720, 1280])
  assert.ok(!Buffer.from(frames['start.png']).equals(frames['end.png']))
  const motion = JSON.parse(strFromU8(frames['motion.json']))
  assert.equal(motion.aspect, '9:16')
  assert.equal(motion.duration, 3)
  assert.equal(motion.fps, 24)
  assert.ok(motion.boxes[0].width < motion.boxes[1].width)
  assert.ok(strFromU8(frames['prompt.txt']).includes('9:16'))
  await click('#pmDialog .lpExit')
  await loc('#pmDialog').waitFor({ state: 'detached' })
  assert.deepEqual(await project(), before)
  console.log('Photo: swapped portrait crops, distinct PNG pair, motion JSON and prompt in ZIP.')

  await tool('#openShotWall', '分镜墙')
  await loc('#swNext:enabled').waitFor()
  await click('#swNext')
  await click('#swUndo')
  await click('#swRedo')
  await loc('#swFrames').fill('72')
  await loc('#swFrames').press('Enter')
  const sheet = await download('#swPng', 'wall.png')
  const [width, height] = png(sheet)
  assert.ok(width >= 990 && height >= 400)
  await shot('wall')
  assert.deepEqual(await project(), before)
  await click('#swApply')
  await loc('#shotWall').waitFor({ state: 'detached' })
  const after = await project()
  assert.equal(after.shots[0].name, before.shots[1].name)
  assert.equal(after.shots[1].name, before.shots[0].name)
  assert.equal(after.shots[1].duration, 3)
  await click('#undo')
  assert.deepEqual(await project(), before)
  assert.deepEqual(errors, [])
  console.log('Shot wall: reorder, local undo/redo, frame edit, contact sheet PNG and project undo.')
} finally {
  await browser.close()
}
