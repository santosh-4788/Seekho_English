import './polyfills'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { AuthProvider } from './context/AuthContext'
import { ThemeProvider } from './context/ThemeContext'
import { ToastProvider } from './context/ToastContext'
import './styles/index.css'
import { loadRuntimeApiBase } from './services/api'

// After a new version goes live, a page still running the old one asks for files that no longer exist, which would
// leave a blank screen. Reload once to pick up the new version (at most once a minute, so it can never loop).
window.addEventListener('vite:preloadError', (event) => {
  const last = Number(sessionStorage.getItem('seekho-reloaded-at') ?? 0)
  if (Date.now() - last < 60_000) return
  event.preventDefault()
  sessionStorage.setItem('seekho-reloaded-at', String(Date.now()))
  window.location.reload()
})

// Updates: the app keeps an offline copy of itself. When a new version is published, check for it on every open and
// whenever the app comes back to the screen, and switch to it at once (one reload) instead of showing the old copy.
if ('serviceWorker' in navigator && !import.meta.env.DEV) {
  const hadController = !!navigator.serviceWorker.controller
  let reloading = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return   // first install: nothing old on screen
    reloading = true
    window.location.reload()
  })
  const check = () => { void navigator.serviceWorker.getRegistration().then((r) => r?.update()).catch(() => {}) }
  window.addEventListener('load', check)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check() })
}

// The API address may come from api-url.json (home server behind a changing tunnel); read it before anything calls the API.
void loadRuntimeApiBase().finally(() => createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <App />
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  </StrictMode>,
))
