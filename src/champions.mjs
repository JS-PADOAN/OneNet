import { LAST_GENERATION, macText } from './evolution.mjs'
import { points, rateText } from './performance.mjs'

export function setupChampions(timeline) {
  const { get } = timeline
  const toggle = get('memorySwitch'), status = get('duelButton')
  const dialog = get('duelDialog'), record = get('validationRecord')
  const openMember = id => {
    dialog.close()
    timeline.view.phase = 'after'
    timeline.visit(timeline.view.run.generationOf(id), id)
    if (get('inheritance').getAttribute('aria-pressed') === 'true') get('forward').click()
  }
  record.onclick = get('duelRecord').onclick = () => openMember(timeline.generation.record.id)
  toggle.onchange = () => {
    timeline.stop()
    timeline.view.run.selection.memory = toggle.checked
    refresh()
  }
  const name = id => '#' + id + ' · G' + timeline.view.run.generationOf(id)

  function contender(button, title, member, wins) {
    button.replaceChildren()
    const label = document.createElement('span'), score = document.createElement('strong')
    const detail = document.createElement('small')
    label.textContent = title + ' · ' + name(member.id)
    score.textContent = points(member.fitness) + ' / 100'
    detail.textContent = 'Perte ' + member.loss.toFixed(4).replace('.', ',') +
      (timeline.spatial ? ' · ' + macText(member.macs) + ' par image' : '')
    button.append(label, score, detail)
    button.classList.toggle('winner', wins)
    button.onclick = () => openMember(member.id)
  }

  status.onclick = () => {
    timeline.stop()
    const { run } = timeline.view
    const { index, duel, members, costs } = timeline.generation
    const next = run.history[index + 1]
    get('duelPair').hidden = !duel
    get('duelPrice').hidden = !duel
    const verdict = get('duelVerdict')
    verdict.hidden = !duel
    if (duel) {
      get('duelIntro').textContent = 'Examen de sélection de G' + index + ' · Les mêmes ' +
        run.training.images.length + ' images pour les deux concurrents. Clique sur un réseau pour le revoir à sa génération d’origine.'
      contender(get('formerLeader'), 'Ancien', duel, duel.retained)
      contender(get('localLeader'), 'Actuel', members[0], !duel.retained)
      const id = duel.retained ? duel.id : members[0].id
      verdict.textContent = '#' + id + ' remporte le duel' +
        (duel.fitness !== members[0].fitness ? ' au score.' :
          timeline.spatial && duel.macs !== members[0].macs ? ' grâce à son coût plus faible par image.' :
          duel.loss !== members[0].loss ? ' grâce à sa perte plus faible.' : ' à égalité parfaite.') +
        (duel.retained && index < LAST_GENERATION && (next ? next.reproduction.memory : toggle.checked) ?
          ' Il ' + (next ? 'est' : 'sera') + ' parent en G' + (index + 1) + '.' : '')
      get('duelPrice').textContent = 'Coût du nouvel examen de #' + duel.id + ' · ' + macText(costs.duel) +
        ' inclus dans le budget. Aucun nouvel apprentissage pour ce réseau.'
    } else {
      get('duelIntro').textContent = index === LAST_GENERATION ?
        'Le parcours est terminé. Tu peux comparer les deux modes ou activer les duels pour une nouvelle expérience.' :
        toggle.checked ?
        'Le premier duel opposera le champion de G' + index + ' au champion de G' + (index + 1) + ' sur le nouvel examen.' :
        'Aucun duel à cette génération. Coche « Duels entre générations » dans la chronologie au présent pour conserver les gagnants.'
    }
    const child = duel?.retained && next?.members.find(m => m.parents[1] === duel.id)
    const link = get('duelChild')
    link.hidden = !child
    if (child) {
      link.textContent = 'Voir l’enfant #' + child.id + ' · G' + next.index + ' des parents ' +
        child.parents.map(p => '#' + p + ' (G' + run.generationOf(p) + ')').join(' et ') + ' →'
      link.onclick = () => openMember(child.id)
    }
    get('duelRecord').textContent = record.textContent
    dialog.showModal()
    dialog.scrollTop = 0
  }
  get('compareMemory').onclick = () => {
    dialog.close()
    timeline.compareDuels()
  }
  function refresh() {
    const { run, index } = timeline.view
    const { record: best, duel, reproduction } = timeline.generation
    const pending = index === timeline.tip && index < LAST_GENERATION
    record.textContent = 'Record des champions ' + rateText(best.validation) + ' · G' + best.index
    record.title = 'Revoir le record de validation des champions depuis G0 · #' + best.id
    toggle.disabled = !pending
    toggle.checked = pending ? run.selection.memory :
      (run.history[index + 1]?.reproduction.memory ?? reproduction?.memory ?? false)
    toggle.title = pending ? 'Appliquer aux prochains tirages' : 'Tirage enregistré'
    const label = status.firstElementChild
    label.textContent = duel ? 'G' + run.generationOf(duel.id) + ' face à G' + index :
      toggle.checked && index < LAST_GENERATION ? 'Premier duel en G' + (index + 1) : 'Principe'
    status.title = 'Voir le détail du duel et comparer les deux modes'
  }
  return refresh
}
