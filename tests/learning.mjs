import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Evolution, genome, assess, inspectGenome, geneticDiversity, classifyInheritance } from '../src/evolution.mjs'
import { learningPlan } from '../src/learning.mjs'
import { PopulationTrial, founderCost } from '../src/trials.mjs'

const [digits, shapes] = JSON.parse(readFileSync(new URL('../data/models.json', import.meta.url)))
const strategies = ['darwin', 'lamarck', 'baldwin']
const sum = values => values.reduce((a, b) => a + b, 0)
const ordered = g => g.members.slice().sort((a, b) => a.id - b.id)

test('SGD on a DAG agrees with numerical gradients, including shortcuts, hidden weights and biases', () => {
  const agent = {
    inputs: 2, outputs: 2, trained: true,
    genes: Float32Array.of(.2, 0, .3, -.15, .1, -.1,
      2, .25, 2, 0, .5, 1, .4, .2, 0,
      3, .3, 2, 1, .2, 2, .5, .1, -.4)
  }
  const sample = { images: [[.6, .3], [.2, .7]], labels: [1, 0] }
  const run = Object.create(Evolution.prototype)
  run.plan = learningPlan({ strategy: 'lamarck', steps: 1, batch: 2, rate: .1 })
  run.training = { ...sample, practice: sample }
  run.validation = sample
  const old = agent.genes.slice()
  const loss = (i, offset) => {
    const genes = old.slice()
    genes[i] += offset
    return assess({ ...agent, genes }, sample).loss
  }
  run.measure(agent, genome(agent))
  assert.deepEqual(agent.birthGenes, old)
  assert.ok(agent.loss < loss(0, 0))
  const active = [0, 2, 3, 4, 5, 7, 10, 12, 13, 16, 19, 21, 22, 23]
  old.forEach((v, i) => {
    if (!active.includes(i)) return assert.equal(agent.genes[i], v, 'structural field or absent edge ' + i)
    const numeric = (loss(i, .001) - loss(i, -.001)) / .002
    assert.ok(Math.abs((v - agent.genes[i]) / .1 - numeric) < 1e-5, 'gradient at gene ' + i)
  })
})

test('practice is balanced, disjoint from the generation exam, reproducible and independent of validation and test', () => {
  const run = new Evolution(digits, 42, [], 4, 8, { strategy: 'lamarck' })
  const { images, labels, practice } = run.training
  const pure = new Evolution(digits, 42, [], 4)
  assert.deepEqual(images, pure.training.images)
  assert.deepEqual(labels, pure.training.labels)
  assert.equal(practice.images.length, 128)
  assert.ok(practice.images.every(image => !images.includes(image) && !run.validation.images.includes(image)))
  assert.deepEqual(run.exams.draw(0, 128).practice, practice)
  const altered = structuredClone(digits)
  const counts = Array(10).fill(0)
  altered.train.forEach((image, i) => { if (counts[altered.targets[i]]++ < 25) image.fill(0) })
  altered.samples = altered.labels = []
  const other = new Evolution(altered, 42, [], 4, 8, run.plan)
  for (let i = 0; i < 3; i++) {
    const result = g => g.members.map(m => [m.id, m.genes, m.fitness])
    assert.deepEqual(result(run.advance()), result(other.advance()))
  }
})

test('same newborns and lessons, post-learning selection, distinct genes transmitted by copies AND crosses', () => {
  const [pure, lamarck, baldwin] = strategies.map(strategy => new Evolution(digits, 7, [], 8, 8, { strategy }))
  const initial = ordered(pure.history[0])
  for (const run of [lamarck, baldwin]) {
    const g = run.history[0]
    for (const m of g.members) {
      assert.deepEqual(m.birthGenes, initial[m.id - 1].genes)
      assert.notDeepEqual(m.birthGenes, m.genes)
      assert.equal(m.before.validation, initial[m.id - 1].validation)
      assert.equal(m.validation, assess(m, run.validation).accuracy)
      assert.equal(m.accuracy, assess(m, run.training).accuracy)
    }
  }
  assert.deepEqual(lamarck.history[0].members.map(m => m.genes), baldwin.history[0].members.map(m => m.genes))
  const a = lamarck.advance(), b = baldwin.advance()
  assert.deepEqual(a.reproduction, b.reproduction)
  assert.deepEqual(ordered(a).map(m => m.parents), ordered(b).map(m => m.parents))
  for (const [run, next, key] of [[lamarck, a, 'genes'], [baldwin, b, 'birthGenes']]) {
    const parents = run.history[0].members
    const copy = ordered(next)[0]
    assert.deepEqual(copy.birthGenes, parents[0][key])
    const graph = inspectGenome(copy, run.validation.images[0], 0, 'birth')
    assert.equal(classifyInheritance(graph, [parents[0]]).first, copy.connections)
    const child = next.members.find(m => m.focus)
    const parent = parents.find(m => m.id === child.parents[0])
    for (let k = 0; k < 640; k++) if (k % 10 !== child.focus.output) {
      assert.equal(child.birthGenes[k], parent[key][k])
    }
    assert.deepEqual(next.diversity, geneticDiversity(next.members.map(m => genome(m, 'inherited'))))
  }
})

test('partial lessons and Adam charge exactly for present links, hidden adjoints and completed updates', () => {
  const options = { strategy: 'baldwin', share: 50, optimizer: 'adam', rate: .01, steps: 3, batch: 12 }
  const run = new Evolution(shapes, 42, [], 8, 6, options)
  let hidden = 0
  for (let i = 0; i < 8; i++) {
    const g = i ? run.advance() : run.history[0]
    const learners = g.members.filter(m => m.trained)
    const links = sum(learners.map(m => m.connections))
    assert.equal(learners.length, 4)
    let extra = 0
    for (const m of g.members) {
      assert.equal(!!m.before, m.trained)
      if (!m.trained) continue
      const { links } = inspectGenome(m, run.validation.images[0], 0)
      extra += links.slice(1).flat().length
      assert.equal(m.validation, assess(m, run.validation).accuracy)
      assert.deepEqual(m.before.matrix, assess(m, run.validation, 'birth').matrix)
    }
    hidden += extra
    assert.deepEqual(g.costs, { evaluation: 267 * sum(g.members.map(m => m.connections)),
      baseline: 75 * links, forward: 36 * links, backward: 36 * (links + extra), update: 9 * links })
    assert.equal(g.cost, sum(Object.values(g.costs)))
    assert.equal(g.spent, sum(Object.values(g.cumulative)))
  }
  assert.ok(hidden > 0)
})

test('compaction restores both stages for both strategies even after editing corrections or selection', () => {
  for (const strategy of ['lamarck', 'baldwin']) {
    const corrections = []
    const run = new Evolution(digits, 9, corrections, 6, 6, { strategy, share: 67, optimizer: 'adam', rate: .02 })
    run.checkpoint = 4
    const snapshot = g => g.members.map(m => [m.genes.slice(), m.birthGenes?.slice()])
    const archive = []
    for (let k = 0; k < 11; k++) {
      run.selection = { uniform: k * 10, preserve: k % 2 === 0 }
      archive.push(snapshot(run.advance()))
    }
    const state = run.state
    corrections.push({ image: new Array(64).fill(1), label: 3 })
    for (const index of [7, 1, 2, 4, 5, 3]) assert.deepEqual(snapshot(run.history[index]), archive[index - 1])
    assert.equal(run.state, state)
  }
})

test('one MAC ceiling for all strategies with real pre/post champions and independent seeds', () => {
  const config = { sizes: [5, 5, 5], sides: [8, 8, 8], strategies, seed: 8, repeats: 3, budget: 18e6 }
  const trial = new PopulationTrial(digits, config)
  while (!trial.done) trial.step()
  const curve = trial.series('energy')
  assert.equal(curve.at(-1).x, config.budget)
  for (const [slot, track] of trial.tracks.entries()) {
    const strategy = strategies[slot % 3], seed = Math.floor(slot / 3)
    const ref = new Evolution(digits, 8 + seed, [], 5, 8, { strategy })
    assert.equal(track[0].spent, founderCost(digits, 5, 8, { strategy }))
    for (const score of track) {
      const current = score.index ? ref.advance() : ref.history[0], m = current.members[0]
      assert.deepEqual([score.beforeValidation, score.validation], [(m.before ?? m).validation, m.validation])
      assert.equal(score.spent, current.spent)
      assert.ok(score.spent <= config.budget)
    }
    const state = ref.state, lesson = ref.training
    assert.equal(ref.nextGeneration(ref.history.at(-1), config.budget), null)
    assert.equal(ref.state, state)
    assert.equal(ref.training, lesson)
    assert.ok(ref.advance().spent > config.budget)
    for (const { x, values } of trial.series('energy', seed + 1)) {
      assert.deepEqual(values[slot % 3], track.findLast(g => g.spent <= x))
    }
  }
  assert.ok(trial.tracks[0].length > trial.tracks[1].length)
  const exact = founderCost(digits, 5, 8, { strategy: 'lamarck' })
  assert.throws(() => new PopulationTrial(digits, { ...config, budget: exact - 1 }), RangeError)
  for (const options of [{ strategy: 'other' }, { rate: NaN }, { batch: 0 }, { steps: -1 }, { optimizer: 'rms' }, { share: 101 }]) {
    assert.throws(() => learningPlan(options), RangeError)
  }
})
