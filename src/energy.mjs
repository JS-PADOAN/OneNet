// Illustrative constant energy per MAC, shared by the timeline and the lab.
// The conversion only affects the display, never fitness or the MAC budget.
export function setupEnergy(get) {
  const inputs = []
  function mount(panel) {
    panel.append(get('energyTemplate').content.cloneNode(true))
    const input = panel.querySelector('input'), table = panel.querySelector('table')
    const body = table.tBodies[0], note = panel.querySelector('.energyNote')
    inputs.push(input)
    let rows = [], mean = false
    function render() {
      if (!panel.open || !rows.length) return
      const rate = input.valueAsNumber
      const valid = rate > 0 && rows.every(r => Number.isFinite(rate * (r.spent / 1e9)))
      input.setAttribute('aria-invalid', !valid)
      panel.querySelector('.energyError').hidden = valid
      table.hidden = note.hidden = !valid
      if (!valid) return
      const joules = mac => {
        const n = rate * (mac / 1e9)
        const notation = n < .0001 || n >= 1e6 ? 'scientific' : 'standard'
        return n.toLocaleString('fr-FR', { maximumSignificantDigits: 4, notation }) + ' J'
      }
      body.replaceChildren()
      for (const { label, spent, connections } of rows) {
        const tr = body.insertRow()
        tr.insertCell().textContent = label
        tr.insertCell().textContent = joules(spent)
        tr.insertCell().textContent = joules(connections * 1e6)
      }
      const notes = []
      if (mean) notes.push('Chaque ligne donne la moyenne par essai.')
      const sorted = rows.slice().sort((a, b) => a.connections - b.connections)
      const low = sorted[0], high = sorted.at(-1)
      if (low.connections && high.connections / low.connections >= 1.01) {
        const ratio = (high.connections / low.connections).toLocaleString('fr-FR', { maximumFractionDigits: 2 })
        notes.push('Pour le même nombre de prédictions, le champion ' + high.label + ' utilise ' + ratio +
          ' fois l’énergie du champion ' + low.label + ' dans cette simulation.')
      }
      note.textContent = notes.join(' ')
      note.hidden = !notes.length
    }
    panel.ontoggle = render
    input.oninput = () => {
      if (input.valueAsNumber > 0) for (const other of inputs) {
        if (input !== other) other.value = input.value
      }
      render()
    }
    return (values, average = false) => {
      rows = values
      mean = average
      render()
    }
  }
  return { individual: mount(get('individualEnergy')), trial: mount(get('trialEnergy')) }
}
