// Match the original pad's centering and contrast, independent of CSS size.
export function pixels(rgba) {
  let left = 320, top = 320, right = 0, bottom = 0
  for (let i = 0; i < 320 * 320; i++) {
    if (rgba[4 * i + 3] <= 30) continue
    const x = i % 320, y = Math.floor(i / 320)
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
  }
  const input = new Float64Array(64)
  if (left > right) return input
  const scale = Math.min(6.3 / (right - left + 1), 7.7 / (bottom - top + 1))
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const col = Math.floor(4 + (x - (left + right) / 2) * scale)
      const row = Math.floor(4 + (y - (top + bottom) / 2) * scale)
      input[row * 8 + col] += rgba[4 * (y * 320 + x) + 3] / 255 * scale ** 2
    }
  }
  return input.map(x => Math.min(1, x * 1.32))
}

export function drawThumbnail(canvas, image) {
  canvas.width = canvas.height = 8
  const ctx = canvas.getContext('2d')
  image.forEach((v, k) => {
    ctx.fillStyle = 'rgba(255,250,242,' + v + ')'
    ctx.fillRect(k % 8, Math.floor(k / 8), 1, 1)
  })
}

export class Drawing {
  constructor(canvas, history, onInput, onStart) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d', { willReadFrequently: true })
    this.history = history
    this.onInput = onInput
    this.ctx.lineWidth = 31
    this.ctx.lineCap = this.ctx.lineJoin = 'round'
    this.ctx.strokeStyle = '#fffaf2'
    canvas.onpointerdown = e => {
      if (!e.isPrimary || e.button !== 0) return
      onStart()
      if (this.example) this.clear()
      canvas.setPointerCapture(e.pointerId)
      this.pointer = e.pointerId
      this.draw(e)
    }
    canvas.onpointermove = e => {
      if (this.pointer === e.pointerId) this.draw(e)
    }
    canvas.onpointercancel = canvas.onlostpointercapture = canvas.onpointerup = e => {
      if (this.pointer !== e.pointerId) return
      this.pointer = this.previous = null
      if (this.history) this.record()
    }
  }

  clear() {
    this.pointer = this.previous = this.figure = null
    this.example = false
    this.ctx.clearRect(0, 0, 320, 320)
  }

  show(input) {
    this.clear()
    this.example = true
    input.forEach((v, i) => {
      this.ctx.fillStyle = 'rgba(255,250,242,' + v + ')'
      this.ctx.fillRect(i % 8 * 40 + 1, Math.floor(i / 8) * 40 + 1, 38, 38)
    })
  }

  // This opening stroke goes through the same pixel pipeline as user drawings.
  seven() {
    this.clear()
    this.example = true
    this.ctx.stroke(new Path2D('M77 79 Q145 64 244 66 C202 120 153 204 136 259 M112 159 Q155 155 206 151'))
    return this.read()
  }

  read() {
    return pixels(this.ctx.getImageData(0, 0, 320, 320).data)
  }

  draw(e) {
    const rect = this.canvas.getBoundingClientRect()
    const x = (e.clientX - rect.left) * 320 / rect.width
    const y = (e.clientY - rect.top) * 320 / rect.height
    this.ctx.beginPath()
    this.ctx.moveTo(...(this.previous || [x + .1, y]))
    this.ctx.lineTo(x, y)
    this.ctx.stroke()
    this.previous = [x, y]
    this.prediction = this.onInput(this.read())
  }

  record() {
    if (!this.figure) {
      this.figure = document.createElement('figure')
      const thumb = document.createElement('canvas')
      thumb.width = thumb.height = 96
      this.figure.append(thumb, document.createElement('output'))
      this.history.prepend(this.figure)
      if (this.history.childElementCount > 5) this.history.lastElementChild.remove()
    }
    const ctx = this.figure.firstChild.getContext('2d')
    ctx.clearRect(0, 0, 96, 96)
    ctx.drawImage(this.canvas, 0, 0, 96, 96)
    this.figure.lastChild.textContent = this.prediction
  }
}
