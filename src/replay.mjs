import { palette } from './themes.mjs'

function surface(canvas) {
  const scale = Math.min(2, devicePixelRatio || 1)
  const width = canvas.clientWidth, height = canvas.clientHeight
  canvas.width = width * scale
  canvas.height = height * scale
  const ctx = canvas.getContext('2d')
  ctx.scale(scale, scale)
  return { ctx, width, height }
}

export function curve(canvas, values, index, color) {
  const { ctx, width, height } = surface(canvas)
  if (!values.length) return
  const low = Math.min(...values), high = Math.max(...values)
  const x = i => 5 + (width - 10) * i / Math.max(1, values.length - 1)
  const y = i => high === low ? height / 2 : 6 + (height - 13) * (high - values[i]) / (high - low)
  const gradient = ctx.createLinearGradient(0, 0, 0, height)
  gradient.addColorStop(0, color + '42')
  gradient.addColorStop(1, color + '00')
  ctx.lineWidth = 2
  ctx.lineJoin = 'round'
  for (const active of [false, true]) {
    const end = active ? index : values.length - 1
    if (end < 0) continue
    ctx.beginPath()
    for (let i = 0; i <= end; i++) ctx.lineTo(x(i), y(i))
    ctx.strokeStyle = active ? color : palette().line
    ctx.stroke()
    if (!active) continue
    ctx.lineTo(x(end), height)
    ctx.lineTo(x(0), height)
    ctx.fillStyle = gradient
    ctx.fill()
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x(end), y(end), 3.4, 0, 2 * Math.PI)
    ctx.fill()
  }
}

function signed(value, precision) {
  return (value > 0 ? '+' : '') + value.toFixed(precision).replace('.', ',')
}

export class Replay {
  constructor(get) {
    this.get = get
    const heat = get('heat')
    heat.onpointerdown = e => {
      const rect = heat.getBoundingClientRect()
      this.select(Math.floor((e.clientX - rect.left) / rect.width * this.cols),
        Math.floor((e.clientY - rect.top) / rect.height * this.classes.length))
    }
    heat.onkeydown = e => {
      const offset = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
      if (!offset) return
      e.preventDefault()
      this.select(this.col + offset[0], this.row + offset[1])
    }
    get('seek').oninput = e => {
      this.stop()
      this.epoch = +e.target.value
      this.display()
    }
    get('run').onclick = () => {
      if (this.timer) return this.stop()
      if (this.epoch === this.checkpoints.length - 1) this.epoch = 0
      this.timer = setInterval(() => {
        this.epoch++
        if (this.epoch === this.checkpoints.length - 1) this.stop()
        this.display()
      }, 300)
      this.display()
      this.playLabel()
    }
    new ResizeObserver(() => {
      if (this.model) this.display()
    }).observe(heat)
  }

  select(col, row) {
    this.col = Math.min(this.cols - 1, Math.max(0, col))
    this.row = Math.min(this.classes.length - 1, Math.max(0, row))
    this.display()
  }

  playLabel() {
    const run = this.get('run')
    run.querySelector('use').setAttribute('href', this.timer ? '#pause' : '#start')
    run.title = this.timer ? 'Pause' : 'Rejouer les époques'
    run.setAttribute('aria-label', run.title)
  }

  stop() {
    clearInterval(this.timer)
    this.timer = null
    this.playLabel()
  }

  load(model, classes, live) {
    this.stop()
    if (this.model !== model) {
      this.model = model
      this.classes = classes
      const first = model.checkpoints[0]
      this.cols = first.length
      this.col = this.row = 0
      let max = -1
      model.checkpoints.at(-1).forEach((weights, i) => weights.forEach((v, j) => {
        const diff = Math.abs(v - first[i][j])
        if (diff > max) {
          this.col = i
          this.row = j
          max = diff
        }
      }))
    }
    // A partial epoch is inspectable without adding it to the optimizer's history.
    this.checkpoints = model.checkpoints.slice()
    this.history = model.history.slice()
    this.partial = !!model.offset
    if (this.partial) {
      this.checkpoints.push(model.weights.at(-2))
      if (!live) this.history.push(model.metrics())
    }
    this.epoch = this.checkpoints.length - 1
    this.get('seek').max = this.epoch
    this.get('seek').disabled = this.get('run').disabled = live || !this.epoch
    this.get('source').textContent = live ? 'En direct · Adam' : 'Poids enregistrés · Adam'
    this.display()
  }

  display() {
    const get = this.get, { checkpoints, history } = this
    const n = this.epoch, now = checkpoints[n], value = now[this.col][this.row]
    if (!get('heat').clientWidth) return
    const colors = palette()
    const { ctx, width, height } = surface(get('heat'))
    const w = width / this.cols, h = height / this.classes.length
    const gap = Math.min(2.5, w / 4, h / 4)
    now.forEach((row, i) => row.forEach((v, j) => {
      ctx.fillStyle = v >= 0 ? colors.node : colors.secondary
      ctx.globalAlpha = .12 + .88 * Math.min(1, Math.abs(v) / 1.05)
      ctx.beginPath()
      ctx.roundRect(i * w + gap / 2, j * h + gap / 2, w - gap, h - gap, 1.2)
      ctx.fill()
    }))
    ctx.globalAlpha = 1
    ctx.lineWidth = 1.55
    ctx.strokeStyle = colors.ink
    ctx.strokeRect(this.col * w + 1, this.row * h + 1, w - 2, h - 2)
    get('seek').value = n
    const between = this.partial && n === checkpoints.length - 1
    get('unit').textContent = between ? 'Lot' : 'Époque'
    get('epoch').textContent = between ? this.model.step : n + ' / ' + this.model.history.length
    get('label').textContent = 'N' + (this.col + 1) + ' → ' + this.classes[this.row]
    get('weight').textContent = signed(value, 5)
    get('delta').textContent = n ? 'Δ ' + signed(value - checkpoints[n - 1][this.col][this.row], 4) : 'Initial'
    get('cost').textContent = history[n - 1] ? history[n - 1][0].toFixed(5).replace('.', ',') : '—'
    get('acc').textContent = history[n - 1] ? (history[n - 1][1] * 100).toFixed(1).replace('.', ',') + ' % corrects' : ''
    curve(get('trace'), checkpoints.map(w => w[this.col][this.row]), n, colors.accent)
    curve(get('loss'), history.map(pair => pair[0]), Math.min(n, history.length) - 1, colors.secondary)
  }
}
