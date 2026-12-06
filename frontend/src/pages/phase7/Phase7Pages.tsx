import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Award, CalendarDays, Check, ChevronRight, CircleCheck, Flag, Lock, Medal, Printer, Target, Trophy } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { api, ApiError } from '../../services/api'
import { useSpeechCapabilities } from '../../features/speech/speech'
import { wordCount } from '../../features/quiz/grading'
import {
  LEVEL_LABEL, LEVELS, levelShort, type AdminUserStats, type Certificate, type CefrLevel, type FluencyResult, type FluencySection, type FluencyTest,
  type Gamification, type Leaderboard, type PeriodChallenge, type Program, type Report, type SpeechCapabilities,
} from '../../services/types'
import { Badge, Button, Card, EmptyState, ErrorState, Modal, PageHeader, Select, Skeleton, Textarea, cx, formatDate, formatDateTime } from '../../components/ui'
import { BackLink, HindiToggle, ListenButton, useHindi } from '../practice/parts'
import { PassageCard, QuestionView } from '../quiz/QuizRunner'
import { SpeechInput, type SpokenAnswer } from '../speak/SpeechInput'

const SKILL_LABEL: Record<string, [string, string]> = {
  grammar: ['Grammar', 'व्याकरण'], vocabulary: ['Vocabulary', 'शब्दावली'], reading: ['Reading', 'पढ़ना'],
  listening: ['Listening', 'सुनना'], writing: ['Writing', 'लिखना'], speaking: ['Speaking', 'बोलना'],
}
const skillName = (s: string) => SKILL_LABEL[s]?.[0] ?? s

/** Loads a JSON endpoint; `reload` re-fetches. Used for pages that must be online (personal data, not cached). */
function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!path) return
    let live = true
    setError(null)
    api<T>(path).then((d) => { if (live) setData(d) }).catch((e: ApiError) => { if (live) setError(e.message) })
    return () => { live = false }
  }, [path, tick])
  return { data, error, reload: () => setTick((t) => t + 1) }
}

function Meter({ value, tone = 'brand' }: { value: number; tone?: 'brand' | 'green' | 'amber' }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" role="presentation">
      <div className={cx('h-full rounded-full', tone === 'green' ? 'bg-emerald-500' : tone === 'amber' ? 'bg-amber-500' : 'bg-brand-600')} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  )
}

// =====================================================================================================
// Fluency assessment (§17)
// =====================================================================================================

type Responses = Record<string, { response: string; mode?: 'voice' | 'text'; durationMs?: number }>

export function AssessmentPage() {
  const { user } = useAuth()
  const toast = useToast()
  const hindi = useHindi()
  const history = useApi<FluencyResult[]>('/api/assessment/fluency/history')
  const [level, setLevel] = useState<CefrLevel>(user!.profile.currentLevel)
  const [test, setTest] = useState<FluencyTest | null>(null)
  const [result, setResult] = useState<FluencyResult | null>(null)
  const [busy, setBusy] = useState(false)

  const start = async () => {
    setBusy(true)
    try { setResult(null); setTest(await api<FluencyTest>(`/api/assessment/fluency/start?level=${level}`)) }
    catch (e) { toast((e as Error).message, 'error') }
    finally { setBusy(false) }
  }

  if (test) return <FluencyRunner test={test} hindi={hindi.show} onCancel={() => setTest(null)} onDone={(r) => { setTest(null); setResult(r); history.reload() }} />
  if (result) return <FluencyResultView r={result} hindi={hindi.show} onBack={() => setResult(null)} />

  return (
    <div>
      <PageHeader title="Fluency check" subtitle={<>A 20–30 minute check of grammar, vocabulary, reading, listening, writing and speaking.{hindi.show && <span className="block" lang="hi">व्याकरण, शब्दावली, पढ़ना, सुनना, लिखना और बोलना — छह कौशलों की जाँच।</span>}</>} actions={<HindiToggle {...hindi} />} />
      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <Card>
          <h2 className="font-semibold">Start a new check</h2>
          <ul className="mt-3 space-y-1.5 text-sm text-slate-600 dark:text-slate-300">
            <li>• 8 grammar and 8 vocabulary questions, one reading passage and one listening exercise</li>
            <li>• One short writing task and one speaking task — speak your answer to get a speaking score</li>
            <li>• Grammar, vocabulary, reading and listening are marked automatically. Writing and speaking are measured by the grammar checker and length.</li>
          </ul>
          <div className="mt-4 flex flex-wrap items-end gap-3">
            <label className="text-sm">
              <span className="mb-1 block font-medium">Questions at level</span>
              <Select value={level} onChange={(e) => setLevel(e.target.value as CefrLevel)} className="w-auto">{LEVELS.map((l) => <option key={l} value={l}>{LEVEL_LABEL[l]}</option>)}</Select>
            </label>
            <Button loading={busy} onClick={() => void start()}>Begin</Button>
          </div>
          <p className="mt-4 rounded-xl bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-900/30 dark:text-amber-100">This is a practice estimate made by this app. It is not an official CEFR test or certificate.</p>
        </Card>
        <Card>
          <h2 className="font-semibold">Your past results</h2>
          {history.error && <ErrorState message={history.error} onRetry={history.reload} />}
          {!history.data && !history.error && <Skeleton className="mt-3 h-24" />}
          {history.data?.length === 0 && <p className="mt-3 text-sm text-slate-500">No checks yet. Take one every few weeks to see your progress.</p>}
          <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {history.data?.map((h) => (
              <li key={h.id}>
                <button onClick={() => setResult(h)} className="flex w-full items-center justify-between gap-2 py-2.5 text-left text-sm">
                  <span><span className="font-medium">{h.overall}%</span> · estimated {levelShort(h.estimatedLevel)}<span className="block text-xs text-slate-500">{formatDateTime(h.takenAt)} · questions at {levelShort(h.assessedAt)}</span></span>
                  <ChevronRight className="h-4 w-4 text-slate-400" />
                </button>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  )
}

function FluencyRunner({ test, hindi, onCancel, onDone }: { test: FluencyTest; hindi: boolean; onCancel: () => void; onDone: (r: FluencyResult) => void }) {
  const toast = useToast()
  const { caps } = useSpeechCapabilities()
  const [step, setStep] = useState(0)
  const [responses, setResponses] = useState<Responses>({})
  const [busy, setBusy] = useState(false)
  const [confirmQuit, setConfirmQuit] = useState(false)
  const section = test.sections[step]
  const last = step === test.sections.length - 1
  const set = (key: string, v: Responses[string]) => setResponses((r) => ({ ...r, [key]: v }))
  const unanswered = section.questions.filter((q) => !responses[q.key]?.response?.trim()).length

  const submit = async () => {
    setBusy(true)
    try {
      const answers = Object.entries(responses).filter(([, v]) => v.response.trim())
        .map(([questionKey, v]) => ({ questionKey, response: v.response, mode: v.mode ?? null, durationMs: v.durationMs ?? null }))
      onDone(await api<FluencyResult>('/api/assessment/fluency', { body: { level: test.level, answers } }))
    } catch (e) { toast((e as Error).message, 'error') }
    finally { setBusy(false) }
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Part {step + 1} of {test.sections.length} · {levelShort(test.level)}</p>
          <h1 className="text-xl font-bold">{section.title}</h1>
        </div>
        <Button variant="ghost" onClick={() => setConfirmQuit(true)}>Quit</Button>
      </div>
      <div className="mb-5 flex gap-1" aria-hidden>{test.sections.map((s, i) => <div key={s.skill} className={cx('h-1.5 flex-1 rounded-full', i <= step ? 'bg-brand-600' : 'bg-slate-200 dark:bg-slate-800')} />)}</div>
      <SectionBody section={section} hindi={hindi} responses={responses} onChange={set} caps={caps} />
      <div className="mt-6 flex items-center justify-between gap-3">
        <Button variant="secondary" disabled={step === 0} onClick={() => setStep(step - 1)}>Back</Button>
        <span className="text-xs text-slate-500">{unanswered > 0 ? `${unanswered} unanswered in this part` : 'All answered'}</span>
        {last ? <Button loading={busy} onClick={() => void submit()}><Flag className="h-4 w-4" />Finish and see results</Button>
          : <Button onClick={() => { setStep(step + 1); window.scrollTo(0, 0) }}>Next part<ChevronRight className="h-4 w-4" /></Button>}
      </div>
      <Modal open={confirmQuit} onClose={() => setConfirmQuit(false)} title="Quit the fluency check?">
        <p className="text-sm">Your answers in this check will not be saved.</p>
        <div className="mt-4 flex justify-end gap-2"><Button variant="secondary" onClick={() => setConfirmQuit(false)}>Keep going</Button><Button variant="danger" onClick={onCancel}>Quit</Button></div>
      </Modal>
    </div>
  )
}

function SectionBody({ section, hindi, responses, onChange, caps }: {
  section: FluencySection; hindi: boolean; responses: Responses; onChange: (k: string, v: Responses[string]) => void; caps: SpeechCapabilities | null
}) {
  const [transcript, setTranscript] = useState(false)
  if (section.skill === 'writing' || section.skill === 'speaking') {
    return (
      <div className="space-y-4">
        {section.questions.map((q) => {
          const r = responses[q.key]
          return (
            <Card key={q.key}>
              <p className="text-lg font-medium">{q.prompt}</p>
              {hindi && q.promptHindi && <p className="text-sm text-slate-500" lang="hi">{q.promptHindi}</p>}
              {q.checklist.length > 0 && <ul className="mt-2 list-inside list-disc text-sm text-slate-600 dark:text-slate-300">{q.checklist.map((c) => <li key={c}>{c}</li>)}</ul>}
              {section.skill === 'writing' ? (
                <>
                  <Textarea className="mt-3 min-h-40" value={r?.response ?? ''} maxLength={4000} aria-label="Your answer" placeholder="Write your answer…" onChange={(e) => onChange(q.key, { response: e.target.value, mode: 'text' })} />
                  <p className="mt-1 text-xs text-slate-500">{wordCount(r?.response ?? '')} words{q.minWords ? ` · aim for at least ${q.minWords}` : ''}</p>
                </>
              ) : (
                <div className="mt-3">
                  {r?.response && (
                    <div className="mb-3 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
                      <p className="text-xs font-semibold text-slate-500">{r.mode === 'voice' ? 'Your spoken answer (recognised text)' : 'Your typed answer — typed answers are not given a speaking score'}</p>
                      <p className="mt-1">{r.response}</p>
                    </div>
                  )}
                  <SpeechInput caps={caps} submitLabel={r?.response ? 'Replace answer' : 'Use this answer'}
                    onSubmit={(a: SpokenAnswer) => onChange(q.key, { response: a.text, mode: a.mode, durationMs: a.durationMs })} />
                </div>
              )}
            </Card>
          )
        })}
      </div>
    )
  }
  return (
    <div className="space-y-4">
      {section.passage && <PassageCard p={section.passage} hindi={hindi} />}
      {section.listening && (
        <Card>
          <p className="font-semibold">{section.listening.title}</p>
          <p className="text-sm text-slate-500">Listen to the conversation (you can play it more than once), then answer the questions.</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <ListenButton text={section.listening.lines.map((l) => l.text).join(' ')} label="Play the conversation" />
            <Button variant="ghost" size="sm" onClick={() => setTranscript(!transcript)}>{transcript ? 'Hide' : 'Show'} the words</Button>
          </div>
          {transcript && <ul className="mt-3 space-y-1 text-sm">{section.listening.lines.map((l, i) => <li key={i}><span className="font-semibold">{l.speaker}:</span> {l.text}</li>)}</ul>}
        </Card>
      )}
      {section.questions.map((q, i) => (
        <Card key={q.key}>
          <p className="mb-1 text-xs font-semibold text-slate-500">Question {i + 1}</p>
          <QuestionView q={q} value={responses[q.key]?.response ?? ''} onChange={(v) => onChange(q.key, { response: v })} locked={false} hindi={hindi} />
        </Card>
      ))}
    </div>
  )
}

function FluencyResultView({ r, hindi, onBack }: { r: FluencyResult; hindi: boolean; onBack: () => void }) {
  return (
    <div>
      <button onClick={onBack} className="mb-3 text-sm font-medium text-brand-600">← Fluency check</button>
      <PageHeader title="Your fluency estimate" subtitle={`${formatDateTime(r.takenAt)} · questions at ${LEVEL_LABEL[r.assessedAt]}`} />
      <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
        <Card className="text-center">
          <p className="text-sm text-slate-500">Overall</p>
          <p className="text-5xl font-bold text-brand-600">{r.overall}%</p>
          <p className="mt-2 text-sm">Estimated level</p>
          <p className="text-2xl font-semibold">{LEVEL_LABEL[r.estimatedLevel]}</p>
          {r.previous && (
            <p className="mt-3 text-sm text-slate-500">
              Last time ({formatDate(r.previous.takenAt)}): {r.previous.overall}% —{' '}
              <span className={cx('font-semibold', r.overall >= r.previous.overall ? 'text-emerald-600' : 'text-amber-600')}>{r.overall >= r.previous.overall ? '+' : ''}{r.overall - r.previous.overall} points</span>
            </p>
          )}
        </Card>
        <Card>
          <h2 className="font-semibold">Skills</h2>
          <ul className="mt-3 space-y-3">
            {r.skills.map((s) => {
              const before = r.previous?.skills[s.skill]
              return (
                <li key={s.skill}>
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="font-medium">{skillName(s.skill)}{hindi && <span className="ml-1 text-xs text-slate-500" lang="hi">{SKILL_LABEL[s.skill]?.[1]}</span>}</span>
                    <span>{s.score === null ? <span className="text-slate-500">—</span> : <strong>{s.score}%</strong>}{before != null && s.score !== null && <span className="ml-2 text-xs text-slate-500">was {before}%</span>}</span>
                  </div>
                  {s.score !== null && <div className="mt-1"><Meter value={s.score} tone={s.score >= 75 ? 'green' : s.score < 60 ? 'amber' : 'brand'} /></div>}
                  <p className="mt-0.5 text-xs text-slate-500">{s.basis}</p>
                </li>
              )
            })}
          </ul>
        </Card>
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card>
          <h2 className="font-semibold">Strong and weak skills</h2>
          <p className="mt-2 text-sm"><span className="font-medium text-emerald-700 dark:text-emerald-400">Strong:</span> {r.strong.length ? r.strong.map(skillName).join(', ') : 'none at 75% or above yet'}</p>
          <p className="mt-1 text-sm"><span className="font-medium text-amber-700 dark:text-amber-400">Needs practice:</span> {r.weak.length ? r.weak.map(skillName).join(', ') : 'none below 60%'}</p>
        </Card>
        <Card>
          <h2 className="font-semibold">What to practise next</h2>
          {r.suggestions.length === 0 ? <p className="mt-2 text-sm text-slate-500">Well done — keep going with your daily practice.</p> : (
            <ul className="mt-2 space-y-2">{r.suggestions.map((s, i) => (
              <li key={i}><Link to={s.link} className="flex items-center justify-between gap-2 rounded-xl p-2 text-sm ring-1 ring-slate-200 hover:bg-slate-50 dark:ring-slate-700 dark:hover:bg-slate-800"><span><span className="font-medium">{s.title}</span><span className="block text-xs text-slate-500">{s.reason}</span></span><ChevronRight className="h-4 w-4" /></Link></li>
            ))}</ul>
          )}
        </Card>
      </div>
      {r.recommendedLessons && r.recommendedLessons.length > 0 && (
        <Card className="mt-5">
          <h2 className="font-semibold">Recommended next lessons</h2>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {r.recommendedLessons.map((l) => (
              <Link key={l.link} to={l.link} className="rounded-xl p-3 text-sm ring-1 ring-slate-200 hover:bg-slate-50 dark:ring-slate-700 dark:hover:bg-slate-800">
                <span className="block font-medium">{l.title}</span><span className="text-xs text-slate-500">{l.reason}</span>
              </Link>
            ))}
          </div>
        </Card>
      )}
      <p className="mt-5 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-900/30 dark:text-amber-100">{r.disclaimer}</p>
    </div>
  )
}

// =====================================================================================================
// Challenges, milestones, leaderboard (§20)
// =====================================================================================================

export function ChallengesPage() {
  const { user } = useAuth()
  const hindi = useHindi()
  const state = useApi<Gamification>('/api/challenges')
  const isChild = user!.roles.includes('Child')
  const g = state.data
  return (
    <div>
      <PageHeader title="Challenges" subtitle={<>Day-by-day programmes, weekly and monthly goals, and milestones.{hindi.show && <span className="block" lang="hi">रोज़ के कार्यक्रम, साप्ताहिक और मासिक लक्ष्य।</span>}</>}
        actions={<div className="flex gap-2"><Link to="/certificates"><Button variant="secondary"><Award className="h-4 w-4" />Certificates</Button></Link><HindiToggle {...hindi} /></div>} />
      {state.error && <ErrorState message={state.error} onRetry={state.reload} />}
      {!g && !state.error && <Skeleton className="h-64" />}
      {g && (
        <div className="space-y-6">
          <section>
            <h2 className="mb-3 font-semibold">Programmes</h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {g.programs.map((p) => (
                <Link key={p.slug} to={`/challenges/${p.slug}`}>
                  <Card className="h-full transition hover:shadow-md">
                    <div className="flex items-center justify-between"><CalendarDays className="h-6 w-6 text-brand-600" />{p.completedOn ? <Badge tone="green">Completed</Badge> : p.enrolled ? <Badge tone="brand">In progress</Badge> : null}</div>
                    <p className="mt-2 font-semibold">{p.title}</p>
                    {hindi.show && <p className="text-sm text-slate-500" lang="hi">{p.hindiTitle}</p>}
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{p.description}</p>
                    {p.enrolled && <div className="mt-3"><Meter value={(100 * p.daysDone) / p.days} /><p className="mt-1 text-xs text-slate-500">{p.daysDone} of {p.days} days done</p></div>}
                  </Card>
                </Link>
              ))}
            </div>
          </section>
          <div className="grid gap-5 lg:grid-cols-2">
            <PeriodCard title="This week" items={g.weekly} />
            <PeriodCard title="This month" items={g.monthly} />
          </div>
          <Card>
            <h2 className="font-semibold">Milestones</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {g.milestones.map((m) => (
                <div key={m.key} className={cx('flex items-center gap-3 rounded-xl p-3 ring-1', m.reached ? 'bg-emerald-50 ring-emerald-200 dark:bg-emerald-900/20 dark:ring-emerald-800' : 'ring-slate-200 dark:ring-slate-700')}>
                  <span className={cx('text-2xl', !m.reached && 'opacity-40 grayscale')} aria-hidden>{m.emoji}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{m.title}{m.reached && <Check className="ml-1 inline h-4 w-4 text-emerald-600" aria-label="reached" />}</p>
                    <Meter value={(100 * Math.min(m.value, m.target)) / m.target} tone={m.reached ? 'green' : 'brand'} />
                    <p className="mt-0.5 text-xs text-slate-500">{Math.min(m.value, m.target)} / {m.target}</p>
                  </div>
                </div>
              ))}
            </div>
          </Card>
          {!isChild && <LeaderboardCard />}
        </div>
      )}
    </div>
  )
}

function PeriodCard({ title, items }: { title: string; items: PeriodChallenge[] }) {
  return (
    <Card>
      <h2 className="flex items-center gap-2 font-semibold"><Target className="h-4 w-4 text-brand-600" />{title}</h2>
      {items.length > 0 && <p className="text-xs text-slate-500">Ends {formatDate(items[0].ends)}</p>}
      <ul className="mt-3 space-y-3">
        {items.map((c) => (
          <li key={c.key}>
            <div className="flex justify-between gap-2 text-sm"><span className="font-medium">{c.title}</span><span className={c.done ? 'font-semibold text-emerald-600' : 'text-slate-500'}>{c.done ? 'Done' : `${c.progress} / ${c.target}`}</span></div>
            <div className="mt-1"><Meter value={(100 * c.progress) / c.target} tone={c.done ? 'green' : 'brand'} /></div>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function LeaderboardCard() {
  const toast = useToast()
  const [period, setPeriod] = useState<'week' | 'month'>('week')
  const state = useApi<Leaderboard>(`/api/leaderboard?period=${period}`)
  const [busy, setBusy] = useState(false)
  const b = state.data
  const toggle = async () => {
    if (!b) return
    setBusy(true)
    try { await api('/api/leaderboard/opt-in', { method: 'PUT', body: { optIn: !b.optedIn } }); state.reload(); toast(b.optedIn ? 'You have left the leaderboard' : 'You have joined the leaderboard') }
    catch (e) { toast((e as Error).message, 'error') }
    finally { setBusy(false) }
  }
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-semibold"><Trophy className="h-4 w-4 text-amber-500" />Leaderboard</h2>
        <div className="flex gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">{(['week', 'month'] as const).map((p) => <button key={p} onClick={() => setPeriod(p)} className={cx('rounded-lg px-3 py-1 text-sm', period === p && 'bg-white shadow-sm dark:bg-slate-700')}>This {p}</button>)}</div>
      </div>
      <p className="mt-1 text-xs text-slate-500">Optional and off by default. Only learners who join appear, by display name and XP only. Children's accounts never appear.</p>
      {state.error && <ErrorState message={state.error} onRetry={state.reload} />}
      {b && (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
            <span className="flex-1">You earned <strong>{b.myXp} XP</strong> this {b.period}. {b.optedIn ? 'You are on the leaderboard.' : 'You are not on the leaderboard.'}</span>
            {b.canOptIn && <Button size="sm" variant={b.optedIn ? 'secondary' : 'primary'} loading={busy} onClick={() => void toggle()}>{b.optedIn ? 'Leave' : 'Join'}</Button>}
          </div>
          {b.rows.length === 0 ? <p className="mt-3 text-sm text-slate-500">Nobody has joined yet.</p> : (
            <ol className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
              {b.rows.map((r) => (
                <li key={r.rank + r.displayName} className={cx('flex items-center gap-3 py-2 text-sm', r.isMe && 'font-semibold')}>
                  <span className="w-6 text-center">{r.rank <= 3 ? <Medal className={cx('mx-auto h-4 w-4', r.rank === 1 ? 'text-amber-500' : r.rank === 2 ? 'text-slate-400' : 'text-orange-700')} aria-label={`rank ${r.rank}`} /> : r.rank}</span>
                  <span className="flex-1">{r.displayName}{r.isMe && ' (you)'}</span><span>{r.xp} XP</span>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </Card>
  )
}

export function ChallengeProgramPage() {
  const { slug = '' } = useParams()
  const toast = useToast()
  const navigate = useNavigate()
  const state = useApi<Program>(`/api/challenges/${encodeURIComponent(slug)}`)
  const [busy, setBusy] = useState(false)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const p = state.data
  const current = useMemo(() => p?.days.find((d) => d.unlocked && !d.done)?.day ?? null, [p])
  const [open, setOpen] = useState<number | null>(null)
  useEffect(() => { setOpen(current) }, [current])

  const act = async (what: 'enrol' | 'leave') => {
    setBusy(true)
    try { await api(`/api/challenges/${slug}/${what}`, { method: 'POST' }); setConfirmLeave(false); state.reload(); toast(what === 'enrol' ? 'Programme started — day 1 is ready' : 'You have left the programme') }
    catch (e) { toast((e as Error).message, 'error') }
    finally { setBusy(false) }
  }

  if (state.error) return <ErrorState message={state.error} onRetry={state.reload} />
  if (!p) return <Skeleton className="h-64" />
  const s = p.summary
  return (
    <div>
      <BackLink to="/challenges">Challenges</BackLink>
      <PageHeader title={s.title} subtitle={s.description}
        actions={s.enrolled && !s.completedOn ? <Button variant="ghost" onClick={() => setConfirmLeave(true)}>Leave</Button> : !s.enrolled ? <Button loading={busy} onClick={() => void act('enrol')}>Start this programme</Button> : null} />
      {s.enrolled && (
        <Card className="mb-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><span>Started {formatDate(s.startedOn)} · {s.daysDone} of {s.days} days done</span>{s.completedOn && <Badge tone="green">Completed {formatDate(s.completedOn)}</Badge>}</div>
          <div className="mt-2"><Meter value={(100 * s.daysDone) / s.days} tone={s.completedOn ? 'green' : 'brand'} /></div>
          <p className="mt-2 text-xs text-slate-500">One new day unlocks each day. A day counts as done when you finish all its tasks (each finished day gives 10 XP). Finishing every day earns a certificate.</p>
        </Card>
      )}
      {!s.enrolled && <p className="mb-4 text-sm text-slate-500">Here is the plan. Start the programme to unlock day 1 today.</p>}
      <div className="space-y-2">
        {p.days.map((d) => (
          <Card key={d.day} className="p-0">
            <button className="flex w-full items-center gap-3 p-4 text-left" onClick={() => setOpen(open === d.day ? null : d.day)} aria-expanded={open === d.day}>
              <span className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold', d.done ? 'bg-emerald-500 text-white' : d.unlocked ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-500 dark:bg-slate-800')}>
                {d.done ? <Check className="h-4 w-4" /> : d.unlocked ? d.day : <Lock className="h-4 w-4" aria-label="locked" />}
              </span>
              <span className="min-w-0 flex-1"><span className="block font-medium">Day {d.day}: {d.theme}</span>{s.enrolled && !d.unlocked && <span className="text-xs text-slate-500">Unlocks {formatDate(d.unlocksOn)}</span>}</span>
              <ChevronRight className={cx('h-4 w-4 transition', open === d.day && 'rotate-90')} />
            </button>
            {open === d.day && (
              <ul className="space-y-1 border-t border-slate-100 p-3 dark:border-slate-800">
                {d.tasks.map((t, i) => (
                  <li key={i}>
                    {d.unlocked ? (
                      <button onClick={() => navigate(t.link)} className="flex w-full items-center gap-3 rounded-lg p-2 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-800">
                        {t.done ? <CircleCheck className="h-5 w-5 text-emerald-600" aria-label="done" /> : <span className="h-5 w-5 rounded-full ring-2 ring-slate-300 dark:ring-slate-600" />}
                        <span className="flex-1">{t.title}</span><ChevronRight className="h-4 w-4 text-slate-400" />
                      </button>
                    ) : <p className="flex items-center gap-3 p-2 text-sm text-slate-500"><Lock className="h-4 w-4" />{t.title}</p>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        ))}
      </div>
      <Modal open={confirmLeave} onClose={() => setConfirmLeave(false)} title="Leave this programme?">
        <p className="text-sm">Your progress in this programme will be lost. XP you already earned stays.</p>
        <div className="mt-4 flex justify-end gap-2"><Button variant="secondary" onClick={() => setConfirmLeave(false)}>Stay</Button><Button variant="danger" loading={busy} onClick={() => void act('leave')}>Leave</Button></div>
      </Modal>
    </div>
  )
}

// =====================================================================================================
// Certificates
// =====================================================================================================

export function CertificatesPage() {
  const state = useApi<Certificate[]>('/api/certificates')
  return (
    <div>
      <BackLink to="/challenges">Challenges</BackLink>
      <PageHeader title="Certificates" subtitle="Earned by completing every lesson in a level or every day of a programme." />
      {state.error && <ErrorState message={state.error} onRetry={state.reload} />}
      {!state.data && !state.error && <Skeleton className="h-40" />}
      {state.data?.length === 0 && <EmptyState icon={<Award className="h-8 w-8" />} title="No certificates yet">Finish all the lessons in a level, or every day of a challenge programme, to earn one.</EmptyState>}
      <div className="grid gap-3 sm:grid-cols-2">
        {state.data?.map((c) => (
          <Link key={c.key} to={`/certificates/${encodeURIComponent(c.key)}`}>
            <Card className="flex h-full items-start gap-3 transition hover:shadow-md">
              <Award className="h-8 w-8 shrink-0 text-amber-500" />
              <div><p className="font-semibold">{c.title}</p><p className="text-sm text-slate-500">{c.description}</p><p className="mt-1 text-xs text-slate-500">Earned {formatDate(c.earnedOn)}</p></div>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  )
}

export function CertificatePrintPage() {
  const { key = '' } = useParams()
  const state = useApi<Certificate[]>('/api/certificates')
  if (state.error) return <ErrorState message={state.error} onRetry={state.reload} />
  if (!state.data) return <Skeleton className="h-96" />
  const c = state.data.find((x) => x.key === key)
  if (!c) return <EmptyState title="Certificate not found">It may not be earned yet. <Link to="/certificates" className="text-brand-600">See your certificates</Link></EmptyState>
  return (
    <div>
      <div className="mb-4 flex items-center justify-between print:hidden">
        <BackLink to="/certificates">Certificates</BackLink>
        <Button onClick={() => window.print()}><Printer className="h-4 w-4" />Print or save as PDF</Button>
      </div>
      <div className="certificate mx-auto max-w-3xl rounded-3xl border-8 border-double border-amber-400 bg-white p-10 text-center text-slate-900 shadow-sm print:shadow-none">
        <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="mx-auto h-14 w-14" />
        <p className="mt-3 text-sm font-semibold uppercase tracking-[0.3em] text-amber-600">Certificate of completion</p>
        <p className="mt-6 text-sm text-slate-500">This is to certify that</p>
        <p className="mt-1 font-serif text-4xl font-bold">{c.name}</p>
        <p className="mt-4 text-sm text-slate-500">has completed</p>
        <p className="mt-1 text-2xl font-semibold">{c.title}</p>
        <p className="mx-auto mt-2 max-w-lg text-sm text-slate-600">{c.description}</p>
        <p className="mt-8 text-sm">on {formatDate(c.earnedOn)} · Seekho English</p>
        <p className="mt-6 text-xs text-slate-500">Certificate code {c.code}</p>
        <p className="mx-auto mt-2 max-w-lg text-[11px] text-slate-400">This certificate records completion of learning activities in this app. It is not an official CEFR qualification or language test result.</p>
      </div>
    </div>
  )
}

// =====================================================================================================
// Weekly / monthly report (dashboard card)
// =====================================================================================================

export function ReportCard() {
  const [period, setPeriod] = useState<'week' | 'month'>('week')
  const state = useApi<Report>(`/api/reports?period=${period}`)
  const r = state.data
  const delta = (now: number, before: number | null) => before === null ? null : now - before
  const xpDelta = r ? delta(r.xp, r.previousXp) : null
  const accDelta = r ? delta(r.accuracyPercent, r.previousAccuracyPercent) : null
  const rows: [string, number][] = r ? [
    ['Active days', r.activeDays], ['Minutes learning', r.minutes], ['Lessons completed', r.lessonsCompleted], ['Quizzes taken', r.quizzesTaken],
    ['Words saved', r.wordsSaved], ['Speaking sessions', r.speakingSessions], ['Writing pieces', r.writingPieces], ['Reading passages', r.readingDone],
    ['Listening exercises', r.listeningDone], ['Games played', r.gamesPlayed], ['Daily practice days', r.dailyPracticeDays],
  ] : []
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">{period === 'week' ? 'Weekly' : 'Monthly'} report</h2>
          {r && <p className="text-xs text-slate-500">{formatDate(r.from)} – {formatDate(r.to)}</p>}
        </div>
        <div className="flex gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">{(['week', 'month'] as const).map((p) => <button key={p} onClick={() => setPeriod(p)} className={cx('rounded-lg px-3 py-1 text-sm', period === p && 'bg-white shadow-sm dark:bg-slate-700')}>{p === 'week' ? 'Week' : 'Month'}</button>)}</div>
      </div>
      {state.error && <ErrorState message={state.error} onRetry={state.reload} />}
      {!r && !state.error && <Skeleton className="mt-3 h-40" />}
      {r && (
        <div className="mt-4 grid gap-5 lg:grid-cols-3">
          <div className="space-y-3">
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
              <p className="text-xs text-slate-500">XP earned</p>
              <p className="text-2xl font-bold">{r.xp}</p>
              {xpDelta !== null && <p className="text-xs text-slate-500">{xpDelta >= 0 ? '+' : ''}{xpDelta} vs previous {period}</p>}
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
              <p className="text-xs text-slate-500">Quiz accuracy</p>
              <p className="text-2xl font-bold">{r.quizzesTaken > 0 ? `${r.accuracyPercent}%` : '—'}</p>
              {accDelta !== null && r.quizzesTaken > 0 && <p className="text-xs text-slate-500">{accDelta >= 0 ? '+' : ''}{accDelta} points vs previous {period}</p>}
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
            {rows.map(([l, v]) => <div key={l} className="contents"><dt className="text-slate-500">{l}</dt><dd className="text-right font-medium">{v}</dd></div>)}
          </dl>
          <div>
            <p className="text-sm font-medium">Accuracy by skill</p>
            {r.skills.length === 0 ? <p className="mt-1 text-sm text-slate-500">No quiz answers in this period.</p> : (
              <ul className="mt-2 space-y-2">{r.skills.map((s) => (
                <li key={s.skill}><div className="flex justify-between text-xs"><span>{s.skill}</span><span className="text-slate-500">{s.percent}% of {s.answered}</span></div><Meter value={s.percent} tone={s.percent >= 75 ? 'green' : s.percent < 60 ? 'amber' : 'brand'} /></li>
              ))}</ul>
            )}
            {r.achievementsEarned.length > 0 && <p className="mt-3 text-sm">New badges: {r.achievementsEarned.map((a) => `${a.emoji} ${a.title}`).join(', ')}</p>}
          </div>
        </div>
      )}
    </Card>
  )
}

// =====================================================================================================
// Admin statistics tab
// =====================================================================================================

export function AdminStatsTab() {
  const state = useApi<AdminUserStats[]>('/api/admin/stats')
  if (state.error) return <ErrorState message={state.error} onRetry={state.reload} />
  if (!state.data) return <Skeleton className="h-64" />
  const active = state.data.filter((u) => u.xpThisWeek > 0).length
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[['Learners', state.data.length], ['Active this week', active], ['XP this week', state.data.reduce((a, u) => a + u.xpThisWeek, 0)], ['Quizzes (all time)', state.data.reduce((a, u) => a + u.quizzes, 0)]].map(([l, v]) => (
          <Card key={l as string} className="p-4"><p className="text-2xl font-bold">{v}</p><p className="text-sm text-slate-500">{l}</p></Card>
        ))}
      </div>
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800/60">
            <tr>{['Learner', 'Role', 'Last active', 'XP week', 'XP total', 'Streak', 'Lessons', 'Quizzes', 'Accuracy', 'Speaking', 'Games', 'Words'].map((h) => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {state.data.map((u) => (
              <tr key={u.id}>
                <td className="px-3 py-2 font-medium">{u.displayName}</td><td className="px-3 py-2">{u.role}</td>
                <td className="px-3 py-2 text-slate-500">{u.lastActive ? formatDateTime(u.lastActive) : 'never'}</td>
                <td className="px-3 py-2">{u.xpThisWeek}</td><td className="px-3 py-2">{u.totalXp}</td><td className="px-3 py-2">{u.streak}</td>
                <td className="px-3 py-2">{u.lessons}</td><td className="px-3 py-2">{u.quizzes}</td><td className="px-3 py-2">{u.accuracy === null ? '—' : `${u.accuracy}%`}</td>
                <td className="px-3 py-2">{u.speakingSessions}</td><td className="px-3 py-2">{u.games}</td><td className="px-3 py-2">{u.words}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <p className="text-xs text-slate-500">Learning totals only. Voice recordings, writing text and vocabulary lists stay private to each learner.</p>
    </div>
  )
}

// =====================================================================================================
// Profile: offline data panel
// =====================================================================================================

export function OfflineDataCard() {
  const { engine } = useAuth()
  const toast = useToast()
  const [count, setCount] = useState<number | null>(null)
  const [pending, setPending] = useState<number | null>(null)
  const [estimate, setEstimate] = useState<{ usage: number; quota: number } | null>(null)
  const [confirm, setConfirm] = useState(false)
  const load = async () => {
    if (!engine) return
    setCount((await engine.store.allContent()).length)
    setPending(await engine.store.pendingCount())
    const e = await navigator.storage?.estimate?.()
    if (e?.usage !== undefined && e.quota) setEstimate({ usage: e.usage, quota: e.quota })
  }
  useEffect(() => { void load() }, [engine]) // eslint-disable-line react-hooks/exhaustive-deps
  const clear = async () => {
    if (!engine) return
    await engine.store.clearContent()
    setConfirm(false)
    toast('Saved lessons removed from this device')
    void load()
  }
  const mb = (b: number) => `${(b / 1048576).toFixed(1)} MB`
  return (
    <Card>
      <h2 className="font-semibold">Offline data on this device</h2>
      <dl className="mt-3 space-y-1.5 text-sm">
        <div className="flex justify-between"><dt className="text-slate-500">Saved lessons and pages</dt><dd className="font-medium">{count ?? '…'}</dd></div>
        <div className="flex justify-between"><dt className="text-slate-500">Changes waiting to sync</dt><dd className="font-medium">{pending ?? '…'}</dd></div>
        {estimate && <div className="flex justify-between"><dt className="text-slate-500">Storage used by this app</dt><dd className="font-medium">{mb(estimate.usage)}</dd></div>}
      </dl>
      <p className="mt-2 text-xs text-slate-500">Your words and progress are kept so they can sync. Removing saved lessons only frees space — you can download them again from Learn.</p>
      <Button className="mt-3" variant="secondary" size="sm" disabled={!count} onClick={() => setConfirm(true)}>Remove saved lessons</Button>
      <Modal open={confirm} onClose={() => setConfirm(false)} title="Remove saved lessons?">
        <p className="text-sm">Lessons, grammar topics and other pages saved for offline use will be removed from this device. Your words, progress and unsynced changes are not affected.</p>
        <div className="mt-4 flex justify-end gap-2"><Button variant="secondary" onClick={() => setConfirm(false)}>Cancel</Button><Button variant="danger" onClick={() => void clear()}>Remove</Button></div>
      </Modal>
    </Card>
  )
}
