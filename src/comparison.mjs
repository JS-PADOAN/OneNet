import { MIN_POPULATION, MAX_POPULATION, LAST_GENERATION, macText } from './evolution.mjs'
import { PopulationTrial, founderCost } from './trials.mjs'
import { rateText, countText, drawHistory, curveIndex } from './performance.mjs'
import { STRATEGIES, CLASSIC_STRATEGIES, SPATIAL_STRATEGIES, DEFAULT_LESSON, usesLesson, isSpatialStrategy } from './learning.mjs'
import { lessonControls, strategyOptions, strategyNotes, gainText } from './learningControls.mjs'
import { palette } from './themes.mjs'
import { gridOptions, gridText, reduceImage } from './images.mjs'
import { normalize } from './network.mjs'
import { drawThumbnail } from './drawing.mjs'
import { RATE_KEYS, MUTATION_MODES } from './mutations.mjs'
import { mutationOptions, mutationPercent, rateLabels, rateScale } from './mutationControls.mjs'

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
  const preset = get('strategyPreset'), lesson = lessonControls(get, 'trialLesson'), viewMode = get('trialView')
  const spatialPreset = get('spatialPreset')
  const mutationPreset = get('mutationPreset'), rate = get('trialRate')
  rate.replaceChildren(...RATE_KEYS.map(k => new Option(rateLabels[k][0], k)))
  const arms = trialLetters.map(letter => {
    const size = get('size' + letter), side = get('side' + letter)
    const strategy = get('strategy' + letter)
    strategyOptions(strategy)
    const mutation = get('mutation' + letter)
    mutationOptions(mutation)
    size.min = MIN_POPULATION
    size.max = MAX_POPULATION
    return { size, side, strategy, mutation, preview: get('preview' + letter), estimate: get('estimate' + letter) }
  })
  let trial, frame, lastPaint, axis, series, count, source, defaultBudget, hybrid, ledger, evolvingRates
  limit.max = LAST_GENERATION

  function settings() {
    const active = arms.slice(0, count)
    return {
      sizes: active.map(a => +a.size.value), sides: active.map(a => +a.side.value),
      strategies: active.map(a => a.strategy.value), mutations: active.map(a => a.mutation.value), learning: lesson.read(),
      seed: +seed.value, repeats: +repeats.value, limit: +limit.value,
      budget: mode.value === 'energy' ? +budget.value * 1e6 : null
    }
  }

  function sameSettings() {
    if (!trial) return false
    const s = settings()
    return trial.sizes.length === count && s.sizes.every((n, i) => trial.sizes[i] === n && trial.sides[i] === s.sides[i]) &&
      trial.plans.every((p, i) => p.strategy === s.strategies[i] && p.mutation === s.mutations[i]) &&
      (!hybrid || Object.keys(DEFAULT_LESSON).every(k => trial.plans[0][k] === s.learning[k])) &&
      trial.seeds[0] === s.seed && trial.seeds.length === s.repeats && trial.budget === s.budget &&
      (trial.budget !== null || trial.limit === s.limit)
  }

  function preview() {
    const data = timeline.dataset
    for (const arm of arms) if (isSpatialStrategy(arm.strategy.value)) arm.mutation.value = 'fixed'
    const { sizes, sides, strategies, mutations, learning } = settings()
    const costs = []
    const energy = mode.value === 'energy'
    get('budgetLabel').hidden = !energy
    get('limitLabel').hidden = energy
    get('groupC').hidden = count === 2
    third.textContent = count === 2 ? '+ Ajouter C' : '− Retirer C'
    third.setAttribute('aria-expanded', count === 3)
    arms.forEach(({ size, side, strategy, preview, estimate }, i) => {
      const duplicate = sizes.some((n, j) => j < i && n === sizes[i] && sides[j] === sides[i] &&
        strategies[j] === strategies[i] && mutations[j] === mutations[i])
      size.setCustomValidity(duplicate ? 'Change le mode de mutation, la stratégie, la résolution ou l’effectif.' : '')
      if (i >= count) return
      strategy.title = strategyNotes[strategy.value]
      const n = +side.value
      drawThumbnail(preview, reduceImage(source, n))
      const cost = founderCost(data, Math.max(MIN_POPULATION, Math.min(MAX_POPULATION, sizes[i])), n, {
        ...learning, strategy: strategy.value
      })
      costs.push(cost)
      estimate.textContent = (n ** 2) + ' pixels · G0 ≈ ' + trialNumber(cost / 1e6) + ' MMAC'
    })
    budget.min = Math.ceil(Math.max(...costs) / 1e6)
    budget.max = Math.max(+budget.min, Math.floor(Math.min(...costs) * (LAST_GENERATION + 1) / 1e6))
    if (defaultBudget) budget.value = Math.max(+budget.min, Math.min(1000, +budget.max))
    get('budgetHint').textContent = energy ?
      '1 MMAC = 1 million de multiplications avec addition. Budget par essai de ' + trialNumber(+budget.min) +
      ' à ' + trialNumber(+budget.max) + ' MMAC' + (strategies.some(usesLesson) ? ', apprentissage compris.' : '.') :
      'Une génération peut coûter plus cher dans une population que dans une autre.'
    controls()
  }

  function controls() {
    const running = frame != null, same = sameSettings()
    for (const field of [seed, repeats, mode, third, preset, spatialPreset, mutationPreset]) field.disabled = running
    budget.disabled = running || mode.value !== 'energy'
    limit.disabled = running || mode.value === 'energy'
    arms.forEach(({ size, side, strategy, mutation }, i) => {
      size.disabled = side.disabled = strategy.disabled = running || i >= count
      mutation.disabled = strategy.disabled || isSpatialStrategy(strategy.value)
    })
    lesson.show(arms.slice(0, count).some(a => usesLesson(a.strategy.value)), running)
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
    const plot = (canvas, legend, read, rates = false) => {
      const curves = values.map((value, i) => {
        const strategy = trial.spatial ? ' ' + STRATEGIES[trial.plans[i].strategy] : ''
        legend.children[i].textContent = trialLetters[i] + strategy + ' · ' + (rates ? mutationPercent : rateText)(read(value))
        return [k => read(series[k].values[i]), strokes[i], dashes[i]]
      })
      const delta = read(values[1]) - read(values[0])
      legend.lastElementChild.textContent = 'B − A = ' + gainText(0, delta)
      legend.lastElementChild.hidden = values.length === 3
      const ceiling = rates ? rateScale(series.reduce((peak, point) => Math.max(peak, ...point.values.map(read)), 0)) : 1
      drawHistory(canvas, tip, index, colors, curves, true, tickLabel, axis === 'energy', ceiling)
    }
    const before = m => grade.value === 'all' ? m.beforeValidation : grade.value === 'mean' ? m.beforeMean : m.beforeRecall[+grade.value]
    const after = m => grade.value === 'all' ? m.validation : grade.value === 'mean' ? m.mean : m.recall[+grade.value]
    const learning = hybrid && viewMode.value === 'learning'
    get('beforePlot').hidden = !learning
    get('distancePlot').hidden = learning
    get('trialTarget').textContent = grade.value === 'mean' ? 'Population' : 'Champion'
    if (learning) plot(get('trialBeforeCurve'), get('trialBeforeScores'), before)
    plot(get('trialPerformance'), get('trialScores'), after)
    const comparingRates = viewMode.value === 'rates'
    if (!learning) {
      metric.hidden = comparingRates
      rate.hidden = !comparingRates
      get('distanceTitle').textContent = comparingRates ? 'Taux de mutation moyen' : trial.spatial ? 'Population' : 'Diversité génétique'
      get('trialDiversity').setAttribute('aria-label', get('distanceTitle').textContent)
      plot(get('trialDiversity'), get('trialDistances'), comparingRates ?
        m => m.meanRates[rate.value] : m => m[metric.value], comparingRates)
    }
    values.forEach((value, i) => {
      const size = trial.sizes[i], box = get('trialCosts').children[i]
      const last = value.lastIndex ?? value.index
      const generation = 'G' + value.index + (last > value.index ? '–' + last : '')
      const attempts = last === value.index ? trialNumber((value.index + 1) * size) + ' évaluations' : 'selon la graine'
      const strategy = STRATEGIES[trial.plans[i].strategy]
      const method = evolvingRates || trial.plans[i].mutation === 'evolving' ?
        'Taux ' + MUTATION_MODES[trial.plans[i].mutation].toLowerCase() + ' · ' : ''
      box.firstChild.textContent = trialLetters[i] + ' · ' + (hybrid || trial.spatial ? strategy + ' · ' : '') +
        method + size + ' individus · ' + generation + (hybrid ? '' : ' · ' + attempts)
      box.children[1].textContent = gridText(trial.sides[i]) + ' · ' + macText(value.spent)
      box.children[2].textContent = trialNumber(value.macs ?? value.connections) + ' MAC par image' +
        (axis === 'energy' ? ' · ' + trialNumber(100 * value.spent / x) + ' % du budget' : '')
      if (trial.spatial) {
        box.querySelector('.trialProfile').textContent = 'Champion · ' + trialNumber(value.connections) +
          ' liens · génome de ' + trialNumber(value.bytes) + ' octets'
        box.querySelector('.trialElapsed').textContent = 'Calcul depuis G0 · ' + trialNumber(value.elapsed) + ' ms'
      }
      if (hybrid) {
        box.children[3].textContent = rateText(before(value)) + ' → ' + rateText(after(value)) + '   ' + gainText(before(value), after(value))
        box.children[4].textContent = 'Rétropropagation · ' + macText(value.cumulative.backward)
        ledger.forEach(({ key, cells }) => {
          cells[i].textContent = trialNumber((key === 'spent' ? value.spent : value.cumulative[key]) / 1e6)
        })
      }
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
    const matched = grade.value === 'mean' ? 'Moyenne des mêmes individus avant et après.' :
      'Les deux mesures suivent le même champion, choisi après apprentissage.'
    const reference = comparingRates && rate.value === 'direct' && trial.plans.some(p => p.mutation === 'fixed') ?
      'Le taux fixe de 3,84 % est la moyenne théorique des régimes à 1,4 % et 7,5 %. ' : ''
    get('trialInsight').textContent = reference + (learning ? matched + ' ' : '') + cost + hint
    timeline.energy.trial(values.map((v, i) => ({
      label: trialLetters[i] + ' (' + (hybrid || trial.spatial ? STRATEGIES[trial.plans[i].strategy] : gridText(trial.sides[i])) + ')',
      spent: v.spent, macs: v.macs ?? v.connections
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
    // Direct pixel-to-output weights do not exist in spatial graphs.
    const spatial = !!trial?.spatial
    get('profileNote').hidden = !spatial
    get('distanceTitle').textContent = spatial ? 'Population' : 'Diversité génétique'
    metric.replaceChildren(spatial ? new Option('Validation moyenne', 'mean') : new Option('Poids directs', 'weights'),
      new Option(spatial ? 'Diversité des neurones' : 'Neurones cachés', 'neurons'))
    metric.setAttribute('aria-label', spatial ? 'Mesure de population' : 'Mesure de diversité')
    get('trialDiversity').setAttribute('aria-label', spatial ? 'Validation moyenne ou diversité des neurones' : 'Diversité des populations')
    rate.value = 'direct'
    hybrid = trial?.plans.some(p => usesLesson(p.strategy)) ?? false
    evolvingRates = !spatial && !!trial?.plans.some(p => p.mutation === 'evolving')
    get('trialLedger').hidden = get('trialTarget').hidden = !hybrid
    viewMode.hidden = !hybrid && !evolvingRates
    viewMode.options[0].hidden = viewMode.options[0].disabled = !hybrid
    viewMode.options[1].textContent = spatial ? 'Après et population' : hybrid ? 'Après et diversité' : 'Validation et diversité'
    viewMode.options[2].hidden = viewMode.options[2].disabled = !evolvingRates
    const contrast = evolvingRates && trial.plans.some(p => p.mutation === 'fixed')
    viewMode.value = contrast || (!hybrid && evolvingRates) ? 'rates' : hybrid ? 'learning' : 'diversity'
    get('trialPerformanceTitle').textContent = hybrid ? 'Après apprentissage' : 'Validation du champion'
    const classes = timeline.dataset.classes
    grade.replaceChildren(new Option(hybrid ? 'Champion · ensemble' : 'Ensemble', 'all'),
      ...classes.map((name, i) => new Option(name, i)))
    if (hybrid) grade.add(new Option('Population · moyenne', 'mean'))
    grade.value = 'all'
    sample.replaceChildren()
    const boxes = get('trialCosts')
    boxes.replaceChildren()
    if (trial) {
      if (trial.seeds.length > 1) sample.add(new Option('Moyenne des ' + trial.seeds.length + ' essais', 0))
      trial.seeds.forEach((s, i) => sample.add(new Option('Graine ' + s, i + 1)))
      for (const legend of [get('trialBeforeScores'), get('trialScores'), get('trialDistances')]) {
        legend.replaceChildren(...trial.sizes.map((_, i) => {
          const label = document.createElement('span')
          label.className = 'arm' + trialLetters[i]
          return label
        }), document.createElement('b'))
      }
      trial.sizes.forEach((_, i) => {
        const box = document.createElement('div')
        box.className = 'arm' + trialLetters[i]
        box.innerHTML = '<span></span><strong></strong><small></small>' + (hybrid ? '<b></b><small></small>' : '') +
          (spatial ? '<small class="trialProfile"></small><small class="trialElapsed"></small>' : '')
        boxes.append(box)
      })
      if (hybrid) {
        const table = get('trialLedger').querySelector('table')
        const header = table.tHead.rows[0]
        header.replaceChildren(header.cells[0])
        header.cells[0].textContent = 'Depuis G0 (MMAC)'
        trial.plans.forEach((plan, i) => {
          const th = document.createElement('th')
          th.textContent = trialLetters[i] + ' · ' + STRATEGIES[plan.strategy]
          header.append(th)
        })
        const body = table.tBodies[0]
        body.replaceChildren()
        ledger = Object.entries({ evaluation: 'Examens finaux', baseline: 'Validation avant', forward: 'Propagation des lots',
          backward: 'Rétropropagation', update: 'Mise à jour des poids', spent: 'Total' }).map(([key, title]) => {
          const row = body.insertRow()
          row.insertCell().textContent = title
          return { key, cells: trial.plans.map(() => row.insertCell()) }
        })
      }
    }
    sample.disabled = sample.length < 2
    preview()
    updatePlots()
  }

  function open(suggested, suggestedGrid, suggestedPlan) {
    timeline.stop()
    const { view, dataset } = timeline
    const { population, selection, side, plan } = view.run
    const strategyIds = timeline.spatial ? SPATIAL_STRATEGIES : CLASSIC_STRATEGIES
    mutationPreset.hidden = timeline.spatial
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
    const custom = suggestedGrid && (suggestedGrid !== side || (suggested && suggested !== population) ||
      suggestedPlan.strategy !== plan.strategy || suggestedPlan.mutation !== plan.mutation)
    const comparePlans = plan.strategy !== 'darwin'
    count = custom ? 2 : trial?.sizes.length ?? (plan.strategy === 'spatial' ? 2 : mnist || comparePlans ? 3 : 2)
    const grids = comparePlans ? [side, side, side] : mnist ? [side === 28 || side === 14 ? 8 : side, 14, 28] :
      [side, side, side === 4 ? 6 : 4]
    const sizes = [population, mnist || comparePlans ? population : alternative, population]
    const strategies = plan.strategy === 'spatial' ? ['darwin', 'spatial', 'lamarck'] :
      comparePlans ? strategyIds.slice() : Array(3).fill('darwin')
    if (custom) {
      grids[0] = side
      grids[1] = suggestedGrid
      sizes[1] = suggested || population
      strategies[0] = plan.strategy
      strategies[1] = suggestedPlan.strategy
      if (strategies[0] !== strategies[1]) {
        strategies[2] = strategyIds.find(id => !strategies.slice(0, 2).includes(id))
        grids[2] = side
      }
    }
    arms.forEach((arm, i) => {
      arm.size.value = custom ? sizes[i] : trial?.sizes[i] ?? sizes[i]
      arm.strategy.value = custom ? strategies[i] : trial?.plans[i]?.strategy ?? strategies[i]
      arm.mutation.value = custom ? (i === 1 ? suggestedPlan.mutation : plan.mutation) : trial?.plans[i]?.mutation ?? plan.mutation
      gridOptions(arm.side, dataset, custom ? grids[i] : trial?.sides[i] ?? grids[i])
    })
    lesson.set(suggestedPlan ?? trial?.plans[0] ?? plan)
    seed.value = trial?.seeds[0] ?? view.run.seed
    limit.value = trial && !trial.budget ? trial.limit : 100
    repeats.value = trial?.seeds.length ?? 3
    mode.value = (custom ? suggestedGrid !== side || strategies[0] !== strategies[1] || suggestedPlan.mutation !== plan.mutation :
      trial ? trial.budget : mnist || comparePlans) ?
      'energy' : 'generation'
    defaultBudget = !trial?.budget
    if (!defaultBudget) budget.value = trial.budget / 1e6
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
    if (!get('seedForm').reportValidity()) return
    const plan = { ...timeline.runLesson.read(), strategy: get('runStrategy').value, mutation: get('mutationMode').value }
    get('resetEvo').close()
    open(+size.value, +get('inputSide').value, plan)
    seed.value = get('evoSeed').value
    controls()
  }
  function applyPreset(pair) {
    count = pair ? 2 : 3
    mode.value = 'energy'
    const { population, side, plan } = timeline.view.run
    const group = timeline.spatial ? SPATIAL_STRATEGIES : CLASSIC_STRATEGIES
    const index = group.indexOf(plan.strategy)
    const strategies = pair ? [CLASSIC_STRATEGIES[index], SPATIAL_STRATEGIES[index], index === 1 ? 'darwin' : 'lamarck'] : group
    arms.forEach((arm, i) => {
      arm.strategy.value = strategies[i]
      arm.mutation.value = pair ? 'fixed' : plan.mutation
      arm.size.value = population
      arm.side.value = side
    })
    preview()
  }
  preset.onclick = () => applyPreset(false)
  spatialPreset.onclick = () => applyPreset(true)
  mutationPreset.onclick = () => {
    count = 2
    mode.value = 'energy'
    const { population, side, plan } = timeline.view.run
    arms.forEach((arm, i) => {
      arm.strategy.value = plan.strategy
      arm.mutation.value = i === 1 ? 'evolving' : 'fixed'
      arm.size.value = population
      arm.side.value = side
    })
    lesson.set(plan)
    preview()
  }
  dialog.onclose = () => {
    pause()
    trial = series = null
  }
  third.onclick = () => {
    count = count === 2 ? 3 : 2
    if (count === 3) {
      const { sizes, sides, strategies, mutations } = settings()
      if ([0, 1].some(i => sides[i] === sides[2] && sizes[i] === sizes[2] && strategies[i] === strategies[2] && mutations[i] === mutations[2])) {
        const available = [...arms[2].side.options].map(o => +o.value).filter(n => !sides.includes(n))
        arms[2].side.value = available.includes(14) ? 14 : available.at(-1)
      }
      if (new Set(settings().sides).size > 1 || new Set(strategies).size > 1) mode.value = 'energy'
    }
    preview()
  }
  form.oninput = e => {
    if (e.target === budget) defaultBudget = false
    if (arms.some(arm => arm.mutation === e.target || arm.strategy === e.target ||
        (arm.side === e.target && new Set(settings().sides).size > 1))) mode.value = 'energy'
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
  viewMode.onchange = metric.onchange = rate.onchange = grade.onchange = render
  slider.onpointerdown = pause
  slider.oninput = () => {
    const position = slider.value
    pause()
    slider.value = position
    render()
  }
  const observer = new ResizeObserver(render)
  for (const canvas of [get('trialPerformance'), get('trialBeforeCurve'), get('trialDiversity')]) {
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
