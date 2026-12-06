import { useCallback, useEffect, useRef, useState } from 'react'
import { Download, Eye, EyeOff, FileDown, Search, Upload } from 'lucide-react'
import { api, apiBlobUrl } from '../services/api'
import { useToast } from '../context/ToastContext'
import type { AdminQuestion, ImportResult, QuestionType } from '../services/types'
import { Badge, Button, Card, ErrorState, Input, Select, Skeleton, cx } from '../components/ui'

const TYPES: QuestionType[] = ['Mcq', 'TrueFalse', 'FillBlank', 'Match', 'Rearrange', 'Correction', 'FindMistake', 'TranslateHiEn', 'TranslateEnHi', 'QuestionAnswer', 'Dictation', 'Writing', 'Speaking']
interface Page { items: AdminQuestion[]; total: number; page: number; pageSize: number }

/** Admin: the question bank — browse, hide/show, import (CSV/Excel), export. */
export function QuestionsTab() {
  const toast = useToast()
  const [q, setQ] = useState('')
  const [type, setType] = useState('')
  const [source, setSource] = useState('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<Page | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ImportResult | null>(null)
  const file = useRef<HTMLInputElement>(null)

  const load = useCallback(() => {
    const params = new URLSearchParams({ page: String(page), pageSize: '50' })
    if (q.trim()) params.set('q', q.trim())
    if (type) params.set('type', type)
    if (source) params.set('source', source)
    setError(null)
    api<Page>(`/api/admin/questions?${params}`).then(setData).catch((e) => setError((e as Error).message))
  }, [q, type, source, page])
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t) }, [load])

  const download = async (path: string, name: string) => {
    const url = await apiBlobUrl(path)
    if (!url) { toast('Download failed', 'error'); return }
    const a = document.createElement('a')
    a.href = url; a.download = name; a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const importFile = async (f: File) => {
    const form = new FormData()
    form.append('file', f)
    setBusy(true); setResult(null)
    try {
      const r = await api<ImportResult>('/api/admin/questions/import', { form })
      setResult(r)
      toast(`${r.added} added, ${r.updated} updated`, 'success')
      load()
    } catch (e) {
      setResult({ kind: 'questions', name: f.name, added: 0, updated: 0, problems: (e as Error).message.split(' • ') })
    } finally { setBusy(false) }
  }

  const toggle = async (x: AdminQuestion) => {
    try { await api(`/api/admin/questions/${encodeURIComponent(x.key)}/active`, { method: 'PUT', body: { active: !x.isActive } }); load() }
    catch (e) { toast((e as Error).message, 'error') }
  }

  return (
    <div className="space-y-5">
      <Card>
        <h2 className="font-semibold">Import questions</h2>
        <p className="mt-1 text-sm text-slate-500">CSV or Excel (.xlsx), up to 5 MB, one question per row. Download the template for the columns and an example of every question type. A file is imported only if every row is valid.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <input ref={file} type="file" accept=".csv,.xlsx" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = '' }} />
          <Button loading={busy} onClick={() => file.current?.click()}><Upload className="h-4 w-4" />Import CSV / Excel</Button>
          <Button variant="secondary" onClick={() => void download('/api/admin/questions/template', 'question-template.csv')}><FileDown className="h-4 w-4" />Template</Button>
          <Button variant="secondary" onClick={() => void download('/api/admin/questions/export', 'questions-uploaded.csv')}><Download className="h-4 w-4" />Export uploaded</Button>
          <Button variant="ghost" onClick={() => void download('/api/admin/questions/export?all=true', 'questions-all.csv')}><Download className="h-4 w-4" />Export all</Button>
        </div>
        {result && (
          <div className={cx('mt-3 rounded-xl p-3 text-sm', result.problems.length ? 'bg-rose-50 text-rose-900 dark:bg-rose-900/20 dark:text-rose-100' : 'bg-emerald-50 text-emerald-900 dark:bg-emerald-900/20 dark:text-emerald-100')} role="status">
            <p className="font-semibold">{result.name}: {result.added} added, {result.updated} updated</p>
            {result.problems.length > 0 && <ul className="mt-1 max-h-48 list-disc overflow-y-auto pl-5">{result.problems.map((p, i) => <li key={i}>{p}</li>)}</ul>}
          </div>
        )}
      </Card>

      <Card className="p-0">
        <div className="flex flex-wrap gap-2 border-b border-slate-100 p-4 dark:border-slate-800">
          <div className="relative min-w-48 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input className="pl-9" value={q} onChange={(e) => { setQ(e.target.value); setPage(1) }} placeholder="Search key or text" aria-label="Search questions" />
          </div>
          <Select value={type} onChange={(e) => { setType(e.target.value); setPage(1) }} aria-label="Type" className="w-auto"><option value="">All types</option>{TYPES.map((t) => <option key={t}>{t}</option>)}</Select>
          <Select value={source} onChange={(e) => { setSource(e.target.value); setPage(1) }} aria-label="Source" className="w-auto"><option value="">All sources</option><option value="built-in">Built-in</option><option value="uploaded">Uploaded</option></Select>
        </div>
        {error && <div className="p-4"><ErrorState message={error} onRetry={load} /></div>}
        {!data && !error && <div className="p-4"><Skeleton className="h-48" /></div>}
        {data && (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="text-xs uppercase text-slate-500"><tr><th className="px-4 py-2">Question</th><th className="px-2">Type</th><th className="px-2">Topic</th><th className="px-2">Level</th><th className="px-2">Answered</th><th className="px-2" /></tr></thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.items.map((x) => (
                    <tr key={x.key} className={cx(!x.isActive && 'text-slate-400')}>
                      <td className="max-w-md px-4 py-2"><span className="block truncate">{x.prompt}</span><span className="text-xs text-slate-500">{x.key}{x.source !== 'Bundled' && <Badge tone="amber">uploaded</Badge>}</span></td>
                      <td className="px-2">{x.type}</td>
                      <td className="max-w-40 truncate px-2">{x.topic}</td>
                      <td className="px-2">{x.level}</td>
                      <td className="px-2 tabular-nums">{x.answered ? `${x.answered} · ${x.percent}%` : '—'}</td>
                      <td className="px-2 text-right">
                        <button onClick={() => void toggle(x)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" title={x.isActive ? 'Hide from quizzes' : 'Use in quizzes'} aria-label={`${x.isActive ? 'Hide' : 'Show'} ${x.key}`}>
                          {x.isActive ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between p-4 text-sm">
              <span className="text-slate-500">{data.total.toLocaleString()} questions</span>
              <span className="flex gap-2">
                <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
                <Button size="sm" variant="secondary" disabled={page * data.pageSize >= data.total} onClick={() => setPage(page + 1)}>Next</Button>
              </span>
            </div>
          </>
        )}
      </Card>
    </div>
  )
}
