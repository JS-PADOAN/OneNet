import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Evolution, genome, inspectGenome, POPULATION, classifyInheritance } from '../src/evolution.mjs'
import { best } from '../src/network.mjs'

const datasets = JSON.parse(readFileSync(new URL('../data/models.json', import.meta.url)))

test('founders start with every direct connection, no hidden genes or pretraining', () => {
  for (const { train, targets, classes } of datasets) {
    const run = new Evolution({ train, targets, classes })
    assert.equal(run.training.images.length, 24 * classes.length)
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
    assert.ok(after.members[0].accuracy >= before.members[0].accuracy)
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
  run.validation.images.forEach((image, index) => {
    const { layers, links } = inspectGenome(member, image, 0)
    assert.equal(links.flat().length, member.connections)
    assert.equal(layers.length, 2 + member.depth)
    for (let l = 1; l < layers.length - 1; l++) assert.ok(layers[l].every(v => v >= 0))
    assert.ok(Math.abs(layers.at(-1).reduce((a, b) => a + b) - 1) < 1e-10)
    if (best(layers.at(-1)) === run.validation.labels[index]) correct++
  })
  assert.equal(correct / run.validation.images.length, member.validation)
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
