export type Theme = 'dark' | 'light'

export function getTheme(): Theme {
  const active = document.documentElement.dataset.theme
  if (active === 'dark' || active === 'light') return active
  try { return localStorage.getItem('theme') === 'dark' ? 'dark' : 'light' } catch { return 'light' }
}

export function setTheme(theme: Theme) {
  try { localStorage.setItem('theme', theme) } catch { /* Storage may be disabled. */ }
  document.documentElement.setAttribute('data-theme', theme)
  window.dispatchEvent(new Event('hexora-theme'))
}

export function subscribeTheme(listener: () => void) {
  window.addEventListener('hexora-theme', listener)
  return () => window.removeEventListener('hexora-theme', listener)
}

export function toggleTheme(): Theme {
  const next = getTheme() === 'dark' ? 'light' : 'dark'
  setTheme(next)
  return next
}

export function initTheme() {
  document.documentElement.setAttribute('data-theme', getTheme())
  applyAppearance(getAppearance())
}

type Appearance = { accent: string; density: 'compact' | 'comfortable'; monoFont: boolean }

export function getAppearance(): Appearance {
  const defaults: Appearance = { accent: '#4f46e5', density: 'comfortable', monoFont: true }
  try {
    const stored = JSON.parse(sessionStorage.getItem('hexora.appearance') ?? '{}')
    return {
      accent: /^#[0-9a-f]{6}$/i.test(stored.accent) ? stored.accent : defaults.accent,
      density: stored.density === 'compact' ? 'compact' : 'comfortable',
      monoFont: stored.monoFont !== false,
    }
  } catch { return defaults }
}

function applyAppearance({ accent, density, monoFont }: Appearance) {
  const root = document.documentElement
  root.dataset.density = density
  root.dataset.mono = String(monoFont)
  if (accent === '#4f46e5') root.style.removeProperty('--custom-accent')
  else root.style.setProperty('--custom-accent', accent)
  root.toggleAttribute('data-custom-accent', accent !== '#4f46e5')
}

export function setAppearance(preferences: Appearance) {
  try { sessionStorage.setItem('hexora.appearance', JSON.stringify(preferences)) } catch { /* Session storage may be disabled. */ }
  applyAppearance(preferences)
}
