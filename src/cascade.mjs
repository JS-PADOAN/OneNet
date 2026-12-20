// Standalone inference for the frozen cascade in experiments/mnist.
// Images are normalized 28 × 28 arrays. Each stage starts from the original.
export function decodeCascade(bundle) {
  function floats(encoded) {
    const bytes = Uint8Array.fromBase64 ? Uint8Array.fromBase64(encoded) :
      Uint8Array.from(atob(encoded), c => c.charCodeAt(0))
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const array = new Float32Array(bytes.length / 4)
    for (let i = 0; i < array.length; i++) array[i] = view.getFloat32(4 * i, true)
    return array
  }
  const stages = bundle.stages.map(stage => {
    let side = stage.side, inputs = side * side, macs = 0
    const layers = stage.layers.map(layer => {
      const weights = floats(layer.weights), bias = floats(layer.bias)
      if (layer.stride) {
        const channels = inputs / (side * side)
        if (layer.stride !== 1 || layer.pad !== 1 || !layer.pool || weights.length !== 9 * channels * bias.length) {
          throw new Error('Convolution non prise en charge')
        }
        macs += weights.length * side * side
        side = Math.floor(side / 2)
        inputs = side * side * bias.length
      } else {
        if (weights.length !== inputs * bias.length) throw new Error('Dimensions de la couche incompatibles')
        macs += weights.length
        inputs = bias.length
      }
      return { ...layer, weights, bias }
    })
    return { ...stage, macs, layers }
  })
  return { ...bundle, stages }
}

function cascadeInput(image, { side, mode }) {
  const values = new Float32Array(side * side)
  const offset = 14 - side
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const k = (2 * y + offset) * 28 + 2 * x + offset
      values[y * side + x] = mode === 'avg'
        ? (image[k] + image[k + 1] + image[k + 28] + image[k + 29]) / 4 : image[k]
    }
  }
  return { values, side, channels: 1 }
}

function cascadeDense(input, layer, last) {
  const values = layer.bias.slice()
  for (let i = 0; i < input.values.length; i++) {
    const value = input.values[i]
    if (!value) continue
    const start = i * values.length
    for (let j = 0; j < values.length; j++) values[j] += value * layer.weights[start + j]
  }
  if (!last) for (let j = 0; j < values.length; j++) values[j] = Math.max(0, values[j])
  return { values }
}

// 3 × 3 convolution with zero padding, folded batch normalization, ReLU and
// 2 × 2 max pooling. The unpaired edge of the 7 × 7 map is discarded.
function cascadeConv(input, layer) {
  const { side, channels, values } = input
  const next = Math.floor(side / 2), n = layer.bias.length
  const pooled = new Float32Array(next * next * n)
  const sums = new Float32Array(n)
  for (let y = 0; y < 2 * next; y++) {
    for (let x = 0; x < 2 * next; x++) {
      sums.set(layer.bias)
      for (let dy = -1; dy <= 1; dy++) {
        if (y + dy < 0 || y + dy >= side) continue
        for (let dx = -1; dx <= 1; dx++) {
          if (x + dx < 0 || x + dx >= side) continue
          const pixel = ((y + dy) * side + x + dx) * channels
          const kernel = ((dy + 1) * 3 + dx + 1) * channels
          for (let c = 0; c < channels; c++) {
            const v = values[pixel + c]
            if (!v) continue
            const base = (kernel + c) * n
            for (let j = 0; j < n; j++) sums[j] += v * layer.weights[base + j]
          }
        }
      }
      const start = ((y >> 1) * next + (x >> 1)) * n
      for (let j = 0; j < n; j++) pooled[start + j] = Math.max(pooled[start + j], sums[j])
    }
  }
  return { values: pooled, side: next, channels: n }
}

export function cascadeTrace(model, image) {
  if (image.length !== 784) throw new RangeError('Image MNIST de 28 × 28 pixels attendue')
  const steps = []
  let macs = 0
  for (const stage of model.stages) {
    const layers = [cascadeInput(image, stage)]
    for (const layer of stage.layers) {
      layers.push(layer.stride ? cascadeConv(layers.at(-1), layer) :
        cascadeDense(layers.at(-1), layer, layer === stage.layers.at(-1)))
    }
    const scores = layers.at(-1).values
    const order = Array.from(scores.keys()).sort((a, b) => scores[b] - scores[a])
    const [digit, runner] = order
    const gap = Math.fround(scores[digit] - scores[runner])
    macs += stage.macs
    const stop = gap >= stage.threshold || stage === model.stages.at(-1)
    steps.push({ layers, scores, order, digit, runner, gap, macs, stop })
    if (stop) break
  }
  return { steps, prediction: steps.at(-1).digit, macs }
}
