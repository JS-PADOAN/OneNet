import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Evolution, genome, assess, spatialTrace, geneticDiversity, matchingInputs } from '../src/evolution.mjs'
import { learningPlan, CLASSIC_STRATEGIES, SPATIAL_STRATEGIES } from '../src/learning.mjs'
import { packSpatial } from '../src/spatial.mjs'
import { PopulationTrial, founderCost } from '../src/trials.mjs'

const [digits, shapes] = JSON.parse(readFileSync(new URL('../data/models.json', import.meta.url)))
const ordered = generation => generation.members.slice().sort((a, b) => a.id - b.id)
const total = (members, f) => members.reduce((sum, m) => sum + f(m), 0)

test('spatial SGD differentiates all cycles including memory, activity-dependent feedback and distance attenuation', () => {
  const nodes = Array.from({ length: 4 }, (_, i) => ({
    id: i + 1, x: (i + 1) / 5, y: .25 + .5 * (i >> 1), z: .25 + .5 * (i % 2),
    threshold: .04, memory: .18, plasticity: -.07, reach: 2,
    lateral: [.1, -.06, .08], out: [.2 + i * .04, -.12 + .01 * i]
  }))
  const genes = packSpatial({ nodes, cycles: 5, bias: [.04, -.06] })
  const agent = { spatial: true, trained: true, inputs: 4, outputs: 2, genes: genes.slice() }
  const sample = { images: [[.25, .48, .3, .2], [.4, .21, .5, .3]], labels: [1, 0] }
  const run = Object.create(Evolution.prototype)
  run.plan = learningPlan({ strategy: 'lamarck3d', steps: 1, batch: 2, rate: .1 })
  run.training = { ...sample, practice: sample }
  run.validation = sample
  run.measure(agent, genome(agent))
  assert.deepEqual(agent.birthGenes, genes)
  const loss = (i, offset) => {
    const weights = genes.slice()
    weights[i] += offset
    return assess({ ...agent, genes: weights }, sample).loss
  }
  assert.ok(agent.loss < loss(0, 0))
  genes.forEach((v, i) => {
    if (!i || (i >= 3 && [0, 1, 2, 3, 7].includes((i - 3) % 13))) {
      return assert.equal(agent.genes[i], v, 'fixed structural gene ' + i)
    }
    const numeric = (loss(i, .001) - loss(i, -.001)) / .002
    assert.ok(Math.abs((v - agent.genes[i]) / .1 - numeric) < 1e-5, 'gradient at gene ' + i)
  })
})

test('the three 3D populations start together, select after lessons and diverge through inheritance', () => {
  const [pure, lamarck, baldwin] = SPATIAL_STRATEGIES.map(strategy => new Evolution(digits, 42, [], 8, 8, { strategy }))
  const initial = ordered(pure.history[0])
  assert.deepEqual(lamarck.training, baldwin.training)
  assert.deepEqual(lamarck.training.images, pure.training.images)
  assert.deepEqual(lamarck.history[0].members.map(m => m.genes), baldwin.history[0].members.map(m => m.genes))
  for (const run of [lamarck, baldwin]) {
    const founders = run.history[0].members
    for (const m of founders) {
      assert.deepEqual(m.birthGenes, initial[m.id - 1].genes)
      assert.notDeepEqual(m.birthGenes, m.genes)
      assert.equal(m.before.validation, initial[m.id - 1].validation)
      assert.equal(m.accuracy, assess(m, run.training).accuracy)
      for (const phase of ['birth', 'after']) {
        const stats = phase === 'birth' ? m.before : m
        assert.deepEqual(assess(m, run.validation, phase).matrix, stats.matrix)
        const { images, labels } = run.validation
        const predictions = images.map(x => spatialTrace(m, x, phase).prediction)
        assert.equal(predictions.filter((p, i) => p === labels[i]).length / images.length, stats.validation)
        assert.deepEqual(matchingInputs(m, run.validation, 2, 4, phase),
          images.filter((_, i) => labels[i] === 2 && predictions[i] === 4))
      }
    }
    const next = run.advance(), key = run === baldwin ? 'birthGenes' : 'genes'
    assert.deepEqual(ordered(next)[0].birthGenes, founders[0][key])
    for (const child of next.members.filter(m => m.focus)) {
      const parent = founders.find(p => p.id === child.parents[0])
      const expected = genome({ ...parent, genes: parent[key] })
      const newborn = structuredClone(genome(child, 'birth')), j = child.focus.output
      newborn.nodes.forEach((n, k) => { n.out[j] = expected.nodes[k].out[j] })
      newborn.bias[j] = expected.bias[j]
      assert.deepEqual(newborn, expected)
    }
    assert.deepEqual(next.diversity, geneticDiversity(next.members.map(m => genome(m, 'inherited'))))
  }
  assert.deepEqual(lamarck.history[1].reproduction, baldwin.history[1].reproduction)
  assert.notDeepEqual(ordered(lamarck.history[1])[0].birthGenes, ordered(baldwin.history[1])[0].birthGenes)
})

test('partial Adam lessons charge recurrent propagation by use, updates by parameter and replay exactly', () => {
  for (const strategy of ['lamarck3d', 'baldwin3d']) {
    const options = { strategy, steps: 3, batch: 10, optimizer: 'adam', rate: .01, share: 50 }
    const run = new Evolution(shapes, 7, [], 8, 6, options)
    run.checkpoint = 4
    const archive = []
    const snapshot = g => g.members.map(m => [m.genes.slice(), m.birthGenes?.slice()])
    for (let k = 0; k < 12; k++) {
      const g = k ? run.advance() : run.history[0]
      const students = g.members.filter(m => m.trained)
      assert.equal(students.length, 4)
      const inference = m => 72 + m.hidden * (3 + 5 * (m.cycles - 1))
      assert.deepEqual(g.costs, {
        evaluation: 267 * total(g.members, inference),
        baseline: 75 * total(students, inference),
        forward: 30 * total(students, inference),
        backward: 30 * total(students, m => m.hidden * (6 + 10 * (m.cycles - 1))),
        update: 9 * total(students, m => m.hidden * (3 + 3 + 2))
      })
      if (!k) assert.equal(g.cost, founderCost(shapes, 8, 6, options))
      for (const m of g.members) {
        assert.equal(m.trained, !!m.before)
        assert.deepEqual(assess(m, run.validation).matrix, m.matrix)
        assert.deepEqual(assess(m, run.validation, 'birth').matrix, (m.before ?? m).matrix)
      }
      archive.push(snapshot(g))
    }
    const state = run.state
    for (const k of [3, 1, 5, 6, 8, 2]) assert.deepEqual(snapshot(run.history[k]), archive[k])
    assert.equal(run.state, state)
  }
})

test('all six arms share a strict ceiling per seed, with the last affordable champion and no extra lesson', () => {
  const strategies = [...CLASSIC_STRATEGIES, ...SPATIAL_STRATEGIES]
  const config = { sizes: strategies.map(() => 4), strategies, seed: 12, repeats: 3, budget: 10e6 }
  const min = Math.max(...strategies.map(strategy => founderCost(digits, 4, 8, { strategy })))
  assert.throws(() => new PopulationTrial(digits, { ...config, budget: min - 1 }), RangeError)
  const trial = new PopulationTrial(digits, config)
  while (!trial.done) trial.step()
  const point = trial.series('energy').at(-1)
  assert.equal(point.x, config.budget)
  assert.equal(point.values.length, 6)
  for (const [slot, track] of trial.tracks.entries()) {
    const arm = slot % 6, sample = Math.floor(slot / 6), strategy = strategies[arm]
    const ref = new Evolution(digits, 12 + sample, [], 4, 8, { strategy })
    assert.equal(track[0].spent, founderCost(digits, 4, 8, { strategy }))
    for (const row of track) {
      const gen = row.index ? ref.advance() : ref.history[0]
      assert.deepEqual(row.cumulative, gen.cumulative)
      assert.equal(row.spent, gen.spent)
      assert.ok(row.spent <= config.budget)
      assert.equal(row.validation, gen.members[0].validation)
    }
    assert.deepEqual(trial.series('energy', sample + 1).at(-1).values[arm], track.at(-1))
    const state = ref.state, lesson = ref.training
    assert.equal(ref.nextGeneration(ref.history.at(-1), config.budget), null)
    assert.equal(ref.state, state)
    assert.equal(ref.training, lesson)
    assert.ok(ref.advance().spent > config.budget)
  }
})
