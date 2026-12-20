import { Evolution, LAST_GENERATION, MIN_POPULATION, MAX_POPULATION } from './evolution.mjs'

function trialSnapshot(generation) {
  const { validation, recall } = generation.members[0]
  return { validation, recall, ...generation.diversity }
}

function trialMean(samples) {
  if (samples.length === 1) return samples[0]
  const mean = read => samples.reduce((sum, s) => sum + read(s), 0) / samples.length
  return {
    validation: mean(s => s.validation),
    recall: samples[0].recall.map((_, i) => mean(s => s.recall[i])),
    weights: mean(s => s.weights),
    neurons: mean(s => s.neurons)
  }
}

// Two independent populations per seed. The exam stream depends only on
// dataset, corrections, seed and generation, never on a genetic draw.
export class PopulationTrial {
  constructor(data, { sizes, seed, repeats, limit }, selection, corrections) {
    if (sizes.length !== 2 || sizes[0] === sizes[1] ||
        sizes.some(n => !Number.isInteger(n) || n < MIN_POPULATION || n > MAX_POPULATION)) {
      throw new RangeError('Deux effectifs différents sont nécessaires')
    }
    if (!Number.isInteger(limit) || limit < 1 || limit > LAST_GENERATION ||
        ![1, 3, 5].includes(repeats) || seed !== (seed >>> 0)) throw new RangeError('Essai hors limites')
    this.data = data
    this.sizes = sizes.slice()
    this.limit = limit
    this.seeds = Array.from({ length: repeats }, (_, i) => (seed + i) >>> 0)
    this.selection = { ...selection }
    this.corrections = corrections.slice()
    this.history = []
    this.runs = []
    this.cursor = 0

    // Whole generations only. At each multiple of the LCM, both populations
    // have evaluated exactly the same number of networks, including founders.
    const gcd = (a, b) => b ? gcd(b, a % b) : a
    this.batch = sizes[0] * sizes[1] / gcd(...sizes)
  }

  get done() { return this.history.length > this.limit }

  // At most one population per step so the browser can pause between draws.
  // Publish a generation only once every seed and both sizes have reached it.
  step() {
    if (this.done) return
    const slot = this.cursor++, side = slot % 2, seedIndex = Math.floor(slot / 2)
    if (!this.runs[slot]) {
      const run = new Evolution(this.data, this.seeds[seedIndex], this.corrections, this.sizes[side])
      run.selection = this.selection
      this.runs[slot] = { run, last: run.history[0] }
    } else {
      const state = this.runs[slot]
      state.last = state.run.nextGeneration(state.last)
    }
    if (this.cursor < this.seeds.length * 2) return
    const samples = this.seeds.map((_, i) => this.sizes.map((_, j) => trialSnapshot(this.runs[2 * i + j].last)))
    const average = this.sizes.map((_, j) => trialMean(samples.map(pair => pair[j])))
    this.history.push([average, ...samples])
    this.cursor = 0
    if (this.done) this.runs = []
  }

  // Each position gives the two generation indices that can be compared.
  positions(equalBudget) {
    const n = this.history.length
    if (!equalBudget) return Array.from({ length: n }, (_, i) => [i, i])
    const count = Math.floor(n * Math.min(...this.sizes) / this.batch)
    return Array.from({ length: count }, (_, i) => this.sizes.map(size => (i + 1) * this.batch / size - 1))
  }
}
