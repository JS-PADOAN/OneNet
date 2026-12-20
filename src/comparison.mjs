import { MIN_POPULATION, MAX_POPULATION, LAST_GENERATION, macText } from './evolution.mjs'
import { PopulationTrial, founderCost } from './trials.mjs'
import { rateText, countText, drawHistory, curveIndex } from './performance.mjs'
import { STRATEGIES, CLASSIC_STRATEGIES, SPATIAL_STRATEGIES, DEFAULT_LESSON, usesLesson, isSpatialStrategy } from './learning.mjs'
import { lessonControls, strategyOptions, strategyNotes, gainText } from './learningControls.mjs'
import { palette } from './themes.mjs'
import { gridOptions, gridText, reduceImage } from './images.mjs'
import { normalize } from './network.mjs'
import { drawThumbnail } from './drawing.mjs'
import { RATE_KEYS, SPATIAL_RATE_KEYS, MUTATION_MODES } from './mutations.mjs'
import { mutationOptions, mutationPercent, rateLabels, spatialRateLabels, rateScale } from './mutationControls.mjs'

const trialNumber = n => n.toLocaleString('fr-FR', { maximumFractionDigits: 2 })
const trialLetters = [...'ABCDEFGHIJKL']
const allStrategies = [...CLASSIC_STRATEGIES, ...SPATIAL_STRATEGIES]
const trialAxes = { energy: 'byEnergy', generation: 'byGeneration', count: 'byBudget' }

function generationRange(value) {
  const last = value.lastIndex ?? value.index
  return 'G' + value.index + (last > value.index ? '–' + last : '')
}

// Keep the order and colours of the three strategies identical on the two
// plots. Signed differences use unrounded scores at the same cursor position.
function setupTrialSummary(table, offsets) {
  const rows = CLASSIC_STRATEGIES.map((strategy, i) => {
    const row = table.tBodies[0].insertRow()
    const title = document.createElement('th')
    title.scope = 'row'
    title.className = 'arm' + trialLetters[i]
    title.textContent = STRATEGIES[strategy]
    row.append(title)
    const pair = offsets.map(offset => {
      const cell = row.insertCell()
      const score = document.createElement('strong'), detail = document.createElement('small')
      const generation = document.createElement('span'), cost = document.createElement('span')
      detail.append(generation, cost)
      cell.append(score, detail)
      return { index: offset + i, score, generation, cost }
    })
    return { pair, delta: row.insertCell() }
  })
  return (values, read) => {
    rows.forEach(({ pair, delta }) => {
      for (const { index, score, generation, cost } of pair) {
        const value = values[index]
        score.textContent = rateText(read(value))
        generation.textContent = generationRange(value)
        cost.textContent = trialNumber(value.spent / 1e6) + ' MMAC'
      }
      const a = read(values[pair[0].index]), b = read(values[pair[1].index])
      delta.textContent = gainText(a, b)
    })
  }
}

// Group the columns by architecture and mutation policy on narrow screens too.
function makeLedger(panel, plans, hybrid, duels) {
  const lessonRows = hybrid ? { baseline: 'Validation avant', forward: 'Propagation des lots',
    backward: 'Rétropropagation', update: 'Mise à jour des poids' } : {}
  const duelRows = duels ? { duel: 'Duels' } : {}
  const rows = Object.entries({ evaluation: 'Examens finaux', ...lessonRows, ...duelRows, spent: 'Total' })
    .map(([key, title]) => ({ key, title, cells: [] }))
  panel.querySelectorAll('table').forEach(t => t.remove())
  for (let offset = 0; offset < plans.length; offset += 3) {
    const table = document.createElement('table')
    const header = table.createTHead().insertRow()
    const group = plans.slice(offset, offset + 3)
    const architecture = isSpatialStrategy(group[0].strategy) ? 'Spatial 3D' : 'Classique'
    const name = plans.length < 6 ? 'Depuis G0' : architecture + ' · taux ' + MUTATION_MODES[group[0].mutation].toLowerCase()
    const titles = group.map((plan, i) => trialLetters[offset + i] + ' · ' + STRATEGIES[plan.strategy])
    for (const title of [name + ' (MMAC)', ...titles]) {
      const th = document.createElement('th')
      th.textContent = title
      header.append(th)
    }
    const body = table.createTBody()
    for (const { title, cells } of rows) {
      const row = body.insertRow()
      row.insertCell().textContent = title
      cells.push(...group.map(() => row.insertCell()))
    }
    panel.insertBefore(table, panel.querySelector('p'))
  }
  return rows
}

export function setupComparison(timeline) {
  const { get } = timeline
  const dialog = get('populationLab'), form = get('trialForm')
  const seed = get('trialSeed'), limit = get('trialLimit'), budget = get('trialBudget')
  const mode = get('trialMode'), repeats = get('trialRepeats'), start = get('startTrial')
  const grade = get('trialClass'), metric = get('trialMetric'), sample = get('trialSample')
  const slider = get('trialSlider'), third = get('toggleThird')
  const preset = get('strategyPreset'), lesson = lessonControls(get, 'trialLesson'), viewMode = get('trialView')
  const spatialPreset = get('spatialPreset'), volumePreset = get('volumePreset'), sixPreset = get('sixPreset')
  const sixSize = get('sixSize'), sixSide = get('sixSide'), phase = get('sixPhase')
  const twelvePreset = get('twelvePreset'), sixMutation = get('sixMutation'), plotGroup = get('plotGroup')
  const groupMemory = get('groupMemory')
  const summary = setupTrialSummary(get('sixSummary'), [0, 3])
  const twelveSummary = get('twelveSummary')
  const classicSummary = setupTrialSummary(twelveSummary.children[0], [0, 6])
  const spatialSummary = setupTrialSummary(twelveSummary.children[1], [3, 9])
  mutationOptions(sixMutation)
  sixSize.min = MIN_POPULATION
  sixSize.max = MAX_POPULATION
  const mutationPreset = get('mutationPreset'), rate = get('trialRate')
  const arms = trialLetters.slice(0, 3).map(letter => {
    const size = get('size' + letter), side = get('side' + letter)
    const strategy = get('strategy' + letter)
    strategyOptions(strategy)
    const mutation = get('mutation' + letter)
    mutationOptions(mutation)
    size.min = MIN_POPULATION
    size.max = MAX_POPULATION
    return { size, side, strategy, mutation, memory: get('memory' + letter),
      preview: get('preview' + letter), estimate: get('estimate' + letter) }
  })
  let trial, frame, lastPaint, axis, series, count, source, defaultBudget, hybrid, ledger, evolvingRates, duels
  limit.max = LAST_GENERATION

  function settings() {
    // Each policy has a block of six, classic followed by spatial. Keep the
    // strategy order identical for paired differences, legends and ledgers.
    const policies = count === 12 ? ['fixed', 'evolving'] : [sixMutation.value]
    const active = count >= 6 ? policies.flatMap(mutation => allStrategies.map(strategy => ({
      size: +sixSize.value, side: +sixSide.value, strategy, mutation, memory: groupMemory.checked
    }))) : arms.slice(0, count).map(a => ({
      size: +a.size.value, side: +a.side.value, strategy: a.strategy.value, mutation: a.mutation.value, memory: a.memory.checked
    }))
    return {
      sizes: active.map(a => a.size), sides: active.map(a => a.side),
      strategies: active.map(a => a.strategy), mutations: active.map(a => a.mutation), learning: lesson.read(),
      memories: active.map(a => a.memory),
      seed: +seed.value, repeats: +repeats.value, limit: +limit.value,
      budget: mode.value === 'energy' ? +budget.value * 1e6 : null
    }
  }

  function sameSettings() {
    if (!trial) return false
    const s = settings()
    return trial.sizes.length === count && s.sizes.every((n, i) => trial.sizes[i] === n && trial.sides[i] === s.sides[i]) &&
      trial.plans.every((p, i) => p.strategy === s.strategies[i] && p.mutation === s.mutations[i] &&
        trial.memories[i] === s.memories[i]) &&
      (!hybrid || Object.keys(DEFAULT_LESSON).every(k => trial.plans[0][k] === s.learning[k])) &&
      trial.seeds[0] === s.seed && trial.seeds.length === s.repeats && trial.budget === s.budget &&
      (trial.budget !== null || trial.limit === s.limit)
  }

  function preview() {
    const data = timeline.dataset
    const { sizes, sides, strategies, mutations, memories, learning } = settings()
    const grouped = count >= 6
    const costs = strategies.map((strategy, i) => founderCost(data,
      Math.max(MIN_POPULATION, Math.min(MAX_POPULATION, sizes[i])), sides[i], { ...learning, strategy }))
    const energy = mode.value === 'energy'
    get('budgetLabel').hidden = !energy
    get('limitLabel').hidden = energy
    get('trialGroups').hidden = third.hidden = grouped
    get('sixSetup').hidden = !grouped
    sixPreset.setAttribute('aria-pressed', count === 6)
    twelvePreset.setAttribute('aria-pressed', count === 12)
    get('sixSetup').classList.toggle('withPolicy', count === 6)
    sixMutation.parentElement.hidden = count !== 6
    if (grouped) {
      get('groupDescription').textContent = count === 12 ?
        'Classique et spatial 3D · Taux fixes et héréditaires · Mêmes graines' :
        'En classique et en 3D, avec les mêmes graines.'
      get('sixEstimate').textContent = 'G0 par population · ' + trialNumber(Math.min(...costs) / 1e6) +
        ' à ' + trialNumber(Math.max(...costs) / 1e6) + ' MMAC'
    }
    get('groupC').hidden = count === 2
    third.textContent = count === 2 ? '+ Ajouter C' : '− Retirer C'
    third.setAttribute('aria-expanded', count === 3)
    arms.forEach(({ size, side, strategy, preview, estimate }, i) => {
      if (grouped) return
      const duplicate = sizes.some((n, j) => j < i && n === sizes[i] && sides[j] === sides[i] &&
        strategies[j] === strategies[i] && mutations[j] === mutations[i] && memories[j] === memories[i])
      size.setCustomValidity(duplicate ? 'Choisis des populations différentes en modifiant au moins un réglage.' : '')
      if (i >= count) return
      strategy.title = strategyNotes[strategy.value]
      const n = +side.value
      drawThumbnail(preview, reduceImage(source, n))
      estimate.textContent = (n ** 2) + ' pixels · G0 ≈ ' + trialNumber(costs[i] / 1e6) + ' MMAC'
    })
    budget.min = Math.ceil(Math.max(...costs) / 1e6)
    budget.max = Math.max(+budget.min, Math.floor(Math.min(...costs) * (LAST_GENERATION + 1) / 1e6))
    if (defaultBudget) budget.value = Math.max(+budget.min, Math.min(1000, +budget.max))
    get('budgetHint').textContent = energy ?
      '1 MMAC = 1 million de multiplications avec addition. Budget par population et par graine de ' + trialNumber(+budget.min) +
      ' à ' + trialNumber(+budget.max) + ' MMAC' + (strategies.some(usesLesson) ? ', apprentissage compris.' : '.') :
      'Une génération peut coûter plus cher dans une population que dans une autre.'
    controls()
  }

  function controls() {
    const running = frame != null, same = sameSettings()
    for (const field of [seed, repeats, mode, third, preset, spatialPreset, volumePreset, sixPreset, twelvePreset, mutationPreset]) field.disabled = running
    sixSide.disabled = sixSize.disabled = groupMemory.disabled = running || count < 6
    sixMutation.disabled = running || count !== 6
    budget.disabled = running || mode.value !== 'energy'
    limit.disabled = running || mode.value === 'energy'
    arms.forEach(({ size, side, strategy, mutation, memory }, i) => {
      size.disabled = side.disabled = strategy.disabled = mutation.disabled = memory.disabled = running || count >= 6 || i >= count
    })
    lesson.show(count >= 6 || arms.slice(0, count).some(a => usesLesson(a.strategy.value)), running)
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
    const grouped = values.length >= 6, twelve = values.length === 12
    const strategyIndex = twelve ? CLASSIC_STRATEGIES.indexOf(plotGroup.value) : -1
    const policy = twelve ? plotGroup.value : trial.plans[0].mutation
    // Both charts use these same indices, shifted by three for the volume.
    const paired = strategyIndex >= 0
    const indices = paired ? [strategyIndex, strategyIndex + 6] :
      twelve && policy === 'evolving' ? [6, 7, 8] : values.length === 2 ? [0, 1] : [0, 1, 2]
    const plot = (canvas, legend, read, rates = false, offset = 0) => {
      if (grouped) legend.children[2].hidden = paired
      const curves = indices.map((local, i) => {
        const n = local + offset, plan = trial.plans[n]
        const label = paired ? MUTATION_MODES[plan.mutation] : grouped ? STRATEGIES[CLASSIC_STRATEGIES[i]] :
          trialLetters[i] + (trial.spatial ? ' ' + STRATEGIES[plan.strategy] : '')
        const color = paired ? strategyIndex : i
        legend.children[i].className = 'arm' + trialLetters[color] + (paired ? ' ' + plan.mutation + 'Line' : '')
        legend.children[i].textContent = label + ' · ' + (rates ? mutationPercent : rateText)(read(values[n]))
        return [k => read(series[k].values[n]), strokes[color], dashes[i]]
      })
      legend.lastElementChild.hidden = values.length !== 2
      if (values.length === 2) legend.lastElementChild.textContent = 'B − A = ' + gainText(read(values[0]), read(values[1]))
      const ceiling = rates ? rateScale(series.reduce((peak, point) => Math.max(peak, ...point.values.map(read)), 0)) : 1
      drawHistory(canvas, tip, index, colors, curves, true, tickLabel, axis === 'energy', ceiling)
    }
    const before = m => grade.value === 'all' ? m.beforeValidation : grade.value === 'mean' ? m.beforeMean : m.beforeRecall[+grade.value]
    const after = m => grade.value === 'all' ? m.validation : grade.value === 'mean' ? m.mean : m.recall[+grade.value]
    const learning = !grouped && hybrid && viewMode.value === 'learning'
    get('beforePlot').hidden = !learning && !grouped
    get('distancePlot').hidden = learning || grouped
    get('trialTarget').textContent = grade.value === 'mean' ? 'Population' : 'Champion'
    if (grouped) {
      const read = phase.value === 'birth' ? before : after
      const filter = strategyIndex >= 0 ? STRATEGIES[plotGroup.value] : 'Taux ' + MUTATION_MODES[policy].toLowerCase()
      get('trialTarget').textContent += ' · ' + filter
      get('trialBeforeTarget').textContent = get('trialTarget').textContent
      plot(get('trialBeforeCurve'), get('trialBeforeScores'), read)
      plot(get('trialPerformance'), get('trialScores'), read, false, 3)
      if (twelve) {
        classicSummary(values, read)
        spatialSummary(values, read)
      } else summary(values, read)
    } else {
      if (learning) plot(get('trialBeforeCurve'), get('trialBeforeScores'), before)
      plot(get('trialPerformance'), get('trialScores'), after)
    }
    const comparingRates = viewMode.value === 'rates'
    if (!learning && !grouped) {
      metric.hidden = comparingRates
      rate.hidden = !comparingRates
      get('distanceTitle').textContent = comparingRates ? 'Taux de mutation moyen' : trial.spatial ? 'Population' : 'Diversité génétique'
      get('trialDiversity').setAttribute('aria-label', get('distanceTitle').textContent)
      plot(get('trialDiversity'), get('trialDistances'), comparingRates ?
        m => m.meanRates[rate.value] : m => m[metric.value], comparingRates)
    }
    const showPolicy = trial.plans.some(p => p.mutation === 'evolving')
    const policyText = i => 'Taux ' + MUTATION_MODES[trial.plans[i].mutation].toLowerCase()
    values.forEach((value, i) => {
      const size = trial.sizes[i], box = get('trialCosts').children[i]
      const last = value.lastIndex ?? value.index
      const generation = generationRange(value)
      const attempts = last === value.index ? trialNumber((value.index + 1) * size) + ' évaluations' : 'selon la graine'
      const strategy = STRATEGIES[trial.plans[i].strategy]
      const method = showPolicy ? policyText(i) + ' · ' : ''
      box.firstChild.textContent = trialLetters[i] + ' · ' + (hybrid || trial.spatial ? strategy + ' · ' : '') +
        method + (duels ? (trial.memories[i] ? 'Avec duels · ' : 'Sans duel · ') : '') +
        size + ' individus · ' + generation + (hybrid ? '' : ' · ' + attempts)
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
      }
      if (hybrid || duels) ledger.forEach(({ key, cells }) => {
        cells[i].textContent = trialNumber((key === 'spent' ? value.spent : value.cumulative[key] ?? 0) / 1e6)
      })
      box.title = trialNumber(value.spent) + ' MAC utilisées' + (axis === 'energy' ? ' sur ' + trialNumber(x) : '')
    })
    const label = axis === 'energy' ? tickLabel(index) + ' MMAC' :
      axis === 'count' ? tickLabel(index) + ' évaluations' : 'Génération ' + x
    slider.setAttribute('aria-valuetext', label)
    get('trialPosition').textContent = label
    const cost = axis === 'energy' ? 'Chaque population s’arrête à la dernière génération complète sous ce plafond.' :
      axis === 'count' ? 'Chaque point compare autant de réseaux évalués, fondateurs compris.' +
        (duels ? ' Les duels supplémentaires comptent dans les MAC uniquement.' : '') :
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
    const difference = twelve ? 'Les écarts indiquent le gain des taux héréditaires sur les taux fixes, en points de pourcentage. ' : ''
    get('trialInsight').textContent = difference + reference + (learning ? matched + ' ' : '') + cost + hint
    timeline.energy.trial(values.map((v, i) => ({
      label: trialLetters[i] + ' (' + (hybrid || trial.spatial ? STRATEGIES[trial.plans[i].strategy] : gridText(trial.sides[i])) +
        (showPolicy ? ' · ' + policyText(i) : '') + ')',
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
    // The form can be changed while an earlier result is still displayed.
    // Only the stored trial determines how many series to plot.
    const grouped = trial?.sizes.length >= 6, twelve = trial?.sizes.length === 12
    const profiles = get('sixProfiles'), boxes = get('trialCosts')
    get('sixSummary').hidden = trial?.sizes.length !== 6
    phase.hidden = profiles.hidden = !grouped
    twelveSummary.hidden = plotGroup.hidden = !twelve
    plotGroup.value = 'evolving'
    profiles.querySelector('summary').textContent = twelve ? 'Détail des douze configurations' : 'Détail des six populations'
    phase.value = 'after'
    profiles.open = false
    if (grouped) profiles.append(boxes, get('profileNote'))
    else get('trialInsight').before(boxes, get('profileNote'))
    get('trialBeforeTitle').textContent = grouped ? 'Classique' : 'Avant apprentissage'
    get('trialBeforeTarget').textContent = grouped ? 'Champion' : 'À la naissance'
    get('trialBeforeCurve').setAttribute('aria-label', grouped ? 'Validation en classique' : 'Validation avant apprentissage')
    get('trialPerformance').setAttribute('aria-label', grouped ? 'Validation en 3D' : 'Réussite des champions en validation')
    // Direct pixel-to-output weights do not exist in spatial graphs.
    const spatial = !!trial?.spatial
    get('profileNote').hidden = !spatial
    get('distanceTitle').textContent = spatial ? 'Population' : 'Diversité génétique'
    metric.replaceChildren(spatial ? new Option('Validation moyenne', 'mean') : new Option('Poids directs', 'weights'),
      new Option(spatial ? 'Diversité des neurones' : 'Neurones cachés', 'neurons'))
    metric.setAttribute('aria-label', spatial ? 'Mesure de population' : 'Mesure de diversité')
    get('trialDiversity').setAttribute('aria-label', spatial ? 'Validation moyenne ou diversité des neurones' : 'Diversité des populations')
    const keys = spatial ? SPATIAL_RATE_KEYS : RATE_KEYS
    const labels = spatial ? spatialRateLabels : rateLabels
    rate.replaceChildren(...keys.map(k => new Option(labels[k][0], k)))
    hybrid = trial?.plans.some(p => usesLesson(p.strategy)) ?? false
    // Similar names can denote different events in the two architectures.
    evolvingRates = !!trial?.plans.some(p => p.mutation === 'evolving') &&
      trial.plans.every(p => isSpatialStrategy(p.strategy) === spatial)
    duels = trial?.memories.some(Boolean) ?? false
    get('trialLedger').hidden = !hybrid && !duels
    get('trialTarget').hidden = !hybrid
    viewMode.hidden = grouped || (!hybrid && !evolvingRates)
    viewMode.options[0].hidden = viewMode.options[0].disabled = !hybrid
    viewMode.options[1].textContent = spatial ? 'Après et population' : hybrid ? 'Après et diversité' : 'Validation et diversité'
    viewMode.options[2].hidden = viewMode.options[2].disabled = !evolvingRates
    const contrast = evolvingRates && trial.plans.some(p => p.mutation === 'fixed')
    viewMode.value = contrast || (!hybrid && evolvingRates) ? 'rates' : hybrid ? 'learning' : 'diversity'
    get('trialPerformanceTitle').textContent = grouped ? 'Spatial 3D' : hybrid ? 'Après apprentissage' : 'Validation du champion'
    const classes = timeline.dataset.classes
    grade.replaceChildren(new Option(hybrid ? 'Champion · ensemble' : 'Ensemble', 'all'),
      ...classes.map((name, i) => new Option(name, i)))
    if (hybrid) grade.add(new Option('Population · moyenne', 'mean'))
    grade.value = 'all'
    sample.replaceChildren()
    boxes.replaceChildren()
    if (trial) {
      if (trial.seeds.length > 1) sample.add(new Option('Moyenne des ' + trial.seeds.length + ' essais', 0))
      trial.seeds.forEach((s, i) => sample.add(new Option('Graine ' + s, i + 1)))
      for (const legend of [get('trialBeforeScores'), get('trialScores'), get('trialDistances')]) {
        legend.replaceChildren(...trial.sizes.slice(0, 3).map((_, i) => {
          const label = document.createElement('span')
          label.className = 'arm' + trialLetters[i]
          return label
        }), document.createElement('b'))
      }
      trial.sizes.forEach((_, i) => {
        const box = document.createElement('div')
        box.className = 'arm' + trialLetters[i % 3]
        box.innerHTML = '<span></span><strong></strong><small></small>' + (hybrid ? '<b></b><small></small>' : '') +
          (spatial ? '<small class="trialProfile"></small><small class="trialElapsed"></small>' : '')
        boxes.append(box)
      })
      if (hybrid || duels) ledger = makeLedger(get('trialLedger'), trial.plans, hybrid, duels)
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
    spatialPreset.title = 'Comparer ' + STRATEGIES[CLASSIC_STRATEGIES[strategyIds.indexOf(plan.strategy)]] +
      ' en classique et en 3D à grille et effectif identiques'
    const { uniform, preserve } = selection
    const corrections = view.book.items
    trial = view.trial
    if (trial && (trial.selection.uniform !== uniform || trial.selection.preserve !== preserve ||
        trial.selection.memory !== selection.memory ||
        corrections.length !== trial.corrections.length || corrections.some((item, i) => item !== trial.corrections[i]))) {
      view.trial = trial = null
    }
    source = normalize(dataset.samples[0])
    const mnist = dataset.side === 28
    const alternative = population <= MAX_POPULATION / 2 ? population * 2 : Math.floor(population / 2)
    const custom = suggestedGrid && (suggestedGrid !== side || (suggested && suggested !== population) ||
      suggestedPlan.strategy !== plan.strategy || suggestedPlan.mutation !== plan.mutation ||
      suggestedPlan.memory !== selection.memory)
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
      arm.memory.checked = custom ? (i === 1 ? suggestedPlan.memory : selection.memory) :
        trial?.memories[i] ?? selection.memory
      gridOptions(arm.side, dataset, custom ? grids[i] : trial?.sides[i] ?? grids[i])
    })
    sixSize.value = count >= 6 ? trial.sizes[0] : population
    gridOptions(sixSide, dataset, count >= 6 ? trial.sides[0] : side)
    sixMutation.value = count === 6 ? trial.plans[0].mutation : plan.mutation
    groupMemory.checked = count >= 6 ? trial.memories[0] : selection.memory
    lesson.set(suggestedPlan ?? trial?.plans[0] ?? plan)
    seed.value = trial?.seeds[0] ?? view.run.seed
    limit.value = trial && !trial.budget ? trial.limit : 100
    repeats.value = trial?.seeds.length ?? 3
    mode.value = (custom ? suggestedGrid !== side || strategies[0] !== strategies[1] || suggestedPlan.mutation !== plan.mutation ||
      suggestedPlan.memory !== selection.memory :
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
    const plan = { ...timeline.runLesson.read(), strategy: get('runStrategy').value, mutation: get('mutationMode').value,
      memory: get('runMemory').checked }
    get('resetEvo').close()
    open(+size.value, +get('inputSide').value, plan)
    seed.value = get('evoSeed').value
    controls()
  }
  function applyPreset(group) {
    count = group ? 3 : 2
    mode.value = 'energy'
    const { population, side, plan } = timeline.view.run
    const index = (timeline.spatial ? SPATIAL_STRATEGIES : CLASSIC_STRATEGIES).indexOf(plan.strategy)
    const strategies = group ?? [CLASSIC_STRATEGIES[index], SPATIAL_STRATEGIES[index], index === 1 ? 'darwin' : 'lamarck']
    arms.forEach((arm, i) => {
      arm.strategy.value = strategies[i]
      arm.mutation.value = plan.mutation
      arm.memory.checked = timeline.view.run.selection.memory
      arm.size.value = population
      arm.side.value = side
    })
    preview()
  }
  preset.onclick = () => applyPreset(CLASSIC_STRATEGIES)
  volumePreset.onclick = () => applyPreset(SPATIAL_STRATEGIES)
  spatialPreset.onclick = () => applyPreset()
  function groupPreset(n) {
    count = n
    mode.value = 'energy'
    preview()
  }
  sixPreset.onclick = () => groupPreset(6)
  twelvePreset.onclick = () => groupPreset(12)
  function pair(compareDuels) {
    count = 2
    mode.value = 'energy'
    const { population, side, plan, selection } = timeline.view.run
    arms.forEach((arm, i) => {
      arm.strategy.value = plan.strategy
      arm.mutation.value = compareDuels ? plan.mutation : i === 1 ? 'evolving' : 'fixed'
      arm.memory.checked = compareDuels ? i === 1 : selection.memory
      arm.size.value = population
      arm.side.value = side
    })
    lesson.set(plan)
    preview()
  }
  mutationPreset.onclick = () => pair(false)
  timeline.compareDuels = () => {
    open()
    pair(true)
  }
  dialog.onclose = () => {
    pause()
    trial = series = null
  }
  third.onclick = () => {
    count = count === 2 ? 3 : 2
    if (count === 3) {
      const { sizes, sides, strategies, mutations, memories } = settings()
      if ([0, 1].some(i => sides[i] === sides[2] && sizes[i] === sizes[2] && strategies[i] === strategies[2] &&
          mutations[i] === mutations[2] && memories[i] === memories[2])) {
        const available = [...arms[2].side.options].map(o => +o.value).filter(n => !sides.includes(n))
        arms[2].side.value = available.includes(14) ? 14 : available.at(-1)
      }
      if (new Set(settings().sides).size > 1 || new Set(strategies).size > 1) mode.value = 'energy'
    }
    preview()
  }
  form.oninput = e => {
    if (e.target === budget) defaultBudget = false
    if (arms.some(arm => arm.memory === e.target || arm.mutation === e.target || arm.strategy === e.target ||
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
  plotGroup.onchange = phase.onchange = viewMode.onchange = metric.onchange = rate.onchange = grade.onchange = render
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
