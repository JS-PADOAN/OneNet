// The original three games have 8 × 8 pixels. MNIST has native 28 × 28
// rasters. Never invent detail by enlarging a low-resolution training image.
export const resolutions = data => [4, 6, 8, 12, 14, 16, 20, 24, 28].filter(n => n <= (data.side ?? 8))
export const gridText = side => side + ' × ' + side

export function gridOptions(select, data, side) {
  select.replaceChildren(...resolutions(data).map(n => new Option(gridText(n), n)))
  select.value = side
}

// Keep the full set in one byte buffer with inexpensive views. Loaded only
// when requested, even when Digits.html is opened directly from disk.
export function decodeMnist(encoded, model) {
  const bytes = Uint8Array.fromBase64 ? Uint8Array.fromBase64(encoded) :
    Uint8Array.from(atob(encoded), c => c.charCodeAt(0))
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))
  return new Response(stream).arrayBuffer().then(buffer => {
    if (buffer.byteLength !== 70000 * 785) throw new Error('Données MNIST incomplètes')
    const data = new Uint8Array(buffer)
    const images = (start, length) => Array.from({ length }, (_, i) => {
      const offset = 70000 + (start + i) * 784
      return data.subarray(offset, offset + 784)
    })
    return { ...model, side: 28, train: images(0, 60000), samples: images(60000, 10000),
      targets: data.subarray(0, 60000), labels: data.subarray(60000, 70000) }
  })
}

// Area resampling: use exact fractional overlaps, including 28 → 8 and
// other non-integral ratios. Cache the separable filter for each pair.
const filters = new Map()
export function reduceImage(image, side) {
  const source = Math.sqrt(image.length)
  if (source === side) return image
  if (!Number.isInteger(source) || !Number.isInteger(side) || side < 1 || side > source) {
    throw new RangeError('Dimensions de grille invalides')
  }
  const key = source + '/' + side
  if (!filters.has(key)) {
    const axis = Array.from({ length: side }, (_, i) => {
      const spans = []
      for (let j = 0; j < source; j++) {
        const overlap = Math.min((i + 1) * source, (j + 1) * side) - Math.max(i * source, j * side)
        if (overlap > 0) spans.push([j, overlap / source])
      }
      return spans
    })
    filters.set(key, Array.from({ length: side * side }, (_, k) => {
      const row = axis[Math.floor(k / side)], column = axis[k % side]
      return row.flatMap(([y, h]) => column.map(([x, w]) => [y * source + x, w * h]))
    }))
  }
  const filter = filters.get(key), result = new Float64Array(filter.length)
  for (let k = 0; k < filter.length; k++) {
    let sum = 0
    for (const [j, weight] of filter[k]) sum += image[j] * weight
    result[k] = Math.min(1, sum)
  }
  return result
}
