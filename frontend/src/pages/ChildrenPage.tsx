import { useEffect, useState } from 'react'
import { Users } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { api, ApiError } from '../services/api'
import type { ChildReport, ChildSummary } from '../services/types'
import { Avatar } from '../components/Avatar'
import { Badge, Button, Card, EmptyState, ErrorState, Input, PageHeader, Skeleton, formatDateTime } from '../components/ui'
import { useToast } from '../context/ToastContext'
import type { JourneyOverview } from '../services/types'
import { describeKey } from '../features/practice/content'
import { DashboardView } from './DashboardPage'

/** Parent view: read-only progress of the children an admin has linked to this account. */
export function ChildrenPage() {
  const { user } = useAuth()
  const [children, setChildren] = useState<ChildSummary[] | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = () => { setError(null); api<ChildSummary[]>('/api/parent/children').then((c) => { setChildren(c); setSelected((s) => s ?? c[0]?.id ?? null) }).catch((e: ApiError) => setError(e.message)) }
  useEffect(load, [])
  const hindi = user!.profile.explanationLanguage === 'Hindi'
  const child = children?.find((c) => c.id === selected)

  return (
    <div>
      <PageHeader title="My children" subtitle="Learning reports for the children linked to your account." />
      {error ? <ErrorState message={error} onRetry={load} /> : !children ? <Skeleton className="h-64" /> : children.length === 0 ? (
        <EmptyState icon={<Users className="h-6 w-6" />} title="No linked children yet">Ask the portal administrator to link your child's account to yours.</EmptyState>
      ) : (
        <>
          <div className="mb-6 flex gap-2 overflow-x-auto pb-1">
            {children.map((c) => (
              <button key={c.id} onClick={() => setSelected(c.id)} aria-pressed={selected === c.id}
                className={`flex items-center gap-2 rounded-full py-1.5 pl-1.5 pr-4 text-sm font-medium ring-1 ${selected === c.id ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white ring-slate-200 dark:bg-slate-900 dark:ring-slate-700'}`}>
                <Avatar userId={c.id} name={c.displayName} hasAvatar={false} size={28} />{c.displayName}
              </button>
            ))}
          </div>
          {child && <ChildControls key={child.id} id={child.id} goal={child.dashboard.dailyGoalXp} onSaved={load} />}
          {child && <ChildJourney key={'j' + child.id} id={child.id} />}
          {child && <ChildReportView id={child.id} />}
          {child && <div className="mt-6"><DashboardView data={child.dashboard} hindi={hindi} readOnly /></div>}
        </>
      )}
    </div>
  )
}

/** Kids Zone & games report: stars, missions, time spent, themes, stories, achievements (spec §20). */
function ChildReportView({ id }: { id: string }) {
  const [r, setR] = useState<ChildReport | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { setR(null); api<ChildReport>(`/api/parent/children/${id}/report`).then(setR).catch((e: ApiError) => setError(e.message)) }, [id])
  if (error) return <ErrorState message={error} />
  if (!r) return <Skeleton className="h-48" />
  const max = Math.max(1, ...r.starsLast7Days)
  const days = r.starsLast7Days.map((_, i) => new Date(Date.now() - (6 - i) * 86400000).toLocaleDateString(undefined, { weekday: 'short' }))
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card>
        <p className="text-sm text-slate-500">Stars in the Kids Zone</p>
        <p className="text-3xl font-bold">⭐ {r.totalStars}</p>
        <div className="mt-3 flex h-20 items-end gap-1" aria-label="Stars per day, last 7 days">
          {r.starsLast7Days.map((n, i) => (
            <div key={i} className="flex flex-1 flex-col items-center justify-end" title={`${days[i]}: ${n} stars`}>
              <div className="w-full rounded-t bg-amber-400" style={{ height: `${Math.max(n ? 6 : 2, (n / max) * 60)}px` }} />
              <span className="mt-1 text-[10px] text-slate-500">{days[i]}</span>
            </div>
          ))}
        </div>
      </Card>
      <Card>
        <p className="text-sm text-slate-500">Last 7 days</p>
        <ul className="mt-2 space-y-1 text-sm">
          <li><strong>{r.minutesLast7Days}</strong> minutes of games and quizzes</li>
          <li><strong>{r.quizzesLast7Days}</strong> quizzes</li>
          <li><strong>{r.missionDaysLast14}</strong> of the last 14 days with all daily missions done</li>
          <li><strong>{r.lessonsCompleted}</strong> lessons completed in total</li>
        </ul>
        {r.achievements.length > 0 && <p className="mt-3 text-2xl" title={r.achievements.map((a) => a.title).join(', ')}>{r.achievements.map((a) => a.emoji).join(' ')}</p>}
      </Card>
      <Card>
        <p className="text-sm text-slate-500">Learned</p>
        <p className="mt-1 text-sm"><strong>Picture themes:</strong> {r.learnedThemes.length ? r.learnedThemes.join(', ') : '—'}</p>
        <p className="mt-1 text-sm"><strong>Stories:</strong> {r.finishedStories.length ? r.finishedStories.join(', ') : '—'}</p>
      </Card>
      <Card className="lg:col-span-2">
        <p className="font-semibold">Games played</p>
        {r.games.length === 0 ? <p className="mt-2 text-sm text-slate-500">No games yet.</p> : (
          <ul className="mt-2 divide-y divide-slate-100 text-sm dark:divide-slate-800">
            {r.games.map((g) => <li key={g.game} className="flex justify-between py-1.5"><span>{g.title}</span><span className="text-slate-500">{g.plays}× · best {'★'.repeat(g.bestStars)}{'☆'.repeat(3 - g.bestStars)} · {formatDateTime(g.lastPlayed)}</span></li>)}
          </ul>
        )}
      </Card>
      <Card>
        <p className="font-semibold">Recent activity</p>
        <ul className="mt-2 space-y-1 text-sm">{r.recent.slice(0, 8).map((a) => <li key={a.id} className="truncate">{describeKey(a.reference ?? a.activityType)} <span className="text-xs text-slate-500">+{a.xpEarned} XP</span></li>)}</ul>
      </Card>
    </div>
  )
}

/** Parent controls: the child's daily goal (XP). */
function ChildControls({ id, goal, onSaved }: { id: string; goal: number; onSaved: () => void }) {
  const toast = useToast()
  const [value, setValue] = useState(goal)
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    try { await api(`/api/parent/children/${id}/goal`, { method: 'PUT', body: { dailyGoalXp: value } }); toast('Daily goal saved', 'success'); onSaved() }
    catch (e) { toast((e as Error).message, 'error') } finally { setBusy(false) }
  }
  return (
    <Card className="mb-4 flex flex-wrap items-end gap-3">
      <label className="text-sm"><span className="block font-medium">Daily goal (XP)</span>
        <Input type="number" min={10} max={200} step={5} value={value} onChange={(e) => setValue(Number(e.target.value))} className="mt-1 w-32" /></label>
      <Button loading={busy} onClick={() => void save()}>Save goal</Button>
      <p className="basis-full text-xs text-slate-500">About 10 XP is one short session. The child's private diary and mistakes are never shown here.</p>
    </Card>
  )
}

/** The child's learning journey: completed sessions and test scores. */
function ChildJourney({ id }: { id: string }) {
  const [o, setO] = useState<JourneyOverview | null>(null)
  useEffect(() => { api<JourneyOverview>(`/api/parent/children/${id}/journey`).then(setO).catch(() => setO(null)) }, [id])
  if (!o) return null
  const done = o.levels.flatMap((l) => l.chapters.flatMap((c) => c.sessions)).filter((s) => s.status === 'completed')
  return (
    <Card className="mb-4">
      <h2 className="font-semibold">Learning journey</h2>
      <p className="text-sm text-slate-600 dark:text-slate-300">{o.completed} of {o.totalAll} sessions completed{o.current ? ` · now on session ${o.current.number}: ${o.current.title}` : ''}</p>
      {done.length > 0 && <ul className="mt-2 flex flex-wrap gap-1.5">{done.slice(-12).map((s) => <li key={s.id}><Badge tone="green">{s.number}. {s.title} · {s.bestScore}%</Badge></li>)}</ul>}
      {o.recentScores.length > 0 && <p className="mt-2 text-xs text-slate-500">Latest test: session {o.recentScores[0].number}, {o.recentScores[0].percent}% ({o.recentScores[0].passed ? 'passed' : 'not passed yet'})</p>}
    </Card>
  )
}
