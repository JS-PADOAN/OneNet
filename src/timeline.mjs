import { Evolution, LAST_GENERATION, MIN_POPULATION, MAX_POPULATION, assess, classifyInheritance, genome, geneticDiversity } from './evolution.mjs'
import { normalize } from './network.mjs'
import { gridText, gridOptions, reduceImage } from './images.mjs'
import { drawThumbnail } from './drawing.mjs'
import { macText } from './evolution.mjs'
import { palette, recall, remember } from './themes.mjs'
import { PER_CLASS } from './exams.mjs'
import { PerformanceView, points, rateText, countText } from './performance.mjs'
import { CorrectionBook } from './corrections.mjs'
import { setupReproduction } from './reproduction.mjs'
import { setupComparison } from './comparison.mjs'
import { setupEnergy } from './energy.mjs'
import { STRATEGIES, usesLesson, inheritsBirth } from './learning.mjs'
import { lessonControls, strategyNotes, strategyOptions, gainText } from './learningControls.mjs'
import { spatialCost, spatialDistance } from './spatial.mjs'
import { setupMutations } from './mutationControls.mjs'
import { setupChampions } from './champions.mjs'

const errorThresholdLabel = 'Moins de 10 % d’erreur en validation'

export function recordMilestones(view, generation) {
  const { members, index } = generation
  const winner = members[0]
  function record(label, individual) {
    if (individual && !view.moments.has(label)) view.moments.set(label, [index, individual.id])
  }
  record('Origines', winner)
  if (generation.personal) record('Premier examen avec tes dessins', winner)
  record('Premier neurone caché', members.find(m => m.hidden))
  record('Premier croisement ciblé', members.find(m => m.focus?.weakest))
  const guest = generation.reproduction?.guest
  if (guest) record('Premier croisement entre générations', members.find(m => m.parents[1] === guest))
  if (generation.duel?.retained) record('Premier duel gagné par un ancien champion', winner)
  if (index && winner.parents.length === 2 && winner.parents.includes(view.run.history[index - 1].members.at(-1).id)) {
    record('Champion issu du dernier classé', winner)
  }
  if (winner.spatial) {
    record('Premier déplacement', members.find(m => m.events.some(e => e.startsWith('déplacement'))))
    record('Premier nouveau voisin', members.find(m => m.events.some(e => e.startsWith('nouveau voisin'))))
    record('Première naissance', members.find(m => m.events.some(e => e.startsWith('naissance'))))
  } else {
    record('Première chaîne de neurones', members.find(m => m.depth >= 2))
    record('Trois niveaux cachés', members.find(m => m.depth >= 3))
  }
  record('Premier retrait de neurone', members.find(m => m.events.some(e => e.startsWith('retrait'))))
  for (const threshold of [25, 50, 75, 90, 100]) {
    if (winner.validation >= threshold / 100) record('Validation à ' + threshold + ' %', winner)
  }
  if (winner.validation > .90) {
    record(errorThresholdLabel, winner)
    view.firstUnderTen ??= index
    view.underTen = (view.underTen ?? 0) + 1
  }
  // Keep the original snapshot even if a later champion also passes both exams.
  if (!view.goal && winner.accuracy === 1 && winner.validation === 1) {
    view.goal = generation
    record('Objectif atteint', winner)
  }
}

function createView(dataset, seed, book = new CorrectionBook(dataset), population, side, plan) {
  const run = new Evolution(dataset, seed, book.items, population, side, plan)
  const view = { run, book, index: 0, rank: 0, phase: 'after', moments: new Map() }
  recordMilestones(view, run.history[0])
  return view
}

export class Timeline {
  constructor(get, repaint, inspectInput) {
    this.get = get
    this.repaint = repaint
    this.views = new WeakMap()
    this.spatialViews = new WeakMap()
    this.spatial = false
    this.playing = false
    this.performance = new PerformanceView(this, inspectInput)
    this.energy = setupEnergy(get)
    this.runLesson = lessonControls(get, 'runLesson')
    setupMutations(this)
    setupReproduction(this)
    setupComparison(this)
    this.showChampions = setupChampions(this)
    get('genPlay').onclick = () => this.playing ? this.stop() : this.play()
    get('genBack').onclick = () => this.seek(this.view.index - 1)
    get('genNext').onclick = () => { this.stop(); this.move(); this.refresh() }
    get('genTen').onclick = () => this.play(10)
    get('genHundred').onclick = () => this.play(100)
    const autoStop = get('autoStop')
    autoStop.checked = recall('autoStop', true) !== false
    autoStop.onchange = () => remember('autoStop', autoStop.checked)
    get('reviewGoal').onclick = () => this.showGoal()
    get('exploreGoal').onclick = () => {
      get('goalDialog').close()
      document.body.classList.remove('try-input')
      this.seek(this.view.goal.index, 0)
      this.performance.toggle(false)
      get('networkView').focus()
    }
    get('continueGoal').onclick = () => {
      get('goalDialog').close()
      this.seek(this.tip, 0)
      this.play()
      get('genPlay').focus()
    }
    get('rewind').onclick = () => this.seek(0)
    get('present').onclick = () => this.seek(this.tip)
    get('leader').onclick = () => this.seek(this.view.index, 0)
    get('lineage').onclick = () => {
      if (this.branch) return this.seek(this.view.index, 0)
      this.branch = this.view.run.lineage(this.view.index, this.view.rank)
      this.seek(0)
      this.play()
    }
    get('generationSlider').oninput = e => this.seek(+e.target.value)
    get('genSpeed').onchange = () => { if (this.playing) this.play() }
    get('moments').onchange = e => {
      const [index, id] = this.view.moments.get(e.target.value)
      if (e.target.value === errorThresholdLabel) this.view.phase = 'after'
      this.visit(index, id)
    }
    get('tryDrawing').onclick = () => {
      this.stop()
      document.body.classList.add('try-input')
    }
    get('showRoster').onclick = () => {
      document.body.classList.remove('try-input')
      this.revealRank()
    }
    get('fitness').onclick = () => {
      this.stop()
      const m = this.member, count = this.view.run.training.images.length
      const personal = this.generation.personal
      get('examDrawings').textContent = personal ? 'Cet examen inclut ' +
        countText(personal, 'dessin personnel', 'dessins personnels') + ' et une variante de chaque dessin.' :
        'Cet examen utilise uniquement les images du jeu d’entraînement et leurs variantes.'
      get('scoreTitle').textContent = 'Score de sélection · #' + m.id
      get('examOverall').textContent = Math.round(m.accuracy * count) + ' / ' + count + ' · ' + rateText(m.accuracy)
      get('examWeakest').textContent = this.dataset.classes[m.weakestClass] + ' · ' +
        Math.round(m.weakest * PER_CLASS) + ' / ' + PER_CLASS + ' · ' + rateText(m.weakest)
      get('examFormula').textContent = '0,8 × ' + points(m.accuracy) + ' + 0,2 × ' + points(m.weakest) +
        ' ≈ ' + points(m.fitness) + ' / 100'
      get('examValidation').textContent = 'En validation, ce réseau reconnaît ' +
        Math.round(m.validation * this.view.run.validation.images.length) + ' images sur ' +
        this.view.run.validation.images.length + ' (' + rateText(m.validation) + ').'
      get('scoreDetail').showModal()
    }
    const chart = get('evoCurve')
    chart.onpointerdown = e => {
      const rect = chart.getBoundingClientRect()
      this.seek(Math.round(this.tip * (e.clientX - rect.left) / rect.width))
    }
    new ResizeObserver(() => this.plot()).observe(chart)
    const size = get('populationSize')
    size.min = MIN_POPULATION
    size.max = MAX_POPULATION
    const side = get('inputSide')
    side.onchange = () => {
      const inputs = (+side.value) ** 2, outputs = this.dataset.classes.length
      const { connections, macs } = this.spatial ? spatialCost(inputs, outputs) :
        { connections: inputs * outputs, macs: inputs * outputs }
      drawThumbnail(get('gridExample'), reduceImage(normalize(this.dataset.samples[0]), +side.value))
      get('gridInputs').textContent = inputs + ' entrées · ' + connections.toLocaleString('fr-FR') + ' liens'
      get('gridCost').textContent = macText(macs) + ' par image à G0 · Source ' + gridText(this.dataset.side ?? 8)
    }
    const strategy = get('runStrategy')
    strategy.onchange = () => {
      get('strategyHint').textContent = strategyNotes[strategy.value]
      this.runLesson.show(usesLesson(strategy.value))
    }
    get('newRun').onclick = get('gridButton').onclick = get('strategyButton').onclick = get('resizePopulation').onclick = () => {
      this.stop()
      strategyOptions(strategy, this.spatial)
      strategy.value = this.view.run.plan.strategy
      get('mutationMode').value = this.view.run.plan.mutation
      get('runMemory').checked = this.view.run.selection.memory
      get('mutationMode').onchange()
      this.runLesson.set(this.view.run.plan)
      strategy.onchange()
      size.value = this.view.run.population
      gridOptions(side, this.dataset, this.view.run.side)
      side.onchange()
      get('evoSeed').value = this.view.run.seed
      const history = this.tip ? 'les générations 0 à ' + this.tip : 'la génération initiale'
      get('resetInfo').textContent = 'Cette action remplacera ' + history + ' du jeu « ' + this.dataset.name +
        ' » en mode ' + (this.spatial ? 'spatial 3D' : 'classique') + '. Les autres expériences restent intactes.'
      get('resetEvo').showModal()
      get('resetEvo').scrollTop = 0
    }
    get('cancelReset').onclick = () => get('resetEvo').close()
    get('diversity').onclick = () => this.explainDiversity()
    get('energy').onclick = () => {
      this.stop()
      const generation = this.generation, m = this.member
      const links = generation.members.reduce((sum, member) => sum + member.connections, 0)
      const formatCost = n => n.toLocaleString('fr-FR') + ' MAC'
      get('unitLabel').textContent = '#' + m.id + ' · par image'
      get('unitCost').textContent = formatCost(m.macs)
      get('generationLabel').textContent = 'Population · G' + generation.index
      get('generationCost').textContent = formatCost(generation.cost)
      get('cumulativeCost').textContent = formatCost(generation.spent)
      this.energy.individual([{ label: '#' + m.id, spent: generation.spent, macs: m.macs }])
      if (m.spatial) {
        get('spaceCost').textContent = 'Pour cet individu, le premier cycle utilise ' + (2 * m.inputs) +
          ' MAC pour les pixels. Chacun des ' + (m.cycles - 1) + ' cycles suivants utilise ' + (5 * m.hidden) +
          ' MAC pour les voisins et la mémoire. Les sorties en ajoutent ' + (m.hidden * m.outputs) + '.'
      }
      get('energyFormula').textContent = 'À cette génération, les ' + generation.members.length + ' individus totalisent ' +
        links.toLocaleString('fr-FR') + ' liens. Chacun traite ' + m.outputs * PER_CLASS + ' images en sélection et ' +
        this.view.run.validation.images.length + ' en validation. Les copies repassent les deux examens.'
      const { costs, cumulative } = generation
      if (costs.duel) get('energyFormula').textContent += ' L’ancien champion repasse seulement la sélection. Son duel ajoute ' +
        formatCost(costs.duel) + ' au total de cette génération.'
      get('duelCost').hidden = get('duelCostLabel').hidden = !costs.duel
      get('duelCost').textContent = formatCost(costs.duel ?? 0)
      get('learningCosts').hidden = get('costLesson').hidden = !costs.forward
      if (costs.forward) {
        get('evalCost').textContent = formatCost(costs.evaluation)
        get('baselineCost').textContent = formatCost(costs.baseline)
        get('practiceCost').textContent = formatCost(costs.forward)
        get('backpropCost').textContent = formatCost(costs.backward)
        get('updateCost').textContent = formatCost(costs.update)
        get('costLesson').textContent = countText(generation.members.filter(m => m.trained).length, 'élève', 'élèves') +
          ' · ' + this.view.run.practiceCount + ' images par élève. ' + (this.spatial ?
            'L’erreur remonte chaque cycle. Les poids récurrents cumulent les gradients des cycles et sont ajustés une fois par lot.' :
            'La rétropropagation calcule le gradient de chaque poids et renvoie l’erreur vers les neurones cachés.') +
          ' Depuis G0, elle représente ' +
          macText(cumulative.backward) + '.'
      }
      get('energyDetail').showModal()
    }
    get('seedForm').onsubmit = e => {
      e.preventDefault()
      get('resetEvo').close()
      const plan = { ...this.runLesson.read(), strategy: strategy.value, mutation: get('mutationMode').value }
      const views = this.spatial ? this.spatialViews : this.views
      const next = createView(this.dataset, +get('evoSeed').value, this.view.book, +size.value, +side.value, plan)
      next.run.selection.memory = get('runMemory').checked
      views.set(this.dataset, next)
      this.load(this.dataset)
    }
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.stop() })
  }

  get tip() { return this.view.run.history.length - 1 }
  get generation() { return this.view.run.history[this.view.index] }
  get member() { return this.generation.members[this.view.rank] }

  explainDiversity() {
    this.stop()
    const { get } = this, { members, index, diversity } = this.generation
    const n = members.length, champion = genome(members[0], 'inherited'), select = get('pairMember')
    get('diversityTitle').textContent = 'Diversité génétique · G' + index
    get('geneticPairs').textContent = 'On compare les ' + n + ' individus deux par deux. Chaque pourcentage est la moyenne des ' +
      (n * (n - 1) / 2).toLocaleString('fr-FR') + ' paires possibles.'
    get('weightDistance').textContent = rateText(diversity.weights)
    get('weightKind').textContent = this.spatial ? 'Poids de sortie différents' : 'Poids directs différents'
    get('directNote').hidden = this.spatial
    get('neuronDistance').textContent = rateText(diversity.neurons)
    get('pairLabel').textContent = 'Compare le champion #' + members[0].id + ' avec'
    select.replaceChildren(...members.slice(1).map((m, i) => new Option('#' + m.id + ' · Rang ' + (i + 2), i + 1)))
    select.value = this.view.rank || n - 1
    select.onchange = () => {
      const peer = genome(members[+select.value], 'inherited')
      const { weights, neurons } = geneticDiversity([champion, peer])
      const count = this.spatial ? spatialDistance(champion, peer).total : champion.direct.length
      get('pairResult').textContent = 'Poids différents · ' + Math.round(weights * count) + ' sur ' + count +
        ' (' + rateText(weights) + '). Neurones cachés non partagés · ' + rateText(neurons) + '.'
    }
    select.onchange()
    get('diversityDetail').showModal()
  }

  showGoal() {
    this.stop()
    const { get, view, dataset } = this
    const { index, members } = view.goal
    const champion = members[0]
    // Only consult the held-out test once the champion has already been saved.
    view.testAccuracy ??= assess(champion, {
      images: dataset.samples.map(x => reduceImage(normalize(x), view.run.side)), labels: dataset.labels
    }).accuracy
    const result = (id, rate, count) => {
      get(id).querySelector('strong').textContent = Math.round(rate * count) + ' / ' + count
      get(id).querySelector('span').textContent = rate === 1 ? '100 %' : rateText(rate)
    }
    get('goalChampion').textContent = 'Champion #' + champion.id + ' · ' + dataset.name
    get('goalGeneration').textContent = index
    result('goalSelection', champion.accuracy, PER_CLASS * champion.outputs)
    result('goalValidation', champion.validation, view.run.validation.images.length)
    result('goalTest', view.testAccuracy, dataset.labels.length)
    get('continueGoal').hidden = get('goalHint').hidden = this.tip === LAST_GENERATION
    get('continueGoal').querySelector('span').textContent = index === this.tip ?
      'Continuer l’évolution' : 'Continuer depuis G' + this.tip
    get('goalDialog').showModal()
  }

  load(dataset, spatial = this.spatial) {
    this.stop()
    this.branch = null
    this.dataset = dataset
    this.spatial = spatial
    const views = spatial ? this.spatialViews : this.views
    if (!views.has(dataset)) {
      // Share corrections, but never the population, RNG or timeline.
      const other = (spatial ? this.views : this.spatialViews).get(dataset)
      const view = createView(dataset, other?.run.seed ?? 42, other?.book, other?.run.population, other?.run.side,
        { strategy: spatial ? 'spatial' : 'darwin' })
      if (other) view.run.selection = { ...other.run.selection }
      views.set(dataset, view)
    }
    this.view = views.get(dataset)
    this.get('classicMode').setAttribute('aria-pressed', !spatial)
    this.get('spatialMode').setAttribute('aria-pressed', spatial)
    this.get('evoCurve').setAttribute('aria-label', 'Validation du champion, validation moyenne et diversité des poids ' +
      (spatial ? 'de sortie' : 'directs') + ' par génération')
    this.get('activeGrid').textContent = gridText(this.view.run.side)
    this.get('activeStrategy').textContent = STRATEGIES[this.view.run.plan.strategy]
    this.get('activeMutation').textContent = this.view.run.plan.mutation === 'fixed' ? 'Taux fixes' : 'Taux héréditaires'
    this.get('populationCount').textContent = this.view.run.population
    this.buttons = this.generation.members.map((_, rank) => {
      const row = document.createElement('button')
      row.className = 'rank-line'
      row.innerHTML = '<span></span><span></span><span><i></i><b></b></span>'
      row.onclick = () => this.seek(this.view.index, rank)
      return row
    })
    this.get('ranking').replaceChildren(...this.buttons)
    this.get('correctionCount').textContent = this.view.book.items.length
    document.body.classList.remove('try-input')
    this.performance.load()
    this.refresh()
  }

  visit(index, id) {
    const rank = this.view.run.history[index].members.findIndex(m => m.id === id)
    this.seek(index, rank)
  }

  revealRank() {
    const box = this.get('ranking'), row = this.buttons[this.view.rank]
    if (row.offsetTop < box.scrollTop) box.scrollTop = row.offsetTop
    else if (row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight) {
      box.scrollTop = row.offsetTop + row.offsetHeight - box.clientHeight
    }
  }

  seek(index, rank) {
    this.stop()
    this.view.index = Math.min(this.tip, Math.max(0, index))
    if (rank != null || this.view.index >= this.branch?.length) this.branch = null
    this.view.rank = rank ?? this.branch?.[this.view.index] ?? 0
    if (this.view.index === this.branch?.length - 1) this.branch = null
    this.refresh()
  }

  move() {
    if (this.view.index === LAST_GENERATION) return
    if (this.view.index === this.tip) recordMilestones(this.view, this.view.run.advance())
    this.view.index++
    this.view.rank = this.branch?.[this.view.index] ?? 0
    if (this.view.index === this.branch?.length - 1) this.branch = null
  }

  stop() {
    cancelAnimationFrame(this.frame)
    this.playing = false
    if (this.view && document.body.classList.contains('evolving')) this.transport()
  }

  play(count) {
    this.stop()
    const limit = this.branch ? this.branch.length - 1 : LAST_GENERATION
    const end = Math.min(limit, count ? this.view.index + count : limit)
    const delay = count ? 16 : 1000 / +this.get('genSpeed').value
    this.playing = true
    let due = this.branch ? performance.now() + delay : 0
    const tick = time => {
      if (!this.playing) return
      if (time >= due) {
        this.move()
        if (this.view.index >= end) this.playing = false
        this.refresh()
        due = time + delay
      }
      if (this.playing) this.frame = requestAnimationFrame(tick)
    }
    this.transport()
    this.frame = requestAnimationFrame(tick)
  }

  transport() {
    const get = this.get, { index } = this.view
    const atEnd = index >= LAST_GENERATION
    get('genPlay').querySelector('use').setAttribute('href', this.playing ? '#pause' : '#start')
    get('genPlay').querySelector('span').textContent = this.playing ? 'Pause' :
      atEnd ? 'Fin du parcours' : index < this.tip ? 'Reprendre' : 'Faire évoluer'
    get('rewind').disabled = get('genBack').disabled = !index
    for (const id of ['genPlay', 'genNext', 'genTen', 'genHundred']) get(id).disabled = atEnd
    get('present').disabled = index === this.tip
    get('present').textContent = 'Présent · G' + this.tip
    get('generationSlider').disabled = !this.tip
    get('generationSlider').max = this.tip
    get('generationSlider').value = index
    get('cursorLabel').textContent = 'G' + index + ' / ' + this.tip
    get('state').textContent = this.playing ? (index < this.tip ? 'Relecture' : 'Évolution en cours') :
      index < this.tip ? 'Dans le passé' : 'Graine ' + this.view.run.seed
  }

  refresh() {
    const get = this.get, { members, index, mean } = this.generation
    const m = this.member
    this.transport()
    get('generation').textContent = index
    get('netTitle').textContent = 'Individu #' + m.id
    get('netIcon').querySelector('use').setAttribute('href', this.view.rank === 0 ? '#crown' : '#network')
    const hybrid = !!this.view.run.practiceCount
    get('scoreValue').textContent = (m.trained ? 'Score après ' : 'Score ') + points(m.fitness) + ' / 100'
    get('learningStage').hidden = !hybrid
    get('validation').hidden = hybrid
    get('atBirth').querySelector('b').textContent = rateText((m.before ?? m).validation)
    get('afterLesson').querySelector('b').textContent = rateText(m.validation)
    get('learningGain').textContent = m.trained ? gainText(m.before.validation, m.validation) : 'Sans apprentissage'
    get('learningGain').disabled = !m.trained
    get('learningGain').classList.toggle('loss', m.trained && m.before.validation > m.validation)
    get('validation').textContent = 'Validation ' + rateText(m.validation)
    get('validation').title = this.view.run.validation.images.length + ' exemples réservés'
    get('geneCount').textContent = m.connections + ' liens · ' + countText(m.hidden, 'neurone caché', 'neurones cachés')
    get('beforeHigh').hidden = !hybrid
    get('beforeHigh').textContent = 'Champion avant ' + rateText((members[0].before ?? members[0]).validation)
    get('high').textContent = (hybrid ? 'Après ' : 'Validation du champion ') + rateText(members[0].validation)
    get('average').textContent = 'Moyenne ' + rateText(mean)
    get('diversityValue').textContent = 'Diversité ' + rateText(this.generation.diversity.weights)
    get('totalCost').textContent = macText(this.generation.spent)
    this.buttons.forEach((row, i) => {
      const individual = members[i]
      row.setAttribute('aria-pressed', this.view.rank === i)
      row.setAttribute('aria-label', 'Individu #' + individual.id + ', score ' + points(individual.fitness) + ' sur 100' + (i ? '' : ', meilleur'))
      row.children[0].innerHTML = (i ? '' : '<svg><use href="#crown"/></svg>') + '#' + individual.id
      row.children[1].textContent = individual.hidden
      row.querySelector('i').style.setProperty('--score', individual.fitness * 100 + '%')
      row.querySelector('b').textContent = points(individual.fitness)
    })
    this.revealRank()
    this.showChampions()
    this.narrate()
    const select = get('moments')
    if (select.options.length !== this.view.moments.size + 1 || this.lastRun !== this.view.run) {
      this.lastRun = this.view.run
      select.replaceChildren(new Option('Moments clés', ''))
      select.options[0].disabled = true
      for (const [label, [at]] of this.view.moments) select.add(new Option('G' + at + ' · ' + label, label))
      const { goal } = this.view
      get('reviewGoal').hidden = !goal
      if (goal) get('reviewGoal').querySelector('span').textContent = 'Bilan · G' + goal.index
    }
    select.selectedIndex = 0
    this.performance.refresh()
    this.plot()
    this.repaint()
    // All ways of advancing, including a manual draw, pass here before the next frame.
    if (this.view.goal && !this.view.goalHandled) {
      this.view.goalHandled = true
      if (get('autoStop').checked) {
        get('breeding').close()
        this.showGoal()
      }
    }
  }

  inheritance(graph) {
    const m = this.member
    const parents = m.parents.map(id => this.view.run.parent(id))
    const counts = classifyInheritance(graph, parents)
    const keys = {
      first: ['accent', 'Parent #' + m.parents[0]],
      second: ['secondary', 'Parent #' + m.parents[1]],
      common: ['dim', 'En commun'],
      changed: ['mutation', 'Nouveaux ou modifiés'],
      initial: ['accent', 'Poids initiaux']
    }
    const colors = palette()
    graph.origins = {}
    this.get('geneKey').innerHTML = Object.entries(keys).map(([key, [color, label]]) => {
      graph.origins[key] = colors[color]
      return counts[key] ? '<span><i style="background:var(--' + color + ')"></i>' + label + ' · ' + counts[key] + '</span>' : ''
    }).join('')
    if (this.view.run.practiceCount) this.get('geneKey').prepend('À la naissance · ')
  }

  narrate() {
    const get = this.get, { index, run, rank } = this.view, m = this.member
    const parents = get('parents')
    parents.replaceChildren()
    get('leader').disabled = !rank
    get('lineage').hidden = !index && !this.branch
    get('lineage').textContent = this.branch ? 'Quitter la lignée' : 'Revoir la lignée'
    if (this.branch) {
      const end = this.branch.length - 1
      const descendant = run.history[end].members[this.branch[end]]
      get('origin').textContent = 'Lignée de #' + descendant.id
      get('story').textContent = !index ? 'Voici son ancêtre fondateur. La lecture suit le parent le mieux classé de la génération précédente.' :
        m.parents.length === 1 ? 'Copie intacte de #' + m.parents[0] + '. Son génome a franchi la sélection.' :
        'Croisement de #' + m.parents.join(' et #') + ' · ' + (m.events.join(', ') || 'mutation des poids') + '.'
      get('evoHint').textContent = 'Génération ' + index + ' sur ' + end + ' · rang ' + (rank + 1) + ' sur ' + run.population
      return
    }
    if (!index) {
      if (m.spatial) {
        get('origin').textContent = 'Les premiers réseaux 3D'
        get('story').textContent = run.population + ' réseaux naissent avec ' + m.hidden + ' neurones chacun. Chaque pixel alimente deux neurones proches. Ils échangent des signaux pendant ' + m.cycles + ' cycles avant la prédiction.'
        get('evoHint').textContent = run.practiceCount ? strategyNotes[run.plan.strategy] :
          'Lance l’évolution pour voir changer les positions, les voisins et le nombre de cycles.'
        return
      }
      get('origin').textContent = 'Les origines'
      get('story').textContent = run.population + ' réseaux naissent sans neurone caché. Chacun relie les ' + run.inputs + ' pixels aux ' +
        m.outputs + ' sorties par ' + m.connections + ' poids aléatoires. Lequel laissera des descendants ?'
      get('evoHint').textContent = 'Lance l’évolution ou avance d’une génération avec +1.'
      return
    }
    const previous = run.history[index - 1].members
    const inherited = m.parents.length === 1
    const parent = previous.find(p => p.id === m.parents[0])
    const delta = Math.round((m.validation - parent.validation) * run.validation.images.length)
    get('origin').textContent = inherited ? 'Lignée préservée' : m.events.some(e => e.startsWith('naissance')) ?
      'Un nouveau neurone' : 'Croisement et mutations'
    get('story').textContent = inherited ?
      'Le génome de #' + parent.id + ' est conservé intact pour ' + (parent === previous[0] ? 'son score.' : 'sa faible perte.') :
      'Deux parents transmettent leurs gènes. Mutation des poids' + (m.events.length ? ', ' + m.events.join(', ') : '') + '.'
    if (m.focus) {
      const name = this.dataset.classes[m.focus.output]
      get('origin').textContent = 'Croisement ciblé'
      get('story').textContent = 'La sortie « ' + name + ' » ' + (m.focus.weakest ?
        'était un point faible de #' + parent.id : 'a été tirée au sort') +
        '. Seuls ses poids et son biais peuvent changer. Les autres sorties gardent leurs poids.'
    }
    const mixed = m.parents.some(id => run.generationOf(id) !== index - 1)
    if (mixed) {
      get('origin').textContent = 'Croisement entre générations'
      get('story').textContent = 'Le champion #' + m.parents[1] + ' a gagné le duel en G' + (index - 1) +
        '. Cet enfant combine ses poids ' + (inheritsBirth(run.plan.strategy) ? 'de naissance' : 'finaux') +
        ' avec ceux de #' + parent.id + ' avant mutation.'
    }
    parents.append(inherited ? 'Parent ' : 'Parents ')
    for (const id of m.parents) {
      const button = document.createElement('button')
      const at = run.generationOf(id)
      button.textContent = '#' + id + (mixed ? ' · G' + at : '')
      button.title = 'Inspecter le parent en génération ' + at
      button.onclick = () => this.visit(at, id)
      parents.append(button)
    }
    if (!mixed) parents.append(' · G' + (index - 1))
    if (run.practiceCount) {
      if (inherited) get('story').textContent = 'Copie des poids ' + (inheritsBirth(run.plan.strategy) ?
        'de naissance' : 'finaux') + ' de #' + parent.id + '. Cette copie passe ensuite son propre examen.'
      if (m.focus) get('story').textContent += ' L’apprentissage peut ensuite modifier les autres poids.'
    }
    get('evoHint').textContent = inherited && !run.practiceCount ?
      'Même réseau, nouvel examen. Son score peut varier, sa validation reste identique.' :
      (delta ? (delta > 0 ? '+' : '−') + countText(Math.abs(delta), 'réussite', 'réussites') : 'Autant de réussites') +
        ' sur ' + run.validation.images.length + ' en validation par rapport à #' + parent.id + '.'
  }

  plot() {
    const canvas = this.get('evoCurve')
    if (!this.view || !canvas.clientWidth) return
    const width = canvas.clientWidth, height = canvas.clientHeight, ratio = Math.min(devicePixelRatio || 1, 2)
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
    }
    const ctx = canvas.getContext('2d'), colors = palette()
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, width, height)
    const x = i => 6 + (width - 12) * i / (this.tip || 1)
    const y = v => height - 6 - (height - 12) * v
    const line = (x1, y1, x2, y2, color) => {
      ctx.strokeStyle = color
      ctx.beginPath()
      ctx.moveTo(x1, y1)
      ctx.lineTo(x2, y2)
      ctx.stroke()
    }
    ctx.lineWidth = 1
    for (const v of [0, .5, 1]) line(0, y(v), width, y(v), colors.line)
    const { run, index } = this.view
    line(x(index), 0, x(index), height, colors.dim)
    ctx.lineWidth = 2
    for (const [value, color, dash] of [
      [g => g.diversity.weights, colors.mutation, [4, 3]],
      [g => g.mean, colors.secondary, []],
      [g => g.record.validation, colors.ink, [7, 5]],
      ...(run.practiceCount ? [[g => (g.members[0].before ?? g.members[0]).validation, colors.dim, [3, 3]]] : []),
      [g => g.members[0].validation, colors.accent, []]
    ]) {
      ctx.setLineDash(dash)
      ctx.strokeStyle = ctx.fillStyle = color
      ctx.beginPath()
      for (const g of run.history) ctx.lineTo(x(g.index), y(value(g)))
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(x(index), y(value(run.history[index])), 4, 0, 2 * Math.PI)
      ctx.fill()
    }
  }
}
