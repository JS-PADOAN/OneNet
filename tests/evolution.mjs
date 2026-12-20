import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Evolution, genome, inspectGenome, POPULATION, classifyInheritance, assess, selectionScore, matchingInputs, geneticDiversity } from '../src/evolution.mjs'
import { PER_CLASS, varyStroke } from '../src/exams.mjs'
import { reproductionPlan, drawParents } from '../src/selection.mjs'
import { best, normalize } from '../src/network.mjs'
import { recordMilestones } from '../src/timeline.mjs'
import { PopulationTrial } from '../src/trials.mjs'

const datasets = JSON.parse(readFileSync(new URL('../data/models.json', import.meta.url)))

test('paired trials use real champions, matched exams and settings, then release the genomes', () => {
  const data = datasets[1]
  const corrections = [{ image: normalize(data.train[0]), label: 0 }]
  const settings = { sizes: [5, 11], seed: 4294967295, repeats: 3, limit: 6 }
  const selection = { uniform: 70, preserve: false }
  const trial = new PopulationTrial(data, settings, selection, corrections)
  const actual = new Evolution(data, 0, corrections.slice(), 5)
  actual.selection = { ...selection }
  corrections.length = 0
  selection.preserve = true
  assert.deepEqual(trial.seeds, [4294967295, 0, 1])
  for (let i = 0; i <= settings.limit; i++) {
    for (let k = 0; k < 5; k++) trial.step()
    assert.equal(trial.history.length, i, 'never publish partial results')
    trial.step()
    const g = i ? actual.advance() : actual.history[0]
    const [mean, ...samples] = trial.history[i]
    assert.deepEqual(samples[1][0], { validation: g.members[0].validation, recall: g.members[0].recall,
      index: g.index, spent: g.spent, connections: g.members[0].connections, ...g.diversity,
      mean: g.mean, beforeMean: g.mean, cumulative: g.cumulative, meanRates: g.meanRates,
      beforeValidation: g.members[0].validation, beforeRecall: g.members[0].recall })
    for (const side of [0, 1]) {
      for (const field of ['validation', 'weights', 'neurons']) {
        assert.equal(mean[side][field], samples.reduce((sum, s) => sum + s[side][field], 0) / 3)
      }
      assert.equal(mean[side].recall[1], samples.reduce((sum, s) => sum + s[side].recall[1], 0) / 3)
    }
    if (!trial.done) {
      for (let k = 0; k < 6; k += 2) {
        assert.deepEqual(trial.runs[k].run.training, trial.runs[k + 1].run.training)
        assert.equal(trial.runs[k].run.history.length, 1)
        assert.equal(trial.runs[k].last.personal, 1)
      }
    }
  }
  assert.equal(trial.done, true)
  assert.equal(trial.runs.length, 0)
  trial.step()
  assert.equal(trial.history.length, 7)
})

test('equal budgets compare whole generations, including founders, without extrapolation', () => {
  const config = { sizes: [12, 24], seed: 42, repeats: 1, limit: 10 }
  for (const override of [{sizes:[12,12]}, {sizes:[4,65]}, {limit:0}, {limit:1001}, {seed:-1}, {repeats:4}]) {
    assert.throws(() => new PopulationTrial(datasets[1], { ...config, ...override }, {}, []), RangeError)
  }
  for (const sizes of [[12, 24], [7, 5], [12, 8], [4, 17]]) {
    const trial = new PopulationTrial(datasets[1], { ...config, sizes }, {}, [])
    while (!trial.done) trial.step()
    assert.deepEqual(trial.positions(false).at(-1), [10, 10])
    const expected = []
    for (let a = 0; a <= 10; a++) {
      for (let b = 0; b <= 10; b++) {
        if ((a + 1) * sizes[0] === (b + 1) * sizes[1]) expected.push([a, b])
      }
    }
    assert.deepEqual(trial.positions(true), expected)
  }
})

test('genetic diversity measures inherited weights and birth IDs independently', () => {
  const graph = (direct, ids) => ({ direct, nodes: ids.map(id => ({ id })) })
  const a = graph([1, 0], [1, 2]), b = graph([1, 0], [2, 1]), c = graph([1, .001], [2, 3])
  assert.deepEqual(geneticDiversity([a, b]), { weights: 0, neurons: 0 })
  assert.deepEqual(geneticDiversity([a, b, c]), { weights: 1 / 3, neurons: 4 / 9 })
  assert.deepEqual(geneticDiversity([graph([0], []), graph([1], [])]), { weights: 1, neurons: 0 })
  assert.deepEqual(geneticDiversity([graph([0], []), graph([0], [7])]), { weights: 0, neurons: 1 })
})

test('archived diversity matches a direct comparison of every pair of packed genomes', () => {
  const run = new Evolution(datasets[1], 123, [], 17)
  for (let i = 0; i < 10; i++) {
    const gen = run.advance(), graphs = gen.members.map(genome)
    let pairs = 0, weightSum = 0, nodeSum = 0
    for (const [j, a] of graphs.entries()) {
      for (const b of graphs.slice(j + 1)) {
        pairs++
        weightSum += a.direct.filter((w, k) => w !== b.direct[k]).length / a.direct.length
        const all = new Set([...a.nodes, ...b.nodes].map(n => n.id))
        if (all.size) nodeSum += (2 * all.size - a.nodes.length - b.nodes.length) / all.size
      }
    }
    assert.ok(Math.abs(gen.diversity.weights - weightSum / pairs) < 1e-12)
    assert.ok(Math.abs(gen.diversity.neurons - nodeSum / pairs) < 1e-12)
  }
})

test('only an exact double success by the same champion marks the goal', () => {
  const run = new Evolution(datasets[1])
  const view = { run, moments: new Map() }
  const { members } = run.history[0]
  const perfect = { ...members[1], accuracy: 1, validation: 1 }
  for (const [accuracy, validation] of [[.99999, 1], [1, .99999]]) {
    const winner = { ...members[0], accuracy, validation }
    recordMilestones(view, { index: 0, members: [winner, perfect] })
    assert.equal(view.goal, undefined)
    assert.equal(view.moments.has('Objectif atteint'), false)
  }
})

test('the first double success is archived independently of the final test and later generations', () => {
  const data = datasets[1]
  const testSet = { images: data.samples.map(normalize), labels: data.labels }
  for (const [seed, index, correct] of [[42, 24, 120], [43, 98, 119]]) {
    const run = new Evolution(data, seed)
    const view = { run, moments: new Map() }
    recordMilestones(view, run.history[0])
    while (run.history.length <= 111) recordMilestones(view, run.advance())
    if (seed === 42) assert.deepEqual(view.moments.get('Validation à 100 %'), [16, 198])
    assert.equal(view.goal, run.history[index])
    const champion = view.goal.members[0]
    assert.deepEqual(view.moments.get('Objectif atteint'), [index, champion.id])
    assert.equal(assess(champion, testSet).accuracy, correct / testSet.images.length)
  }
})

test('parent probabilities reward both rankings, share ties and keep every pair possible', () => {
  const members = Array.from({ length: POPULATION }, (_, i) => ({ fitness: 1 - i / 12, loss: i }))
  const plan = reproductionPlan(members)
  assert.deepEqual(plan.copies, [0])
  assert.equal(plan.crosses, 11)
  assert.ok(Math.abs(plan.weights.reduce((a, b) => a + b) - 1) < 1e-12)
  for (const [i, weight] of plan.weights.entries()) {
    assert.ok(weight > .2 / POPULATION)
    if (i) assert.ok(weight < plan.weights[i - 1])
    assert.ok(plan.chances[i] > 0 && plan.chances[i] < 1)
  }
  const least = reproductionPlan(members, { uniform: 0 })
  assert.ok(least.weights.at(-1) > 0)
  assert.deepEqual(drawParents(least.weights, () => .999999), [11, 10])
  assert.deepEqual(drawParents(least.weights, () => 0), [0, 1])
  members[11].loss = -1
  const mixed = reproductionPlan(members)
  assert.deepEqual(mixed.copies, [0, 11])
  assert.ok(mixed.weights[11] > mixed.weights[10])
  const tied = reproductionPlan(members.map(() => ({ fitness: 0, loss: 1 })))
  assert.ok(tied.weights.every(p => Math.abs(p - 1 / 12) < 1e-12))
  assert.throws(() => reproductionPlan(members, { uniform: -1 }), RangeError)
})

test('probability of at least one child accounts for both roles and excludes copies', () => {
  const members = new Evolution(datasets[0]).history[0].members
  const equal = reproductionPlan(members, { uniform: 100, preserve: false })
  assert.equal(equal.crosses, POPULATION)
  assert.ok(equal.chances.every(v => Math.abs(v - (1 - (10 / 12) ** 12)) < 1e-12))
  const plan = reproductionPlan(members)
  const first = Array(POPULATION).fill(0), included = Array(POPULATION).fill(0)
  const trials = 20000
  let state = 713
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
  for (let t = 0; t < trials; t++) {
    const parents = new Set()
    for (let i = 0; i < plan.crosses; i++) {
      const [a, b] = drawParents(plan.weights, random)
      assert.notEqual(a, b)
      first[a]++
      parents.add(a).add(b)
    }
    for (const i of parents) included[i]++
  }
  for (let i = 0; i < POPULATION; i++) {
    assert.ok(Math.abs(first[i] / (trials * plan.crosses) - plan.weights[i]) < .005)
    assert.ok(Math.abs(included[i] / trials - plan.chances[i]) < .015)
  }
})

test('both parent roles are drawn even for local crosses, previews never change history', () => {
  const run = new Evolution(datasets[1]), replay = new Evolution(datasets[1])
  const snapshot = structuredClone(run.history[0])
  const previous = run.advance()
  replay.advance()
  const previousPlan = structuredClone(previous.reproduction)
  run.selection = { uniform: 100, preserve: false }
  replay.selection = { ...run.selection }
  let lastFirst = false, lastSecond = false, championAbsent = false
  for (let i = 0; i < 15; i++) {
    const prior = run.history.at(-1).members
    const forecast = reproductionPlan(prior, run.selection)
    const next = run.advance()
    assert.deepEqual(next.reproduction, forecast)
    assert.deepEqual(next, replay.advance())
    assert.ok(next.members.every(m => m.parents.length === 2))
    lastFirst ||= next.members.some(m => m.focus && m.parents[0] === prior.at(-1).id)
    lastSecond ||= next.members.some(m => m.parents[1] === prior.at(-1).id)
    championAbsent ||= next.members.every(m => !m.parents.includes(prior[0].id))
  }
  assert.ok(lastFirst && lastSecond && championAbsent)
  assert.deepEqual(run.history[0], snapshot)
  assert.deepEqual(previous.reproduction, previousPlan)
})

test('founders start with every direct connection, no hidden genes or pretraining', () => {
  for (const { train, targets, classes } of datasets) {
    const run = new Evolution({ train, targets, classes })
    assert.equal(run.training.images.length, PER_CLASS * classes.length)
    assert.equal(run.validation.images.length, 25 * classes.length)
    const seen = new Set(run.training.images.map(x => x.join()))
    assert.ok(!run.validation.images.some(x => seen.has(x.join())))
    const members = run.history[0].members
    assert.equal(members.length, POPULATION)
    for (const m of members) {
      assert.equal(m.hidden, 0)
      assert.equal(m.connections, 64 * classes.length)
      assert.equal(m.parents.length, 0)
      assert.ok(genome(m).direct.every(w => w !== 0))
    }
    assert.notDeepEqual(members[0].genes, members[1].genes)
  }
})

test('genealogy, actual inheritance from both parents and immutable snapshots', () => {
  const run = new Evolution(datasets[0])
  const original = run.history[0].members.map(m => m.genes.slice())
  const first = run.advance()
  for (const child of first.members.filter(m => m.parents.length === 2)) {
    const direct = genome(child).direct
    for (const parent of child.parents) {
      const weights = genome(run.history[0].members.find(m => m.id === parent)).direct
      assert.ok(direct.some((value, i) => value === weights[i]))
    }
  }
  for (let i = 0; i < 30; i++) {
    const before = run.history.at(-1), after = run.advance()
    const copy = after.members.find(m => m.parents.length === 1 && m.parents[0] === before.members[0].id)
    assert.deepEqual(copy.genes, before.members[0].genes)
    assert.deepEqual(copy.matrix, before.members[0].matrix)
    for (const member of after.members) {
      assert.equal(new Set(member.parents).size, member.parents.length)
      assert.ok(member.parents.every(id => before.members.some(m => m.id === id)))
      const { nodes } = genome(member)
      assert.equal(nodes.length, member.hidden)
      const seen = new Set()
      for (const node of nodes) {
        assert.ok(node.inputs.size && node.depth <= 5 && !seen.has(node.id))
        for (const id of node.inputs.keys()) assert.ok(id < 64 || seen.has(id))
        seen.add(node.id)
      }
    }
  }
  assert.ok(run.history.some(g => g.members.some(m => m.depth > 1)))
  assert.deepEqual(run.history[0].members.map(m => m.genes), original)
})

test('exams rotate, cover the training pool and give all individuals the same balanced challenge', () => {
  const run = new Evolution(datasets[0])
  const originals = new Set(run.exams.pool.flat())
  assert.equal(originals.size, 1187)
  const drawn = new Set()
  for (let index = 0; index < 25; index++) {
    const exam = run.exams.draw(index)
    for (let label = 0; label < run.outputs; label++) {
      const sample = exam.images.filter((_, i) => exam.labels[i] === label)
      assert.equal(sample.length, PER_CLASS)
      const unmodified = sample.filter(image => originals.has(image))
      assert.equal(new Set(unmodified).size, PER_CLASS - 16)
      for (const image of unmodified) drawn.add(image)
      for (const image of sample) assert.ok(image.every(x => x >= 0 && x <= 1))
    }
  }
  assert.equal(drawn.size, originals.size)
  const firstExam = run.training
  const next = run.advance()
  assert.notDeepEqual(firstExam, run.training)
  assert.deepEqual(run.training, run.exams.draw(1))
  assert.ok(selectionScore(.8, .7) > selectionScore(.85, .3))
  let prior = Infinity
  for (const m of next.members) {
    const { accuracy, recall, loss } = assess(m, run.training)
    assert.equal(m.fitness, (4 * accuracy + Math.min(...recall)) / 5)
    assert.equal(m.accuracy, accuracy)
    assert.equal(m.loss, loss)
    assert.ok(m.fitness <= prior)
    prior = m.fitness
  }
  assert.equal(next.mean, next.members.reduce((s, m) => s + m.validation, 0) / POPULATION)
})

test('rotation, translation and both stroke variations preserve the source pixels', () => {
  const x = new Float64Array(64)
  x[18] = x[26] = 1
  assert.deepEqual(varyStroke(x, 0, 0, 0, 0), x)
  assert.equal(varyStroke(x, 0, .25, 0, 0)[19], .25)
  assert.notDeepEqual(varyStroke(x, .12, 0, 0, 0), x)
  assert.ok(varyStroke(x, 0, 0, 0, .15)[17] > 0)
  assert.ok(varyStroke(x, 0, 0, 0, -.15)[18] < 1)
  assert.equal(x.reduce((s, v) => s + v), 2)
})

test('four local crosses preserve the other outputs, two use the weakest class on the parent exam', () => {
  for (const dataset of datasets) {
    const run = new Evolution(dataset)
    for (let i = 0; i < 10; i++) {
      const prior = run.history.at(-1)
      const local = run.advance().members.filter(m => m.focus)
      assert.equal(local.length, 4)
      assert.equal(local.filter(m => m.focus.weakest).length, 2)
      for (const child of local) {
        const parent = prior.members.find(m => m.id === child.parents[0])
        const { output, weakest } = child.focus
        if (weakest) assert.equal(output, parent.weakestClass)
        const g = genome(child), p = genome(parent)
        assert.deepEqual(g.nodes, p.nodes)
        for (let j = 0; j < g.direct.length; j++) {
          if (j % child.outputs !== output) assert.equal(g.direct[j], p.direct[j])
        }
        for (let j = 0; j < g.bias.length; j++) {
          if (j !== output) assert.equal(g.bias[j], p.bias[j])
        }
      }
    }
  }
})

test('fixed seed reproduces evolution and validation never influences selection', () => {
  const run = new Evolution(datasets[0]), repeat = new Evolution(datasets[0])
  repeat.validation.labels.fill(0)
  for (let i = 0; i < 6; i++) {
    const one = run.advance(), two = repeat.advance()
    assert.deepEqual(one.members.map(m => m.genes), two.members.map(m => m.genes))
  }
  assert.notDeepEqual(run.history[0], new Evolution(datasets[0], 88).history[0])
})

test('graph, probabilities, scores and gradients agree with the archived genotype', () => {
  const run = new Evolution(datasets[0])
  for (let i = 0; i < 12; i++) run.advance()
  const member = run.history.at(-1).members.find(m => m.depth >= 2)
  assert.ok(member)
  let correct = 0
  const matrix = new Uint16Array(member.outputs ** 2)
  run.validation.images.forEach((image, index) => {
    const { layers, links } = inspectGenome(member, image, 0)
    assert.equal(links.flat().length, member.connections)
    assert.equal(layers.length, 2 + member.depth)
    for (let l = 1; l < layers.length - 1; l++) assert.ok(layers[l].every(v => v >= 0))
    assert.ok(Math.abs(layers.at(-1).reduce((a, b) => a + b) - 1) < 1e-10)
    const top = best(layers.at(-1)), actual = run.validation.labels[index]
    matrix[actual * member.outputs + top]++
    if (top === actual) correct++
  })
  assert.equal(correct / run.validation.images.length, member.validation)
  assert.deepEqual(member.matrix, matrix)
  member.recall.forEach((v, i) => assert.equal(v, matrix[i * (member.outputs + 1)] / 25))
  const x = Float64Array.from({ length: 64 }, (_, i) => (i + 1) / 65)
  const { gradients } = inspectGenome(member, x, 3)
  const loss = () => -Math.log(inspectGenome(member, x, 3).layers.at(-1)[3])
  for (let i = 0; i < x.length; i++) {
    const old = x[i], h = 1e-6
    x[i] = old + h
    const a = loss()
    x[i] = old - h
    const b = loss()
    x[i] = old
    assert.ok(Math.abs(gradients[0][i] - (a - b) / (2 * h)) < 1e-7)
  }
})

test('validation examples in every cell match the selected genome, including old non-champions', () => {
  for (const data of datasets) {
    const run = new Evolution(data)
    const member = run.advance().members[4]
    run.advance()
    const seen = new Set()
    for (let i = 0; i < member.outputs; i++) {
      for (let j = 0; j < member.outputs; j++) {
        const inputs = matchingInputs(member, run.validation, i, j)
        assert.equal(inputs.length, member.matrix[i * member.outputs + j])
        for (const x of inputs) {
          assert.equal(run.validation.labels[run.validation.images.indexOf(x)], i)
          assert.equal(best(inspectGenome(member, x, i).layers.at(-1)), j)
          seen.add(x)
        }
      }
    }
    assert.equal(seen.size, run.validation.images.length)
  }
})

test('each replayed branch follows real parents and returns to the selected individual', () => {
  const run = new Evolution(datasets[1])
  for (let i = 0; i < 10; i++) run.advance()
  for (let rank = 0; rank < POPULATION; rank++) {
    const branch = run.lineage(10, rank)
    assert.equal(branch.length, 11)
    assert.equal(branch.at(-1), rank)
    for (let i = 1; i < branch.length; i++) {
      const current = run.history[i].members[branch[i]]
      const previous = run.history[i-1].members
      assert.equal(branch[i-1], previous.findIndex(m => current.parents.includes(m.id)))
    }
  }
})

test('inheritance accounts for each link once, including clones and shared genes', () => {
  const run = new Evolution(datasets[0])
  const image = run.validation.images[0]
  for (let i = 0; i < 10; i++) {
    const past = run.history.at(-1)
    const group = run.advance()
    for (const m of group.members) {
      const parents = m.parents.map(id => past.members.find(p => p.id === id))
      const inspected = inspectGenome(m, image, 0)
      const counts = classifyInheritance(inspected, parents)
      assert.equal(Object.values(counts).reduce((a, b) => a + b), m.connections)
      if (parents.length === 1) assert.equal(counts.first, m.connections)
      if (m.events.some(e => e.startsWith('naissance'))) assert.ok(counts.changed > 0)
      assert.equal(classifyInheritance(inspected, [m, m]).common, m.connections)
    }
  }
})

test('personal drawings enter future exams only, keep per-class quotas and never affect validation data', async () => {
  const { CorrectionBook } = await import('../src/corrections.mjs')
  const book = new CorrectionBook(datasets[0])
  const run = new Evolution(datasets[0], 42, book.items)
  const before = structuredClone(run.history[0])
  const validation = structuredClone(run.validation)
  const image = new Float64Array(64)
  assert.equal(book.save(image, 3), false)
  image[27] = 1
  assert.equal(book.save(image, 10), false)
  assert.equal(book.save(image, 8), true)
  assert.ok(book.find(image))
  const first = book.items[0].image
  image[27] = 0
  assert.equal(first[27], 1)
  const old = run.training.images
  const next = run.advance()
  assert.equal(next.personal, 1)
  assert.equal(old.includes(first), false)
  const index = run.training.images.indexOf(first)
  assert.equal(run.training.labels[index], 8)
  const plain = new Evolution(datasets[0]).exams.draw(1)
  const changed = run.training.images.filter((v, i) => v.some((x, k) => x !== plain.images[i][k]))
  assert.equal(changed.length, 2)
  assert.ok(changed.includes(first))
  assert.deepEqual(run.history[0], before)
  assert.equal(book.save(first, 9), true)
  assert.equal(book.items.length, 1)
  assert.equal(run.advance().personal, 1)
  assert.equal(run.training.labels[run.training.images.indexOf(book.items[0].image)], 9)
  book.remove(book.items[0])
  assert.equal(run.advance().personal, 0)
  assert.equal(next.personal, 1)
  assert.deepEqual(run.validation, validation)
  assert.deepEqual(run.history[0], before)
})

test('personal examples rotate per class, with at most four originals and four variants per exam', () => {
  const drawings = Array.from({ length: 10 }, (_, i) => ({
    label: 5, image: Array.from({ length: 64 }, (_, k) => Number(k === i))
  }))
  const run = new Evolution(datasets[0], 123, drawings)
  const seen = new Set()
  for (let index = 0; index < 5; index++) {
    const { images, labels, personal } = run.exams.draw(index)
    assert.equal(labels.filter(x => x === 5).length, PER_CLASS)
    assert.equal(personal, 4)
    assert.ok(images.includes(drawings[0].image))
    const included = drawings.filter(d => images.includes(d.image))
    assert.equal(included.length, 4)
    for (const item of included) seen.add(item)
  }
  assert.equal(seen.size, drawings.length)
})

test('population size controls births, averages and ancestry without changing the exams', () => {
  const data = datasets[1]
  for (const n of [3, 65, 12.5, 0, NaN, '12']) {
    assert.throws(() => new Evolution(data, 42, [], n), RangeError)
  }
  const reference = new Evolution(data)
  const runs = [4, 5, 12, 19, 64].map(n => new Evolution(data, 42, [], n))
  for (let index = 0; index <= 5; index++) {
    if (index) reference.advance()
    for (const run of runs) {
      const n = run.population
      const gen = index ? run.advance() : run.history[0]
      const { members, mean, reproduction } = gen
      assert.equal(members.length, n)
      assert.equal(mean, members.reduce((sum, m) => sum + m.validation, 0) / n)
      assert.deepEqual(run.training, reference.training)
      if (n === POPULATION) assert.deepEqual(gen, reference.history[index])
      assert.deepEqual(members.map(m => m.id).sort((a, b) => a - b),
        Array.from({ length: n }, (_, i) => index * n + i + 1))
      if (!index) continue
      assert.equal(reproduction.crosses + reproduction.copies.length, n)
      assert.equal(members.filter(m => m.focus).length, Math.round(n / 3))
      assert.ok(members.some(m => m.parents.length === 2 && !m.focus))
      for (const m of members) {
        assert.equal(new Set(m.parents).size, m.parents.length)
        assert.ok(m.parents.every(id => run.history[index - 1].members.some(p => p.id === id)))
      }
      assert.ok(run.lineage(index, n - 1).every(rank => rank >= 0 && rank < n))
    }
  }
})

test('in larger populations rank pressure follows relative position and all ranks are reachable', () => {
  for (const n of [4, 12, 24, 64]) {
    const candidates = Array.from({ length: n }, (_, i) => ({ fitness: 1 - i / n, loss: i }))
    const { weights } = reproductionPlan(candidates, { uniform: 0 })
    assert.ok(weights.at(-1) > 1 / 4294967296)
    assert.deepEqual(drawParents(weights, () => 1 - 1 / 4294967296), [n - 1, n - 2])
    if (n % 12 === 0) assert.equal(weights[n / 12], weights[0] / 2)
  }
})
