import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pixels, fitColor, mixGrade, transformRGB, cube } from '../src/colorfit.js'
import { readGraph, renderGraph } from '../src/graph.js'

test('sRGB LUT keeps black, white and mid tones neutral and lists red fastest', () => {
  const lut = cube({}, 17).trim().split('\n')
  assert.equal(lut.length, 17 ** 3 + 4)
  assert.equal(lut[5], '0.062500 0.000000 0.000000')
  assert.equal(lut.at(-1), '1.000000 1.000000 1.000000')
  assert.equal(cube({ contrast: 7 }).trim().split('\n').length, 33 ** 3 + 4)
  assert.deepEqual(cube({ vignette: 10, grain: 10, blur: 40 }, 17), cube({}, 17))
  const sample = [0.12, 0.41, 0.71]
  transformRGB(sample, {}).forEach((n, i) => assert.ok(Math.abs(n - sample[i]) < 1e-7))
  assert.throws(() => cube({ contrast: 81 }))
})
test('warm, darker reference shifts exposure and white balance without destroying lens values', () => {
  const src = [
    [0.42, 0.42, 0.42],
    [0.68, 0.68, 0.68],
    [0.32, 0.32, 0.32],
  ]
  const fit = fitColor(
    src,
    src.map((c) => transformRGB(c, { warmth: 68, exposure: -36 })),
  )
  assert.ok(fit.warmth > 0 && fit.exposure < 0)
  const style = { blur: 31, focus: -22, warmth: -15 }
  assert.deepEqual(mixGrade(style, fit, 0), style)
  assert.deepEqual(mixGrade(style, fit, 100), { ...fit, blur: 31, focus: -22 })
  assert.deepEqual(fitColor(src, src), {})
  assert.throws(() => pixels([0, 0, 0, 0]))
})
const nodes = {
  1: { class_type: 'CLIPTextEncode', inputs: { text: 'do not change' } },
  2: { class_type: 'CLIPTextEncode', inputs: { text: 'main' } },
  3: { class_type: 'KSampler', inputs: { seed: 42, positive: ['2', 0], negative: ['1', 0], steps: 26 } },
  4: { class_type: 'LoadImage', inputs: { image: 'in.png' } },
  5: { class_type: 'LoadImage', inputs: { image: 'out.png' } },
  6: { class_type: 'RandomNoise', inputs: { noise_seed: 7 } },
  7: { class_type: 'CLIPTextEncode', inputs: { text: ['8', 0] } },
}
const desc = { promptId: '2', firstId: '4', lastId: '5', seedId: '6', seed: 0 }
const job = { prompt: '单镜头推进', start: 'Lenspath/01-start.png', end: 'Lenspath/01-end.png' }
test('ComfyUI API template maps only chosen literals without touching connections, negative text or source', () => {
  const info = readGraph(JSON.stringify(nodes))
  assert.equal(info.positive, '2')
  assert.deepEqual(info.textIds, ['1', '2'])
  const out = renderGraph(info, desc, job)
  assert.equal(out[2].inputs.text, job.prompt)
  assert.equal(out[4].inputs.image, job.start)
  assert.equal(out[5].inputs.image, job.end)
  assert.equal(out[6].inputs.noise_seed, 0)
  for (const id of [1, 3, 7]) assert.deepEqual(out[id], nodes[id])
  assert.deepEqual(info.root, nodes)
  assert.equal(renderGraph(info, { promptId: '2', seedId: '3', seed: 37 }, job)[3].inputs.seed, 37)
})
test('ComfyUI rejects ambiguous slots, malformed graphs, unsafe seed precision and connected text', () => {
  const info = readGraph(JSON.stringify(nodes))
  assert.throws(() => renderGraph(info, { ...desc, lastId: '4' }, job))
  assert.throws(() => renderGraph(info, { ...desc, promptId: '7' }, job))
  assert.throws(() => renderGraph(info, { ...desc, seed: NaN }, job))
  assert.throws(() => readGraph('{"nodes":[]}'))
  assert.throws(() => readGraph(JSON.stringify(nodes).replace('"seed":42', '"seed":9007199254740993')))
  assert.throws(() => readGraph('{}'))
})
