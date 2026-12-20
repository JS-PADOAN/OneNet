// The original policy is a frozen control. Its direct rate is the expectation
// of one 60/40 draw per ordinary child, not a second mutation probability.
export const MUTATION_MODES = Object.freeze({ fixed: 'Fixes', evolving: 'Héréditaires' })
export const FIXED_RATES = Object.freeze({
  direct: .0384, targeted: .20, incoming: .10, outgoing: .13, hiddenBias: .15,
  addNode: .58, removeNode: .22, toggleDirect: .43, rewire: .66,
  strong: .15, strongTargeted: .50
})
export const RATE_KEYS = Object.keys(FIXED_RATES)
export const SPATIAL_RATES = Object.freeze({
  move: .70, rewire: .35, addNode: .32, removeNode: .30, cycles: .25,
  threshold: .10, memory: .10, plasticity: .10, lateral: .08, outgoing: .055, targeted: .30
})
export const SPATIAL_RATE_KEYS = Object.keys(SPATIAL_RATES)
export const RATE_MUTATION = .20

// Perturb odds, not a fixed number of percentage points, so that a small
// probability can adapt gradually. Keep exploration possible in both directions.
export function varyRate(p, draw) {
  const odds = p / (1 - p) * 2 ** (2 * draw - 1)
  return Math.min(.95, Math.max(.0005, odds / (1 + odds)))
}

// The heritable genome has two parts: the packed neural graph and these
// immutable genetic parameters. A separate stream leaves G0 weights, exam
// draws and optimizer batches identical to those of the control population.
export function inheritRates(seed, id, first, second, spatial = first?.spatial ?? false) {
  if (first && !second) return { rates: first.rates, secondParentMask: 0 }
  let state = seed ^ Math.imul(id, 0x94d049bb) ^ 0x6a09e667
  const draw = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
  const rates = {}
  let secondParentMask = 0
  const defaults = spatial ? SPATIAL_RATES : FIXED_RATES
  const keys = spatial ? SPATIAL_RATE_KEYS : RATE_KEYS
  keys.forEach((key, i) => {
    if (!first) {
      rates[key] = varyRate(defaults[key], draw())
      return
    }
    const donor = draw() < .5 ? first : second
    if (donor === second) secondParentMask |= 1 << i
    const inherited = donor.rates[key]
    rates[key] = draw() < RATE_MUTATION ? varyRate(inherited, draw()) : inherited
  })
  return { rates: Object.freeze(rates), secondParentMask }
}

export function populationRates(members) {
  const { spatial } = members[0]
  if (!members[0].rates) return spatial ? SPATIAL_RATES : FIXED_RATES
  const rates = {}
  for (const key of spatial ? SPATIAL_RATE_KEYS : RATE_KEYS) {
    rates[key] = members.reduce((sum, m) => sum + m.rates[key], 0) / members.length
  }
  return rates
}
