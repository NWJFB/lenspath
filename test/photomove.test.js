import test from 'node:test'
import assert from 'node:assert/strict'
import { paths, speeds, frameBox, presetBoxes, samplePhoto, photoPrompt } from '../src/photopath.js'

test('every photo path reaches its two exact endpoints and stays in bounds at every frame', () => {
  for (const [w, h] of [
    [1672, 941],
    [940, 1672],
    [800, 800],
  ]) {
    for (const ratio of [16 / 9, 9 / 16, 1]) {
      for (const name of Object.keys(paths)) {
        const boxes = presetBoxes(w, h, ratio, name)
        for (const curve of Object.keys(speeds)) {
          assert.deepEqual(samplePhoto(boxes, 0, 120, curve), boxes[0])
          assert.deepEqual(samplePhoto(boxes, 119, 120, curve), boxes[1])
          for (let i = 0; i < 120; i++) {
            const { x, y, width, height } = samplePhoto(boxes, i, 120, curve)
            assert.ok(x >= 0 && y >= 0 && x + width <= w + 1e-8 && y + height <= h + 1e-8)
            assert.ok(Math.abs(width / height - ratio) < 1e-8)
          }
        }
      }
    }
  }
})

test('custom framing clamps to the decoded image and rejects invalid sizes', () => {
  assert.deepEqual(frameBox(800, 600, 1, -10, 990, 300), { x: 0, y: 300, width: 300, height: 300 })
  assert.equal(frameBox(800, 600, 16 / 9, 400, 300, 9999).width, 800)
  assert.throws(() => frameBox(0, 0, 1, 0, 0, 11))
  assert.throws(() => frameBox(20, 20, NaN, 0, 0, 11))
})

test('swapping endpoints reverses the prompt and the animation', () => {
  const boxes = presetBoxes(1920, 1080, 16 / 9, 'right')
  const scene = { boxes, aspect: '16:9', duration: 3, easing: 'smooth' }
  assert.match(photoPrompt(scene), /3 秒.*右移.*缓入缓出/)
  const start = samplePhoto(boxes, 10, 72, 'smooth')
  assert.ok(start.x < samplePhoto(boxes, 10, 72, 'linear').x)
  boxes.reverse()
  assert.match(photoPrompt(scene), /左移/)
  assert.ok(Math.abs(start.x - samplePhoto(boxes, 61, 72, 'smooth').x) < 1e-8)
  assert.deepEqual(boxes, presetBoxes(1920, 1080, 16 / 9, 'left'))
})
