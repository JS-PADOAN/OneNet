import { lessonOptimizer } from './learning.mjs'
import { spatialFrames } from './spatial.mjs'

// Backpropagation through the actual synchronous dynamics. Geometry, the
// pixel receptors, the neighbourhood and the cycle count stay fixed during
// a lifetime. All cycles share a single set of trainable parameters.
export function teachSpatial(graph, compiled, practice, plan) {
  const { nodes, cycles } = graph
  const { run, p, wiring } = compiled
  const { weights, sources, denominators } = wiring
  const { gradients, update } = lessonOptimizer(plan)
  const frames = spatialFrames(graph)
  const bias = gradients(graph.bias)
  const out = nodes.map(n => gradients(n.out))
  const lateral = nodes.map(n => gradients(n.lateral))
  const threshold = Float32Array.from(nodes, n => n.threshold)
  const memory = Float32Array.from(nodes, n => n.memory)
  const plasticity = Float32Array.from(nodes, n => n.plasticity)
  const dThreshold = gradients(threshold, false, 0, .6)
  const dMemory = gradients(memory, false, 0, .8)
  const dPlasticity = gradients(plasticity, false, -.2, .2)
  let delta = new Float64Array(nodes.length), previous = delta.slice()
  for (let step = 1; step <= plan.steps; step++) {
    for (let k = (step - 1) * plan.batch; k < step * plan.batch; k++) {
      run(practice.images[k], frames)
      p[practice.labels[k]] -= 1
      for (let j = 0; j < p.length; j++) bias[j] += p[j]
      const last = frames[cycles - 1]
      for (let i = 0; i < nodes.length; i++) {
        let d = 0
        for (let j = 0; j < p.length; j++) {
          out[i][j] += last[i] * p[j]
          d += nodes[i].out[j] * p[j]
        }
        delta[i] = d
      }
      for (let t = cycles - 1; t >= 0; t--) {
        const state = frames[t], prior = frames[t - 1]
        previous.fill(0)
        for (let i = 0; i < nodes.length; i++) {
          // Choose a zero derivative at both clipping boundaries.
          if (state[i] <= 0 || state[i] >= 1) continue
          const d = delta[i]
          dThreshold[i] -= d
          if (!t) continue
          // For m*v + p*v², the state derivative is m + 2*p*v.
          const v = prior[i], u = d * v
          dMemory[i] += u
          dPlasticity[i] += u * v
          previous[i] += memory[i] * d + plasticity[i] * (u + u)
          const row = lateral[i]
          for (let j = 0; j < row.length; j++) {
            const edge = i * row.length + j, from = sources[edge]
            row[j] += prior[from] * d
            previous[from] += weights[edge] * d
          }
        }
        const swap = delta
        delta = previous
        previous = swap
      }
    }
    // Convert gradients of effective links to gradients of the encoded
    // weights once per batch. Distance is constant for all the examples.
    lateral.forEach((row, i) => {
      for (let j = 0; j < row.length; j++) row[j] /= denominators[i * row.length + j]
    })
    update(step)
    nodes.forEach((n, i) => {
      n.threshold = threshold[i]
      n.memory = memory[i]
      n.plasticity = plasticity[i]
      for (let j = 0; j < n.lateral.length; j++) {
        const edge = i * n.lateral.length + j
        weights[edge] = n.lateral[j] / denominators[edge]
      }
    })
  }
}
