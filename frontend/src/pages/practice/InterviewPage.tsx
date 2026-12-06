import { useState } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, ChevronDown, CircleCheck, Eye, EyeOff, Lightbulb } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { iconFor, keys, loadInterview, phraseCheck, type InterviewQuestion, type InterviewRole } from '../../features/practice/content'
import { markComplete, usePracticeProgress, useSavedTerms } from '../../features/practice/progress'
import { Button, Card, PageHeader, Textarea, cx } from '../../components/ui'
import { BackLink, ContentGate, HindiToggle, ListenButton, ProgressBar, SaveButton, useContent, useHindi } from './parts'

const clip = (s: string, n = 500) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

export function InterviewPage() {
  const { roleId } = useParams()
  const state = useContent(loadInterview)
  const hindi = useHindi()
  const { progress, refresh } = usePracticeProgress()
  const saved = useSavedTerms()
  const [open, setOpen] = useState<string | null>(null)

  return (
    <div>
      <BackLink to="/practice/interview">All roles</BackLink>
      <ContentGate state={state}>
        {(set) => {
          const role = set.roles.find((r) => r.id === roleId)
          if (!role) return <Navigate to="/practice/interview" replace />
          const Icon = iconFor(role.icon)
          const doneCount = role.questions.filter((q) => progress?.has(keys.interview(role.id, q.id))).length
          return (
            <>
              <PageHeader
                title={<span className="flex items-center gap-2"><Icon className="h-6 w-6 text-brand-600" />{role.title}</span>}
                subtitle={<>{role.description}{hindi.show && <span className="block text-sm" lang="hi">{role.hindiTitle}</span>}</>}
                actions={<HindiToggle {...hindi} />} />
              <Card className="mb-4">
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  How to practise: read the question aloud, try your own answer (speak it or type it), then compare with the model answer.
                  Change the details to match <em>your</em> life — never memorise someone else's experience.
                </p>
                {hindi.show && <p className="mt-1 text-sm text-slate-500" lang="hi">पहले खुद जवाब दें, फिर मॉडल उत्तर से मिलाएँ। अपनी असली जानकारी इस्तेमाल करें।</p>}
                <div className="mt-3"><ProgressBar done={doneCount} total={role.questions.length} /></div>
              </Card>
              <div className="space-y-3">
                {role.questions.map((q, i) => (
                  <QuestionCard key={q.id} role={role} q={q} index={i} hindi={hindi.show}
                    open={open === q.id} onToggle={() => setOpen(open === q.id ? null : q.id)}
                    done={progress?.has(keys.interview(role.id, q.id)) ?? false} onDone={refresh} saved={saved} />
                ))}
              </div>
            </>
          )
        }}
      </ContentGate>
    </div>
  )
}

function QuestionCard({ role, q, index, hindi, open, onToggle, done, onDone, saved }: {
  role: InterviewRole; q: InterviewQuestion; index: number; hindi: boolean; open: boolean; onToggle: () => void
  done: boolean; onDone: () => void; saved: ReturnType<typeof useSavedTerms>
}) {
  const { engine } = useAuth()
  const toast = useToast()
  const [draft, setDraft] = useState('')
  const [checked, setChecked] = useState<ReturnType<typeof phraseCheck> | null>(null)
  const [showAnswer, setShowAnswer] = useState(false)
  const [showTip, setShowTip] = useState(false)
  const [busy, setBusy] = useState(false)

  const complete = async () => {
    if (!engine) return
    setBusy(true)
    try {
      await markComplete(engine, keys.interview(role.id, q.id))
      toast('Marked as practised', 'success')
      onDone()
    } catch {
      toast('Could not save on this device', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="p-0">
      <button onClick={onToggle} aria-expanded={open} className="flex w-full items-start gap-3 p-5 text-left">
        <span className={cx('flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold',
          done ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300')}>
          {done ? <Check className="h-4 w-4" aria-label="Practised" /> : index + 1}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{q.question}</span>
          {hindi && <span className="block text-sm text-slate-500" lang="hi">{q.hindi}</span>}
        </span>
        <ChevronDown className={cx('mt-1 h-5 w-5 shrink-0 text-slate-400 transition', open && 'rotate-180')} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="space-y-4 border-t border-slate-100 p-5 dark:border-slate-800">
              <div className="flex flex-wrap gap-2">
                <ListenButton text={q.question} label="Hear the question" />
                <button onClick={() => setShowTip((s) => !s)} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-slate-500 hover:bg-slate-100 hover:text-brand-600 dark:hover:bg-slate-800">
                  <Lightbulb className="h-4 w-4" />{showTip ? 'Hide tip' : 'Show tip'}
                </button>
              </div>
              {showTip && (
                <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-900/20 dark:text-amber-100">
                  {q.tip}{hindi && <p className="mt-1 opacity-80" lang="hi">{q.tipHindi}</p>}
                </div>
              )}

              <div>
                <label htmlFor={`draft-${q.id}`} className="mb-1 block text-sm font-medium">Your answer (optional)</label>
                <Textarea id={`draft-${q.id}`} value={draft} onChange={(e) => { setDraft(e.target.value); setChecked(null) }}
                  placeholder="Type how you would answer…" maxLength={2000} />
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="secondary" disabled={!draft.trim()} onClick={() => setChecked(phraseCheck(draft, q.keyPhrases))}>Check useful phrases</Button>
                  <span className="text-xs text-slate-500">Stays on this screen only — not saved or sent anywhere.</span>
                </div>
                {checked && (
                  <div className="mt-3 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/60" role="status">
                    <p className="font-medium">You used {checked.used.length} of {q.keyPhrases.length} suggested phrases.</p>
                    {checked.missing.length > 0 && <p className="mt-1 text-slate-600 dark:text-slate-300">Try adding: {checked.missing.map((m) => `“${m}”`).join(', ')}</p>}
                    <p className="mt-1 text-xs text-slate-500">This only looks for the phrases — it doesn't grade grammar or content.</p>
                  </div>
                )}
              </div>

              <div>
                <Button size="sm" variant="ghost" onClick={() => setShowAnswer((s) => !s)}>
                  {showAnswer ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}{showAnswer ? 'Hide model answer' : 'Show model answer'}
                </Button>
                {showAnswer && (
                  <div className="mt-2 rounded-xl bg-brand-50/60 p-4 dark:bg-brand-900/20">
                    <p className="text-sm leading-relaxed">{q.answer}</p>
                    <div className="mt-2"><ListenButton text={q.answer} label="Listen to answer" /></div>
                    <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Useful phrases</p>
                    <ul className="mt-1 space-y-1">
                      {q.keyPhrases.map((p) => (
                        <li key={p} className="flex items-center justify-between gap-2 text-sm">
                          <span>“{p}”</span>
                          <span className="flex items-center">
                            <ListenButton text={p} compact />
                            <SaveButton compact saved={saved.has(p)} onSaved={saved.refresh}
                              spec={{ term: p, kind: 'phrase', collection: 'Interview Words', example: clip(q.answer), notes: `Interview — ${role.title}: ${q.question}` }} />
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="flex justify-end border-t border-slate-100 pt-4 dark:border-slate-800">
                {done
                  ? <span className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-600"><CircleCheck className="h-4 w-4" />Practised</span>
                  : <Button size="sm" loading={busy} onClick={complete}><Check className="h-4 w-4" />I practised this</Button>}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Card>
  )
}
