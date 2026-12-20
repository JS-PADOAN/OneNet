import { Trainer, normalize, evaluate } from './network.mjs'

// A two-pixel detector. The other 62 inputs have weight zero.
export function detector(a, b, weight, bias) {
  const sum = a + b * weight + bias
  return { sum, activation: Math.max(0, sum) }
}

export function onlyOne(a, b) {
  const left = Math.max(0, a - b)
  const right = Math.max(0, b - a)
  return { left, right, score: left + right }
}

// One real-valued output and quadratic loss, with no bias, to isolate the
// chain rule. Both weight derivatives must use the SAME forward pass.
export function traceCorrection(w = .5, v = .8, rate = .5) {
  const x = 1, target = 1
  const hidden = Math.max(0, x * w)
  const score = v * hidden
  const error = score - target
  const dv = error * hidden
  const dh = error * v
  const dw = hidden > 0 ? dh * x : 0
  const nextW = w - rate * dw, nextV = v - rate * dv
  const nextScore = nextV * Math.max(0, x * nextW)
  return { w, v, hidden, score, error, loss: error ** 2 / 2, dv, dh, dw,
    nextW, nextV, nextScore, nextLoss: (nextScore - target) ** 2 / 2 }
}

// Use only the original training partition. Keep 25 images per class for
// validation, so repeated model comparisons never consult the final test set.
export function courseSplit(data) {
  const fit = { classes: data.classes, train: [], targets: [] }
  const images = [], labels = [], counts = Array(data.classes.length).fill(0)
  data.train.forEach((image, i) => {
    const label = data.targets[i]
    if (counts[label]++ < 25) {
      images.push(normalize(image))
      labels.push(label)
    } else {
      fit.train.push(image)
      fit.targets.push(label)
    }
  })
  return { fit, images, labels }
}

// Yield control after each batch, so the view can cancel or switch lessons.
export function* compareModel(split, hidden) {
  const trainer = new Trainer(split.fit, hidden, .003, 12)
  while (!trainer.done) {
    trainer.batch()
    yield trainer.history.length
  }
  return {
    train: trainer.history.at(-1)[1],
    valid: evaluate(trainer.weights, split.images, split.labels).accuracy
  }
}
