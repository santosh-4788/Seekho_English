import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CalendarDays, Dices, GraduationCap, History, ListChecks, RotateCcw, Settings2, Target, Timer } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { api } from '../../services/api'
import type { CefrLevel, QuestionType, QuizHistoryItem, QuizReview, QuizSet, QuizStats, TopicInfo } from '../../services/types'
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Select, Skeleton, cx, formatDateTime } from '../../components/ui'
import { HindiToggle, useHindi } from '../practice/parts'
import { QuizRunner } from './QuizRunner'
import { describeKey } from '../../features/practice/content'

const LEVELS: CefrLevel[] = ['PreA1', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2']
const lvl = (l: CefrLevel) => (l === 'PreA1' ? 'Pre-A1' : l)
const TYPES: { value: QuestionType; label: string }[] = [
  { value: 'Mcq', label: 'Multiple choice' }, { value: 'TrueFalse', label: 'True or false' }, { value: 'FillBlank', label: 'Fill in the blanks' },
  { value: 'Match', label: 'Match the following' }, { value: 'Rearrange', label: 'Rearrange words' }, { value: 'Correction', label: 'Sentence correction' },
  { value: 'FindMistake', label: 'Find the mistake' }, { value: 'TranslateHiEn', label: 'Hindi → English' }, { value: 'TranslateEnHi', label: 'English → Hindi' },
  { value: 'QuestionAnswer', label: 'Question & answer' }, { value: 'Dictation', label: 'Listening (dictation)' }, { value: 'Writing', label: 'Writing' }, { value: 'Speaking', label: 'Speaking' },
]
const TYPE_NAME = Object.fromEntries(TYPES.map((t) => [t.value, t.label])) as Record<QuestionType, string>

type BuildRequest = { mode: string; level?: CefrLevel; topic?: string; types?: QuestionType[]; count?: number; timeLimitMinutes?: number; exclude?: string[] }

export function QuizCenterPage() {
  const { user, offline, dataVersion } = useAuth()
  const toast = useToast()
  const hindi = useHindi()
  const [params, setParams] = useSearchParams()
  const [set, setSet] = useState<{ quiz: QuizSet; request: BuildRequest; seen: string[]; run: number } | null>(null)
  const [building, setBuilding] = useState<string | null>(null)
  const [topics, setTopics] = useState<TopicInfo[] | null>(null)
  const [history, setHistory] = useState<QuizHistoryItem[] | null>(null)
  const [stats, setStats] = useState<QuizStats | null>(null)
  const [review, setReview] = useState<QuizReview | null>(null)
  const [customOpen, setCustomOpen] = useState(false)
  const [topic, setTopic] = useState('')
  const [level, setLevel] = useState<CefrLevel>(user?.profile.currentLevel ?? 'A1')

  useEffect(() => {
    if (offline) return
    api<TopicInfo[]>('/api/quizzes/topics').then(setTopics).catch(() => setTopics([]))
  }, [offline])
  useEffect(() => {
    if (offline || set) return
    api<QuizHistoryItem[]>('/api/quizzes/history?take=30').then(setHistory).catch(() => setHistory([]))
    api<QuizStats>('/api/quizzes/stats').then(setStats).catch(() => setStats(null))
  }, [offline, set, dataVersion])
  useEffect(() => { if (params.get('mode') === 'custom') setCustomOpen(true) }, [params])

  const build = async (request: BuildRequest, seen: string[] = []) => {
    setBuilding(request.mode)
    try {
      const quiz = await api<QuizSet>('/api/quizzes/build', { body: { ...request, exclude: seen.length ? seen : undefined } })
      setSet((prev) => ({ quiz, request, seen: [...seen, ...quiz.questions.map((q) => q.key)], run: (prev?.run ?? 0) + 1 }))
      setCustomOpen(false)
      if (params.size) setParams({})
    } catch (e) { toast((e as Error).message, 'error') }
    finally { setBuilding(null) }
  }

  if (set) {
    // Topic practice is unlimited: "next set" excludes everything already seen in this session.
    const more = set.request.mode === 'topic' || set.request.mode === 'random'
    return <QuizRunner key={set.run} set={set.quiz} hindi={hindi.show} onExit={() => setSet(null)}
      exitLabel="Back to quiz centre"
      onRetake={more ? () => void build(set.request, set.seen) : () => setSet({ ...set, run: set.run + 1 })} />
  }

  const grouped = (topics ?? []).reduce<Record<string, TopicInfo[]>>((acc, t) => { (acc[t.group] ??= []).push(t); return acc }, {})
  const modes = [
    { key: 'daily', icon: CalendarDays, title: 'Daily quiz', text: '10 mixed questions, new every day. Instant answers.', action: () => void build({ mode: 'daily' }) },
    { key: 'random', icon: Dices, title: 'Random 10', text: 'Ten random questions near your level.', action: () => void build({ mode: 'random' }) },
    { key: 'mistakes', icon: RotateCcw, title: 'Practise my mistakes', text: 'Questions you got wrong and haven’t yet got right.', action: () => void build({ mode: 'mistakes' }) },
    { key: 'weekly', icon: Timer, title: 'Weekly examination', text: '30 questions · 30 minutes · results at the end. Focuses on your weak topics.', action: () => void build({ mode: 'weekly' }) },
  ]

  return (
    <div>
      <PageHeader title="Quiz centre" subtitle="Practise any topic, take timed tests and see where you need work." actions={<HindiToggle {...hindi} />} />
      {offline && <p className="mb-4 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-900/30 dark:text-amber-100">New quizzes need a connection. Daily practice and revision you opened earlier still work offline.</p>}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {modes.map((m) => (
          <Card key={m.key} className="flex flex-col">
            <m.icon className="h-6 w-6 text-brand-600" />
            <p className="mt-2 font-semibold">{m.title}</p>
            <p className="flex-1 text-sm text-slate-500">{m.text}</p>
            <Button className="mt-3" variant="secondary" disabled={offline || !!building} loading={building === m.key} onClick={m.action}>Start</Button>
          </Card>
        ))}
      </div>

      <div className="mt-5 grid gap-3 lg:grid-cols-3">
        <Card>
          <p className="flex items-center gap-2 font-semibold"><Target className="h-5 w-5 text-brand-600" />Topic practice</p>
          <p className="text-sm text-slate-500">Unlimited questions on one topic, with explanations.</p>
          <Select className="mt-3" value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="Topic" disabled={!topics?.length}>
            <option value="">{topics === null ? 'Loading topics…' : 'Choose a topic'}</option>
            {Object.entries(grouped).map(([g, list]) => (
              <optgroup key={g} label={g}>{list.map((t) => <option key={t.key} value={t.key}>{t.title} ({t.questions})</option>)}</optgroup>
            ))}
          </Select>
          <Button className="mt-3 w-full" disabled={!topic || offline || !!building} loading={building === 'topic'} onClick={() => void build({ mode: 'topic', topic })}>Practise</Button>
        </Card>
        <Card>
          <p className="flex items-center gap-2 font-semibold"><GraduationCap className="h-5 w-5 text-brand-600" />Level test</p>
          <p className="text-sm text-slate-500">20 questions · 15 minutes · results at the end.</p>
          <Select className="mt-3" value={level} onChange={(e) => setLevel(e.target.value as CefrLevel)} aria-label="Level">
            {LEVELS.map((l) => <option key={l} value={l}>{lvl(l)}</option>)}
          </Select>
          <Button className="mt-3 w-full" disabled={offline || !!building} loading={building === 'level'} onClick={() => void build({ mode: 'level', level })}>Start test</Button>
          <p className="mt-2 text-xs text-slate-500">Practice test on this portal — not an official CEFR exam.</p>
        </Card>
        <Card>
          <p className="flex items-center gap-2 font-semibold"><Settings2 className="h-5 w-5 text-brand-600" />Custom quiz</p>
          <p className="text-sm text-slate-500">Choose question types, level, number of questions and an optional timer.</p>
          <Button className="mt-3 w-full" variant="secondary" disabled={offline} onClick={() => setCustomOpen(true)}>Build a quiz</Button>
        </Card>
      </div>

      <div className="mt-8 grid gap-5 lg:grid-cols-2">
        <Card>
          <h2 className="flex items-center gap-2 font-semibold"><ListChecks className="h-5 w-5" />Your results</h2>
          {!stats ? <Skeleton className="mt-3 h-32" /> : stats.answered === 0 ? <p className="mt-2 text-sm text-slate-500">Answer some questions to see your strengths and weak topics.</p> : (
            <>
              <p className="mt-2 text-sm text-slate-500">Last 90 days: {stats.answered} answers, {Math.round((100 * stats.correct) / stats.answered)}% correct (answers you rated yourself are not included).</p>
              <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">By topic (weakest first)</p>
              <ul className="mt-1 space-y-1.5">{stats.topics.slice(0, 8).map((t) => <Bar key={t.topic} label={t.title} sub={`${t.correct}/${t.answered}`} percent={t.percent} />)}</ul>
              <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">By question type</p>
              <ul className="mt-1 space-y-1.5">{stats.types.map((t) => <Bar key={t.type} label={TYPE_NAME[t.type]} sub={`${t.correct}/${t.answered}`} percent={t.percent} />)}</ul>
              {stats.weeks.length > 1 && (
                <>
                  <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">Week by week</p>
                  <ul className="mt-1 space-y-1.5">{stats.weeks.map((w) => <Bar key={w.week} label={w.week} sub={`${w.answered} answers`} percent={w.percent} />)}</ul>
                </>
              )}
            </>
          )}
        </Card>
        <Card>
          <h2 className="flex items-center gap-2 font-semibold"><History className="h-5 w-5" />Score history</h2>
          {!history ? <Skeleton className="mt-3 h-32" /> : history.length === 0 ? <EmptyState title="No quizzes yet">Your quiz and test results will appear here.</EmptyState> : (
            <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
              {history.map((h) => (
                <li key={h.id}>
                  <button onClick={() => api<QuizReview>(`/api/quizzes/${h.id}`).then(setReview).catch((e) => toast((e as Error).message, 'error'))}
                    className="flex w-full items-center gap-3 py-2.5 text-left text-sm hover:text-brand-600">
                    <span className="min-w-0 flex-1"><span className="block truncate font-medium">{h.title ?? describeKey(h.quizKey)}</span><span className="text-xs text-slate-500">{formatDateTime(h.completedAt)}{h.durationSeconds ? ` · ${Math.round(h.durationSeconds / 60)} min` : ''}</span></span>
                    <Badge tone={h.score / h.maxScore >= 0.7 ? 'green' : 'amber'}>{h.score}/{h.maxScore}</Badge>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {customOpen && <CustomQuiz initialTypes={(params.get('types')?.split(',') ?? []) as QuestionType[]} defaultLevel={level} busy={building === 'custom'}
        onClose={() => { setCustomOpen(false); if (params.size) setParams({}) }} onBuild={(r) => void build(r)} topics={topics ?? []} />}

      <Modal open={!!review} onClose={() => setReview(null)} title={review?.attempt.title ?? 'Quiz review'} wide>
        {review && (
          <ul className="space-y-3">
            {review.responses.map((r, i) => (
              <li key={i} className={cx('rounded-xl border-l-4 bg-slate-50 p-3 text-sm dark:bg-slate-800/60', r.isCorrect ? 'border-l-emerald-500' : 'border-l-rose-500')}>
                <p className="font-medium">{i + 1}. {r.prompt}</p>
                <p className="mt-1"><span className="text-slate-500">Your answer: </span>{r.type === 'Mcq' ? r.options[Number(r.response)] ?? '—' : r.response || '—'}{r.selfAssessed && <span className="text-xs text-amber-600"> (your rating)</span>}</p>
                <p><span className="text-slate-500">Answer: </span>{r.type === 'Mcq' ? r.options[Number(r.answer)] : r.answer}</p>
                {r.explanation && <p className="mt-1 text-slate-600 dark:text-slate-300">{r.explanation}</p>}
                {hindi.show && r.explanationHindi && <p className="text-slate-500" lang="hi">{r.explanationHindi}</p>}
              </li>
            ))}
          </ul>
        )}
      </Modal>
    </div>
  )
}

function Bar({ label, sub, percent }: { label: string; sub: string; percent: number }) {
  return (
    <li className="text-sm">
      <div className="flex justify-between gap-2"><span className="truncate">{label}</span><span className="shrink-0 tabular-nums text-slate-500">{sub} · {percent}%</span></div>
      <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <div className={cx('h-full rounded-full', percent >= 70 ? 'bg-emerald-500' : percent >= 50 ? 'bg-amber-500' : 'bg-rose-500')} style={{ width: `${percent}%` }} />
      </div>
    </li>
  )
}

function CustomQuiz({ initialTypes, defaultLevel, topics, busy, onClose, onBuild }: {
  initialTypes: QuestionType[]; defaultLevel: CefrLevel; topics: TopicInfo[]; busy: boolean; onClose: () => void; onBuild: (r: BuildRequest) => void
}) {
  const valid = useMemo(() => initialTypes.filter((t) => TYPES.some((x) => x.value === t)), [initialTypes])
  const [types, setTypes] = useState<QuestionType[]>(valid.length ? valid : ['Mcq', 'FillBlank', 'Correction'])
  const [level, setLevel] = useState<CefrLevel>(defaultLevel)
  const [count, setCount] = useState(10)
  const [minutes, setMinutes] = useState(0)
  const [topic, setTopic] = useState('')
  return (
    <Modal open onClose={onClose} title="Build a quiz" wide>
      <p className="text-sm font-medium">Question types</p>
      <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
        {TYPES.map((t) => (
          <label key={t.value} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={types.includes(t.value)} onChange={(e) => setTypes((s) => e.target.checked ? [...s, t.value] : s.filter((x) => x !== t.value))} />
            {t.label}
          </label>
        ))}
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field label="Level"><Select value={level} onChange={(e) => setLevel(e.target.value as CefrLevel)}>{LEVELS.map((l) => <option key={l} value={l}>{lvl(l)}</option>)}</Select></Field>
        <Field label="Topic (optional)"><Select value={topic} onChange={(e) => setTopic(e.target.value)}><option value="">Any topic</option>{topics.filter((t) => t.key !== 'reading').map((t) => <option key={t.key} value={t.key}>{t.title}</option>)}</Select></Field>
        <Field label="Number of questions"><Input type="number" min={5} max={50} value={count} onChange={(e) => setCount(Math.min(50, Math.max(5, Number(e.target.value) || 5)))} /></Field>
        <Field label="Timer" hint="0 = no timer, instant answers"><Input type="number" min={0} max={90} value={minutes} onChange={(e) => setMinutes(Math.min(90, Math.max(0, Number(e.target.value) || 0)))} /></Field>
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button disabled={types.length === 0} loading={busy} onClick={() => onBuild({ mode: 'custom', types, level, count, timeLimitMinutes: minutes || undefined, topic: topic || undefined })}>Start</Button>
      </div>
    </Modal>
  )
}
