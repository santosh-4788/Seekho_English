import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Bookmark, CircleCheck, GraduationCap, Search, ThumbsDown, ThumbsUp, WifiOff } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { useCachedApi, grammarPath } from '../../features/learn/offline'
import { useFavourites } from '../../features/learn/favourites'
import { markComplete, recordQuiz, usePracticeProgress, useSavedTerms } from '../../features/practice/progress'
import { scorePercent } from '../../features/learn/answers'
import type { GrammarSummary, GrammarTopic } from '../../services/types'
import { Badge, Card, EmptyState, ErrorState, Input, PageHeader, Skeleton, cx } from '../../components/ui'
import { BackLink, HindiToggle, ListenButton, useHindi } from '../practice/parts'
import { BookmarkButton, Line, McqQuiz, TypedExercise } from './components'

export const CATEGORY_LABEL: Record<string, { en: string; hi: string }> = {
  'parts-of-speech': { en: 'Parts of speech', hi: 'शब्द-भेद' },
  tenses: { en: 'Tenses', hi: 'काल' },
  verbs: { en: 'Verbs & verb forms', hi: 'क्रिया और उसके रूप' },
  sentences: { en: 'Sentences', hi: 'वाक्य' },
  transformation: { en: 'Changing sentences', hi: 'वाक्य परिवर्तन' },
  usage: { en: 'Correct usage', hi: 'सही प्रयोग' },
}
const CATEGORY_ORDER = Object.keys(CATEGORY_LABEL)
export const grammarKey = (slug: string) => `grammar/${slug}`

export function GrammarListPage() {
  const state = useCachedApi<GrammarSummary[]>('/api/grammar')
  const { progress } = useLearnProgress()
  const favourites = useFavourites()
  const hindi = useHindi()
  const [q, setQ] = useState('')
  const [onlyBookmarked, setOnlyBookmarked] = useState(false)

  const topics = useMemo(() => {
    const t = q.trim().toLowerCase()
    return (state.data ?? []).filter((g) =>
      (!t || g.title.toLowerCase().includes(t) || g.hindiTitle.includes(q.trim()) || g.summary.toLowerCase().includes(t)) &&
      (!onlyBookmarked || favourites.has('grammar', g.slug)))
  }, [state.data, q, onlyBookmarked, favourites])
  const done = (state.data ?? []).filter((g) => progress.has(grammarKey(g.slug))).length

  return (
    <div>
      <PageHeader title="Grammar Academy" subtitle={<>Every major grammar topic with Hindi explanation, rules, formulas, examples and practice.
        {hindi.show && <span className="block" lang="hi">हर विषय हिंदी व्याख्या, नियम, सूत्र, उदाहरण और अभ्यास के साथ।</span>}</>}
        actions={<HindiToggle {...hindi} />} />
      {state.fromCache && !state.loading && <OfflineNote />}
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search topics (e.g. tense, articles, संज्ञा)" className="pl-9" aria-label="Search grammar topics" />
        </div>
        <button onClick={() => setOnlyBookmarked((v) => !v)} aria-pressed={onlyBookmarked}
          className={cx('inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm font-medium ring-1', onlyBookmarked ? 'bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-900/30 dark:text-amber-200' : 'ring-slate-200 dark:ring-slate-700')}>
          <Bookmark className="h-4 w-4" />Bookmarked
        </button>
        {state.data && <span className="text-sm text-slate-500">{done}/{state.data.length} completed</span>}
      </div>

      {state.error && <ErrorState message={state.error} onRetry={state.retry} />}
      {!state.data && !state.error && <div className="grid gap-3 sm:grid-cols-2">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-24" />)}</div>}
      {state.data && topics.length === 0 && <EmptyState title="No topics match" icon={<Search className="h-8 w-8" />}>Try another word, or clear the bookmark filter.</EmptyState>}

      <div className="space-y-8">
        {CATEGORY_ORDER.map((cat) => {
          const list = topics.filter((g) => g.category === cat)
          if (list.length === 0) return null
          return (
            <section key={cat}>
              <h2 className="mb-3 font-semibold">{CATEGORY_LABEL[cat].en}{hindi.show && <span className="ml-2 text-sm font-normal text-slate-500" lang="hi">{CATEGORY_LABEL[cat].hi}</span>}</h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {list.map((g) => {
                  const p = progress.get(grammarKey(g.slug))
                  return (
                    <Link key={g.slug} to={`/grammar/${g.slug}`} className="group">
                      <Card className="h-full transition group-hover:-translate-y-0.5 group-hover:shadow-md">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-semibold">{g.title}</h3>
                          <span className="flex shrink-0 items-center gap-1">
                            {favourites.has('grammar', g.slug) && <Bookmark className="h-4 w-4 fill-amber-400 text-amber-500" aria-label="Bookmarked" />}
                            {p && <CircleCheck className="h-4 w-4 text-emerald-500" aria-label="Completed" />}
                          </span>
                        </div>
                        {hindi.show && <p className="text-xs text-slate-500" lang="hi">{g.hindiTitle}</p>}
                        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{g.summary}</p>
                        <div className="mt-3 flex gap-1.5"><Badge tone="brand">{g.level}</Badge>{p?.bestScorePercent != null && <Badge tone="green">Best {p.bestScorePercent}%</Badge>}</div>
                      </Card>
                    </Link>
                  )
                })}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}

export function GrammarTopicPage() {
  const { slug = '' } = useParams()
  const state = useCachedApi<GrammarTopic>(grammarPath(slug))
  const hindi = useHindi()
  const favourites = useFavourites()
  return (
    <div>
      <BackLink to="/grammar">Grammar Academy</BackLink>
      {state.error && <ErrorState message={state.error} onRetry={state.retry} />}
      {!state.data && !state.error && <div className="space-y-3"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-40" /></div>}
      {state.data && (
        <>
          <PageHeader title={state.data.title}
            subtitle={<>{hindi.show && <span className="block" lang="hi">{state.data.hindiTitle}</span>}
              <span className="mt-1 flex flex-wrap gap-1.5"><Badge tone="brand">{state.data.level}</Badge><Badge>{CATEGORY_LABEL[state.data.category]?.en ?? state.data.category}</Badge></span></>}
            actions={<><HindiToggle {...hindi} /><BookmarkButton type="grammar" itemKey={state.data.slug} favourites={favourites} /></>} />
          {state.fromCache && !state.loading && <OfflineNote />}
          <GrammarTopicView key={state.data.slug} topic={state.data} hindi={hindi.show} />
        </>
      )}
    </div>
  )
}

/** The full topic: Learn tab (explanation → examples) and Practice tab (MCQ test, fill-in, correction). */
export function GrammarTopicView({ topic, hindi, completionKeys = [] }: { topic: GrammarTopic; hindi: boolean; completionKeys?: string[] }) {
  const { engine } = useAuth()
  const toast = useToast()
  const saved = useSavedTerms()
  const { progress, refresh } = useLearnProgress()
  const [tab, setTab] = useState<'learn' | 'practice'>('learn')
  const b = topic.body
  const best = progress.get(grammarKey(topic.slug))?.bestScorePercent ?? null

  const finishQuiz = async (score: number, max: number) => {
    if (!engine) return
    try {
      await recordQuiz(engine, grammarKey(topic.slug), grammarKey(topic.slug), score, max)
      for (const k of [grammarKey(topic.slug), ...completionKeys]) await markComplete(engine, k, scorePercent(score, max))
      refresh()
      toast(score === max ? 'Perfect score!' : `Saved: ${score}/${max}`, 'success')
    } catch {
      toast('Could not save your result on this device', 'error')
    }
  }

  return (
    <>
      <div className="mb-5 inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800" role="tablist">
        {([['learn', 'Learn'], ['practice', 'Practice & test']] as const).map(([t, l]) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={cx('rounded-lg px-4 py-1.5 text-sm font-medium', tab === t ? 'bg-white shadow-sm dark:bg-slate-900' : 'text-slate-500')}>{l}</button>
        ))}
      </div>

      {tab === 'learn' ? (
        <div className="space-y-5">
          <Card>
            <p className="text-lg font-medium">{b.definition}</p>
            {hindi && <p className="mt-3 rounded-xl bg-brand-50/60 p-4 leading-relaxed dark:bg-brand-900/20" lang="hi">{b.hindiExplanation}</p>}
          </Card>
          <Card>
            <h2 className="text-lg font-semibold">Rules</h2>
            <ol className="mt-2 list-decimal space-y-2 pl-5">{b.rules.map((r, i) => <li key={i}>{r.en}{hindi && <span className="block text-sm text-slate-500" lang="hi">{r.hi}</span>}</li>)}</ol>
          </Card>
          <Card>
            <h2 className="text-lg font-semibold">Formulas</h2>
            <ul className="mt-2 space-y-2">
              {b.formulas.map((f, i) => (
                <li key={i} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                  <code className="font-mono text-sm font-semibold text-brand-700 dark:text-brand-300">{f.formula}</code>
                  <p className="mt-1 flex items-center gap-1 text-sm">{f.example}<ListenButton text={f.example} compact /></p>
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <h2 className="text-lg font-semibold">Examples</h2>
            {(['basic', 'intermediate', 'advanced'] as const).map((lvl) => (
              <div key={lvl} className="mt-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-brand-600">{lvl}</p>
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">{b.examples[lvl].map((x, i) => <Line key={i} x={x} hindi={hindi} saved={saved} collection="Daily English" />)}</ul>
              </div>
            ))}
          </Card>
          <Card>
            <h2 className="text-lg font-semibold">Correct vs incorrect</h2>
            <ul className="mt-3 space-y-3">
              {b.correctIncorrect.map((c, i) => (
                <li key={i} className="rounded-xl ring-1 ring-slate-200 p-3 dark:ring-slate-700">
                  <p className="flex items-start gap-2 text-rose-700 dark:text-rose-300"><ThumbsDown className="mt-0.5 h-4 w-4 shrink-0" /><span className="line-through decoration-rose-300">{c.incorrect}</span></p>
                  <p className="mt-1 flex items-start gap-2 font-medium text-emerald-700 dark:text-emerald-300"><ThumbsUp className="mt-0.5 h-4 w-4 shrink-0" />{c.correct}<ListenButton text={c.correct} compact /></p>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{c.why}</p>
                  {hindi && <p className="text-sm text-slate-500" lang="hi">{c.whyHindi}</p>}
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <h2 className="text-lg font-semibold">Use it every day</h2>
            <ul className="mt-1 divide-y divide-slate-100 dark:divide-slate-800">{b.dailyUse.map((x, i) => <Line key={i} x={x} hindi={hindi} saved={saved} collection="Daily English" />)}</ul>
          </Card>
          <div className="flex justify-end">
            <button onClick={() => { setTab('practice'); window.scrollTo({ top: 0, behavior: 'smooth' }) }}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand-600 px-5 font-medium text-white hover:bg-brand-700">
              <GraduationCap className="h-5 w-5" />Practise this topic
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <McqQuiz title="Test yourself" questions={b.exercises.mcq} hindi={hindi} onFinish={finishQuiz} best={best} />
          <Card>
            <h2 className="text-lg font-semibold">Fill in the blanks</h2>
            <div className="mt-3 space-y-3">
              {b.exercises.fillBlank.map((f) => (
                <TypedExercise key={f.id} label={f.sentence} prompt={f.sentence.replace('___', '_____')} answer={f.answer} accept={f.accept} hint={f.hint} explanation={f.explanation} />
              ))}
            </div>
          </Card>
          <Card>
            <h2 className="text-lg font-semibold">Correct the sentence</h2>
            <div className="mt-3 space-y-3">
              {b.exercises.correction.map((c) => (
                <TypedExercise key={c.id} label={`Correct: ${c.incorrect}`} prompt={<>Correct this: <span className="text-rose-700 dark:text-rose-300">{c.incorrect}</span></>}
                  answer={c.correct} accept={c.accept} explanation={c.explanation} />
              ))}
            </div>
          </Card>
        </div>
      )}
    </>
  )
}

export function OfflineNote() {
  return (
    <p className="mb-4 flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-900/30 dark:text-amber-100" role="status">
      <WifiOff className="h-4 w-4 shrink-0" />Showing the copy saved on this device.
    </p>
  )
}

/** Completed lessons / grammar topics (all progress records), as a Map. */
export function useLearnProgress() {
  const { progress, refresh } = usePracticeProgressAll()
  return { progress, refresh }
}

function usePracticeProgressAll() {
  const r = usePracticeProgress('')
  return { progress: r.progress ?? new Map(), refresh: r.refresh }
}
