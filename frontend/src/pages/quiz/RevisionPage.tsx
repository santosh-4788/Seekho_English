import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen, Brain, CalendarClock, Eye, Lightbulb, PartyPopper } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { useCachedApi } from '../../features/learn/offline'
import { QUALITY, reviewItem } from '../../features/quiz/grading'
import { canSpeak, speak } from '../../services/speech'
import type { RevisionItem, RevisionSummary } from '../../services/types'
import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, Skeleton, cx } from '../../components/ui'
import { HindiToggle, useHindi } from '../practice/parts'
import { OfflineNote } from '../learn/GrammarPages'
import { QuizRunner } from './QuizRunner'

const PATH = '/api/revision'

export function RevisionPage() {
  const { engine } = useAuth()
  const hindi = useHindi()
  const state = useCachedApi<RevisionSummary>(PATH)
  const [session, setSession] = useState<'questions' | 'words' | null>(null)
  const [reviewed, setReviewed] = useState<Set<string>>(new Set())

  const due = useMemo(() => (state.data?.due ?? []).filter((d) => !reviewed.has(`${d.itemType}:${d.itemKey}`)), [state.data, reviewed])
  const questions = due.filter((d) => d.itemType === 'question' && d.question)
  const words = due.filter((d) => d.itemType === 'word' && d.word)

  // Reviewed items leave the saved copy too, so the list stays right offline.
  const markReviewed = async (items: RevisionItem[]) => {
    const next = new Set(reviewed)
    items.forEach((i) => next.add(`${i.itemType}:${i.itemKey}`))
    setReviewed(next)
    if (engine && state.data) {
      const data = { ...state.data, due: state.data.due.filter((d) => !next.has(`${d.itemType}:${d.itemKey}`)) }
      await engine.store.putContent({ path: PATH, data, hash: null, savedAt: new Date().toISOString() })
    }
  }

  if (session === 'questions' && state.data) {
    return (
      <QuizRunner hindi={hindi.show} exitLabel="Back to revision"
        onExit={() => setSession(null)} onSaved={() => void markReviewed(questions)}
        set={{ quizKey: `quiz/revision/${state.data.today}`, mode: 'revision', title: 'Revision', timeLimitSeconds: null, instantFeedback: true,
          questions: questions.map((d) => d.question!), passages: state.data.passages }} />
    )
  }
  if (session === 'words') return <WordSession words={words} hindi={hindi.show} onReviewed={(i) => void markReviewed([i])} onExit={() => setSession(null)} />

  const s = state.data
  return (
    <div>
      <PageHeader title="Revision" subtitle={<>Spaced repetition: items come back just before you would forget them.{hindi.show && <span className="block" lang="hi">जो भूलने वाले हों, वही दोबारा सामने आते हैं।</span>}</>}
        actions={<HindiToggle {...hindi} />} />
      {state.fromCache && !state.loading && <OfflineNote />}
      {state.error && <ErrorState message={state.error} onRetry={state.retry} />}
      {!s && !state.error && <Skeleton className="h-48" />}
      {s && (
        <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
          <div className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <Card>
                <p className="flex items-center gap-2 font-semibold"><Brain className="h-5 w-5 text-brand-600" />Questions to revise</p>
                <p className="mt-1 text-3xl font-bold">{questions.length}</p>
                <p className="text-sm text-slate-500">Questions you missed, coming back on schedule.</p>
                <Button className="mt-3" disabled={questions.length === 0} onClick={() => setSession('questions')}>Revise questions</Button>
              </Card>
              <Card>
                <p className="flex items-center gap-2 font-semibold"><BookOpen className="h-5 w-5 text-brand-600" />Words to review</p>
                <p className="mt-1 text-3xl font-bold">{words.length}</p>
                <p className="text-sm text-slate-500">From your vocabulary notebook.</p>
                <Button className="mt-3" disabled={words.length === 0} onClick={() => setSession('words')}>Review words</Button>
              </Card>
            </div>
            {due.length === 0 && (
              <EmptyState icon={<PartyPopper className="h-8 w-8" />} title="Nothing due right now">
                {s.scheduled === 0 ? 'Save words to your notebook and take quizzes — anything you miss will be scheduled here.' : 'Come back tomorrow, or practise something new.'}
              </EmptyState>
            )}
            <Card>
              <p className="flex items-center gap-2 font-semibold"><CalendarClock className="h-5 w-5" />Next 14 days</p>
              <div className="mt-3 flex items-end gap-1" style={{ height: 80 }}>
                {s.next14Days.map((n, i) => {
                  const max = Math.max(1, ...s.next14Days)
                  return (
                    <div key={i} className="flex flex-1 flex-col items-center justify-end" title={`${n} item(s)`}>
                      <div className={cx('w-full rounded-t', i === 0 ? 'bg-brand-500' : 'bg-brand-200 dark:bg-brand-800')} style={{ height: `${Math.max(n ? 8 : 2, (n / max) * 64)}px` }} />
                      <span className="mt-1 text-[10px] text-slate-500">{i === 0 ? 'now' : `+${i}`}</span>
                    </div>
                  )
                })}
              </div>
              <p className="mt-2 text-xs text-slate-500">{s.scheduled} items in your revision schedule.</p>
            </Card>
          </div>
          <aside className="space-y-5">
            <Card>
              <p className="flex items-center gap-2 font-semibold"><Lightbulb className="h-5 w-5 text-amber-500" />Recommended for you</p>
              {s.recommendations.length === 0 ? <p className="mt-2 text-sm text-slate-500">Keep going — no weak areas found yet.</p> : (
                <ul className="mt-2 space-y-2">
                  {s.recommendations.map((r, i) => (
                    <li key={i}><Link to={r.link} className="block rounded-xl p-2 hover:bg-slate-50 dark:hover:bg-slate-800/60"><span className="block font-medium">{r.title}</span><span className="text-xs text-slate-500">{r.reason}</span></Link></li>
                  ))}
                </ul>
              )}
            </Card>
            {s.weakTopics.length > 0 && (
              <Card>
                <p className="font-semibold">Weak topics</p>
                <ul className="mt-2 space-y-1.5 text-sm">
                  {s.weakTopics.map((t) => <li key={t.topic} className="flex justify-between gap-2"><span className="truncate">{t.title}</span><Badge tone={t.percent < 50 ? 'rose' : 'amber'}>{t.percent}%</Badge></li>)}
                </ul>
              </Card>
            )}
          </aside>
        </div>
      )}
    </div>
  )
}

function WordSession({ words, hindi, onReviewed, onExit }: { words: RevisionItem[]; hindi: boolean; onReviewed: (i: RevisionItem) => void; onExit: () => void }) {
  const { engine } = useAuth()
  const toast = useToast()
  const [index, setIndex] = useState(0)
  const [shown, setShown] = useState(false)
  const [done, setDone] = useState(0)
  const item = words[index]
  if (!item) {
    return (
      <Card className="mx-auto max-w-lg text-center">
        <PartyPopper className="mx-auto h-10 w-10 text-brand-600" />
        <p className="mt-2 text-lg font-semibold">{done} word{done === 1 ? '' : 's'} reviewed</p>
        <p className="text-sm text-slate-500">Each one is scheduled again based on how well you knew it.</p>
        <Button className="mt-4" onClick={onExit}>Back to revision</Button>
      </Card>
    )
  }
  const w = item.word!
  const rate = async (quality: number) => {
    if (!engine) return
    try {
      await reviewItem(engine, 'word', item.itemKey, quality)
      onReviewed(item)
      setDone((d) => d + 1)
      setShown(false)
      setIndex((i) => i + 1)
    } catch { toast('Could not save on this device', 'error') }
  }
  return (
    <div className="mx-auto max-w-lg">
      <div className="mb-3 flex items-center justify-between text-sm text-slate-500"><button onClick={onExit} className="font-medium hover:text-brand-600">Leave</button><span>{index + 1}/{words.length}</span></div>
      <Card className="flex min-h-64 flex-col items-center justify-center gap-3 text-center">
        <p className="text-3xl font-bold">{w.term}</p>
        {canSpeak && <button onClick={() => speak(w.term)} className="text-sm font-medium text-brand-600">Listen</button>}
        {shown ? (
          <div>
            {w.hindiMeaning && <p className="text-xl" lang="hi">{w.hindiMeaning}</p>}
            {w.englishMeaning && <p className="text-slate-600 dark:text-slate-300">{w.englishMeaning}</p>}
            {w.example && <p className="mt-2 text-sm italic text-slate-500">“{w.example}”</p>}
          </div>
        ) : <Button variant="secondary" onClick={() => setShown(true)}><Eye className="h-4 w-4" />Show meaning</Button>}
        {!shown && hindi && <p className="text-xs text-slate-500" lang="hi">पहले अर्थ याद करने की कोशिश करें।</p>}
      </Card>
      {shown && (
        <div className="mt-4 grid grid-cols-4 gap-2">
          <Button variant="danger" onClick={() => void rate(QUALITY.again)}>Again</Button>
          <Button variant="secondary" onClick={() => void rate(QUALITY.hard)}>Hard</Button>
          <Button variant="secondary" onClick={() => void rate(QUALITY.good)}>Good</Button>
          <Button onClick={() => void rate(QUALITY.easy)}>Easy</Button>
        </div>
      )}
      {shown && <p className="mt-2 text-center text-xs text-slate-500">Again = tomorrow · Easy = a long time from now</p>}
    </div>
  )
}
