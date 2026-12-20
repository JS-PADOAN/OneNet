// The independent cascade starts over at each stage. The early-exit models
// retain the input grid, hidden activations, convolution maps and logits.
export function decodeCascade(bundle) {
  function floats(encoded) {
    const bytes = Uint8Array.fromBase64 ? Uint8Array.fromBase64(encoded) :
      Uint8Array.from(atob(encoded), c => c.charCodeAt(0))
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const array = new Float32Array(bytes.length / 4)
    for (let i = 0; i < array.length; i++) array[i] = view.getFloat32(4 * i, true)
    return array
  }
  let hidden = 0
  const stages = bundle.stages.map(stage => {
    let side = stage.side, inputs = side * side, macs = 0
    if (stage.block === 'dense') inputs += hidden
    if (stage.block === 'refine') inputs *= 12
    if (stage.residual) macs += 10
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
    if (stage.block === 'dense') hidden = layers.at(-2).bias.length
    return { ...stage, macs, layers }
  })
  return { ...bundle, stages }
}

// Same per-output scaling and round-to-even as runtime.quantize_first.
// Keep the original cascade intact for side-by-side comparisons.
export function quantizedCascade(model) {
  const [first, ...rest] = model.stages
  const [projection, ...head] = first.layers
  const n = projection.bias.length
  const scales = new Float32Array(n)
  const weights = new Int8Array(projection.weights.length)
  projection.weights.forEach((v, i) => { scales[i % n] = Math.max(scales[i % n], Math.abs(v), 1e-8) })
  for (let j = 0; j < n; j++) scales[j] /= 127
  projection.weights.forEach((v, i) => {
    const q = Math.fround(v / scales[i % n]), lo = Math.floor(q)
    weights[i] = q - lo === .5 ? lo + (lo & 1) : Math.round(q)
  })
  for (let j = 0; j < n; j++) scales[j] /= 255
  return { stages: [{ ...first, scales, layers: [{ ...projection, weights }, ...head] }, ...rest] }
}

function pooledInput(image, quantized) {
  const values = new Float32Array(196)
  for (let i = 0; i < 196; i++) {
    const k = 56 * Math.floor(i / 14) + 2 * (i % 14)
    const sum = image[k] + image[k + 1] + image[k + 28] + image[k + 29]
    // Recover integer sums before rounding half-pixel values.
    values[i] = quantized ? Math.round(Math.round(255 * sum) / 4) / 255 : sum / 4
  }
  return { values, side: 14, channels: 1 }
}

function exitInput(grid, side, hidden) {
  const values = new Float32Array(side * side + (hidden?.length ?? 0))
  const k = (14 - side) / 2
  for (let y = 0; y < side; y++) {
    const start = (y + k) * 14 + k
    values.set(grid.values.subarray(start, start + side), y * side)
  }
  if (hidden) values.set(hidden, side * side)
  return { values, side, channels: 1, hidden }
}

function integerProjection(input, layer, scales) {
  const values = layer.bias.slice()
  const sums = new Int32Array(values.length)
  for (let i = 0; i < input.values.length; i++) {
    const pixel = Math.round(input.values[i] * 255)
    if (!pixel) continue
    for (let j = 0; j < sums.length; j++) sums[j] += pixel * layer.weights[i * sums.length + j]
  }
  for (let j = 0; j < values.length; j++) values[j] = Math.max(0, values[j] + sums[j] * scales[j])
  return { values }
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
  let macs = 0, grid, hidden, maps
  for (const stage of model.stages) {
    let input
    if (stage.block === 'dense' || stage.scales) {
      grid ??= pooledInput(image, !!stage.scales)
      input = exitInput(grid, stage.side, hidden)
    } else if (stage.block === 'conv') input = grid
    else if (stage.block === 'refine') input = maps
    else input = cascadeInput(image, stage)
    const layers = [input]
    for (const layer of stage.layers) {
      layers.push(stage.scales && layers.length === 1 ? integerProjection(input, layer, stage.scales) :
        layer.stride ? cascadeConv(layers.at(-1), layer) :
        cascadeDense(layers.at(-1), layer, layer === stage.layers.at(-1)))
    }
    if (stage.block === 'dense') hidden = layers.at(-2).values
    if (stage.block === 'conv') maps = layers[1]
    const scores = layers.at(-1).values
    if (stage.residual) {
      const previous = steps.at(-1).scores
      for (let j = 0; j < 10; j++) scores[j] += stage.residual * previous[j]
    }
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
