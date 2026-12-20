import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Evolution, genome, assess, matchingInputs, spatialTrace, geneticDiversity } from '../src/evolution.mjs'
import { packSpatial, spatialWiring, spatialCost } from '../src/spatial.mjs'
import { PopulationTrial, founderCost } from '../src/trials.mjs'

const [digits, shapes] = JSON.parse(readFileSync(new URL('../data/models.json', import.meta.url)))
const spatial = (data = digits, seed = 42, n = 6, side = 8) => new Evolution(data, seed, [], n, side, { strategy: 'spatial' })

test('classic mutation profiles remain separate from the spatial wiring and its mutations', () => {
  const options = { sizes: [5, 5], strategies: ['darwin', 'spatial'], repeats: 3, seed: 42, limit: 3 }
  const trial = new PopulationTrial(shapes, { ...options, mutations: ['evolving', 'fixed'] })
  while (!trial.done) trial.step()
  const [classic, volume] = trial.series('generation').at(-1).values
  assert.ok(classic.meanRates.direct > 0)
  assert.equal(volume.meanRates, null)
  assert.ok(spatial().advance().members.every(m => !m.directMutation && !m.rates))
  assert.throws(() => new PopulationTrial(shapes, { ...options, mutations: ['fixed', 'evolving'] }), /classiques/)
})

test('paired trials use the same exams, include recurrent work and match the actual selected champions', () => {
  const options = { sizes: [5, 5], strategies: ['darwin', 'spatial'], repeats: 3, seed: 42, budget: 14e6 }
  const first = founderCost(digits, 5, 8, { strategy: 'spatial' })
  assert.equal(first, 5 * 890 * 528)
  assert.throws(() => new PopulationTrial(digits, { ...options, budget: first }), RangeError)
  const corrections = [{ image: Array(64).fill(.3), label: 4 }]
  const trial = new PopulationTrial(digits, options, { uniform: 30 }, corrections)
  while (!trial.done) trial.step()
  for (const [slot, track] of trial.tracks.entries()) {
    const strategy = options.strategies[slot % 2]
    const run = new Evolution(digits, 42 + (slot >> 1), corrections, 5, 8, { strategy })
    run.selection = { uniform: 30 }
    let ms = 0
    for (const row of track) {
      const gen = row.index === 0 ? run.history[0] : run.advance()
      const m = gen.members[0]
      assert.equal(gen.personal, 1)
      assert.equal(row.validation, m.validation)
      assert.equal(row.mean, gen.mean)
      assert.equal(row.bytes, m.genes.byteLength)
      assert.equal(row.connections, m.connections)
      assert.equal(row.macs, m.macs)
      assert.ok(row.elapsed >= ms)
      ms = row.elapsed
      assert.equal(row.spent, gen.spent)
      assert.equal(row.spent, row.cumulative.evaluation)
      assert.ok(row.spent <= options.budget)
    }
    assert.ok(run.advance().spent > options.budget)
  }
  for (const point of trial.series('energy')) {
    point.values.forEach((value, i) => {
      const rows = [0, 1, 2].map(seed => trial.tracks[seed * 2 + i].findLast(g => g.spent <= point.x))
      for (const key of ['validation', 'macs', 'bytes', 'elapsed', 'mean']) {
        assert.equal(value[key], rows.reduce((s, row) => s + row[key], 0) / rows.length)
      }
    })
  }
  assert.equal(trial.series('energy').at(-1).x, options.budget)
  assert.deepEqual(trial.series('generation')[1].values, trial.series('count')[1].values)
})

test('a spatial founder pools local pixels, then uses synchronous feedback before reading the classes', () => {
  const run = spatial(), m = run.history[0].members[0], image = run.validation.images[1]
  assert.equal(m.connections, 128 + (10 + 4) * 16)
  assert.equal(m.macs, 128 + 16 * (5 * 3 + 10))
  assert.equal(run.history[0].cost, 6 * m.macs * 890)
  const { graph, wiring, frames, probabilities } = spatialTrace(m, image)
  assert.deepEqual(packSpatial(graph), m.genes)
  assert.equal(graph.cycles, 4)
  assert.equal(frames.length, graph.cycles)
  const bound = value => Math.max(0, Math.min(1, value))
  const drives = graph.nodes.map((n, i) => {
    const indices = Array.from(wiring.pixelTargets.keys()).filter(k => wiring.pixelTargets[k] === i)
    const drive = indices.reduce((s, k) => s + image[k >> 1] * wiring.pixelWeights[k], 0) - n.threshold
    assert.equal(bound(drive), frames[0][i])
    const neighbours = wiring.sources.slice(i * 3, i * 3 + 3)
    assert.equal(new Set([i, ...neighbours]).size, 4)
    return drive
  })
  for (let t = 1; t < graph.cycles; t++) {
    graph.nodes.forEach((n, i) => {
      const prev = frames[t - 1], v = prev[i]
      let next = drives[i] + v * (n.memory + n.plasticity * v)
      for (let k = 3 * i; k < 3 * i + 3; k++) next += prev[wiring.sources[k]] * wiring.weights[k]
      assert.equal(bound(next), frames[t][i])
    })
    assert.notDeepEqual(frames[t], frames[t - 1])
  }
  const scores = Array.from(graph.bias, (b, j) => Math.exp(graph.nodes.reduce((v, n, i) => v + frames.at(-1)[i] * n.out[j], b)))
  const sum = scores.reduce((s, p) => s + p, 0)
  probabilities.forEach((p, j) => assert.ok(Math.abs(scores[j] / sum - p) < 1e-12))
  // Changing only the depth axis has an effect even with identical genes elsewhere.
  graph.nodes[0].x = 1 - graph.nodes[0].x
  assert.notDeepEqual(spatialWiring(graph).weights, wiring.weights)
  assert.notDeepEqual(spatialTrace({ ...m, genes: packSpatial(graph) }, image).probabilities, probabilities)
  assert.throws(() => spatialTrace(m, image.slice(1)), RangeError)
})

test('the visual trace predicts the same validation matrix as batched evaluation, with no cross-image state', () => {
  for (const side of [4, 6, 8]) {
    const run = spatial(shapes, 2, 4, side)
    const member = run.advance().members[0]
    const { images, labels } = run.validation
    const predictions = images.map(x => spatialTrace(member, x).prediction)
    const matrix = new Uint16Array(9)
    predictions.forEach((p, i) => matrix[labels[i] * 3 + p]++)
    assert.deepEqual(matrix, member.matrix)
    assert.deepEqual(assess(member, { images: images.slice().reverse(), labels: labels.slice().reverse() }).matrix, matrix)
    assert.deepEqual(matchingInputs(member, run.validation, 1, 0), images.filter((_, i) => labels[i] === 1 && predictions[i] === 0))
  }
})

test('3D evolution preserves parents, scores, budgets, birth IDs and replay across checkpoints', () => {
  const run = spatial(shapes, 38, 12), replay = spatial(shapes, 38, 12)
  const classic = new Evolution(shapes, 38, [], 12)
  assert.throws(() => spatialTrace(classic.history[0].members[0], classic.validation.images[0]), TypeError)
  const events = new Set(), snapshots = [], cycles = new Set()
  run.checkpoint = 4
  for (let i = 0; i <= 16; i++) {
    const prev = run.history[i - 1]
    if (i) {
      const state = run.state
      assert.equal(run.nextGeneration(prev, prev.spent + 1), null)
      assert.equal(run.state, state)
      classic.advance()
      replay.advance()
      run.advance()
    }
    const generation = run.history[i]
    assert.deepEqual(generation, replay.history[i])
    assert.deepEqual(run.training, classic.training)
    assert.deepEqual(run.validation, classic.validation)
    assert.equal(generation.cost, generation.members.reduce((s, m) => s + m.macs * 267, 0))
    assert.ok(generation.diversity.weights >= 0 && generation.diversity.weights <= 1)
    snapshots.push(generation.members.map(m => m.genes.slice()))
    for (const member of generation.members) {
      const g = structuredClone(genome(member))
      cycles.add(g.cycles)
      member.events.forEach(e => events.add(e.split(' ')[0]))
      assert.ok(g.nodes.length >= 8 && g.nodes.length <= 24)
      assert.equal(new Set(g.nodes.map(n => n.id)).size, g.nodes.length)
      assert.ok(g.nodes.every(n => [n.x,n.y,n.z].every(v => v >= 0 && v <= 1)))
      assert.equal(member.macs, spatialCost(member.inputs, member.outputs, g.nodes.length, g.cycles).macs)
      if (!prev) continue
      const parent = prev.members.find(m => m.id === member.parents[0])
      if (member.parents.length === 1) {
        assert.deepEqual(parent.genes, member.genes)
        assert.deepEqual(parent.matrix, member.matrix)
      }
      if (member.focus) {
        const original = genome(parent), j = member.focus.output
        g.nodes.forEach((n, k) => { n.out[j] = original.nodes[k].out[j] })
        g.bias[j] = original.bias[j]
        assert.deepEqual(g, original)
      }
    }
  }
  assert.ok(cycles.size > 1)
  for (const event of ['déplacement', 'nouveau', 'naissance', 'retrait']) assert.ok(events.has(event))
  const state = run.state
  for (const i of [3, 5, 1, 11, 0]) assert.deepEqual(run.history[i].members.map(m => m.genes), snapshots[i])
  assert.equal(state, run.state)
  const a = genome(run.history[6].members[0])
  assert.deepEqual(geneticDiversity([a,a]), { weights: 0, neurons: 0 })
  const b = { ...a, nodes: a.nodes.slice(1) }
  assert.equal(geneticDiversity([a,b]).weights, 1 / a.nodes.length)
})
