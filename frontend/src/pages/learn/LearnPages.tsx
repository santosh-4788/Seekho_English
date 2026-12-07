import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, BookOpen, CircleCheck, Clock, CloudDownload, PlayCircle, RefreshCw } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { allLessons, downloadLevel, lessonPath, levelDownloadState, useCachedApi, useSavedContent } from '../../features/learn/offline'
import { useFavourites } from '../../features/learn/favourites'
import { markComplete, recordQuiz, useSavedTerms } from '../../features/practice/progress'
import { scorePercent } from '../../features/learn/answers'
import type { CefrLevel, Curriculum, Lesson, LevelInfo } from '../../services/types'
import { Badge, Button, Card, ErrorState, PageHeader, Skeleton, cx } from '../../components/ui'
import { BackLink, HindiToggle, ProgressBar, useHindi } from '../practice/parts'
import { BookmarkButton, McqQuiz, PracticeSet, SectionView } from './components'
import { GrammarTopicView, OfflineNote, useLearnProgress } from './GrammarPages'

export const lessonKey = (slug: string) => `lesson/${slug}`
const LEVEL_FOR_CEFR: Record<CefrLevel, string> = { PreA1: 'absolute-beginner', A1: 'beginner', A2: 'elementary', B1: 'intermediate', B2: 'advanced', C1: 'expert', C2: 'expert' }

export function LearnPage() {
  const { user, engine, offline } = useAuth()
  const toast = useToast()
  const state = useCachedApi<Curriculum>('/api/curriculum')
  const { progress } = useLearnProgress()
  const { saved, refresh: refreshSaved } = useSavedContent()
  const hindi = useHindi()
  const [levelSlug, setLevelSlug] = useState<string | null>(null)
  const [downloading, setDownloading] = useState<{ done: number; total: number } | null>(null)

  const userLevel = user ? LEVEL_FOR_CEFR[user.profile.currentLevel] : 'absolute-beginner'
  const level = state.data?.levels.find((l) => l.slug === (levelSlug ?? userLevel)) ?? state.data?.levels[0]

  const next = useMemo(() => {
    if (!state.data) return null
    const list = allLessons(state.data)
    const start = Math.max(0, list.findIndex((l) => l.level.slug === userLevel))
    return [...list.slice(start), ...list.slice(0, start)].find((l) => !progress.has(lessonKey(l.slug))) ?? null
  }, [state.data, progress, userLevel])

  const download = async (lv: LevelInfo) => {
    if (!engine) return
    try {
      await downloadLevel(engine, lv, (done, total) => setDownloading({ done, total }))
      toast(`${lv.title} is saved on this device`, 'success')
    } catch (e) {
      toast((e as Error).message || 'Download failed', 'error')
    } finally {
      setDownloading(null)
      refreshSaved()
    }
  }

  return (
    <div>
      <PageHeader title="Learn" subtitle={<>Step-by-step lessons from your very first words to professional English.
        {hindi.show && <span className="block" lang="hi">पहले शब्दों से लेकर पेशेवर अंग्रेज़ी तक, क्रम से पाठ।</span>}</>}
        actions={<HindiToggle {...hindi} />} />
      {state.fromCache && !state.loading && <OfflineNote />}
      {state.error && <ErrorState message={state.error} onRetry={state.retry} />}
      {!state.data && !state.error && <div className="space-y-3"><Skeleton className="h-24" /><Skeleton className="h-12" /><Skeleton className="h-64" /></div>}

      {state.data && level && (
        <>
          {next && (
            <Link to={`/learn/${next.slug}`} className="mb-6 flex items-center gap-4 rounded-2xl bg-gradient-to-br from-brand-600 to-violet-600 p-5 text-white shadow-lg shadow-brand-600/20 transition hover:shadow-xl">
              <PlayCircle className="h-10 w-10 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-sm text-white/80">Continue learning · {next.level.title}</p>
                <p className="truncate text-lg font-semibold">{next.title}</p>
                {hindi.show && <p className="text-sm text-white/80" lang="hi">{next.hindiTitle}</p>}
              </div>
              <ArrowRight className="h-5 w-5 shrink-0" />
            </Link>
          )}

          <div className="mb-5 flex gap-1 overflow-x-auto rounded-2xl bg-slate-100 p-1 dark:bg-slate-900" role="tablist">
            {state.data.levels.map((l) => {
              const lessons = l.courses.flatMap((c) => c.lessons)
              const done = lessons.filter((x) => progress.has(lessonKey(x.slug))).length
              return (
                <button key={l.slug} role="tab" aria-selected={l.slug === level.slug} onClick={() => setLevelSlug(l.slug)}
                  className={cx('min-w-28 shrink-0 rounded-xl px-3 py-2 text-left text-sm transition', l.slug === level.slug ? 'bg-white shadow-sm dark:bg-slate-800' : 'text-slate-600 hover:text-slate-900 dark:text-slate-400')}>
                  <span className="block font-semibold">{l.title}</span>
                  <span className="text-xs text-slate-500">{l.cefr === 'PreA1' ? 'Pre-A1' : l.cefr === 'C1' && l.slug === 'expert' ? 'C1–C2' : l.cefr} · {done}/{lessons.length}</span>
                </button>
              )
            })}
          </div>

          <Card className="mb-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1 basis-60">
                <h2 className="text-lg font-semibold">{level.title}{l10n(hindi.show, level.hindiTitle)}</h2>
                <p className="text-sm text-slate-600 dark:text-slate-300">{level.description}</p>
                {hindi.show && <p className="text-sm text-slate-500" lang="hi">{level.hindiDescription}</p>}
              </div>
              <DownloadButton level={level} saved={saved} downloading={downloading} offline={offline} onDownload={() => void download(level)} />
            </div>
            <div className="mt-4">
              <ProgressBar done={level.courses.flatMap((c) => c.lessons).filter((x) => progress.has(lessonKey(x.slug))).length} total={level.courses.flatMap((c) => c.lessons).length} />
            </div>
            <p className="mt-3 text-xs text-slate-500">Levels follow the CEFR scale as a guide. Completing them is practice on this portal, not an official CEFR certificate.</p>
          </Card>

          <div className="space-y-5">
            {level.courses.map((c) => (
              <Card key={c.slug} className="p-0">
                <div className="border-b border-slate-100 px-5 py-3 dark:border-slate-800">
                  <h3 className="font-semibold">{c.title}{l10n(hindi.show, c.hindiTitle)}</h3>
                </div>
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {c.lessons.map((l, i) => {
                    const p = progress.get(lessonKey(l.slug))
                    return (
                      <li key={l.slug}>
                        <Link to={`/learn/${l.slug}`} className="flex items-center gap-3 px-5 py-3 transition hover:bg-slate-50 dark:hover:bg-slate-800/50">
                          <span className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold',
                            p ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300')}>
                            {p ? <CircleCheck className="h-4 w-4" aria-label="Completed" /> : i + 1}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block font-medium">{l.title}</span>
                            {hindi.show && <span className="block text-sm text-slate-500" lang="hi">{l.hindiTitle}</span>}
                          </span>
                          {l.kind === 'grammar' && <Badge tone="brand">Grammar</Badge>}
                          {p?.bestScorePercent != null && <Badge tone="green">{p.bestScorePercent}%</Badge>}
                          <span className="hidden items-center gap-1 text-xs text-slate-500 sm:flex"><Clock className="h-3.5 w-3.5" />{l.minutes} min</span>
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

const l10n = (show: boolean, hi: string) => (show ? <span className="ml-2 text-sm font-normal text-slate-500" lang="hi">{hi}</span> : null)

function DownloadButton({ level, saved, downloading, offline, onDownload }: {
  level: LevelInfo; saved: Map<string, string | null>; downloading: { done: number; total: number } | null; offline: boolean; onDownload: () => void
}) {
  const s = levelDownloadState(level, saved)
  if (downloading) return <Button variant="secondary" disabled loading>Saving {downloading.done}/{downloading.total}</Button>
  if (s.total > 0 && s.saved === s.total && s.outdated === 0) return <Badge tone="green"><CloudDownload className="mr-1 inline h-3.5 w-3.5" />Saved for offline</Badge>
  if (offline) return null   // can't download now; no dead button
  return (
    <Button variant="secondary" onClick={onDownload}>
      {s.outdated > 0 ? <RefreshCw className="h-4 w-4" /> : <CloudDownload className="h-4 w-4" />}
      {s.outdated > 0 ? `Update ${s.outdated} saved lesson${s.outdated === 1 ? '' : 's'}` : s.saved > 0 ? `Save the rest (${s.total - s.saved})` : 'Download for offline'}
    </Button>
  )
}

export function LessonPage() {
  const { slug = '' } = useParams()
  const state = useCachedApi<Lesson>(lessonPath(slug))
  const hindi = useHindi()
  const favourites = useFavourites()
  return (
    <div>
      <BackLink to="/learn">All lessons</BackLink>
      {state.error && <ErrorState message={state.error} onRetry={state.retry} />}
      {!state.data && !state.error && <div className="space-y-3"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-48" /></div>}
      {state.data && (
        <>
          <PageHeader title={state.data.title}
            subtitle={<>
              {hindi.show && <span className="block" lang="hi">{state.data.hindiTitle}</span>}
              <span className="mt-1 flex flex-wrap items-center gap-1.5">
                {state.data.levelTitle && <Badge tone="brand">{state.data.levelTitle}</Badge>}
                {state.data.courseTitle && <Badge>{state.data.courseTitle}</Badge>}
                <Badge><Clock className="mr-1 inline h-3 w-3" />{state.data.minutes} min</Badge>
              </span>
            </>}
            actions={<><HindiToggle {...hindi} /><BookmarkButton type="lesson" itemKey={state.data.slug} favourites={favourites} /></>} />
          {state.fromCache && !state.loading && <OfflineNote />}
          <LessonBodyView key={state.data.slug} lesson={state.data} hindi={hindi.show} />
          <nav className="mt-8 flex flex-wrap justify-between gap-3">
            {state.data.previousSlug ? <Link to={`/learn/${state.data.previousSlug}`} className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-brand-600 dark:text-slate-300"><ArrowLeft className="h-4 w-4" />Previous lesson</Link> : <span />}
            {state.data.nextSlug && <Link to={`/learn/${state.data.nextSlug}`} className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-600">Next lesson<ArrowRight className="h-4 w-4" /></Link>}
          </nav>
        </>
      )}
    </div>
  )
}

function LessonBodyView({ lesson, hindi }: { lesson: Lesson; hindi: boolean }) {
  const { engine } = useAuth()
  const toast = useToast()
  const saved = useSavedTerms()
  const { progress, refresh } = useLearnProgress()
  const key = lessonKey(lesson.slug)
  const record = progress.get(key)

  // Scroll to top when moving between lessons.
  useEffect(() => { window.scrollTo({ top: 0 }) }, [lesson.slug])

  const intro = (
    <Card className="mb-5 bg-gradient-to-br from-brand-50 to-white dark:from-brand-900/30 dark:to-slate-900">
      <p className="flex items-center gap-2 font-medium"><BookOpen className="h-5 w-5 text-brand-600" />{lesson.body.intro.en}</p>
      {hindi && <p className="mt-1 text-sm text-slate-600 dark:text-slate-300" lang="hi">{lesson.body.intro.hi}</p>}
      {record && <p className="mt-2 flex items-center gap-1.5 text-sm font-medium text-emerald-600"><CircleCheck className="h-4 w-4" />Completed{record.bestScorePercent != null && ` · best ${record.bestScorePercent}%`}</p>}
    </Card>
  )

  if (lesson.kind === 'grammar' && lesson.grammar) {
    return <>{intro}<GrammarTopicView topic={lesson.grammar} hindi={hindi} completionKeys={[key]} /></>
  }

  const finishQuiz = async (score: number, max: number) => {
    if (!engine) return
    try {
      await recordQuiz(engine, key, key, score, max)
      await markComplete(engine, key, scorePercent(score, max))
      refresh()
      toast(score === max ? 'Lesson complete — perfect score!' : `Lesson complete: ${score}/${max}`, 'success')
    } catch {
      toast('Could not save your result on this device', 'error')
    }
  }

  return (
    <div className="space-y-5">
      {intro}
      {(lesson.body.sections ?? []).map((s, i) => <SectionView key={i} s={s} hindi={hindi} saved={saved} collection="Daily English" />)}
      {lesson.body.practice && lesson.body.practice.length > 0 && <PracticeSet items={lesson.body.practice} />}
      {lesson.body.quiz && lesson.body.quiz.length > 0 && (
        <McqQuiz title="Lesson quiz" questions={lesson.body.quiz} hindi={hindi} onFinish={finishQuiz} best={record?.bestScorePercent} />
      )}
    </div>
  )
}

