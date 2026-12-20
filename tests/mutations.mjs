import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Evolution } from '../src/evolution.mjs'
import { FIXED_RATES, RATE_KEYS, RATE_MUTATION, inheritRates, varyRate } from '../src/mutations.mjs'
import { PopulationTrial } from '../src/trials.mjs'
import { recordMilestones } from '../src/timeline.mjs'

const [digits, shapes] = JSON.parse(readFileSync(new URL('../data/models.json', import.meta.url)))
const experiment = (strategy, mutation = 'evolving') =>
  new Evolution(digits, 42, [], 8, 8, { strategy, mutation, share: 75 })
const byId = g => g.members.slice().sort((x, y) => x.id - y.id)

test('mutation genes are seeded separately from the graph, exams and practice', () => {
  for (const strategy of ['darwin', 'lamarck', 'baldwin']) {
    const run = experiment(strategy), control = experiment(strategy, 'fixed')
    const founders = run.history[0].members
    assert.deepEqual(run.training, control.training)
    assert.equal(run.state, control.state)
    assert.equal(run.history[0].spent, control.history[0].spent)
    assert.deepEqual(founders.map(m => m.genes), control.history[0].members.map(m => m.genes))
    assert.equal(new Set(founders.map(m => m.rates.direct)).size, founders.length)
    for (const m of founders) {
      assert.deepEqual(m.rates, inheritRates(42, m.id).rates)
      assert.ok(Object.isFrozen(m.rates))
      assert.equal(m.directMutation, undefined)
    }
    const a = run.advance(), b = control.advance()
    assert.deepEqual(a.reproduction, b.reproduction)
    assert.deepEqual(run.training, control.training)
    for (const m of b.members.filter(m => m.directMutation)) {
      assert.ok(m.focus ? m.directMutation.rate === .2 : [.014, .075].includes(m.directMutation.rate))
    }
    assert.equal(b.meanRates.direct, .0384)
  }
  assert.throws(() => experiment('darwin', 'invalid'), RangeError)
})

test('crosses inherit both parents, mutate their own probabilities and use them before learning', () => {
  let checked = 0, changed = 0, second = 0, weighted = 0, actual = 0, eligible = 0
  for (const strategy of ['darwin', 'baldwin', 'lamarck']) {
    const run = experiment(strategy)
    for (let i = 0; i < 24; i++) {
      const prior = run.history.at(-1), g = run.advance()
      for (const m of g.members) {
        const [a, b] = m.parents.map(id => prior.members.find(p => p.id === id))
        if (!b) {
          assert.deepEqual(m.rates, a.rates)
          assert.equal(m.directMutation, undefined)
          continue
        }
        const audit = m.directMutation
        assert.equal(audit.rate, m.focus ? m.rates.targeted : m.rates.direct)
        assert.ok(audit.eligible <= (m.focus ? m.inputs : m.inputs * m.outputs))
        weighted += audit.eligible * audit.rate
        actual += audit.changed
        eligible += audit.eligible
        RATE_KEYS.forEach((key, j) => {
          const donor = m.secondParentMask & (1 << j) ? b : a
          if (donor === b) second++
          if (m.rates[key] !== donor.rates[key]) changed++
          checked++
          assert.ok(m.rates[key] >= .0005 && m.rates[key] <= .95)
        })
      }
      assert.equal(g.meanRates.direct, g.members.reduce((s, m) => s + m.rates.direct, 0) / g.members.length)
    }
  }
  assert.ok(Math.abs(second / checked - .5) < .035)
  assert.ok(Math.abs(changed / checked - RATE_MUTATION) < .035)
  assert.ok(Math.abs(actual - weighted) / eligible < .004)
  assert.ok(varyRate(.0005, 0) >= .0005 && varyRate(.95, 1) <= .95)
})

test('structural mutation responds to inherited rates even with identical neural weights', () => {
  const count = p => {
    const run = experiment('darwin')
    let additions = 0
    const parents = byId(run.history[0]).map(m => ({ ...m, rates: { ...m.rates, addNode: p } }))
    for (let k = 1; k <= 50; k++) {
      const children = run.breed(k, parents, { weights: Array(8).fill(1 / 8), copies: [] })
      additions += children.filter(m => m.events.some(t => t.startsWith('naissance'))).length
    }
    return additions
  }
  assert.ok(count(.0005) < 10)
  assert.ok(count(.95) > 200)
})

test('archive replay and rejected generations preserve learning, parent rates and random draws', () => {
  for (const strategy of ['lamarck', 'baldwin']) {
    const run = experiment(strategy), control = experiment(strategy)
    run.checkpoint = 5
    control.checkpoint = 1
    for (let i = 0; i < 13; i++) {
      run.selection = control.selection = { uniform: 5 * i, preserve: !!(i % 2) }
      const last = run.history.at(-1), state = run.state
      assert.equal(run.nextGeneration(last, last.spent), null)
      assert.equal(run.state, state)
      assert.deepEqual(run.advance(), control.advance())
    }
    const snapshot = g => byId(g).map(m => [m.rates, m.genes, m.birthGenes, m.directMutation])
    for (const i of [9, 3, 5, 1, 7, 11]) assert.deepEqual(snapshot(run.history[i]), snapshot(control.history[i]))
    assert.deepEqual(run.advance(), control.advance())
  }
})

test('two mutation policies can be the only difference at a common MAC ceiling', () => {
  const config = { sizes: [5, 5], sides: [8, 8], strategies: ['lamarck', 'lamarck'],
    mutations: ['fixed', 'evolving'], seed: 42, repeats: 3, budget: 4e6 }
  const trial = new PopulationTrial(shapes, config)
  while (!trial.done) trial.step()
  const end = trial.series('energy').at(-1)
  assert.equal(end.x, config.budget)
  assert.equal(end.values[0].meanRates.direct, .0384)
  assert.equal(end.values[1].meanRates.direct, [1,3,5].reduce((s, i) => s + trial.tracks[i].at(-1).meanRates.direct, 0) / 3)
  for (const [i, t] of trial.tracks.entries()) {
    const ref = new Evolution(shapes, 42 + Math.floor(i / 2), [], 5, 8, trial.plans[i % 2])
    for (const m of t) {
      const g = m.index ? ref.advance() : ref.history[0]
      assert.deepEqual(g.meanRates, m.meanRates)
      assert.ok(g.spent === m.spent && m.spent <= config.budget)
    }
    assert.ok(ref.advance().spent > config.budget)
  }
  for (const mutations of [['fixed'], ['evolving','evolving'], ['bad','fixed']]) {
    assert.throws(() => new PopulationTrial(shapes, { ...config, mutations }), RangeError)
  }
})

test('the first champion strictly below ten percent error is marked without stopping', () => {
  const run = experiment('darwin'), view = { run, moments: new Map() }
  const label = 'Moins de 10 % d’erreur en validation'
  for (const [i, correct] of [224, 225, 226, 229].entries()) {
    const g = i ? run.advance() : run.history[0]
    g.members[0].validation = correct / 250
    recordMilestones(view, g)
    assert.equal(view.moments.get(label)?.[0], i < 2 ? undefined : 2)
    assert.equal(view.goal, undefined)
  }
})
