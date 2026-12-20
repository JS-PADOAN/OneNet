import { architecture, parameterCount, normalize, best, forward, backward, evaluate, Trainer } from './network.mjs'
import { Timeline } from './timeline.mjs'
import { inspectGenome } from './evolution.mjs'
import { Diagram } from './diagram.mjs'
import { SpatialView } from './volume.mjs'
import { palette, setupThemes } from './themes.mjs'
import { setupCourse } from './course.mjs'
import { Drawing } from './drawing.mjs'
import { setupCorrections } from './corrections.mjs'
import { Replay, curve } from './replay.mjs'
import { decodeMnist, reduceImage } from './images.mjs'
import { CascadeView } from './cascadeView.mjs'

const $ = id => document.getElementById(id)
const format = value => value.toLocaleString('fr-FR')
const percent = (value, digits = 1) => (value * 100).toFixed(digits).replace('.', ',') + ' %'
function makeSession(data) {
  const tests = data.samples.map(normalize)
  return { data, tests, model: data, test: evaluate(data.weights, tests, data.labels) }
}
const sessions = JSON.parse($('models').textContent).map((data, i) => {
  $('dataset').add(new Option(data.name, i))
  return makeSession(data)
})
const mnistIndex = sessions.length
$('dataset').add(new Option('MNIST · 28 × 28', mnistIndex))
let loadingMnist

// The cascade only needs the original images. Browsing it never replaces
// the selected dataset, a running population or a personal classifier.
function mnistImages() {
  loadingMnist ??= decodeMnist($('mnistData').textContent, JSON.parse($('mnistModel').textContent))
    .catch(error => { loadingMnist = null; throw error })
  return loadingMnist
}
const cascadeView = new CascadeView($, mnistImages)

const diagram = new Diagram($('net'), $('focus'))
const replay = new Replay($)
const timeline = new Timeline($, render, showValidation)
const volume = new SpatialView($, () => timeline.stop())
let session, data, demo, frame, lastPaint
let showGenes = false, evolving = false, training = false, running = false, reverse = false
let input, sample, mistake, prediction, validationTarget
const pad = new Drawing($('pad'), $('history'), image => {
  input = image
  validationTarget = null
  $('status').textContent = 'Effacez pour recommencer'
  render()
  return data.classes[prediction] || '—'
}, () => { stopDemo(); timeline.stop() })

function personalInput() {
  return evolving && !pad.example && input?.some(Boolean) ? input : null
}

setupCorrections(timeline, personalInput, label => {
  $('target').value = label
  render()
})

function playButton(id, playing, text) {
  $(id).querySelector('use').setAttribute('href', playing ? '#pause' : '#start')
  $(id).querySelector('span').textContent = text
}

function stopDemo() {
  clearInterval(demo)
  demo = null
  playButton('play', false, 'Lancer la démo')
}

function showSample(index) {
  validationTarget = null
  sample = index
  input = session.tests[index]
  pad.show(input)
  $('target').value = data.labels[index]
  $('status').textContent = 'Exemple ' + (index + 1) + ' / ' + session.tests.length + ' · Cible ' + data.classes[data.labels[index]]
  render()
}

function showValidation(image, target) {
  validationTarget = target
  sample = -1
  const run = timeline.view.run
  input = run.nativeValidation[run.validation.images.indexOf(image)]
  pad.show(input)
  $('target').value = target
  $('status').textContent = 'Validation · Cible ' + data.classes[target]
  document.body.classList.add('try-input')
  direction(false)
}

function advance(step) {
  const count = session.tests.length
  showSample(sample === -1 && step === -1 ? count - 1 : (sample + step + count) % count)
}

$('prev').onclick = () => { stopDemo(); advance(-1) }
$('next').onclick = () => { stopDemo(); advance(1) }
$('evoSample').onclick = () => { timeline.stop(); advance(1) }
$('wrong').onclick = () => {
  stopDemo()
  const errors = session.test.errors
  if (errors.length) showSample(errors[mistake++ % errors.length])
}
$('play').onclick = () => {
  if (demo) return stopDemo()
  playButton('play', true, 'Pause')
  advance(1)
  demo = setInterval(() => advance(1), 2600)
}

function promptDrawing() {
  $('status').textContent = [
    'Dessinez un chiffre de 0 à 9',
    'Dessinez un cercle, carré ou triangle',
    'Dessinez un signe +, −, × ou =',
    'Dessinez un chiffre de 0 à 9'
  ][sessions.indexOf(session)]
}

$('clear').onclick = () => {
  stopDemo()
  validationTarget = null
  pad.clear()
  input = new Float64Array(pad.side ** 2)
  promptDrawing()
  render()
}

function showPrediction(probabilities) {
  const blank = prediction === -1
  $('num').textContent = blank ? '—' : data.classes[prediction]
  $('num').classList.toggle('word', $('num').textContent.length > 1)
  $('score').textContent = blank ? '—' : percent(probabilities[prediction])
  probabilities.forEach((v, i) => {
    const row = $('bars').children[i]
    row.classList.toggle('winner', i === prediction)
    row.querySelector('b').style.width = v * 100 + '%'
    row.lastChild.textContent = blank ? '—' : v > 0 && v < .001 ? '< 0,1 %' : percent(v)
  })
}

function render() {
  $('correctDrawing').disabled = !personalInput()
  const { model } = session
  const idx = model.sample ?? 0
  const x = training ? model.input?.(idx) ?? normalize(data.train[idx]) :
    evolving ? reduceImage(input, timeline.view.run.side) : input
  const target = training ? data.targets[idx] : +$('target').value
  const blank = !x.some(Boolean)
  const spatial = evolving && timeline.spatial
  document.body.classList.toggle('spatial', spatial)
  const phase = evolving && showGenes && !spatial ? 'birth' : timeline.view?.phase
  if (evolving) {
    $('atBirth').setAttribute('aria-pressed', phase === 'birth')
    $('afterLesson').setAttribute('aria-pressed', phase === 'after')
  }
  if (spatial) {
    const expected = validationTarget ?? (sample >= 0 && pad.example ? data.labels[sample] : null)
    $('signalTarget').textContent = expected == null ? 'Dessin' :
      (validationTarget == null ? 'Cible ' : 'Validation · ') + data.classes[expected]
    const trace = volume.display(timeline.member, x, data.classes, timeline.playing, phase)
    prediction = blank ? -1 : trace.prediction
    showPrediction(trace.probabilities)
    return
  }
  volume.clear()
  const graph = evolving ? inspectGenome(timeline.member, x, target, phase) : null
  if (graph && showGenes) timeline.inheritance(graph)
  const values = graph?.layers ?? (blank ? architecture(model.weights).map(n => new Float64Array(n)) : forward(model.weights, x))
  if (blank && graph) values.forEach(layer => layer.fill(0))
  const scores = values.at(-1)
  prediction = blank ? -1 : best(scores)
  const gradients = reverse && !blank ? graph?.gradients ?? backward(model.weights, values, target) : null
  diagram.render(model.weights, values, gradients, data.classes, graph, evolving ? timeline.member.id : null)
  $('targetLabel').hidden = !reverse || training || blank
  $('summary').textContent = blank ? 'En attente' : reverse
    ? 'Perte ' + (-Math.log(Math.max(scores[target], Number.MIN_VALUE))).toFixed(4).replace('.', ',')
    : values.slice(1, -1).reduce((sum, h) => sum + h.filter(v => v > 0).length, 0) + ' neurones actifs'
  if (evolving && !reverse && !blank) {
    $('summary').textContent = validationTarget != null ? 'Validation · Cible ' + data.classes[validationTarget] :
      sample >= 0 && pad.example ? 'Cible ' + data.classes[data.labels[sample]] + ' · exemple ' + (sample + 1) :
      timeline.member.depth ? 'Profondeur ' + timeline.member.depth : 'Connexions directes'
  }
  if (training) {
    $('expected').textContent = data.classes[target]
    $('guess').textContent = data.classes[prediction]
    progress()
  } else showPrediction(scores)
}

function direction(back, genes = false) {
  reverse = back
  showGenes = genes
  $('inheritance').setAttribute('aria-pressed', genes)
  $('geneKey').hidden = !genes
  $('activityKey').hidden = genes
  $('forward').setAttribute('aria-pressed', !back && !genes)
  $('backward').setAttribute('aria-pressed', back)
  $('positive').textContent = back ? 'Gradient positif' : 'Poids positif'
  $('negative').textContent = back ? 'Gradient négatif' : 'Poids négatif'
  render()
}

$('forward').onclick = () => direction(false)
$('inheritance').onclick = () => direction(false, true)
$('backward').onclick = () => direction(true)
for (const [id, phase] of [['atBirth', 'birth'], ['afterLesson', 'after']]) {
  $(id).onclick = () => {
    timeline.stop()
    timeline.view.phase = phase
    direction(reverse)
  }
}
$('target').onchange = () => { stopDemo(); render() }
$('target').onpointerdown = stopDemo

function metadata() {
  const { model, test, trainer } = session
  const sizes = architecture(model.weights)
  $('accuracy').textContent = test ? percent(test.accuracy, 2) + ' de précision' : 'Test en attente'
  $('params').textContent = format(parameterCount(sizes)) + ' paramètres'
  $('structure').textContent = sizes.join(' → ')
  $('state').textContent = running ? 'Entraînement en cours' : trainer ? 'En pause' :
    model === data ? 'Modèle de référence' : 'Modèle personnel'
  $('wrong').disabled = !test?.errors.length
  $('wrong').title = !test ? 'Disponible après entraînement' : test.errors.length ?
    test.errors.length + ' erreurs sur ' + data.labels.length + ' exemples' : 'Aucune erreur sur les exemples de test'
  $('restore').disabled = model === data || running
  $('settings').disabled = !!trainer
  $('finish').disabled = !trainer
  $('step').disabled = running
  playButton('train', running, running ? 'Pause' : trainer ? 'Reprendre' : 'Entraîner')
}

async function changeDataset() {
  timeline.stop()
  pause()
  stopDemo()
  const selected = +$('dataset').value
  if (selected === mnistIndex && !sessions[selected]) {
    $('datasetTitle').textContent = 'Chargement de MNIST…'
    $('openMnist').disabled = true
    try {
      const dataset = await mnistImages()
      sessions[selected] ??= makeSession(dataset)
    } catch (error) {
      loadingMnist = null
      $('dataError').hidden = false
      $('dataset').value = sessions.indexOf(session)
      $('datasetTitle').textContent = data.name
      console.error(error)
      return
    } finally { $('openMnist').disabled = false }
    if (+$('dataset').value !== selected) return
  }
  $('dataError').hidden = true
  session = sessions[selected]
  data = session.data
  pad.side = data.side ?? 8
  $('openMnist').hidden = selected === mnistIndex
  $('datasetTitle').textContent = data.name
  $('dataset').closest('h1').setAttribute('aria-label', data.name)
  $('target').replaceChildren()
  $('bars').replaceChildren()
  data.classes.forEach((name, i) => {
    $('target').add(new Option(name, i))
    const row = document.createElement('div')
    row.className = 'bar'
    row.innerHTML = '<span></span><i><b></b></i><output></output>'
    row.firstChild.textContent = name
    $('bars').append(row)
  })
  $('split').textContent = format(data.train.length) + ' exemples d’entraînement · ' + format(data.samples.length) + ' exemples de test'
  sample = -1
  validationTarget = null
  mistake = 0
  if (session === sessions[0]) {
    input = pad.seven()
    $('target').value = '7'
    promptDrawing()
  } else {
    input = session.tests[0]
    pad.show(input)
    sample = 0
    $('target').value = data.labels[0]
    $('status').textContent = 'Exemple 1 / ' + format(data.samples.length) + ' · Cible ' + data.classes[data.labels[0]]
  }
  loadConfig()
  metadata()
  replay.load(session.model, data.classes, false)
  if (evolving) timeline.load(data)
  direction(training)
}

function mode(trainMode, evolutionMode = false) {
  if (training === trainMode && evolving === evolutionMode && !$('lab').hidden) return
  exitCascade()
  timeline.stop()
  replay.stop()
  $('learn').setAttribute('aria-pressed', false)
  $('course').hidden = true
  $('lab').hidden = false
  $('state').hidden = false
  stopDemo()
  pause()
  training = trainMode
  evolving = evolutionMode
  document.body.classList.toggle('evolving', evolving)
  document.body.classList.remove('try-input')
  $('evolution').setAttribute('aria-pressed', evolving)
  if (!evolving) {
    if (!$('performanceBoard').hidden) timeline.performance.toggle(false)
    $('netTitle').textContent = 'Réseau neuronal'
    $('netIcon').querySelector('use').setAttribute('href', '#network')
    metadata()
  }
  document.body.classList.toggle('training', training)
  $('training').setAttribute('aria-pressed', training)
  $('explorer').setAttribute('aria-pressed', !training && !evolving)
  if (evolving) timeline.load(data)
  direction(training)
  replay.display()
  window.scrollTo(0, 0)
}

function enterCourse() {
  exitCascade()
  timeline.stop()
  $('evolution').setAttribute('aria-pressed', false)
  stopDemo()
  pause()
  replay.stop()
  $('learn').setAttribute('aria-pressed', true)
  $('training').setAttribute('aria-pressed', false)
  $('explorer').setAttribute('aria-pressed', false)
  $('state').hidden = $('lab').hidden = true
  $('course').hidden = false
  window.scrollTo(0, 0)
}

function exitCascade() {
  cascadeView.leave()
  if (location.hash === '#cascade') history.replaceState(null, '', location.href.split('#')[0])
}

function enterCascade() {
  timeline.stop()
  volume.clear()
  stopDemo()
  pause()
  replay.stop()
  for (const id of ['learn', 'evolution', 'training', 'explorer']) $(id).setAttribute('aria-pressed', false)
  $('lab').hidden = $('course').hidden = $('state').hidden = true
  document.body.classList.remove('training', 'evolving', 'try-input', 'spatial')
  cascadeView.enter()
  if (location.hash !== '#cascade') history.replaceState(null, '', '#cascade')
  window.scrollTo(0, 0)
}

$('cascadeMode').onclick = enterCascade
window.addEventListener('hashchange', () => {
  if (location.hash === '#cascade') enterCascade()
  else if (!$('cascadeLab').hidden) enterCourse()
})
$('learn').onclick = enterCourse
$('dataset').onchange = changeDataset
$('openMnist').onclick = () => {
  $('dataset').value = mnistIndex
  changeDataset()
}
$('explorer').onclick = () => mode(false)
$('training').onclick = () => mode(true)
$('evolution').onclick = () => mode(false, true)
for (const [id, spatial] of [['classicMode', false], ['spatialMode', true]]) {
  $(id).onclick = () => {
    if (timeline.spatial === spatial) return
    timeline.load(data, spatial)
    direction(false)
  }
}

// A separate trainer per dataset keeps pauses resumable when switching views.
function loadConfig() {
  const hidden = architecture(session.model.weights).slice(1, -1)
  $('depth').value = hidden.length
  $('rate').value = String(session.model.rate || .003).replace(/^0/, '')
  $('epochs').value = session.model.epochs || 20
  $('widths').replaceChildren()
  for (let l = 0; l < 3; l++) {
    const label = document.createElement('label')
    label.textContent = 'Neurones · couche ' + (l + 1)
    const select = document.createElement('select')
    for (const n of [4, 8, 16, 24, 32]) select.add(new Option(n, n))
    select.value = hidden[l] || [32, 16, 8][l]
    label.append(select)
    $('widths').append(label)
  }
  configure()
}

function configure() {
  const hidden = []
  Array.from($('widths').children).forEach((label, l) => {
    label.hidden = l >= +$('depth').value
    if (!label.hidden) hidden.push(+label.lastChild.value)
  })
  const sizes = [data.train[0].length, ...hidden, data.classes.length]
  $('configText').textContent = sizes.join(' → ') + ' · ' + format(parameterCount(sizes)) + ' paramètres · Adam'
  return hidden
}

$('settings').onchange = configure

function progress() {
  const { model, test, trainer } = session
  const n = model.history.length
  const ratio = model.epochs ? (n + model.offset / data.train.length) / model.epochs : 1
  $('progress').value = ratio
  $('progressTitle').textContent = (!trainer && ratio < 1 ? 'Arrêt · ' : 'Époque ') + n + ' / ' + (model.epochs || n)
  $('completion').textContent = Math.floor(ratio * 100) + ' %'
  $('batch').textContent = model.step ?? '—'
  const scores = replay.history.at(-1)
  $('trainScore').textContent = scores ? percent(scores[1], 2) : '—'
  $('testScore').textContent = test ? percent(test.accuracy, 2) : '—'
  $('message').textContent = running ? 'Dernier exemple du lot après la mise à jour des poids.' :
    trainer ? 'En pause. Avancez d’un lot, reprenez ou terminez pour évaluer le modèle.' :
    model === data ? 'Réglez les couches et lancez un nouvel apprentissage sur cet appareil.' :
    'Modèle évalué sur ' + data.labels.length + ' exemples de test. Passez en exploration pour le tester.'
}

function pause() {
  if (!running) return
  cancelAnimationFrame(frame)
  running = false
  metadata()
  replay.load(session.model, data.classes, false)
  render()
}

function finish() {
  cancelAnimationFrame(frame)
  running = false
  session.trainer = null
  session.test = evaluate(session.model.weights, session.tests, data.labels)
  mistake = 0
  metadata()
  replay.load(session.model, data.classes, false)
  render()
}

function tick(time) {
  const trainer = session.trainer
  const previous = trainer.history.length
  const began = performance.now()
  do { trainer.batch() } while (data.side === 28 && !trainer.done && trainer.offset && performance.now() - began < 10)
  if (trainer.done) return finish()
  if (time - lastPaint > 80 || previous !== trainer.history.length) {
    replay.load(trainer, data.classes, true)
    render()
    lastPaint = time
  }
  frame = requestAnimationFrame(tick)
}

function start(single) {
  if (running) return pause()
  if (!session.trainer) {
    if (!$('epochs').reportValidity()) return
    session.trainer = new Trainer(data, configure(), +$('rate').value, +$('epochs').value)
    session.model = session.trainer
    session.test = null
  }
  running = !single
  metadata()
  if (single) {
    session.trainer.batch()
    if (session.trainer.done) return finish()
  } else {
    lastPaint = 0
    frame = requestAnimationFrame(tick)
  }
  replay.load(session.model, data.classes, running)
  render()
}

$('train').onclick = () => start(false)
$('step').onclick = () => start(true)
$('finish').onclick = finish
$('restore').onclick = () => {
  session.model = data
  session.trainer = null
  session.test = evaluate(data.weights, session.tests, data.labels)
  mistake = 0
  loadConfig()
  metadata()
  replay.load(data, data.classes, false)
  render()
}

$('guide').onclick = () => {
  timeline.stop()
  pause()
  stopDemo()
  replay.stop()
  $('manual').showModal()
  if (!$('cascadeLab').hidden) {
    cascadeView.pause()
    $('chart').hidden = true
    $('provenance').textContent = 'MNIST · Yann LeCun, Corinna Cortes et Christopher J. C. Burges, CC BY-SA 3.0.'
    $('casHelp').scrollIntoView({ block: 'start' })
    return
  }
  $('provenance').textContent = $('split').textContent + '. ' + (data.side === 28
    ? 'MNIST · Yann LeCun, Corinna Cortes et Christopher J. C. Burges, CC BY-SA 3.0. Les images natives de 28 × 28 pixels sont réduites localement pour les expériences.'
    : data === sessions[0].data
    ? 'Chiffres UCI (Alpaydin et Kaynak, CC BY 4.0), via scikit-learn. Le modèle de référence utilise aussi quatre translations par image d’entraînement.'
    : 'Exemples synthétiques générés avec des variations de position, d’inclinaison, de largeur et d’épaisseur de trait. Le score sur ces exemples ne mesure pas la qualité sur vos dessins.')
  const inspecting = evolving && !$('lab').hidden
  if (inspecting) $('evoHelp').scrollIntoView({ block: 'start' })
  else $('manual').scrollTop = 0
  const scores = inspecting ? [] : replay.history.map(pair => pair[1])
  $('chart').hidden = !scores.length
  if (scores.length) {
    $('provenance').textContent += ' Précision d’entraînement du premier au dernier relevé : ' +
      percent(scores[0]) + ' → ' + percent(scores.at(-1)) + '.'
    curve($('chart'), scores, scores.length - 1, palette().secondary)
  }
}
$('dismiss').onclick = () => $('manual').close()
$('full').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    $('state').textContent = 'Utilisez le plein écran du navigateur'
  }
}
document.onfullscreenchange = () => {
  $('full').title = document.fullscreenElement ? 'Quitter le plein écran (F)' : 'Plein écran (F)'
  $('full').setAttribute('aria-label', $('full').title)
}
document.onkeydown = e => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || document.querySelector('dialog[open]') || e.target.matches('input, select')) return
  if (e.key.toLowerCase() === 'f') $('full').click()
  if (e.key.toLowerCase() === 'c' && !training && !$('lab').hidden && pad.pointer == null) $('clear').click()
}

setupThemes($, () => {
  if (!$('cascadeLab').hidden) cascadeView.paint()
  if (!$('lab').hidden) {
    if (evolving && timeline.spatial) volume.paint()
    else if (evolving && showGenes) render()
    else diagram.paint()
    if (evolving) {
      timeline.plot()
      timeline.performance.draw()
    }
    else replay.display()
  }
})
changeDataset()
setupCourse($, sessions[0].data, () => {
  mode(false)
  if (session !== sessions[0]) {
    $('dataset').value = '0'
    changeDataset()
  }
  if (!$('wrong').disabled) $('wrong').click()
  direction(true)
})
if (location.hash === '#cascade') enterCascade()
else enterCourse()
