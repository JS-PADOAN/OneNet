import { spatialTrace } from './evolution.mjs'
import { palette } from './themes.mjs'

// A perspective camera around the unit cube. Keep the image and the class
// labels in screen space so the endpoints remain legible as the cube turns.
function volumeCamera(width, height, yaw, pitch) {
  function rotate({ x, y, z }) {
    x -= .5
    y -= .5
    z -= .5
    const u = x * Math.cos(yaw) - z * Math.sin(yaw)
    const w = z * Math.cos(yaw) + x * Math.sin(yaw)
    const v = y * Math.cos(pitch) + w * Math.sin(pitch)
    const depth = w * Math.cos(pitch) - y * Math.sin(pitch)
    const scale = 3.8 / (3.8 - depth)
    return { x: u * scale, y: v * scale, depth, scale }
  }
  const corners = Array.from({ length: 8 }, (_, i) => rotate({ x: i & 1, y: i >> 1 & 1, z: i >> 2 }))
  const bounds = axis => {
    const values = corners.map(p => p[axis])
    const lo = Math.min(...values), hi = Math.max(...values)
    return { center: (lo + hi) / 2, span: hi - lo }
  }
  const x = bounds('x'), y = bounds('y')
  const size = Math.min(width * .58 / x.span, (height - 28) / y.span)
  const project = p => ({ ...p, x: width * .52 + size * (p.x - x.center), y: height / 2 + size * (p.y - y.center) })
  return { corners: corners.map(project), point: n => project(rotate(n)) }
}

const cellNumber = v => v.toFixed(2).replace('.', ',')

export class SpatialView {
  constructor(get, stopEvolution) {
    this.get = get
    const canvas = this.canvas = get('volume')
    const slider = get('signalTime'), select = get('spaceCell')
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    this.playing = !motion.matches
    this.time = this.playing ? 0 : .5
    this.home()
    motion.onchange = () => { this.playing = !motion.matches; this.paint() }
    get('homeCamera').onclick = () => { this.home(); this.paint() }
    get('signalPlay').onclick = () => {
      stopEvolution()
      this.playing = !this.playing
      if (this.playing && this.time >= +slider.max) this.time = 0
      this.paint()
    }
    const seek = step => {
      stopEvolution()
      // Land between the two endpoints when stepping by hand. Pausing an
      // animation instead keeps the exact position of the moving signals.
      this.time = Math.min(step + .5, +slider.max)
      this.playing = false
      this.paint()
    }
    slider.oninput = () => seek(+slider.value)
    get('signalNext').onclick = () => seek((+slider.value + 1) % (+slider.max + 1))
    select.onchange = () => { stopEvolution(); this.paint() }

    let drag
    canvas.onpointerdown = e => {
      if (!e.isPrimary || e.button !== 0) return
      canvas.setPointerCapture(e.pointerId)
      drag = { x: e.clientX, y: e.clientY, yaw: this.yaw, pitch: this.pitch }
    }
    canvas.onpointermove = e => {
      if (!drag || !canvas.hasPointerCapture(e.pointerId)) return
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y
      if (Math.hypot(dx, dy) < 4 && !drag.moved) return
      drag.moved = true
      this.yaw = drag.yaw - dx * .012
      this.pitch = drag.pitch + dy * .012
      this.paint()
    }
    canvas.onpointerup = e => {
      if (!drag || !canvas.hasPointerCapture(e.pointerId)) return
      if (!drag.moved) {
        const rect = canvas.getBoundingClientRect()
        let id = '', closest = 18
        this.points.forEach((p, i) => {
          const distance = Math.hypot(e.clientX - rect.left - p.x, e.clientY - rect.top - p.y)
          if (distance < closest) {
            closest = distance
            id = String(this.trace.graph.nodes[i].id)
          }
        })
        select.value = select.value === id ? '' : id
        select.onchange()
      }
      drag = null
    }
    canvas.onpointercancel = () => { drag = null }
    canvas.onkeydown = e => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home'].includes(e.key)) return
      e.preventDefault()
      if (e.key === 'Home') this.home()
      this.yaw += .15 * ((e.key === 'ArrowLeft') - (e.key === 'ArrowRight'))
      this.pitch += .15 * ((e.key === 'ArrowDown') - (e.key === 'ArrowUp'))
      this.paint()
    }
    new ResizeObserver(() => this.paint()).observe(canvas)
    document.addEventListener('visibilitychange', () => this.paint())
    const observer = new MutationObserver(() => this.paint())
    for (const dialog of document.querySelectorAll('dialog')) observer.observe(dialog, { attributes: true, attributeFilter: ['open'] })
  }

  home() {
    this.yaw = 1.23
    this.pitch = .3
  }

  clear() {
    cancelAnimationFrame(this.frame)
    this.trace = this.member = null
    this.time = this.playing ? 0 : .5
  }

  display(member, image, classes, evolving, phase) {
    const trace = this.trace = spatialTrace(member, image, phase)
    this.classes = classes
    this.blank = !image.some(Boolean)
    const slider = this.get('signalTime'), select = this.get('spaceCell')
    if (member !== this.member) {
      const current = select.value
      select.replaceChildren(new Option('Tous les neurones', ''), ...trace.graph.nodes.map(n => new Option('Neurone N' + n.id, n.id)))
      select.value = [...select.options].some(o => o.value === current) ? current : ''
      this.member = member
    }
    // Keep the clock moving during fast generational playback. A new
    // drawing or a manually chosen individual starts at the input plane.
    slider.max = member.cycles + 1
    if (this.blank) this.time = 0
    else if (!this.playing) this.time = Math.min(this.time, +slider.max)
    else if (!evolving) this.time = 0
    else this.time %= member.cycles + 2
    for (const id of ['signalPlay', 'signalTime', 'signalNext', 'signalSpeed']) this.get(id).disabled = this.blank
    this.paint(evolving)
    return trace
  }

  paint(continuous = false) {
    cancelAnimationFrame(this.frame)
    const { canvas, trace, get } = this
    if (!trace || !canvas.clientWidth || document.hidden) return
    this.colors = palette()
    this.width = canvas.clientWidth
    this.height = canvas.clientHeight
    const ratio = Math.min(devicePixelRatio || 1, 2)
    if (canvas.width !== Math.round(this.width * ratio) || canvas.height !== Math.round(this.height * ratio)) {
      canvas.width = Math.round(this.width * ratio)
      canvas.height = Math.round(this.height * ratio)
    }
    this.ctx = canvas.getContext('2d')
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    this.camera = volumeCamera(this.width, this.height, this.yaw, this.pitch)
    this.points = trace.graph.nodes.map(this.camera.point)
    this.selected = trace.graph.nodes.findIndex(n => n.id === +get('spaceCell').value)
    const play = get('signalPlay')
    play.querySelector('use').setAttribute('href', this.playing ? '#pause' : '#start')
    play.querySelector('span').textContent = this.playing ? 'Pause' : 'Lire'
    play.setAttribute('aria-label', this.playing ? 'Suspendre les signaux' : 'Lire les signaux')
    this.step = -1
    if (!continuous || !this.previous) this.previous = performance.now()
    const moving = this.playing && !this.blank && !document.querySelector('dialog[open]')
    const tick = time => {
      if (moving) {
        const dt = Math.max(0, Math.min(100, time - this.previous))
        this.time = (this.time + dt * +get('signalSpeed').value / 650) % (trace.graph.cycles + 2)
      }
      this.previous = time
      const step = Math.floor(this.time)
      if (step !== this.step) this.stage(step)
      this.draw(this.time - step)
      if (moving) this.frame = requestAnimationFrame(tick)
    }
    tick(performance.now())
  }

  stage(step) {
    this.step = step
    const { graph, frames, wiring, image } = this.trace
    const { get, selected, width, height, points, classes } = this
    const { cycles, nodes } = graph
    const state = this.state = frames[Math.min(step, cycles) - 1] ?? new Float64Array(nodes.length)
    const name = this.blank ? 'En attente' : !step ? 'Entrée' : step > cycles ? 'Sortie finale' : 'Cycle ' + step + ' / ' + cycles
    get('signalStage').textContent = name
    get('signalTime').value = step
    get('signalTime').setAttribute('aria-valuetext', name)
    get('activityCount').textContent = state.filter(v => v > 0).length + ' / ' + nodes.length + ' actifs'
    const n = nodes[selected]
    get('cellDetail').textContent = n ?
      'N' + n.id + ' · activité ' + cellNumber(state[selected]) + ' · seuil ' + cellNumber(n.threshold) +
      ' · mémoire ' + cellNumber(n.memory) + ' · plasticité ' + cellNumber(n.plasticity) +
      ' · (x, y, z) = (' + [n.x, n.y, n.z].map(cellNumber).join(' · ') + ')' :
      'Glisse pour tourner le réseau. Sélectionne un neurone pour suivre son activité.'
    const side = Math.sqrt(image.length), cell = this.cell = Math.min(width * .16, 106) / side
    const stride = Math.min(32, (height - 28) / classes.length)
    this.outputs = classes.map((_, i) => ({
      x: width - (classes.length === 3 ? 56 : 27), y: height / 2 + stride * (i - (classes.length - 1) / 2)
    }))
    this.pixels = Array.from(image, (_, k) => ({
      x: width * .105 + (k % side - (side - 1) / 2) * cell,
      y: height / 2 + (Math.floor(k / side) - (side - 1) / 2) * cell
    }))
    // Rank actual signed contributions only when the cycle changes.
    const feed = [], recurrent = [], output = []
    const link = (group, a, b, value, i, j) => {
      if (selected < 0 || selected === i || selected === j) group.push({ a, b, value, strength: Math.abs(value) })
    }
    wiring.pixelTargets.forEach((target, k) => {
      const source = k >> 1
      link(feed, this.pixels[source], points[target], image[source] * wiring.pixelWeights[k], target)
    })
    wiring.sources.forEach((source, k) => {
      const target = Math.floor(k / 3)
      link(recurrent, points[source], points[target], state[source] * wiring.weights[k], target, source)
    })
    nodes.forEach((node, i) => {
      node.out.forEach((w, j) => link(output, points[i], this.outputs[j], state[i] * w, i))
    })
    this.paths = []
    for (const group of [feed, recurrent, output]) {
      const active = !step ? group === feed : step < cycles ? group === recurrent : group === output
      group.sort((a, b) => b.strength - a.strength)
      const limit = active ? 36 : 14
      for (let k = 0; k < Math.min(limit, group.length); k++) {
        const l = group[k]
        const power = group[0].strength ? Math.sqrt(l.strength / group[0].strength) : 0
        this.paths.push({ ...l, power, active, pulse: active && k < 18 && step <= cycles && power > 0 })
      }
    }
    this.paths.sort((a, b) => Number(a.active) - Number(b.active) || a.power - b.power)
  }

  draw(progress) {
    const { ctx, width, height, colors: c, trace, selected, points, state, cell, step } = this
    const { corners } = this.camera
    const line = (a, b, color, size, alpha) => {
      ctx.globalAlpha = alpha
      ctx.strokeStyle = color
      ctx.lineWidth = size
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
      ctx.stroke()
    }
    const dot = (p, r, color, alpha = 1) => {
      ctx.globalAlpha = alpha
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(p.x, p.y, r, 0, 2 * Math.PI)
      ctx.fill()
    }
    ctx.clearRect(0, 0, width, height)
    ctx.lineJoin = ctx.lineCap = 'round'
    ctx.beginPath()
    for (const i of [2, 3, 7, 6]) ctx.lineTo(corners[i].x, corners[i].y)
    ctx.fillStyle = c.muted
    ctx.globalAlpha = .64
    ctx.fill()
    corners.forEach((corner, i) => {
      for (const mask of [1, 2, 4]) if (!(i & mask)) line(corner, corners[i | mask], c.dim, 1, .32)
      dot(corner, 1.65, c.dim, .48)
    })
    // Project the cells onto the floor to make the depth and rotation legible.
    ctx.setLineDash([2, 4])
    points.forEach((p, i) => {
      if (selected >= 0 && selected !== i) return
      const ground = this.camera.point({ ...trace.graph.nodes[i], y: 1 })
      line(p, ground, c.dim, .85, .3)
      dot(ground, 2, c.dim, .21)
    })
    ctx.setLineDash([])
    for (const path of this.paths) {
      const { a, b, value, power, active, pulse } = path
      const color = value < 0 ? c.secondary : c.node
      line(a, b, active && power ? color : c.dim, active ? .7 + power * 1.75 : .75,
        active && power ? .18 + power * .62 : .13)
      if (pulse) {
        const x = a.x + (b.x - a.x) * progress, y = a.y + (b.y - a.y) * progress
        dot({ x, y }, 3 + power * 3, color, .18)
        dot({ x, y }, 1.4 + power * 1.4, color)
      }
    }
    const span = cell * Math.sqrt(trace.image.length), cx = width * .105, cy = height / 2
    ctx.globalAlpha = 1
    ctx.fillStyle = c.muted
    ctx.beginPath()
    ctx.roundRect(cx - span / 2 - 4, cy - span / 2 - 4, span + 8, span + 8, 6)
    ctx.fill()
    ctx.fillStyle = c.ink
    this.pixels.forEach((p, i) => {
      ctx.globalAlpha = .045 + .955 * trace.image[i]
      ctx.fillRect(p.x - cell * .46, p.y - cell * .46, cell * .92, cell * .92)
    })
    ctx.font = '12px system-ui'
    ctx.textAlign = 'center'
    ctx.globalAlpha = 1
    ctx.fillStyle = c.dim
    ctx.fillText('Entrée', cx, cy + span / 2 + 22)
    const radius = Math.max(4, Math.min(9.5, width / 72))
    const order = points.map((_, i) => i).sort((a, b) => (a === selected) - (b === selected) || points[a].depth - points[b].depth)
    for (const i of order) {
      const p = points[i], v = state[i], n = trace.graph.nodes[i]
      const r = radius * p.scale * (.88 + .35 * v)
      const memory = (n.memory + n.plasticity * v) * v
      if (v) dot(p, r * 2.15, c.node, v * .12)
      if (memory && step < trace.graph.cycles) {
        ctx.globalAlpha = .65
        ctx.strokeStyle = memory > 0 ? c.node : c.secondary
        ctx.lineWidth = 1 + 2 * Math.abs(memory)
        ctx.beginPath()
        ctx.arc(p.x, p.y, r + 3 + progress * 3, 0, 2 * Math.PI)
        ctx.stroke()
      }
      dot(p, r + (i === selected ? 3 : 1), i === selected ? c.ink : c.panel)
      dot(p, r, v ? c.accent : c.dim, .69 + v * .31)
      dot(p, r - 1.3, c.panel)
      if (v) dot(p, Math.max(1.5, (r - 1.35) * Math.sqrt(v)), c.node)
      if (i === selected) {
        ctx.fillStyle = c.ink
        ctx.fillText('N' + n.id, p.x, p.y < 30 ? p.y + r + 16 : p.y - r - 7)
      }
    }
    ctx.textAlign = 'left'
    this.outputs.forEach((p, i) => {
      const visible = step > trace.graph.cycles, winner = visible && i === trace.prediction
      dot(p, winner ? 8 : 5, winner ? c.accent : c.dim)
      dot(p, winner ? 6.8 : 4, c.panel)
      if (visible) dot(p, 1 + Math.sqrt(trace.probabilities[i]) * (winner ? 5 : 3), c.node)
      ctx.fillStyle = winner ? c.accent : c.soft
      ctx.font = (winner ? 'bold ' : '') + (width < 400 ? 10 : 12) + 'px system-ui'
      ctx.fillText(this.classes[i], p.x + 10, p.y + 4, width - p.x - 11)
    })
  }
}
