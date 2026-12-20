import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { decodeCascade, cascadeTrace, quantizedCascade } from '../src/cascade.mjs'
import { decodeMnist } from '../src/images.mjs'
import { normalize } from '../src/network.mjs'
import { courseSplit } from '../src/lessons.mjs'

const html = readFileSync(new URL('../Digits.html', import.meta.url), 'utf8')
const field = id => html.split('id="' + id + '">')[1].split('</script>')[0]
const mnist = await decodeMnist(field('mnistData'), JSON.parse(field('mnistModel')))
const model = decodeCascade(JSON.parse(field('cascadeModel')))
const trace = index => cascadeTrace(model, normalize(mnist.samples[index - 1]))
const variants = { cascade: model, cascade8: quantizedCascade(model),
  classic: decodeCascade({ stages: model.early.classic }),
  spatial: decodeCascade({ stages: model.early.spatial }) }

test('all four offline variants reproduce the native predictions, exits and costs', () => {
  // SHA-256 of C++ uint8 pairs [prediction, zero-based exit], validation then test.
  const hashes = {
    cascade: '3fcde829b11a618995b6286ca2e23753040903cede21d7d045b4be96a167d160',
    cascade8: 'b2ca5294c849017b9f5a935eee3762081fb1f00759915d3dfbcac46441e5d1e0',
    classic: '602cc650ae44798fefefa9d2641ba83ae3068fee6a8bd330c3cc8e04f0ea7921',
    spatial: '835cf260813e1557abab09f3d07973cb1ff6b219a51525cbfda79a19fe1c47ed'
  }
  const valid = courseSplit(mnist)
  const samples = mnist.samples.map(normalize)
  for (const [name, variant] of Object.entries(variants)) {
    const hash = createHash('sha256')
    for (const [images, labels, expected] of [
      [valid.images, valid.labels, model.comparison.validation[name]],
      [samples, mnist.labels, model.comparison.test[name]]
    ]) {
      const exits = Array(variant.stages.length).fill(0)
      const pairs = new Uint8Array(2 * images.length)
      let macs = 0, correct = 0
      images.forEach((image, i) => {
        const t = cascadeTrace(variant, image)
        exits[t.steps.length - 1]++
        correct += t.prediction === labels[i]
        macs += t.macs
        pairs[2 * i] = t.prediction
        pairs[2 * i + 1] = t.steps.length - 1
      })
      hash.update(pairs)
      assert.equal(correct, expected.correct, name)
      assert.deepEqual(exits, expected.exits, name)
      assert.equal(macs / images.length, expected.mean_macs, name)
      assert.ok(expected.microjoules > 0)
    }
    assert.equal(model.comparison.validation[name].correct, 250)
    assert.equal(hash.digest('hex'), hashes[name], name)
  }
  assert.equal(model.validation.correct, 250)
  assert.equal(model.test.cascade.correct, 9858)
  assert.deepEqual(model.test.cascade.exits, [9222, 401, 266, 98, 13])
})

test('the early exits pass on hidden features, maps and scores and stop on confidence', () => {
  const image = normalize(mnist.samples[1039])
  for (const variant of [variants.classic, variants.spatial]) {
    const stages = variant.stages.map(s => ({ ...s, threshold: 1e6 }))
    const { steps } = cascadeTrace({ stages }, image)
    assert.equal(steps.length, stages.length)
    for (const i of [1, 2]) {
      const input = steps[i].layers[0], previous = steps[i - 1].layers.at(-2).values
      assert.equal(input.hidden, previous)
      assert.deepEqual(input.values.slice(input.side ** 2), previous)
    }
    if (steps[4]) assert.equal(steps[4].layers[0], steps[3].layers[1])
    const noResidual = stages.map(s => ({ ...s, residual: 0 }))
    const plain = cascadeTrace({ stages: noResidual }, image)
    assert.notDeepEqual(plain.steps[3].scores, steps[3].scores)
    const first = { ...stages[0], threshold: 0 }
    const unused = { get layers() { throw new Error('Unexpected follow-up block') } }
    assert.equal(cascadeTrace({ stages: [first, unused] }, image).macs, first.macs)
  }
  assert.deepEqual(variants.spatial.stages.slice(0, 3).map(s => s.coords.length), [1, 2, 2])
})

test('the exit gate uses the gap in raw scores and stops before unnecessary networks', () => {
  assert.deepEqual(model.stages.map(s => s.macs), [3520, 6656, 8768, 150336, 150336])
  const t = trace(1040)
  assert.deepEqual(t.steps.map(s => s.digit), [1, 7, 1, 1, 7])
  assert.deepEqual(t.steps.map(s => s.stop), [false, false, false, false, true])
  assert.equal(t.macs, 319616)
  assert.equal(t.prediction, 7)
  const { layers } = t.steps[3]
  assert.deepEqual(layers.map(l => l.values.length), [196, 588, 216, 10])
  assert.ok(Math.abs(t.steps[3].gap - .777831) < .0001)
  const easy = trace(1)
  assert.equal(easy.steps.length, 1)
  assert.equal(easy.macs, 3520)
  const first = { ...model.stages[0], threshold: easy.steps[0].gap }
  const unused = { get layers() { throw new Error('Second stage should never run') } }
  assert.equal(cascadeTrace({ stages: [first, unused] }, normalize(mnist.samples[0])).prediction, 7)
  assert.throws(() => cascadeTrace(model, new Float32Array(64)), RangeError)
})
