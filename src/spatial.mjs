import { SPATIAL_RATES, SPATIAL_RATE_KEYS } from './mutations.mjs'

// A spatial chromosome stores positions and a wiring rule. Rebuilding the
// neighbourhood after decoding makes movement change the actual computation.
const INITIAL_CELLS = 16
const INITIAL_CYCLES = 4
const PEERS = 3

export function spatialCost(inputs, outputs, cells = INITIAL_CELLS, cycles = INITIAL_CYCLES) {
  // Pool the image once. Each subsequent update has three incoming weights,
  // one local adjustment to the memory coefficient and one memory feedback.
  const feed = 2 * inputs + cells * outputs
  const recurrent = cells * (cycles - 1) * (PEERS + 2)
  return {
    connections: feed + cells * (PEERS + 1),
    macs: feed + recurrent,
    // Both the weight gradient and feedback to the source state. The
    // pixel receptors are fixed. The memory term costs four MACs in reverse.
    backward: 2 * (cells * outputs + recurrent),
    weights: cells * (outputs + PEERS + 2)
  }
}

const bounded = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v))

function spatialCell(id, outputs, random) {
  // Stratify the initial receptive fields across the image. x is depth.
  const cell = id - 1
  const offset = axis => (axis + .2 + random() * .6) / 4
  return {
    id, x: random(),
    y: id <= INITIAL_CELLS ? offset(Math.floor(cell / 4)) : random(),
    z: id <= INITIAL_CELLS ? offset(cell % 4) : random(),
    threshold: random() * .09, memory: .1 + random() * .3, plasticity: random() * .2 - .1,
    reach: random() < .75 ? 2 : 3 + Math.floor(random() * 12),
    lateral: Float32Array.from({ length: PEERS }, () => (random() - .5) * .65),
    out: Float32Array.from({ length: outputs }, () => (random() - .5) * 1.1)
  }
}

export function spatialFounder(outputs, random) {
  return {
    cycles: INITIAL_CYCLES, bias: new Float32Array(outputs),
    nodes: Array.from({ length: INITIAL_CELLS }, (_, i) => spatialCell(i + 1, outputs, random))
  }
}

const spatialRateIndex = Object.fromEntries(SPATIAL_RATE_KEYS.map((key, i) => [key, i]))

export function spatialAudit() {
  return { eligible: new Uint16Array(SPATIAL_RATE_KEYS.length), triggered: new Uint16Array(SPATIAL_RATE_KEYS.length) }
}

export function spatialCross(a, b, birthId, random, events, focus, rates = SPATIAL_RATES, audit) {
  // Count successful draws, even at a parameter bound. Recombination draws
  // are separate and unchanged, as is the control's random number sequence.
  const mutate = key => {
    const hit = random() < rates[key]
    if (audit) {
      const i = spatialRateIndex[key]
      audit.eligible[i]++
      if (hit) audit.triggered[i]++
    }
    return hit
  }
  const change = (v, scale) => bounded(v + (random() + random() - 1) * scale, -4, 4)
  const pick = n => Math.floor(random() * n)
  const bias = a.bias.slice(), outputs = bias.length
  const peers = new Map(b.nodes.map(n => [n.id, n]))
  const nodes = a.nodes.map(n => {
    const peer = peers.get(n.id)
    peers.delete(n.id)
    const source = focus == null && peer && random() < .35 ? peer : n
    return { ...source, out: n.out.slice(), lateral: source.lateral.slice() }
  })
  // Take an entire class detector from the other parent where IDs match.
  const label = focus ?? pick(outputs)
  const donor = new Map(b.nodes.map(n => [n.id, n.out[label]]))
  for (const n of nodes) {
    if (donor.has(n.id) && random() < .7) n.out[label] = donor.get(n.id)
    if (mutate('targeted')) n.out[label] = change(n.out[label], .65)
  }
  bias[label] = change(b.bias[label], .18)
  if (focus != null) return { nodes, bias, cycles: a.cycles }

  for (const n of peers.values()) {
    if (nodes.length < 24 && random() < .25) nodes.push({ ...n, out: n.out.slice(), lateral: n.lateral.slice() })
  }
  if (nodes.length > 8 && mutate('removeNode')) {
    const [removed] = nodes.splice(pick(nodes.length), 1)
    events.push('retrait de N' + removed.id)
  }
  if (nodes.length < 24 && mutate('addNode')) {
    const id = INITIAL_CELLS + birthId
    nodes.push(spatialCell(id, outputs, random))
    events.push('naissance de N' + id)
  }
  nodes.sort((l, r) => l.id - r.id)
  if (mutate('move')) {
    const n = nodes[pick(nodes.length)]
    for (const axis of ['x', 'y', 'z']) n[axis] = bounded(change(n[axis], .2))
    events.push('déplacement de N' + n.id)
  }
  if (mutate('rewire')) {
    const n = nodes[pick(nodes.length)]
    const old = Math.min(n.reach, nodes.length - 2)
    n.reach = 2 + (old - 2 + 1 + pick(nodes.length - 4)) % (nodes.length - 3)
    events.push('nouveau voisin de N' + n.id)
  }
  for (const n of nodes) {
    if (mutate('threshold')) n.threshold = bounded(change(n.threshold, .1), 0, .6)
    if (mutate('memory')) n.memory = bounded(change(n.memory, .15), 0, .8)
    if (mutate('plasticity')) n.plasticity = bounded(change(n.plasticity, .1), -.2, .2)
    for (let k = 0; k < PEERS; k++) if (mutate('lateral')) n.lateral[k] = change(n.lateral[k], .25)
    for (let j = 0; j < outputs; j++) if (mutate('outgoing')) n.out[j] = change(n.out[j], .45)
  }
  let cycles = random() < .5 ? a.cycles : b.cycles
  if (mutate('cycles')) cycles = bounded(cycles + (random() < .5 ? -1 : 1), 2, 8)
  if (cycles !== a.cycles) events.push(cycles + ' cycles')
  return { nodes, bias, cycles }
}

export function packSpatial({ nodes, bias, cycles }) {
  const genes = new Float32Array(1 + bias.length + nodes.length * (8 + PEERS + bias.length))
  genes[0] = cycles
  genes.set(bias, 1)
  let k = 1 + bias.length
  for (const n of nodes) {
    genes.set([n.id, n.x, n.y, n.z, n.threshold, n.memory, n.plasticity, n.reach], k)
    k += 8
    genes.set(n.lateral, k)
    k += PEERS
    genes.set(n.out, k)
    k += bias.length
  }
  return genes
}

export function unpackSpatial({ genes, outputs, inputs }) {
  const nodes = [], bias = genes.subarray(1, outputs + 1)
  let k = outputs + 1
  while (k < genes.length) {
    const id = genes[k++], x = genes[k++], y = genes[k++], z = genes[k++]
    const threshold = genes[k++], memory = genes[k++], plasticity = genes[k++], reach = genes[k++]
    const lateral = genes.subarray(k, k + PEERS)
    k += PEERS
    const out = genes.subarray(k, k + outputs)
    k += outputs
    nodes.push({ id, x, y, z, threshold, memory, plasticity, reach, lateral, out })
  }
  return { nodes, bias, cycles: genes[0], inputs }
}

// Compare the output weights over the union of each pair's birth IDs.
// A neuron present on just one side contributes one mismatch per class.
export function spatialDistance(a, b) {
  const byId = new Map(a.nodes.map(n => [n.id, n.out]))
  let different = 0, total = byId.size * a.bias.length
  for (const n of b.nodes) {
    const weights = byId.get(n.id)
    if (!weights) {
      different += n.out.length
      total += n.out.length
    } else {
      byId.delete(n.id)
      for (let i = 0; i < weights.length; i++) different += weights[i] !== n.out[i]
    }
  }
  return { different: different + byId.size * a.bias.length, total }
}

export function spatialWiring({ nodes, inputs }) {
  const side = Math.sqrt(inputs)
  const pixelTargets = new Uint8Array(2 * inputs), pixelWeights = new Float64Array(2 * inputs)
  const sums = new Float64Array(nodes.length)
  // Two local receptors per pixel. Depth is compressed at the sensor so
  // even a neuron near the back of the volume can receive a local patch.
  for (let k = 0; k < inputs; k++) {
    const y = (Math.floor(k / side) + .5) / side, z = (k % side + .5) / side
    let best = Infinity, next = Infinity, first, second
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i]
      const d = (y - n.y) ** 2 + (z - n.z) ** 2 + (.16 * n.x) ** 2
      if (d < best) {
        next = best
        second = first
        best = d
        first = i
      } else if (d < next) {
        next = d
        second = i
      }
    }
    pixelTargets[2 * k] = first
    pixelTargets[2 * k + 1] = second
    sums[first] += pixelWeights[2 * k] = 1 / (.02 + best)
    sums[second] += pixelWeights[2 * k + 1] = 1 / (.02 + next)
  }
  for (let k = 0; k < pixelWeights.length; k++) pixelWeights[k] /= sums[pixelTargets[k]]

  const sources = new Uint8Array(PEERS * nodes.length), weights = new Float64Array(sources.length)
  const denominators = new Float64Array(sources.length)
  nodes.forEach((n, i) => {
    const other = nodes.map((m, j) => ({ j, d: Math.hypot(n.x - m.x, n.y - m.y, n.z - m.z) }))
      .filter(p => p.j !== i).sort((a, b) => a.d - b.d)
    // Two nearest neighbours and a third whose distance rank evolves.
    for (let k = 0; k < PEERS; k++) {
      const peer = other[k < 2 ? k : Math.min(n.reach, other.length - 1)]
      sources[i * PEERS + k] = peer.j
      denominators[i * PEERS + k] = 1 + peer.d
      weights[i * PEERS + k] = n.lateral[k] / denominators[i * PEERS + k]
    }
  })
  return { pixelTargets, pixelWeights, sources, weights, denominators }
}

// The display, practice and exams call this same kernel. During practice we
// reuse the trajectory buffers. Exams only need the two synchronous states.
export function spatialKernel(graph) {
  const { nodes, cycles, inputs, bias } = graph
  const wiring = spatialWiring(graph)
  const { pixelTargets, pixelWeights, sources, weights } = wiring
  const drive = new Float64Array(nodes.length)
  let current = new Float64Array(nodes.length), next = current.slice()
  function logits(image, p, frames) {
    drive.fill(0)
    for (let k = 0; k < inputs; k++) {
      if (!image[k]) continue
      drive[pixelTargets[2 * k]] += image[k] * pixelWeights[2 * k]
      drive[pixelTargets[2 * k + 1]] += image[k] * pixelWeights[2 * k + 1]
    }
    for (let i = 0; i < nodes.length; i++) {
      drive[i] -= nodes[i].threshold
      current[i] = bounded(drive[i])
    }
    if (frames) frames[0].set(current)
    for (let t = 1; t < cycles; t++) {
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i]
        const memory = n.memory + n.plasticity * current[i]
        let value = drive[i] + memory * current[i]
        for (let k = i * PEERS; k < (i + 1) * PEERS; k++) value += current[sources[k]] * weights[k]
        next[i] = bounded(value)
      }
      const swap = current
      current = next
      next = swap
      if (frames) frames[t].set(current)
    }
    p.set(bias)
    for (let i = 0; i < nodes.length; i++) {
      for (let j = 0; j < p.length; j++) p[j] += current[i] * nodes[i].out[j]
    }
  }
  return { wiring, logits }
}

export function spatialFrames(graph) {
  return Array.from({ length: graph.cycles }, () => new Float64Array(graph.nodes.length))
}
