import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Evolution, genome } from '../src/evolution.mjs'
import { CLASSIC_STRATEGIES, SPATIAL_STRATEGIES } from '../src/learning.mjs'
import { FIXED_RATES, SPATIAL_RATES, SPATIAL_RATE_KEYS, inheritRates } from '../src/mutations.mjs'
import { PopulationTrial, founderCost } from '../src/trials.mjs'

const [digits, shapes] = JSON.parse(readFileSync(new URL('../data/models.json', import.meta.url)))
const experiment = (strategy, mutation = 'evolving') =>
  new Evolution(digits, 42, [], 8, 8, { strategy, mutation, share: 75 })

test('spatial founders start from identical neural genomes, exams and lessons under both policies', () => {
  for (const strategy of SPATIAL_STRATEGIES) {
    const run = experiment(strategy), control = experiment(strategy, 'fixed')
    const founders = run.history[0].members
    assert.deepEqual(run.training, control.training)
    assert.equal(run.state, control.state)
    assert.equal(run.history[0].spent, control.history[0].spent)
    const snapshot = m => [m.id, m.genes, m.birthGenes, m.validation, m.before]
    assert.deepEqual(founders.map(snapshot), control.history[0].members.map(snapshot))
    for (const m of founders) {
      assert.deepEqual(m.rates, inheritRates(42, m.id, null, null, true).rates)
      assert.ok(Object.isFrozen(m.rates))
      assert.equal(m.spatialMutation, undefined)
    }
    for (const key of SPATIAL_RATE_KEYS) assert.equal(new Set(founders.map(m => m.rates[key])).size, founders.length)
    const a = run.advance(), b = control.advance()
    assert.deepEqual(a.reproduction, b.reproduction)
    assert.deepEqual(run.training, control.training)
    assert.equal(b.meanRates, SPATIAL_RATES)
    assert.notDeepEqual(a.meanRates, b.meanRates)
  }
})

test('inherited spatial profiles survive cloning, targeted and ordinary crosses, replay and budget rejection', () => {
  for (const strategy of SPATIAL_STRATEGIES) {
    const run = experiment(strategy), control = experiment(strategy)
    run.checkpoint = 4
    control.checkpoint = 1
    let copies = 0, targeted = 0, ordinary = 0, changed = 0
    for (let k = 1; k <= 9; k++) {
      const prior = run.history.at(-1), state = run.state
      assert.equal(run.nextGeneration(prior, prior.spent), null)
      assert.equal(run.state, state)
      const g = run.advance()
      assert.deepEqual(g, control.advance())
      for (const m of g.members) {
        const [a, b] = m.parents.map(id => prior.members.find(p => p.id === id))
        assert.ok(!m.directMutation)
        if (!b) {
          copies++
          assert.equal(m.rates, a.rates)
          assert.equal(m.spatialMutation, undefined)
          continue
        }
        const { eligible, triggered } = m.spatialMutation
        const n = genome(m).nodes.length
        const draws = { targeted: genome(a).nodes.length, lateral: n * 3, outgoing: n * m.outputs,
          threshold: n, memory: n, plasticity: n, move: 1, rewire: 1, cycles: 1 }
        SPATIAL_RATE_KEYS.forEach((key, i) => {
          assert.ok(triggered[i] <= eligible[i])
          const parent = m.secondParentMask & (1 << i) ? b : a
          if (m.rates[key] !== parent.rates[key]) changed++
          assert.ok(m.rates[key] >= .0005 && m.rates[key] <= .95)
          if (m.focus && key !== 'targeted') assert.equal(eligible[i], 0)
          else if (key in draws) assert.equal(eligible[i], draws[key])
          else assert.ok(eligible[i] <= 1)
        })
        if (m.focus) targeted++
        else ordinary++
      }
    }
    assert.ok(copies && targeted && ordinary && changed)
    for (const i of [6, 3, 5, 1, 7]) {
      const snapshot = g => g.members.map(m => [m.genes, m.birthGenes, m.rates, m.spatialMutation])
      assert.deepEqual(snapshot(run.history[i]), snapshot(control.history[i]))
    }
    assert.deepEqual(run.advance(), control.advance())
  }
})

test('each of the eleven spatial mutation gates responds to the parents’ rates', () => {
  for (const p of [.0005, .95]) {
    const run = experiment('spatial')
    const rates = Object.fromEntries(SPATIAL_RATE_KEYS.map(key => [key, p]))
    const parents = run.history[0].members.map(m => ({ ...m, rates }))
    const totals = SPATIAL_RATE_KEYS.map(() => ({ draws: 0, hits: 0 }))
    for (let k = 1; k <= 50; k++) {
      for (const m of run.breed(k, parents, { copies: [], weights: Array(8).fill(1 / 8) })) {
        const { eligible, triggered } = m.spatialMutation
        totals.forEach((counts, i) => {
          counts.draws += eligible[i]
          counts.hits += triggered[i]
        })
        const event = key => triggered[SPATIAL_RATE_KEYS.indexOf(key)]
        assert.equal(genome(m).nodes.length, 16 + event('addNode') - event('removeNode'))
        assert.equal(m.events.some(t => t.startsWith('déplacement')), !!event('move'))
      }
    }
    totals.forEach(({ draws, hits }, i) => {
      assert.ok(draws > 200 && Math.abs(hits / draws - p) < .05, SPATIAL_RATE_KEYS[i])
    })
  }
})

test('twelve arms use the latest affordable generation independently on each paired seed', () => {
  const six = [...CLASSIC_STRATEGIES, ...SPATIAL_STRATEGIES], strategies = [...six, ...six]
  const config = { strategies, sizes: strategies.map(() => 4), mutations: strategies.map((_, i) => i < 6 ? 'fixed' : 'evolving'),
    seed: 42, repeats: 3, budget: 4e6 }
  const minimum = Math.max(...strategies.map(strategy => founderCost(shapes, 4, 8, { strategy })))
  assert.throws(() => new PopulationTrial(shapes, { ...config, budget: minimum - 1 }), /Budget/)
  const trial = new PopulationTrial(shapes, config)
  while (!trial.done) trial.step()
  assert.equal(trial.tracks.length, 36)
  const series = trial.series('energy')
  assert.equal(series[0].x, minimum)
  assert.equal(series.at(-1).x, config.budget)
  for (const [slot, track] of trial.tracks.entries()) {
    const i = slot % 12, seed = Math.floor(slot / 12)
    const run = new Evolution(shapes, trial.seeds[seed], [], 4, 8, trial.plans[i])
    for (const row of track) {
      const g = row.index ? run.advance() : run.history[0]
      assert.deepEqual(row.meanRates, g.meanRates)
      assert.equal(row.validation, g.members[0].validation)
      assert.equal(row.spent, g.spent)
      assert.ok(row.spent <= config.budget)
    }
    assert.ok(run.advance().spent > config.budget)
    if (i < 6) {
      assert.equal(track[0].meanRates, i < 3 ? FIXED_RATES : SPATIAL_RATES)
      assert.equal(track[0].validation, trial.tracks[slot + 6][0].validation)
      assert.equal(track[0].spent, trial.tracks[slot + 6][0].spent)
    }
  }
  for (const { x, values } of series) {
    assert.equal(values.length, 12)
    values.forEach((v, i) => {
      const rows = trial.seeds.map((_, j) => trial.tracks[12 * j + i].findLast(row => row.spent <= x))
      assert.equal(v.validation, rows.reduce((sum, row) => sum + row.validation, 0) / rows.length)
      if (i >= 9) assert.equal(v.meanRates.move, rows.reduce((sum, row) => sum + row.meanRates.move, 0) / rows.length)
    })
  }
})
