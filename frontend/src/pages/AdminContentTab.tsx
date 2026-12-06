import { useCallback, useEffect, useRef, useState } from 'react'
import { Eye, EyeOff, FileJson, FileSpreadsheet, RefreshCw, Upload } from 'lucide-react'
import { api } from '../services/api'
import { useToast } from '../context/ToastContext'
import type { AdminContentItem, ContentStatus, ImportResult } from '../services/types'
import { Badge, Button, Card, ErrorState, Input, Skeleton, cx, formatDateTime } from '../components/ui'

/** Admin: what content is loaded, imports, and hiding/showing lessons and grammar topics. */
export function ContentTab() {
  const toast = useToast()
  const [status, setStatus] = useState<ContentStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [result, setResult] = useState<ImportResult | null>(null)
  const [filter, setFilter] = useState('')

  const load = useCallback(() => {
    setError(null)
    api<ContentStatus>('/api/admin/content').then(setStatus).catch((e) => setError((e as Error).message))
  }, [])
  useEffect(load, [load])

  const run = async (label: string, fn: () => Promise<ImportResult>) => {
    setBusy(label); setResult(null)
    try {
      const r = await fn()
      setResult(r)
      toast(`${label}: ${r.added} added, ${r.updated} updated`, 'success')
      load()
    } catch (e) {
      setResult({ kind: label, name: '', added: 0, updated: 0, problems: [(e as Error).message] })
      toast(`${label} failed`, 'error')
    } finally {
      setBusy(null)
    }
  }
  const upload = (url: string, label: string) => (file: File) => {
    const form = new FormData()
    form.append('file', file)
    void run(label, () => api<ImportResult>(url, { form }))
  }

  const toggle = async (kind: 'lessons' | 'grammar', item: AdminContentItem) => {
    try {
      await api(`/api/admin/content/${kind}/${encodeURIComponent(item.slug)}/published`, { method: 'PUT', body: { published: !item.isPublished } })
      load()
    } catch (e) { toast((e as Error).message, 'error') }
  }

  if (error) return <ErrorState message={error} onRetry={load} />
  if (!status) return <Skeleton className="h-64" />
  const match = (i: AdminContentItem) => !filter || i.title.toLowerCase().includes(filter.toLowerCase()) || i.slug.includes(filter.toLowerCase())

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Levels / courses" value={`${status.levels} / ${status.courses}`} />
        <Stat label="Lessons" value={status.lessons} sub={status.hiddenLessons ? `${status.hiddenLessons} hidden` : undefined} />
        <Stat label="Grammar topics" value={status.grammarTopics} sub={status.hiddenGrammarTopics ? `${status.hiddenGrammarTopics} hidden` : undefined} />
        <Stat label="Dictionary entries" value={status.dictionary.reduce((n, s) => n + s.entries, 0).toLocaleString()} />
      </div>

      <Card>
        <h2 className="font-semibold">Import content</h2>
        <p className="mt-1 text-sm text-slate-500">Built-in content is loaded automatically when the server starts. Uploaded packs use the same JSON format as <code>learning-content/</code> (see its README).</p>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <Action icon={RefreshCw} title="Re-import built-in content" text="Reload the lessons, grammar and dictionary that ship with this server version.">
            <Button variant="secondary" loading={busy === 'Re-import'} disabled={!!busy} onClick={() => void run('Re-import', () => api<ImportResult>('/api/admin/content/reimport', { method: 'POST' }))}>Re-import</Button>
          </Action>
          <Action icon={FileJson} title="Upload a lesson, grammar topic or word pack" text="One .json file, up to 2 MB. A lesson needs a &quot;course&quot; slug.">
            <FilePick accept=".json,application/json" disabled={!!busy} busy={busy === 'Upload'} label="Choose JSON" onPick={upload('/api/admin/content/upload', 'Upload')} />
          </Action>
          <Action icon={FileSpreadsheet} title="Import a word list (CSV)" text="Columns: word, pos, hindi, definition, example, example_hindi, synonyms, antonyms, level. Use ; between several values.">
            <FilePick accept=".csv,text/csv" disabled={!!busy} busy={busy === 'CSV import'} label="Choose CSV" onPick={upload('/api/admin/content/dictionary-csv', 'CSV import')} />
          </Action>
          <Action icon={Upload} title="Import FreeDict English–Hindi" text="The free eng-hin.tei file (GPL, ~25,000 words; see deployment docs). Replaces an earlier FreeDict import.">
            <FilePick accept=".tei,.xml" disabled={!!busy} busy={busy === 'FreeDict import'} label="Choose .tei" onPick={upload('/api/admin/content/freedict', 'FreeDict import')} />
          </Action>
        </div>
        {result && (
          <div className={cx('mt-4 rounded-xl p-3 text-sm', result.problems.length && result.added + result.updated === 0 ? 'bg-rose-50 text-rose-900 dark:bg-rose-900/20 dark:text-rose-100' : 'bg-emerald-50 text-emerald-900 dark:bg-emerald-900/20 dark:text-emerald-100')} role="status">
            <p className="font-semibold">{result.kind}{result.name && ` · ${result.name}`}: {result.added} added, {result.updated} updated</p>
            {result.problems.length > 0 && <ul className="mt-1 list-disc pl-5">{result.problems.slice(0, 20).map((p, i) => <li key={i}>{p}</li>)}</ul>}
          </div>
        )}
      </Card>

      <Card>
        <h2 className="font-semibold">Dictionary sources</h2>
        <ul className="mt-2 space-y-2 text-sm">
          {status.dictionary.map((s) => <li key={s.name}><strong>{s.name}</strong> — {s.entries.toLocaleString()} entries<span className="block text-xs text-slate-500">{s.licence}</span></li>)}
          {status.dictionary.length === 0 && <li className="text-slate-500">No dictionary entries yet.</li>}
        </ul>
      </Card>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Lessons and grammar topics</h2>
          <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter" className="max-w-xs" aria-label="Filter content" />
        </div>
        <p className="mt-1 text-sm text-slate-500">Hidden items disappear for learners; their progress is kept.</p>
        <div className="mt-3 grid gap-4 lg:grid-cols-2">
          {([['lessons', status.lessonItems], ['grammar', status.grammarItems]] as const).map(([kind, items]) => (
            <div key={kind}>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{kind === 'lessons' ? 'Lessons' : 'Grammar'}</p>
              <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto rounded-xl ring-1 ring-slate-200 dark:divide-slate-800 dark:ring-slate-700">
                {items.filter(match).map((i) => (
                  <li key={i.slug} className="flex items-center gap-2 px-3 py-2 text-sm">
                    <span className={cx('min-w-0 flex-1', !i.isPublished && 'text-slate-400 line-through')}>
                      <span className="block truncate font-medium">{i.title}</span>
                      <span className="block truncate text-xs text-slate-500">{i.group ?? 'not in a course'} · {i.slug}</span>
                    </span>
                    {i.source !== 'Bundled' && <Badge tone="amber">{i.source === 'Admin' ? 'uploaded' : i.source}</Badge>}
                    <button onClick={() => void toggle(kind, i)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                      aria-label={`${i.isPublished ? 'Hide' : 'Show'} ${i.title}`} title={i.isPublished ? 'Hide from learners' : 'Show to learners'}>
                      {i.isPublished ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Card>

      <GamesCard />

      <Card>
        <h2 className="font-semibold">Recent imports</h2>
        <ul className="mt-2 divide-y divide-slate-100 text-sm dark:divide-slate-800">
          {status.recentImports.map((i) => (
            <li key={i.id} className="py-2">
              <span className="font-medium">{i.kind}</span> · {i.name} · {i.added} added, {i.updated} updated <span className="text-xs text-slate-500">· {formatDateTime(i.importedAt)}</span>
              {i.note && <p className="text-xs text-slate-500">{i.note}</p>}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}

function Stat({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return <Card><p className="text-sm text-slate-500">{label}</p><p className="text-2xl font-bold">{value}</p>{sub && <p className="text-xs text-amber-600">{sub}</p>}</Card>
}

function Action({ icon: Icon, title, text, children }: { icon: typeof Upload; title: string; text: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 rounded-xl ring-1 ring-slate-200 p-4 dark:ring-slate-700">
      <div className="flex gap-3"><Icon className="h-5 w-5 shrink-0 text-brand-600" /><div><p className="font-medium">{title}</p><p className="text-sm text-slate-500">{text}</p></div></div>
      <div>{children}</div>
    </div>
  )
}

function FilePick({ accept, label, onPick, disabled, busy }: { accept: string; label: string; onPick: (f: File) => void; disabled: boolean; busy: boolean }) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <>
      <input ref={ref} type="file" accept={accept} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onPick(f); e.target.value = '' }} />
      <Button variant="secondary" loading={busy} disabled={disabled} onClick={() => ref.current?.click()}><Upload className="h-4 w-4" />{label}</Button>
    </>
  )
}

function GamesCard() {
  const toast = useToast()
  const [games, setGames] = useState<{ slug: string; number: number; title: string; audience: string; isActive: boolean }[] | null>(null)
  const load = useCallback(() => { api<typeof games>('/api/admin/games').then(setGames).catch(() => setGames([])) }, [])
  useEffect(load, [load])
  const toggle = async (slug: string, active: boolean) => {
    try { await api(`/api/admin/games/${slug}/active`, { method: 'PUT', body: { active } }); load() } catch (e) { toast((e as Error).message, 'error') }
  }
  return (
    <Card>
      <h2 className="font-semibold">Games</h2>
      <p className="mt-1 text-sm text-slate-500">Switched-off games disappear for learners; scores are kept.</p>
      {!games ? <Skeleton className="mt-3 h-24" /> : (
        <div className="mt-3 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
          {games.map((g) => (
            <label key={g.slug} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={g.isActive} onChange={(e) => void toggle(g.slug, e.target.checked)} />
              <span className={cx(!g.isActive && 'text-slate-400 line-through')}>{g.number <= 20 ? `${g.number}. ` : ''}{g.title}</span>
              {g.audience === 'kids' && <Badge tone="amber">kids</Badge>}
            </label>
          ))}
        </div>
      )}
    </Card>
  )
}
