import { decodeCascade, cascadeTrace, quantizedCascade } from './cascade.mjs'
import { normalize } from './network.mjs'
import { Drawing } from './drawing.mjs'
import { palette } from './themes.mjs'

// The overview groups dense neurons by position. The inspector below it
// retains every activation, including every pooled convolution channel.
function denseOverview(ctx, stage, step, color, theme) {
  const count = stage.layers.length + 1
  const columns = []
  for (let l = 0; l < count; l++) {
    const n = l ? stage.layers[l - 1].bias.length : stage.layers[0].weights.length / stage.layers[0].bias.length
    const values = step?.layers[l].values
    const rows = l === 0 ? 9 : l === count - 1 ? 10 : n === 48 ? 11 : 8
    const x = 14 + l * 122 / (count - 1)
    const group = Array.from({ length: rows }, (_, i) => {
      const first = Math.floor(i * n / rows), last = Math.floor((i + 1) * n / rows)
      let value = 0
      if (step) {
        if (l === count - 1) value = Math.exp(values[i] - values[step.digit])
        else for (let j = first; j < last; j++) value += values[j]
      }
      return { x, y: 58 + (i - (rows - 1) / 2) * 10, value, first, last }
    })
    const max = Math.max(.00001, ...group.map(p => p.value))
    group.forEach(p => { p.activity = p.value / max })
    columns.push(group)
  }
  ctx.strokeStyle = color
  for (let l = 1; l < columns.length; l++) {
    const layer = stage.layers[l - 1]
    const edges = []
    let max = 0
    for (const a of columns[l - 1]) {
      for (const b of columns[l]) {
        let signal = 0
        if (step) {
          for (let i = a.first; i < a.last; i++) {
            for (let j = b.first; j < b.last; j++) {
              signal += Math.abs(step.layers[l - 1].values[i] * layer.weights[i * layer.bias.length + j]) *
                (l === 1 && stage.scales ? 255 * stage.scales[j] : 1)
            }
          }
        }
        max = Math.max(max, signal)
        edges.push({ a, b, signal })
      }
    }
    for (const { a, b, signal } of edges) {
      const strength = max ? signal / max * (.3 + .7 * b.activity) : 0
      ctx.globalAlpha = .075 + .65 * strength
      ctx.lineWidth = .65 + strength * 1.15
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
      ctx.stroke()
    }
  }
  for (const column of columns) {
    for (const p of column) {
      ctx.globalAlpha = 1
      ctx.fillStyle = theme.panel
      ctx.beginPath()
      ctx.arc(p.x, p.y, 3.1 + p.activity, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = color
      ctx.globalAlpha = .09 + .91 * Math.sqrt(p.activity)
      ctx.fill()
      ctx.lineWidth = 1.2
      ctx.globalAlpha = .52 + .48 * p.activity
      ctx.stroke()
    }
  }
}

// Project the actual training coordinates, including the previous block.
// For legibility draw the two strongest incoming signals per active neuron.
function spatialOverview(ctx, stage, previous, step, color, theme, angle) {
  const c = Math.cos(angle), s = Math.sin(angle)
  function project([x, y, z]) {
    const depth = (z - .5) * c - (x - .5) * s
    return { x: 75 + 91 * ((x - .5) * c + (z - .5) * s),
      y: 58 + 76 * (y - .5) - 23 * depth, depth }
  }
  function line(a, b) {
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
    ctx.stroke()
  }
  const corners = Array.from({ length: 8 }, (_, i) => project([i & 1, (i >> 1) & 1, i >> 2]))
  ctx.strokeStyle = theme.dim
  ctx.globalAlpha = .45
  ctx.lineWidth = .85
  corners.forEach((v, i) => {
    for (const bit of [1, 2, 4]) if (!(bit & i)) line(v, corners[i | bit])
  })
  const n = stage.side, border = (14 - n + 1) / 2
  const sensors = Array.from({ length: n * n }, (_, i) =>
    [0, (Math.floor(i / n) + border) / 14, (i % n + border) / 14])
  let sources = [...sensors, ...(previous?.coords?.at(-1) ?? [])].map(project)
  const nodes = [], signals = []
  for (const [l, positions] of stage.coords.entries()) {
    const targets = positions.map(project)
    const input = step?.layers[l].values, output = step?.layers[l + 1].values
    const peak = output ? Math.max(...output, 1e-8) : 1
    targets.forEach((point, j) => {
      const active = output ? output[j] / peak : 0
      nodes.push({ ...point, active })
      if (!active) return
      let a = 0, b = 0, first, second
      for (let i = 0; i < sources.length; i++) {
        const v = Math.abs(input[i] * stage.layers[l].weights[i * targets.length + j])
        if (v > a) { b = a; second = first; a = v; first = sources[i] }
        else if (v > b) { b = v; second = sources[i] }
      }
      if (first) signals.push([first, point, active])
      if (second) signals.push([second, point, active * b / a])
    })
    sources = targets
  }
  ctx.strokeStyle = color
  for (const [a, b, strength] of signals) {
    ctx.globalAlpha = .1 + .6 * strength
    ctx.lineWidth = .6 + strength
    line(a, b)
  }
  for (const { x, y, depth, active } of nodes.sort((a, b) => b.depth - a.depth)) {
    ctx.beginPath()
    ctx.arc(x, y, 1.65 + 2.1 * Math.sqrt(active) - .6 * depth, 0, Math.PI * 2)
    ctx.fillStyle = theme.panel
    ctx.globalAlpha = 1
    ctx.fill()
    ctx.fillStyle = color
    ctx.globalAlpha = .18 + .82 * Math.sqrt(active)
    ctx.fill()
    ctx.globalAlpha = .52 + .48 * active
    ctx.lineWidth = .8
    ctx.stroke()
  }
}

// Draw stacked, oblique planes. The front plane shows the most active map.
function convOverview(ctx, step, color, theme, refine) {
  ctx.strokeStyle = color
  ctx.lineWidth = 1.2
  const planes = refine ? [[0, 14, 38, 4], [1, 88, 30, 5]] :
    [[0, 5, 37, 1], [1, 49, 31, 4], [2, 96, 24, 5]]
  for (const [i, x, size, depth] of planes) {
    const map = step?.layers[i]
    let channel = 0, max = 0
    if (map) map.values.forEach((v, k) => {
      if (v > max) { channel = k % map.channels; max = v }
    })
    for (let d = depth - 1; d >= 0; d--) {
      ctx.save()
      ctx.translate(x + 4 * d, 58 - 3 * d)
      ctx.transform(.88, .43, 0, 1.48, 0, -.95 * size)
      ctx.fillStyle = theme.panel
      ctx.fillRect(0, 0, size, size)
      ctx.fillStyle = color
      ctx.globalAlpha = d ? .21 : .08
      ctx.fillRect(0, 0, size, size)
      ctx.globalAlpha = .8
      ctx.strokeRect(0, 0, size, size)
      if (!d && max) {
        const unit = size / map.side
        for (let p = 0; p < map.side ** 2; p++) {
          ctx.globalAlpha = map.values[p * map.channels + channel] / max
          ctx.fillRect(p % map.side * unit, Math.floor(p / map.side) * unit, unit, unit)
        }
      }
      ctx.restore()
    }
    if (i + 1 < planes.length) {
      ctx.globalAlpha = .48
      for (const dy of [-1, 1]) {
        ctx.beginPath()
        ctx.moveTo(x + .88 * size, 58 + dy * size * .5)
        ctx.lineTo(planes[i + 1][1], 58 + dy * 11)
        ctx.stroke()
      }
      ctx.globalAlpha = 1
    }
  }
}

function paintStage(canvas, stage, step, theme, previous, angle) {
  const ctx = canvas.getContext('2d')
  ctx.setTransform(2, 0, 0, 2, 0, 0)
  ctx.clearRect(0, 0, 150, 116)
  ctx.save()
  const color = !step ? theme.dim : step.stop ? theme.secondary : theme.accent
  if (stage.coords) spatialOverview(ctx, stage, previous, step, color, theme, angle)
  else if (stage.layers[0].stride) convOverview(ctx, step, color, theme, stage.block === 'refine')
  else denseOverview(ctx, stage, step, color, theme)
  ctx.restore()
}

function paintFeatures(parent, layers, theme) {
  parent.replaceChildren()
  const features = layers.slice(0, -1)
  const { hidden, side: size } = features[0]
  if (hidden) {
    features[0] = { ...features[0], values: features[0].values.subarray(0, size * size) }
    features.splice(1, 0, { values: hidden })
  }
  features.forEach(({ side, channels, values }, i) => {
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')
    const tile = side || 1, n = channels || values.length
    const columns = side ? n === 1 ? 1 : n === 12 ? 4 : 6 : 8
    const rows = Math.ceil(n / columns)
    const gap = side ? 3 : 1
    const span = tile * 4 + gap
    canvas.width = span * columns - gap
    canvas.height = span * rows - gap
    const isImage = !i && n === 1
    ctx.fillStyle = isImage ? getComputedStyle(document.documentElement).getPropertyValue('--chalk') : theme.muted
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = isImage ? '#fffaf2' : theme.secondary
    const max = isImage ? 1 : Math.max(...values, 1e-8)
    for (let k = 0; k < values.length; k++) {
      const c = k % n, p = Math.floor(k / n)
      ctx.globalAlpha = Math.sqrt(values[k] / max)
      ctx.fillRect(c % columns * span + p % tile * 4,
        Math.floor(c / columns) * span + Math.floor(p / tile) * 4, 4, 4)
    }
    const group = document.createElement('div')
    const label = !i ? isImage ? 'Entrée' : 'Cartes reprises' :
      side ? 'Convolution ' + i : values === hidden ? 'Reprise' : 'Couche ' + (hidden ? i - 1 : i)
    const shape = !side ? n + ' neurones' : (n === 1 ? '' : n + ' × ') + side + ' × ' + side
    const caption = document.createElement('small')
    caption.textContent = shape
    canvas.setAttribute('aria-label', label + ' · ' + shape)
    group.append(label, canvas, caption)
    parent.append(group)
  })
}

const casNumber = (x, places = 0) => x.toLocaleString('fr-FR', {
  minimumFractionDigits: places, maximumFractionDigits: places
})

function paintLogits(canvas, step, theme) {
  const ctx = canvas.getContext('2d')
  ctx.setTransform(2, 0, 0, 2, 0, 0)
  ctx.clearRect(0, 0, 300, 115)
  const min = Math.min(0, ...step.scores), max = Math.max(0, ...step.scores)
  const unit = 80 / (max - min || 1), base = 6 + max * unit
  ctx.fillStyle = theme.dim
  ctx.fillRect(0, base, 300, 1)
  ctx.textAlign = 'center'
  for (let i = 0; i < 10; i++) {
    const x = 30 * i + 15
    ctx.fillStyle = i === step.digit ? theme.secondary : i === step.runner ? theme.accent : theme.dim
    ctx.globalAlpha = i === step.digit || i === step.runner ? 1 : .36
    ctx.fillRect(x - 9, base, 18, -step.scores[i] * unit)
    ctx.globalAlpha = 1
    ctx.font = (i === step.digit || i === step.runner ? 'bold ' : '') + '15px system-ui'
    ctx.fillText(i, x, 109)
  }
  const scores = Array.from(step.scores, (v, i) => i + ' → ' + casNumber(v, 3)).join(' · ')
  canvas.setAttribute('aria-label', scores)
  canvas.title = scores
}

const cascadeLinks = { cascade: '#cascade', cascade8: '#cascade-8', classic: '#sorties', spatial: '#sorties-3d' }

export function cascadeRoute() {
  return Object.keys(cascadeLinks).find(key => cascadeLinks[key] === location.hash)
}

export class CascadeView {
  constructor(get, loadMnist) {
    this.get = get
    this.loadMnist = loadMnist
    this.pad = new Drawing(get('casPad'), null, image => {
      this.index = null
      this.show(image)
    }, () => this.pause())
    this.pad.side = 28
    get('casClear').onclick = () => {
      this.index = null
      this.pad.clear()
      this.show(null)
    }
    get('casPrev').onclick = () => this.example((this.index ?? 0) - 1)
    get('casNext').onclick = () => this.example((this.index ?? -1) + 1)
    const index = get('casIndex')
    index.onchange = () => {
      if (index.value && index.checkValidity()) this.example(index.valueAsNumber - 1)
      else index.value = this.index + 1
    }
    index.onkeydown = event => {
      if (event.key === 'Enter') index.blur()
    }
    get('casEasy').onclick = () => this.find(1)
    get('casDeep').onclick = () => this.find(this.model.stages.length)
    get('casWrong').onclick = () => this.find(0)
    get('casExit').onclick = () => this.find(this.selected + 1)
    get('casPlay').onclick = () => this.timer ? this.pause() : this.play()
    this.dataset = 'test'
    for (const button of get('casModels').children) {
      button.onclick = () => this.select(button.dataset.model)
    }
    for (const button of get('casSets').children) {
      button.onclick = () => {
        this.dataset = button.dataset.set
        this.benchmark()
      }
    }
    get('casAngle').oninput = () => this.paint()
    this.controls(false)
  }

  controls(ready) {
    for (const id of ['casEasy', 'casDeep', 'casWrong', 'casPlay']) this.get(id).disabled = !ready
  }

  async enter() {
    const get = this.get
    get('cascadeLab').hidden = false
    get('cascadeMode').setAttribute('aria-pressed', true)
    const key = cascadeRoute() || this.key || 'cascade'
    if (this.model) return this.select(key)
    if (this.loading) return
    this.loading = true
    try {
      this.data = await this.loadMnist()
      const cascade = decodeCascade(JSON.parse(get('cascadeModel').textContent))
      this.models = { cascade, cascade8: quantizedCascade(cascade),
        classic: decodeCascade({ stages: cascade.early.classic }),
        spatial: decodeCascade({ stages: cascade.early.spatial }) }
      this.controls(true)
      this.select(cascadeRoute() || key)
      get('casLoading').hidden = true
      get('casContent').hidden = false
      this.find(this.model.stages.length)
    } catch (error) {
      this.model = null
      get('casLoading').textContent = 'Chargement impossible. Ferme puis rouvre la vue avec un navigateur récent.'
      console.error(error)
    } finally { this.loading = false }
  }

  select(key) {
    const get = this.get
    if (!get('cascadeLab').hidden && location.hash !== cascadeLinks[key]) {
      history.replaceState(null, '', cascadeLinks[key])
    }
    if (this.key === key) return this.paint()
    this.key = key
    this.model = this.models[key]
    this.early = !!this.model.stages[0].block
    const spatial = key === 'spatial'
    for (const b of get('casModels').children) b.setAttribute('aria-pressed', b.dataset.model === key)
    get('casHeading').textContent = { cascade: 'Cascade MNIST', cascade8: 'Cascade MNIST · 8 bits',
      classic: 'Sorties anticipées · Classique', spatial: 'Sorties anticipées · 3D' }[key]
    get('casIntro').textContent = this.early ?
      'Un seul réseau poursuit le calcul si les deux premiers scores sont trop proches.' :
      'Chaque réseau repart du dessin si le précédent hésite.'
    get('casMethod').textContent = spatial ? 'Voisinage 3D · Projection 8 bits' :
      this.early ? 'Activations partagées · Projection 8 bits' :
      'Réseaux indépendants · Projection ' + (key === 'cascade' ? '32 bits' : '8 bits')
    get('casRotation').hidden = !spatial
    get('casDeep').querySelector('span').textContent = this.early ? 'Toutes les sorties' : 'Les 5 réseaux'
    this.buttons = this.model.stages.map((stage, i) => {
      const button = document.createElement('button')
      button.className = 'cas-stage'
      const kind = stage.coords ? 'Volume 3D' : stage.block === 'refine' ? 'Affinage' :
        stage.epoch ? 'Convolution' : 'Dense'
      button.title = 'Voir le calcul de l’étape ' + (i + 1) +
        (stage.threshold ? ' · seuil ' + casNumber(stage.threshold, 6) : ' · décision finale')
      button.innerHTML = `<span class="cas-name"><b>${i + 1}</b>${kind}</span>
        <canvas width="300" height="232" aria-hidden="true"></canvas>
        <span class="cas-vote"></span><span class="cas-margin"></span><i><i></i></i>
        <svg aria-hidden="true"><use href="#arrow"/></svg>`
      button.onclick = () => {
        this.pause()
        this.visible = this.trace?.steps.length ?? 0
        this.selected = i
        this.paint()
      }
      return button
    })
    get('casStages').style.setProperty('--stage-count', this.buttons.length)
    get('casStages').replaceChildren(...this.buttons)
    this.benchmark()
    this.show(this.input)
  }

  leave() {
    this.pause()
    this.get('cascadeLab').hidden = true
    this.get('cascadeMode').setAttribute('aria-pressed', false)
  }

  example(index) {
    const n = this.data.samples.length
    this.index = (index + n) % n
    this.get('casIndex').value = this.index + 1
    const input = normalize(this.data.samples[this.index])
    this.pad.show(input)
    this.show(input)
  }

  // Search by the actual prediction and exit. Labels are only used to
  // select examples for the demo, never as input to a network.
  find(exit) {
    const { samples, labels } = this.data
    const start = this.index ?? -1
    for (let offset = 1; offset <= samples.length; offset++) {
      const i = (start + offset) % samples.length
      const t = cascadeTrace(this.model, normalize(samples[i]))
      const correct = t.prediction === labels[i]
      if (exit ? correct && t.steps.length === exit : !correct) return this.example(i)
    }
  }

  show(input) {
    this.pause()
    this.input = input
    this.trace = input?.some(Boolean) ? cascadeTrace(this.model, input) : null
    this.visible = this.trace?.steps.length ?? 0
    this.selected = Math.max(0, this.visible - 1)
    this.get('casPlay').disabled = !this.trace
    this.paint()
  }

  play() {
    const count = this.trace.steps.length
    if (this.visible === count) this.visible = 0
    const advance = () => {
      this.selected = this.visible++
      if (this.visible < count) this.timer = setTimeout(advance, 1150)
      else this.timer = null
      this.paint()
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        this.buttons[this.selected].querySelector('canvas').animate([
          { opacity: .14, clipPath: 'inset(0 100% 0 0)' },
          { opacity: 1, clipPath: 'inset(0 0 0 0)' }
        ], { duration: 510, easing: 'ease-out' })
      }
    }
    advance()
  }

  pause() {
    clearTimeout(this.timer)
    this.timer = null
    this.playLabel()
  }

  playLabel() {
    const button = this.get('casPlay')
    button.querySelector('use').setAttribute('href', this.timer ? '#pause' : '#start')
    button.querySelector('span').textContent = this.timer ? 'Pause' :
      this.visible < this.trace?.steps.length ? 'Reprendre' : 'Rejouer'
  }

  paint() {
    if (!this.model || this.get('cascadeLab').hidden) return
    const colors = palette(), get = this.get
    this.playLabel()
    const steps = this.trace?.steps ?? []
    const complete = this.visible === steps.length
    const last = steps[this.visible - 1]
    this.buttons.forEach((button, i) => {
      const stage = this.model.stages[i], step = i < this.visible ? steps[i] : null
      button.dataset.status = !step ? 'off' : step.stop ? 'exit' : 'pass'
      button.setAttribute('aria-pressed', i === this.selected)
      paintStage(button.querySelector('canvas'), stage, step, colors, this.model.stages[i - 1],
        get('casAngle').valueAsNumber * Math.PI / 180)
      button.querySelector('.cas-vote').textContent = step
        ? (step.stop ? 'Retient le ' : 'Propose le ') + step.digit
        : complete && this.trace ? 'Non sollicité' : 'En attente'
      button.querySelector('.cas-margin').textContent = !step ? casNumber(stage.macs) + ' MAC' :
        stage.threshold ? 'Écart ' + casNumber(step.gap, 2) + ' / ' + casNumber(stage.threshold, 2) : 'Sans seuil'
      const ratio = !step ? 0 : step.stop ? 1 : step.gap / stage.threshold
      button.querySelector('i i').style.width = ratio * 100 + '%'
    })
    const known = this.index != null
    get('casSample').hidden = !known
    get('casPersonal').hidden = known
    get('casDigit').textContent = last?.stop ? last.digit : complete ? '—' : '…'
    const target = known ? this.data.labels[this.index] : null
    const wrong = last?.stop && known && target !== last.digit
    get('casTruth').classList.toggle('cas-miss', !!wrong)
    get('casTruth').textContent = !last ? 'En attente' : !complete ? 'En cours' :
      !known ? 'Dessin libre' : (wrong ? 'Erreur' : 'Correct') + ' · Cible ' + target
    get('casRoute').textContent = !last ? 'Trace un chiffre de 0 à 9' :
      !complete ? 'Lecture · étape ' + this.visible :
      this.early ? 'Sortie ' + this.visible + ' sur ' + this.buttons.length :
      this.visible === 1 ? '1 réseau sollicité sur 5' : this.visible + ' réseaux sollicités sur 5'
    get('casMacs').textContent = casNumber(last?.macs ?? 0) + ' MAC'
    const full = this.models.cascade.comparison.test[this.key].max_macs
    get('casRatio').textContent = !last ? '' : !complete ? 'Calcul en cours' : last.macs === full ?
      'Chemin complet' : casNumber(100 * (1 - last.macs / full), 1) + ' % des MAC évitées'
    get('casRatio').title = 'Chemin complet de ce modèle · ' + casNumber(full) + ' MAC'
    this.detail(steps[this.selected], colors)
  }

  detail(step, colors) {
    const get = this.get, i = this.selected, stage = this.model.stages[i]
    const kind = stage.coords ? 'Voisinage 3D' : stage.block === 'refine' ? 'Affinage' :
      stage.epoch ? 'Convolution' : 'Couches denses'
    get('casTitle').textContent = (this.early ? 'Sortie ' : 'Réseau ') + (i + 1) + ' · ' + kind
    get('casStageCost').textContent = casNumber(stage.macs) + ' MAC'
    const { exits, n } = this.models.cascade.comparison.test[this.key]
    get('casFrequency').textContent = 'Décision finale sur ' + casNumber(exits[i]) + ' des ' + casNumber(n) + ' images de test'
    const reuse = get('casReuse')
    reuse.hidden = !step
    if (stage.block === 'refine') reuse.textContent =
      'Les 12 cartes de la première convolution sont réutilisées. Les scores précédents contribuent à hauteur de 10 %.'
    else if (stage.block === 'conv') reuse.textContent =
      'La convolution reprend la grille 14 × 14 et ajoute 10 % des scores précédents aux siens.'
    else if (stage.block === 'dense') reuse.textContent = i ?
      'Les ' + this.model.stages[i - 1].layers.at(-2).bias.length + ' activations précédentes complètent les ' +
      stage.side ** 2 + ' pixels de la grille partagée.' :
      'La grille 14 × 14 est calculée une fois. Le réseau commence par les 100 pixels du centre.'
    else reuse.textContent = (i ? 'Nouvelle lecture du dessin' : 'Dessin d’origine') + ' · ' +
      (stage.mode === 'avg' ? 'Moyenne des carrés de 2 × 2 pixels' : 'Pixel supérieur gauche de chaque carré de 2 × 2')
    get('casAnalysis').hidden = !step
    if (!step) {
      get('casExplanation').textContent = this.trace ?
        'La décision a été prise à l’étape ' + this.visible + '. Aucun calcul ici pour ce dessin.' :
        'Dessine un chiffre ou choisis un exemple pour voir les activations.'
      return
    }
    paintFeatures(get('casFeatures'), step.layers, colors)
    paintLogits(get('casLogits'), step, colors)
    const describe = digit => digit + ' (' + casNumber(step.scores[digit], 3) + ')'
    const why = !stage.threshold ? 'Cette dernière étape tranche sans seuil.' :
      'L’écart de ' + casNumber(step.gap, 3) + (step.stop ? ' atteint le seuil de ' : ' reste sous le seuil de ') +
      casNumber(stage.threshold, 3) + (step.stop ? '. Le calcul s’arrête.' :
        this.early ? '. Le calcul continue dans le même réseau.' : '. Le réseau suivant prend le relais.')
    get('casExplanation').textContent = 'Le ' + describe(step.digit) + ' devance le ' + describe(step.runner) + '. ' + why
  }

  benchmark() {
    const get = this.get, { comparison } = this.models.cascade
    const results = comparison[this.dataset], ref = results.cascade.microjoules
    const saving = 100 * (1 - results[this.key].microjoules / ref)
    for (const b of get('casSets').children) b.setAttribute('aria-pressed', b.dataset.set === this.dataset)
    get('casSaving').textContent = this.key === 'cascade' ? 'Référence' : '−' + casNumber(saving, 1) + ' %'
    get('casSaving').title = 'Par rapport à la cascade 32 bits'
    get('casBenchRows').replaceChildren()
    for (const button of get('casModels').children) {
      const name = button.dataset.model, result = results[name]
      const row = document.createElement('button')
      row.setAttribute('aria-pressed', name === this.key)
      row.onclick = () => this.select(name)
      row.title = casNumber(result.correct) + ' / ' + casNumber(result.n) + ' · ' +
        casNumber(result.mean_macs) + ' MAC en moyenne'
      row.innerHTML = `<strong>${button.textContent}</strong>
        <span>${casNumber(100 * result.correct / result.n, result.n === 250 ? 0 : 2)} %</span>
        <b>${casNumber(result.microjoules, 3)} µJ</b>
        <span class="cas-meter"><i style="width:${100 * result.microjoules / ref}%"></i></span>`
      get('casBenchRows').append(row)
    }
    get('casBenchNote').textContent = 'Économie face à la cascade 32 bits. Médiane de 30 mesures CPU en C++ sur Apple M4. ' +
      (this.dataset === 'test' ? 'Écart peu concluant entre classique et cascade 8 bits.' :
        'Ces 250 dessins ont servi à régler les seuils.')
    const validation = comparison.validation[this.key], test = comparison.test[this.key]
    get('casValidation').textContent = 'Validation OneNet · ' + validation.correct + ' / ' + validation.n +
      '   ·   Test indépendant · ' + casNumber(test.correct) + ' / ' + casNumber(test.n)
  }
}
