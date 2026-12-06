import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Baby, Backpack, Briefcase, GraduationCap, Rocket, Sprout, Check, ArrowLeft, ArrowRight, ClipboardCheck, LogOut } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { api, ApiError } from '../services/api'
import { LEVEL_LABEL, LEVELS, levelShort, type CefrLevel, type CurrentUser, type ExplanationLanguage, type LearnerType, type PlacementQuestion, type PlacementResult } from '../services/types'
import { Button, Card, ErrorState, Select, Spinner, cx } from '../components/ui'

const TYPES: { value: LearnerType; label: string; hi: string; icon: typeof Baby }[] = [
  { value: 'Child', label: 'Child', hi: 'बच्चा', icon: Baby },
  { value: 'SchoolStudent', label: 'School student', hi: 'स्कूल विद्यार्थी', icon: Backpack },
  { value: 'CollegeStudent', label: 'College student', hi: 'कॉलेज विद्यार्थी', icon: GraduationCap },
  { value: 'AdultBeginner', label: 'Adult beginner', hi: 'शुरुआती वयस्क', icon: Sprout },
  { value: 'WorkingProfessional', label: 'Working professional', hi: 'नौकरीपेशा', icon: Briefcase },
  { value: 'AdvancedLearner', label: 'Advanced learner', hi: 'उन्नत शिक्षार्थी', icon: Rocket },
]
const GOALS = [{ xp: 10, label: 'Relaxed', hi: 'आराम से' }, { xp: 30, label: 'Regular', hi: 'नियमित' }, { xp: 50, label: 'Serious', hi: 'गंभीर' }, { xp: 100, label: 'Intense', hi: 'ज़ोरदार' }]

type Step = 'type' | 'language' | 'test-intro' | 'test' | 'result'

export function OnboardingPage() {
  const { user, setUser, logout } = useAuth()
  const toast = useToast()
  const isChild = user!.roles.includes('Child')
  const [step, setStep] = useState<Step>(isChild ? 'language' : 'type')
  const [learnerType, setLearnerType] = useState<LearnerType>(isChild ? 'Child' : user!.profile.learnerType)
  const [language, setLanguage] = useState<ExplanationLanguage>(user!.profile.explanationLanguage)
  const [goal, setGoal] = useState(user!.profile.dailyGoalXp)
  const [result, setResult] = useState<PlacementResult | null>(null)
  const [level, setLevel] = useState<CefrLevel>('PreA1')
  const [saving, setSaving] = useState(false)
  const hindi = language === 'Hindi'

  const finish = async (chosen: CefrLevel) => {
    setSaving(true)
    try {
      const u = await api<CurrentUser>('/api/profile', {
        method: 'PUT',
        body: { learnerType, explanationLanguage: language, dailyGoalXp: goal, currentLevel: chosen, onboardingCompleted: true, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
      })
      setUser(u)
      toast(`You're all set — starting at ${levelShort(chosen)}!`)
    } catch (e) {
      toast((e as ApiError).message, 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mx-auto min-h-full max-w-2xl px-4 py-10">
      <div className="mb-3 flex items-center gap-3">
        <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="h-10 w-10" />
        <div className="flex-1">
          <p className="text-sm text-slate-500">Welcome, {user!.displayName}</p>
          <h1 className="text-xl font-bold">Let's set up your learning</h1>
        </div>
        <Button variant="ghost" size="sm" onClick={() => void logout()}><LogOut className="h-4 w-4" /> Sign out</Button>
      </div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-4 py-3 text-sm dark:bg-slate-800/60">
        <span className="text-slate-600 dark:text-slate-300">
          One-time setup (about 1 minute, plus an optional 5-minute check). After it, the full menu opens: Learn, Daily practice, Quizzes, Dictionary, Speaking, Games and more.
          {hindi && <span className="block" lang="hi">यह एक बार की सेटिंग है। इसके बाद पूरा मेन्यू खुल जाएगा।</span>}
        </span>
        <Button variant="secondary" size="sm" loading={saving} onClick={() => finish(user!.profile.currentLevel)}>Skip setup — go to the portal</Button>
      </div>

      <AnimatePresence mode="wait">
        <motion.div key={step} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.2 }}>
          {step === 'type' && (
            <Card>
              <h2 className="text-lg font-semibold">Who is learning?</h2>
              <p className="text-sm text-slate-500" lang="hi">आप कौन हैं?</p>
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                {TYPES.filter((t) => t.value !== 'Child').map((t) => (
                  <button key={t.value} onClick={() => setLearnerType(t.value)} aria-pressed={learnerType === t.value}
                    className={cx('flex items-center gap-3 rounded-2xl p-4 text-left ring-1 transition', learnerType === t.value ? 'bg-brand-50 ring-2 ring-brand-500 dark:bg-brand-900/30' : 'ring-slate-200 hover:bg-slate-50 dark:ring-slate-700 dark:hover:bg-slate-800')}>
                    <t.icon className="h-6 w-6 text-brand-600" />
                    <span><span className="block font-medium">{t.label}</span><span className="text-xs text-slate-500" lang="hi">{t.hi}</span></span>
                  </button>
                ))}
              </div>
              <div className="mt-6 flex justify-end">
                <Button onClick={() => setStep('language')} disabled={learnerType === 'NotSet'}>Continue <ArrowRight className="h-4 w-4" /></Button>
              </div>
            </Card>
          )}

          {step === 'language' && (
            <Card>
              <h2 className="text-lg font-semibold">How should we explain things?</h2>
              <p className="text-sm text-slate-500" lang="hi">व्याख्या किस भाषा में चाहिए?</p>
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                {([['Hindi', 'Hindi + English', 'हिंदी में समझाएँ (सुझाया गया)'], ['EnglishOnly', 'English only', 'Explanations only in English']] as const).map(([v, l, d]) => (
                  <button key={v} onClick={() => setLanguage(v)} aria-pressed={language === v}
                    className={cx('rounded-2xl p-4 text-left ring-1 transition', language === v ? 'bg-brand-50 ring-2 ring-brand-500 dark:bg-brand-900/30' : 'ring-slate-200 hover:bg-slate-50 dark:ring-slate-700 dark:hover:bg-slate-800')}>
                    <span className="block font-medium">{l}</span><span className="text-xs text-slate-500">{d}</span>
                  </button>
                ))}
              </div>
              <h3 className="mt-6 font-semibold">Daily goal</h3>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {GOALS.map((g) => (
                  <button key={g.xp} onClick={() => setGoal(g.xp)} aria-pressed={goal === g.xp}
                    className={cx('rounded-2xl p-3 text-center ring-1 transition', goal === g.xp ? 'bg-brand-50 ring-2 ring-brand-500 dark:bg-brand-900/30' : 'ring-slate-200 hover:bg-slate-50 dark:ring-slate-700 dark:hover:bg-slate-800')}>
                    <span className="block font-semibold">{g.xp} XP</span><span className="text-xs text-slate-500">{g.label}{hindi && ` · ${g.hi}`}</span>
                  </button>
                ))}
              </div>
              <div className="mt-6 flex justify-between">
                {!isChild ? <Button variant="ghost" onClick={() => setStep('type')}><ArrowLeft className="h-4 w-4" /> Back</Button> : <span />}
                <Button onClick={() => setStep('test-intro')}>Continue <ArrowRight className="h-4 w-4" /></Button>
              </div>
            </Card>
          )}

          {step === 'test-intro' && (
            <Card>
              <ClipboardCheck className="h-8 w-8 text-brand-600" />
              <h2 className="mt-3 text-lg font-semibold">Quick placement check</h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                20 short questions, about 5 minutes. We'll suggest a starting level — you can always choose to begin from the very start instead.
              </p>
              {hindi && <p className="mt-1 text-sm text-slate-500" lang="hi">20 छोटे सवाल, लगभग 5 मिनट। आप चाहें तो बिल्कुल शुरुआत से भी शुरू कर सकते हैं।</p>}
              <p className="mt-3 text-xs text-slate-500">This is a practice estimate, not an official CEFR certificate.</p>
              <div className="mt-6 flex flex-wrap justify-between gap-2">
                <Button variant="secondary" loading={saving} onClick={() => finish('PreA1')}>Skip — start from absolute beginner</Button>
                <Button onClick={() => setStep('test')}>Start the check</Button>
              </div>
            </Card>
          )}

          {step === 'test' && <PlacementRunner hindi={hindi} onDone={(r) => { setResult(r); setLevel(r.recommendedLevel); setStep('result') }} onQuit={() => setStep('test-intro')} />}

          {step === 'result' && result && (
            <Card>
              <p className="text-sm text-slate-500">Your score</p>
              <p className="text-4xl font-bold">{result.score}<span className="text-xl text-slate-400"> / {result.maxScore}</span></p>
              <div className="mt-4 grid grid-cols-5 gap-2">
                {result.breakdown.map((b) => (
                  <div key={b.level} className="rounded-xl bg-slate-50 p-2 text-center dark:bg-slate-800">
                    <div className="text-xs text-slate-500">{levelShort(b.level)}</div>
                    <div className="font-semibold">{b.correct}/{b.total}</div>
                  </div>
                ))}
              </div>
              <div className="mt-5 rounded-2xl bg-brand-50 p-4 dark:bg-brand-900/30">
                <p className="text-sm">Suggested starting level</p>
                <p className="text-xl font-bold text-brand-700 dark:text-brand-200">{LEVEL_LABEL[result.recommendedLevel]}</p>
                {hindi && <p className="text-sm text-slate-600 dark:text-slate-300" lang="hi">यह केवल अनुमान है — आप अपना स्तर खुद चुन सकते हैं।</p>}
              </div>
              <details className="mt-4 text-sm">
                <summary className="cursor-pointer font-medium text-brand-600 dark:text-brand-300">Review answers</summary>
                <ul className="mt-3 space-y-3">
                  {result.review.map((r) => (
                    <li key={r.id} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
                      <p className="font-medium">{r.prompt}</p>
                      <p className={r.chosen === r.correct ? 'text-emerald-600' : 'text-rose-600'}>{r.chosen === r.correct ? '✓ Correct' : r.chosen < 0 ? '— Not answered' : '✗ Incorrect'}</p>
                      <p className="text-slate-600 dark:text-slate-300">{r.explanation}</p>
                    </li>
                  ))}
                </ul>
              </details>
              <div className="mt-6 space-y-3">
                <label className="block text-sm font-medium" htmlFor="lvl">Start at</label>
                <Select id="lvl" value={level} onChange={(e) => setLevel(e.target.value as CefrLevel)}>
                  {LEVELS.map((l) => <option key={l} value={l}>{LEVEL_LABEL[l]}{l === result.recommendedLevel ? ' (suggested)' : ''}</option>)}
                </Select>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button variant="secondary" loading={saving} onClick={() => finish('PreA1')}>Start from absolute beginner</Button>
                  <Button loading={saving} onClick={() => finish(level)}><Check className="h-4 w-4" /> Start at {levelShort(level)}</Button>
                </div>
              </div>
            </Card>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  )
}

function PlacementRunner({ hindi, onDone, onQuit }: { hindi: boolean; onDone: (r: PlacementResult) => void; onQuit: () => void }) {
  const [questions, setQuestions] = useState<PlacementQuestion[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [index, setIndex] = useState(0)
  const [answers, setAnswers] = useState<Record<string, number>>({})
  const [submitting, setSubmitting] = useState(false)

  const load = () => { setError(null); api<PlacementQuestion[]>('/api/assessment/placement').then(setQuestions).catch((e: ApiError) => setError(e.message)) }
  useEffect(load, [])

  if (error) return <ErrorState message={error} onRetry={load} />
  if (!questions) return <Spinner />
  const q = questions[index]
  const last = index === questions.length - 1

  const submit = async () => {
    setSubmitting(true)
    try { onDone(await api<PlacementResult>('/api/assessment/placement', { body: { answers } })) }
    catch (e) { setError((e as ApiError).message) }
    finally { setSubmitting(false) }
  }

  return (
    <Card>
      <div className="mb-4 flex items-center justify-between text-sm text-slate-500">
        <span>Question {index + 1} of {questions.length}</span>
        <span className="flex items-center gap-2">
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs dark:bg-slate-800">{levelShort(q.level)}</span>
          <button onClick={onQuit} className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-300">Stop the check</button>
        </span>
      </div>
      <div className="mb-5 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <motion.div className="h-full bg-brand-500" animate={{ width: `${((index + 1) / questions.length) * 100}%` }} />
      </div>
      <h2 className="text-lg font-semibold">{q.prompt}</h2>
      {hindi && q.hindiHint && <p className="mt-1 text-sm text-slate-500" lang="hi">{q.hindiHint}</p>}
      <div className="mt-5 grid gap-2.5">
        {q.options.map((o, i) => (
          <button key={i} onClick={() => setAnswers((a) => ({ ...a, [q.id]: i }))} aria-pressed={answers[q.id] === i}
            className={cx('rounded-xl px-4 py-3 text-left ring-1 transition', answers[q.id] === i ? 'bg-brand-50 font-medium ring-2 ring-brand-500 dark:bg-brand-900/30' : 'ring-slate-200 hover:bg-slate-50 dark:ring-slate-700 dark:hover:bg-slate-800')}>
            <span className="mr-2 text-slate-400">{String.fromCharCode(65 + i)}.</span>{o}
          </button>
        ))}
      </div>
      <div className="mt-6 flex justify-between">
        <Button variant="ghost" disabled={index === 0} onClick={() => setIndex((i) => i - 1)}><ArrowLeft className="h-4 w-4" /> Back</Button>
        {last
          ? <Button loading={submitting} onClick={submit}>See my result</Button>
          : <Button onClick={() => setIndex((i) => i + 1)}>{answers[q.id] === undefined ? "Skip — I don't know" : 'Next'} <ArrowRight className="h-4 w-4" /></Button>}
      </div>
    </Card>
  )
}
