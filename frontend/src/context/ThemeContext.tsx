import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { ThemePreference } from '../services/types'

const KEY = 'seekho-theme'
const Ctx = createContext<{ theme: ThemePreference; setTheme(t: ThemePreference): void }>({ theme: 'System', setTheme: () => {} })

function apply(t: ThemePreference) {
  const dark = t === 'Dark' || (t === 'System' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemePreference>(() => (localStorage.getItem(KEY) as ThemePreference) || 'System')
  useEffect(() => {
    apply(theme)
    if (theme !== 'System') return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const on = () => apply('System')
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [theme])
  const setTheme = useCallback((t: ThemePreference) => { localStorage.setItem(KEY, t); setThemeState(t) }, [])
  return <Ctx.Provider value={{ theme, setTheme }}>{children}</Ctx.Provider>
}

export const useTheme = () => useContext(Ctx)
