import { MIN_POPULATION, MAX_POPULATION, LAST_GENERATION } from './evolution.mjs'
import { PopulationTrial } from './trials.mjs'
import { rateText, points, countText, drawHistory, curveIndex } from './performance.mjs'
import { palette } from './themes.mjs'

export function setupComparison(timeline) {
  const { get } = timeline
  const dialog = get('populationLab'), form = get('trialForm')
  const a = get('sizeA'), b = get('sizeB'), seed = get('trialSeed'), limit = get('trialLimit')
  const repeats = get('trialRepeats'), start = get('startTrial')
  const grade = get('trialClass'), metric = get('trialMetric'), sample = get('trialSample')
  const slider = get('trialSlider'), equal = get('byBudget')
  const fields = [a, b, seed, limit, repeats]
  const number = n => n.toLocaleString('fr-FR')
  let trial, frame, lastPaint, budget, positions

  for (const input of [a, b]) {
    input.min = MIN_POPULATION
    input.max = MAX_POPULATION
  }
  limit.max = LAST_GENERATION
  function settings() {
    return { sizes: [+a.value, +b.value], seed: +seed.value, limit: +limit.value, repeats: +repeats.value }
  }

  function sameSettings() {
    return trial && trial.sizes[0] === +a.value && trial.sizes[1] === +b.value &&
      trial.seeds[0] === +seed.value && trial.seeds.length === +repeats.value && trial.limit === +limit.value
  }

  function controls() {
    const running = frame != null
    for (const field of fields) field.disabled = running
    b.setCustomValidity(a.value && +a.value === +b.value ? 'Choisis deux effectifs différents.' : '')
    start.textContent = running ? 'Pause' : !sameSettings() ? 'Comparer' : trial.done ? 'Terminé' : 'Reprendre'
    start.disabled = !running && sameSettings() && trial.done
    get('trialProgress').hidden = !trial
    if (!trial) return
    const n = trial.history.length
    get('trialBar').value = n / (trial.limit + 1)
    get('trialStatus').textContent = (!sameSettings() ? 'Essai précédent' : running ? 'Calcul' : trial.done ? 'Terminé' : 'En pause') +
      ' · ' + (n ? 'G' + (n - 1) : 'Départ') + ' / G' + trial.limit
  }

  function render() {
    if (!dialog.open || !trial?.history.length) return
    const tip = positions.length - 1, index = +slider.value
    const times = positions[index], colors = palette()
    const sampleIndex = +sample.value
    const tick = i => budget ? number((i + 1) * trial.batch) : 'G' + i
    const plot = (canvas, values, read) => {
      const current = trial.sizes.map((_, side) => {
        const value = i => read(trial.history[positions[i][side]][sampleIndex][side])
        const v = value(index)
        values.children[side].textContent = (side ? 'B · ' : 'A · ') + rateText(v)
        return value
      })
      const delta = current[1](index) - current[0](index)
      const sign = Math.abs(delta) < .0005 ? '' : delta < 0 ? '−' : '+'
      values.lastElementChild.textContent = 'B − A = ' + sign + points(Math.abs(delta)) + (Math.abs(delta) >= .02 ? ' pts' : ' pt')
      drawHistory(canvas, tip, index, colors, [[current[0], colors.accent, false], [current[1], colors.secondary, true]], true, tick)
    }
    plot(get('trialPerformance'), get('trialScores'), m => grade.value === 'all' ? m.validation : m.recall[+grade.value])
    plot(get('trialDiversity'), get('trialDistances'), m => m[metric.value])
    trial.sizes.forEach((size, side) => {
      const count = (times[side] + 1) * size
      get('trialCosts').children[side].textContent = (side ? 'B' : 'A') + ' · ' + size +
        ' individus · G' + times[side] + ' · ' + number(count) + ' évaluations'
    })
    slider.setAttribute('aria-valuetext', budget ? tick(index) + ' réseaux évalués par population' : 'Génération ' + index)
    const cost = budget ? 'Chaque point compare un même nombre de réseaux évalués, fondateurs compris.' :
      'Une grande population teste plus de réseaux par génération.'
    const hint = equal.disabled ? ' Atteins G' + (trial.batch / Math.min(...trial.sizes) - 1) + ' pour comparer à budget égal.' :
      trial.seeds.length === 1 ? ' Répète l’essai sur plusieurs graines pour mesurer l’effet du hasard.' :
      sampleIndex ? ' Compare avec les autres graines pour voir si le résultat se répète.' :
      ' Les courbes montrent la moyenne des ' + trial.seeds.length + ' essais. Les coûts sont indiqués par essai.'
    get('trialInsight').textContent = cost + hint
  }

  function updatePlots() {
    controls()
    get('trialResults').hidden = !trial?.history.length
    if (!trial?.history.length) return
    equal.disabled = trial.history.length * Math.min(...trial.sizes) < trial.batch
    if (equal.disabled) budget = false
    equal.setAttribute('aria-pressed', budget)
    get('byGeneration').setAttribute('aria-pressed', !budget)
    positions = trial.positions(budget)
    // Set the new bound first, or a range input clamps to the previous frame.
    slider.max = positions.length - 1
    slider.value = slider.max
    slider.disabled = positions.length < 2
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
    if (trial.done || began - lastPaint > 100) {
      lastPaint = began
      updatePlots()
    }
  }

  function prepareSeries() {
    budget = false
    metric.value = 'weights'
    grade.value = 'all'
    sample.replaceChildren()
    if (trial) {
      if (trial.seeds.length > 1) sample.add(new Option('Moyenne des ' + trial.seeds.length + ' essais', 0))
      trial.seeds.forEach((s, i) => sample.add(new Option('Graine ' + s, i + 1)))
    }
    sample.disabled = sample.length < 2
    updatePlots()
  }

  function open(suggested) {
    timeline.stop()
    const { view, dataset } = timeline
    const { population, selection } = view.run
    const { uniform, preserve } = selection
    const corrections = view.book.items
    // A changed protocol starts a fresh comparison. Never continue a paused
    // trial with a different set of drawings or a different selection rule.
    trial = view.trial
    if (trial && (trial.selection.uniform !== uniform || trial.selection.preserve !== preserve ||
        corrections.length !== trial.corrections.length || corrections.some((item, i) => item !== trial.corrections[i]))) {
      view.trial = trial = null
    }
    a.value = trial?.sizes[0] ?? population
    b.value = trial?.sizes[1] ?? (population <= MAX_POPULATION / 2 ? population * 2 : Math.floor(population / 2))
    seed.value = trial?.seeds[0] ?? view.run.seed
    limit.value = trial?.limit ?? 100
    repeats.value = trial?.seeds.length ?? 3
    if (suggested && suggested !== population) {
      a.value = population
      b.value = suggested
    }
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
    open(size.validity.valid ? +size.value : null)
  }
  dialog.onclose = () => {
    pause()
    trial = positions = null
  }
  form.oninput = controls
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
  get('byGeneration').onclick = () => { budget = false; updatePlots() }
  equal.onclick = () => { budget = true; updatePlots() }
  sample.onchange = metric.onchange = grade.onchange = render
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
