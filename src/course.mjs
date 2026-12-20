import { Drawing } from './drawing.mjs'
import { parameterCount } from './network.mjs'
import { detector, onlyOne, traceCorrection, courseSplit, compareModel } from './lessons.mjs'
import { recall, remember } from './themes.mjs'

const number = (n, decimals = 3) => (Math.abs(n) < 1e-10 ? 0 : n).toLocaleString('fr-FR', { maximumFractionDigits: decimals })
const icon = id => '<svg aria-hidden="true"><use href="#' + id + '"/></svg>'
const chapters = [
  {
    name: 'Les pixels',
    title: 'Du dessin aux <em>64 pixels</em>',
    intro: 'Tu vois un 7. Le réseau reçoit 64 nombres. Dessine un autre chiffre, puis touche une case pour lire sa valeur.',
    takeaway: 'Chaque case donne une entrée au réseau. On lit la grille ligne par ligne, de gauche à droite. Un 7 et un 3 ont donc autant d’entrées, mais leurs valeurs changent.',
    mount: pixelLesson
  },
  {
    name: 'Un neurone',
    title: 'Que calcule <em>un neurone</em> ?',
    intro: 'Un neurone donne plus ou moins d’importance à chaque pixel grâce à un nombre appelé poids. Ici, seuls deux pixels comptent. Les 62 autres ont un poids nul.',
    takeaway: 'Chaque neurone apprend ses propres poids et son biais. Deux neurones peuvent donc réagir à des motifs différents sur la même grille.',
    mount: neuronLesson
  },
  {
    name: 'Les couches cachées',
    title: 'Pourquoi ajouter <em>une couche</em> ?',
    intro: 'Une couche cachée est un groupe de neurones entre l’entrée et la sortie. Ici, on veut répondre « oui » quand un seul des deux pixels est allumé. Essaie les quatre combinaisons, puis ajoute deux neurones entre les pixels et la réponse.',
    takeaway: 'Une couche cachée crée des indices que la suivante combine. Sur un chiffre, ce pourraient être des traits, puis des angles, puis des formes. Le réseau apprend les indices utiles sans qu’on les lui impose.',
    mount: layerLesson
  },
  {
    name: 'La taille du réseau',
    title: 'Combien de <em>neurones</em> ?',
    intro: 'Les 64 pixels fixent l’entrée et les 10 chiffres fixent la sortie. À toi de choisir le nombre de couches cachées (profondeur) et de neurones par couche (largeur).',
    takeaway: 'Commence petit. S’il se trompe souvent même sur les dessins étudiés, essaie plus de neurones ou plus de temps. Si seule la réussite à l’entraînement augmente, il mémorise peut-être les exemples. À résultats proches, garde le plus simple.',
    mount: sizeLesson
  },
  {
    name: 'Mesurer l’erreur',
    title: 'Comment mesurer <em>l’erreur</em> ?',
    intro: 'Pour comprendre la correction, simplifions le problème. Une seule sortie doit valoir 1. Déplace la prédiction vers la cible, puis dépasse-la.',
    takeaway: 'La perte mesure la gravité de l’erreur. Le gradient indique comment la perte varie quand on change une valeur. Ici, à gauche de 1 il est négatif, à droite il est positif.',
    mount: lossLesson
  },
  {
    name: 'La rétropropagation',
    title: 'Remonter <em>l’erreur</em>',
    intro: 'Un pixel, un neurone caché et une sortie. La cible vaut toujours 1. Suis les flèches pour découvrir comment une erreur en sortie permet de corriger les deux poids.',
    takeaway: 'La rétropropagation calcule les gradients en remontant les connexions. Ensuite, un optimiseur s’en sert pour ajuster les poids. Dans le laboratoire, Adam combine les gradients de plusieurs exemples.',
    mount: correctionLesson
  },
  {
    name: 'À toi de jouer',
    title: 'Teste <em>tes intuitions</em>',
    intro: 'Avant de passer au vrai réseau, fais trois choix. Chaque réponse est expliquée, et tu peux réessayer.',
    takeaway: 'Dans Exploration, ouvre « Voir une erreur », puis « Rétropropagation ». Essaie de changer la cible. Les gradients changent immédiatement. Les poids restent fixes tant que tu ne lances pas un entraînement.',
    mount: quizLesson
  }
]

export function setupCourse(get, digits, enterLab) {
  const saved = recall('course', {})
  let current = Number.isInteger(saved.index) && chapters[saved.index] ? saved.index : 0
  const completed = new Set(chapters.map((_, i) => i).filter(i => Array.isArray(saved.done) && saved.done.includes(i)))
  const answers = Array.isArray(saved.answers) ? saved.answers.slice(0, 3) : []
  const context = { digits, results: new Map(), answers, get, sync }
  const buttons = chapters.map(({ name }, i) => {
    const button = document.createElement('button')
    button.onclick = () => show(i)
    get('chapters').append(button)
    get('jump').add(new Option((i + 1) + '. ' + name, i))
    return button
  })

  function sync() {
    buttons.forEach((button, i) => {
      button.classList.toggle('done', completed.has(i))
      button.setAttribute('aria-current', i === current ? 'step' : 'false')
      button.innerHTML = '<span>' + (completed.has(i) ? icon('check') : i + 1) + '</span>' + chapters[i].name
      button.setAttribute('aria-label', chapters[i].name + (completed.has(i) ? ', terminée' : ''))
    })
    get('completed').textContent = completed.size + ' / ' + chapters.length
    get('progressBar').firstChild.style.width = 100 * completed.size / chapters.length + '%'
    get('courseReset').hidden = !completed.size && current === 0
    get('jump').value = current
    remember('course', { index: current, done: [...completed], answers })
  }

  function show(index, initial = false) {
    current = index
    const chapter = chapters[index]
    sync()
    get('headline').innerHTML = chapter.title
    get('position').textContent = 'Leçon ' + (index + 1) + ' sur ' + chapters.length
    get('lead').textContent = chapter.intro
    get('insight').lastChild.innerHTML = '<strong>À retenir</strong> ' + chapter.takeaway
    get('previous').disabled = index === 0
    get('continue').disabled = false
    get('continue').firstChild.textContent = index === chapters.length - 1 ? 'Passer à l’exploration' : 'Leçon suivante'
    const stage = document.createElement('div')
    stage.className = 'stage'
    get('activity').replaceChildren(stage)
    chapter.mount(stage, context)
    if (!initial) {
      get('headline').focus({ preventScroll: true })
      window.scrollTo(0, 0)
    }
  }

  get('previous').onclick = () => show(current - 1)
  get('jump').onchange = e => show(+e.target.value)
  get('continue').onclick = () => {
    completed.add(current)
    if (current < chapters.length - 1) show(current + 1)
    else {
      sync()
      enterLab()
    }
  }
  get('courseReset').onclick = () => get('confirmReset').showModal()
  get('startOver').onclick = () => {
    get('confirmReset').close()
    completed.clear()
    answers.length = 0
    context.results.clear()
    show(0)
  }
  show(current, true)
}

function pixelLesson(stage, { get }) {
  stage.classList.add('pixel-stage')
  stage.innerHTML = `
    <div class="pixel-flow">
      <div>
        <div class="pixel-label"><b>Ton dessin</b><button id="eraseLesson">${icon('eraser')}Effacer</button></div>
        <canvas id="sketch" width="320" height="320" aria-label="Dessine un chiffre"></canvas>
      </div>
      <div class="transform">
        <span>8 × 8</span>
        <svg viewBox="0 0 124 48" aria-hidden="true"><path d="M5 19Q54 51 115 15M95 11l22 3-10 21"/></svg>
      </div>
      <div>
        <div class="pixel-label"><b>Les 64 entrées</b><button id="sevenLesson">${icon('reset')}Revoir le 7</button></div>
        <div id="matrix" role="group" aria-label="Valeurs des 64 pixels"></div>
      </div>
    </div>
    <div class="pixel-strip">
      <div class="pixel-output"><b id="pixelLabel"></b><output id="pixelValue"></output></div>
      <div class="ramp">0 · Vide <i></i> 1 · Plein</div>
    </div>`
  let values, active = 0
  const cells = Array.from({ length: 64 }, (_, i) => {
    const cell = document.createElement('button')
    cell.onpointerenter = cell.onfocus = cell.onclick = () => inspect(i)
    cell.onkeydown = e => {
      const by = { ArrowUp: -8, ArrowDown: 8, ArrowLeft: -1, ArrowRight: 1 }[e.key]
      if (!by) return
      e.preventDefault()
      cells[Math.max(0, Math.min(63, i + by))].focus()
    }
    get('matrix').append(cell)
    return cell
  })
  function inspect(i) {
    cells[active].tabIndex = -1
    cells[active].removeAttribute('aria-current')
    active = i
    cells[i].setAttribute('aria-current', 'true')
    cells[i].tabIndex = 0
    get('pixelLabel').textContent = 'Pixel ' + (i + 1)
    get('pixelValue').textContent = values[i].toFixed(2).replace('.', ',')
  }
  function update(input) {
    values = input
    cells.forEach((cell, i) => {
      cell.style.setProperty('--intensity', values[i] * 100 + '%')
      cell.setAttribute('aria-label', 'Pixel ' + (i + 1) + ', valeur ' + number(values[i], 2))
      cell.tabIndex = -1
    })
    inspect(active)
  }
  const drawing = new Drawing(get('sketch'), null, update, () => {})
  get('eraseLesson').onclick = () => { drawing.clear(); update(drawing.read()) }
  get('sevenLesson').onclick = () => {
    update(drawing.seven())
    const mid = values.findIndex(v => v > .25 && v < .85)
    inspect(mid === -1 ? 12 : mid)
  }
  get('sevenLesson').click()
}

function neuronLesson(stage, { get }) {
  stage.innerHTML = `
    <div class="detector">
      <div class="dials">
        <label>Pixel A · poids +1 <output id="aValue"></output><input type="range" min="0" max="1" step=".1" value="1" id="aInput"></label>
        <label>Pixel B <output id="bValue"></output><input type="range" min="0" max="1" step=".1" value=".4" id="bInput"></label>
        <label>Poids de B <output id="weightValue"></output><input type="range" min="-2" max="2" step=".1" value="-1" id="weightInput"></label>
      </div>
      <div class="neuron-output">
        <strong id="firing"></strong>
        <b id="activation"></b>
        <span id="sum"></span>
      </div>
    </div>
    <p class="experiment">Augmente B jusqu’à 1. Son poids négatif freine le neurone. Passe ce poids à +1 pour voir l’effet inverse.</p>`
  function refresh() {
    const [a, b, weight] = ['a', 'b', 'weight'].map(key => {
      const value = +get(key + 'Input').value
      get(key + 'Value').textContent = number(value)
      return value
    })
    const { sum, activation } = detector(a, b, weight, -.2)
    get('sum').textContent = number(a) + ' × 1 ' + (weight < 0 ? '−' : '+') + ' ' + number(b) + ' × ' + number(Math.abs(weight)) + ' − 0,2 = ' + number(sum)
    get('activation').textContent = 'ReLU(' + number(sum) + ') = ' + number(activation)
    get('firing').textContent = number(activation)
    get('firing').classList.toggle('off', activation < 1e-10)
  }
  stage.oninput = refresh
  refresh()
  get('lead').insertAdjacentHTML('beforeend', ' On additionne les produits, puis on ajoute un décalage, le <b>biais</b> (−0,2 ici). La règle <b>ReLU</b> ramène les sommes négatives à zéro.')
}

function layerLesson(stage, { get }) {
  stage.innerHTML = `
    <div class="xor-top">
      <div class="pair"><button id="pixelA"></button><button id="pixelB"></button></div>
      <div class="choice"><button id="direct">Sans couche cachée</button><button id="hidden">Avec 2 neurones cachés</button></div>
    </div>
    <div id="logic"></div>
    <p class="experiment" id="logicText"></p>
    <details><summary>Et si on empilait deux ou trois couches ?</summary>
      <p>Les deux détecteurs suffisent ici. Une autre couche peut réutiliser leurs réponses pour une tâche plus complexe. Chaque étape apprend de nouvelles combinaisons. Sans règle non linéaire comme ReLU entre les étapes, une suite de sommes pondérées et de biais se résumerait à une seule.</p>
    </details>`
  let a = 1, b = 0, hidden = false
  function renderLogic() {
    const { left, right, score } = onlyOne(a, b)
    for (const [id, value] of [['pixelA', a], ['pixelB', b]]) {
      get(id).textContent = id.at(-1) + ' = ' + value
      get(id).setAttribute('aria-pressed', !!value)
    }
    get('direct').setAttribute('aria-pressed', !hidden)
    get('hidden').setAttribute('aria-pressed', hidden)
    const result = hidden ? score : a + b
    get('logic').innerHTML = `
      <div class="formula">${hidden ?
        '<b>A seul</b> ReLU(A − B) = ' + left + '<br><b>B seul</b> ReLU(B − A) = ' + right :
        '<b>Somme directe</b> A + B = ' + result}</div>
      ${icon('arrow')}
      <div class="verdict"><span>${hidden ? left + ' + ' + right : result} ≥ 1 ?</span>
      <b>${result ? 'Oui' : 'Non'} · ${!!result === !!score ? 'Correct' : 'Erreur'}</b></div>`
    get('logicText').innerHTML = hidden ?
      'Un neurone détecte « A seul », l’autre « B seul ». La sortie additionne leurs réponses. Même avec les deux pixels allumés, le résultat est maintenant correct.' :
      'Allume les deux pixels. La somme atteint le seuil de 1, mais on voulait « non ». Changer les poids ne suffit pas. Si chaque pixel seul fait passer de « non » à « oui », les deux ensemble dépassent aussi le seuil.'
  }
  get('pixelA').onclick = () => { a = 1 - a; renderLogic() }
  get('pixelB').onclick = () => { b = 1 - b; renderLogic() }
  get('direct').onclick = () => { hidden = false; renderLogic() }
  get('hidden').onclick = () => { hidden = true; renderLogic() }
  renderLogic()
}

function sizeLesson(stage, context) {
  const { get, digits, results } = context
  const split = courseSplit(digits)
  stage.innerHTML = `
    <div class="size-controls">
      <label>Couches cachées<select id="courseDepth"><option>1</option><option selected>2</option><option>3</option></select></label>
      <div class="layerSizes">Neurones
        ${[1, 2, 3].map(i => '<select aria-label="Neurones de la couche ' + i + '" id="width' + i +
          '"><option>4</option><option>8</option><option selected>16</option><option>32</option></select>').join('')}
      </div>
      <button class="btn primary" id="compare">Comparer</button>
    </div>
    <div id="sizePreview"></div>
    <div id="layoutDots"></div>
    <table class="scores">
      <thead><tr><th>Couches cachées</th><th>Paramètres</th><th>Entraînement</th><th>Validation</th></tr></thead>
      <tbody id="results"></tbody>
    </table>
    <p class="experiment" id="contrast" role="status"></p>
    <details><summary>Pourquoi 32 puis 16 dans le modèle de référence ?</summary>
      <p>La première couche peut chercher 32 motifs en parallèle. Chaque neurone de la deuxième reçoit les 32 réponses pour apprendre une combinaison. On obtient 16 nouveaux indices à transmettre aux 10 sorties. Réduire la largeur limite les calculs, mais risque de perdre des détails.</p>
      <p>Rien n’impose ces tailles. Essaie 32 puis 16, puis inverse-les. Observe le nombre de paramètres et la réussite en validation. Une largeur supplémentaire n’est utile que si elle aide sur des exemples nouveaux.</p>
    </details>
    <details><summary>Comment lire ces résultats ?</summary>
      <p>Chaque neurone reçoit un poids par entrée et un biais. La première couche de 16 neurones apprend donc (64 + 1) × 16 = 1 040 paramètres. La sortie en ajoute (16 + 1) × 10 = 170.</p>
      <p>Chaque réseau étudie les mêmes 1 187 chiffres pendant 12 passages (époques) avec Adam, au taux de 0,003. La validation mesure la réussite sur 250 autres chiffres, jamais utilisés pour corriger les poids. Le test final de 360 chiffres reste à part.</p>
      <p>Un dessin représente 0,4 point de validation. Ces écarts peuvent changer avec les exemples, l’initialisation ou la durée. Pour conclure, il faudrait répéter l’essai.</p>
    </details>`
  const fields = [get('width1'), get('width2'), get('width3')]
  const selected = () => fields.slice(0, +get('courseDepth').value).map(field => +field.value)
  const sizes = hidden => [64, ...hidden, 10]
  const count = hidden => parameterCount(sizes(hidden))
  const percentText = fraction => number(100 * fraction, 1) + ' %'
  function preview() {
    const hidden = selected()
    fields.forEach((field, i) => { field.hidden = i >= hidden.length })
    get('sizePreview').textContent = '64 entrées · ' + number(count(hidden)) + ' paramètres à apprendre · 10 sorties'
    get('layoutDots').innerHTML = sizes(hidden).map((count, i) => {
      const col = i === 0 ? 8 : count === 10 ? 2 : Math.ceil(count / 8)
      return '<div><div class="dots" style="--cols:' + col + '">' +
        '<i></i>'.repeat(count) + '</div><b>' + count + '</b></div>'
    }).join(icon('arrow'))
  }
  function display(hidden) {
    const key = hidden.join(' → ')
    get('results').innerHTML = Array.from(results, ([id, row]) =>
      '<tr' + (id === key ? ' class="chosen"' : '') + '><th>' + (id || 'Aucune') + '</th><td>' +
      number(count(row.hidden)) + '</td><td>' + percentText(row.train) + '</td><td>' + percentText(row.valid) + '</td></tr>'
    ).join('')
    const baseline = results.get('16')
    const row = results.get(key)
    if (!row || !baseline) {
      get('contrast').textContent = 'Appuie sur « Comparer » pour entraîner cette configuration et mesurer sa précision.'
      return
    }
    const diff = Math.round((row.valid - baseline.valid) * split.images.length)
    const observed = diff === 0 ? 'autant de chiffres reconnus' :
      Math.abs(diff) + (Math.abs(diff) === 1 ? ' chiffre reconnu' : ' chiffres reconnus') + (diff > 0 ? ' de plus' : ' de moins')
    get('contrast').textContent = key === '16'
      ? 'Voici le point de départ. Essaie deux couches de 16, puis une seule de 32. Compare la réussite sur les chiffres de validation.'
      : 'Avec ' + hidden.join(' puis ') + ' neurones, on obtient ' + observed + ' sur 250 par rapport à une couche de 16. ' +
        (diff <= 0 && count(hidden) > count([16]) ? 'Les paramètres supplémentaires n’ont pas aidé ici.' : 'Un seul essai ne suffit pas pour décider.')
  }
  function compare() {
    const hidden = selected()
    const queue = [[], [16], hidden]
    const controls = [get('compare'), ...fields, get('courseDepth')]
    controls.forEach(el => { el.disabled = true })
    function next() {
      if (!stage.isConnected) return
      if (!queue.length) {
        controls.forEach(el => { el.disabled = false })
        return display(hidden)
      }
      const config = queue.shift(), key = config.join(' → ')
      if (results.has(key)) return next()
      const batches = compareModel(split, config)
      function step() {
        if (!stage.isConnected) return
        const start = performance.now()
        let current
        do { current = batches.next() } while (!current.done && performance.now() - start < 10)
        if (current.done) {
          results.set(key, { hidden: config, ...current.value })
          display(config)
          return next()
        }
        get('contrast').textContent = 'Entraînement local · ' + (key || 'Direct') + ' · époque ' + current.value + ' / 12'
        requestAnimationFrame(step)
      }
      step()
    }
    next()
  }
  stage.onchange = () => {
    preview()
    display(selected())
  }
  get('compare').onclick = compare
  preview()
  compare()
}

function lossLesson(stage, { get }) {
  stage.innerHTML = `
    <div class="loss-lab">
      <div>
        <svg viewBox="0 0 310 175" class="parabola" role="img" aria-label="Courbe de perte. Le minimum est à la cible 1.">
          <path class="axes" d="M25 14V145H285M155 15V145"/>
          <path d="M25 20Q155 270 285 20" stroke-width="3" stroke="var(--accent)"/>
          <path id="slope" stroke="var(--secondary)" stroke-width="2.5"/>
          <circle id="probe" r="6" fill="var(--accent)" stroke="var(--panel)" stroke-width="2"/>
          <g fill="currentColor" stroke="none" text-anchor="middle" font-size="12">
            <text x="25" y="165">0</text><text x="155" y="165">1 · cible</text><text x="285" y="165">2</text>
            <text x="58" y="14">Perte</text>
          </g>
        </svg>
        <label for="estimate">Prédiction <output id="estimateValue"></output></label>
        <input id="estimate" type="range" min="0" max="2" step=".1" value=".4">
      </div>
      <div class="loss-info">
        <b id="lossReading"></b><span id="lossMath"></span>
        <b id="slopeReading"></b><span id="hint"></span>
      </div>
    </div>
    <p class="experiment">Ici on prend la moitié de l’écart au carré. La pente de la courbe au point sélectionné vaut alors simplement la prédiction moins la cible.</p>
    <details><summary>Pourquoi la perte du laboratoire est-elle différente ?</summary><p>Le calcul ci-dessus sert à apprendre avec un seul nombre. Le laboratoire répartit un score entre dix chiffres. Sa perte, l’entropie croisée, augmente quand le réseau donne moins de probabilité à la bonne classe. Dans les deux cas, on cherche à réduire la perte.</p></details>`
  function update() {
    const score = +get('estimate').value, error = score - 1
    const x = 25 + 130 * score, y = 145 - 125 * error ** 2
    get('probe').setAttribute('cx', x)
    get('probe').setAttribute('cy', y)
    const left = Math.min(37, x - 25), right = Math.min(37, 285 - x)
    const slope = -250 * error / 130
    get('slope').setAttribute('d', 'M' + (x - left) + ' ' + (y - slope * left) + 'L' + (x + right) + ' ' + (y + slope * right))
    get('estimateValue').textContent = number(score)
    get('lossReading').textContent = 'Perte = ' + number(error ** 2 / 2)
    get('lossMath').textContent = '(' + number(score) + ' − 1)² ÷ 2'
    get('slopeReading').textContent = 'Pente = ' + number(error)
    get('hint').textContent = error === 0 ? 'La prédiction atteint la cible.' : error < 0 ?
      'La courbe descend vers la droite. Augmente la prédiction.' : 'La courbe descend vers la gauche. Diminue la prédiction.'
  }
  get('estimate').oninput = update
  update()
}

function correctionLesson(stage, { get }) {
  let t = traceCorrection()
  let step = 0
  const steps = [
    ['Aller · calculer la prédiction',
      'Le pixel vaut 1. Le premier poids donne 1 × 0,5 = 0,5. ReLU laisse passer cette valeur positive. Le second poids donne 0,5 × 0,8 = 0,4. La cible vaut 1 et la perte vaut 0,18.',
      'Partir de la sortie'],
    ['Retour · le poids de sortie',
      'La pente de la perte vaut 0,4 − 1 = −0,6. Si le poids B augmente de 0,01, la sortie augmente de 0,005 car elle reçoit 0,5. Le gradient de B vaut donc −0,6 × 0,5 = −0,30. Son signe négatif conseille d’augmenter B.',
      'Remonter au neurone caché'],
    ['Retour · le premier poids',
      'Le neurone caché influence la sortie à travers B. On multiplie la pente par B pour remonter d’un cran. On obtient −0,6 × 0,8 = −0,48. ReLU est active et l’entrée vaut 1. Le gradient de A vaut donc −0,48 × 1 = −0,48.',
      'Voir les deux corrections'],
    ['Mise à jour · choisir la taille du pas',
      'Les deux gradients sont calculés, les poids sont encore intacts. Pour réduire la perte, soustrais à chaque poids son gradient multiplié par le pas choisi. Essaie un pas de 0,5, puis reviens ici pour tester un pas de 2.',
      'Appliquer les corrections'],
    ['Nouvel aller · vérifier le résultat',
      '',
      'Rejouer le calcul']
  ]
  stage.innerHTML = `
    <div class="stepper" id="steps"></div>
    <div id="chain"></div>
    <div class="explain" aria-live="polite"><h2 id="stepName"></h2><p id="stepText"></p><label id="rateChoice">Pas de correction <output id="rateReadout"></output><input type="range" min="0" max="2" step="0.1" value="0.5" id="stepRate"></label><div id="math"></div></div>
    <div class="correction-nav"><button id="backStep">Retour</button><button class="btn" id="doStep"></button></div>
    <details><summary>Et dans un réseau à plusieurs couches ?</summary>
      <p>Un neurone peut influencer plusieurs sorties. On additionne les contributions de tous les chemins qui reviennent vers lui. Si sa somme avant ReLU était négative, sa sortie reste à zéro pour une petite variation. Aucun gradient ne traverse alors cette branche.</p>
      <p>Le même calcul se répète, couche par couche, de la dernière à la première. On réutilise les valeurs déjà calculées. On évite ainsi de modifier chaque poids à tour de rôle pour deviner son effet.</p>
    </details>`
  function node(label, value, active) {
    return '<div class="chain-node' + (active ? ' hot' : '') + '"><span>' + label + '</span><b>' + number(value, 4) + '</b></div>'
  }
  function edge(name, value, gradient, active) {
    return '<div class="chain-edge' + (active ? ' hot' : '') + '"><span>' + name + ' = ' + number(value) +
      '</span><i></i><b>' + (active ? number(gradient) : '') + '</b></div>'
  }
  function draw() {
    const updated = step === 4
    get('steps').innerHTML = steps.map((_, i) => '<i class="' + (i <= step ? 'filled' : '') + '"></i>').join('') +
      '<span>Étape ' + (step + 1) + ' / 5</span>'
    get('chain').className = step > 0 && !updated ? 'returning' : ''
    get('chain').innerHTML = node('Pixel', 1, false) + edge('A', updated ? t.nextW : t.w, t.dw, step === 2 || step === 3) +
      node('Caché', updated ? t.nextW : t.hidden, step === 2) + edge('B', updated ? t.nextV : t.v, t.dv, step === 1 || step === 3) +
      node('Sortie', updated ? t.nextScore : t.score, step === 1 || updated)
    const [title, text, action] = steps[step]
    get('stepName').textContent = title
    const rate = +get('stepRate').value
    get('rateChoice').hidden = step !== 3
    get('rateReadout').textContent = number(rate)
    let observation = 'La perte diminue pour ce dessin. Il faut recommencer sur beaucoup d’autres exemples.'
    if (!rate) observation = 'Avec un pas nul, les poids ne bougent pas.'
    if (t.nextLoss > t.loss) observation = 'La perte augmente ! Les gradients indiquaient la bonne direction, mais le pas était trop grand. Reviens en arrière et réduis-le.'
    get('stepText').textContent = updated ?
      'La prédiction passe de 0,4 à ' + number(t.nextScore, 4) + '. La perte passe de 0,18 à ' +
      number(t.nextLoss, 5) + '. ' + observation : text
    get('math').textContent = [
      'Perte = (0,4 − 1)² ÷ 2 = 0,18',
      'Gradient de B = −0,6 × 0,5 = −0,30',
      'Gradient de A = −0,6 × 0,8 × 1 = −0,48',
      'A → 0,5 − ' + number(rate) + ' × (−0,48) = ' + number(t.nextW) +
        '  ·  B → 0,8 − ' + number(rate) + ' × (−0,30) = ' + number(t.nextV),
      'Prédiction = 1 × ' + number(t.nextW) + ' × ' + number(t.nextV) + ' = ' + number(t.nextScore, 4)
    ][step]
    get('doStep').textContent = action
    get('backStep').disabled = !step
  }
  get('stepRate').oninput = e => {
    t = traceCorrection(.5, .8, +e.target.value)
    draw()
  }
  get('backStep').onclick = () => { step--; draw() }
  get('doStep').onclick = () => { step = (step + 1) % steps.length; draw() }
  draw()
}

function quizLesson(stage, { get, answers, sync }) {
  const questions = [
    ['Si une image passe de 8 × 8 à 16 × 16 pixels, combien d’entrées faut-il pour conserver chaque pixel ?',
      ['32', '64', '256'], 2, 'Il faut une entrée par pixel, soit 16 × 16 = 256. La largeur des couches cachées reste un choix.'],
    ['Une couche de 16 neurones et trois couches de 32 réussissent aussi bien en validation. Laquelle essayer en premier sur un petit appareil ?',
      ['Une couche de 16', 'Trois couches de 32'], 0, 'À résultat comparable, le réseau plus petit utilise moins de paramètres et demande moins de calculs.'],
    ['Le gradient d’un poids vaut −0,3. Dans quel sens faut-il faire un petit pas de descente de gradient ?',
      ['Diminuer le poids', 'Augmenter le poids', 'Mettre le poids à zéro'], 1, 'On soustrait le gradient multiplié par le pas. Soustraire un nombre négatif augmente le poids.']
  ]
  let index = Math.min(answers.length, questions.length - 1)
  stage.innerHTML = '<div id="question"></div><div id="answers"></div><p id="feedback" aria-live="polite"></p><button class="btn" id="quizNext">Question suivante</button>'
  function ask() {
    const [question, options, correct, reason] = questions[index]
    get('question').innerHTML = '<span class="overline">Question ' + (index + 1) + ' sur 3</span><h2>' + question + '</h2>'
    get('answers').replaceChildren()
    const done = answers.length === questions.length
    get('feedback').textContent = done ? 'Bravo, 3 sur 3 ! ' + reason : ''
    get('quizNext').hidden = !done
    get('quizNext').textContent = done ? 'Refaire le quiz' : 'Question suivante'
    get('continue').disabled = !done
    options.forEach((text, i) => {
      const button = document.createElement('button')
      button.className = 'btn'
      button.textContent = text
      button.disabled = done
      if (done && i === correct) button.classList.add('correct')
      button.onclick = () => {
        if (i !== correct) {
          button.classList.add('retry')
          get('feedback').textContent = 'Essaie encore. ' + reason
          return
        }
        answers[index] = i
        sync()
        button.classList.add('correct')
        for (const b of get('answers').children) b.disabled = true
        const last = index === questions.length - 1
        get('feedback').textContent = (last ? 'Bravo, 3 sur 3 ! ' : 'Exact ! ') + reason
        get('quizNext').hidden = false
        get('quizNext').textContent = last ? 'Refaire le quiz' : 'Question suivante'
        get('continue').disabled = !last
      }
      get('answers').append(button)
    })
  }
  get('quizNext').onclick = () => {
    if (answers.length === questions.length) answers.length = 0
    sync()
    index = answers.length
    ask()
  }
  ask()
}
