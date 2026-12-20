import { spatialCost } from './spatial.mjs'
import { Evolution, LAST_GENERATION, MIN_POPULATION, MAX_POPULATION } from './evolution.mjs'
import { resolutions } from './images.mjs'
import { PER_CLASS } from './exams.mjs'
import { learnerCount, learningPlan, lessonCost, isSpatialStrategy } from './learning.mjs'

function trialSnapshot(generation, elapsed) {
  const champion = generation.members[0]
  const { validation, recall, connections } = champion
  const { index, spent, cumulative, beforeMean, mean, meanRates } = generation
  const before = champion.before ?? champion
  const profile = elapsed == null ? {} : { elapsed, macs: champion.macs, bytes: champion.genes.byteLength }
  return { validation, recall, connections, index, spent, cumulative, beforeMean, mean, meanRates, ...profile,
    beforeValidation: before.validation, beforeRecall: before.recall, ...generation.diversity }
}

function trialMean(samples) {
  if (samples.length === 1) return samples[0]
  const mean = read => samples.reduce((sum, s) => sum + read(s), 0) / samples.length
  return {
    ...(samples[0].elapsed == null ? {} : {
      elapsed: mean(s => s.elapsed), macs: mean(s => s.macs), bytes: mean(s => s.bytes)
    }),
    validation: mean(s => s.validation),
    beforeValidation: mean(s => s.beforeValidation),
    beforeRecall: samples[0].beforeRecall.map((_, i) => mean(s => s.beforeRecall[i])),
    beforeMean: mean(s => s.beforeMean), mean: mean(s => s.mean),
    meanRates: samples.every(s => s.meanRates === samples[0].meanRates) ? samples[0].meanRates :
      Object.fromEntries(Object.keys(samples[0].meanRates).map(key => [key, mean(s => s.meanRates[key])])),
    cumulative: Object.fromEntries([...new Set(samples.flatMap(s => Object.keys(s.cumulative)))]
      .map(key => [key, mean(s => s.cumulative[key] ?? 0)])),
    recall: samples[0].recall.map((_, i) => mean(s => s.recall[i])),
    weights: mean(s => s.weights), neurons: mean(s => s.neurons),
    connections: mean(s => s.connections), spent: mean(s => s.spent),
    index: Math.min(...samples.map(s => s.index)),
    lastIndex: Math.max(...samples.map(s => s.index))
  }
}

export function founderCost(data, population, side, options = {}) {
  const plan = learningPlan(options), classes = data.classes.length
  const links = side ** 2 * classes, students = learnerCount(plan, population)
  const { macs, backward, weights } = isSpatialStrategy(plan.strategy) ?
    spatialCost(side ** 2, classes) : { macs: links, backward: links, weights: links }
  const extra = lessonCost(plan, classes * 25, students * macs, students * backward, students * weights)
  return population * macs * classes * (PER_CLASS + 25) + Object.values(extra).reduce((a, b) => a + b, 0)
}

// Same examples and distortions at a given seed and generation. Genetic
// draws are local to each run. Trials never consult the independent test set.
export class PopulationTrial {
  constructor(data, { sizes, sides = sizes.map(() => data.side ?? 8), strategies = sizes.map(() => 'darwin'),
    learning = {}, mutations = sizes.map(() => learning.mutation ?? 'fixed'), memories,
    seed, repeats, limit, budget = null }, selection = {}, corrections = []) {
    memories ??= sizes.map(() => selection.memory ?? false)
    if (![2, 3, 6, 12].includes(sizes.length) || sides.length !== sizes.length || strategies.length !== sizes.length ||
        mutations.length !== sizes.length || memories.length !== sizes.length || memories.some(v => typeof v !== 'boolean') ||
        sizes.some(n => !Number.isInteger(n) || n < MIN_POPULATION || n > MAX_POPULATION) ||
        sides.some(n => !resolutions(data).includes(n)) ||
        new Set(sizes.map((n, i) => [n, sides[i], strategies[i], mutations[i], memories[i]].join('/'))).size !== sizes.length) {
      throw new RangeError('Choisis deux, trois, six ou douze populations distinctes')
    }
    this.plans = strategies.map((strategy, i) => learningPlan({ ...learning, strategy, mutation: mutations[i] }))
    this.memories = memories.slice()
    this.spatial = strategies.some(isSpatialStrategy)
    const first = sizes.map((n, i) => founderCost(data, n, sides[i], this.plans[i]))
    if (budget !== null) {
      if (!Number.isSafeInteger(budget) || budget < Math.max(...first)) throw new RangeError('Budget insuffisant pour les fondateurs')
      limit = LAST_GENERATION
    }
    if (!Number.isInteger(limit) || limit < 1 || limit > LAST_GENERATION ||
        ![1, 3, 5].includes(repeats) || seed !== (seed >>> 0)) throw new RangeError('Essai hors limites')
    this.data = data
    this.sizes = sizes.slice()
    this.sides = sides.slice()
    this.limit = limit
    this.budget = budget
    this.seeds = Array.from({ length: repeats }, (_, i) => (seed + i) >>> 0)
    this.selection = { ...selection }
    this.corrections = corrections.slice()
    this.history = []
    this.runs = []
    this.tracks = Array.from({ length: repeats * sizes.length }, () => [])
    this.finished = new Set()
    this.cursor = 0

    const gcd = (a, b) => b ? gcd(b, a % b) : a
    this.batch = sizes.reduce((a, b) => a * b / gcd(a, b))
  }

  get done() { return this.finished.size === this.tracks.length }

  get progress() {
    if (!this.budget) return this.history.length / (this.limit + 1)
    return this.tracks.reduce((sum, t, i) => sum + (this.finished.has(i) ? 1 :
      (t.at(-1)?.spent ?? 0) / this.budget), 0) / this.tracks.length
  }

  // At most one population per step. Under a MAC cap, give priority to the
  // least advanced run so the live curves share a growing cost interval.
  step() {
    if (this.done) return
    const width = this.sizes.length
    let slot = this.cursor
    if (this.budget) {
      let least = Infinity
      this.tracks.forEach((track, i) => {
        const spent = track.at(-1)?.spent ?? 0
        if (!this.finished.has(i) && spent < least) {
          least = spent
          slot = i
        }
      })
    } else this.cursor = (slot + 1) % this.tracks.length
    const side = slot % width, seedIndex = Math.floor(slot / width)
    // Time only each arm's completed work. UI, waits and other arms are
    // outside this interval. These observations never feed the selection.
    const began = this.spatial ? performance.now() : null
    if (!this.runs[slot]) {
      const run = new Evolution(this.data, this.seeds[seedIndex], this.corrections, this.sizes[side], this.sides[side], this.plans[side])
      run.selection = { ...this.selection, memory: this.memories[side] }
      this.runs[slot] = { run, last: run.history[0] }
    } else {
      const state = this.runs[slot]
      state.last = state.run.nextGeneration(state.last, this.budget ?? Infinity)
    }
    const { last } = this.runs[slot]
    if (last) {
      const track = this.tracks[slot]
      const elapsed = this.spatial ? (track.at(-1)?.elapsed ?? 0) + (performance.now() - began) : null
      track.push(trialSnapshot(last, elapsed))
    }
    if (!last || last.index === this.limit || last.spent === this.budget) {
      this.finished.add(slot)
      this.runs[slot] = null
    }
    // Archive complete generations only, leaving longer tracks available
    // for the cost and evaluation axes.
    const index = this.history.length
    if (this.tracks.every(t => t.length > index)) {
      const samples = this.seeds.map((_, i) => this.sizes.map((_, j) => this.tracks[width * i + j][index]))
      const average = this.sizes.map((_, j) => trialMean(samples.map(pair => pair[j])))
      this.history.push([average, ...samples])
    }
    if (this.done) this.runs = []
  }

  positions(equalCount) {
    if (!equalCount) return this.history.map((_, i) => this.sizes.map(() => i))
    const end = Math.min(...this.tracks.map((t, i) => t.length * this.sizes[i % this.sizes.length]))
    return Array.from({ length: Math.floor(end / this.batch) }, (_, i) => this.sizes.map(size => (i + 1) * this.batch / size - 1))
  }

  // At each common allowance take the most recent *completed* generation
  // under the cap, separately per seed, before computing a mean. Never
  // interpolate a score, pick a validation maximum or use a future champion.
  series(axis, sample = 0) {
    if (!this.history.length) return []
    const width = this.sizes.length
    const runs = this.sizes.map((_, side) => this.seeds.flatMap((_, i) =>
      sample && sample !== i + 1 ? [] : [this.tracks[i * width + side]]))
    if (axis === 'generation') return this.history.map((h, x) => ({ x, values: h[sample] }))
    if (axis === 'count') return this.positions(true).map((pos, i) => ({
      x: (i + 1) * this.batch, values: runs.map((group, j) => trialMean(group.map(t => t[pos[j]])))
    }))
    const start = Math.max(...this.tracks.map(t => t[0].spent))
    const end = Math.min(...this.tracks.map((t, i) =>
      this.budget && this.finished.has(i) ? this.budget : t.at(-1).spent))
    if (start > end) return []
    const steps = Math.min(200, end - start)
    const readers = runs.map(group => {
      const rows = group.map(t => t[0])
      let average
      return cap => {
        // Many consecutive caps select the same generations on all seeds.
        // Recompute the average only when at least one track has advanced.
        group.forEach((track, i) => {
          let next = track[rows[i].index + 1]
          while (next && next.spent <= cap) {
            rows[i] = next
            average = null
            next = track[next.index + 1]
          }
        })
        return average ??= trialMean(rows)
      }
    })
    return Array.from({ length: steps + 1 }, (_, step) => {
      const x = start + Math.floor((end - start) * step / (steps || 1))
      return { x, values: readers.map(read => read(x)) }
    })
  }
}
