import { useEffect, useState } from 'react'
import { apiBlobUrl } from '../services/api'
import { cx } from './ui'

/** Profile pictures are private: fetched with the access token and shown via an object URL. */
export function Avatar({ userId, name, hasAvatar, size = 36, version = 0 }: { userId: string; name: string; hasAvatar: boolean; size?: number; version?: number }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!hasAvatar) { setUrl(null); return }
    let revoked = false
    let current: string | null = null
    apiBlobUrl(`/api/profile/avatar/${userId}`).then((u) => { if (revoked && u) URL.revokeObjectURL(u); else { current = u; setUrl(u) } }).catch(() => setUrl(null))
    return () => { revoked = true; if (current) URL.revokeObjectURL(current) }
  }, [userId, hasAvatar, version])

  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('') || '?'
  return url ? (
    <img src={url} alt="" width={size} height={size} className="shrink-0 rounded-full object-cover ring-2 ring-white dark:ring-slate-900" style={{ width: size, height: size }} />
  ) : (
    <span className={cx('inline-flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-cyan-600 font-semibold text-white ring-2 ring-white dark:ring-slate-900')}
      style={{ width: size, height: size, fontSize: size * 0.38 }} aria-hidden>{initials}</span>
  )
}
