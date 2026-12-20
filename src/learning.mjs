import { MUTATION_MODES } from './mutations.mjs'

// Learning is local to one lifetime. The optimizer itself is never inherited.
export const STRATEGIES = Object.freeze({ darwin: 'Darwin', lamarck: 'Lamarck', baldwin: 'Baldwin', spatial: 'Darwin 3D' })
export const usesLesson = strategy => strategy === 'lamarck' || strategy === 'baldwin'
export const DEFAULT_LESSON = Object.freeze({ steps: 4, batch: 32, rate: .1, optimizer: 'sgd', share: 100 })

export function learningPlan(options = {}) {
  const plan = { strategy: 'darwin', mutation: 'fixed', ...DEFAULT_LESSON, ...options }
  if (!Object.hasOwn(MUTATION_MODES, plan.mutation)) throw new RangeError('Mode de mutation inconnu')
  if (plan.strategy === 'spatial' && plan.mutation !== 'fixed') {
    throw new RangeError('Les probabilités de mutation héréditaires concernent les réseaux classiques')
  }
  const { strategy, steps, batch, rate, optimizer, share } = plan
  const within = (value, max) => Number.isInteger(value) && value >= 1 && value <= max
  if (!Object.hasOwn(STRATEGIES, strategy) || !within(steps, 32) || !within(batch, 128) ||
      !Number.isFinite(rate) || rate < .0001 || rate > 1 || !['sgd', 'adam'].includes(optimizer) ||
      !within(share, 100)) throw new RangeError('Paramètres d’apprentissage invalides')
  return Object.freeze(plan)
}

export function learnerCount(plan, size) {
  return !usesLesson(plan.strategy) ? 0 : Math.max(1, Math.round(size * plan.share / 100))
}

// Independent stream, so enabling learning never changes the founders or
// favors copies by systematically taking the first slots in the population.
export function learnerSlots(plan, size, seed, index) {
  const count = learnerCount(plan, size)
  const slots = Array.from({ length: size }, (_, i) => i)
  let state = seed ^ Math.imul(index + 1, 0x85ebca6b)
  for (let i = 0; i < count && count < size; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    const j = i + Math.floor(state / 4294967296 * (size - i))
    ;[slots[i], slots[j]] = [slots[j], slots[i]]
  }
  return new Set(slots.slice(0, count))
}

// MACs on present links. The backward pass accumulates one weight gradient
// per link and one adjoint per link FROM a hidden node (pixels are constants).
// Count one update for SGD, two moment updates plus a weight update for Adam.
export function lessonCost(plan, links, fromHidden, validationSize) {
  const examples = plan.steps * plan.batch
  return {
    baseline: links * validationSize,
    forward: links * examples,
    backward: (links + fromHidden) * examples,
    update: links * plan.steps * (plan.optimizer === 'adam' ? 3 : 1)
  }
}

// Mini-batch cross entropy on the real evolving DAG, including direct links,
// skip connections and hidden-to-hidden edges. Updates never grow a cut link.
export function teachGenome(g, compiled, practice, plan) {
  const { nodes, x, p, run } = compiled
  const outputs = p.length, inputs = g.direct.length / outputs
  const adam = plan.optimizer === 'adam'
  const parameters = []
  function gradients(values, masked = false) {
    const grad = new Float64Array(values.length)
    const first = adam && new Float64Array(values.length)
    const second = adam && new Float64Array(values.length)
    parameters.push({ values, grad, masked, first, second })
    return grad
  }
  const direct = gradients(g.direct, true), bias = gradients(g.bias)
  const hidden = Float32Array.from(nodes, n => n.bias)
  const offsets = gradients(hidden), delta = new Float64Array(nodes.length)
  const incoming = nodes.map(n => gradients(n.weights))
  const outgoing = nodes.map(n => gradients(n.out, true))
  for (let step = 1; step <= plan.steps; step++) {
    for (let k = (step - 1) * plan.batch; k < step * plan.batch; k++) {
      run(practice.images[k])
      p[practice.labels[k]] -= 1
      for (let j = 0; j < outputs; j++) bias[j] += p[j]
      for (let i = 0; i < inputs; i++) {
        if (!x[i]) continue
        for (let j = 0; j < outputs; j++) {
          const key = i * outputs + j
          if (g.direct[key]) direct[key] += x[i] * p[j]
        }
      }
      delta.fill(0)
      for (let i = nodes.length - 1; i >= 0; i--) {
        const node = nodes[i], value = x[inputs + i]
        if (value <= 0) continue
        let d = delta[i]
        for (let j = 0; j < outputs; j++) {
          if (!node.out[j]) continue
          outgoing[i][j] += value * p[j]
          d += node.out[j] * p[j]
        }
        offsets[i] += d
        for (let h = 0; h < node.indices.length; h++) {
          const from = node.indices[h]
          incoming[i][h] += x[from] * d
          if (from >= inputs) delta[from - inputs] += node.weights[h] * d
        }
      }
    }
    const a = 1 - .9 ** step, b = 1 - .999 ** step
    for (const { values, grad, masked, first, second } of parameters) {
      for (let i = 0; i < values.length; i++) {
        if (masked && !values[i]) continue
        let d = grad[i] / plan.batch
        if (adam) {
          first[i] += .1 * (d - first[i])
          second[i] += .001 * (d * d - second[i])
          d = (first[i] / a) / (Math.sqrt(second[i] / b) + 1e-8)
        }
        const updated = Math.fround(Math.max(-4, Math.min(4, values[i] - plan.rate * d)))
        // Zero in a sparse output row denotes absence, not a trainable zero.
        values[i] = masked && !updated ? 1e-12 : updated
      }
      grad.fill(0)
    }
    nodes.forEach((n, i) => { n.bias = hidden[i] })
  }
  nodes.forEach((n, i) => {
    const target = g.nodes[i]
    target.bias = n.bias
    let j = 0
    for (const source of target.inputs.keys()) target.inputs.set(source, n.weights[j++])
  })
}
