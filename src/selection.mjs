// Rank as a fraction of population size. Halving every twelfth preserves
// the original 12-member draw and keeps even the last rank reachable with
// a 32-bit random draw at larger sizes. Ties share their occupied ranks.
function rankWeights(members, key) {
  const order = members.map((_, i) => i).sort((a, b) => key(members[a]) - key(members[b]))
  const weights = []
  for (let start = 0; start < order.length;) {
    let end = start, sum = 0
    do {
      sum += 2 ** (-12 * end / order.length)
      end++
    } while (end < order.length && key(members[order[end]]) === key(members[order[start]]))
    for (let i = start; i < end; i++) weights[order[i]] = sum / (end - start)
    start = end
  }
  const total = weights.reduce((s, w) => s + w, 0)
  return weights.map(w => w / total)
}

export const DEFAULT_SELECTION = Object.freeze({ uniform: 20, preserve: true, memory: false })

// Members are in selection order. A copy takes a slot in the next population
// but never reserves either parent position in a crossover.
export function reproductionPlan(members, { uniform = DEFAULT_SELECTION.uniform, preserve = DEFAULT_SELECTION.preserve,
  memory = DEFAULT_SELECTION.memory } = {}, defenderId) {
  if (!Number.isFinite(uniform) || uniform < 0 || uniform > 100) throw new RangeError('Part uniforme hors limites')
  const n = members.length
  const score = rankWeights(members, m => -m.fitness)
  const loss = rankWeights(members, m => m.loss)
  const bestLoss = loss.indexOf(Math.max(...loss))
  const copies = preserve ? (bestLoss === 0 ? [0] : [0, bestLoss]) : []
  const crosses = n - copies.length
  const guest = memory ? defenderId : undefined
  const u = uniform / 100
  const weights = score.map((w, i) => u / n + (1 - u) * (w + loss[i]) / 2)

  // P(A=i or B=i) = p_i + sum_{j!=i} p_j p_i / (1 - p_j).
  // Across independent crosses, take the complement of never being picked.
  const chances = weights.map((p, i) => {
    const pair = weights.reduce((sum, q, j) => i === j ? sum : sum + q * p / (1 - q), p)
    // A previous champion takes the second slot in just one cross. Only
    // the first slot of that cross is available to today's candidates.
    return guest ? 1 - (1 - pair) ** (crosses - 1) * (1 - p) : 1 - (1 - pair) ** crosses
  })
  return { uniform, preserve, memory, guest, copies, crosses, weights, chances }
}

// Weighted sampling without replacement inside each pair, with replacement
// between pairs. The guest is already known, so only draw its partner.
export function drawParents(weights, random, withGuest = false) {
  function draw(exclude) {
    let position = random() * (exclude == null ? 1 : 1 - weights[exclude])
    let last
    for (let i = 0; i < weights.length; i++) {
      if (i === exclude) continue
      last = i
      position -= weights[i]
      if (position < 0) return i
    }
    return last // rounding at the upper boundary
  }
  const first = draw()
  return [first, withGuest ? null : draw(first)]
}
