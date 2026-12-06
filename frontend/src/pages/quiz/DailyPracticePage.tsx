import { useEffect, useState } from 'react'
import { BookOpen, CircleCheck, Ear, Languages, MessageCircle, Mic, PenLine, Puzzle, SpellCheck, Type } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { api } from '../../services/api'
import { useCachedApi } from '../../features/learn/offline'
import type { DailyDay, DailyPractice, DailySection, Difficulty } from '../../services/types'
import { Badge, Card, ErrorState, PageHeader, Skeleton, cx } from '../../components/ui'
import { HindiToggle, ProgressBar, useHindi } from '../practice/parts'
import { OfflineNote } from '../learn/GrammarPages'
import { QuizRunner } from './QuizRunner'

const PATH = '/api/practice/daily'
const ICONS: Record<string, typeof BookOpen> = {
  vocabulary: BookOpen, grammar: Puzzle, fill: Type, correction: SpellCheck, 'hi-en': Languages, 'en-hi': Languages,
  conversation: MessageCircle, reading: BookOpen, listening: Ear, writing: PenLine, speaking: Mic,
}
const DIFFICULTY: { value: Difficulty; label: string; hint: string }[] = [
  { value: 'Easy', label: 'Easy', hint: 'a level below yours' },
  { value: 'Medium', label: 'Medium', hint: 'your level' },
  { value: 'Hard', label: 'Hard', hint: 'a level above' },
]

export function DailyPracticePage() {
  const { engine, offline, dataVersion } = useAuth()
  const toast = useToast()
  const hindi = useHindi()
  const state = useCachedApi<DailyPractice>(PATH)
  const [plan, setPlan] = useState<DailyPractice | null>(null)
  const [active, setActive] = useState<DailySection | null>(null)
  const [history, setHistory] = useState<DailyDay[] | null>(null)
  const [changing, setChanging] = useState(false)
  const [localDone, setLocalDone] = useState<Set<string>>(new Set())

  useEffect(() => { if (state.data) setPlan(state.data) }, [state.data])
  useEffect(() => { if (!offline) api<DailyDay[]>(`${PATH}/history?days=14`).then(setHistory).catch(() => setHistory(null)) }, [offline, dataVersion])
  // Sections finished on this device but not yet synced still show as done.
  useEffect(() => {
    if (!engine || !plan) return
    void engine.store.allQuizzes().then((rows) => setLocalDone(new Set(rows.map((r) => r.quizKey).filter((k) => k.startsWith(`daily/${plan.date}/`)))))
  }, [engine, plan, active, dataVersion])

  // Open the section named in the URL hash (links from revision recommendations).
  useEffect(() => {
    const key = window.location.hash.slice(1)
    if (key && plan) document.getElementById(`section-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [plan])

  const changeDifficulty = async (d: Difficulty) => {
    if (!plan || d === plan.difficulty) return
    setChanging(true)
    try {
      const next = await api<DailyPractice>(`${PATH}?difficulty=${d}`)
      setPlan(next)
      await engine?.store.putContent({ path: PATH, data: next, hash: null, savedAt: new Date().toISOString() })
      toast(`Unfinished sections switched to ${d.toLowerCase()}`, 'success')
    } catch (e) { toast((e as Error).message, 'error') }
    finally { setChanging(false) }
  }

  if (active && plan) {
    return (
      <QuizRunner hindi={hindi.show} exitLabel="Back to today's practice" onExit={() => setActive(null)}
        set={{ quizKey: active.quizKey, mode: 'daily', title: `Daily practice · ${active.title}`, timeLimitSeconds: null, instantFeedback: true,
          questions: active.questions, passages: active.passage ? [active.passage] : [] }} />
    )
  }

  const isDone = (s: DailySection) => s.completed || localDone.has(s.quizKey)
  const done = plan?.sections.filter(isDone).length ?? 0

  return (
    <div>
      <PageHeader title="Daily practice" subtitle={<>A fresh mix every day, the same on all your devices.{hindi.show && <span className="block" lang="hi">हर दिन नया अभ्यास — आपके सभी डिवाइस पर एक जैसा।</span>}</>}
        actions={<HindiToggle {...hindi} />} />
      {state.fromCache && !state.loading && <OfflineNote />}
      {state.error && <ErrorState message={state.error} onRetry={state.retry} />}
      {!plan && !state.error && <div className="grid gap-3 sm:grid-cols-2"><Skeleton className="h-24" /><Skeleton className="h-24" /><Skeleton className="h-24" /></div>}
      {plan && (
        <>
          <Card className="mb-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm text-slate-500">{new Date(plan.date + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })} · your level {plan.level === 'PreA1' ? 'Pre-A1' : plan.level}</p>
                <p className="text-2xl font-bold">{done} of {plan.sections.length} done{done === plan.sections.length && ' 🎉'}</p>
              </div>
              <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800" role="radiogroup" aria-label="Difficulty">
                {DIFFICULTY.map((d) => (
                  <button key={d.value} role="radio" aria-checked={plan.difficulty === d.value} disabled={changing || offline} title={d.hint}
                    onClick={() => void changeDifficulty(d.value)}
                    className={cx('rounded-lg px-3 py-1.5 text-sm font-medium disabled:opacity-60', plan.difficulty === d.value ? 'bg-white shadow-sm dark:bg-slate-900' : 'text-slate-500')}>{d.label}</button>
                ))}
              </div>
            </div>
            <div className="mt-3"><ProgressBar done={done} total={plan.sections.length} /></div>
            {history && (
              <div className="mt-4 flex gap-1" aria-label="Last 14 days">
                {history.map((d) => (
                  <div key={d.date} title={`${d.date}: ${d.completed}/${d.total}`} className="flex-1">
                    <div className={cx('h-6 rounded', d.completed === 0 ? 'bg-slate-100 dark:bg-slate-800' : d.completed >= d.total ? 'bg-emerald-500' : 'bg-emerald-200 dark:bg-emerald-800')} />
                  </div>
                ))}
              </div>
            )}
            {history && <p className="mt-1 text-xs text-slate-500">Last 14 days — dark green means every section done.</p>}
          </Card>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {plan.sections.map((s) => {
              const Icon = ICONS[s.key] ?? BookOpen
              const finished = isDone(s)
              return (
                <button key={s.key} id={`section-${s.key}`} onClick={() => setActive(s)} className="group text-left">
                  <Card className={cx('h-full transition group-hover:-translate-y-0.5 group-hover:shadow-md', finished && 'bg-emerald-50/50 dark:bg-emerald-900/10')}>
                    <div className="flex items-start gap-3">
                      <div className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', finished ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' : 'bg-brand-50 text-brand-600 dark:bg-brand-900/40 dark:text-brand-200')}>
                        {finished ? <CircleCheck className="h-5 w-5" /> : <Icon className="h-5 w-5" />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">{s.title}</p>
                        {hindi.show && <p className="text-xs text-slate-500" lang="hi">{s.hindiTitle}</p>}
                        <p className="mt-1 text-sm text-slate-500">{s.passage ? s.passage.title : `${s.questions.length} item${s.questions.length === 1 ? '' : 's'}`}</p>
                        {finished && s.score !== null && <Badge tone="green">Best {s.score}/{s.maxScore}</Badge>}
                        {finished && s.score === null && <Badge tone="green">Done</Badge>}
                      </div>
                    </div>
                  </Card>
                </button>
              )
            })}
          </div>
          <p className="mt-4 text-xs text-slate-500">Writing, speaking, open questions and English → Hindi translations are checked by you against a model answer; they are marked as your own rating in your results.</p>
        </>
      )}
    </div>
  )
}
