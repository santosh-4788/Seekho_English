import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Plus, RefreshCw, Trash2 } from 'lucide-react'
import { api } from '../services/api'
import { useToast } from '../context/ToastContext'
import type { NewsFeed } from '../services/types'
import { Badge, Button, Card, ErrorState, Field, Input, Select, Skeleton, formatDateTime } from '../components/ui'

const CATEGORIES = ['india', 'world', 'business', 'stock-market', 'technology', 'science', 'sports', 'education', 'environment', 'general-knowledge']

/** Admin: choose the free RSS feeds used for News. Check each publisher's terms before enabling a feed. */
export function NewsTab() {
  const toast = useToast()
  const [feeds, setFeeds] = useState<NewsFeed[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({ url: '', sourceName: '', category: 'india', note: '' })
  const load = useCallback(() => { api<NewsFeed[]>('/api/admin/news/feeds').then(setFeeds).catch((e) => setError((e as Error).message)) }, [])
  useEffect(load, [load])

  const save = async (f: NewsFeed, isEnabled: boolean) => {
    try { await api(`/api/admin/news/feeds/${f.id}`, { method: 'PUT', body: { url: f.url, sourceName: f.sourceName, category: f.category, isEnabled, note: f.note } }); load() }
    catch (e) { toast((e as Error).message, 'error') }
  }
  const remove = async (id: number) => { try { await api(`/api/admin/news/feeds/${id}`, { method: 'DELETE' }); load() } catch (e) { toast((e as Error).message, 'error') } }
  const add = async (e: FormEvent) => {
    e.preventDefault()
    try { await api('/api/admin/news/feeds', { body: { ...form, isEnabled: false, note: form.note || null } }); setForm({ url: '', sourceName: '', category: 'india', note: '' }); load(); toast('Feed added (switched off until you enable it)', 'success') }
    catch (err) { toast((err as Error).message, 'error') }
  }
  const refresh = async () => {
    setBusy(true)
    try {
      const r = await api<{ feeds: number; added: number; explained: number; errors: string[] }>('/api/admin/news/refresh', { method: 'POST' })
      toast(`${r.added} new headlines from ${r.feeds} feeds${r.explained ? `, ${r.explained} explained by AI` : ''}${r.errors.length ? ` — ${r.errors.length} feed(s) failed` : ''}`, r.errors.length ? 'info' : 'success')
      load()
    } catch (e) { toast((e as Error).message, 'error') }
    finally { setBusy(false) }
  }

  if (error) return <ErrorState message={error} onRetry={load} />
  if (!feeds) return <Skeleton className="h-48" />
  return (
    <div className="space-y-5">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold">News feeds</h2>
            <p className="text-sm text-slate-500">Free RSS/Atom feeds. Only headlines, short excerpts, dates and links are stored; feeds refresh every few hours. <strong>Check each publisher's terms before enabling a feed.</strong></p>
          </div>
          <Button variant="secondary" loading={busy} onClick={() => void refresh()}><RefreshCw className="h-4 w-4" />Refresh now</Button>
        </div>
        <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
          {feeds.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" checked={f.isEnabled} onChange={(e) => void save(f, e.target.checked)} aria-label={`Enable ${f.sourceName}`} /></label>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{f.sourceName} <Badge>{f.category}</Badge> {f.articles > 0 && <span className="text-xs text-slate-500">{f.articles} headlines</span>}</p>
                <p className="truncate text-xs text-slate-500">{f.url}</p>
                {f.note && <p className="text-xs text-slate-500">{f.note}</p>}
                {f.lastError ? <p className="text-xs text-rose-600">Last error: {f.lastError}</p> : f.lastFetchedAt && <p className="text-xs text-slate-500">Fetched {formatDateTime(f.lastFetchedAt)}</p>}
              </div>
              <button onClick={() => void remove(f.id)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label={`Delete ${f.sourceName}`}><Trash2 className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
      </Card>
      <Card>
        <h2 className="font-semibold">Add a feed</h2>
        <form className="mt-3 grid gap-3 sm:grid-cols-2" onSubmit={(e) => void add(e)}>
          <Field label="Feed URL"><Input type="url" required value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://…/rss.xml" /></Field>
          <Field label="Source name"><Input required maxLength={100} value={form.sourceName} onChange={(e) => setForm({ ...form, sourceName: e.target.value })} /></Field>
          <Field label="Category"><Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select></Field>
          <Field label="Note (optional)"><Input maxLength={500} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="e.g. terms checked on…" /></Field>
          <div className="sm:col-span-2"><Button type="submit"><Plus className="h-4 w-4" />Add feed</Button></div>
        </form>
      </Card>
    </div>
  )
}
