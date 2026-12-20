import { LAST_GENERATION } from './evolution.mjs'
import { points, rateText, countText } from './performance.mjs'

// Do not round a rare event to "impossible", or a likely one to "certain".
function chanceText(p) {
  return p < .0005 ? '< 0,1 %' : p >= .9995 ? '> 99,9 %' : rateText(p)
}

export function setupReproduction(timeline) {
  const { get } = timeline
  const dialog = get('breeding')
  const share = get('uniformShare'), copies = get('keepCopies'), memory = get('keepChampion')
  let index, selected, rows

  function addCandidate(_, rank) {
    const row = get('oddsBody').insertRow()
    row.innerHTML = '<th scope="row"><button></button></th><td></td><td></td><td></td>' +
      '<td><i></i><b></b></td><td></td><td></td>'
    row.onclick = () => {
      selected = rank
      renderRound()
    }
    return row
  }

  function showFamily(parent, children, clone, pendingPlan) {
    const links = get('offspring')
    links.replaceChildren()
    const link = (at, m, prefix) => {
      const button = document.createElement('button')
      button.textContent = prefix + '#' + m.id
      button.title = 'Inspecter #' + m.id + ' en G' + at
      button.onclick = () => {
        dialog.close()
        timeline.visit(at, m.id)
      }
      links.append(button)
    }
    if (pendingPlan) {
      const forecast = pendingPlan.copies.includes(selected) ?
        'Copie garantie. Le tirage peut aussi lui donner des enfants.' :
        chanceText(1 - pendingPlan.chances[selected]) + ' de risque de rester sans descendance en G' + (index + 1) + '.'
      get('parentResult').textContent = '#' + parent.id + ' · ' + forecast
      return
    }
    const result = !children.length && !clone ? 'Aucun enfant ni copie à cette génération.' :
      !children.length ? 'Son génome est copié, sans croisement.' :
      'Descendance en G' + (index + 1)
    get('parentResult').textContent = '#' + parent.id + ' · ' + result
    link(index, parent, 'Voir ')
    if (children.length) links.append(' → ')
    for (const child of children) link(index + 1, child, '')
    if (clone) link(index + 1, clone, 'Copie ')
  }

  function renderRound() {
    const { run } = timeline.view
    const { members } = run.history[index]
    const next = run.history[index + 1]
    // A recorded draw is always read from the generation it produced. The
    // pending preview uses no random numbers and never changes the history.
    const plan = next ? next.reproduction : run.planFor(run.history[index])
    get('roundLabel').textContent = 'G' + index + ' → G' + (index + 1)
    get('roundBack').disabled = index === 0
    get('roundNext').disabled = index >= Math.min(timeline.tip, LAST_GENERATION - 1)
    get('roundPresent').hidden = get('roundNext').disabled
    share.disabled = copies.disabled = memory.disabled = !!next
    memory.checked = plan.memory
    const guest = get('guestResult')
    guest.hidden = !plan.guest
    if (plan.guest) {
      const at = run.generationOf(plan.guest)
      const child = next?.members.find(m => m.parents[1] === plan.guest)
      guest.textContent = 'Second parent réservé · #' + plan.guest + ' de G' + at +
        (child ? ' → Voir son enfant #' + child.id : ' → Revoir ce champion')
      guest.onclick = () => {
        dialog.close()
        timeline.visit(child ? index + 1 : at, child?.id ?? plan.guest)
      }
    }
    share.value = plan.uniform
    copies.checked = plan.preserve
    get('uniformValue').textContent = plan.uniform + ' %'
    get('roundSize').textContent = countText(plan.copies.length, 'copie', 'copies') + ' · ' + plan.crosses + ' croisements'
    const part = String((100 - plan.uniform) / 2).replace('.', ',') + ' %'
    get('drawMix').textContent = plan.uniform === 100 ? 'Tirage uniforme. Les ' + members.length + ' candidats ont la même chance.' :
      plan.uniform + ' % à parts égales · ' + part + ' selon le score · ' + part + ' selon la perte'
    let parents = 0, eliminated = 0
    rows.forEach((row, i) => {
      const m = members[i], cells = row.cells
      const children = next?.members.filter(c => c.parents.length === 2 && c.parents.includes(m.id)) ?? []
      const clone = next?.members.find(c => c.parents.length === 1 && c.parents[0] === m.id)
      if (children.length) parents++
      else if (!clone) eliminated++
      const button = row.querySelector('button')
      button.textContent = '#' + m.id
      button.setAttribute('aria-pressed', selected === i)
      row.classList.toggle('selected', selected === i)
      cells[1].textContent = points(m.fitness)
      cells[2].textContent = m.loss.toFixed(3).replace('.', ',')
      cells[3].textContent = chanceText(plan.weights[i])
      cells[4].querySelector('i').style.setProperty('--chance', plan.chances[i] * 100 + '%')
      cells[4].querySelector('b').textContent = chanceText(plan.chances[i])
      cells[5].textContent = next ? children.length : '—'
      cells[6].textContent = plan.copies.includes(i) ? 'Oui' : 'Non'
      if (selected === i) showFamily(m, children, clone, next ? null : plan)
    })
    get('drawSummary').textContent = next ?
      'Tirage enregistré · ' + (parents + (plan.guest ? 1 : 0)) + ' parents distincts · ' + countText(eliminated, 'individu sans descendance', 'individus sans descendance') :
      'Tes réglages s’appliquent à ce tirage et aux suivants. Les copies sont comptées à part.'
    get('makeRound').textContent = next ? 'Voir G' + (index + 1) : 'Tirer les parents'
  }

  function viewRound(at) {
    index = at
    selected = index === timeline.view.index ? timeline.view.rank : 0
    if (index + 1 === timeline.view.index) {
      // When looking back from a child, highlight its lowest-ranked parent.
      const parents = timeline.member.parents
      selected = timeline.view.run.history[at].members.findLastIndex(m => parents.includes(m.id))
    }
    renderRound()
    if (dialog.open) revealCandidate()
  }

  function revealCandidate() {
    const box = get('oddsScroll')
    const row = rows[selected]
    box.scrollTop = row.offsetTop - (box.clientHeight - row.offsetHeight) / 2
  }

  get('reproduction').onclick = () => {
    timeline.stop()
    get('oddsBody').replaceChildren()
    rows = timeline.generation.members.map(addCandidate)
    viewRound(Math.min(timeline.view.index, LAST_GENERATION - 1))
    dialog.querySelector('details').open = false
    dialog.showModal()
    dialog.scrollTop = 0
    revealCandidate()
  }
  get('roundBack').onclick = () => viewRound(index - 1)
  get('roundNext').onclick = () => viewRound(index + 1)
  get('roundPresent').onclick = () => viewRound(Math.min(timeline.tip, LAST_GENERATION - 1))
  share.oninput = copies.onchange = memory.onchange = () => {
    if (index !== timeline.tip) return
    timeline.view.run.selection = { uniform: +share.value, preserve: copies.checked, memory: memory.checked }
    timeline.showChampions()
    renderRound()
  }
  get('makeRound').onclick = () => {
    if (index < timeline.tip) {
      dialog.close()
      timeline.seek(index + 1, 0)
      return
    }
    // A preview reached with the dialog arrows may be ahead of the main
    // timeline cursor. Continue from the present, never fork a recorded run.
    timeline.seek(index, 0)
    timeline.move()
    timeline.refresh()
    renderRound()
  }
}
