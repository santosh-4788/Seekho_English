import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Bookmark, BookmarkCheck, Check, CircleCheck, Eye, RotateCcw, X } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { setFavourite, useFavourites } from '../../features/learn/favourites'
import { isCorrect } from '../../features/learn/answers'
import type { EnHi, FavouriteType, LessonSection, Mcq, PracticeItem } from '../../services/types'
import { Badge, Button, Card, Input, cx } from '../../components/ui'
import { ListenButton, SaveButton, type SaveSpec } from '../practice/parts'
import type { useSavedTerms } from '../../features/practice/progress'

export function BookmarkButton({ type, itemKey, favourites }: { type: FavouriteType; itemKey: string; favourites: ReturnType<typeof useFavourites> }) {
  const { engine } = useAuth()
  const toast = useToast()
  if (!engine) return null
  const on = favourites.has(type, itemKey)
  const toggle = async () => {
    try {
      await setFavourite(engine, type, itemKey, !on)
      favourites.refresh()
      toast(on ? 'Bookmark removed' : 'Bookmarked', 'success')
    } catch (e) {
      toast((e as Error).message || 'Could not save on this device', 'error')
    }
  }
  return (
    <button onClick={toggle} aria-pressed={on} title={on ? 'Remove bookmark' : 'Bookmark'}
      className={cx('inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm font-medium ring-1 transition',
        on ? 'bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-900/30 dark:text-amber-200 dark:ring-amber-800'
          : 'bg-white text-slate-600 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700')}>
      {on ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}{on ? 'Bookmarked' : 'Bookmark'}
    </button>
  )
}

/** One English line with optional Hindi below it and a Listen button. */
export function Line({ x, hindi, saved, collection }: { x: EnHi; hindi: boolean; saved?: ReturnType<typeof useSavedTerms>; collection?: string }) {
  return (
    <li className="flex items-start gap-2 py-1.5">
      <div className="min-w-0 flex-1">
        <p>{x.en}</p>
        {hindi && x.hi && <p className="text-sm text-slate-500" lang="hi">{x.hi}</p>}
        {x.note && <p className="text-xs text-slate-500">{x.note}</p>}
      </div>
      <ListenButton text={x.en} compact />
      {saved && collection && <SaveButton compact saved={saved.has(x.en)} onSaved={saved.refresh} spec={{ term: x.en, hindiMeaning: x.hi, kind: 'sentence', collection }} />}
    </li>
  )
}

export function SectionView({ s, hindi, saved, collection }: { s: LessonSection; hindi: boolean; saved: ReturnType<typeof useSavedTerms>; collection: string }) {
  return (
    <Card>
      <h2 className="text-lg font-semibold">{s.heading}</h2>
      <p className="mt-2 whitespace-pre-line leading-relaxed">{s.en}</p>
      {hindi && <p className="mt-2 whitespace-pre-line rounded-xl bg-slate-50 p-3 text-sm leading-relaxed dark:bg-slate-800/60" lang="hi">{s.hi}</p>}

      {s.rules && s.rules.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-600">Rules</p>
          <ol className="mt-1 list-decimal space-y-1.5 pl-5">
            {s.rules.map((r, i) => <li key={i}>{r.en}{hindi && <span className="block text-sm text-slate-500" lang="hi">{r.hi}</span>}</li>)}
          </ol>
        </div>
      )}

      {s.words && s.words.length > 0 && (
        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {s.words.map((w) => (
            <div key={w.en} className="flex items-start gap-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
              {w.emoji && <span className="text-2xl leading-none" aria-hidden>{w.emoji}</span>}
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{w.en}</p>
                {hindi && <p className="text-sm text-slate-500" lang="hi">{w.hi}</p>}
                {w.example && <p className="mt-1 text-xs text-slate-500">{w.example}</p>}
              </div>
              <ListenButton text={w.example ? `${w.en}. ${w.example}` : w.en} compact />
              <SaveButton compact saved={saved.has(w.en)} onSaved={saved.refresh}
                spec={{ term: w.en, hindiMeaning: w.hi, example: w.example, kind: w.en.includes(' ') ? 'phrase' : 'word', collection } satisfies SaveSpec} />
            </div>
          ))}
        </div>
      )}

      {s.examples && s.examples.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-600">Examples</p>
          <ul className="mt-1 divide-y divide-slate-100 dark:divide-slate-800">{s.examples.map((x, i) => <Line key={i} x={x} hindi={hindi} saved={saved} collection={collection} />)}</ul>
        </div>
      )}

      {s.table && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[320px] text-left text-sm">
            <thead><tr className="border-b border-slate-200 dark:border-slate-700">{s.table.columns.map((c) => <th key={c} className="px-3 py-2 font-semibold">{c}</th>)}</tr></thead>
            <tbody>{s.table.rows.map((r, i) => <tr key={i} className="border-b border-slate-100 last:border-0 dark:border-slate-800">{r.map((c, j) => <td key={j} className="px-3 py-2">{c}</td>)}</tr>)}</tbody>
          </table>
        </div>
      )}
    </Card>
  )
}

/** Multiple-choice quiz: answer everything, then check; explanations shown for each question. */
export function McqQuiz({ title = 'Quiz', questions, hindi, onFinish, best }: {
  title?: string; questions: Mcq[]; hindi: boolean; best?: number | null
  onFinish: (score: number, max: number) => Promise<void> | void
}) {
  const [picked, setPicked] = useState<(number | null)[]>(() => questions.map(() => null))
  const [submitted, setSubmitted] = useState(false)
  const [saving, setSaving] = useState(false)
  const score = questions.filter((q, i) => picked[i] === q.answer).length
  const all = picked.every((p) => p !== null)

  const submit = async () => {
    setSubmitted(true)
    setSaving(true)
    try { await onFinish(score, questions.length) } finally { setSaving(false) }
  }

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{title}</h2>
        {best !== undefined && best !== null && <Badge tone="green">Best {best}%</Badge>}
      </div>
      <ol className="mt-4 space-y-5">
        {questions.map((q, qi) => (
          <li key={q.id}>
            <p className="font-medium">{qi + 1}. {q.question}</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label={q.question}>
              {q.options.map((o, oi) => {
                const chosen = picked[qi] === oi
                const correct = submitted && oi === q.answer
                const wrong = submitted && chosen && oi !== q.answer
                return (
                  <button key={oi} role="radio" aria-checked={chosen} disabled={submitted}
                    onClick={() => setPicked((p) => p.map((v, i) => (i === qi ? oi : v)))}
                    className={cx('rounded-xl px-4 py-2.5 text-left text-sm ring-1 transition',
                      correct ? 'bg-emerald-50 ring-emerald-400 dark:bg-emerald-900/30'
                        : wrong ? 'bg-rose-50 ring-rose-400 dark:bg-rose-900/30'
                          : chosen ? 'bg-brand-50 ring-brand-400 dark:bg-brand-900/30'
                            : 'ring-slate-200 hover:bg-slate-50 dark:ring-slate-700 dark:hover:bg-slate-800')}>
                    {o}
                  </button>
                )
              })}
            </div>
            {submitted && (
              <p className={cx('mt-2 text-sm', picked[qi] === q.answer ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300')}>
                {picked[qi] === q.answer ? 'Correct. ' : `Answer: ${q.options[q.answer]}. `}{q.explanation}
                {hindi && q.explanationHindi && <span className="block text-slate-500" lang="hi">{q.explanationHindi}</span>}
              </p>
            )}
          </li>
        ))}
      </ol>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
        {submitted ? (
          <>
            <p className="font-semibold">Score: {score} / {questions.length}</p>
            <Button variant="secondary" disabled={saving} onClick={() => { setPicked(questions.map(() => null)); setSubmitted(false) }}><RotateCcw className="h-4 w-4" />Try again</Button>
          </>
        ) : (
          <>
            <p className="text-sm text-slate-500">{all ? 'Ready to check.' : 'Answer every question to check.'}</p>
            <Button disabled={!all} onClick={() => void submit()}>Check answers</Button>
          </>
        )}
      </div>
    </Card>
  )
}

/** A typed-answer exercise. Matching is exact after normalising case/punctuation; the model answer is always shown after checking. */
export function TypedExercise({ prompt, answer, accept, explanation, hint, label, onResult }: {
  prompt: ReactNode; answer: string; accept?: string[]; explanation: string; hint?: string; label: string
  onResult?: (correct: boolean) => void
}) {
  const [value, setValue] = useState('')
  const [result, setResult] = useState<boolean | null>(null)
  const [revealed, setRevealed] = useState(false)
  const check = () => {
    const ok = isCorrect(value, answer, accept)
    if (result === null) onResult?.(ok)
    setResult(ok)
  }
  return (
    <div className="rounded-xl ring-1 ring-slate-200 p-4 dark:ring-slate-700">
      <div className="text-sm font-medium">{prompt}</div>
      {hint && <p className="mt-0.5 text-xs text-slate-500">Hint: {hint}</p>}
      <form className="mt-2 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (value.trim()) check() }}>
        <Input aria-label={label} value={value} onChange={(e) => { setValue(e.target.value); if (result !== null && !revealed) setResult(null) }}
          className="min-w-0 flex-1" placeholder="Type your answer" autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={400} />
        <Button type="submit" variant="secondary" disabled={!value.trim()}>Check</Button>
        {!revealed && <Button type="button" variant="ghost" onClick={() => { setRevealed(true); if (result === null) onResult?.(false) }}><Eye className="h-4 w-4" />Show</Button>}
      </form>
      {(result !== null || revealed) && (
        <div className={cx('mt-2 rounded-lg p-2.5 text-sm', result ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-900/20 dark:text-emerald-100' : 'bg-slate-50 dark:bg-slate-800/60')} role="status">
          {result === true && <p className="flex items-center gap-1.5 font-semibold"><CircleCheck className="h-4 w-4" />Correct!</p>}
          {result === false && <p className="flex items-center gap-1.5 font-semibold text-rose-700 dark:text-rose-300"><X className="h-4 w-4" />Not quite — compare with the answer.</p>}
          <p className="mt-1 flex items-center gap-1.5"><Check className="h-4 w-4 shrink-0 text-emerald-600" /><span>{answer}</span><ListenButton text={answer} compact /></p>
          <p className="mt-1 text-slate-600 dark:text-slate-300">{explanation}</p>
          {result === false && <p className="mt-1 text-xs text-slate-500">Checked by exact match, so a correct answer written differently may show as “not quite”.</p>}
        </div>
      )}
    </div>
  )
}

export function PracticeSet({ items, onAllAnswered }: { items: PracticeItem[]; onAllAnswered?: (correct: number, total: number) => void }) {
  const [results, setResults] = useState<Record<string, boolean>>({})
  const done = Object.keys(results).length
  const correct = Object.values(results).filter(Boolean).length
  const reported = useRef(false)
  useEffect(() => {
    if (!reported.current && done === items.length && items.length > 0) { reported.current = true; onAllAnswered?.(correct, items.length) }
  }, [done, correct, items.length, onAllAnswered])
  const typeLabel: Record<PracticeItem['type'], string> = { translate: 'Translate', answer: 'Answer', fill: 'Fill in', rewrite: 'Rewrite' }
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Practice</h2>
        <span className="text-sm text-slate-500">{done}/{items.length} tried · {correct} right first time</span>
      </div>
      <div className="mt-4 space-y-3">
        {items.map((p) => (
          <TypedExercise key={p.id} label={p.prompt} answer={p.answer} accept={p.accept} explanation={p.explanation}
            prompt={<><Badge tone="brand">{typeLabel[p.type]}</Badge> <span className="ml-1">{p.prompt}</span></>}
            onResult={(ok) => setResults((r) => (p.id in r ? r : { ...r, [p.id]: ok }))} />
        ))}
      </div>
    </Card>
  )
}
