import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { decodeCascade, cascadeTrace } from '../src/cascade.mjs'
import { decodeMnist } from '../src/images.mjs'
import { normalize } from '../src/network.mjs'
import { courseSplit } from '../src/lessons.mjs'

const html = readFileSync(new URL('../Digits.html', import.meta.url), 'utf8')
const field = id => html.split('id="' + id + '">')[1].split('</script>')[0]
const mnist = await decodeMnist(field('mnistData'), JSON.parse(field('mnistModel')))
const model = decodeCascade(JSON.parse(field('cascadeModel')))
const trace = index => cascadeTrace(model, normalize(mnist.samples[index - 1]))

test('the offline cascade reproduces validation, test accuracy, exit counts and costs', () => {
  const valid = courseSplit(mnist)
  for (const [images, labels, expected] of [
    [valid.images, valid.labels, model.validation],
    [mnist.samples.map(normalize), mnist.labels, model.test.cascade]
  ]) {
    const exits = Array(5).fill(0)
    let macs = 0, correct = 0
    images.forEach((image, i) => {
      const t = cascadeTrace(model, image)
      exits[t.steps.length - 1]++
      correct += t.prediction === labels[i]
      macs += t.macs
    })
    assert.equal(correct, expected.correct)
    assert.deepEqual(exits, expected.exits)
    assert.equal(macs / images.length, expected.mean_macs)
  }
  assert.equal(model.validation.correct, 250)
  assert.equal(model.test.cascade.correct, 9858)
  assert.deepEqual(model.test.cascade.exits, [9222, 401, 266, 98, 13])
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
