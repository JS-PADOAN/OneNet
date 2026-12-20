// The same CSS tokens color the interface and both canvas renderers.
export function palette() {
  const tokens = getComputedStyle(document.documentElement)
  return Object.fromEntries(['panel', 'muted', 'dim', 'soft', 'ink', 'accent', 'secondary', 'line', 'node', 'mutation']
    .map(key => [key, tokens.getPropertyValue('--' + key).trim()]))
}

export function recall(key, fallback) {
  try { return JSON.parse(localStorage.getItem('onenet:' + key)) ?? fallback }
  catch { return fallback }
}

export function remember(key, value) {
  try {
    localStorage.setItem('onenet:' + key, JSON.stringify(value))
    return true
  } catch { return false } // file:// and private windows may disallow storage.
}

export function setupThemes(get, redraw) {
  const names = { terre: 'Terre cuite', jardin: 'Jardin', rose: 'Hibiscus', cacao: 'Cacao', nuit: 'Minuit' }
  const toggle = get('themeToggle'), list = get('themeList')
  function open(visible) {
    toggle.setAttribute('aria-expanded', visible)
    list.hidden = !visible
  }
  function select(key) {
    document.documentElement.dataset.theme = key
    document.querySelector('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()
    toggle.title = 'Thème actuel · ' + names[key]
    for (const item of list.children) item.setAttribute('aria-pressed', item.dataset.theme === key)
  }
  for (const [key, name] of Object.entries(names)) {
    const item = document.createElement('button')
    item.dataset.theme = key
    item.innerHTML = '<i></i>' + name + '<svg><use href="#check"/></svg>'
    item.onclick = () => {
      select(key)
      remember('theme', key)
      open(false)
      toggle.focus()
      redraw()
    }
    list.append(item)
  }
  const saved = recall('theme', 'terre')
  select(Object.hasOwn(names, saved) ? saved : 'terre')
  toggle.onclick = () => open(list.hidden)
  document.addEventListener('click', e => {
    if (!toggle.parentNode.contains(e.target)) open(false)
  })
  document.addEventListener('keydown', e => {
    if (!list.hidden && e.key === 'Escape') {
      open(false)
      toggle.focus()
    }
  })
  toggle.parentNode.addEventListener('focusout', e => {
    if (!toggle.parentNode.contains(e.relatedTarget)) open(false)
  })
}
