import { normalize } from './network.mjs'
import { reduceImage } from './images.mjs'

export const PER_CLASS = 64
const VARIANTS = 16

// Inverse mapping with bilinear interpolation avoids rounding small movements
// to a full pixel. Blend with a local dilation or erosion to vary the stroke.
export function varyStroke(image, angle, dx, dy, thickness) {
  const c = Math.cos(angle), s = Math.sin(angle)
  const side = Math.sqrt(image.length), center = (side - 1) / 2
  const read = (x, y) => x < 0 || x >= side || y < 0 || y >= side ? 0 : image[y * side + x]
  const sample = (x, y) => {
    const v = read(x, y)
    const extreme = thickness > 0 ? Math.max : Math.min
    const edge = extreme(v, read(x - 1, y), read(x + 1, y), read(x, y - 1), read(x, y + 1))
    return v + Math.abs(thickness) * (edge - v)
  }
  const result = new Float64Array(image.length)
  for (let k = 0; k < image.length; k++) {
    const x = k % side - center - dx, y = Math.floor(k / side) - center - dy
    const u = center + x * c + y * s, v = center - x * s + y * c
    const i = Math.floor(u), j = Math.floor(v), fx = u - i, fy = v - j
    result[k] = (1 - fy) * ((1 - fx) * sample(i, j) + fx * sample(i + 1, j))
      + fy * ((1 - fx) * sample(i, j + 1) + fx * sample(i + 1, j + 1))
  }
  return result
}

export class Exams {
  constructor(fit, seed, corrections = [], side = 8) {
    this.seed = seed
    this.side = side
    this.shift = .35 * Math.sqrt(fit.train[0].length) / 8
    this.corrections = corrections
    this.pool = fit.classes.map(() => [])
    // Keep MNIST as byte views. Normalizing the entire set in every trial
    // would allocate hundreds of MB per seed and per population.
    fit.train.forEach((image, i) => this.pool[fit.targets[i]].push(image instanceof Uint8Array ? image : normalize(image)))
  }

  // Separate stream for each exam. The draw never depends on which individuals
  // survived, and never consumes random numbers needed by the genetic operators.
  draw(index, practiceCount = 0) {
    let state = this.seed ^ Math.imul(index + 1, 0x9e3779b9)
    const random = () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      return state / 4294967296
    }
    const signed = limit => (2 * random() - 1) * limit
    const images = [], labels = [], remaining = []
    let personal = 0
    this.pool.forEach((group, label) => {
      const pool = group.slice()
      // The newest drawing is guaranteed a place in the next exam. Rotate
      // through the others. Each also gets a variant, within the same quota.
      const saved = this.corrections.filter(item => item.label === label)
      const chosen = saved.slice(0, 1)
      for (let i = 0; i < Math.min(3, saved.length - 1); i++) {
        chosen.push(saved[1 + (index * 3 + i) % (saved.length - 1)])
      }
      personal += chosen.length
      for (let i = 0; i < PER_CLASS; i++) {
        const k = i + Math.floor(random() * (pool.length - i))
        const raw = chosen[i < VARIANTS ? i : i - VARIANTS]?.image ?? pool[k]
        const source = raw instanceof Uint8Array ? normalize(raw) : raw
        pool[k] = pool[i]
        // Apply exactly the same perturbation before projecting to each grid.
        const image = i < VARIANTS
          ? varyStroke(source, signed(Math.PI / 24), signed(this.shift), signed(this.shift), signed(.18))
          : source
        images.push(reduceImage(image, this.side))
        labels.push(label)
      }
      if (practiceCount) remaining.push(pool.slice(PER_CLASS))
    })
    const exam = { images, labels, personal }
    // Sample AFTER the entire exam, exclusively from the unused suffix of
    // each partial shuffle. Practice is independent of personal corrections.
    if (practiceCount) {
      const practice = { images: [], labels: [] }
      const start = Math.floor(random() * remaining.length)
      for (let i = 0; i < practiceCount; i++) {
        const label = (start + i) % remaining.length, pool = remaining[label]
        const offset = Math.floor(i / remaining.length) % pool.length
        const k = offset + Math.floor(random() * (pool.length - offset))
        const raw = pool[k]
        pool[k] = pool[offset]
        pool[offset] = raw
        practice.images.push(reduceImage(raw instanceof Uint8Array ? normalize(raw) : raw, this.side))
        practice.labels.push(label)
      }
      exam.practice = practice
    }
    return exam
  }
}
