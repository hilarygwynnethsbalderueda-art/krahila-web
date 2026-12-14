export type ThemeMode = 'light' | 'dark'

export const THEME_STORAGE_KEY = 'krahila.theme'
export const THEME_CHANGE_EVENT = 'krahila-theme-change'

export function getActiveTheme(): ThemeMode {
  if (typeof document === 'undefined') return 'light'
  if (document.documentElement.dataset.theme === 'dark') return 'dark'
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

export function applyTheme(theme: ThemeMode): void {
  if (typeof document === 'undefined') return
  document.documentElement.dataset.theme = theme
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new CustomEvent<ThemeMode>(THEME_CHANGE_EVENT, { detail: theme }))
}

export function toggleTheme(): ThemeMode {
  const next: ThemeMode = getActiveTheme() === 'dark' ? 'light' : 'dark'
  applyTheme(next)
  return next
}
