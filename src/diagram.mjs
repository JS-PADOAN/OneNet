import { palette } from './themes.mjs'

// A cached diagram keeps the animation loop independent of inference.
export class Diagram {
  constructor(canvas, tooltip) {
    this.canvas = canvas
    this.tooltip = tooltip
    this.base = document.createElement('canvas')
    this.motion = matchMedia('(prefers-reduced-motion: reduce)')
    this.motion.onchange = () => this.paint()
    new ResizeObserver(() => this.paint()).observe(canvas)
    canvas.onpointermove = canvas.onpointerdown = e => {
      const rect = canvas.getBoundingClientRect()
      const x = e.clientX - rect.left, y = e.clientY - rect.top
      let nearest = 14
      this.selected = null
      this.points.forEach((layer, l) => layer.forEach((p, i) => {
        const d = Math.hypot(p.x - x, p.y - y)
        if (d < nearest) {
          this.selected = [l, i]
          nearest = d
        }
      }))
      this.inspect()
    }
    canvas.onpointerleave = canvas.onblur = () => {
      this.selected = null
      this.inspect()
    }
    canvas.onkeydown = e => {
      if (!e.key.startsWith('Arrow')) return
      e.preventDefault()
      let [l, i] = this.selected || [0, 0]
      if (e.key === 'ArrowRight') l = Math.min(this.points.length - 1, l + 1)
      if (e.key === 'ArrowLeft') l = Math.max(0, l - 1)
      if (e.key === 'ArrowUp') i--
      if (e.key === 'ArrowDown') i++
      this.selected = [l, Math.max(0, Math.min(this.points[l].length - 1, i))]
      this.inspect()
    }
  }

  inspect() {
    const [l, i] = this.selected || []
    const p = this.points?.[l]?.[i]
    this.tooltip.hidden = !p
    if (!p) return
    const nodeId = this.graph?.ids[l]?.[i]
    const name = nodeId ? 'Neurone N' + nodeId : !l ? 'Pixel ' + (i + 1) : l === this.points.length - 1
      ? 'Sortie ' + this.classes[i] : 'Couche ' + l + ' · Neurone ' + (i + 1)
    const value = this.signal[l][i]
    const formatted = Math.abs(value) < .001 && value ? value.toExponential(3) : value.toFixed(5)
    this.tooltip.textContent = name + (this.reverse ? ' · Gradient ' : ' · Valeur ') + formatted.replace('.', ',')
    const left = Math.max(0, Math.min(p.x - 55, this.width - this.tooltip.offsetWidth))
    this.tooltip.style.left = left + 'px'
    this.tooltip.style.top = (p.y > 55 ? p.y - 47 : p.y + 13) + 'px'
  }

  render(weights, values, gradients, classes, graph = null, birth = null) {
    this.graph = graph
    this.birth = birth
    this.weights = weights
    this.values = values
    this.signal = gradients || values
    this.reverse = !!gradients
    this.classes = classes
    this.paint()
  }

  paint() {
    cancelAnimationFrame(this.frameId)
    if (!this.values || !this.canvas.clientWidth) return
    const colors = this.colors = palette()
    const width = this.width = this.canvas.clientWidth, height = this.canvas.clientHeight
    const ratio = Math.min(devicePixelRatio || 1, 2)
    for (const canvas of [this.base, this.canvas]) {
      if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
        canvas.width = Math.round(width * ratio)
        canvas.height = Math.round(height * ratio)
      }
      canvas.getContext('2d').setTransform(ratio, 0, 0, ratio, 0, 0)
    }
    const ctx = this.base.getContext('2d')
    ctx.clearRect(0, 0, width, height)
    const last = this.signal.length - 1, compact = width < 445
    const side = Math.sqrt(this.signal[0].length)
    const span = Math.min(width * (side > 8 ? .21 : .168), side > 8 ? 162 : 136, height - 50)
    const cell = span / side
    const start = Math.max(27, span * .575)
    const middle = (side - 1) / 2
    const end = width - (compact ? 30 : 43)
    const center = (height - 24) / 2
    const xs = this.signal.map((_, l) => start + (end - start) * l / last)
    this.points = this.signal.map((layer, l) => {
      const max = Math.max(...Array.from(layer, Math.abs)) || 1
      const length = (height - 47) * (l === last ? .83 : layer.length < 20 ? .91 : 1)
      const stride = Math.min(46, length / (layer.length - 1))
      const radius = Math.min(stride * .392, l === last ? 8.2 : this.graph && layer.length < 12 ? 8 : compact ? 4.4 : 6.1)
      return Array.from(layer, (value, i) => ({
        x: l ? xs[l] : start + (i % side - middle) * cell,
        y: center + (l ? (i - (layer.length - 1) / 2) * stride : (Math.floor(i / side) - middle) * cell),
        intensity: Math.abs(value) / max, value, radius
      }))
    })
    this.sparks = []
    if (this.graph) this.geneticLinks(ctx)
    else for (let l = 0; l < last; l++) this.links(ctx, l)
    // Keep the input grid legible even when many edges cross its cells.
    this.gridEdge = start + span / 2
    ctx.fillStyle = colors.panel
    ctx.fillRect(start - span / 2, center - span / 2, span, span)
    const output = this.values.at(-1)
    const winner = output.some(Boolean) ? output.indexOf(Math.max(...output)) : -1
    ctx.font = (compact ? '10px' : '12px') + ' -apple-system, BlinkMacSystemFont, Arial, sans-serif'
    this.points.forEach((layer, l) => {
      layer.forEach((node, i) => {
        const {x, y, radius, value, intensity} = node
        const selected = l === last && i === winner && !this.reverse
        ctx.beginPath()
        if (!l) {
          ctx.roundRect(x - cell * .44, y - cell * .44, cell * .88, cell * .88, cell * .11)
        } else {
          ctx.arc(x, y, radius, 0, Math.PI * 2)
        }
        ctx.fillStyle = l ? colors.muted : colors.line
        ctx.fill()
        const color = this.reverse ? (value < 0 ? colors.secondary : colors.node) :
          selected ? colors.secondary : l ? colors.node : colors.accent
        if (intensity) {
          ctx.globalAlpha = Math.pow(intensity, .55)
          ctx.shadowColor = color
          ctx.shadowBlur = !l && side > 8 ? 0 : (selected ? 18 : 10) * ratio * intensity
          ctx.fillStyle = color
          ctx.fill()
          ctx.shadowBlur = 0
          ctx.globalAlpha = 1
        }
        if (l) {
          ctx.lineWidth = 1
          ctx.strokeStyle = intensity > .5 ? colors.accent : intensity > .04 ? color : colors.dim
          ctx.stroke()
        }
        if (this.graph?.ids[l]?.[i] === side * side + this.birth) {
          ctx.beginPath()
          ctx.arc(x, y, radius + 4, 0, Math.PI * 2)
          ctx.lineWidth = 2
          ctx.strokeStyle = colors.accent
          ctx.stroke()
        }
        if (l === last) {
          if (selected) {
            ctx.beginPath()
            ctx.arc(x, y, radius + 4, 0, Math.PI * 2)
            ctx.strokeStyle = colors.secondary + '90'
            ctx.stroke()
          }
          ctx.textAlign = 'left'
          ctx.fillStyle = selected ? colors.secondary : colors.soft
          const label = this.classes[i]
          ctx.fillText(label.length === 1 ? label : ['○', '□', '△'][i], x + radius + 9, y + 4)
        }
      })
      ctx.textAlign = 'center'
      ctx.fillStyle = colors.dim
      const small = compact && last > 3
      const label = !l ? side + ' × ' + side : l === last ? (small ? 'Sortie' : 'Softmax') : layer.length + (small ? '' : ' ReLU')
      ctx.fillText(label, xs[l], height - 7)
    })
    this.inspect()
    this.animate(performance.now())
  }

  geneticLinks(ctx) {
    const direct = [], hidden = [], last = this.points.length - 1
    this.graph.links.forEach((edges, l) => {
      for (const { i, dst, j, weight, origin } of edges) {
        const from = this.points[l][i], to = this.points[dst][j]
        const contribution = this.values[l][i] * (this.reverse ? to.value : weight)
        const strength = Math.abs(contribution) * (this.reverse ? 1 : Math.sqrt(to.intensity))
        const group = !l && dst === last ? direct : hidden
        if (origin) {
          const emphasis = origin === 'changed' ? 1 : origin === 'common' ? .025 : .32
          group.push({ from, to, strength: emphasis, color: this.graph.origins[origin] })
        } else {
          group.push({ from, to, strength, color: contribution > 0 ? this.colors.node : this.colors.secondary })
        }
      }
    })
    // Keep skip connections visible while making new paths stand out.
    for (const group of [direct, hidden]) {
      const base = group === direct, faded = base && last > 1
      group.sort((a, b) => b.strength - a.strength)
      const max = this.graph.origins ? 1 : group[0]?.strength || 1
      // The model keeps every edge. Limit the painted bundle for large grids.
      for (let i = Math.min(group.length, 700) - 1; i >= 0; i--) {
        const { from, to, strength, color } = group[i]
        const v = Math.sqrt(strength / max)
        const mid = (from.x + to.x) / 2
        ctx.strokeStyle = strength ? color : this.colors.dim
        ctx.lineWidth = (base ? .55 : 1) + v * (faded ? .48 : 1.45)
        ctx.globalAlpha = this.graph.origins ? (base ? .018 + strength * .44 : .22 + v * .76) :
          base ? (faded ? .016 + v * .16 : .037 + v * .68) : .24 + v * .73
        ctx.beginPath()
        ctx.moveTo(from.x, from.y)
        ctx.bezierCurveTo(mid, from.y, mid, to.y, to.x, to.y)
        ctx.stroke()
        if (!this.graph.origins && strength && i < (faded ? 4 : 18)) {
          this.sparks.push({ from, to, color, phase: i * .273 + (base ? 0 : .38) })
        }
      }
    }
    ctx.globalAlpha = 1
  }

  links(ctx, l) {
    const a = this.points[l], b = this.points[l + 1]
    const draw = (from, to) => {
      const mid = (from.x + to.x) / 2
      ctx.beginPath()
      ctx.moveTo(from.x, from.y)
      ctx.bezierCurveTo(mid, from.y, mid, to.y, to.x, to.y)
      ctx.stroke()
    }
    const side = Math.sqrt(a.length)
    // A restrained sample of inactive connections shows the underlying topology.
    ctx.strokeStyle = this.colors.dim
    ctx.lineWidth = .75
    ctx.globalAlpha = .155
    b.forEach((to, j) => {
      for (let k = 0; k < Math.min(a.length, l ? 8 : 4); k++) {
        const i = l ? (Math.floor(j * a.length / b.length) + k * 5) % a.length : side - 1 + side * ((j + k * 3) % side)
        draw(a[i], to)
      }
    })
    const links = []
    a.forEach((from, i) => {
      if (!this.values[l][i]) return
      b.forEach((to, j) => {
        const value = this.values[l][i] * (this.reverse ? to.value : this.weights[2 * l][i][j])
        const strength = Math.abs(value) * (this.reverse ? 1 : Math.sqrt(to.intensity))
        if (strength) links.push({ from, to, strength, color: value > 0 ? this.colors.node : this.colors.secondary })
      })
    })
    links.sort((x, y) => y.strength - x.strength)
    const count = Math.min(links.length, l ? 96 : 142)
    for (let k = count - 1; k >= 0; k--) {
      const { from, to, color, strength } = links[k]
      const v = Math.pow(strength / links[0].strength, .8)
      ctx.strokeStyle = color
      ctx.globalAlpha = .085 + .76 * v
      ctx.lineWidth = .65 + v * 1.24
      draw(from, to)
      if (k < 11) this.sparks.push({ from, to, color, phase: k * .273 + l * .39 })
    }
    ctx.globalAlpha = 1
  }

  animate(time) {
    if (!this.canvas.clientWidth) return
    const ctx = this.canvas.getContext('2d')
    ctx.clearRect(0, 0, this.width, this.canvas.clientHeight)
    ctx.drawImage(this.base, 0, 0, this.width, this.canvas.clientHeight)
    if (this.motion.matches || !this.sparks.length) return
    for (const {from, to, color, phase} of this.sparks) {
      const progress = (time / 2450 + phase) % 1
      const u = this.reverse ? 1 - progress : progress
      const x = from.x + (to.x - from.x) * (u ** 3 + 1.5 * (1 - u) * u)
      const y = from.y + (to.y - from.y) * u * u * (3 - 2 * u)
      if (x < this.gridEdge) continue
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(x, y, 1.85, 0, 2 * Math.PI)
      ctx.fill()
    }
    this.frameId = requestAnimationFrame(next => this.animate(next))
  }
}
