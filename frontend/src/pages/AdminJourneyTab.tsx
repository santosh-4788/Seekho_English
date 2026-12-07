import { useCallback, useEffect, useState } from 'react'
import { Download, FileJson, RotateCcw, Save } from 'lucide-react'
import { api } from '../services/api'
import { useToast } from '../context/ToastContext'
import type { JourneySettings, JourneyUserProgress } from '../services/types'
import { Badge, Button, Card, ErrorState, Field, Input, Modal, Skeleton, Textarea, formatDateTime } from '../components/ui'

interface LevelInfo { level: number; title: string; sessions: number; ready: number; source: 'bundled' | 'device' }

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url; a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
const csvCell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`

/** Admin: My Learning Journey — pass mark and unlocking rules, every learner's progress, and the session content. */
export function JourneyTab() {
  const toast = useToast()
  const [settings, setSettings] = useState<JourneySettings | null>(null)
  const [progress, setProgress] = useState<JourneyUserProgress[] | null>(null)
  const [levels, setLevels] = useState<LevelInfo[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState<{ level: number; text: string; problems: string[] } | null>(null)

  const load = useCallback(() => {
    setError(null)
    Promise.all([
      api<JourneySettings>('/api/admin/journey/settings'), api<JourneyUserProgress[]>('/api/admin/journey/progress'), api<LevelInfo[]>('/api/admin/journey/content'),
    ]).then(([s, p, l]) => { setSettings(s); setProgress(p); setLevels(l) }).catch((e) => setError((e as Error).message))
  }, [])
  useEffect(load, [load])

  const saveSettings = async () => {
    if (!settings) return
    setBusy(true)
    try { await api('/api/admin/journey/settings', { method: 'PUT', body: settings }); toast('Journey settings saved', 'success'); load() }
    catch (e) { toast((e as Error).message, 'error') } finally { setBusy(false) }
  }
  const openEditor = async (level: number) => {
    try { const doc = await api<unknown>(`/api/admin/journey/content/${level}`); setEditing({ level, text: JSON.stringify(doc, null, 2), problems: [] }) }
    catch (e) { toast((e as Error).message, 'error') }
  }
  const saveLevel = async () => {
    if (!editing) return
    let doc: unknown
    try { doc = JSON.parse(editing.text) } catch (e) { setEditing({ ...editing, problems: [`This is not valid JSON: ${(e as Error).message}`] }); return }
    setBusy(true)
    try { await api(`/api/admin/journey/content/${editing.level}`, { method: 'PUT', body: doc }); toast(`Level ${editing.level} saved on this device`, 'success'); setEditing(null); load() }
    catch (e) { setEditing({ ...editing, problems: (e as Error).message.split(' • ') }) }
    finally { setBusy(false) }
  }
  const resetLevel = async (level: number) => {
    if (!window.confirm(`Remove this device's edits to level ${level} and go back to the published content?`)) return
    try { await api(`/api/admin/journey/content/${level}`, { method: 'DELETE' }); toast('Back to the published content', 'success'); load() } catch (e) { toast((e as Error).message, 'error') }
  }
  const exportProgress = () => {
    if (!progress) return
    const rows = [['Learner', 'Role', 'Sessions completed', 'Current session', 'Average best score %', 'Test attempts', 'Last activity'],
      ...progress.map((p) => [p.displayName, p.role, p.completed, p.current ? `${p.current.number}. ${p.current.title}` : '', p.averageBest ?? '', p.attempts, p.lastAt ?? ''])]
    download(`journey-progress-${new Date().toISOString().slice(0, 10)}.csv`, rows.map((r) => r.map(csvCell).join(',')).join('\r\n'), 'text/csv')
  }

  if (error) return <ErrorState message={error} onRetry={load} />
  if (!settings || !progress || !levels) return <div className="space-y-3"><Skeleton className="h-32" /><Skeleton className="h-48" /></div>

  return (
    <div className="space-y-5">
      <Card>
        <h2 className="text-lg font-semibold">Rules</h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-3">
          <Field label="Pass mark (%)" hint="Score needed in a session test to finish it (40–100).">
            <Input type="number" min={40} max={100} value={settings.passMark} onChange={(e) => setSettings({ ...settings, passMark: Number(e.target.value) })} />
          </Field>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={settings.requirePractice} onChange={(e) => setSettings({ ...settings, requirePractice: e.target.checked })} />
            <span><b>Practice required</b><span className="block text-slate-500">Learners must try every practice exercise before the test.</span></span></label>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={settings.unlockAll} onChange={(e) => setSettings({ ...settings, unlockAll: e.target.checked })} />
            <span><b>Open every session</b><span className="block text-slate-500">No locking: learners may pick any ready session (the next one is still highlighted).</span></span></label>
        </div>
        <Button className="mt-4" loading={busy} onClick={() => void saveSettings()}><Save className="h-4 w-4" />Save rules</Button>
      </Card>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Learners' progress</h2>
          <Button variant="secondary" size="sm" onClick={exportProgress}><Download className="h-4 w-4" />Export CSV</Button>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead><tr className="border-b border-slate-200 dark:border-slate-700"><th className="py-2 pr-3">Learner</th><th className="py-2 pr-3">Completed</th><th className="py-2 pr-3">Current session</th><th className="py-2 pr-3">Avg best</th><th className="py-2 pr-3">Attempts</th><th className="py-2">Last activity</th></tr></thead>
            <tbody>{progress.map((p) => (
              <tr key={p.userId} className="border-b border-slate-100 last:border-0 dark:border-slate-800">
                <td className="py-2 pr-3">{p.displayName} <Badge>{p.role}</Badge></td><td className="py-2 pr-3">{p.completed}</td>
                <td className="py-2 pr-3">{p.current ? `${p.current.number}. ${p.current.title}` : '—'}</td><td className="py-2 pr-3">{p.averageBest !== null ? `${p.averageBest}%` : '—'}</td>
                <td className="py-2 pr-3">{p.attempts}</td><td className="py-2">{p.lastAt ? formatDateTime(p.lastAt) : '—'}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </Card>

      <Card>
        <h2 className="text-lg font-semibold">Session content</h2>
        <p className="mt-1 text-sm text-slate-500">Edit a level's chapters and sessions (titles, explanations, Hindi, examples, exercises and tests). Saved edits apply on this device straight away. To publish them for every device, download the file and add it to <code>learning-content/journey/</code> in the GitHub repository.</p>
        <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
          {levels.map((l) => (
            <li key={l.level} className="flex flex-wrap items-center gap-2 py-2.5">
              <span className="min-w-0 flex-1 basis-48"><b>Level {l.level}</b> · {l.title}<span className="block text-xs text-slate-500">{l.ready} of {l.sessions} sessions written</span></span>
              {l.source === 'device' && <Badge tone="amber">Edited on this device</Badge>}
              <Button size="sm" variant="secondary" onClick={() => void openEditor(l.level)}><FileJson className="h-4 w-4" />Edit</Button>
              {l.source === 'device' && <Button size="sm" variant="ghost" onClick={() => void resetLevel(l.level)}><RotateCcw className="h-4 w-4" />Reset</Button>}
            </li>
          ))}
        </ul>
      </Card>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={`Edit level ${editing?.level ?? ''}`} wide>
        {editing && (
          <div className="space-y-3">
            <p className="text-sm text-slate-500">The format is described in <code>learning-content/journey/README.md</code>. Sessions with only an id and title stay "Coming soon"; add a <code>test</code> and the teaching parts to make one ready. Never change a published session's id.</p>
            <Textarea aria-label="Level content (JSON)" value={editing.text} onChange={(e) => setEditing({ ...editing, text: e.target.value, problems: [] })} className="min-h-[50vh] font-mono text-xs" spellCheck={false} />
            {editing.problems.length > 0 && (
              <ul className="max-h-40 list-disc overflow-y-auto rounded-lg bg-rose-50 p-3 pl-7 text-sm text-rose-800 dark:bg-rose-900/20 dark:text-rose-200" role="alert">{editing.problems.map((p, i) => <li key={i}>{p}</li>)}</ul>
            )}
            <div className="flex flex-wrap gap-2">
              <Button loading={busy} onClick={() => void saveLevel()}><Save className="h-4 w-4" />Check and save</Button>
              <Button variant="secondary" onClick={() => download(`level-${editing.level}.json`, editing.text + '\n', 'application/json')}><Download className="h-4 w-4" />Download file</Button>
              <Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
