import { MIN_POPULATION, MAX_POPULATION, LAST_GENERATION, macText } from './evolution.mjs'
import { PopulationTrial, founderCost } from './trials.mjs'
import { rateText, points, countText, drawHistory, curveIndex } from './performance.mjs'
import { palette } from './themes.mjs'
import { gridOptions, gridText, reduceImage } from './images.mjs'
import { normalize } from './network.mjs'
import { drawThumbnail } from './drawing.mjs'

const trialNumber = n => n.toLocaleString('fr-FR', { maximumFractionDigits: 2 })
const trialLetters = ['A', 'B', 'C']
const trialAxes = { energy: 'byEnergy', generation: 'byGeneration', count: 'byBudget' }

export function setupComparison(timeline) {
  const { get } = timeline
  const dialog = get('populationLab'), form = get('trialForm')
  const seed = get('trialSeed'), limit = get('trialLimit'), budget = get('trialBudget')
  const mode = get('trialMode'), repeats = get('trialRepeats'), start = get('startTrial')
  const grade = get('trialClass'), metric = get('trialMetric'), sample = get('trialSample')
  const slider = get('trialSlider'), third = get('toggleThird')
  const arms = trialLetters.map(letter => {
    const size = get('size' + letter), side = get('side' + letter)
    size.min = MIN_POPULATION
    size.max = MAX_POPULATION
    return { size, side, preview: get('preview' + letter), estimate: get('estimate' + letter) }
  })
  let trial, frame, lastPaint, axis, series, count, source, defaultBudget
  limit.max = LAST_GENERATION

  function settings() {
    const active = arms.slice(0, count)
    return {
      sizes: active.map(a => +a.size.value), sides: active.map(a => +a.side.value),
      seed: +seed.value, repeats: +repeats.value, limit: +limit.value,
      budget: mode.value === 'energy' ? +budget.value * 1e6 : null
    }
  }

  function sameSettings() {
    if (!trial) return false
    const s = settings()
    return trial.sizes.length === count && s.sizes.every((n, i) => trial.sizes[i] === n && trial.sides[i] === s.sides[i]) &&
      trial.seeds[0] === s.seed && trial.seeds.length === s.repeats && trial.budget === s.budget &&
      (trial.budget !== null || trial.limit === s.limit)
  }

  function preview() {
    const data = timeline.dataset
    const { sizes, sides } = settings()
    const costs = []
    const energy = mode.value === 'energy'
    get('budgetLabel').hidden = !energy
    get('limitLabel').hidden = energy
    get('groupC').hidden = count === 2
    third.textContent = count === 2 ? '+ Ajouter C' : '− Retirer C'
    third.setAttribute('aria-expanded', count === 3)
    arms.forEach(({ size, side, preview, estimate }, i) => {
      const duplicate = sizes.some((n, j) => j < i && n === sizes[i] && sides[j] === sides[i])
      size.setCustomValidity(duplicate ? 'Choisis une résolution ou un effectif différent.' : '')
      if (i >= count) return
      const n = +side.value
      drawThumbnail(preview, reduceImage(source, n))
      const cost = founderCost(data, Math.max(MIN_POPULATION, Math.min(MAX_POPULATION, sizes[i])), n)
      costs.push(cost)
      estimate.textContent = (n ** 2) + ' pixels · G0 ≈ ' + trialNumber(cost / 1e6) + ' MMAC'
    })
    budget.min = Math.ceil(Math.max(...costs) / 1e6)
    budget.max = Math.max(+budget.min, Math.floor(Math.min(...costs) * (LAST_GENERATION + 1) / 1e6))
    if (defaultBudget) budget.value = Math.min(1000, +budget.max)
    get('budgetHint').textContent = energy ?
      '1 MMAC = 1 million de multiplications avec addition. Budget par essai de ' + trialNumber(+budget.min) +
      ' à ' + trialNumber(+budget.max) + ' MMAC pour ces grilles.' :
      'Une génération peut coûter plus cher dans une population que dans une autre.'
    controls()
  }

  function controls() {
    const running = frame != null, same = sameSettings()
    for (const field of [seed, repeats, mode, third]) field.disabled = running
    budget.disabled = running || mode.value !== 'energy'
    limit.disabled = running || mode.value === 'energy'
    arms.forEach(({ size, side }, i) => { size.disabled = side.disabled = running || i >= count })
    start.textContent = running ? 'Pause' : !same ? 'Comparer' : trial.done ? 'Terminé' : 'Reprendre'
    start.disabled = !running && same && trial.done
    get('trialProgress').hidden = !trial
    if (!trial) return
    const n = trial.history.length
    get('trialBar').value = trial.progress
    const progress = trial.budget ? Math.floor(trial.progress * 100) + ' %' :
      (n ? 'G' + (n - 1) : 'Départ') + ' / G' + trial.limit
    get('trialStatus').textContent = (!same ? 'Essai précédent' : running ? 'Calcul' : trial.done ? 'Terminé' : 'En pause') + ' · ' + progress
  }

  function render() {
    if (!dialog.open || !series?.length) return
    const tip = series.length - 1, index = +slider.value
    const { x, values } = series[index], colors = palette()
    const strokes = [colors.accent, colors.secondary, colors.mutation]
    const dashes = [[], [6, 3], [2, 3]]
    const tickLabel = i => {
      const at = series[i].x
      return axis === 'energy' ? trialNumber(at / 1e6) : axis === 'count' ? trialNumber(at) : 'G' + at
    }
    const plot = (canvas, legend, read) => {
      const curves = values.map((value, i) => {
        legend.children[i].textContent = trialLetters[i] + ' · ' + rateText(read(value))
        return [k => read(series[k].values[i]), strokes[i], dashes[i]]
      })
      const delta = read(values[1]) - read(values[0])
      const sign = Math.abs(delta) < .0005 ? '' : delta < 0 ? '−' : '+'
      legend.lastElementChild.textContent = 'B − A = ' + sign + points(Math.abs(delta)) + (Math.abs(delta) >= .02 ? ' pts' : ' pt')
      legend.lastElementChild.hidden = values.length === 3
      drawHistory(canvas, tip, index, colors, curves, true, tickLabel, axis === 'energy')
    }
    plot(get('trialPerformance'), get('trialScores'), m => grade.value === 'all' ? m.validation : m.recall[+grade.value])
    plot(get('trialDiversity'), get('trialDistances'), m => m[metric.value])
    values.forEach((value, i) => {
      const size = trial.sizes[i], box = get('trialCosts').children[i]
      const last = value.lastIndex ?? value.index
      const generation = 'G' + value.index + (last > value.index ? '–' + last : '')
      const attempts = last === value.index ? trialNumber((value.index + 1) * size) + ' évaluations' : 'selon la graine'
      box.firstChild.textContent = trialLetters[i] + ' · ' + size + ' individus · ' + generation + ' · ' + attempts
      box.children[1].textContent = gridText(trial.sides[i]) + ' · ' + macText(value.spent)
      box.children[2].textContent = trialNumber(value.connections) + ' MAC par image' +
        (axis === 'energy' ? ' · ' + trialNumber(100 * value.spent / x) + ' % du budget' : '')
      box.title = trialNumber(value.spent) + ' MAC utilisées' + (axis === 'energy' ? ' sur ' + trialNumber(x) : '')
    })
    const label = axis === 'energy' ? tickLabel(index) + ' MMAC' :
      axis === 'count' ? tickLabel(index) + ' évaluations' : 'Génération ' + x
    slider.setAttribute('aria-valuetext', label)
    get('trialPosition').textContent = label
    const cost = axis === 'energy' ? 'Chaque population s’arrête à la dernière génération complète sous ce plafond.' :
      axis === 'count' ? 'Chaque point compare autant de réseaux évalués, fondateurs compris.' :
      'Une grande population teste plus de réseaux par génération.'
    const hint = get('byBudget').disabled && !trial.budget && axis === 'generation' ?
      ' Atteins G' + (trial.batch / Math.min(...trial.sizes) - 1) + ' pour comparer autant d’évaluations.' :
      trial.seeds.length === 1 ? ' Répète l’essai sur plusieurs graines pour mesurer l’effet du hasard.' :
      +sample.value ? ' Compare avec les autres graines pour voir si le résultat se répète.' :
      ' Moyennes sur ' + trial.seeds.length + ' graines, coûts par essai.'
    get('trialInsight').textContent = cost + hint
    timeline.energy.trial(values.map((v, i) => ({
      label: trialLetters[i] + ' (' + gridText(trial.sides[i]) + ')', spent: v.spent, connections: v.connections
    })), +sample.value === 0 && trial.seeds.length > 1)
  }

  function updatePlots() {
    controls()
    if (!trial?.history.length) {
      get('trialResults').hidden = true
      return
    }
    get('trialResults').hidden = false
    get('byBudget').disabled = !trial.positions(true).length
    const energy = trial.series('energy', +sample.value)
    get('byEnergy').disabled = !energy.length
    if (axis === 'energy' && !energy.length) {
      get('trialResults').hidden = true
      return
    }
    if (get(trialAxes[axis]).disabled) axis = 'generation'
    for (const [name, id] of Object.entries(trialAxes)) get(id).setAttribute('aria-pressed', name === axis)
    series = axis === 'energy' ? energy : trial.series(axis, +sample.value)
    slider.max = series.length - 1
    slider.value = slider.max
    slider.disabled = series.length < 2
    render()
  }

  function pause() {
    if (frame == null) return
    cancelAnimationFrame(frame)
    frame = null
    updatePlots()
  }

  function tick() {
    if (!dialog.open) return pause()
    const began = performance.now()
    do { trial.step() } while (!trial.done && performance.now() - began < 12)
    if (trial.done) frame = null
    else frame = requestAnimationFrame(tick)
    if (trial.done || began - lastPaint > 120) {
      lastPaint = began
      updatePlots()
    }
  }

  function prepareSeries() {
    series = null
    axis = trial?.budget ? 'energy' : 'generation'
    metric.value = 'weights'
    grade.value = 'all'
    sample.replaceChildren()
    const boxes = get('trialCosts')
    boxes.replaceChildren()
    if (trial) {
      if (trial.seeds.length > 1) sample.add(new Option('Moyenne des ' + trial.seeds.length + ' essais', 0))
      trial.seeds.forEach((s, i) => sample.add(new Option('Graine ' + s, i + 1)))
      for (const legend of [get('trialScores'), get('trialDistances')]) {
        legend.replaceChildren(...trial.sizes.map((_, i) => {
          const label = document.createElement('span')
          label.className = 'arm' + trialLetters[i]
          return label
        }), document.createElement('b'))
      }
      trial.sizes.forEach((_, i) => {
        const box = document.createElement('div')
        box.className = 'arm' + trialLetters[i]
        box.innerHTML = '<span></span><strong></strong><small></small>'
        boxes.append(box)
      })
    }
    sample.disabled = sample.length < 2
    preview()
    updatePlots()
  }

  function open(suggested, suggestedGrid) {
    timeline.stop()
    const { view, dataset } = timeline
    const { population, selection, side } = view.run
    const { uniform, preserve } = selection
    const corrections = view.book.items
    trial = view.trial
    if (trial && (trial.selection.uniform !== uniform || trial.selection.preserve !== preserve ||
        corrections.length !== trial.corrections.length || corrections.some((item, i) => item !== trial.corrections[i]))) {
      view.trial = trial = null
    }
    source = normalize(dataset.samples[0])
    const mnist = dataset.side === 28
    const alternative = population <= MAX_POPULATION / 2 ? population * 2 : Math.floor(population / 2)
    const custom = suggestedGrid && (suggestedGrid !== side || (suggested && suggested !== population))
    count = custom ? 2 : trial?.sizes.length ?? (mnist ? 3 : 2)
    const grids = mnist ? [side === 28 || side === 14 ? 8 : side, 14, 28] : [side, side, side === 4 ? 6 : 4]
    const sizes = [population, mnist ? population : alternative, population]
    if (custom) {
      grids[0] = side
      grids[1] = suggestedGrid
      sizes[1] = suggested || population
    }
    arms.forEach((arm, i) => {
      arm.size.value = custom ? sizes[i] : trial?.sizes[i] ?? sizes[i]
      gridOptions(arm.side, dataset, custom ? grids[i] : trial?.sides[i] ?? grids[i])
    })
    seed.value = trial?.seeds[0] ?? view.run.seed
    limit.value = trial && !trial.budget ? trial.limit : 100
    repeats.value = trial?.seeds.length ?? 3
    mode.value = (custom ? suggestedGrid !== side : trial ? trial.budget : mnist) ? 'energy' : 'generation'
    defaultBudget = !trial?.budget
    if (!defaultBudget) budget.value = trial.budget / 1e6
    grade.replaceChildren(new Option('Ensemble', 'all'), ...dataset.classes.map((name, i) => new Option(name, i)))
    get('trialConditions').textContent = dataset.name + ' · 4 à 64 individus · Part uniforme ' + uniform +
      ' % · Copies ' + (preserve ? 'activées' : 'désactivées') + ' · ' +
      (corrections.length ? countText(corrections.length, 'correction', 'corrections') : 'Aucune correction')
    dialog.showModal()
    prepareSeries()
    dialog.scrollTop = 0
  }

  get('comparePopulations').onclick = () => open()
  get('compareFromReset').onclick = () => {
    const size = get('populationSize')
    get('resetEvo').close()
    open(size.validity.valid ? +size.value : null, +get('inputSide').value)
  }
  dialog.onclose = () => {
    pause()
    trial = series = null
  }
  third.onclick = () => {
    count = count === 2 ? 3 : 2
    if (count === 3) {
      const { sizes, sides } = settings()
      if ([0, 1].some(i => sides[i] === sides[2] && sizes[i] === sizes[2])) {
        const available = [...arms[2].side.options].map(o => +o.value).filter(n => !sides.includes(n))
        arms[2].side.value = available.includes(14) ? 14 : available.at(-1)
      }
      if (new Set(settings().sides).size > 1) mode.value = 'energy'
    }
    preview()
  }
  form.oninput = e => {
    if (e.target === budget) defaultBudget = false
    if (arms.some(arm => arm.side === e.target) && new Set(settings().sides).size > 1) mode.value = 'energy'
    preview()
  }
  form.onsubmit = e => {
    e.preventDefault()
    if (frame != null) return pause()
    if (!sameSettings()) {
      const { view, dataset } = timeline
      view.trial = trial = new PopulationTrial(dataset, settings(), view.run.selection, view.book.items)
      prepareSeries()
    }
    lastPaint = -Infinity
    frame = requestAnimationFrame(tick)
    controls()
  }
  for (const [name, id] of Object.entries(trialAxes)) get(id).onclick = () => { axis = name; updatePlots() }
  sample.onchange = () => {
    const position = slider.value
    updatePlots()
    slider.value = position
    render()
  }
  metric.onchange = grade.onchange = render
  slider.onpointerdown = pause
  slider.oninput = () => {
    const position = slider.value
    pause()
    slider.value = position
    render()
  }
  const observer = new ResizeObserver(render)
  for (const canvas of [get('trialPerformance'), get('trialDiversity')]) {
    observer.observe(canvas)
    const scrub = e => {
      slider.value = curveIndex(canvas, e.clientX, +slider.max)
      render()
    }
    canvas.onpointerdown = e => {
      if (!e.isPrimary || e.button !== 0) return
      pause()
      canvas.setPointerCapture(e.pointerId)
      scrub(e)
    }
    canvas.onpointermove = e => { if (canvas.hasPointerCapture(e.pointerId)) scrub(e) }
  }
}
