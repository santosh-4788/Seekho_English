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
