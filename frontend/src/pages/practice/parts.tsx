import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { BookmarkCheck, BookmarkPlus, ChevronLeft, Languages, Volume2 } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { saveVocab } from '../../features/vocabulary/vocab'
import { canSpeak, speak, stopSpeaking } from '../../services/speech'
import { ErrorState, Skeleton, cx } from '../../components/ui'

/** Loads a practice content set (a lazily imported chunk). */
export function useContent<T>(loader: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let live = true
    setError(null)
    loader().then((d) => { if (live) setData(d) }).catch(() => {
      if (live) setError('This practice set could not be loaded. If you are offline, open it once while online so it is saved on this device.')
    })
    return () => { live = false; stopSpeaking() }
  }, [attempt]) // eslint-disable-line react-hooks/exhaustive-deps
  return { data, error, retry: useCallback(() => setAttempt((a) => a + 1), []) }
}

export function ContentGate<T>({ state, children }: { state: { data: T | null; error: string | null; retry: () => void }; children: (data: T) => ReactNode }) {
  if (state.error) return <ErrorState message={state.error} onRetry={state.retry} />
  if (!state.data) return <div className="space-y-3"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-32" /><Skeleton className="h-32" /></div>
  return <>{children(state.data)}</>
}

/** Hindi help defaults to the learner's profile choice and can be toggled per page. */
export function useHindi() {
  const { user } = useAuth()
  const [show, setShow] = useState(user?.profile.explanationLanguage !== 'EnglishOnly')
  return { show, toggle: () => setShow((s) => !s) }
}

export function HindiToggle({ show, toggle }: { show: boolean; toggle: () => void }) {
  return (
    <button onClick={toggle} aria-pressed={show}
      className={cx('inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm font-medium ring-1 transition',
        show ? 'bg-brand-50 text-brand-700 ring-brand-200 dark:bg-brand-900/40 dark:text-brand-200 dark:ring-brand-800'
          : 'bg-white text-slate-600 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700')}>
      <Languages className="h-4 w-4" /> हिंदी {show ? 'on' : 'off'}
    </button>
  )
}

export function BackLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-brand-600 dark:text-slate-400">
      <ChevronLeft className="h-4 w-4" />{children}
    </Link>
  )
}

/** Listen button — hidden entirely when the browser has no speech engine, so it is never a dead control. */
export function ListenButton({ text, label = 'Listen', compact }: { text: string; label?: string; compact?: boolean }) {
  if (!canSpeak) return null
  return (
    <button onClick={() => speak(text)} title={label} aria-label={`${label}: ${text.slice(0, 60)}`}
      className={cx('inline-flex shrink-0 items-center gap-1.5 rounded-lg text-sm font-medium text-slate-500 transition hover:bg-slate-100 hover:text-brand-600 dark:hover:bg-slate-800',
        compact ? 'p-1.5' : 'px-2.5 py-1.5')}>
      <Volume2 className="h-4 w-4" />{!compact && label}
    </button>
  )
}

export interface SaveSpec { term: string; hindiMeaning?: string; englishMeaning?: string; example?: string; notes?: string; collection: string; kind: 'word' | 'phrase' | 'sentence' }

/** Saves an item to the learner's own notebook (Vocabulary page); shows "Saved" once it is there. */
export function SaveButton({ spec, saved, onSaved, compact }: { spec: SaveSpec; saved: boolean; onSaved: () => void; compact?: boolean }) {
  const { engine } = useAuth()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  if (!engine) return null
  if (saved) {
    return (
      <span className={cx('inline-flex shrink-0 items-center gap-1.5 text-sm font-medium text-emerald-600 dark:text-emerald-400', compact ? 'p-1.5' : 'px-2.5 py-1.5')} title="In your notebook">
        <BookmarkCheck className="h-4 w-4" />{!compact && 'Saved'}
      </span>
    )
  }
  const save = async () => {
    setBusy(true)
    try {
      await saveVocab(engine, { ...spec, isFavourite: false })
      toast('Saved to your notebook', 'success')
      onSaved()
    } catch {
      toast('Could not save on this device', 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <button onClick={save} disabled={busy} title="Save to my notebook" aria-label={`Save to notebook: ${spec.term.slice(0, 60)}`}
      className={cx('inline-flex shrink-0 items-center gap-1.5 rounded-lg text-sm font-medium text-slate-500 transition hover:bg-slate-100 hover:text-brand-600 disabled:opacity-50 dark:hover:bg-slate-800',
        compact ? 'p-1.5' : 'px-2.5 py-1.5')}>
      <BookmarkPlus className="h-4 w-4" />{!compact && 'Save'}
    </button>
  )
}

export function ProgressBar({ done, total }: { done: number; total: number }) {
  const pct = total === 0 ? 0 : Math.round((100 * done) / total)
  return (
    <div className="flex items-center gap-2" aria-label={`${done} of ${total} done`}>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs tabular-nums text-slate-500">{done}/{total}</span>
    </div>
  )
}
