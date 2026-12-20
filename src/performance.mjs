import { assess, lessonChanges, matchingInputs } from './evolution.mjs'
import { palette } from './themes.mjs'
import { drawThumbnail } from './drawing.mjs'

const chartLeft = 42, chartRight = 15
export const points = n => (n * 100).toFixed(1).replace('.', ',')
export const rateText = n => points(n) + ' %'
export const countText = (n, singular, plural) => n + ' ' + (n === 1 ? singular : plural)
const classPercent = n => Math.round(n * 100) + ' %'

export function curveIndex(canvas, clientX, tip) {
  const rect = canvas.getBoundingClientRect()
  const fraction = (clientX - rect.left - chartLeft) / (rect.width - chartLeft - chartRight)
  return Math.round(Math.max(0, Math.min(1, fraction)) * tip)
}

// Performance stays on a 0–100 % scale. Mutation probabilities can zoom in.
export function drawHistory(canvas, tip, index, colors, series, detail = true, tick = k => 'G' + k, stairs = false, ceiling = 1) {
  const width = canvas.clientWidth, height = canvas.clientHeight
  if (!width || !height) return
  const ratio = Math.min(2, devicePixelRatio || 1)
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
  }
  const ctx = canvas.getContext('2d')
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.clearRect(0, 0, width, height)
  const left = detail ? chartLeft : 4, right = width - (detail ? chartRight : 4)
  const top = detail ? 12 : 4, bottom = height - (detail ? 24 : 4)
  const x = i => left + (right - left) * i / (tip || 1)
  const y = value => bottom - (bottom - top) * value
  const line = (x1, y1, x2, y2, color) => {
    ctx.strokeStyle = color
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.stroke()
  }
  if (detail) {
    ctx.font = '11px -apple-system, BlinkMacSystemFont, Arial, sans-serif'
    ctx.textAlign = 'right'
    ctx.fillStyle = colors.dim
    for (const v of [0, .25, .5, .75, 1]) {
      line(left, y(v), right, y(v), colors.line)
      ctx.fillText(classPercent(v * ceiling), left - 8, y(v) + 4)
    }
    const steps = Math.min(tip, Math.max(1, Math.floor((right - left) / 95)))
    for (let i = 0; i <= steps; i++) {
      const k = Math.round(i * tip / (steps || 1))
      ctx.textAlign = i === 0 ? 'left' : i === steps ? 'right' : 'center'
      ctx.fillText(tick(k), x(k), height - 5)
    }
  }
  if (tip) line(x(index), top, x(index), bottom, colors.dim)
  for (const [value, color, dashed] of series) {
    ctx.strokeStyle = ctx.fillStyle = color
    ctx.lineWidth = detail ? 2 : 1.5
    ctx.lineJoin = 'round'
    ctx.setLineDash(Array.isArray(dashed) ? dashed : dashed ? [5, 3] : [])
    ctx.beginPath()
    for (let i = 0; i <= tip; i++) {
      if (stairs && i) ctx.lineTo(x(i), y(value(i - 1) / ceiling))
      ctx.lineTo(x(i), y(value(i) / ceiling))
    }
    ctx.stroke()
    ctx.setLineDash([])
    if (!detail && tip) {
      ctx.lineTo(right, bottom)
      ctx.lineTo(left, bottom)
      ctx.fillStyle = color + '19'
      ctx.fill()
    }
    ctx.beginPath()
    ctx.arc(x(index), y(value(index) / ceiling), detail ? 4.5 : 3, 0, 2 * Math.PI)
    ctx.fillStyle = color
    ctx.fill()
  }
}

function validationCurve(canvas, history, index, label, colors, detail, selected) {
  const series = [[i => history[i].members[0].recall[label], selected ? colors.accent : colors.secondary, false]]
  if (detail) series.unshift([i => history[i].members[0].validation, colors.secondary, true])
  if (detail && history[0].costs.forward) series.unshift([i => {
    const m = history[i].members[0]
    return (m.before ?? m).recall[label]
  }, colors.dim, [3, 3]])
  drawHistory(canvas, history.length - 1, index, colors, series, detail)
}

export class PerformanceView {
  constructor(timeline, inspectInput) {
    this.timeline = timeline
    this.get = timeline.get
    this.inspectInput = inspectInput
    const get = this.get
    get('performanceView').onclick = () => this.toggle(true)
    get('learningGain').onclick = get('matrixChanges').onclick = () => this.reviewLesson()
    get('networkView').onclick = () => this.toggle(false)
    get('matrixMember').onchange = e => timeline.seek(timeline.view.index, +e.target.value)
    get('matrixPhase').onchange = e => {
      timeline.stop()
      timeline.view.phase = e.target.value
      this.refresh()
    }
    get('errorMilestone').onclick = () => {
      timeline.view.phase = 'after'
      timeline.seek(timeline.view.firstUnderTen, 0)
    }
    const chart = get('classCurve')
    const scrub = e => timeline.seek(curveIndex(chart, e.clientX, timeline.tip), 0)
    chart.onpointerdown = e => {
      if (!e.isPrimary || e.button !== 0) return
      chart.setPointerCapture(e.pointerId)
      scrub(e)
    }
    chart.onpointermove = e => { if (chart.hasPointerCapture(e.pointerId)) scrub(e) }
    chart.onkeydown = e => {
      const i = timeline.view.index
      const next = { ArrowRight: i + 1, ArrowLeft: i - 1, ArrowUp: i + 1, ArrowDown: i - 1,
        Home: 0, End: timeline.tip, PageUp: i + 10, PageDown: i - 10 }[e.key]
      if (next == null) return
      e.preventDefault()
      timeline.seek(next, 0)
    }
    new ResizeObserver(() => this.draw()).observe(chart)
  }

  toggle(visible) {
    this.get('performanceBoard').hidden = !visible
    this.get('networkView').setAttribute('aria-pressed', !visible)
    this.get('performanceView').setAttribute('aria-pressed', visible)
    if (visible) this.refresh()
    else if (this.timeline.view) {
      this.timeline.revealRank()
      this.timeline.repaint()
    }
  }

  reviewLesson() {
    const { get, timeline } = this, { member, view, dataset } = timeline
    if (!member.trained) return
    timeline.stop()
    const { run, index } = view, { validation } = run
    const { before, after, fixed, lost, changed } = lessonChanges(member, validation)
    const total = validation.images.length
    const successes = s => Math.round(s.accuracy * total) + ' / ' + total
    const delta = fixed.length - lost.length
    const dialog = get('lessonReview')
    get('lessonSubject').textContent = 'Individu #' + member.id + ' · G' + index + ' · Validation sur les mêmes ' + total + ' images'
    get('reviewBefore').textContent = successes(before)
    get('reviewAfter').textContent = successes(after)
    get('reviewNet').textContent = (delta > 0 ? '+' : delta < 0 ? '−' : '') + Math.abs(delta) +
      (Math.abs(delta) <= 1 ? ' image' : ' images')
    get('reviewNet').classList.toggle('loss', delta < 0)
    get('reviewSummary').textContent = rateText(before.accuracy) + ' → ' + rateText(after.accuracy) +
      '. Sur cet examen, une seule image vaut ' + points(1 / total) + ' point' + (total < 100 ? ' environ.' : '.') +
      (lost.length + fixed.length + changed.length ? ' Clique sur un dessin pour le revoir dans le réseau.' : ' Toutes les prédictions sont restées identiques.')
    const list = get('lessonFlips')
    list.replaceChildren()
    for (const [label, examples, tone] of [['Nouvelles erreurs', lost, 'loss'], ['Erreurs corrigées', fixed, 'gain'],
      ['Autres réponses toujours fausses', changed, '']]) {
      if (!examples.length && !tone) continue
      const section = document.createElement('section'), heading = document.createElement('strong')
      heading.textContent = label + ' · ' + examples.length
      heading.className = tone
      section.append(heading)
      const strip = document.createElement('div')
      for (const { i, target, from, to } of examples) {
        const button = document.createElement('button'), thumb = document.createElement('canvas')
        const text = document.createElement('span')
        const classes = dataset.classes
        text.textContent = 'Cible ' + classes[target]
        const flip = document.createElement('b')
        flip.textContent = classes[from] + ' → ' + classes[to]
        drawThumbnail(thumb, validation.images[i])
        button.append(thumb, text, flip)
        button.onclick = () => {
          dialog.close()
          view.phase = 'after'
          this.toggle(false)
          this.inspectInput(validation.images[i], target)
          get('atBirth').focus()
        }
        strip.append(button)
      }
      if (examples.length) section.append(strip)
      list.append(section)
    }
    // Rebuild this lesson from its original seed. Personal corrections
    // affect selection only. Inspection has no effect on evolution or MACs.
    const { practice } = run.exams.draw(index, run.practiceCount)
    const loss = s => s.loss.toFixed(4).replace('.', ',')
    get('practiceLoss').textContent = loss(assess(member, practice, 'birth')) + ' → ' + loss(assess(member, practice))
    get('reviewLoss').textContent = loss(before) + ' → ' + loss(after)
    get('lossInsight').textContent = delta < 0 && after.loss < before.loss ?
      'Ici, la perte de validation baisse malgré une réussite plus faible. Les progrès sur certaines images compensent les reculs sur d’autres dans le calcul de la perte.' :
      'Ces images de validation restent en dehors de la leçon. Les poids appris peuvent aider sur un dessin et dégrader la réponse sur un autre.'
    dialog.showModal()
    dialog.scrollTop = 0
  }

  load() {
    const { get, timeline } = this
    const { classes } = timeline.dataset
    get('matrixMember').replaceChildren(...timeline.generation.members.map((_, i) => new Option('', i)))
    this.lastMember = null
    get('trackingTitle').textContent = classes.length === 10 ? 'Évolution par chiffre' : 'Évolution par catégorie'
    const cards = get('classCards')
    cards.style.setProperty('--columns', Math.min(5, classes.length))
    cards.replaceChildren()
    const table = get('confusionMatrix')
    table.replaceChildren()
    const header = table.createTHead().insertRow()
    const heading = (row, value, scope) => {
      const cell = document.createElement('th')
      cell.scope = scope
      cell.textContent = value
      row.append(cell)
    }
    for (const name of ['', ...classes, '%']) heading(header, name, 'col')
    const body = table.createTBody()
    this.rows = classes.map((name, i) => {
      const card = document.createElement('button')
      card.innerHTML = '<strong></strong><span></span><canvas aria-hidden="true"></canvas>'
      card.firstChild.textContent = name
      card.onclick = () => {
        timeline.view.tracked = i
        this.predicted = null
        this.refresh()
      }
      cards.append(card)
      const row = body.insertRow()
      heading(row, name, 'row')
      const cells = classes.map((_, j) => {
        const button = document.createElement('button')
        button.onclick = () => {
          timeline.stop()
          timeline.view.tracked = i
          this.predicted = j
          this.refresh()
        }
        if (i === j) button.className = 'correct'
        row.insertCell().append(button)
        return button
      })
      return { card, row, cells, rate: row.insertCell() }
    })
  }

  refresh() {
    const { get, timeline } = this
    if (get('performanceBoard').hidden) return
    const { view, generation } = timeline
    const hybrid = !!view.run.practiceCount
    const member = view.phase === 'birth' ? timeline.member.before ?? timeline.member : timeline.member
    get('matrixPhase').hidden = !hybrid
    get('matrixChanges').hidden = !timeline.member.trained
    get('matrixPhase').value = view.phase
    const { classes } = timeline.dataset
    const champion = generation.members[0]
    view.tracked ??= champion.recall.indexOf(Math.min(...champion.recall))
    const label = view.tracked, n = classes.length
    if (member !== this.lastMember) this.predicted = null
    const counts = member.matrix.subarray(label * n, (label + 1) * n)
    if (this.predicted == null) {
      // Start on the most common mistake in this row, or its diagonal if perfect.
      let choice = label
      counts.forEach((v, j) => {
        if (j !== label && v && (choice === label || v > counts[choice])) choice = j
      })
      this.predicted = choice
    }
    const sampleSize = view.run.validation.images.length
    const perClass = sampleSize / n
    get('trackingChampion').textContent = 'Champion #' + champion.id + ' · G' + view.index
    get('trackedBefore').hidden = !hybrid
    get('trackedBefore').textContent = classes[label] + ' avant · ' + classPercent((champion.before ?? champion).recall[label])
    get('trackedClass').textContent = classes[label] + (hybrid ? ' après' : '') + ' · ' + Math.round(champion.recall[label] * perClass) +
      ' / ' + perClass + ' · ' + classPercent(champion.recall[label])
    get('trackedAverage').textContent = (hybrid ? 'Ensemble après · ' : 'Ensemble · ') + rateText(champion.validation)
    get('trackingHint').textContent = timeline.tip
      ? 'Glisse sur la courbe pour revoir une génération. Les flèches du clavier avancent d’un pas.'
      : 'Lance l’évolution avec « Faire évoluer » ou avance de 10 générations pour voir les premières courbes.'
    const chart = get('classCurve')
    chart.setAttribute('aria-valuemax', timeline.tip)
    chart.setAttribute('aria-valuenow', view.index)
    chart.setAttribute('aria-valuetext', 'Génération ' + view.index + ' · ' + get('trackedClass').textContent)
    const select = get('matrixMember')
    generation.members.forEach((m, rank) => {
      select.options[rank].textContent = (rank ? 'Rang ' + (rank + 1) : 'Champion') + ' · #' + m.id
    })
    select.value = view.rank
    get('matrixSummary').textContent = 'Validation · ' + Math.round(member.validation * sampleSize) +
      ' / ' + sampleSize + ' · ' + rateText(member.validation) + ' de réussite · ' + rateText(1 - member.validation) + ' d’erreur'
    get('errorMilestone').hidden = view.firstUnderTen == null
    if (view.firstUnderTen != null) {
      get('errorMilestone').textContent = 'Sous 10 % d’erreur · ' + view.underTen + ' / ' +
        (timeline.tip + 1).toLocaleString('fr-FR') + ' générations · Revoir le premier passage à G' + view.firstUnderTen + ' →'
    }
    this.rows.forEach(({ card, cells, row, rate }, i) => {
      card.children[1].textContent = classPercent(champion.recall[i])
      card.setAttribute('aria-pressed', i === label)
      row.classList.toggle('tracked', i === label)
      rate.textContent = classPercent(member.recall[i])
      cells.forEach((button, j) => {
        const count = member.matrix[i * n + j]
        if (member !== this.lastMember) {
          button.textContent = count || '·'
          button.disabled = !count
          button.title = classes[i] + ' → ' + classes[j] + ' · ' + count + ' / ' + perClass
          button.setAttribute('aria-label', 'Cible ' + classes[i] + ', prédiction ' + classes[j] + ', ' + count + ' sur ' + perClass)
          button.style.setProperty('--heat', (12 + 73 * count / perClass) + '%')
          button.classList.toggle('intense', count >= perClass * .48)
        }
        button.setAttribute('aria-pressed', i === label && j === this.predicted)
      })
    })
    if (this.lastMember !== member || this.lastLabel !== label || this.lastPrediction !== this.predicted) {
      this.examples(label, this.predicted)
      this.lastMember = member
      this.lastLabel = label
      this.lastPrediction = this.predicted
    }
    this.draw()
  }

  examples(label, predicted) {
    const { get, timeline } = this, { classes } = timeline.dataset
    const matches = matchingInputs(timeline.member, timeline.view.run.validation, label, predicted, timeline.view.phase)
    const count = matches.length
    get('pairCount').textContent = classes[label] + ' → ' + classes[predicted] + ' · ' +
      countText(count, label === predicted ? 'réussite' : 'erreur', label === predicted ? 'réussites' : 'erreurs')
    get('pairHint').textContent = 'Choisis une case, puis une image pour la voir dans le réseau.'
    const strip = get('pairExamples')
    strip.replaceChildren()
    matches.forEach((image, i) => {
      const button = document.createElement('button')
      const thumb = document.createElement('canvas')
      drawThumbnail(thumb, image)
      button.append(thumb)
      button.title = 'Inspecter ' + classes[label] + ' reconnu comme ' + classes[predicted] + ' · ' + (i + 1) + ' / ' + count
      button.setAttribute('aria-label', button.title)
      button.onclick = () => {
        timeline.stop()
        this.toggle(false)
        this.inspectInput(image, label)
        get('networkView').focus()
      }
      strip.append(button)
    })
    strip.scrollLeft = 0
  }

  draw() {
    const { timeline, get } = this
    if (get('performanceBoard').hidden || !get('classCurve').clientWidth) return
    const colors = palette(), { run, index, tracked } = timeline.view
    this.rows.forEach(({ card }, i) =>
      validationCurve(card.lastChild, run.history, index, i, colors, false, i === tracked))
    validationCurve(get('classCurve'), run.history, index, tracked, colors, true, true)
  }
}
