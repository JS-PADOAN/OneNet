import { DEFAULT_LESSON, STRATEGIES, isSpatialStrategy } from './learning.mjs'
import { points } from './performance.mjs'

export const strategyNotes = {
  spatial: 'Les neurones du volume 3D échangent des signaux en boucle. Les mutations modifient leur position, leurs voisins et leur mémoire.',
  lamarck3d: 'L’erreur remonte les cycles du réseau. Les descendants héritent des poids, des seuils et des paramètres de mémoire appris.',
  baldwin3d: 'L’erreur remonte les cycles du réseau. Les descendants héritent des paramètres de naissance et réapprennent à leur tour.',
  darwin: 'Les individus sont évalués avec leurs poids de naissance. Seules la reproduction et les mutations font évoluer le réseau.',
  lamarck: 'Les individus apprennent avant la sélection. Ils transmettent leurs poids corrigés à leurs descendants.',
  baldwin: 'Les individus apprennent avant la sélection. Ils transmettent leurs poids de naissance et chaque enfant doit réapprendre.'
}

export function strategyOptions(select, spatial) {
  const options = Object.entries(STRATEGIES).filter(([id]) => spatial == null || isSpatialStrategy(id) === spatial)
  select.replaceChildren(...options.map(([id, name]) => new Option(name, id)))
}

export function gainText(before, after) {
  const d = after - before, abs = Math.abs(d)
  if (abs < 1e-12) return '0,0 pt'
  const value = abs < .0005 ? '< 0,1' : points(abs)
  return (d < 0 ? '−' : '+') + value + (Math.round(abs * 1000) >= 20 ? ' pts' : ' pt')
}

export function lessonControls(get, id) {
  const box = get(id)
  box.append(get('lessonTemplate').content.cloneNode(true))
  const fields = Array.from(box.querySelectorAll('input, select'))
  const read = () => Object.fromEntries(fields.map(f => [f.name, f.name === 'optimizer' ? f.value :
    f.validity.valid && f.value ? +f.value : DEFAULT_LESSON[f.name]]))
  function describe() {
    const { steps, batch, optimizer, share } = read()
    box.querySelector('summary').textContent = 'Apprentissage · ' + steps + ' × ' + batch + ' images · ' +
      (optimizer === 'adam' ? 'Adam' : 'SGD') + ' · ' + share + ' %'
  }
  box.oninput = e => {
    if (e.target.name === 'optimizer') box.querySelector('[name=rate]').value = e.target.value === 'adam' ? .01 : .1
    describe()
  }
  box.addEventListener('invalid', () => { box.open = true }, true)
  return {
    read,
    set(plan) {
      fields.forEach(f => { f.value = plan[f.name] })
      box.open = false
      describe()
    },
    show(visible, disabled = false) {
      box.hidden = !visible
      fields.forEach(f => { f.disabled = !visible || disabled })
    }
  }
}
