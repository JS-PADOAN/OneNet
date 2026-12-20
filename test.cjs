const fs = require('node:fs')
const assert = require('node:assert/strict')
const { test } = require('node:test')
const { spawnSync } = require('node:child_process')

const html = fs.readFileSync('Digits.html', 'utf8')
const models = JSON.parse(html.split('<script type="application/json" id="models">')[1].split('</script>')[0])
const engine = import('./src/network.mjs')

test('autonomous page contains the model data and valid bundled JavaScript', () => {
  assert.deepEqual(models, JSON.parse(fs.readFileSync('data/models.json')))
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(match => match[1])
  assert.equal(new Set(ids).size, ids.length)
  const code = html.split('<script type="module">')[1].split('</script>')[0]
  assert.doesNotMatch(code, /^import /m)
  const parsed = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: code })
  assert.equal(parsed.status, 0, parsed.stderr.toString())
})

test('held-out predictions and saved weights for all three datasets', async () => {
  const { evaluate, forward, normalize, architecture, parameterCount } = await engine
  assert.equal(models.length, 3)
  for (const [index, model] of models.entries()) {
    const { weights, train, targets, samples, labels, correct, history, checkpoints, classes } = model
    assert.deepEqual(architecture(weights), [64, 32, 16, classes.length])
    assert.equal(train.length, targets.length)
    assert.equal(samples.length, labels.length)
    const seen = new Set(samples.map(x => x.join()))
    assert.ok(train.every(x => !seen.has(x.join())))
    assert.equal(checkpoints.length, history.length + 1)
    assert.deepEqual(checkpoints.at(-1), weights.at(-2))
    const images = samples.map(normalize)
    const { errors } = evaluate(weights, images, labels)
    assert.equal(samples.length - errors.length, correct)
    const scores = images.map(x => Array.from(forward(weights, x).at(-1)))
    for (const p of scores) {
      assert.equal(p.length, classes.length)
      assert.ok(Math.abs(p.reduce((a, b) => a + b) - 1) < 1e-12)
    }
    if (!index) {
      assert.equal(parameterCount(architecture(weights)), 2778)
      assert.equal(checkpoints.length, 46)
      assert.equal(samples.length, 360)
      assert.deepEqual(errors, [22, 36, 51, 93, 127, 139, 140, 169])
      fs.writeFileSync('pred.json', JSON.stringify(scores))
    }
  }
})

test('input, pre-activation and weight gradients match finite differences', async () => {
  const { backward, forward } = await engine
  const x = [.8, .45], target = 1
  const w = [[[.1, -.2], [.4, .2]], [.4, -.1], [[1, 2], [3, 4]], [.1, .2],
    [[.2, .4, .15], [.3, .6, .7]], [.15, .12, .5]]
  const values = forward(w, x)
  const deltas = backward(w, values, target)
  const loss = () => -Math.log(forward(w, x).at(-1)[target])
  const check = (array, index, analytical) => {
    const old = array[index], h = 1e-5
    array[index] = old + h
    const plus = loss()
    array[index] = old - h
    const minus = loss()
    array[index] = old
    assert.ok(Math.abs((plus - minus) / (2 * h) - analytical) < 1e-8)
  }
  x.forEach((_, i) => check(x, i, deltas[0][i]))
  for (let l = 0; l < values.length - 1; l++) {
    deltas[l + 1].forEach((d, j) => {
      check(w[2 * l + 1], j, d)
      values[l].forEach((a, i) => check(w[2 * l][i], j, a * d))
    })
  }
})

test('Adam improves training loss, supports 1–3 layers, and keeps independent checkpoints', async () => {
  const { Trainer, evaluate, architecture, normalize } = await engine
  for (const [index, dataset] of models.entries()) {
    const hidden = [[32, 16], [24], [24, 16, 8]][index]
    const trainer = new Trainer(dataset, hidden, .003, 20)
    const initial = trainer.checkpoints[0].map(row => row.slice())
    assert.deepEqual(architecture(trainer.weights), [64, ...hidden, dataset.classes.length])
    trainer.batch()
    assert.equal(trainer.offset, 32)
    assert.notDeepEqual(trainer.weights.at(-2), initial)
    while (!trainer.done) trainer.batch()
    trainer.batch()
    assert.equal(trainer.step, Math.ceil(dataset.train.length / 32) * 20)
    assert.ok(trainer.history.at(-1)[0] < trainer.history[0][0])
    assert.deepEqual(trainer.checkpoints[0], initial)
    assert.deepEqual(trainer.checkpoints.at(-1), trainer.weights.at(-2))
    assert.equal(trainer.checkpoints.length, 21)
    const result = evaluate(trainer.weights, dataset.samples.map(normalize), dataset.labels)
    assert.ok(result.accuracy > .9, dataset.name)
    console.log(dataset.name, result.accuracy)
  }
})

test('empty pad and translated strokes', async () => {
  const { pixels } = await import('./src/drawing.mjs')
  const rgba = new Uint8ClampedArray(320 * 320 * 4)
  assert.ok(pixels(rgba).every(v => v === 0))
  function stroke(left) {
    rgba.fill(0)
    for (let y = 10; y < 270; y++) {
      for (let x = left; x < left + 32; x++) rgba[(y * 320 + x) * 4 + 3] = 255
    }
    return pixels(rgba)
  }
  const input = stroke(0)
  assert.ok(input.some(v => v > 0) && input.every(v => v >= 0 && v <= 1))
  assert.deepEqual(input, stroke(288))
})

test('lesson detectors cover every pair of binary pixels', async () => {
  const { onlyOne, detector } = await import('./src/lessons.mjs')
  for (const a of [0, 1]) for (const b of [0, 1]) {
    const { left, right, score } = onlyOne(a, b)
    assert.equal(left, detector(a, b, -1, 0).activation)
    assert.equal(right, detector(b, a, -1, 0).activation)
    assert.equal(score, Number(a !== b))
  }
})

test('tutorial computes both gradients before changing either weight', async () => {
  const { traceCorrection } = await import('./src/lessons.mjs')
  const t = traceCorrection()
  assert.equal(t.score, .4)
  assert.equal(t.dv, -.3)
  assert.equal(t.dw, -.48)
  assert.ok(Math.abs(t.nextScore - .703) < 1e-12 && t.nextLoss < t.loss)
  assert.ok(traceCorrection(.5, .8, 2).nextLoss > t.loss)
  assert.equal(traceCorrection(.5, .8, 0).nextLoss, t.loss)
  assert.equal(traceCorrection(-.5).dw, 0)
  const epsilon = 1e-5
  const difference = (u, v) => (u.loss - v.loss) / (2 * epsilon)
  assert.ok(Math.abs(t.dw - difference(traceCorrection(.5 + epsilon), traceCorrection(.5 - epsilon))) < 1e-8)
  assert.ok(Math.abs(t.dv - difference(traceCorrection(.5, .8 + epsilon), traceCorrection(.5, .8 - epsilon))) < 1e-8)
})

test('course benchmark splits training only and measures validation for each architecture', async () => {
  const { courseSplit, compareModel } = await import('./src/lessons.mjs')
  const { train, targets, classes } = models[0]
  const split = courseSplit({train, targets, classes})
  assert.equal(split.fit.train.length, 1187)
  const seen = new Set(split.fit.train.map(x => x.join()))
  for (const image of split.images) assert.ok(!seen.has(image.map(p => p * 16).join()))
  for (let i = 0; i < 10; i++) assert.equal(split.labels.filter(l => l === i).length, 25)
  for (const layers of [[], [16], [16, 16], [16, 16, 16]]) {
    const runner = compareModel(split, layers)
    let result
    do { result = runner.next() } while (!result.done)
    assert.ok(result.value.valid > .85 && result.value.valid <= 1)
    assert.ok(result.value.train > .85 && result.value.train <= 1)
  }
})
