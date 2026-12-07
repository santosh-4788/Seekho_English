import { CloudOff, RefreshCw, CloudCheck, CloudUpload } from 'lucide-react'
import { useAuth, useSyncStatus } from '../context/AuthContext'
import { cx } from './ui'

function ago(iso: string | null) {
  if (!iso) return 'never'
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  return new Date(iso).toLocaleDateString()
}

/** Always-visible connection + sync state. Tapping it syncs immediately. */
export function SyncIndicator({ compact }: { compact?: boolean }) {
  const { engine } = useAuth()
  const s = useSyncStatus()
  if (!s || !engine) return null

  const offline = !s.online
  const label = offline ? 'Offline' : s.syncing ? 'Syncing…' : s.pending > 0 ? `${s.pending} to sync` : 'Synced'
  const detail = `${offline ? 'Changes are saved on this device and will sync when you are back online.' : ''} Last successful sync: ${ago(s.lastSyncAt)}.${s.lastError && !offline ? ` Last error: ${s.lastError}` : ''}`
  const Icon = offline ? CloudOff : s.syncing ? RefreshCw : s.pending > 0 ? CloudUpload : CloudCheck

  return (
    <button onClick={() => engine.syncNow()} title={detail} aria-label={`${label}. ${detail}`}
      className={cx('inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1.5 sm:px-3 text-xs font-medium ring-1 transition',
        offline ? 'bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-900/30 dark:text-amber-200 dark:ring-amber-800'
          : s.pending > 0 ? 'bg-brand-50 text-brand-700 ring-brand-200 dark:bg-brand-900/30 dark:text-brand-200 dark:ring-brand-800'
            : 'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-200 dark:ring-emerald-800')}>
      <Icon className={cx('h-3.5 w-3.5', s.syncing && 'animate-spin')} />
      {!compact && <span className={cx(!offline && !s.syncing && s.pending === 0 && 'hidden sm:inline')}>{label}</span>}
      {!compact && <span className="hidden text-[11px] opacity-70 lg:inline">· {ago(s.lastSyncAt)}</span>}
    </button>
  )
}
