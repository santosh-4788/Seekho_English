import type { AuthResponse } from './types'

/**
 * API base URL: built in (VITE_API_BASE_URL), and can be replaced at start-up by `api-url.json` published with the site,
 * so a home server's changing tunnel address needs no rebuild. It is a public address, never a secret.
 * No credentials or keys are ever bundled into the frontend.
 */
export let API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') || 'http://localhost:5080'

/**
 * GitHub-only build: there is no server. Every request is answered by the in-browser server in src/local
 * (data stays on this device, in IndexedDB). Set VITE_LOCAL_MODE=true when building.
 */
export const LOCAL_MODE = import.meta.env.VITE_LOCAL_MODE === 'true'
const localFetch = (path: string, init: { method?: string; headers?: Record<string, string>; body?: BodyInit | null }) =>
  import('../local').then((m) => m.localFetch(path, init))

const RUNTIME_KEY = 'seekho-api-base'
/**
 * Reads `<site>/api-url.json` ({ "apiBaseUrl": "https://..." }) before the app starts. Offline, the last address that
 * worked is used. Only http(s) addresses are accepted; anything else keeps the built-in address.
 */
export async function loadRuntimeApiBase(): Promise<void> {
  if (import.meta.env.DEV || LOCAL_MODE) return   // local development / GitHub-only build never use api-url.json
  const accept = (u: unknown) => typeof u === 'string' && /^https?:\/\/[^\s/]+$/i.test(u.replace(/\/$/, '')) ? u.replace(/\/$/, '') : null
  try {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 4000)
    const res = await fetch(`${import.meta.env.BASE_URL}api-url.json`, { cache: 'no-store', signal: ctrl.signal })
    clearTimeout(t)
    const url = res.ok ? accept(((await res.json()) as { apiBaseUrl?: unknown }).apiBaseUrl) : null
    if (url) { API_BASE = url; localStorage.setItem(RUNTIME_KEY, url); return }
  } catch { /* offline or not published: fall back below */ }
  const saved = accept(localStorage.getItem(RUNTIME_KEY))
  if (saved) API_BASE = saved
}

const CSRF_HEADER = { 'X-Requested-With': 'EnglishLearningPortal' }

export class ApiError extends Error {
  readonly status: number
  readonly type?: string
  constructor(status: number, message: string, type?: string) {
    super(message)
    this.status = status
    this.type = type
  }
  get isOffline() { return this.status === 0 }
}

// The access token lives only in memory. The long-lived refresh token is an HttpOnly cookie the page cannot read.
let accessToken: string | null = null
let accessExpiresAt = 0
type AuthListener = (auth: AuthResponse | null) => void
const listeners = new Set<AuthListener>()

export function onAuthChange(fn: AuthListener) {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

export function applyAuth(auth: AuthResponse | null) {
  accessToken = auth?.accessToken ?? null
  accessExpiresAt = auth ? new Date(auth.accessTokenExpiresAt).getTime() : 0
  listeners.forEach((l) => l(auth))
}

export const hasAccessToken = () => accessToken !== null

let refreshing: Promise<AuthResponse | null> | null = null

/**
 * Exchanges the refresh cookie for a new access token. Rotation means two tabs refreshing at once would
 * race, so refreshes are serialised across tabs with the Web Locks API where the browser supports it.
 */
export function refreshSession(): Promise<AuthResponse | null> {
  if (refreshing) return refreshing
  const run = async (): Promise<AuthResponse | null> => {
    // GitHub version with nobody signed in on this device: show the sign-in form at once instead of first downloading
    // the in-browser server (slow on a phone's first visit). It is fetched in the background for the sign-in itself.
    if (LOCAL_MODE && !localStorage.getItem('seekho-local-session')) {
      applyAuth(null)
      setTimeout(() => { void import('../local') }, 0)
      return null
    }
    try {
      const res = LOCAL_MODE
        ? await localFetch('/api/auth/refresh', { method: 'POST', headers: { ...CSRF_HEADER } })
        : await fetch(`${API_BASE}/api/auth/refresh`, { method: 'POST', credentials: 'include', headers: CSRF_HEADER })
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) applyAuth(null)
        return null
      }
      const auth = (await res.json()) as AuthResponse
      applyAuth(auth)
      return auth
    } catch {
      throw new ApiError(0, 'Cannot reach the server.')
    }
  }
  const locks = (navigator as Navigator & { locks?: LockManager }).locks
  refreshing = (locks ? locks.request('seekho-auth-refresh', run) : run()).finally(() => { refreshing = null })
  return refreshing
}

interface RequestOptions {
  method?: string
  body?: unknown
  form?: FormData
  auth?: boolean
  signal?: AbortSignal
  /** Return the response body as a Blob (audio, files) instead of JSON. */
  blob?: boolean
}

async function send(path: string, o: RequestOptions): Promise<Response> {
  const headers: Record<string, string> = { ...CSRF_HEADER }
  if (o.body !== undefined) headers['Content-Type'] = 'application/json'
  if (o.auth !== false && accessToken) headers.Authorization = `Bearer ${accessToken}`
  const method = o.method ?? (o.body !== undefined || o.form ? 'POST' : 'GET')
  if (LOCAL_MODE) return localFetch(path, { method, headers, body: o.form ?? (o.body !== undefined ? JSON.stringify(o.body) : null) })
  try {
    return await fetch(`${API_BASE}${path}`, {
      method,
      credentials: 'include',
      headers,
      body: o.form ?? (o.body !== undefined ? JSON.stringify(o.body) : undefined),
      signal: o.signal,
    })
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e
    throw new ApiError(0, navigator.onLine ? 'Cannot reach the server. It may be offline or restarting.' : 'You are offline.')
  }
}

async function toError(res: Response): Promise<ApiError> {
  let message = `Request failed (${res.status}).`
  let type: string | undefined
  try {
    const p = await res.json()
    if (p?.errors && typeof p.errors === 'object') message = Object.values(p.errors as Record<string, string[]>).flat().join(' ')
    else if (Array.isArray(p?.problems) && p.problems.length) message = p.problems.join(' • ')
    else if (p?.detail) message = p.detail
    else if (p?.title) message = p.title
    type = p?.type
  } catch { /* not JSON */ }
  if (res.status === 429) message = 'Too many requests. Please wait a minute and try again.'
  return new ApiError(res.status, message, type)
}

export async function api<T = void>(path: string, o: RequestOptions = {}): Promise<T> {
  if (o.auth !== false && accessToken && Date.now() > accessExpiresAt - 30_000) await refreshSession()
  let res = await send(path, o)
  if (res.status === 401 && o.auth !== false) {
    const renewed = await refreshSession()
    if (!renewed) throw new ApiError(401, 'Your session has ended. Please sign in again.')
    res = await send(path, o)
  }
  if (!res.ok) throw await toError(res)
  if (res.status === 204 || res.headers.get('content-length') === '0') return undefined as T
  if (o.blob) return (await res.blob()) as T
  return (await res.json()) as T
}

/** Fetches an authorised binary (e.g. a profile picture) and returns an object URL. */
export async function apiBlobUrl(path: string): Promise<string | null> {
  let res = await send(path, {})
  if (res.status === 401 && (await refreshSession())) res = await send(path, {})
  if (!res.ok) return null
  return URL.createObjectURL(await res.blob())
}
