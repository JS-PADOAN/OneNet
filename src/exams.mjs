import { normalize } from './network.mjs'

export const PER_CLASS = 64
const VARIANTS = 16

// Inverse mapping with bilinear interpolation avoids rounding small movements
// to a full pixel. Blend with a local dilation or erosion to vary the stroke.
export function varyStroke(image, angle, dx, dy, thickness) {
  const c = Math.cos(angle), s = Math.sin(angle)
  const read = (x, y) => x < 0 || x >= 8 || y < 0 || y >= 8 ? 0 : image[y * 8 + x]
  const sample = (x, y) => {
    const v = read(x, y)
    const extreme = thickness > 0 ? Math.max : Math.min
    const edge = extreme(v, read(x - 1, y), read(x + 1, y), read(x, y - 1), read(x, y + 1))
    return v + Math.abs(thickness) * (edge - v)
  }
  const result = new Float64Array(64)
  for (let k = 0; k < 64; k++) {
    const x = k % 8 - 3.5 - dx, y = Math.floor(k / 8) - 3.5 - dy
    const u = 3.5 + x * c + y * s, v = 3.5 - x * s + y * c
    const i = Math.floor(u), j = Math.floor(v), fx = u - i, fy = v - j
    result[k] = (1 - fy) * ((1 - fx) * sample(i, j) + fx * sample(i + 1, j))
      + fy * ((1 - fx) * sample(i, j + 1) + fx * sample(i + 1, j + 1))
  }
  return result
}

export class Exams {
  constructor(fit, seed, corrections = []) {
    this.seed = seed
    this.corrections = corrections
    this.pool = fit.classes.map(() => [])
    fit.train.forEach((image, i) => this.pool[fit.targets[i]].push(normalize(image)))
  }

  // Separate stream for each exam. The draw never depends on which individuals
  // survived, and never consumes random numbers needed by the genetic operators.
  draw(index) {
    let state = this.seed ^ Math.imul(index + 1, 0x9e3779b9)
    const random = () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      return state / 4294967296
    }
    const signed = limit => (2 * random() - 1) * limit
    const images = [], labels = []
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
        const source = chosen[i < VARIANTS ? i : i - VARIANTS]?.image ?? pool[k]
        pool[k] = pool[i]
        images.push(i < VARIANTS
          ? varyStroke(source, signed(Math.PI / 24), signed(.35), signed(.35), signed(.18))
          : source)
        labels.push(label)
      }
    })
    return { images, labels, personal }
  }
}
