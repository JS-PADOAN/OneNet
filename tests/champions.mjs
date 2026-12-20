import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Evolution, assess, inspectGenome, lessonChanges, selectionScore } from '../src/evolution.mjs'
import { drawParents, reproductionPlan } from '../src/selection.mjs'
import { inheritRates } from '../src/mutations.mjs'
import { SPATIAL_STRATEGIES } from '../src/learning.mjs'
import { PopulationTrial } from '../src/trials.mjs'

const [digits, shapes] = JSON.parse(readFileSync(new URL('../data/models.json', import.meta.url)))
const setup = (strategy, data = digits) => {
  const run = new Evolution(data, 42, [], 4, 6, { strategy, mutation: 'evolving' })
  run.selection = { uniform: 20, preserve: strategy !== 'darwin' && strategy !== 'spatial', memory: true }
  return run
}

test('lesson diagnosis accounts for every flip, including offsetting gains and losses', () => {
  const run = new Evolution(digits, 42, [], 12, 8, { strategy: 'lamarck' })
  for (let i = 0; i < 10; i++) run.advance()
  const member = run.history.at(-1).members[0], saved = structuredClone(member)
  const { fixed, lost, changed, before, after } = lessonChanges(member, run.validation)
  assert.deepEqual([fixed.length, lost.length, changed.length], [26, 3, 5])
  assert.equal(after.accuracy, member.validation)
  assert.equal(before.accuracy, member.before.validation)
  assert.equal(Math.round((after.accuracy - before.accuracy) * 250), fixed.length - lost.length)
  assert.deepEqual(before, assess(member, run.validation, 'birth'))
  assert.deepEqual(after, assess(member, run.validation))
  for (const { i, target, from, to } of fixed.concat(lost, changed)) {
    const prediction = phase => {
      const out = inspectGenome(member, run.validation.images[i], target, phase).layers.at(-1)
      return out.indexOf(Math.max(...out))
    }
    assert.equal(target, run.validation.labels[i])
    assert.equal(from, prediction('birth'))
    assert.equal(to, prediction('after'))
  }
  assert.deepEqual(member, saved)
})

test('old and new champions face the same selection exam, with a single reserved second parent if the defender wins', () => {
  for (const strategy of ['baldwin', 'lamarck', 'darwin']) {
    const run = setup(strategy)
    let holder = run.history[0].members[0], crossCount = 0, oldest = 0
    const untouched = new Map()
    for (let i = 1; i <= 36; i++) {
      const prior = run.history.at(-1), predicted = run.planFor(prior)
      const g = run.advance(), top = g.members[0]
      const { accuracy, recall, loss } = assess(holder, run.training)
      const fitness = selectionScore(accuracy, Math.min(...recall))
      const wins = fitness > top.fitness || (fitness === top.fitness && loss < top.loss)
      assert.deepEqual(g.duel, { id: holder.id, accuracy, loss, fitness, retained: wins })
      assert.equal(g.costs.duel, holder.connections * run.training.images.length)
      assert.deepEqual(predicted, g.reproduction)
      assert.equal(g.record.validation, Math.max(...run.history.map(s => s.members[0].validation)))
      assert.equal(run.history[g.record.index].members[0].id, g.record.id)
      assert.equal(g.defender?.id, wins ? holder.id : undefined)
      const children = g.members.filter(m => m.parents.some(id => run.generationOf(id) < i - 1))
      assert.equal(children.length, prior.duel?.retained ? 1 : 0)
      for (const child of children) {
        crossCount++
        assert.equal(child.focus, undefined)
        const [a, b] = child.parents.map(id => run.parent(id))
        oldest = Math.max(oldest, i - run.generationOf(b.id))
        assert.equal(run.generationOf(a.id), i - 1)
        assert.equal(b.id, prior.duel.id)
        assert.equal(b.id, g.reproduction.guest)
        assert.deepEqual(child.rates, inheritRates(42, child.id, a, b).rates)
        assert.deepEqual(prior.defender.genes, b.genes)
        if (strategy === 'baldwin') assert.deepEqual(prior.defender.birthGenes, b.birthGenes)
      }
      if (!wins) holder = top
      if (!untouched.has(holder.id)) untouched.set(holder.id, holder.genes.slice())
    }
    assert.ok(crossCount > 0 && oldest > 2)
    for (const [id, genes] of untouched) assert.deepEqual(run.parent(id).genes, genes)
  }
})

test('spatial duels count recurrent work and preserve the genes and rates of the historical parent', () => {
  for (const strategy of SPATIAL_STRATEGIES) {
    const run = setup(strategy)
    run.checkpoint = 3
    let crosses = 0
    for (let i = 1; i <= 25; i++) {
      const previous = run.history.at(-1), holder = previous.defender ?? previous.members[0]
      const g = run.advance(), top = g.members[0]
      const { accuracy, loss, recall } = assess(holder, run.training)
      const score = selectionScore(accuracy, Math.min(...recall))
      const wins = score !== top.fitness ? score > top.fitness :
        holder.macs !== top.macs ? holder.macs < top.macs : loss < top.loss
      assert.equal(g.duel.retained, wins)
      assert.equal(g.duel.macs, holder.macs)
      assert.equal(g.costs.duel, holder.macs * run.training.images.length)
      assert.equal(g.defender?.id, wins ? holder.id : undefined)
      const children = g.members.filter(m => m.parents.some(id => run.generationOf(id) < i - 1))
      assert.equal(children.length, previous.duel?.retained ? 1 : 0)
      if (!children.length) continue
      const child = children[0], [a, b] = child.parents.map(id => run.parent(id))
      assert.equal(child.focus, undefined)
      assert.equal(previous.defender.id, b.id)
      assert.deepEqual(child.rates, inheritRates(42, child.id, a, b).rates)
      assert.deepEqual(previous.defender.genes, b.genes)
      assert.deepEqual(previous.defender.birthGenes, b.birthGenes)
      crosses++
    }
    assert.ok(crosses > 0, strategy)
  }
})

test('neither validation nor an obsolete record can drive the defense or the genetic operators', () => {
  const a = setup('lamarck'), b = setup('lamarck')
  b.validation.labels.fill(0)
  for (let i = 0; i < 25; i++) {
    const x = a.advance(), y = b.advance()
    assert.deepEqual(x.duel, y.duel)
    assert.deepEqual(x.reproduction, y.reproduction)
    assert.deepEqual(x.members.map(m => m.genes), y.members.map(m => m.genes))
  }
  assert.notDeepEqual(a.history.at(-1).record, b.history.at(-1).record)
})

test('the preview adjusts both-parent odds for the reserved historical parent', () => {
  const members = Array.from({length: 4}, (_, i) => ({ fitness: 1 - i / 5, loss: i }))
  const p = reproductionPlan(members, { uniform: 100, memory: true }, 84)
  assert.equal(p.crosses, 3)
  assert.equal(p.chances[0], 1 - (1 - 1 / 4) * (1 - 2 / 4) ** 2)
  assert.deepEqual(drawParents(p.weights, () => .9, true), [3, null])
  assert.equal(reproductionPlan(members, { memory: false }, 84).guest, undefined)
})

test('compact replay handles a parent from outside the checkpoint, a disabled memory and budget rejection', () => {
  for (const strategy of ['baldwin', 'lamarck', 'baldwin3d', 'lamarck3d']) {
    const a = setup(strategy), b = setup(strategy)
    a.checkpoint = 3
    b.checkpoint = 1
    for (let i = 1; i <= 37; i++) {
      const prev = a.history.at(-1)
      a.selection.memory = b.selection.memory = i < 25 || i > 29
      const state = a.state, lesson = a.training
      const control = b.advance()
      assert.equal(a.nextGeneration(prev, control.spent - 1), null)
      assert.equal(a.state, state)
      assert.equal(a.training, lesson)
      const next = a.advance()
      assert.deepEqual(next, control)
      if (!a.selection.memory) {
        assert.equal(next.duel, undefined)
        assert.equal(next.reproduction.guest, undefined)
        assert.equal(next.cumulative.duel, prev.cumulative.duel)
      }
    }
    for (const k of [20, 2, 28, 17, 7, 26, 32, 13]) {
      const read = run => run.history[k].members.map(m => [m.parents, m.birthGenes, m.genes])
      assert.deepEqual(read(a), read(b))
    }
    assert.deepEqual(a.advance(), b.advance())
  }
})

test('fixed MAC trials pair identical founders with and without champion defense and bill every rematch', () => {
  const config = { sizes: [5, 5], sides: [6, 6], strategies: ['lamarck', 'lamarck'],
    memories: [false, true], seed: 42, repeats: 3, budget: 6e6 }
  const trial = new PopulationTrial(shapes, config)
  while (!trial.done) trial.step()
  const end = trial.series('energy').at(-1)
  assert.equal(end.x, config.budget)
  assert.ok(end.values[1].cumulative.duel > 0)
  for (const [i, track] of trial.tracks.entries()) {
    const ref = new Evolution(shapes, 42 + Math.floor(i / 2), [], 5, 6, trial.plans[i % 2])
    ref.selection.memory = !!(i % 2)
    for (const point of track) {
      const g = point.index ? ref.advance() : ref.history[0]
      assert.deepEqual(point.cumulative, g.cumulative)
      assert.equal(g.members[0].validation, point.validation)
      assert.equal(g.spent, point.spent)
      assert.ok(g.spent <= config.budget)
    }
    assert.ok(ref.advance().spent > config.budget)
  }
  for (const memories of [[true, true], [false], [true, '0']]) {
    assert.throws(() => new PopulationTrial(shapes, { ...config, memories }), RangeError)
  }
})
