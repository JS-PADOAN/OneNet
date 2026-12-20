import { FIXED_RATES, MUTATION_MODES, RATE_KEYS, RATE_MUTATION, SPATIAL_RATES, SPATIAL_RATE_KEYS } from './mutations.mjs'
import { curveIndex, drawHistory } from './performance.mjs'
import { palette } from './themes.mjs'

export const rateLabels = {
  direct: ['Poids direct', 'Lors d’un croisement classique, chaque lien actif entre un pixel et une sortie peut changer de poids.'],
  targeted: ['Poids ciblé', 'Lors d’un croisement ciblé, chaque poids direct actif de la seule sortie choisie peut changer.'],
  incoming: ['Entrée cachée', 'Chaque connexion vers un neurone caché peut changer de poids lors d’un croisement classique.'],
  outgoing: ['Sortie cachée', 'Chaque lien actif entre un neurone caché et une sortie peut changer de poids.'],
  hiddenBias: ['Biais caché', 'Chaque neurone caché peut modifier son biais, ce qui décale son seuil d’activation.'],
  addNode: ['Ajout d’un neurone', 'Un enfant peut scinder une connexion pour créer un neurone, dans la limite de 24 neurones cachés.'],
  removeNode: ['Retrait d’un neurone', 'Si le réseau a des neurones cachés, il peut en supprimer un. Les branches isolées sont ensuite retirées.'],
  toggleDirect: ['Lien direct', 'Une liaison pixel → sortie choisie au hasard peut être coupée ou rétablie.'],
  rewire: ['Lien caché', 'Le réseau peut ajouter, retirer ou modifier une entrée d’un neurone caché.'],
  strong: ['Forte variation', 'Un tirage par enfant classique détermine si la variation maximale des poids directs passe de 0,26 à 0,65.'],
  strongTargeted: ['Forte variation ciblée', 'Un tirage par enfant détermine si la variation maximale des poids directs de la sortie ciblée passe de 0,25 à 0,65.']
}

export const spatialRateLabels = {
  move: ['Déplacement', 'Un neurone peut se déplacer selon les trois axes. Sa position détermine les pixels qu’il reçoit et les neurones voisins.'],
  rewire: ['Portée du lien', 'Un neurone peut modifier le rang de son troisième voisin dans la liste des distances. Les deux voisins les plus proches restent connectés.'],
  addNode: ['Ajout d’un neurone', 'Un nouveau neurone peut apparaître si le volume contient moins de 24 neurones après le retrait éventuel.'],
  removeNode: ['Retrait d’un neurone', 'Le volume peut perdre un neurone tiré au sort s’il en contient plus de huit.'],
  cycles: ['Nombre de cycles', 'La durée héritée peut varier d’un cycle, entre 2 et 8. Chaque cycle supplémentaire consomme une partie du budget.'],
  threshold: ['Seuil', 'Chaque neurone peut changer le seuil à partir duquel il s’active.'],
  memory: ['Mémoire', 'Chaque neurone peut modifier la part de son activation précédente qu’il conserve au cycle suivant.'],
  plasticity: ['Plasticité', 'Chaque neurone peut modifier la façon dont son activité ajuste sa mémoire pendant une prédiction.'],
  lateral: ['Poids latéral', 'Chaque neurone reçoit trois signaux de ses voisins. Chacun de ces trois poids peut varier.'],
  outgoing: ['Poids de sortie', 'Après les changements de structure, chaque liaison vers une classe peut changer de poids. Cette étape est absente des croisements ciblés.'],
  targeted: ['Poids ciblé', 'À chaque croisement, une classe est choisie. Chaque poids vers cette classe peut varier. Un croisement ciblé s’arrête après cette étape et la variation du biais.']
}

export const mutationPercent = p => (100 * p).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ' %'
export const rateScale = peak => [.04, .08, .12, .2, .4, .6, .8, 1].find(s => s >= peak) ?? 1

export function mutationOptions(select) {
  select.replaceChildren(...Object.entries(MUTATION_MODES).map(([id, name]) => new Option(name, id)))
}

export function setupMutations(timeline) {
  const { get } = timeline
  const dialog = get('mutationDetail'), mode = get('mutationMode')
  const slider = get('rateSlider'), selector = get('rateMember'), canvas = get('rateCurve')
  let key, keys, fixed, labels, rows
  mutationOptions(mode)
  mode.onchange = () => {
    get('mutationHint').textContent = mode.value === 'fixed' ?
      'Les mêmes règles de mutation s’appliquent à toutes les générations.' :
      'Chaque individu hérite de 11 probabilités. Elles peuvent muter lors du croisement et agir dès sa naissance.'
  }
  function rateRow(name) {
    const row = document.createElement('button')
    row.className = 'rateRow'
    row.innerHTML = '<span></span><b></b><span></span>'
    row.firstChild.textContent = labels[name][0]
    row.onclick = () => { key = name; render() }
    return row
  }

  function graph() {
    if (!dialog.open || !timeline.member.rates) return
    const colors = palette(), { index, run } = timeline.view
    const champion = i => run.history[i].members[0].rates[key]
    const average = i => run.history[i].meanRates[key]
    const peak = run.history.reduce((max, g) => Math.max(max, champion(g.index), average(g.index)), 0)
    get('rateChampion').textContent = 'Champion ' + mutationPercent(champion(index))
    get('ratePopulation').textContent = 'Moyenne ' + mutationPercent(average(index))
    drawHistory(canvas, timeline.tip, index, colors, [[champion, colors.accent], [average, colors.secondary, true]],
      true, undefined, false, rateScale(peak))
  }

  function showOrigin(m) {
    const family = get('rateFamily'), origin = get('rateOrigin')
    family.replaceChildren()
    if (!m.rates) {
      origin.textContent = key === 'direct' ?
        '3,84 % est la moyenne des deux régimes. Un enfant classique reçoit un taux de 1,4 % dans 60 % des cas, de 7,5 % dans les autres cas.' :
        'Ce taux reste fixe. Il s’applique seulement quand la mutation est possible.'
      return
    }
    const { run, index } = timeline.view
    const parents = m.parents.map(id => run.history[index - 1].members.find(p => p.id === id))
    const donor = parents[(m.secondParentMask >> keys.indexOf(key)) & 1]
    if (!donor) {
      origin.textContent = 'Ce fondateur reçoit un taux initial autour de la référence de ' + mutationPercent(fixed[key]) + '.'
      return
    }
    for (const p of parents) {
      const button = document.createElement('button')
      button.className = 'btn'
      button.classList.toggle('donor', p === donor)
      button.textContent = '#' + p.id + ' · ' + mutationPercent(p.rates[key])
      button.title = 'Revoir le parent en G' + (index - 1)
      button.onclick = () => { timeline.visit(index - 1, p.id); render() }
      family.append(button)
    }
    const from = mutationPercent(donor.rates[key]), to = mutationPercent(m.rates[key])
    const label = donor.rates[key] === m.rates[key] ? ' transmis sans modification.' :
      from === to ? ' modifié de moins de 0,01 point.' : ' modifié de ' + from + ' à ' + to + '.'
    origin.textContent = 'Taux de #' + donor.id + label
  }

  function render() {
    const { view, generation, member } = timeline
    const { index, rank } = view, rates = member.rates ?? fixed
    const evolving = !!member.rates
    get('rateGeneration').textContent = 'G' + index
    slider.value = index
    slider.setAttribute('aria-valuetext', 'Génération ' + index)
    generation.members.forEach((m, i) => {
      selector.options[i].textContent = (i ? 'Rang ' + (i + 1) : 'Champion') + ' · #' + m.id
    })
    selector.value = rank
    dialog.classList.toggle('is-fixed', !evolving)
    get('rateValueTitle').textContent = evolving ? 'Individu' : 'Référence'
    get('rateHistory').hidden = !evolving
    rows.forEach((row, i) => {
      const name = keys[i]
      row.setAttribute('aria-pressed', key === name)
      row.children[1].textContent = mutationPercent(rates[name])
      row.children[2].textContent = mutationPercent(generation.meanRates[name])
    })
    get('rateName').textContent = labels[key][0] + ' · ' + mutationPercent(rates[key])
    get('rateMeaning').textContent = labels[key][1]
    showOrigin(member)
    const audit = member.spatialMutation ?? member.directMutation
    get('rateChild').textContent = 'Naissance de #' + member.id + ' · ' + (!index ? 'fondateur' :
      !audit ? 'copie' : member.focus ? 'croisement ciblé' : member.spatial ? 'croisement 3D' : 'croisement classique')
    const observed = get('rateObserved')
    if (!audit) {
      observed.textContent = !index ? 'Poids aléatoires, sans croisement.' : 'Copie sans mutation.' +
        (member.trained ? ' L’apprentissage individuel peut ensuite corriger les poids.' : '')
    } else if (member.spatial) {
      const i = keys.indexOf(key), draws = audit.eligible[i], hits = audit.triggered[i]
      const scope = member.focus ? 'Sortie « ' + timeline.dataset.classes[member.focus.output] + ' » · ' : ''
      observed.textContent = scope + (!draws ? 'Aucun tirage pour cette mutation à cette naissance.' :
        'Tirages déclenchés avant apprentissage · ' + hits + ' sur ' + draws + '. ' +
        'Un paramètre déjà à sa limite peut rester inchangé.')
    } else if (!audit.eligible) {
      observed.textContent = 'Aucun poids direct éligible à la mutation.'
    } else {
      const scope = member.focus ? 'Sortie « ' + timeline.dataset.classes[member.focus.output] + ' »' : 'Toutes les sorties'
      const expected = (audit.rate * audit.eligible).toLocaleString('fr-FR', { maximumFractionDigits: 1 })
      observed.textContent = scope + ' · ' + mutationPercent(audit.rate) + ' par poids direct. Sur ' + audit.eligible +
        ' poids éligibles, ' + audit.changed + ' modifiés par mutation avant apprentissage (' +
        mutationPercent(audit.changed / audit.eligible) + '), pour ' + expected + ' attendus en moyenne.'
    }
    graph()
  }

  get('mutationButton').onclick = () => {
    timeline.stop()
    const evolving = !!timeline.member.rates
    keys = timeline.spatial ? SPATIAL_RATE_KEYS : RATE_KEYS
    labels = timeline.spatial ? spatialRateLabels : rateLabels
    fixed = timeline.spatial ? SPATIAL_RATES : FIXED_RATES
    key = timeline.member.focus ? 'targeted' : keys[0]
    rows = keys.map(rateRow)
    get('rateList').replaceChildren(...rows)
    get('rateList').scrollTop = 0
    get('mutationBadge').textContent = MUTATION_MODES[timeline.view.run.plan.mutation]
    get('mutationIntro').textContent = evolving ?
      'Lors d’un croisement, chaque taux vient d’un des deux parents, à chances égales. Il a ensuite ' + mutationPercent(RATE_MUTATION) +
      ' de chances de varier. Choisis une ligne pour suivre ce taux au fil des générations.' :
      'Les probabilités de mutation suivent des règles communes. Avec les taux héréditaires, chaque lignée peut évoluer vers ses propres réglages.'
    get('changeMutation').textContent = evolving ? 'Passer aux taux fixes' : 'Essayer les taux héréditaires'
    selector.replaceChildren(...timeline.generation.members.map((_, i) => new Option('', i)))
    slider.max = timeline.tip
    slider.disabled = !timeline.tip
    dialog.showModal()
    render()
    dialog.scrollTop = 0
  }
  const seek = i => { timeline.seek(i, 0); render() }
  slider.oninput = () => seek(+slider.value)
  selector.onchange = () => { timeline.seek(timeline.view.index, +selector.value); render() }
  canvas.onclick = e => seek(curveIndex(canvas, e.clientX, timeline.tip))
  new ResizeObserver(graph).observe(canvas)
  get('changeMutation').onclick = () => {
    dialog.close()
    get('newRun').click()
    mode.value = timeline.member.rates ? 'fixed' : 'evolving'
    mode.onchange()
    mode.focus()
  }
  get('compareMutation').onclick = () => {
    dialog.close()
    get('comparePopulations').click()
    get('mutationPreset').click()
  }
}
