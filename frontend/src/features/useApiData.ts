import { useCallback, useEffect, useState } from 'react'
import { api } from '../services/api'

/** GET an API path with loading / error / reload; the previous data stays on screen while reloading. */
export function useApiData<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [n, setN] = useState(0)
  useEffect(() => {
    if (!path) return
    let live = true
    setError(null)
    api<T>(path).then((d) => { if (live) setData(d) }).catch((e) => { if (live) setError((e as Error).message) })
    return () => { live = false }
  }, [path, n])
  return { data, error, reload: useCallback(() => setN((x) => x + 1), []) }
}
