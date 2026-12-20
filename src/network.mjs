// Dense layers are stored as alternating matrices W[input][output] and biases.
// This is also the on-disk layout produced by train.py.
export function architecture(weights) {
  return [weights[0].length, ...weights.filter((_, i) => i % 2).map(b => b.length)]
}

export function parameterCount(sizes) {
  return sizes.slice(1).reduce((sum, n, i) => sum + (sizes[i] + 1) * n, 0)
}

export function normalize(image) {
  if (image instanceof Uint8Array && image.length === 784) {
    const values = new Float32Array(image.length)
    for (let i = 0; i < image.length; i++) values[i] = image[i] / 255
    return values
  }
  return Float64Array.from(image, pixel => pixel / 16)
}

export function best(scores) {
  return scores.indexOf(Math.max(...scores))
}

export function forward(weights, input) {
  const values = [input]
  for (let l = 0; l < weights.length; l += 2) {
    const x = values.at(-1), y = new Float64Array(weights[l + 1])
    for (let i = 0; i < x.length; i++) {
      if (!x[i]) continue
      const row = weights[l][i]
      for (let j = 0; j < y.length; j++) y[j] += x[i] * row[j]
    }
    if (l === weights.length - 2) {
      const max = Math.max(...y)
      let total = 0
      for (let j = 0; j < y.length; j++) total += (y[j] = Math.exp(y[j] - max))
      for (let j = 0; j < y.length; j++) y[j] /= total
    } else {
      for (let j = 0; j < y.length; j++) y[j] = Math.max(0, y[j])
    }
    values.push(y)
  }
  return values
}

// Cross-entropy derivatives with respect to the logits and pre-ReLU inputs.
// The first vector is dL/dx. A single weight gradient is x[i] * deltas[l+1][j].
export function backward(weights, values, target) {
  const deltas = Array(values.length)
  const output = values.at(-1).slice()
  output[target] -= 1
  deltas[values.length - 1] = output
  for (let l = values.length - 2; l >= 0; l--) {
    const current = deltas[l] = new Float64Array(values[l].length)
    const next = deltas[l + 1]
    for (let i = 0; i < current.length; i++) {
      if (l && !values[l][i]) continue
      const row = weights[2 * l][i]
      let sum = 0
      for (let j = 0; j < next.length; j++) sum += next[j] * row[j]
      current[i] = sum
    }
  }
  return deltas
}

export function evaluate(weights, images, labels) {
  const errors = []
  let loss = 0
  images.forEach((image, i) => {
    const p = forward(weights, image instanceof Uint8Array ? normalize(image) : image).at(-1)
    if (best(p) !== labels[i]) errors.push(i)
    loss -= Math.log(Math.max(p[labels[i]], Number.MIN_VALUE))
  })
  return { errors, loss: loss / images.length, accuracy: 1 - errors.length / images.length }
}

function randomStream(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function allocate(sizes, random) {
  const weights = []
  sizes.slice(1).forEach((width, l) => {
    const scale = Math.sqrt(6 / sizes[l])
    const matrix = Array.from({ length: sizes[l] }, () => {
      const row = new Float64Array(width)
      if (random) for (let j = 0; j < width; j++) row[j] = (2 * random() - 1) * scale
      return row
    })
    weights.push(matrix, new Float64Array(width))
  })
  return weights
}

function rows(params) {
  return params.flatMap((p, index) => index % 2 ? [p] : p)
}

function snapshot(weights) {
  return weights.at(-2).map(row => row.slice())
}

export class Trainer {
  constructor(dataset, hidden, rate, epochs) {
    const sizes = [dataset.train[0].length, ...hidden, dataset.classes.length]
    this.random = randomStream(42)
    this.images = dataset.side === 28 ? dataset.train : dataset.train.map(normalize)
    this.labels = dataset.targets
    this.order = this.images.map((_, i) => i)
    this.rate = rate
    this.epochs = epochs
    this.step = this.offset = this.sample = 0
    this.batchSize = 32
    this.weights = allocate(sizes, this.random)
    this.history = []
    this.checkpoints = [snapshot(this.weights)]
    this.params = rows(this.weights)
    this.gradients = allocate(sizes)
    this.grad = rows(this.gradients)
    this.m = rows(allocate(sizes))
    this.v = rows(allocate(sizes))
  }

  get done() { return this.history.length >= this.epochs }

  input(index) {
    const image = this.images[index]
    return image instanceof Uint8Array ? normalize(image) : image
  }

  accumulate(index) {
    const values = forward(this.weights, this.input(index))
    const deltas = backward(this.weights, values, this.labels[index])
    for (let l = 0; l < values.length - 1; l++) {
      const x = values[l], d = deltas[l + 1]
      const matrix = this.gradients[2 * l], bias = this.gradients[2 * l + 1]
      for (let i = 0; i < x.length; i++) {
        if (!x[i]) continue
        for (let j = 0; j < d.length; j++) matrix[i][j] += x[i] * d[j]
      }
      for (let j = 0; j < d.length; j++) bias[j] += d[j]
    }
  }

  adam(count) {
    this.step++
    const first = 1 - .9 ** this.step, second = 1 - .999 ** this.step
    for (let i = 0; i < this.params.length; i++) {
      const row = this.params[i], m = this.m[i], v = this.v[i], grad = this.grad[i]
      for (let j = 0; j < row.length; j++) {
        const g = grad[j] / count
        m[j] = .9 * m[j] + .1 * g
        v[j] = .999 * v[j] + .001 * g * g
        row[j] -= this.rate * (m[j] / first) / (Math.sqrt(v[j] / second) + 1e-8)
        grad[j] = 0
      }
    }
  }

  metrics() {
    const { loss, accuracy } = evaluate(this.weights, this.images, this.labels)
    return [loss, accuracy]
  }

  // Bounded work per call. The UI can pause between any two mini-batches.
  batch() {
    if (this.done) return
    const order = this.order
    if (!this.offset) {
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1))
        ;[order[i], order[j]] = [order[j], order[i]]
      }
    }
    const start = this.offset
    const end = Math.min(start + this.batchSize, order.length)
    for (; this.offset < end; this.offset++) this.accumulate(order[this.offset])
    this.sample = order[end - 1]
    this.adam(end - start)
    if (end === order.length) {
      this.offset = 0
      this.history.push(this.metrics())
      this.checkpoints.push(snapshot(this.weights))
    }
  }
}
