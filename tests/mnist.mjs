import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { decodeMnist, reduceImage, resolutions } from '../src/images.mjs'
import { normalize, evaluate, Trainer } from '../src/network.mjs'
import { Evolution, inspectGenome, classifyInheritance } from '../src/evolution.mjs'
import { PopulationTrial, founderCost } from '../src/trials.mjs'

const html = readFileSync(new URL('../Digits.html', import.meta.url), 'utf8')
const field = id => html.split('id="' + id + '">')[1].split('</script>')[0]
const mnist = await decodeMnist(field('mnistData'), JSON.parse(field('mnistModel')))

test('three resolutions share the same MAC ceiling, with per-seed cutoffs and no future scores', () => {
  const config = { sizes: [4, 4, 4], sides: [8, 12, 14], seed: 42, repeats: 3, budget: 17e6 }
  const trial = new PopulationTrial(mnist, config)
  let progress = 0
  while (!trial.done) {
    trial.step()
    assert.ok(trial.progress >= progress && trial.progress <= 1)
    progress = trial.progress
  }
  assert.equal(trial.progress, 1)
  assert.equal(trial.tracks.length, 9)
  assert.ok(trial.tracks[0].length > trial.tracks[1].length && trial.tracks[1].length > trial.tracks[2].length)
  const points = trial.series('energy')
  assert.equal(points.at(-1).x, config.budget)
  for (const [slot, track] of trial.tracks.entries()) {
    const side = slot % 3
    const ref = new Evolution(mnist, 42 + Math.floor(slot / 3), [], 4, config.sides[side])
    assert.equal(track[0].spent, founderCost(mnist, 4, config.sides[side]))
    for (const snapshot of track) {
      const g = snapshot.index ? ref.advance() : ref.history[0]
      assert.equal(g.spent, snapshot.spent)
      assert.equal(g.members[0].validation, snapshot.validation)
      assert.ok(g.spent <= config.budget)
    }
    assert.ok(ref.advance().spent > config.budget, 'would exceed budget')
    for (const point of trial.series('energy', 1 + Math.floor(slot / 3))) {
      assert.deepEqual(point.values[side], track.findLast(g => g.spent <= point.x))
    }
  }
  for (const { x, values } of points) {
    values.forEach((v, j) => {
      const chosen = [0, 3, 6].map(i => trial.tracks[i + j].findLast(g => g.spent <= x))
      assert.equal(v.validation, chosen.reduce((s, g) => s + g.validation, 0) / 3)
      assert.ok(v.spent <= x)
    })
  }
  assert.throws(() => new PopulationTrial(mnist, { ...config, budget: 1 }), RangeError)
  assert.throws(() => new PopulationTrial(mnist, { ...config, sides: [8, 8, 28] }), RangeError)
  assert.throws(() => new PopulationTrial(mnist, { ...config, sides: [8, 12, 32] }), RangeError)
})

test('a budget exactly sufficient for the largest founders compares complete G0 scores', () => {
  const budget = founderCost(mnist, 4, 28)
  const trial = new PopulationTrial(mnist, { sizes: [4, 4], sides: [14, 28], seed: 42, repeats: 1, budget })
  while (!trial.done) trial.step()
  const curve = trial.series('energy')
  assert.equal(curve.length, 1)
  assert.equal(curve[0].values[1].index, 0)
  assert.equal(curve[0].values[1].spent, budget)
  assert.equal(trial.series('generation').length, 1)
})

test('offline MNIST has all original partitions, byte ranges and native reference predictions', () => {
  assert.deepEqual([mnist.train.length, mnist.samples.length], [60000, 10000])
  assert.deepEqual([...mnist.targets.slice(0, 5)], [5, 0, 4, 1, 9])
  assert.deepEqual([...mnist.labels.slice(0, 5)], [7, 2, 1, 0, 4])
  assert.equal(mnist.train[0].length, 784)
  assert.equal(Math.max(...normalize(mnist.train[0])), 1)
  assert.equal(evaluate(mnist.weights, mnist.samples, mnist.labels).errors.length, 10000 - mnist.correct)
  assert.ok(mnist.correct > 9500)
  const trainer = new Trainer(mnist, [4], .001, 1)
  trainer.batch()
  assert.equal(trainer.weights[0].length, 784)
  assert.equal(trainer.input(1).length, 784)
  assert.ok(trainer.weights[0][0].every(Number.isFinite))
})

test('area filtering conserves the mean intensity at integral and fractional scales', () => {
  const x = normalize(mnist.train[0])
  const mean = a => a.reduce((s, v) => s + v, 0) / a.length
  for (const side of resolutions(mnist)) {
    const y = reduceImage(x, side)
    assert.equal(y.length, side ** 2)
    assert.ok(Math.abs(mean(x) - mean(y)) < 1e-10)
    assert.ok(y.every(v => v >= 0 && v <= 1))
  }
  assert.throws(() => reduceImage(new Float32Array(64), 28), RangeError)
})

test('shared exams, augmentations, validation and drawings project directly from 28²', () => {
  const corrections = [{ image: Array.from(normalize(mnist.train[999])), label: 4 }]
  const native = new Evolution(mnist, 42, corrections, 4, 28)
  const small = new Evolution(mnist, 42, corrections, 4, 8)
  assert.equal(native.exams.pool.flat().length, 59750)
  assert.equal(native.validation.images.length, 250)
  assert.equal(native.history[0].cost, 4 * 7840 * 890)
  for (const phase of ['validation', 'training']) {
    assert.deepEqual(native[phase].labels, small[phase].labels)
    assert.deepEqual(native[phase].images.map(x => reduceImage(x, 8)), small[phase].images)
  }
  for (const side of [4, 6, 14, 28]) {
    const run = new Evolution(mnist, 18, [], 4, side)
    const previous = run.history[0], next = run.advance()
    const member = next.members.find(m => m.parents.length === 2)
    const graph = inspectGenome(member, run.validation.images[5], 5)
    assert.equal(graph.layers[0].length, side ** 2)
    assert.equal(graph.gradients[0].length, side ** 2)
    assert.equal(graph.links.flat().length, member.connections)
    const counts = classifyInheritance(graph, member.parents.map(id => previous.members.find(m => m.id === id)))
    assert.equal(Object.values(counts).reduce((a,b) => a+b), member.connections)
    assert.equal(next.spent, previous.cost + next.cost)
    assert.equal(next.cost, next.members.reduce((s,m) => s + m.connections * 890, 0))
  }
})

test('over-budget generations cannot change the run, old genomes replay exactly', () => {
  const run = new Evolution(mnist, 31, [], 4, 28)
  run.checkpoint = 5
  const saved = []
  for (let i = 0; i < 10; i++) {
    run.selection = { uniform: i * 10, preserve: !!(i % 2) }
    const last = run.history.at(-1), state = run.state, exam = run.training
    assert.equal(run.nextGeneration(last, last.spent), null)
    assert.equal(run.state, state)
    assert.equal(run.training, exam)
    saved.push(run.advance().members.map(m => m.genes.slice()))
  }
  const state = run.state
  for (const i of [6, 2, 4, 1, 5, 7]) assert.deepEqual(run.history[i].members.map(m => m.genes), saved[i - 1])
  assert.equal(run.state, state)
})
