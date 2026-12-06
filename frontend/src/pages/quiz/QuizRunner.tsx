import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, CircleCheck, Clock, Flag, Mic, RotateCcw, Square, Undo2, Volume2, X } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { answerText, grade, isRight, isSelfChecked, isTyped, score, seededShuffle, submitAttempt, wordCount, type Answer } from '../../features/quiz/grading'
import { canSpeak, speak } from '../../services/speech'
import type { GrammarCheck, Passage, Question, QuizSet } from '../../services/types'
import { api } from '../../services/api'
import { Badge, Button, Card, Input, Modal, Textarea, cx } from '../../components/ui'

const TYPE_LABEL: Record<Question['type'], string> = {
  Mcq: 'Choose the answer', TrueFalse: 'True or false', FillBlank: 'Fill in the blank', Match: 'Match the following', Rearrange: 'Rearrange the words',
  Correction: 'Correct the sentence', FindMistake: 'Find the mistake', TranslateHiEn: 'Hindi → English', TranslateEnHi: 'English → Hindi',
  QuestionAnswer: 'Answer the question', Dictation: 'Listen and type', Writing: 'Writing task', Speaking: 'Speaking task',
}

export interface QuizResult { score: number; max: number; selfChecked: number; answers: Answer[] }

/**
 * Runs any quiz: instant feedback (practice) or exam style (timed, results at the end). The device grades for
 * feedback; the attempt is saved locally and synced, and the server re-grades it.
 */
export function QuizRunner({ set, hindi, onExit, onRetake, onSaved, exitLabel = 'Done', submit = true }: {
  set: QuizSet; hindi: boolean; onExit: () => void; onRetake?: () => void; onSaved?: (r: QuizResult) => void; exitLabel?: string
  /** false = the caller records the result itself (e.g. as a game score). */
  submit?: boolean
}) {
  const { engine } = useAuth()
  const toast = useToast()
  const qs = set.questions
  const [index, setIndex] = useState(0)
  const [responses, setResponses] = useState<Record<string, string>>({})
  const [answers, setAnswers] = useState<Record<string, Answer>>({})       // checked answers (instant mode) / results (exam)
  const [phase, setPhase] = useState<'answering' | 'rating' | 'done'>('answering')
  const [confirmSubmit, setConfirmSubmit] = useState(false)
  const started = useRef(Date.now())
  const [now, setNow] = useState(Date.now())
  const passages = useMemo(() => new Map(set.passages.map((p) => [p.slug, p])), [set.passages])
  const exam = !set.instantFeedback

  // Timer for timed tests; auto-submits when it reaches zero.
  const remaining = set.timeLimitSeconds ? Math.max(0, set.timeLimitSeconds - Math.floor((now - started.current) / 1000)) : null
  useEffect(() => {
    if (!set.timeLimitSeconds || phase !== 'answering') return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [set.timeLimitSeconds, phase])
  useEffect(() => { if (remaining === 0 && phase === 'answering') finishExam() }, [remaining]) // eslint-disable-line react-hooks/exhaustive-deps

  const q = qs[index]
  const checked = answers[q?.key]

  const save = async (final: Record<string, Answer>) => {
    const list = qs.map((x) => final[x.key] ?? { key: x.key, response: responses[x.key] ?? '', auto: grade(x, responses[x.key]), selfCorrect: null })
    setPhase('done')
    const r = { ...score(list), answers: list }
    if (engine && submit) {
      try {
        await submitAttempt(engine, set.quizKey, set.mode, set.title, list, Math.round((Date.now() - started.current) / 1000))
      } catch {
        toast('Could not save the result on this device', 'error')
      }
    }
    onSaved?.(r)
  }

  // ---------- instant mode ----------
  const check = () => {
    const response = responses[q.key] ?? ''
    setAnswers((a) => ({ ...a, [q.key]: { key: q.key, response, auto: grade(q, response), selfCorrect: null } }))
  }
  const rateSelf = (right: boolean) => setAnswers((a) => ({ ...a, [q.key]: { ...a[q.key], selfCorrect: right } }))
  const next = () => {
    if (index + 1 < qs.length) setIndex(index + 1)
    else void save(answers)
  }

  // ---------- exam mode ----------
  function finishExam() {
    const graded: Record<string, Answer> = {}
    for (const x of qs) graded[x.key] = { key: x.key, response: responses[x.key] ?? '', auto: grade(x, responses[x.key]), selfCorrect: null }
    setAnswers(graded)
    setConfirmSubmit(false)
    if (qs.some(isSelfChecked)) setPhase('rating')
    else void save(graded)
  }

  if (phase === 'done' || phase === 'rating') {
    const list = qs.map((x) => answers[x.key])
    const s = score(list.filter(Boolean))
    const needRating = phase === 'rating' && qs.filter(isSelfChecked).some((x) => answers[x.key]?.selfCorrect === null)
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Card className="text-center">
          <p className="text-sm text-slate-500">{set.title}</p>
          {phase === 'rating' ? (
            <p className="mt-2 font-semibold">Rate your own answers to the open questions below, then save.</p>
          ) : (
            <>
              <p className="mt-1 text-5xl font-bold text-brand-600">{s.score}<span className="text-2xl text-slate-400">/{s.max}</span></p>
              <p className="mt-1 text-sm text-slate-500">{Math.round((100 * s.score) / Math.max(1, s.max))}% correct{s.selfChecked > 0 && ` · ${s.selfChecked} rated by you`}</p>
            </>
          )}
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {phase === 'rating'
              ? <Button disabled={needRating} onClick={() => void save(answers)}><Check className="h-4 w-4" />Save results</Button>
              : <>
                {onRetake && <Button variant="secondary" onClick={onRetake}><RotateCcw className="h-4 w-4" />Retake</Button>}
                <Button onClick={onExit}>{exitLabel}</Button>
              </>}
          </div>
        </Card>
        {qs.map((x, i) => {
          const a = answers[x.key]
          if (!a) return null
          return (
            <Card key={x.key} className={cx('border-l-4', a.auto === null ? 'border-l-slate-300' : isRight(a) ? 'border-l-emerald-500' : 'border-l-rose-500')}>
              <div className="flex items-start gap-2">
                <span className="text-sm font-semibold text-slate-500">{i + 1}.</span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{x.prompt}</p>
                  {a.response && x.type !== 'Match' && <p className="mt-1 text-sm"><span className="text-slate-500">Your answer: </span>{displayResponse(x, a.response)}</p>}
                  <Feedback q={x} a={a} hindi={hindi} onRate={phase === 'rating' && a.auto === null ? (right) => setAnswers((m) => ({ ...m, [x.key]: { ...m[x.key], selfCorrect: right } })) : undefined} />
                </div>
              </div>
            </Card>
          )
        })}
      </div>
    )
  }

  const passage = q.passage ? passages.get(q.passage) : undefined
  const answeredCount = qs.filter((x) => (responses[x.key] ?? '').trim() !== '' || answers[x.key]).length

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <button onClick={onExit} className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-brand-600"><X className="h-4 w-4" />Leave</button>
        <span className="text-sm font-medium">{set.title}</span>
        <span className="flex items-center gap-3 text-sm text-slate-500">
          {remaining !== null && <span className={cx('inline-flex items-center gap-1 font-mono font-semibold', remaining < 60 && 'text-rose-600')} role="timer" aria-label="Time left"><Clock className="h-4 w-4" />{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}</span>}
          {index + 1}/{qs.length}
        </span>
      </div>
      <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-full bg-brand-500 transition-all" style={{ width: `${(100 * (exam ? answeredCount : index)) / qs.length}%` }} /></div>

      {passage && <PassageCard p={passage} hindi={hindi} />}

      <Card>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Badge tone="brand">{TYPE_LABEL[q.type]}</Badge>
          <Badge>{q.level}</Badge>
          {isSelfChecked(q) && <Badge tone="amber">You check this one</Badge>}
        </div>
        <QuestionView key={q.key} q={q} value={responses[q.key] ?? ''} locked={!!checked} hindi={hindi}
          onChange={(v) => setResponses((r) => ({ ...r, [q.key]: v }))} />
        {checked && <Feedback q={q} a={checked} hindi={hindi} onRate={checked.auto === null ? rateSelf : undefined}
          onOverride={checked.auto === false && isTyped(q) && checked.selfCorrect !== true ? () => rateSelf(true) : undefined} />}
      </Card>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        {exam ? (
          <>
            <Button variant="secondary" disabled={index === 0} onClick={() => setIndex(index - 1)}><ArrowLeft className="h-4 w-4" />Back</Button>
            {index + 1 < qs.length
              ? <Button onClick={() => setIndex(index + 1)}>Next<ArrowRight className="h-4 w-4" /></Button>
              : <Button onClick={() => setConfirmSubmit(true)}><Flag className="h-4 w-4" />Finish</Button>}
          </>
        ) : !checked ? (
          <>
            <Button variant="ghost" onClick={() => { setResponses((r) => ({ ...r, [q.key]: r[q.key] ?? '' })); check() }}>I don't know</Button>
            <Button onClick={check} disabled={!isSelfChecked(q) && !(responses[q.key] ?? '').trim()}>{isSelfChecked(q) ? 'Show model answer' : 'Check'}</Button>
          </>
        ) : (
          <>
            <span />
            <Button onClick={next} disabled={checked.auto === null && checked.selfCorrect === null}>{index + 1 < qs.length ? 'Next' : 'See results'}<ArrowRight className="h-4 w-4" /></Button>
          </>
        )}
      </div>

      {exam && (
        <div className="mt-4 flex flex-wrap gap-1.5" aria-label="Questions">
          {qs.map((x, i) => (
            <button key={x.key} onClick={() => setIndex(i)} aria-label={`Question ${i + 1}`}
              className={cx('h-8 w-8 rounded-lg text-xs font-semibold ring-1', i === index ? 'bg-brand-600 text-white ring-brand-600'
                : (responses[x.key] ?? '').trim() ? 'bg-brand-50 text-brand-700 ring-brand-200 dark:bg-brand-900/40 dark:text-brand-200' : 'ring-slate-200 dark:ring-slate-700')}>{i + 1}</button>
          ))}
        </div>
      )}

      <Modal open={confirmSubmit} onClose={() => setConfirmSubmit(false)} title="Finish the test?">
        <p className="text-sm">{answeredCount < qs.length ? `${qs.length - answeredCount} question(s) are not answered and will count as wrong.` : 'All questions are answered.'}</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmSubmit(false)}>Keep going</Button>
          <Button onClick={finishExam}>Finish and see results</Button>
        </div>
      </Modal>
    </div>
  )
}

function displayResponse(q: Question, r: string) {
  if (q.type === 'Mcq') return q.options[Number(r)] ?? '—'
  if (q.type === 'TrueFalse') return r === 'true' ? 'True' : r === 'false' ? 'False' : '—'
  if (q.type === 'FindMistake') return r === '' ? '—' : `“${q.segments[Number(r)]}”`
  return r
}

export function PassageCard({ p, hindi }: { p: Passage; hindi: boolean }) {
  const [open, setOpen] = useState(true)
  return (
    <Card className="mb-4 bg-amber-50/40 dark:bg-amber-900/10">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">{p.title} <span className="text-xs font-normal text-slate-500">· {p.level}</span></h3>
        <span className="flex items-center gap-1">
          {canSpeak && <button onClick={() => speak(p.text)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Listen to the passage"><Volume2 className="h-4 w-4" /></button>}
          <button onClick={() => setOpen((o) => !o)} className="text-sm font-medium text-brand-600">{open ? 'Hide text' : 'Show text'}</button>
        </span>
      </div>
      {open && (
        <>
          <div className="mt-2 max-h-80 space-y-3 overflow-y-auto leading-relaxed">{p.text.split(/\n\n+/).map((para, i) => <p key={i}>{para}</p>)}</div>
          {hindi && p.hindiSummary && <details className="mt-3 text-sm"><summary className="cursor-pointer text-slate-500">हिंदी सारांश</summary><p className="mt-1" lang="hi">{p.hindiSummary}</p></details>}
        </>
      )}
    </Card>
  )
}

function Feedback({ q, a, hindi, onRate, onOverride }: { q: Question; a: Answer; hindi: boolean; onRate?: (right: boolean) => void; onOverride?: () => void }) {
  const self = a.auto === null
  return (
    <div className={cx('mt-4 rounded-xl p-3 text-sm', self ? 'bg-slate-50 dark:bg-slate-800/60' : isRight(a) ? 'bg-emerald-50 text-emerald-950 dark:bg-emerald-900/20 dark:text-emerald-50' : 'bg-rose-50 text-rose-950 dark:bg-rose-900/20 dark:text-rose-50')} role="status">
      {!self && <p className="flex items-center gap-1.5 font-semibold">{isRight(a) ? <><CircleCheck className="h-4 w-4" />{a.auto ? 'Correct!' : 'Counted as correct (your rating)'}</> : <><X className="h-4 w-4" />Not quite</>}</p>}
      <p className="mt-1"><span className="font-medium">{self ? 'Model answer: ' : 'Answer: '}</span>{answerText(q)}</p>
      {canSpeak && !['Mcq', 'TrueFalse', 'Match', 'FindMistake', 'TranslateEnHi'].includes(q.type) && (
        <button onClick={() => speak(q.answer)} className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-brand-700 dark:text-brand-300"><Volume2 className="h-3.5 w-3.5" />Listen</button>
      )}
      {q.explanation && <p className="mt-1 text-slate-700 dark:text-slate-300">{q.explanation}</p>}
      {hindi && q.explanationHindi && <p className="text-slate-600 dark:text-slate-400" lang="hi">{q.explanationHindi}</p>}
      {self && ['Writing', 'QuestionAnswer', 'Speaking'].includes(q.type) && a.response.trim().length > 3 && <GrammarCheckButton text={a.response} hindi={hindi} />}
      {self && q.checklist.length > 0 && (
        <div className="mt-2"><p className="font-medium">Check your answer:</p><ul className="ml-5 list-disc">{q.checklist.map((c) => <li key={c}>{c}</li>)}</ul></div>
      )}
      {onRate && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-slate-600 dark:text-slate-300">How did you do?</span>
          <Button size="sm" variant={a.selfCorrect === false ? 'primary' : 'secondary'} onClick={() => onRate(false)}>Needs work</Button>
          <Button size="sm" variant={a.selfCorrect === true ? 'primary' : 'secondary'} onClick={() => onRate(true)}>I got it right</Button>
        </div>
      )}
      {onOverride && (
        <p className="mt-2 text-xs">Answers are checked by exact match. If yours means the same and is correct English,{' '}
          <button onClick={onOverride} className="font-semibold underline">count mine as correct</button> (marked as your rating).</p>
      )}
    </div>
  )
}

/** Grammar feedback on the learner's own writing (LanguageTool on the server when installed, else built-in rules). */
function GrammarCheckButton({ text, hindi }: { text: string; hindi: boolean }) {
  const [result, setResult] = useState<GrammarCheck | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (result) {
    return (
      <div className="mt-2 rounded-lg bg-white/70 p-2 dark:bg-slate-900/40">
        {result.issues.length === 0
          ? <p className="text-emerald-700 dark:text-emerald-300">No grammar problems found{result.source === 'basic' ? ' by the basic checker (it only knows common mistakes)' : ''}.</p>
          : <>
            <p className="font-medium">Grammar check{result.source === 'basic' ? ' (basic)' : ''}:</p>
            <ul className="ml-5 list-disc">{result.issues.slice(0, 8).map((i, k) => (
              <li key={k}>“{text.slice(i.offset, i.offset + i.length)}” — {i.message}{i.replacements[0] && <> → <strong>{i.replacements[0]}</strong></>}{hindi && i.messageHindi && <span className="block text-slate-500" lang="hi">{i.messageHindi}</span>}</li>
            ))}</ul>
          </>}
      </div>
    )
  }
  return (
    <div className="mt-2">
      <Button size="sm" variant="secondary" loading={busy} onClick={async () => {
        setBusy(true); setError(null)
        try { setResult(await api<GrammarCheck>('/api/speech/grammar', { body: { text: text.slice(0, 2000) } })) }
        catch (e) { setError((e as Error).message) }
        finally { setBusy(false) }
      }}>Check my grammar</Button>
      {error && <span className="ml-2 text-xs text-rose-600">{error}</span>}
    </div>
  )
}

export function QuestionView({ q, value, onChange, locked, hindi }: { q: Question; value: string; onChange: (v: string) => void; locked: boolean; hindi: boolean }) {
  const prompt = (
    <>
      <p className="text-lg font-medium">{q.type === 'Dictation' ? 'Listen and type what you hear.' : q.prompt}</p>
      {hindi && q.promptHindi && <p className="text-sm text-slate-500" lang="hi">{q.promptHindi}</p>}
    </>
  )
  switch (q.type) {
    case 'Mcq':
    case 'TrueFalse': {
      const opts = q.type === 'TrueFalse' ? [['true', 'True'], ['false', 'False']] : q.options.map((o, i) => [String(i), o])
      return (
        <>
          {prompt}
          <div className="mt-4 grid gap-2 sm:grid-cols-2" role="radiogroup">
            {opts.map(([v, label]) => (
              <button key={v} role="radio" aria-checked={value === v} disabled={locked} onClick={() => onChange(v)}
                className={cx('rounded-xl px-4 py-3 text-left ring-1 transition', value === v ? 'bg-brand-50 ring-2 ring-brand-500 dark:bg-brand-900/40' : 'ring-slate-200 hover:bg-slate-50 dark:ring-slate-700 dark:hover:bg-slate-800')}>
                {label}
              </button>
            ))}
          </div>
        </>
      )
    }
    case 'FindMistake':
      return (
        <>
          {prompt}
          <p className="mt-1 text-sm text-slate-500">Tap the part that is wrong.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {q.segments.map((s, i) => (
              <button key={i} disabled={locked} onClick={() => onChange(String(i))} aria-pressed={value === String(i)}
                className={cx('rounded-lg px-3 py-2 text-lg ring-1', value === String(i) ? 'bg-rose-50 ring-2 ring-rose-400 dark:bg-rose-900/30' : 'ring-slate-200 hover:bg-slate-50 dark:ring-slate-700 dark:hover:bg-slate-800')}>{s}</button>
            ))}
          </div>
        </>
      )
    case 'Match': return <><>{prompt}</><MatchView q={q} value={value} onChange={onChange} locked={locked} /></>
    case 'Rearrange': return <><>{prompt}</><RearrangeView q={q} value={value} onChange={onChange} locked={locked} /></>
    case 'Writing':
    case 'Speaking':
    case 'TranslateEnHi':
    case 'QuestionAnswer':
      if (q.type === 'QuestionAnswer' && q.autoGrade) break
      return (
        <>
          {prompt}
          {q.type === 'Speaking' && <Recorder />}
          <Textarea className="mt-3 min-h-28" value={value} onChange={(e) => onChange(e.target.value)} disabled={locked} maxLength={4000}
            placeholder={q.type === 'Speaking' ? 'Optional: write down what you said, or notes' : q.type === 'TranslateEnHi' ? 'हिंदी में लिखिए…' : 'Write your answer…'}
            aria-label="Your answer" lang={q.type === 'TranslateEnHi' ? 'hi' : undefined} />
          {q.type === 'Writing' && <p className="mt-1 text-xs text-slate-500">{wordCount(value)} words{q.minWords ? ` · aim for at least ${q.minWords}` : ''} · stays on this device unless you save the quiz</p>}
        </>
      )
  }
  // typed answers
  return (
    <>
      {prompt}
      {q.type === 'Dictation' && (
        canSpeak
          ? <div className="mt-3 flex gap-2"><Button variant="secondary" onClick={() => speak(q.answer)}><Volume2 className="h-4 w-4" />Play</Button><Button variant="ghost" onClick={() => speak(q.answer, 0.6)}>Play slowly</Button></div>
          : <p className="mt-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-900 dark:bg-amber-900/30 dark:text-amber-100">This browser has no speech voice, so dictation can't play here. Try Chrome, Edge or Safari.</p>
      )}
      {q.type === 'Correction' && !value && !locked && <p className="mt-2 text-xs text-slate-500">Rewrite the whole sentence correctly.</p>}
      <Input className="mt-3 h-12 text-base" value={value} disabled={locked} autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={400}
        onChange={(e) => onChange(e.target.value)} placeholder={q.type === 'FillBlank' ? 'The missing word(s)' : 'Type your answer'} aria-label="Your answer"
        onFocus={() => { if (q.type === 'Correction' && !value) onChange(q.prompt) }} />
    </>
  )
}

function MatchView({ q, value, onChange, locked }: { q: Question; value: string; onChange: (v: string) => void; locked: boolean }) {
  const right = useMemo(() => seededShuffle(q.pairs.map((p, i) => ({ text: p[1], i })), q.key), [q])
  const assigned: number[] = value ? JSON.parse(value) : q.pairs.map(() => -1)
  const [left, setLeft] = useState<number | null>(null)
  const pick = (ri: number) => {
    if (left === null || locked) return
    const next = assigned.map((v) => (v === ri ? -1 : v))
    next[left] = ri
    onChange(JSON.stringify(next))
    setLeft(next.findIndex((v) => v === -1) === -1 ? null : next.findIndex((v) => v === -1))
  }
  return (
    <div className="mt-4">
      <p className="mb-2 text-sm text-slate-500">Tap an item on the left, then its match on the right.</p>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          {q.pairs.map((p, i) => (
            <button key={i} disabled={locked} onClick={() => setLeft(i)}
              className={cx('flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-sm ring-1', left === i ? 'ring-2 ring-brand-500' : 'ring-slate-200 dark:ring-slate-700')}>
              <span>{p[0]}</span>
              {assigned[i] >= 0 && <span className="truncate rounded-md bg-brand-50 px-2 py-0.5 text-xs text-brand-700 dark:bg-brand-900/40 dark:text-brand-200">{q.pairs[assigned[i]][1]}</span>}
            </button>
          ))}
        </div>
        <div className="space-y-2">
          {right.map((r) => (
            <button key={r.i} disabled={locked || left === null} onClick={() => pick(r.i)}
              className={cx('w-full rounded-xl px-3 py-2.5 text-left text-sm ring-1 ring-slate-200 dark:ring-slate-700', assigned.includes(r.i) && 'opacity-50', left !== null && 'hover:bg-slate-50 dark:hover:bg-slate-800')}>{r.text}</button>
          ))}
        </div>
      </div>
      {!locked && assigned.some((v) => v >= 0) && <button onClick={() => onChange('')} className="mt-2 inline-flex items-center gap-1 text-xs text-slate-500"><Undo2 className="h-3.5 w-3.5" />Clear</button>}
    </div>
  )
}

function RearrangeView({ q, value, onChange, locked }: { q: Question; value: string; onChange: (v: string) => void; locked: boolean }) {
  const tokens = useMemo(() => {
    const words = q.answer.trim().split(/\s+/).map((w, i) => ({ w, i }))
    let s = seededShuffle(words, q.key)
    if (s.every((x, i) => x.i === i) && s.length > 1) s = [...s.slice(1), s[0]]
    return s
  }, [q])
  const [chosen, setChosen] = useState<number[]>([])
  const update = (next: number[]) => { setChosen(next); onChange(next.map((i) => tokens.find((t) => t.i === i)!.w).join(' ')) }
  useEffect(() => { if (!value && chosen.length) setChosen([]) }, [value]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="mt-4">
      <div className="min-h-14 rounded-xl border-2 border-dashed border-slate-200 p-2 dark:border-slate-700" aria-label="Your sentence">
        <div className="flex flex-wrap gap-1.5">
          {chosen.map((i) => <button key={i} disabled={locked} onClick={() => update(chosen.filter((c) => c !== i))} className="rounded-lg bg-brand-600 px-3 py-1.5 text-white">{tokens.find((t) => t.i === i)!.w}</button>)}
          {chosen.length === 0 && <span className="p-1.5 text-sm text-slate-400">Tap the words below in the right order</span>}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {tokens.filter((t) => !chosen.includes(t.i)).map((t) => (
          <button key={t.i} disabled={locked} onClick={() => update([...chosen, t.i])} className="rounded-lg px-3 py-1.5 ring-1 ring-slate-300 hover:bg-slate-50 dark:ring-slate-600 dark:hover:bg-slate-800">{t.w}</button>
        ))}
      </div>
      {!locked && chosen.length > 0 && <button onClick={() => update([])} className="mt-2 inline-flex items-center gap-1 text-xs text-slate-500"><Undo2 className="h-3.5 w-3.5" />Start again</button>}
    </div>
  )
}

/** Records the learner on this device only (MediaRecorder) so they can listen back. Nothing is uploaded. */
function Recorder() {
  const supported = typeof window !== 'undefined' && 'MediaRecorder' in window && !!navigator.mediaDevices?.getUserMedia
  const [state, setState] = useState<'idle' | 'recording' | 'denied'>('idle')
  const [url, setUrl] = useState<string | null>(null)
  const rec = useRef<MediaRecorder | null>(null)
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  if (!supported) return <p className="mt-2 text-xs text-slate-500">Say your answer aloud. (Recording isn't available in this browser.)</p>
  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const r = new MediaRecorder(stream)
      const chunks: Blob[] = []
      r.ondataavailable = (e) => chunks.push(e.data)
      r.onstop = () => { stream.getTracks().forEach((t) => t.stop()); setUrl(URL.createObjectURL(new Blob(chunks, { type: r.mimeType }))) }
      r.start()
      rec.current = r
      setState('recording')
    } catch { setState('denied') }
  }
  const stop = () => { rec.current?.stop(); setState('idle') }
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
      {state === 'recording'
        ? <Button variant="danger" size="sm" onClick={stop}><Square className="h-4 w-4" />Stop</Button>
        : <Button variant="secondary" size="sm" onClick={() => void start()}><Mic className="h-4 w-4" />{url ? 'Record again' : 'Record yourself'}</Button>}
      {url && state !== 'recording' && <audio controls src={url} className="h-9" />}
      <span className="text-xs text-slate-500">{state === 'denied' ? 'Microphone permission was refused.' : 'Stays on this device — never uploaded.'}</span>
    </div>
  )
}
