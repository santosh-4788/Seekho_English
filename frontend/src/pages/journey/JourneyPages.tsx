import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft, ArrowRight, Bookmark, BookmarkCheck, BookOpen, Check, ChevronDown, CircleCheck, Clock, Flag, GraduationCap, Lock,
  Map as MapIcon, Mic, PartyPopper, PencilLine, PlayCircle, RotateCcw, Sparkles, Target, Trophy, X,
} from 'lucide-react'
import { api } from '../../services/api'
import { useToast } from '../../context/ToastContext'
import type { JourneyAttemptResult, JourneyBuild, JourneyCard, JourneyOverview, JourneySession, JourneySessionView, Mcq } from '../../services/types'
import { Badge, Button, Card, ErrorState, PageHeader, Skeleton, cx } from '../../components/ui'
import { BackLink, HindiToggle, ListenButton, ProgressBar, useHindi } from '../practice/parts'
import { Line, SectionView, TypedExercise } from '../learn/components'
import { useSavedTerms } from '../../features/practice/progress'
import { isCorrect } from '../../features/learn/answers'
import { browserConsentGiven, browserRecognitionSupported, giveBrowserConsent, recogniseInBrowser } from '../../features/speech/speech'

/** api() GET with loading / error / reload. */
function useApiData<T>(path: string) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<{ message: string; status?: number } | null>(null)
  const [n, setN] = useState(0)
  useEffect(() => {
    let live = true
    setError(null)
    api<T>(path).then((d) => { if (live) setData(d) }).catch((e) => { if (live) setError({ message: (e as Error).message, status: (e as { status?: number }).status }) })
    return () => { live = false }
  }, [path, n])
  return { data, error, reload: useCallback(() => setN((x) => x + 1), []) }
}

const sessionPath = (id: string) => `/journey/session/${id}`

function StatusIcon({ status, className }: { status: JourneyCard['status']; className?: string }) {
  const base = cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-full', className)
  if (status === 'completed') return <span className={cx(base, 'bg-emerald-500 text-white')} aria-label="Completed"><Check className="h-5 w-5" /></span>
  if (status === 'current') return <span className={cx(base, 'bg-brand-600 text-white ring-4 ring-brand-200 dark:ring-brand-900')} aria-label="Current session"><PlayCircle className="h-5 w-5" /></span>
  if (status === 'available') return <span className={cx(base, 'bg-white text-brand-700 ring-1 ring-brand-300 dark:bg-slate-800 dark:text-brand-300')} aria-label="Open"><PlayCircle className="h-5 w-5" /></span>
  return <span className={cx(base, 'bg-slate-100 text-slate-400 dark:bg-slate-800')} aria-label={status === 'locked' ? 'Locked' : 'Coming soon'}><Lock className="h-4 w-4" /></span>
}

// =====================================================================================================
// My Learning Journey
// =====================================================================================================
export function JourneyPage() {
  const hindi = useHindi()
  const { data, error, reload } = useApiData<JourneyOverview>('/api/journey')
  const [open, setOpen] = useState<number | null>(null)
  const current = data?.current ?? null
  useEffect(() => { if (data && open === null) setOpen(current?.level ?? 1) }, [data, current, open])
  const revise = useMemo(() => data?.levels.flatMap((l) => l.chapters.flatMap((c) => c.sessions)).filter((s) => s.markedRevision || s.bookmarked) ?? [], [data])

  return (
    <div>
      <PageHeader title="My Learning Journey"
        subtitle={<>Step by step from your first English letters to advanced English — one short session at a time.{hindi.show && <span className="block" lang="hi">पहले अक्षर से उन्नत अंग्रेज़ी तक, एक-एक छोटे सत्र में, क्रम से।</span>}</>}
        actions={<HindiToggle {...hindi} />} />
      {error && <ErrorState message={error.message} onRetry={reload} />}
      {!data && !error && <div className="space-y-3"><Skeleton className="h-40" /><Skeleton className="h-24" /><Skeleton className="h-24" /></div>}
      {data && (
        <div className="space-y-5">
          <Card className="overflow-hidden bg-gradient-to-br from-brand-600 to-teal-700 text-white">
            {current ? (
              <>
                <p className="text-sm text-white/80">{data.completed === 0 ? 'Start here' : 'Your next session'}{hindi.show && <span lang="hi"> · {data.completed === 0 ? 'यहाँ से शुरू कीजिए' : 'आपका अगला सत्र'}</span>}</p>
                <h2 className="mt-1 text-2xl font-bold">Session {current.number}: {current.title}</h2>
                {hindi.show && <p className="text-white/85" lang="hi">{current.hindiTitle}</p>}
                <p className="mt-1 text-sm text-white/80">Level {current.level} · {data.levels.find((l) => l.level === current.level)?.title}{current.minutes ? ` · about ${current.minutes} min` : ''}</p>
                <Link to={sessionPath(current.id)} className="mt-4 inline-flex h-12 items-center gap-2 rounded-xl bg-white px-5 font-semibold text-brand-700 shadow hover:bg-brand-50">
                  <PlayCircle className="h-5 w-5" />{current.attempts > 0 || data.completed > 0 ? 'Continue learning' : 'Start Session 1'}
                </Link>
              </>
            ) : (
              <>
                <h2 className="text-xl font-bold">{data.completed > 0 ? 'Well done — you have finished every session that is ready.' : 'Sessions are on their way.'}</h2>
                <p className="mt-1 text-sm text-white/85">New sessions are added level by level. Revise any completed session below while you wait.</p>
              </>
            )}
            <div className="mt-5 grid grid-cols-3 gap-2 text-center text-sm">
              <div className="rounded-xl bg-white/15 p-2"><p className="text-xl font-bold">{data.completed}</p><p className="text-white/80">Completed</p></div>
              <div className="rounded-xl bg-white/15 p-2"><p className="text-xl font-bold">{data.pending}</p><p className="text-white/80">Open now</p></div>
              <div className="rounded-xl bg-white/15 p-2"><p className="text-xl font-bold">{data.locked}</p><p className="text-white/80">Locked</p></div>
            </div>
            <div className="mt-3">
              <div className="h-2 overflow-hidden rounded-full bg-white/25"><div className="h-full rounded-full bg-amber-300" style={{ width: `${data.percent}%` }} /></div>
              <p className="mt-1 text-xs text-white/80">{data.percent}% of the whole journey ({data.completed} of {data.totalAll} sessions)</p>
            </div>
          </Card>

          <Card>
            <h2 className="flex items-center gap-2 font-semibold"><MapIcon className="h-5 w-5 text-brand-600" />How it works</h2>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-600 dark:text-slate-300">
              <li>Open the highlighted session. Read the lesson and tap <b>I have read this</b>.</li>
              <li>Do the practice{data.requirePractice ? '' : ' (optional)'}: fill in the blanks, choose answers, build sentences, translate and speak.</li>
              <li>Take the short test. Score <b>{data.passMark}%</b> or more to finish the session — you can retry as many times as you like.</li>
              <li>The next session then opens. Completed sessions stay open for revision.</li>
            </ol>
            {hindi.show && <p className="mt-2 text-sm text-slate-500" lang="hi">पाठ पढ़िए → अभ्यास कीजिए → छोटी परीक्षा में {data.passMark}% लाइए → अगला सत्र खुल जाएगा। पूरे किए सत्र दोहराने के लिए हमेशा खुले रहते हैं।</p>}
          </Card>

          {revise.length > 0 && (
            <Card>
              <h2 className="flex items-center gap-2 font-semibold"><Flag className="h-5 w-5 text-amber-500" />To revise and bookmarked</h2>
              <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
                {revise.map((s) => <SessionRow key={s.id} s={s} hindi={hindi.show} />)}
              </ul>
            </Card>
          )}

          <div className="space-y-3">
            {data.levels.map((l) => (
              <Card key={l.level} className="p-0">
                <button onClick={() => setOpen(open === l.level ? -1 : l.level)} aria-expanded={open === l.level}
                  className="flex w-full items-center gap-3 p-4 text-left sm:p-5">
                  <span className={cx('flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-lg font-bold',
                    l.completed === l.total ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                      : l.ready > 0 ? 'bg-brand-100 text-brand-700 dark:bg-brand-900/40 dark:text-brand-300' : 'bg-slate-100 text-slate-500 dark:bg-slate-800')}>{l.level}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">Level {l.level} – {l.title}</span>
                    {hindi.show && <span className="block text-sm text-slate-500" lang="hi">{l.hindiTitle}</span>}
                    <span className="mt-1 block"><ProgressBar done={l.completed} total={l.total} /></span>
                  </span>
                  <ChevronDown className={cx('h-5 w-5 shrink-0 text-slate-400 transition', open === l.level && 'rotate-180')} />
                </button>
                {open === l.level && (
                  <div className="border-t border-slate-100 px-4 pb-4 dark:border-slate-800 sm:px-5">
                    <p className="pt-3 text-sm text-slate-600 dark:text-slate-300">{l.description}{hindi.show && <span className="block text-slate-500" lang="hi">{l.hindiDescription}</span>}</p>
                    {l.ready === 0 && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-800 dark:bg-amber-900/20 dark:text-amber-200">The lessons for this level are being written. They will appear here when ready.</p>}
                    {l.chapters.map((c) => (
                      <div key={c.id} className="mt-4">
                        <p className="text-xs font-semibold uppercase tracking-wide text-brand-600">{c.title}{hindi.show && <span className="ml-2 font-normal normal-case text-slate-500" lang="hi">{c.hindiTitle}</span>}</p>
                        <ul className="mt-1 divide-y divide-slate-100 dark:divide-slate-800">{c.sessions.map((s) => <SessionRow key={s.id} s={s} hindi={hindi.show} />)}</ul>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            ))}
          </div>

          {data.recentScores.length > 0 && (
            <Card>
              <h2 className="flex items-center gap-2 font-semibold"><Trophy className="h-5 w-5 text-amber-500" />Recent test scores</h2>
              <ul className="mt-2 space-y-1 text-sm">
                {data.recentScores.map((r, i) => (
                  <li key={i} className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate">Session {r.number}: {r.title}</span>
                    <Badge tone={r.passed ? 'green' : 'amber'}>{r.percent}% {r.passed ? 'passed' : 'try again'}</Badge>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}
    </div>
  )
}

function SessionRow({ s, hindi }: { s: JourneyCard; hindi: boolean }) {
  const openable = s.status === 'completed' || s.status === 'current' || s.status === 'available'
  const body = (
    <>
      <StatusIcon status={s.status} />
      <span className="min-w-0 flex-1">
        <span className={cx('block font-medium', !openable && 'text-slate-400 dark:text-slate-500')}>{s.number}. {s.title}</span>
        {hindi && <span className="block text-xs text-slate-500" lang="hi">{s.hindiTitle}</span>}
        <span className="mt-0.5 flex flex-wrap gap-1">
          {s.status === 'current' && <Badge tone="brand">Current session</Badge>}
          {s.status === 'coming-soon' && <Badge>Coming soon</Badge>}
          {s.kind === 'assessment' && <Badge tone="amber">Level test</Badge>}
          {s.bestScore !== null && <Badge tone={s.status === 'completed' ? 'green' : 'slate'}>Best {s.bestScore}%</Badge>}
          {s.markedRevision && <Badge tone="amber">Revise</Badge>}
          {s.bookmarked && <Badge tone="brand">Bookmarked</Badge>}
        </span>
      </span>
      {openable && <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />}
    </>
  )
  return (
    <li>
      {openable
        ? <Link to={sessionPath(s.id)} className={cx('-mx-2 flex items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/60', s.status === 'current' && 'bg-brand-50/70 dark:bg-brand-900/20')}>{body}</Link>
        : <div className="flex items-center gap-3 py-2.5" title={s.status === 'locked' ? 'Finish the session before this one to open it.' : 'Coming soon'}>{body}</div>}
    </li>
  )
}

// =====================================================================================================
// One session: Learn → Practice → Test → Summary
// =====================================================================================================
type Step = 'learn' | 'practice' | 'test' | 'summary'

export function JourneySessionPage() {
  const { id = '' } = useParams()
  const hindi = useHindi()
  const toast = useToast()
  const { data, error, reload } = useApiData<JourneySessionView>(`/api/journey/sessions/${encodeURIComponent(id)}`)
  const [step, setStep] = useState<Step>('learn')
  const s = data?.session
  const assessment = s?.kind === 'assessment'

  useEffect(() => { window.scrollTo({ top: 0 }) }, [id, step])
  useEffect(() => {
    if (!data) return
    // Land where the learner left off.
    const p = data.progress
    setStep(data.card.status === 'completed' || assessment ? (assessment && data.card.status !== 'completed' ? 'test' : 'learn')
      : !p.learnedAt ? 'learn' : data.requirePractice && !p.practiceDoneAt ? 'practice' : 'test')
  }, [data?.session.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const flag = async (body: { bookmarked?: boolean; markedRevision?: boolean }) => {
    try { await api(`/api/journey/sessions/${id}/flags`, { method: 'PUT', body }); reload() } catch (e) { toast((e as Error).message, 'error') }
  }

  if (error) return <div><BackLink to="/journey">My Learning Journey</BackLink><ErrorState message={error.message} onRetry={error.status === 403 ? undefined : reload} /></div>
  if (!data || !s) return <div className="space-y-3"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-64" /></div>

  const p = data.progress
  const learned = !!p.learnedAt || assessment
  const practised = assessment || !data.requirePractice || !!p.practiceDoneAt
  const steps: { key: Step; label: string; done: boolean; enabled: boolean }[] = assessment
    ? [{ key: 'learn', label: 'About', done: true, enabled: true }, { key: 'test', label: 'Test', done: !!p.passedAt, enabled: true }, { key: 'summary', label: 'Summary', done: !!p.passedAt, enabled: true }]
    : [
      { key: 'learn', label: 'Learn', done: learned, enabled: true },
      { key: 'practice', label: 'Practice', done: !!p.practiceDoneAt, enabled: learned || !!p.passedAt },
      { key: 'test', label: 'Test', done: !!p.passedAt, enabled: (learned && practised) || !!p.passedAt },
      { key: 'summary', label: 'Summary', done: !!p.passedAt, enabled: true },
    ]

  return (
    <div>
      <BackLink to="/journey">My Learning Journey</BackLink>
      <PageHeader title={<>Session {s.number}: {s.title}</>}
        subtitle={<>
          {hindi.show && <span className="block" lang="hi">{s.hindiTitle}</span>}
          <span className="mt-1 flex flex-wrap items-center gap-1.5">
            <Badge tone="brand">Level {data.level.level} · {data.level.title}</Badge>
            <Badge>{data.chapter.title}</Badge>
            {s.minutes && <Badge><Clock className="mr-1 inline h-3 w-3" />{s.minutes} min</Badge>}
            {data.card.status === 'completed' && <Badge tone="green"><CircleCheck className="mr-1 inline h-3 w-3" />Completed · best {p.bestScore}%</Badge>}
          </span>
        </>}
        actions={<>
          <HindiToggle {...hindi} />
          <Button variant="secondary" size="sm" aria-pressed={data.card.bookmarked} onClick={() => void flag({ bookmarked: !data.card.bookmarked })}>
            {data.card.bookmarked ? <BookmarkCheck className="h-4 w-4 text-brand-600" /> : <Bookmark className="h-4 w-4" />}{data.card.bookmarked ? 'Bookmarked' : 'Bookmark'}
          </Button>
          <Button variant="secondary" size="sm" aria-pressed={data.card.markedRevision} onClick={() => void flag({ markedRevision: !data.card.markedRevision })}>
            <Flag className={cx('h-4 w-4', data.card.markedRevision && 'text-amber-500')} />{data.card.markedRevision ? 'Marked for revision' : 'Mark for revision'}
          </Button>
        </>} />

      <nav aria-label="Session steps" className="mb-5 grid gap-2" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((x, i) => (
          <button key={x.key} disabled={!x.enabled} onClick={() => setStep(x.key)} aria-current={step === x.key ? 'step' : undefined}
            className={cx('flex flex-col items-center gap-1 rounded-xl px-1 py-2 text-xs font-semibold ring-1 transition sm:text-sm',
              step === x.key ? 'bg-brand-600 text-white ring-brand-600' : x.done ? 'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-900/20 dark:text-emerald-300 dark:ring-emerald-800'
                : x.enabled ? 'bg-white ring-slate-200 dark:bg-slate-900 dark:ring-slate-700' : 'bg-slate-50 text-slate-400 ring-slate-100 dark:bg-slate-900 dark:ring-slate-800')}>
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-black/5 dark:bg-white/10">{x.done ? <Check className="h-4 w-4" /> : x.enabled ? i + 1 : <Lock className="h-3.5 w-3.5" />}</span>
            {x.label}
          </button>
        ))}
      </nav>

      {step === 'learn' && (assessment
        ? <AssessmentIntro s={s} hindi={hindi.show} passMark={data.passMark} onStart={() => setStep('test')} />
        : <LearnStep s={s} recap={data.recap ?? null} hindi={hindi.show} learned={!!p.learnedAt} onLearned={async () => {
          try { if (!p.learnedAt) await api(`/api/journey/sessions/${id}/learned`, { method: 'POST' }); reload(); setStep('practice') } catch (e) { toast((e as Error).message, 'error') }
        }} />)}
      {step === 'practice' && !assessment && <PracticeStep key={s.id} s={s} hindi={hindi.show} done={!!p.practiceDoneAt} required={data.requirePractice} onDone={async (correct, total) => {
        try { await api(`/api/journey/sessions/${id}/practice`, { method: 'POST', body: { correct, total } }); reload() } catch (e) { toast((e as Error).message, 'error') }
      }} onNext={() => setStep('test')} />}
      {step === 'test' && <TestStep key={s.id} view={data} hindi={hindi.show} onSubmitted={reload} onRevise={() => setStep('learn')} onSummary={() => setStep('summary')} />}
      {step === 'summary' && <SummaryStep view={data} hindi={hindi.show} />}

      <SessionNav view={data} />
    </div>
  )
}

function SessionNav({ view }: { view: JourneySessionView }) {
  const navigate = useNavigate()
  const nextOpen = view.card.status === 'completed' && view.next && view.next.ready
  return (
    <nav className="mt-8 grid grid-cols-1 gap-2 border-t border-slate-100 pt-4 dark:border-slate-800 sm:grid-cols-3">
      {view.prev ? <Button variant="secondary" onClick={() => navigate(sessionPath(view.prev!.id))}><ArrowLeft className="h-4 w-4" />Previous session</Button> : <span className="hidden sm:block" />}
      <Button variant="ghost" onClick={() => navigate('/journey')}><MapIcon className="h-4 w-4" />Back to Learning Journey</Button>
      {view.next && (
        <Button disabled={!nextOpen} onClick={() => navigate(sessionPath(view.next!.id))} title={nextOpen ? undefined : 'Pass this session\'s test to open the next session.'}>
          {!nextOpen && <Lock className="h-4 w-4" />}Next session<ArrowRight className="h-4 w-4" />
        </Button>
      )}
    </nav>
  )
}

function Block({ icon, title, hi, hindi, children, tone = 'brand' }: { icon: ReactNode; title: string; hi?: string; hindi: boolean; children: ReactNode; tone?: 'brand' | 'amber' | 'rose' | 'emerald' }) {
  const tones = { brand: 'text-brand-600', amber: 'text-amber-600', rose: 'text-rose-600', emerald: 'text-emerald-600' }
  return (
    <Card>
      <h2 className="flex items-center gap-2 text-lg font-semibold"><span className={tones[tone]}>{icon}</span>{title}{hindi && hi && <span className="text-sm font-normal text-slate-500" lang="hi">· {hi}</span>}</h2>
      <div className="mt-3">{children}</div>
    </Card>
  )
}

function LearnStep({ s, recap, hindi, learned, onLearned }: { s: JourneySession; recap: JourneySessionView['recap']; hindi: boolean; learned: boolean; onLearned: () => Promise<void> }) {
  const saved = useSavedTerms()
  const [busy, setBusy] = useState(false)
  return (
    <div className="space-y-4">
      {recap && (
        <Card className="bg-amber-50/70 dark:bg-amber-900/10">
          <p className="flex items-center gap-2 text-sm font-semibold text-amber-800 dark:text-amber-200"><RotateCcw className="h-4 w-4" />Quick recap — Session {recap.number}: {recap.title}{hindi && <span className="font-normal" lang="hi"> · पिछले सत्र की याद</span>}</p>
          <ul className="mt-2 space-y-1 text-sm">{recap.points.map((x, i) => <li key={i} className="flex items-start gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /><span>{x.en}{hindi && <span className="block text-slate-500" lang="hi">{x.hi}</span>}</span></li>)}</ul>
        </Card>
      )}
      {s.objective && (
        <Card className="bg-gradient-to-br from-brand-50 to-white dark:from-brand-900/30 dark:to-slate-900">
          <p className="flex items-start gap-2 font-medium"><Target className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" /><span>{s.objective.en}</span></p>
          {hindi && <p className="mt-1 pl-7 text-sm text-slate-600 dark:text-slate-300" lang="hi">{s.objective.hi}</p>}
        </Card>
      )}
      {s.explanation && (
        <Block icon={<BookOpen className="h-5 w-5" />} title="Let us understand" hi="आइए समझें" hindi={hindi}>
          <p className="whitespace-pre-line leading-relaxed">{s.explanation.en}</p>
          {hindi && <p className="mt-3 whitespace-pre-line rounded-xl bg-slate-50 p-3 text-sm leading-relaxed dark:bg-slate-800/60" lang="hi">{s.explanation.hi}</p>}
        </Block>
      )}
      {s.rules && s.rules.length > 0 && (
        <Block icon={<GraduationCap className="h-5 w-5" />} title="Important rules" hi="ज़रूरी नियम" hindi={hindi}>
          <ol className="list-decimal space-y-2 pl-5">{s.rules.map((r, i) => <li key={i}>{r.en}{hindi && <span className="block text-sm text-slate-500" lang="hi">{r.hi}</span>}</li>)}</ol>
        </Block>
      )}
      {s.formula && s.formula.length > 0 && (
        <Block icon={<Sparkles className="h-5 w-5" />} title="Formula" hi="सूत्र" hindi={hindi}>
          <div className="space-y-2">{s.formula.map((f, i) => (
            <div key={i} className="rounded-xl bg-brand-50 p-3 font-mono text-sm font-semibold text-brand-900 dark:bg-brand-900/30 dark:text-brand-100">
              {f.en}{hindi && f.hi && <span className="mt-1 block font-sans text-sm font-normal text-slate-600 dark:text-slate-300" lang="hi">{f.hi}</span>}
            </div>
          ))}</div>
        </Block>
      )}
      {s.sections?.map((x, i) => <SectionView key={i} s={x} hindi={hindi} saved={saved} collection={`Journey · Session ${s.number}`} />)}
      {s.examples && s.examples.length > 0 && (
        <Block icon={<CircleCheck className="h-5 w-5" />} title="Examples" hi="उदाहरण" hindi={hindi} tone="emerald">
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">{s.examples.map((x, i) => <Line key={i} x={x} hindi={hindi} saved={saved} collection={`Journey · Session ${s.number}`} />)}</ul>
        </Block>
      )}
      {s.mistakes && s.mistakes.length > 0 && (
        <Block icon={<X className="h-5 w-5" />} title="Common mistakes" hi="आम गलतियाँ" hindi={hindi} tone="rose">
          <ul className="space-y-3">{s.mistakes.map((m, i) => (
            <li key={i} className="rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
              <p className="flex items-start gap-1.5 text-rose-700 line-through decoration-rose-400 dark:text-rose-300"><X className="mt-0.5 h-4 w-4 shrink-0 no-underline" />{m.wrong}</p>
              <p className="mt-1 flex items-start gap-1.5 font-medium text-emerald-700 dark:text-emerald-300"><Check className="mt-0.5 h-4 w-4 shrink-0" />{m.right}</p>
              <p className="mt-1 text-slate-600 dark:text-slate-300">{m.en}</p>
              {hindi && <p className="text-slate-500" lang="hi">{m.hi}</p>}
            </li>
          ))}</ul>
        </Block>
      )}
      <Card className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-600 dark:text-slate-300">{learned ? 'You have read this lesson. Go on to the practice.' : 'Read everything above, listen to the examples, then continue.'}{hindi && <span className="block text-slate-500" lang="hi">{learned ? 'आपने यह पाठ पढ़ लिया है। अब अभ्यास कीजिए।' : 'ऊपर सब पढ़िए, उदाहरण सुनिए, फिर आगे बढ़िए।'}</span>}</p>
        <Button size="lg" loading={busy} onClick={async () => { setBusy(true); try { await onLearned() } finally { setBusy(false) } }}>
          {learned ? 'Go to practice' : 'I have read this'}<ArrowRight className="h-4 w-4" />
        </Button>
      </Card>
    </div>
  )
}

function AssessmentIntro({ s, hindi, passMark, onStart }: { s: JourneySession; hindi: boolean; passMark: number; onStart: () => void }) {
  return (
    <Card className="space-y-3">
      {s.objective && <p className="flex items-start gap-2 font-medium"><Target className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" /><span>{s.objective.en}{hindi && <span className="block text-sm font-normal text-slate-500" lang="hi">{s.objective.hi}</span>}</span></p>}
      {s.explanation && <p className="whitespace-pre-line text-sm leading-relaxed">{s.explanation.en}{hindi && <span className="mt-2 block text-slate-500" lang="hi">{s.explanation.hi}</span>}</p>}
      <p className="text-sm text-slate-600 dark:text-slate-300">{s.test.length} questions · pass mark {passMark}% · you can retry.</p>
      <Button size="lg" onClick={onStart}><PencilLine className="h-4 w-4" />Start the test</Button>
    </Card>
  )
}

// ------------------------------------------------------------------ practice
function PracticeStep({ s, hindi, done, required, onDone, onNext }: {
  s: JourneySession; hindi: boolean; done: boolean; required: boolean; onDone: (correct: number, total: number) => Promise<void>; onNext: () => void
}) {
  const [results, setResults] = useState<Record<string, boolean>>({})
  const record = (key: string, ok: boolean, miss?: { prompt: string; correct: string; explanation?: string; options?: string[]; answer?: number }) => {
    setResults((r) => (key in r ? r : { ...r, [key]: ok }))
    // A wrong first try goes to My mistakes, so it comes back for revision.
    if (!ok && miss && !(key in results)) void api('/api/mistakes', { method: 'POST', body: { source: 'journey', key: `${s.id}:${key}`, ...miss } }).catch(() => {})
  }
  const keys = [...(s.fill ?? []).map((x) => `f:${x.id}`), ...(s.mcq ?? []).map((x) => `m:${x.id}`), ...(s.build ?? []).map((x) => `b:${x.id}`), ...(s.translate ?? []).map((x) => `t:${x.id}`)]
  const tried = keys.filter((k) => k in results).length
  const correct = keys.filter((k) => results[k]).length
  const all = keys.length > 0 && tried === keys.length
  const [reported, setReported] = useState(done)
  useEffect(() => { if (all && !reported) { setReported(true); void onDone(correct, keys.length) } }, [all, reported, correct, keys.length, onDone])

  return (
    <div className="space-y-4">
      <Card className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-10">
        <p className="text-sm font-medium">{all ? `Practice done — ${correct} of ${keys.length} right first time.` : `Try every exercise (${tried}/${keys.length}). Mistakes are fine — practice is for learning.`}</p>
        <div className="mt-2"><ProgressBar done={tried} total={keys.length} /></div>
      </Card>
      {s.fill && s.fill.length > 0 && (
        <Block icon={<PencilLine className="h-5 w-5" />} title="Fill in the blanks" hi="खाली जगह भरिए" hindi={hindi}>
          <div className="space-y-3">{s.fill.map((f) => (
            <TypedExercise key={f.id} label={f.sentence} answer={f.answer} accept={f.accept} explanation={f.explanation} hint={f.hint}
              prompt={f.sentence.replace('___', '_____')} onResult={(ok) => record(`f:${f.id}`, ok, { prompt: f.sentence, correct: f.answer, explanation: f.explanation })} />
          ))}</div>
        </Block>
      )}
      {s.mcq && s.mcq.length > 0 && (
        <Block icon={<CircleCheck className="h-5 w-5" />} title="Choose the right answer" hi="सही जवाब चुनिए" hindi={hindi}>
          <div className="space-y-4">{s.mcq.map((q, i) => <PracticeMcq key={q.id} q={q} n={i + 1} hindi={hindi} onResult={(ok) => record(`m:${q.id}`, ok, { prompt: q.question, correct: q.options[q.answer], explanation: q.explanation, options: q.options, answer: q.answer })} />)}</div>
        </Block>
      )}
      {s.build && s.build.length > 0 && (
        <Block icon={<Sparkles className="h-5 w-5" />} title="Build the sentence" hi="शब्दों से वाक्य बनाइए" hindi={hindi}>
          <div className="space-y-3">{s.build.map((b) => <WordBuilder key={b.id} b={b} onResult={(ok) => record(`b:${b.id}`, ok, { prompt: 'Put the words in order: ' + b.words.join(' / '), correct: b.answer, explanation: b.explanation })} />)}</div>
        </Block>
      )}
      {s.translate && s.translate.length > 0 && (
        <Block icon={<BookOpen className="h-5 w-5" />} title="Translate into English" hi="अंग्रेज़ी में अनुवाद कीजिए" hindi={hindi}>
          <div className="space-y-3">{s.translate.map((x) => (
            <TypedExercise key={x.id} label={x.hi} answer={x.answer} accept={x.accept} explanation={x.explanation}
              prompt={<span lang="hi">{x.hi}</span>} onResult={(ok) => record(`t:${x.id}`, ok, { prompt: x.hi, correct: x.answer, explanation: x.explanation })} />
          ))}</div>
        </Block>
      )}
      {s.speak && s.speak.length > 0 && (
        <Block icon={<Mic className="h-5 w-5" />} title="Speaking practice" hi="बोलने का अभ्यास" hindi={hindi}>
          <p className="mb-2 text-sm text-slate-500">Listen, then say each sentence aloud. Where your browser supports it, tap the microphone to see which words it heard.</p>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">{s.speak.map((x, i) => <SpeakLine key={i} en={x.en} hi={x.hi} hindi={hindi} />)}</ul>
        </Block>
      )}
      <Card className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-600 dark:text-slate-300">{all || done ? 'Well done. Now take the session test.' : required ? 'Try every exercise above to open the test.' : 'Practice is optional for this journey — you can take the test now.'}</p>
        <Button size="lg" disabled={required && !(all || done)} onClick={onNext}>Go to the test<ArrowRight className="h-4 w-4" /></Button>
      </Card>
    </div>
  )
}

function PracticeMcq({ q, n, hindi, onResult }: { q: Mcq; n: number; hindi: boolean; onResult: (ok: boolean) => void }) {
  const [picked, setPicked] = useState<number | null>(null)
  return (
    <div>
      <p className="font-medium">{n}. {q.question}</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label={q.question}>
        {q.options.map((o, oi) => {
          const show = picked !== null
          return (
            <button key={oi} role="radio" aria-checked={picked === oi} disabled={show} onClick={() => { setPicked(oi); onResult(oi === q.answer) }}
              className={cx('rounded-xl px-4 py-2.5 text-left text-sm ring-1 transition',
                show && oi === q.answer ? 'bg-emerald-50 ring-emerald-400 dark:bg-emerald-900/30' : show && picked === oi ? 'bg-rose-50 ring-rose-400 dark:bg-rose-900/30'
                  : 'ring-slate-200 hover:bg-slate-50 dark:ring-slate-700 dark:hover:bg-slate-800')}>{o}</button>
          )
        })}
      </div>
      {picked !== null && (
        <p className={cx('mt-2 text-sm', picked === q.answer ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300')}>
          {picked === q.answer ? 'Correct. ' : `Answer: ${q.options[q.answer]}. `}{q.explanation}
          {hindi && q.explanationHindi && <span className="block text-slate-500" lang="hi">{q.explanationHindi}</span>}
        </p>
      )}
    </div>
  )
}

/** Tap the words in the right order. */
function WordBuilder({ b, onResult }: { b: JourneyBuild; onResult: (ok: boolean) => void }) {
  const [chosen, setChosen] = useState<number[]>([])
  const [result, setResult] = useState<boolean | null>(null)
  const sentence = chosen.map((i) => b.words[i]).join(' ')
  const check = () => { const ok = isCorrect(sentence, b.answer, b.accept); if (result === null) onResult(ok); setResult(ok) }
  return (
    <div className="rounded-xl p-4 ring-1 ring-slate-200 dark:ring-slate-700">
      <div className="flex min-h-12 flex-wrap items-center gap-1.5 rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60" aria-live="polite">
        {chosen.length === 0 && <span className="text-sm text-slate-400">Tap the words below in the right order</span>}
        {chosen.map((i, k) => (
          <button key={k} onClick={() => { if (result !== true) { setChosen((c) => c.filter((_, j) => j !== k)); setResult(null) } }}
            className="rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white">{b.words[i]}</button>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {b.words.map((w, i) => (
          <button key={i} disabled={chosen.includes(i) || result === true} onClick={() => { setChosen((c) => [...c, i]); setResult(null) }}
            className="rounded-lg bg-white px-3 py-1.5 text-sm font-medium ring-1 ring-slate-300 disabled:opacity-30 dark:bg-slate-900 dark:ring-slate-600">{w}</button>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" disabled={chosen.length !== b.words.length || result === true} onClick={check}>Check</Button>
        {chosen.length > 0 && result !== true && <Button size="sm" variant="ghost" onClick={() => { setChosen([]); setResult(null) }}><RotateCcw className="h-4 w-4" />Clear</Button>}
      </div>
      {result !== null && (
        <div className={cx('mt-2 rounded-lg p-2.5 text-sm', result ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-900/20 dark:text-emerald-100' : 'bg-slate-50 dark:bg-slate-800/60')} role="status">
          <p className="font-semibold">{result ? 'Correct!' : 'Not quite. The answer is:'}</p>
          <p className="mt-1 flex items-center gap-1.5"><Check className="h-4 w-4 shrink-0 text-emerald-600" />{b.answer}<ListenButton text={b.answer} compact /></p>
          <p className="mt-1 text-slate-600 dark:text-slate-300">{b.explanation}</p>
        </div>
      )}
    </div>
  )
}

function SpeakLine({ en, hi, hindi }: { en: string; hi: string; hindi: boolean }) {
  const [heard, setHeard] = useState<string | null>(null)
  const [listening, setListening] = useState(false)
  const toast = useToast()
  const target = en.toLowerCase().replace(/[^a-z' ]/g, ' ').split(/\s+/).filter(Boolean)
  const got = new Set((heard ?? '').toLowerCase().replace(/[^a-z' ]/g, ' ').split(/\s+/).filter(Boolean))
  const mic = async () => {
    if (!browserConsentGiven()) {
      if (!window.confirm('Speech recognition is done by your browser. Some browsers (for example Chrome) send the audio to their maker to turn it into text. Continue?')) return
      giveBrowserConsent(true)
    }
    setListening(true)
    try { setHeard(await recogniseInBrowser().promise) } catch { toast('Could not hear you. Check the microphone permission and try again.', 'error') } finally { setListening(false) }
  }
  return (
    <li className="py-2">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1"><p className="font-medium">{en}</p>{hindi && <p className="text-sm text-slate-500" lang="hi">{hi}</p>}</div>
        <ListenButton text={en} compact />
        {browserRecognitionSupported && <button onClick={() => void mic()} disabled={listening} aria-label="Say it" className={cx('rounded-full p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800', listening && 'animate-pulse text-rose-600')}><Mic className="h-4 w-4" /></button>}
      </div>
      {heard !== null && (
        <p className="mt-1 text-sm">Heard: “{heard || '…'}” — {target.map((w, i) => <span key={i} className={cx('mr-1', got.has(w) ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-600 underline')}>{w}</span>)}</p>
      )}
    </li>
  )
}

// ------------------------------------------------------------------ test
function TestStep({ view, hindi, onSubmitted, onRevise, onSummary }: { view: JourneySessionView; hindi: boolean; onSubmitted: () => void; onRevise: () => void; onSummary: () => void }) {
  const s = view.session
  const toast = useToast()
  const navigate = useNavigate()
  const [picked, setPicked] = useState<(number | null)[]>(() => s.test.map(() => null))
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<JourneyAttemptResult | null>(null)
  const all = picked.every((p) => p !== null)
  const submit = async () => {
    setBusy(true)
    try {
      const r = await api<JourneyAttemptResult>(`/api/journey/sessions/${s.id}/attempt`, { method: 'POST', body: { answers: picked } })
      setResult(r)
      onSubmitted()   // refresh the steps, scores and attempts list
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (e) { toast((e as Error).message, 'error') } finally { setBusy(false) }
  }
  const previous = view.progress.attempts

  return (
    <div className="space-y-4">
      {result && (
        <Card className={cx(result.passed ? 'bg-emerald-50 ring-emerald-200 dark:bg-emerald-900/20' : 'bg-amber-50 ring-amber-200 dark:bg-amber-900/20')}>
          <p className="flex items-center gap-2 text-xl font-bold">{result.passed ? <PartyPopper className="h-6 w-6 text-emerald-600" /> : <RotateCcw className="h-6 w-6 text-amber-600" />}
            {result.attempt.percent}% — {result.passed ? 'Passed!' : `You need ${result.passMark}% to pass.`}</p>
          <p className="mt-1 text-sm">{result.attempt.score} of {result.attempt.max} correct.
            {result.passed ? (result.next?.ready ? ` Session ${result.next.number} is now open.` : ' Well done!') : ' Read the explanations below, revise the lesson, then try again.'}</p>
          {hindi && <p className="text-sm text-slate-600 dark:text-slate-300" lang="hi">{result.passed ? 'बहुत बढ़िया! आप पास हो गए।' : `पास होने के लिए ${result.passMark}% चाहिए। नीचे की व्याख्या पढ़िए, पाठ दोहराइए और फिर कोशिश कीजिए।`}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {result.passed && result.next?.ready && <Button onClick={() => navigate(sessionPath(result.next!.id))}>Next session<ArrowRight className="h-4 w-4" /></Button>}
            {result.passed && <Button variant="secondary" onClick={onSummary}>Session summary</Button>}
            {!result.passed && s.kind !== 'assessment' && <Button variant="secondary" onClick={onRevise}><BookOpen className="h-4 w-4" />Revise the lesson</Button>}
            {!result.passed && <Button onClick={() => { setResult(null); setPicked(s.test.map(() => null)); window.scrollTo({ top: 0 }) }}><RotateCcw className="h-4 w-4" />Try again</Button>}
          </div>
        </Card>
      )}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{s.kind === 'assessment' ? 'Level test' : 'Session test'}</h2>
          <span className="text-sm text-slate-500">Pass mark {view.passMark}%{view.progress.bestScore !== null && ` · your best ${view.progress.bestScore}%`}</span>
        </div>
        <ol className="mt-4 space-y-5">
          {s.test.map((q, qi) => {
            const r = result?.results[qi]
            return (
              <li key={q.id}>
                <p className="font-medium">{qi + 1}. {q.question}</p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label={q.question}>
                  {q.options.map((o, oi) => {
                    const chosen = picked[qi] === oi
                    return (
                      <button key={oi} role="radio" aria-checked={chosen} disabled={!!result} onClick={() => setPicked((p) => p.map((v, i) => (i === qi ? oi : v)))}
                        className={cx('rounded-xl px-4 py-2.5 text-left text-sm ring-1 transition',
                          result && oi === q.answer ? 'bg-emerald-50 ring-emerald-400 dark:bg-emerald-900/30'
                            : result && chosen ? 'bg-rose-50 ring-rose-400 dark:bg-rose-900/30'
                              : chosen ? 'bg-brand-50 ring-brand-400 dark:bg-brand-900/30' : 'ring-slate-200 hover:bg-slate-50 dark:ring-slate-700 dark:hover:bg-slate-800')}>{o}</button>
                    )
                  })}
                </div>
                {r && (
                  <p className={cx('mt-2 text-sm', r.correct ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300')}>
                    {r.correct ? 'Correct. ' : `Answer: ${q.options[q.answer]}. `}{q.explanation}
                    {hindi && q.explanationHindi && <span className="block text-slate-500" lang="hi">{q.explanationHindi}</span>}
                  </p>
                )}
              </li>
            )
          })}
        </ol>
        {!result && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <p className="text-sm text-slate-500">{all ? 'Ready to check.' : `Answer every question (${picked.filter((p) => p !== null).length}/${s.test.length}).`}</p>
            <Button size="lg" disabled={!all} loading={busy} onClick={() => void submit()}>Submit test</Button>
          </div>
        )}
      </Card>
      {previous.length > 0 && (
        <Card>
          <h2 className="font-semibold">Previous attempts</h2>
          <ul className="mt-2 space-y-1 text-sm">{previous.slice(0, 8).map((a) => (
            <li key={a.id} className="flex justify-between gap-2"><span>{new Date(a.at).toLocaleString()}</span><Badge tone={a.passed ? 'green' : 'amber'}>{a.percent}%</Badge></li>
          ))}</ul>
        </Card>
      )}
    </div>
  )
}

function SummaryStep({ view, hindi }: { view: JourneySessionView; hindi: boolean }) {
  const s = view.session
  const done = view.card.status === 'completed'
  return (
    <div className="space-y-4">
      <Card className={done ? 'bg-emerald-50 dark:bg-emerald-900/20' : ''}>
        <h2 className="flex items-center gap-2 text-lg font-semibold">{done ? <PartyPopper className="h-5 w-5 text-emerald-600" /> : <Target className="h-5 w-5 text-brand-600" />}
          {done ? `Session ${s.number} completed — best score ${view.progress.bestScore}%` : 'Session summary'}</h2>
        {!done && <p className="mt-1 text-sm text-slate-500">Pass the test to complete this session.</p>}
        {s.summary && s.summary.length > 0 && (
          <ul className="mt-3 space-y-2">{s.summary.map((x, i) => (
            <li key={i} className="flex items-start gap-2"><CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /><span>{x.en}{hindi && <span className="block text-sm text-slate-500" lang="hi">{x.hi}</span>}</span></li>
          ))}</ul>
        )}
      </Card>
      {(s.related?.lessons?.length ?? 0) + (s.related?.grammar?.length ?? 0) > 0 && (
        <Card>
          <h2 className="font-semibold">Want more?</h2>
          <div className="mt-2 flex flex-wrap gap-2">
            {s.related?.lessons?.map((l) => <Link key={l} to={`/learn/${l}`} className="rounded-lg bg-slate-100 px-3 py-1.5 text-sm hover:bg-brand-50 dark:bg-slate-800">Lesson: {l.replace(/-/g, ' ')}</Link>)}
            {s.related?.grammar?.map((g) => <Link key={g} to={`/grammar/${g}`} className="rounded-lg bg-slate-100 px-3 py-1.5 text-sm hover:bg-brand-50 dark:bg-slate-800">Grammar: {g.replace(/-/g, ' ')}</Link>)}
          </div>
        </Card>
      )}
    </div>
  )
}
