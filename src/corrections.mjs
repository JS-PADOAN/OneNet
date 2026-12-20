import { recall, remember } from './themes.mjs'
import { LAST_GENERATION } from './evolution.mjs'
import { drawThumbnail } from './drawing.mjs'

const BOOK_LIMIT = 50

export class CorrectionBook {
  constructor(dataset) {
    this.key = 'dessins-v1:' + dataset.name
    this.size = dataset.classes.length
    this.pixels = (dataset.side ?? 8) ** 2
    const saved = recall(this.key, [])
    this.items = Array.isArray(saved) ? saved.filter(item => this.valid(item)).slice(0, BOOK_LIMIT) : []
    this.temporary = false
  }

  valid(item) {
    return Number.isInteger(item?.label) && item.label >= 0 && item.label < this.size &&
      Array.isArray(item.image) && item.image.length === this.pixels && item.image.some(Boolean) &&
      item.image.every(v => Number.isFinite(v) && v >= 0 && v <= 1)
  }

  find(image) {
    return this.items.find(item => item.image.every((v, k) => image[k] === v))
  }

  save(image, label) {
    const item = { image: Array.from(image), label }
    if (!this.valid(item)) return false
    const old = this.find(image)
    if (old) this.items.splice(this.items.indexOf(old), 1)
    if (this.items.length >= BOOK_LIMIT) return false
    // Keep the list shared with the exam generator. Previously archived exam
    // results do not depend on subsequent edits to this list.
    this.items.unshift(item)
    this.temporary = !remember(this.key, this.items)
    return true
  }

  remove(item) {
    const index = this.items.indexOf(item)
    if (index < 0) return
    this.items.splice(index, 1)
    this.temporary = !remember(this.key, this.items)
  }
}

export function setupCorrections(timeline, readDrawing, setTarget) {
  const { get } = timeline
  const dialog = get('corrections'), save = get('saveCorrection')
  const options = get('labelOptions'), list = get('storedDrawings')
  const storageInfo = book => {
    get('correctionStorage').textContent = book.temporary
      ? 'Écriture locale indisponible. Les dernières modifications sont limitées à cette session.'
      : 'Seuls les ' + book.pixels + ' pixels d’origine et la réponse sont conservés dans ce navigateur. Tu peux les retirer dans « Corrections ».'
  }
  function showList() {
    const { book } = timeline.view
    const { classes } = timeline.dataset
    get('correctionCount').textContent = book.items.length
    get('correctionTitle').textContent = 'Mes corrections · ' + book.items.length + ' / ' + BOOK_LIMIT
    get('labelDrawing').hidden = save.hidden = true
    list.hidden = false
    list.replaceChildren()
    for (const item of book.items) {
      const row = document.createElement('div')
      const canvas = document.createElement('canvas')
      drawThumbnail(canvas, item.image)
      const label = document.createElement('strong')
      label.textContent = classes[item.label]
      const remove = document.createElement('button')
      remove.className = 'quiet'
      remove.textContent = 'Retirer'
      remove.onclick = () => {
        book.remove(item)
        get('status').textContent = 'Correction retirée des prochains examens.'
        showList()
      }
      row.append(canvas, label, remove)
      list.append(row)
    }
    get('correctionTiming').textContent = book.items.length
      ? 'Les changements concernent les prochains examens de « ' + timeline.dataset.name + ' ». Les générations passées gardent leurs résultats.'
      : 'Aucune correction pour « ' + timeline.dataset.name + ' ». Trace ton propre dessin et indique la bonne réponse.'
    storageInfo(book)
  }
  get('myCorrections').onclick = () => {
    timeline.stop()
    showList()
    dialog.showModal()
  }
  get('correctDrawing').onclick = () => {
    const image = readDrawing()
    if (!image) return
    timeline.stop()
    const { book } = timeline.view, { classes } = timeline.dataset
    const existing = book.find(image)
    const full = !existing && book.items.length >= BOOK_LIMIT
    let label = existing?.label
    get('correctionTitle').textContent = 'Apprendre de ton dessin'
    get('labelDrawing').hidden = save.hidden = false
    list.hidden = true
    get('drawingGuess').textContent = 'Prédiction de #' + timeline.member.id + ' · ' + get('num').textContent
    drawThumbnail(get('drawingPreview'), image)
    options.replaceChildren()
    options.style.setProperty('--choices', Math.min(5, classes.length))
    classes.forEach((name, i) => {
      const choice = document.createElement('button')
      choice.className = 'btn'
      choice.textContent = name
      choice.setAttribute('aria-pressed', i === label)
      choice.onclick = () => {
        label = i
        Array.from(options.children).forEach((b, j) => b.setAttribute('aria-pressed', j === i))
        save.disabled = full || label === existing?.label
      }
      options.append(choice)
    })
    save.disabled = true
    save.textContent = existing ? 'Modifier la réponse' : 'Enregistrer la réponse'
    const next = timeline.tip === LAST_GENERATION ? 'la prochaine expérience' : 'la génération ' + (timeline.tip + 1)
    get('correctionTiming').textContent = full
      ? 'Les 50 places sont occupées. Retire un dessin dans « Corrections » pour ajouter celui-ci.'
      : 'Ton dessin et une variante entreront dans la sélection dès ' + next + '. Les résultats passés et la validation restent inchangés.'
    storageInfo(book)
    save.onclick = () => {
      if (!book.save(image, label)) return
      get('correctionCount').textContent = book.items.length
      get('status').textContent = 'Cible ' + classes[label] + ' · dès ' + next + (book.temporary ? ' · pour cette session uniquement' : '')
      setTarget(label)
      dialog.close()
    }
    dialog.showModal()
  }
}
