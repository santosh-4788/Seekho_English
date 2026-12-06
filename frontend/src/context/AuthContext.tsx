import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { api, applyAuth, ApiError, onAuthChange, refreshSession } from '../services/api'
import { LocalStore } from '../services/localdb'
import { SyncEngine, type SyncStatus } from '../services/sync'
import type { AuthResponse, CurrentUser, SyncOperation, SyncPullResponse, SyncPushResponse } from '../services/types'

interface AuthState {
  user: CurrentUser | null
  /** True until the initial silent sign-in (refresh cookie) attempt has finished. */
  booting: boolean
  /** Set when the server could not be reached at start-up. */
  bootError: string | null
  engine: SyncEngine | null
  /** Increments whenever synced data changes locally, so views can re-read IndexedDB. */
  dataVersion: number
  /** Opened from the offline copy because the server was unreachable; server-only pages are unavailable. */
  offline: boolean
  login(userName: string, password: string): Promise<void>
  logout(): Promise<void>
  setUser(u: CurrentUser): void
  retryBoot(): void
  isAdmin: boolean
}

const Ctx = createContext<AuthState | null>(null)
const LAST_USER = 'seekho-last-user'   // non-sensitive: lets the offline shell reopen this user's local data

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<CurrentUser | null>(null)
  const [booting, setBooting] = useState(true)
  const [bootError, setBootError] = useState<string | null>(null)
  const [engine, setEngine] = useState<SyncEngine | null>(null)
  const [dataVersion, setDataVersion] = useState(0)
  const [offline, setOffline] = useState(false)
  const engineRef = useRef<SyncEngine | null>(null)

  const startEngine = useCallback(async (u: CurrentUser) => {
    if (engineRef.current) return
    const store = await LocalStore.open(u.id)
    const e = new SyncEngine(store, {
      push: (ops: SyncOperation[]) => api<SyncPushResponse>('/api/sync/push', { body: { operations: ops } }),
      pull: (since: number) => api<SyncPullResponse>(`/api/sync/pull?since=${since}`),
    }, () => setDataVersion((v) => v + 1))
    await e.init()
    await store.setMeta('user', u)
    engineRef.current = e
    setEngine(e)
    if (!u.mustChangePassword) e.schedule(0)
  }, [])

  const stopEngine = useCallback(() => {
    engineRef.current?.stop()
    engineRef.current?.store.close()
    engineRef.current = null
    setEngine(null)
  }, [])

  const handleAuth = useCallback((auth: AuthResponse | null) => {
    setOffline(false)
    if (auth) {
      setUserState(auth.user)
      void engineRef.current?.store.setMeta('user', auth.user)
      localStorage.setItem(LAST_USER, auth.user.id)
      void startEngine(auth.user)
      if (!auth.user.mustChangePassword) engineRef.current?.schedule(0)
    } else {
      setUserState(null)
      stopEngine()
    }
  }, [startEngine, stopEngine])

  useEffect(() => onAuthChange(handleAuth), [handleAuth])

  const boot = useCallback(async () => {
    setBooting(true)
    setBootError(null)
    try {
      await refreshSession()          // succeeds if this browser still holds a valid refresh cookie
    } catch (e) {
      // Server unreachable: reopen the last user's offline copy so cached learning keeps working.
      // Changes are queued and pushed once the server is reachable and the session is renewed.
      const last = localStorage.getItem(LAST_USER)
      const cached = last ? await LocalStore.open(last).then(async (s) => { const u = await s.getMeta<CurrentUser>('user'); s.close(); return u }).catch(() => undefined) : undefined
      if (cached) {
        setUserState(cached)
        setOffline(true)
        void startEngine(cached)
      } else {
        setBootError((e as ApiError).message)
      }
    } finally {
      setBooting(false)
    }
  }, [])

  useEffect(() => { void boot() }, [boot])

  // Connectivity → sync engine.
  useEffect(() => {
    const on = () => engineRef.current?.setOnline(true)
    const off = () => engineRef.current?.setOnline(false)
    const vis = () => document.visibilityState === 'visible' && engineRef.current?.schedule(0)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    document.addEventListener('visibilitychange', vis)
    const interval = setInterval(() => engineRef.current?.schedule(0), 120_000)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); document.removeEventListener('visibilitychange', vis); clearInterval(interval) }
  }, [])

  const login = useCallback(async (userName: string, password: string) => {
    const auth = await api<AuthResponse>('/api/auth/login', { body: { userName, password }, auth: false })
    // A different person signing in on this device must not inherit the previous person's local data.
    const last = localStorage.getItem(LAST_USER)
    if (last && last !== auth.user.id) await LocalStore.destroy(last).catch(() => {})
    applyAuth(auth)
  }, [])

  const logout = useCallback(async () => {
    const id = user?.id
    try { await api('/api/auth/logout', { method: 'POST', auth: false }) } catch { /* offline: the cookie expires on its own */ }
    stopEngine()
    if (id) await LocalStore.destroy(id).catch(() => {})
    localStorage.removeItem(LAST_USER)
    applyAuth(null)
  }, [user, stopEngine])

  const value = useMemo<AuthState>(() => ({
    user, booting, bootError, engine, dataVersion, login, logout, offline,
    setUser: (u: CurrentUser) => { setUserState(u); void engineRef.current?.store.setMeta('user', u) },
    retryBoot: () => void boot(),
    isAdmin: !!user?.roles.some((r) => r === 'Admin' || r === 'SuperAdmin'),
  }), [user, booting, bootError, engine, dataVersion, login, logout, boot, offline])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useAuth outside AuthProvider')
  return c
}

export function useSyncStatus(): SyncStatus | null {
  const { engine } = useAuth()
  const [status, setStatus] = useState<SyncStatus | null>(engine?.status ?? null)
  useEffect(() => (engine ? engine.subscribe(setStatus) : setStatus(null)), [engine])
  return status
}
