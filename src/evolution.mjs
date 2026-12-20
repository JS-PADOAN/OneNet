import { courseSplit } from './lessons.mjs'
import { reduceImage, resolutions } from './images.mjs'
import { Exams, PER_CLASS } from './exams.mjs'
import { DEFAULT_SELECTION, reproductionPlan, drawParents } from './selection.mjs'
import { spatialFounder, spatialCross, spatialAudit, packSpatial, unpackSpatial, spatialKernel, spatialDistance, spatialCost, spatialFrames } from './spatial.mjs'
import { learningPlan, learnerSlots, usesLesson, lessonCost, teachGenome, isSpatialStrategy, inheritsBirth } from './learning.mjs'
import { teachSpatial } from './spatialLearning.mjs'
import { FIXED_RATES, inheritRates, populationRates } from './mutations.mjs'

// In the classic DAG, the first side² IDs belong to the pixels. A hidden neuron
// keeps its birth ID across all descendants within this population.
// Hidden edges only go from older to younger IDs, even after crossover.
const evolutionSplits = new WeakMap()
const MAX_NODES = 24
const MAX_DEPTH = 5
export const POPULATION = 12
export const MIN_POPULATION = 4
export const MAX_POPULATION = 64
export const LAST_GENERATION = 1000

export function macText(cost) {
  const [unit, scale] = cost >= 1e9 ? ['G', 1e9] : cost >= 1e6 ? ['M', 1e6] : cost >= 1e3 ? ['k', 1e3] : ['', 1]
  return (cost / scale).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ' ' + unit + 'MAC'
}

function founder(inputs, outputs, random) {
  const direct = Float32Array.from({ length: inputs * outputs }, () => (random() - .5) * .55 || .01)
  return { direct, bias: new Float32Array(outputs), nodes: [] }
}

function copyNode(node) {
  return { id: node.id, bias: node.bias, inputs: new Map(node.inputs), out: node.out.slice() }
}

// A local crossover preserves the first parent's other detectors. Only the
// direct connections to one output recombine and mutate, without gradients.
function focusCross(a, b, output, random, rates, audit) {
  const direct = a.direct.slice(), bias = a.bias.slice()
  const strength = random() < 1 - rates.strongTargeted ? .25 : .65
  audit.rate = rates.targeted
  for (let k = output; k < direct.length; k += bias.length) {
    if (random() < .25) direct[k] = b.direct[k]
    if (!direct[k]) continue
    audit.eligible++
    if (random() < audit.rate) {
      const old = direct[k]
      direct[k] = Math.max(-4, Math.min(4, direct[k] + (random() + random() - 1) * strength))
      if (direct[k] !== old) audit.changed++
    }
  }
  bias[output] = Math.max(-4, Math.min(4, b.bias[output] + (random() + random() - 1) * .2))
  return { direct, bias, nodes: a.nodes.map(copyNode) }
}

function crossover(a, b, random) {
  const direct = a.direct.slice(), bias = a.bias.slice()
  // Exchange entire output detectors, then occasionally recombine individual links.
  const start = Math.floor(random() * bias.length)
  const span = 1 + Math.floor(random() * (bias.length - 1))
  for (let j = 0; j < bias.length; j++) {
    const donor = (j - start + bias.length) % bias.length < span
    if (donor) bias[j] = b.bias[j]
    for (let k = j; k < direct.length; k += bias.length) {
      if (donor !== (random() < .04)) direct[k] = b.direct[k]
    }
  }
  const other = new Map(b.nodes.map(n => [n.id, n]))
  const nodes = []
  for (const n of a.nodes) {
    const match = other.get(n.id)
    if (random() < (match ? .97 : .7)) {
      const child = copyNode(n)
      if (match) {
        other.delete(n.id)
        if (random() < .5) child.bias = match.bias
        for (const [source, weight] of match.inputs) {
          if (random() < .5) child.inputs.set(source, weight)
        }
        for (let i = 0; i < bias.length; i++) if (random() < .5) child.out[i] = match.out[i]
      }
      nodes.push(child)
    }
  }
  for (const n of other.values()) {
    if (nodes.length < MAX_NODES && random() < .31) nodes.push(copyNode(n))
  }
  nodes.sort((x, y) => x.id - y.id)
  return { direct, bias, nodes }
}

// Discard dangling branches after recombination or deletion. A node must
// have both a path from a pixel and a path to a class.
function tidy(g) {
  const inputs = g.direct.length / g.bias.length
  const depths = new Map()
  g.nodes = g.nodes.filter(n => {
    let depth = 1
    for (const source of n.inputs.keys()) {
      if (source < inputs) continue
      if (!depths.has(source) || depths.get(source) >= MAX_DEPTH) n.inputs.delete(source)
      else depth = Math.max(depth, depths.get(source) + 1)
    }
    if (!n.inputs.size) return false
    depths.set(n.id, depth)
    n.depth = depth
    return true
  })
  const live = new Set()
  for (let i = g.nodes.length - 1; i >= 0; i--) {
    const n = g.nodes[i]
    if (!live.has(n.id) && !n.out.some(Boolean)) continue
    live.add(n.id)
    for (const s of n.inputs.keys()) if (s >= inputs) live.add(s)
  }
  g.nodes = g.nodes.filter(n => live.has(n.id))
}

function mutate(g, id, random, rates, audit) {
  const pixels = g.direct.length / g.bias.length
  const pick = n => Math.floor(random() * n)
  const change = scale => (random() + random() - 1) * scale || .001
  const limit = w => Math.max(-4, Math.min(4, w))
  const outputs = g.bias.length
  const events = []
  if (g.nodes.length && random() < rates.removeNode) {
    const [removed] = g.nodes.splice(pick(g.nodes.length), 1)
    events.push('retrait de N' + removed.id)
  }
  tidy(g)
  if (g.nodes.length < MAX_NODES && random() < rates.addNode) {
    // Split an active output connection. ReLU initially relays a nonnegative
    // activation, then extra inputs and outputs give the new node a new role.
    const options = g.nodes.filter(n => n.depth < MAX_DEPTH && n.out.some(Boolean))
    const parent = options.length && random() < .55 ? options[pick(options.length)] : null
    const row = parent ? parent.out : g.direct
    let index = pick(row.length)
    for (let i = 0; i < row.length && !row[index]; i++) index = (index + 1) % row.length
    if (row[index]) {
      const source = parent ? parent.id : Math.floor(index / outputs)
      const inputs = new Map([[source, 1]])
      for (let i = 0; i < 6; i++) {
        const pixel = pick(pixels)
        if (pixel !== source) inputs.set(pixel, change(.7))
      }
      const out = new Float32Array(outputs)
      out[index % outputs] = row[index]
      row[index] = 0
      const extra = (index + 1 + pick(outputs - 1)) % outputs
      out[extra] = change(.38)
      g.nodes.push({ id, bias: change(.2), inputs, out })
      events.push('naissance de N' + id)
    }
  }
  if (random() < rates.toggleDirect) {
    const k = pick(g.direct.length)
    g.direct[k] = g.direct[k] ? 0 : change(.5)
    events.push(g.direct[k] ? 'lien rétabli' : 'lien direct coupé')
  }
  if (g.nodes.length && random() < rates.rewire) {
    const index = pick(g.nodes.length), node = g.nodes[index]
    const earlier = g.nodes.slice(0, index).filter(n => n.depth < MAX_DEPTH)
    const source = earlier.length && random() < .6 ? earlier[pick(earlier.length)].id : pick(pixels)
    if (node.inputs.has(source) && node.inputs.size > 1) node.inputs.delete(source)
    else node.inputs.set(source, change(.7))
  }
  // Mutate parameters without consulting gradients or pre-trained weights.
  const strength = random() < rates.strong ? .65 : .26
  const legacyRate = random() < .6 ? .014 : .075
  audit.rate = rates === FIXED_RATES ? legacyRate : rates.direct
  for (let i = 0; i < g.direct.length; i++) {
    if (!g.direct[i]) continue
    audit.eligible++
    if (random() < audit.rate) {
      const old = g.direct[i]
      g.direct[i] = limit(old + change(strength))
      if (g.direct[i] !== old) audit.changed++
    }
  }
  const j = pick(outputs)
  g.bias[j] = limit(g.bias[j] + change(.24))
  for (const n of g.nodes) {
    if (random() < rates.hiddenBias) n.bias = limit(n.bias + change(.22))
    for (const [source, w] of n.inputs) if (random() < rates.incoming) n.inputs.set(source, limit(w + change(.36)))
    for (let k = 0; k < outputs; k++) {
      if (n.out[k] && random() < rates.outgoing) n.out[k] = limit(n.out[k] + change(.36))
    }
  }
  tidy(g)
  return events
}

// One contiguous buffer per archived individual, including its sparse genes.
// Scoring and inspection both decode this exact snapshot.
function pack(g) {
  let size = g.direct.length + g.bias.length
  for (const node of g.nodes) size += 3 + node.inputs.size * 2 + node.out.length
  const genes = new Float32Array(size)
  genes.set(g.direct)
  genes.set(g.bias, g.direct.length)
  let k = g.direct.length + g.bias.length
  for (const n of g.nodes) {
    genes[k++] = n.id
    genes[k++] = n.bias
    genes[k++] = n.inputs.size
    for (const [source, w] of n.inputs) {
      genes[k++] = source
      genes[k++] = w
    }
    genes.set(n.out, k)
    k += n.out.length
  }
  return genes
}

export function genome(member, phase = 'after') {
  const { outputs } = member
  const birth = phase === 'birth' || (phase === 'inherited' && inheritsBirth(member.strategy))
  const genes = (birth && member.trained) ? member.birthGenes : member.genes
  if (member.spatial) return unpackSpatial({ genes, outputs, inputs: member.inputs })
  let k = member.inputs * outputs
  const direct = genes.subarray(0, k), bias = genes.subarray(k, k + outputs), nodes = []
  k += outputs
  while (k < genes.length) {
    const id = genes[k++], offset = genes[k++], count = genes[k++]
    const inputs = new Map()
    for (let i = 0; i < count; i++) {
      const source = genes[k++]
      inputs.set(source, genes[k++])
    }
    const out = genes.subarray(k, k + outputs)
    k += outputs
    nodes.push({ id, bias: offset, inputs, out })
  }
  const g = { direct, bias, nodes }
  tidy(g)
  return g
}

// Compile sparse hidden inputs once per individual, then reuse the same
// activation buffers across all fitness and validation images.
function classicKernel(g) {
  const outputs = g.bias.length
  const inputs = g.direct.length / outputs
  const x = new Float64Array(inputs + g.nodes.length)
  const positions = new Map(g.nodes.map((n, i) => [n.id, inputs + i]))
  const nodes = g.nodes.map(n => ({
    ...n, indices: Array.from(n.inputs.keys(), s => s < inputs ? s : positions.get(s)),
    weights: Array.from(n.inputs.values())
  }))
  const logits = (image, p) => {
    x.set(image)
    p.set(g.bias)
    for (let i = 0; i < inputs; i++) {
      if (!x[i]) continue
      for (let j = 0; j < outputs; j++) p[j] += x[i] * g.direct[i * outputs + j]
    }
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i]
      let value = n.bias
      for (let k = 0; k < n.indices.length; k++) value += x[n.indices[k]] * n.weights[k]
      x[inputs + i] = Math.max(0, value)
      if (value > 0) for (let j = 0; j < outputs; j++) p[j] += value * n.out[j]
    }
  }
  return { logits, x, positions, nodes }
}

function evaluator(g) {
  const outputs = g.bias.length, p = new Float64Array(outputs)
  const inputs = g.inputs ?? g.direct.length / outputs
  const kernel = g.cycles ? spatialKernel(g) : classicKernel(g)
  const run = (image, frames) => {
    if (image.length !== inputs) throw new RangeError('Image incompatible avec le réseau')
    kernel.logits(image, p, frames)
    let top = 0
    for (let i = 1; i < outputs; i++) if (p[i] > p[top]) top = i
    const max = p[top]
    let sum = 0
    for (let i = 0; i < outputs; i++) sum += (p[i] = Math.exp(p[i] - max))
    for (let i = 0; i < outputs; i++) p[i] /= sum
    return top
  }
  function score(dataset, predictions) {
    const matrix = new Uint16Array(outputs * outputs)
    const totals = new Uint16Array(outputs)
    let correct = 0, loss = 0
    for (let i = 0; i < dataset.images.length; i++) {
      const target = dataset.labels[i]
      const prediction = run(dataset.images[i])
      if (predictions) predictions[i] = prediction
      matrix[target * outputs + prediction]++
      totals[target]++
      if (prediction === target) correct++
      loss -= Math.log(Math.max(Number.MIN_VALUE, p[target]))
    }
    const recall = Array.from(totals, (n, i) => n ? matrix[i * (outputs + 1)] / n : 0)
    return { accuracy: correct / dataset.images.length, loss: loss / dataset.images.length, matrix, recall }
  }
  return { run, score, p, ...kernel }
}

export function spatialTrace(member, image, phase) {
  if (!member.spatial) throw new TypeError('La trace 3D nécessite un réseau spatial')
  const graph = genome(member, phase), frames = spatialFrames(graph)
  const { run, p, wiring } = evaluator(graph)
  const prediction = run(image, frames)
  return { graph, wiring, image, frames, prediction, probabilities: p }
}

export function assess(member, dataset, phase) {
  return evaluator(genome(member, phase)).score(dataset)
}

// Inspection only. Compare the same images in order, even when two opposite
// changes cancel each other in the aggregate accuracy or confusion matrix.
export function lessonChanges(member, validation) {
  const predictions = [[], []]
  const [before, after] = ['birth', 'after'].map((phase, i) =>
    evaluator(genome(member, phase)).score(validation, predictions[i]))
  const fixed = [], lost = [], changed = []
  predictions[0].forEach((from, i) => {
    const to = predictions[1][i], target = validation.labels[i]
    if (from === to) return
    const group = target === to ? fixed : target === from ? lost : changed
    group.push({ i, target, from, to })
  })
  return { before, after, fixed, lost, changed }
}

// Retrieve the actual inputs behind one cell without archiving a prediction
// vector for every member of every generation.
export function matchingInputs(member, dataset, target, prediction, phase) {
  const { run } = evaluator(genome(member, phase))
  return dataset.images.filter((image, i) => dataset.labels[i] === target && run(image) === prediction)
}

// On balanced exams the accuracy is also the average of all class recalls.
export function selectionScore(accuracy, weakest) {
  return (4 * accuracy + weakest) / 5
}

function selectionOrder(a, b) {
  // Use the same tie-breakers for selection and for a returning champion.
  return b.fitness - a.fitness || (b.spatial && a.macs - b.macs) || a.loss - b.loss
}

// Challenge the incumbent on the *current* rotating selection exam. A tie
// goes to the current champion. Neither validation nor old scores are read.
function defendTitle(holder, champion, exam) {
  const { accuracy, recall, loss } = assess(holder, exam)
  const fitness = selectionScore(accuracy, Math.min(...recall))
  const duel = { id: holder.id, accuracy, fitness, loss }
  if (holder.spatial) duel.macs = holder.macs
  duel.retained = selectionOrder(duel, champion) < 0
  if (!duel.retained) return { duel }
  // Keep the original buffers independent of the history's lazy getters.
  // Descendants use the birth weights in Baldwin and the final weights in
  // Lamarck. The frozen adult is never trained again during a rematch.
  const { id, inputs, outputs, connections, macs, spatial, strategy, rates, trained, genes, birthGenes } = holder
  const defender = { id, inputs, outputs, connections, macs, spatial, strategy, rates, trained, genes, birthGenes }
  return { duel, defender }
}

// Each pair has the same weight, regardless of fitness or population size.
// Count mismatches at homologous pixel → output positions in O(genes × N).
// A cut link is encoded as zero, so two absent links agree.
export function geneticDiversity(graphs) {
  const n = graphs.length, pairs = n * (n - 1) / 2
  const loci = graphs[0].direct?.length ?? 0
  const seen = new Map()
  let different = 0
  for (let k = 0; k < loci; k++) {
    seen.clear()
    for (let i = 0; i < n; i++) {
      const allele = graphs[i].direct[k]
      const same = seen.get(allele) ?? 0
      different += i - same
      seen.set(allele, same + 1)
    }
  }

  // Hidden neurons retain their birth IDs across generations. Compare sets
  // by Jaccard distance. Two networks with no hidden neurons agree here.
  const hidden = graphs.map(g => new Set(g.nodes.map(node => node.id)))
  let distance = 0
  for (let i = 1; i < n; i++) {
    for (let j = 0; j < i; j++) {
      if (!loci) {
        const pair = spatialDistance(graphs[i], graphs[j])
        different += pair.different / pair.total
      }
      let shared = 0
      for (const id of hidden[i]) if (hidden[j].has(id)) shared++
      const union = hidden[i].size + hidden[j].size - shared
      if (union) distance += (union - shared) / union
    }
  }
  return { weights: different / (pairs * (loci || 1)), neurons: distance / pairs }
}

// Convert the DAG into layout columns. Links can jump over any number of
// columns, so reverse-mode differentiation accumulates every outgoing path.
export function inspectGenome(member, image, target, phase) {
  const g = genome(member, phase)
  const { run, x, p, positions } = evaluator(g)
  run(image)
  const layers = [[...image]], ids = [[]], place = new Map()
  for (const n of g.nodes) {
    const col = layers[n.depth] ??= []
    const names = ids[n.depth] ??= []
    place.set(n.id, [n.depth, col.length])
    col.push(x[positions.get(n.id)])
    names.push(n.id)
  }
  const last = layers.length
  layers.push([...p])
  const links = Array.from({ length: last }, () => [])
  function add(from, dst, j, weight) {
    if (!weight) return
    const [l, i] = from < member.inputs ? [0, from] : place.get(from)
    links[l].push({ i, dst, j, weight })
  }
  for (let k = 0; k < g.direct.length; k++) add(Math.floor(k / p.length), last, k % p.length, g.direct[k])
  for (const n of g.nodes) {
    const [dst, j] = place.get(n.id)
    for (const [from, weight] of n.inputs) add(from, dst, j, weight)
    n.out.forEach((weight, k) => add(n.id, last, k, weight))
  }
  const gradients = layers.map(layer => layer.map(() => 0))
  gradients[last] = [...p]
  gradients[last][target] -= 1
  for (let l = last - 1; l >= 0; l--) {
    for (const edge of links[l]) {
      if (!l || layers[l][edge.i] > 0) gradients[l][edge.i] += edge.weight * gradients[edge.dst][edge.j]
    }
  }
  return { layers, gradients, links, ids }
}

export class Evolution {
  constructor(data, seed = 42, corrections = [], population = POPULATION, side = data.side ?? 8, learning = {}) {
    if (!Number.isInteger(population) || population < MIN_POPULATION || population > MAX_POPULATION) {
      throw new RangeError('Population attendue entre ' + MIN_POPULATION + ' et ' + MAX_POPULATION)
    }
    this.population = population
    this.plan = learningPlan(learning)
    this.spatial = isSpatialStrategy(this.plan.strategy)
    this.practiceCount = usesLesson(this.plan.strategy) ? this.plan.batch * this.plan.steps : 0
    if (!resolutions(data).includes(side)) throw new RangeError('Résolution non disponible pour ce jeu')
    this.side = side
    this.inputs = side ** 2
    this.seed = seed >>> 0
    this.state = this.seed
    this.random = () => {
      this.state = (Math.imul(this.state, 1664525) + 1013904223) >>> 0
      return this.state / 4294967296
    }
    this.classes = data.classes
    this.outputs = data.classes.length
    if (!evolutionSplits.has(data)) evolutionSplits.set(data, courseSplit(data))
    const split = evolutionSplits.get(data)
    this.nativeValidation = split.images
    this.validation = { images: split.images.map(image => reduceImage(image.slice(), side)), labels: split.labels.slice() }
    this.exams = new Exams(split.fit, this.seed, corrections, side)
    this.selection = { ...DEFAULT_SELECTION }
    this.history = []
    // Keep at most ~96 MiB of direct weights plus recent generations. At
    // full MNIST resolution 64 × 1001 dense genomes would exceed 1.8 GiB.
    const weights = this.spatial ? 1 + this.outputs + 24 * (11 + this.outputs) : this.inputs * this.outputs
    this.checkpoint = Math.ceil((this.practiceCount ? 8 : 4) * weights * population * (LAST_GENERATION + 1) / (96 * 1024 ** 2))
    this.advance()
  }

  learn(member, g, compiled, practice) {
    member.birthGenes = member.genes.slice()
    if (member.spatial) {
      teachSpatial(g, compiled, practice, this.plan)
      member.genes = packSpatial(g)
    } else {
      teachGenome(g, compiled, practice, this.plan)
      member.genes = pack(g)
    }
  }

  measure(member, g) {
    const compiled = evaluator(g), { score } = compiled
    if (member.trained) {
      const { accuracy, matrix, recall } = score(this.validation)
      member.before = { validation: accuracy, matrix, recall }
      this.learn(member, g, compiled, this.training.practice)
    }
    const fit = score(this.training)
    member.accuracy = fit.accuracy
    member.weakest = Math.min(...fit.recall)
    member.weakestClass = fit.recall.indexOf(member.weakest)
    member.fitness = selectionScore(member.accuracy, member.weakest)
    member.loss = fit.loss
    const check = score(this.validation)
    member.validation = check.accuracy
    member.recall = check.recall
    member.matrix = check.matrix
    member.hidden = g.nodes.length
    if (member.spatial) member.cycles = g.cycles
    else member.depth = Math.max(0, ...g.nodes.map(n => n.depth))
  }

  // Return one connected branch, resolving each fork by selection rank.
  lineage(index, rank) {
    const branch = [rank]
    branch[index] = rank
    for (let at = index; at > 0; at--) {
      const parents = this.history[at].members[branch[at]].parents
      branch[at - 1] = this.history[at - 1].members.findIndex(m => parents.includes(m.id))
    }
    return branch
  }

  generationOf(id) { return Math.floor((id - 1) / this.population) }

  parent(id) {
    return this.history[this.generationOf(id)].members.find(m => m.id === id)
  }

  planFor(generation) {
    return reproductionPlan(generation.members, this.selection, generation.defender?.id)
  }

  advance() {
    const previous = this.history.at(-1)
    if (previous?.index === LAST_GENERATION) return previous
    const generation = this.nextGeneration(previous)
    this.history.push(generation)
    const old = this.history[generation.index - 3]
    if (old && old.index % this.checkpoint) this.compact(old)
    return generation
  }

  // Replay the recorded genetic draws and any lifetime learning. The lesson
  // depends only on seed and index. No scores are recomputed during replay.
  compact(generation) {
    const index = generation.index
    for (const member of generation.members) {
      const slot = (member.id - 1) % this.population
      for (const key of member.trained ? ['genes', 'birthGenes'] : ['genes']) {
        Object.defineProperty(member, key, { get: () => this.recover(index)[slot][key] })
      }
    }
  }

  recover(index) {
    if (this.recovered?.index === index) return this.recovered.members
    const state = this.state
    try {
      const start = index - index % this.checkpoint
      let prior = this.history[start].members
      for (let i = start + 1; i <= index; i++) {
        const saved = this.history[i]
        this.state = saved.state
        const members = this.breed(i, prior, saved.reproduction, this.history[i - 1].defender)
        if (this.practiceCount) {
          const { practice } = this.exams.draw(i, this.practiceCount)
          for (const member of members) {
            if (!member.trained) continue
            const g = genome(member)
            this.learn(member, g, evaluator(g), practice)
          }
        }
        if (i === index) {
          this.recovered = { index, members }
          return members
        }
        prior = saved.members.map(m => {
          const parent = members[(m.id - 1) % this.population]
          parent.weakestClass = m.weakestClass
          return parent
        })
      }
    } finally { this.state = state }
  }

  // The comparison lab only needs the latest genomes. It uses the same
  // transition as the main timeline without archiving all the ancestors.
  nextGeneration(previous, budget = Infinity) {
    const index = previous ? previous.index + 1 : 0
    const reproduction = previous ? this.planFor(previous) : null
    const holder = reproduction?.memory ? previous.defender ?? previous.members[0] : null
    const state = this.state
    const members = this.breed(index, previous?.members, reproduction, previous?.defender)
    const graphs = members.map(m => genome(m))
    // Count theoretical multiply-accumulates including recurrent reuse,
    // copies and validation. Reject the entire generation
    // before scoring if it would exceed the common budget.
    let macs = 0, forward = 0, backward = 0, weights = 0
    graphs.forEach((g, i) => {
      if (members[i].spatial) {
        const cost = spatialCost(this.inputs, this.outputs, g.nodes.length, g.cycles)
        members[i].connections = cost.connections
        members[i].macs = cost.macs
        if (members[i].trained) {
          forward += cost.macs
          backward += cost.backward
          weights += cost.weights
        }
        macs += cost.macs
        return
      }
      let count = g.direct.reduce((s, w) => s + !!w, 0)
      for (const n of g.nodes) {
        const outgoing = n.out.reduce((s, w) => s + !!w, 0)
        count += n.inputs.size + outgoing
        if (members[i].trained) {
          backward += outgoing
          for (const source of n.inputs.keys()) if (source >= this.inputs) backward++
        }
      }
      members[i].connections = members[i].macs = count
      if (members[i].trained) {
        forward += count
        backward += count
        weights += count
      }
      macs += count
    })
    const costs = {
      evaluation: macs * (this.outputs * PER_CLASS + this.validation.images.length),
      ...lessonCost(this.plan, this.validation.images.length, forward, backward, weights)
    }
    if (holder || previous?.cumulative.duel != null) costs.duel = (holder?.macs ?? 0) * this.outputs * PER_CLASS
    const cost = Object.values(costs).reduce((a, b) => a + b, 0)
    const spent = (previous?.spent ?? 0) + cost
    if (spent > budget) {
      this.state = state
      return null
    }
    const cumulative = {}
    for (const key in costs) cumulative[key] = (previous?.cumulative[key] ?? 0) + costs[key]
    this.training = this.exams.draw(index, this.practiceCount)
    members.forEach((member, i) => this.measure(member, graphs[i]))
    members.sort((a, b) => selectionOrder(a, b) || a.id - b.id)
    const champion = members[0]
    const defense = holder ? defendTitle(holder, champion, this.training) : {}
    // Read-only historical landmark, never an input to the genetic draw.
    const record = previous && previous.record.validation >= champion.validation ? previous.record :
      { index, id: champion.id, validation: champion.validation }
    const mean = members.reduce((sum, m) => sum + m.validation, 0) / this.population
    const beforeMean = members.reduce((sum, m) => sum + (m.before ?? m).validation, 0) / this.population
    const diversity = geneticDiversity(inheritsBirth(this.plan.strategy) ? members.map(m => genome(m, 'inherited')) : graphs)
    return { index, members, mean, beforeMean, diversity, meanRates: populationRates(members),
      personal: this.training.personal, reproduction, state, ...defense, record,
      costs, cumulative, cost, spent }
  }

  breed(index, prior, reproduction, defender) {
    const spatial = this.spatial
    const parents = prior?.map(m => genome(m, 'inherited'))
    const learners = learnerSlots(this.plan, this.population, this.seed, index)
    const random = this.random, members = []
    const ratesFor = (id, first, second) => this.plan.mutation === 'evolving' ? inheritRates(this.seed, id, first, second, spatial) : null
    const birth = (id, graph, ancestors, events, profile, audit) => {
      const genes = spatial ? packSpatial(graph) : pack(graph)
      const member = { id, inputs: this.inputs, outputs: this.outputs, genes, parents: ancestors, events, spatial }
      if (profile) Object.assign(member, profile)
      if (audit) member[spatial ? 'spatialMutation' : 'directMutation'] = audit
      member.strategy = this.plan.strategy
      member.trained = learners.has(members.length)
      members.push(member)
      return member
    }
    // Reserve room for up to two copies. Place targeted crosses in pairs
    // (slots 2, 3, 6, 7 at the original size) and leave room for graph mutations.
    let remaining = Math.round(this.population / 3)
    let guest = reproduction?.guest ? defender : null
    for (let slot = 0; slot < this.population; slot++) {
      const id = index * this.population + slot + 1
      if (!prior) {
        const graph = spatial ? spatialFounder(this.outputs, random) : founder(this.inputs, this.outputs, random)
        birth(id, graph, [], [], ratesFor(id))
      } else if (slot < reproduction.copies.length) {
        // The genes survive intact. Everyone must sit the new exam.
        const rank = reproduction.copies[slot]
        birth(id, parents[rank], [prior[rank].id], [], ratesFor(id, prior[rank]))
      } else {
        const targeted = remaining && slot % 4 >= 2
        const [a, b] = drawParents(reproduction.weights, random, guest && !targeted)
        const other = b === null ? guest : prior[b]
        const second = b === null ? genome(other, 'inherited') : parents[b]
        if (b === null) guest = null
        const ids = [prior[a].id, other.id]
        // Recombine and mutate the rate genes first. The newborn's own
        // probabilities govern graph mutation, before any lifetime learning.
        const profile = ratesFor(id, prior[a], other)
        const rates = profile?.rates ?? FIXED_RATES
        const audit = spatial ? spatialAudit() : { eligible: 0, changed: 0 }
        if (targeted) {
          // Alternate the odd remaining slot between weak and random targets.
          const weakest = slot % 2 === 0 && (remaining > 1 || index % 2 === 1)
          remaining--
          const output = weakest ? prior[a].weakestClass : Math.floor(random() * this.outputs)
          const child = spatial ? spatialCross(parents[a], second, id, random, [], output, profile?.rates, audit) :
            focusCross(parents[a], second, output, random, rates, audit)
          const event = 'variation sur « ' + this.classes[output] + ' »' + (weakest ? ' (point faible)' : ' (tirage au sort)')
          const member = birth(id, child, ids, [event], profile, audit)
          member.focus = { output, weakest }
        } else if (spatial) {
          const events = []
          const child = spatialCross(parents[a], second, id, random, events, null, profile?.rates, audit)
          birth(id, child, ids, events, profile, audit)
        } else {
          const child = crossover(parents[a], second, random)
          const events = mutate(child, this.inputs + id, random, rates, audit)
          birth(id, child, ids, events, profile, audit)
        }
      }
    }
    return members
  }
}

// Compare active weights by stable neuron IDs, not by their current screen
// coordinates. A shared weight cannot be attributed to just one parent.
export function classifyInheritance(graph, parents) {
  const sources = parents.map(member => {
    const g = genome(member, 'inherited')
    const hidden = new Map(g.nodes.map(n => [n.id, n]))
    return (from, node, output) => {
      if (node != null) return hidden.get(node)?.inputs.get(from)
      if (from >= member.inputs) return hidden.get(from)?.out[output]
      return g.direct[from * member.outputs + output]
    }
  })
  const counts = { first: 0, second: 0, common: 0, changed: 0, initial: 0 }
  graph.links.forEach((edges, l) => {
    for (const edge of edges) {
      const from = l ? graph.ids[l][edge.i] : edge.i
      const node = graph.ids[edge.dst]?.[edge.j]
      const a = sources[0]?.(from, node, edge.j) === edge.weight
      const b = sources[1]?.(from, node, edge.j) === edge.weight
      edge.origin = !sources.length ? 'initial' : a && b ? 'common' : a ? 'first' : b ? 'second' : 'changed'
      counts[edge.origin]++
    }
  })
  return counts
}
