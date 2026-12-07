import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Award, BookMarked, BookOpen, Brain, CalendarCheck, Flame, Gauge, GraduationCap, Mic2, PenLine, PlayCircle, Route, Sparkles, Star, Target, Trophy, ClipboardCheck } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { api, ApiError } from '../services/api'
import { LEVEL_LABEL, levelShort, type Dashboard } from '../services/types'
import { describeKey } from '../features/practice/content'
import { ReportCard } from './phase7/Phase7Pages'
import { Card, EmptyState, ErrorState, Hint, PageHeader, Skeleton, formatDateTime } from '../components/ui'

const ACTIVITY_LABEL: Record<string, string> = {
  'vocabulary.add': 'Saved a word',
  'assessment.placement': 'Completed the placement check',
  'lesson.complete': 'Completed a lesson',
  'quiz.complete': 'Finished a quiz',
  'speaking.session': 'Speaking practice',
  'pronunciation.practice': 'Pronunciation practice',
  'game.play': 'Played a game',
  'journey.session': 'Completed a journey session',
}

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

/** Renders one learner's dashboard; also reused read-only for parents and admins. */
export function DashboardView({ data, hindi, readOnly }: { data: Dashboard; hindi: boolean; readOnly?: boolean }) {
  const goalPct = Math.min(100, Math.round((data.todayXp / Math.max(1, data.dailyGoalXp)) * 100))
  const chartData = data.last14Days.map((d) => ({ ...d, label: new Date(d.date + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) }))
  const hasActivity = data.totalXp > 0

  return (
    <div className="space-y-6">
      {data.journey && <JourneyBlock j={data.journey} hindi={hindi} readOnly={readOnly} />}

      {/* Hero */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-800 via-brand-600 to-cyan-600 p-6 text-white shadow-lg shadow-brand-700/25 sm:p-8">
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-6">
          <div>
            <p className="text-sm text-white/75">Current level</p>
            <p className="text-3xl font-bold">{LEVEL_LABEL[data.level]}</p>
            <p className="mt-2 flex items-center gap-1.5 text-white/85"><Flame className="h-5 w-5 text-amber-300" />
              {data.currentStreak > 0 ? `${data.currentStreak}-day streak` : 'Start a streak today'}
              {hindi && <span className="ml-1 text-sm opacity-80" lang="hi">· लगातार {data.currentStreak} दिन</span>}
            </p>
          </div>
          <div className="flex items-center gap-4">
            <div className="relative h-24 w-24" role="img" aria-label={`Today ${data.todayXp} of ${data.dailyGoalXp} XP`}>
              <svg viewBox="0 0 36 36" className="h-24 w-24 -rotate-90">
                <circle cx="18" cy="18" r="15.5" fill="none" stroke="rgba(255,255,255,.2)" strokeWidth="3.5" />
                <circle cx="18" cy="18" r="15.5" fill="none" stroke="#fde68a" strokeWidth="3.5" strokeLinecap="round" strokeDasharray={`${goalPct * 0.974} 100`} />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-xl font-bold">{data.todayXp}</span>
                <span className="text-[10px] text-white/75">/ {data.dailyGoalXp} XP</span>
              </div>
            </div>
            <div className="text-sm">
              <p className="font-semibold">Today's goal</p>
              <p className="text-white/75">{goalPct >= 100 ? 'Done — great work!' : `${data.dailyGoalXp - data.todayXp} XP to go`}</p>
              {hindi && <p className="text-xs text-white/70" lang="hi">आज का लक्ष्य</p>}
            </div>
          </div>
        </div>
        <Sparkles className="absolute -right-6 -top-6 h-40 w-40 text-white/10" />
      </div>


      {!readOnly && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Link to="/daily" className="flex items-center gap-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70 transition hover:shadow-md dark:bg-slate-900 dark:ring-slate-800">
            <CalendarCheck className="h-8 w-8 shrink-0 text-emerald-600" />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">Today's practice</span>
              <span className="text-sm text-slate-500">{data.dailyPracticeDone} of {data.dailyPracticeTotal} sections done{hindi && <span lang="hi"> · आज का अभ्यास</span>}</span>
              <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><span className="block h-full bg-emerald-500" style={{ width: `${(100 * data.dailyPracticeDone) / Math.max(1, data.dailyPracticeTotal)}%` }} /></span>
            </span>
          </Link>
          <Link to="/revision" className="flex items-center gap-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70 transition hover:shadow-md dark:bg-slate-900 dark:ring-slate-800">
            <Brain className="h-8 w-8 shrink-0 text-brand-600" />
            <span>
              <span className="block font-semibold">{data.revisionDue > 0 ? `${data.revisionDue} item${data.revisionDue === 1 ? '' : 's'} to revise` : 'Revision is up to date'}</span>
              <span className="text-sm text-slate-500">Missed questions and saved words come back on schedule{hindi && <span lang="hi"> · दोहराई</span>}</span>
            </span>
          </Link>
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat icon={Star} label="Total XP" hi="कुल अंक" value={data.totalXp} hindi={hindi} />
        <Stat icon={Trophy} label="Longest streak" hi="सबसे लंबी लय" value={`${data.longestStreak} d`} hindi={hindi} />
        <Stat icon={BookMarked} label="Words saved" hi="सहेजे शब्द" value={data.vocabularyCount} sub={`${data.favouriteCount} favourite`} hindi={hindi} />
        <Stat icon={GraduationCap} label="Quiz average" hi="क्विज़ औसत" value={data.quizAveragePercent === null ? '—' : `${data.quizAveragePercent}%`} sub={`${data.quizzesTaken} taken · ${data.completedLessons} lessons`} hindi={hindi} />
        <Stat icon={Mic2} label="Speaking sessions" hi="बोलने का अभ्यास" value={data.speakingSessions} hindi={hindi} />
        <Stat icon={BookOpen} label="Reading done" hi="पढ़ाई" value={data.readingDone} sub={`${data.writingDone} writing pieces`} hindi={hindi} />
        <Stat icon={PenLine} label="Grammar accuracy" hi="व्याकरण सटीकता" value={data.grammarAccuracy === null ? '—' : `${data.grammarAccuracy}%`} hindi={hindi} />
        <Stat icon={Award} label="Badges earned" hi="बैज" value={data.achievementsEarned} hindi={hindi} />
      </div>

      {!readOnly && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Link to="/challenges" className="flex items-center gap-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70 transition hover:shadow-md dark:bg-slate-900 dark:ring-slate-800">
            <Trophy className="h-8 w-8 shrink-0 text-amber-500" />
            <span><span className="block font-semibold">Challenges</span><span className="text-sm text-slate-500">7, 15, 30 and 90-day programmes, weekly goals and milestones</span></span>
          </Link>
          <Link to="/assessment" className="flex items-center gap-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70 transition hover:shadow-md dark:bg-slate-900 dark:ring-slate-800">
            <Gauge className="h-8 w-8 shrink-0 text-brand-600" />
            <span><span className="block font-semibold">Fluency check</span><span className="text-sm text-slate-500">Estimate your level across six skills and track it over time</span></span>
          </Link>
        </div>
      )}

      {!readOnly && <ReportCard />}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <h2 className="font-semibold">XP earned per day</h2>
          <p className="text-xs text-slate-500">Last 14 days{hindi && <span lang="hi"> · पिछले 14 दिन</span>}</p>
          {hasActivity ? (
            <>
              <div className="mt-4 h-56 text-brand-600 dark:text-brand-400">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 4, right: 4, left: -24, bottom: 0 }} barCategoryGap={2}>
                    <CartesianGrid vertical={false} stroke="currentColor" strokeOpacity={0.08} />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#94a3b8' }} interval="preserveStartEnd" />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#94a3b8' }} />
                    <Tooltip cursor={{ fill: 'currentColor', fillOpacity: 0.06 }}
                      content={({ active, payload }) => active && payload?.length ? (
                        <div className="rounded-xl bg-white px-3 py-2 text-xs shadow-lg ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
                          <div className="text-slate-500">{(payload[0].payload as { label: string }).label}</div>
                          <div className="font-semibold text-slate-900 dark:text-slate-100">{payload[0].value} XP</div>
                        </div>) : null} />
                    <Bar dataKey="xp" fill="currentColor" radius={[4, 4, 0, 0]} maxBarSize={28} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <table className="sr-only">
                <caption>XP earned per day, last 14 days</caption>
                <thead><tr><th>Date</th><th>XP</th></tr></thead>
                <tbody>{chartData.map((d) => <tr key={d.date}><td>{d.label}</td><td>{d.xp}</td></tr>)}</tbody>
              </table>
            </>
          ) : (
            <div className="mt-4"><EmptyState icon={<Target className="h-6 w-6" />} title="No activity yet">Your daily XP will appear here as you learn.{!readOnly && ' Save your first word to get started.'}</EmptyState></div>
          )}
        </Card>

        <Card>
          {!readOnly && data.recommendedLessons && data.recommendedLessons.length > 0 && (
            <div className="mb-6">
              <h2 className="font-semibold">Recommended lessons{hindi && <span className="ml-1 text-xs font-normal text-slate-500" lang="hi">· अगले पाठ</span>}</h2>
              <ul className="mt-2 space-y-1.5">
                {data.recommendedLessons.map((l) => (
                  <li key={l.link}>
                    <Link to={l.link} className="flex items-center gap-3 rounded-xl p-2 text-sm ring-1 ring-slate-200 transition hover:bg-slate-50 dark:ring-slate-700 dark:hover:bg-slate-800">
                      <BookOpen className="h-4 w-4 shrink-0 text-brand-600" />
                      <span className="min-w-0"><span className="block truncate font-medium">{l.title}</span><span className="text-xs text-slate-500">{l.reason}</span></span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <h2 className="font-semibold">Topics to revise</h2>
          {data.weakTopics.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">{data.quizzesTaken === 0 ? 'Take quizzes to see which topics need more practice.' : 'No weak topics — every quiz topic is at 70% or above.'}</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {data.weakTopics.map((t) => (
                <li key={t.topicKey}>
                  <div className="flex justify-between text-sm"><span className="font-medium">{t.topicKey}</span><span className="text-slate-500">{t.averagePercent}%</span></div>
                  <div className="mt-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-full rounded-full bg-amber-500" style={{ width: `${t.averagePercent}%` }} /></div>
                </li>
              ))}
            </ul>
          )}
          {data.latestPlacement && (
            <div className="mt-6 rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/60">
              <p className="flex items-center gap-1.5 text-xs text-slate-500"><ClipboardCheck className="h-3.5 w-3.5" /> Placement check</p>
              <p className="mt-1 font-semibold">{data.latestPlacement.score}/{data.latestPlacement.maxScore} · suggested {levelShort(data.latestPlacement.recommendedLevel)}</p>
              <p className="text-xs text-slate-500">{formatDateTime(data.latestPlacement.takenAt)}</p>
            </div>
          )}
        </Card>
      </div>

      <Card>
        <h2 className="font-semibold">Recent activity</h2>
        {data.recentActivity.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">Nothing yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {data.recentActivity.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <span className="min-w-0 truncate">{ACTIVITY_LABEL[a.activityType] ?? a.activityType}{a.reference && <span className="text-slate-500"> · {describeKey(a.reference)}</span>}</span>
                <span className="flex shrink-0 items-center gap-3 text-slate-500"><span className="font-medium text-brand-600 dark:text-brand-300">+{a.xpEarned} XP</span>{formatDateTime(a.occurredAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

const STAT_TONES: Record<string, string> = {
  'Total XP': 'from-amber-400 to-orange-500', 'Longest streak': 'from-rose-400 to-pink-500', 'Words saved': 'from-sky-400 to-blue-500',
  'Quiz average': 'from-emerald-400 to-teal-500', 'Speaking sessions': 'from-violet-400 to-purple-500', 'Reading done': 'from-cyan-400 to-sky-500',
  'Grammar accuracy': 'from-brand-400 to-brand-700', 'Badges earned': 'from-fuchsia-400 to-pink-500',
}
function Stat({ icon: Icon, label, hi, value, sub, hindi }: { icon: typeof Star; label: string; hi: string; value: string | number; sub?: string; hindi: boolean }) {
  return (
    <Card className="p-4 transition hover:-translate-y-0.5 hover:shadow-md sm:p-5">
      <span className={`flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-md ${STAT_TONES[label] ?? 'from-brand-500 to-cyan-600'}`}><Icon className="h-5 w-5" /></span>
      <p className="mt-3 text-2xl font-bold tracking-tight">{value}</p>
      <p className="text-sm text-slate-600 dark:text-slate-300">{label}<Hint hi={hi} show={hindi} /></p>
      {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
    </Card>
  )
}

export function DashboardPage() {
  const { user, offline, dataVersion, engine } = useAuth()
  const [data, setData] = useState<Dashboard | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [localWords, setLocalWords] = useState<number | null>(null)
  const hindi = user!.profile.explanationLanguage === 'Hindi'

  const load = useCallback(() => {
    setError(null)
    api<Dashboard>('/api/dashboard').then(setData).catch((e: ApiError) => setError(e.message))
  }, [])
  useEffect(() => { if (!offline) load() }, [load, offline, dataVersion])
  useEffect(() => { engine?.store.allVocab().then((v) => setLocalWords(v.length)) }, [engine, dataVersion])

  return (
    <div>
      <PageHeader title={`${greeting()}, ${user!.displayName.split(' ')[0]}`} subtitle={hindi ? <span>Keep going — every day counts. <span lang="hi">हर दिन थोड़ा-थोड़ा।</span></span> : 'Keep going — every day counts.'} />
      {offline || (error && !data) ? (
        <div className="space-y-4">
          {error && !offline && <ErrorState message={`Couldn't load your dashboard: ${error}`} onRetry={load} />}
          <Card>
            <p className="text-sm text-slate-600 dark:text-slate-300">Your full statistics come from the server and will show when it's reachable. On this device you have <strong>{localWords ?? 0}</strong> saved words available offline.</p>
            <Link to="/vocabulary" className="mt-3 inline-block text-sm font-semibold text-brand-600 dark:text-brand-300">Open vocabulary →</Link>
          </Card>
        </div>
      ) : !data ? (
        <div className="space-y-6">
          <Skeleton className="h-40" />
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32" />)}</div>
          <Skeleton className="h-72" />
        </div>
      ) : (
        <DashboardView data={data} hindi={hindi} />
      )}
    </div>
  )
}

/** My Learning Journey on the dashboard: where the learner is and one big Continue button. */
function JourneyBlock({ j, hindi, readOnly }: { j: NonNullable<Dashboard['journey']>; hindi: boolean; readOnly?: boolean }) {
  const cur = j.current
  return (
    <Card className="ring-2 ring-brand-200 dark:ring-brand-800">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-1 basis-60">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-brand-600"><Route className="h-4 w-4" />My Learning Journey{hindi && <span className="font-normal text-slate-500" lang="hi"> · मेरी सीखने की यात्रा</span>}</p>
          {cur ? (
            <>
              <p className="mt-1 text-lg font-bold">Session {cur.number}: {cur.title}</p>
              <p className="text-sm text-slate-500">Level {cur.level} · {j.levelTitle}{j.chapterTitle ? ` · ${j.chapterTitle}` : ''}</p>
            </>
          ) : <p className="mt-1 font-semibold">{j.completed > 0 ? 'Every ready session is complete — great work!' : 'New sessions are coming soon.'}</p>}
          <div className="mt-2 flex items-center gap-2">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${j.percent}%` }} /></div>
            <span className="text-xs tabular-nums text-slate-500">{j.completed}/{j.totalAll} sessions</span>
          </div>
          {j.lastScore !== null && <p className="mt-1 text-xs text-slate-500">Last test score: {j.lastScore}%</p>}
        </div>
        {!readOnly && (
          <Link to={cur ? `/journey/session/${cur.id}` : '/journey'} className="inline-flex h-12 items-center gap-2 rounded-xl bg-brand-600 px-5 font-semibold text-white shadow hover:bg-brand-700">
            <PlayCircle className="h-5 w-5" />{cur ? (j.completed === 0 && cur.attempts === 0 ? 'Start learning' : 'Continue learning') : 'Open my journey'}
          </Link>
        )}
      </div>
    </Card>
  )
}
