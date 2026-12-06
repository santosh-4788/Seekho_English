import { useCallback, useEffect, useState } from 'react'
import { api } from '../../services/api'
import { useAuth } from '../../context/AuthContext'
import type { SyncEngine } from '../../services/sync'
import type { Curriculum, LevelInfo } from '../../services/types'

/*
 * Read-only learning content (curriculum, lessons, grammar, dictionary) comes from the API and is kept in this
 * user's IndexedDB so it opens offline. Stale-while-revalidate: show the saved copy at once, refresh from the server.
 */

export async function fetchAndCache<T>(engine: SyncEngine | null, path: string, hash: string | null = null): Promise<T> {
  const data = await api<T>(path)
  if (engine) await engine.store.putContent({ path, data, hash: hash ?? (data as { hash?: string })?.hash ?? null, savedAt: new Date().toISOString() })
  return data
}

export interface CachedState<T> { data: T | null; error: string | null; fromCache: boolean; loading: boolean; retry: () => void }

export function useCachedApi<T>(path: string | null): CachedState<T> {
  const { engine } = useAuth()
  const [state, setState] = useState<Omit<CachedState<T>, 'retry'>>({ data: null, error: null, fromCache: false, loading: true })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!path) return
    let live = true
    setState({ data: null, error: null, fromCache: false, loading: true })
    void (async () => {
      const cached = engine ? await engine.store.getContent(path) : undefined
      if (cached && live) setState({ data: cached.data as T, error: null, fromCache: true, loading: true })
      try {
        const fresh = await fetchAndCache<T>(engine, path)
        if (live) setState({ data: fresh, error: null, fromCache: false, loading: false })
      } catch (e) {
        if (!live) return
        const status = (e as { status?: number }).status
        if (cached && status !== 404) setState({ data: cached.data as T, error: null, fromCache: true, loading: false })
        else setState({
          data: null, fromCache: false, loading: false,
          error: status === 404 ? 'This item is not available (it may have been removed).'
            : status === 0 ? 'You are offline and this has not been saved on this device yet. Open it once while online, or use “Download for offline”.'
              : (e as Error).message,
        })
      }
    })()
    return () => { live = false }
  }, [path, engine, attempt])

  return { ...state, retry: useCallback(() => setAttempt((a) => a + 1), []) }
}

/** Paths saved on this device with their content hash, to show "downloaded" / "update available". */
export function useSavedContent() {
  const { engine } = useAuth()
  const [saved, setSaved] = useState<Map<string, string | null>>(new Map())
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!engine) return
    let live = true
    void engine.store.allContent().then((rows) => { if (live) setSaved(new Map(rows.map((r) => [r.path, r.hash]))) })
    return () => { live = false }
  }, [engine, tick])
  return { saved, refresh: () => setTick((t) => t + 1) }
}

export const lessonPath = (slug: string) => `/api/lessons/${encodeURIComponent(slug)}`
export const grammarPath = (slug: string) => `/api/grammar/${encodeURIComponent(slug)}`

/** Saves every lesson of a level (grammar lessons include their topic) for offline use. */
export async function downloadLevel(engine: SyncEngine, level: LevelInfo, onProgress: (done: number, total: number) => void) {
  const lessons = level.courses.flatMap((c) => c.lessons)
  let done = 0
  onProgress(0, lessons.length)
  for (const l of lessons) {
    const lesson = await fetchAndCache<{ grammar: { slug: string; hash: string } | null }>(engine, lessonPath(l.slug), l.hash)
    if (lesson.grammar) await engine.store.putContent({ path: grammarPath(lesson.grammar.slug), data: lesson.grammar, hash: lesson.grammar.hash, savedAt: new Date().toISOString() })
    onProgress(++done, lessons.length)
  }
}

export const levelDownloadState = (level: LevelInfo, saved: Map<string, string | null>) => {
  const lessons = level.courses.flatMap((c) => c.lessons)
  const have = lessons.filter((l) => saved.has(lessonPath(l.slug)))
  const outdated = have.filter((l) => saved.get(lessonPath(l.slug)) !== l.hash)
  return { total: lessons.length, saved: have.length, outdated: outdated.length }
}

export const allLessons = (c: Curriculum) => c.levels.flatMap((l) => l.courses.flatMap((co) => co.lessons.map((x) => ({ ...x, level: l, course: co }))))
