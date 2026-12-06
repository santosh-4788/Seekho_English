import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Ear, Headphones, Mic2, Pause, Play, RotateCcw, Snail, Volume2 } from 'lucide-react'
import { useToast } from '../../context/ToastContext'
import { api } from '../../services/api'
import { say, stopSaying, useSpeechCapabilities } from '../../features/speech/speech'
import { useCachedApi } from '../../features/learn/offline'
import type { ListeningExercise, ListeningSummary, PronunciationHistoryItem, PronunciationResult, PronunciationSet } from '../../services/types'
import { Badge, Button, Card, ErrorState, PageHeader, Skeleton, cx, formatDateTime } from '../../components/ui'
import { BackLink, HindiToggle, useHindi } from '../practice/parts'
import { OfflineNote } from '../learn/GrammarPages'
import { QuizRunner } from '../quiz/QuizRunner'
import { CapabilityPanel } from './SpeakingPages'
import { SpeechInput, type SpokenAnswer } from './SpeechInput'

const lvl = (l: string) => (l === 'PreA1' ? 'Pre-A1' : l)

// =====================================================================================================
// Pronunciation trainer
// =====================================================================================================

export function PronunciationPage() {
  const { caps } = useSpeechCapabilities()
  const hindi = useHindi()
  const toast = useToast()
  const sets = useCachedApi<PronunciationSet[]>('/api/pronunciation/sets')
  const [setSlug, setSetSlug] = useState<string | null>(null)
  const [itemIndex, setItemIndex] = useState(0)
  const [result, setResult] = useState<PronunciationResult | null>(null)
  const [history, setHistory] = useState<PronunciationHistoryItem[]>([])

  useEffect(() => { api<PronunciationHistoryItem[]>('/api/pronunciation/history').then(setHistory).catch(() => setHistory([])) }, [result])
  useEffect(() => () => stopSaying(), [])
  const set = sets.data?.find((s) => s.slug === setSlug) ?? null
  const item = set?.items[itemIndex]

  const check = async (a: SpokenAnswer) => {
    if (!item) return
    try {
      setResult(await api<PronunciationResult>('/api/pronunciation/check', { body: { expected: item.text, recognised: a.text, engine: a.engine, words: a.words } }))
    } catch (e) { toast((e as Error).message, 'error') }
  }

  return (
    <div>
      <BackLink to="/speak">Speaking</BackLink>
      <PageHeader title="Pronunciation trainer" subtitle={<>Listen, say it, and compare what was heard with what you meant to say.{hindi.show && <span className="block" lang="hi">सुनिए, बोलिए, और देखिए कि मशीन ने क्या सुना।</span>}</>} actions={<HindiToggle {...hindi} />} />
      {caps && !caps.serverRecognition && <CapabilityPanel caps={caps} />}
      {sets.fromCache && !sets.loading && <OfflineNote />}
      {sets.error && <ErrorState message={sets.error} onRetry={sets.retry} />}
      {!sets.data && !sets.error && <Skeleton className="h-48" />}

      {sets.data && !set && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {sets.data.map((s) => (
            <button key={s.slug} onClick={() => { setSetSlug(s.slug); setItemIndex(0); setResult(null) }} className="text-left">
              <Card className="h-full transition hover:-translate-y-0.5 hover:shadow-md">
                <div className="flex gap-1.5"><Badge tone="brand">{lvl(s.level)}</Badge><Badge>{s.items.length} items</Badge></div>
                <p className="mt-2 font-semibold">{s.title}</p>
                {hindi.show && <p className="text-xs text-slate-500" lang="hi">{s.hindiTitle}</p>}
                <p className="mt-1 text-sm text-slate-500">{s.focus}</p>
              </Card>
            </button>
          ))}
        </div>
      )}

      {set && item && (
        <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
          <div className="space-y-4">
            <button onClick={() => setSetSlug(null)} className="text-sm font-medium text-slate-500 hover:text-brand-600">← All sets</button>
            <Card className="bg-amber-50/60 text-sm dark:bg-amber-900/10">
              <p className="font-semibold">{set.title}</p>
              <p className="mt-1">{set.tip}</p>
              {hindi.show && <p className="mt-1 text-slate-600 dark:text-slate-300" lang="hi">{set.tipHindi}</p>}
            </Card>
            <Card className="text-center">
              <p className="text-xs text-slate-500">{itemIndex + 1} of {set.items.length}</p>
              <p className="mt-2 text-3xl font-bold">{item.text}</p>
              {item.ipa && <p className="mt-1 font-mono text-slate-500">{item.ipa}</p>}
              {item.hint && <p className="mt-1 text-sm text-slate-500">{item.hint}</p>}
              {hindi.show && item.hindiHint && <p className="text-sm text-slate-500" lang="hi">{item.hindiHint}</p>}
              <div className="mt-4 flex justify-center gap-2">
                <Button variant="secondary" onClick={() => void say(item.text, { serverVoice: caps?.serverVoice })}><Volume2 className="h-4 w-4" />Listen</Button>
                <Button variant="ghost" onClick={() => void say(item.text, { slow: true, serverVoice: caps?.serverVoice })}><Snail className="h-4 w-4" />Slowly</Button>
              </div>
            </Card>
            <Card>
              <p className="mb-2 font-medium">Now you say it</p>
              <SpeechInput key={item.text} caps={caps} onSubmit={check} submitLabel="Check" placeholder="Speak, or type what you would say" keepText />
            </Card>
            {result && <PronunciationResultCard r={result} hindi={hindi.show} />}
            <div className="flex justify-between">
              <Button variant="secondary" disabled={itemIndex === 0} onClick={() => { setItemIndex(itemIndex - 1); setResult(null) }}>Previous</Button>
              <Button disabled={itemIndex + 1 >= set.items.length} onClick={() => { setItemIndex(itemIndex + 1); setResult(null) }}>Next</Button>
            </div>
          </div>
          <aside>
            <Card>
              <p className="font-semibold">Recent tries</p>
              {history.length === 0 ? <p className="mt-2 text-sm text-slate-500">Your attempts appear here.</p> : (
                <ul className="mt-2 space-y-2 text-sm">
                  {history.slice(0, 12).map((h, i) => (
                    <li key={i} className="flex justify-between gap-2"><span className="min-w-0 truncate">{h.expected}</span><span className="shrink-0 text-xs text-slate-500">{h.accuracyPercent}% · {formatDateTime(h.createdAt)}</span></li>
                  ))}
                </ul>
              )}
            </Card>
          </aside>
        </div>
      )}
    </div>
  )
}

function PronunciationResultCard({ r, hindi }: { r: PronunciationResult; hindi: boolean }) {
  return (
    <Card>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-semibold">Words matched: {r.matchedWords} of {r.expectedWords} ({r.accuracyPercent}%)</p>
        <span className="flex gap-2 text-xs">
          <span className="text-emerald-700 dark:text-emerald-300">■ heard correctly</span><span className="text-rose-700 dark:text-rose-300">■ missing</span><span className="text-slate-500">■ extra</span>
        </span>
      </div>
      <p className="mt-3 flex flex-wrap gap-1.5 text-lg">
        {r.tokens.map((t, i) => (
          <span key={i} className={cx('rounded-md px-1.5', t.status === 'correct' ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100' : t.status === 'missing' ? 'bg-rose-100 text-rose-900 line-through decoration-rose-400 dark:bg-rose-900/40 dark:text-rose-100' : 'bg-slate-100 italic text-slate-500 dark:bg-slate-800')}>{t.word}</span>
        ))}
      </p>
      {r.unsureWords.length > 0 && <p className="mt-3 text-sm"><span className="font-medium">The recogniser was unsure about:</span> {r.unsureWords.join(', ')} — practise these sounds.</p>}
      {r.grammar && r.grammar.issues.length > 0 && (
        <div className="mt-3 rounded-lg bg-amber-50 p-3 text-sm dark:bg-amber-900/20">
          <p className="font-medium">Grammar in what was heard:</p>
          <ul className="ml-5 list-disc">{r.grammar.issues.map((i, k) => <li key={k}>{i.message}{hindi && i.messageHindi && <span className="block text-slate-600" lang="hi">{i.messageHindi}</span>}</li>)}</ul>
        </div>
      )}
      <p className="mt-3 text-xs text-slate-500">{r.note} This is a word comparison, not a pronunciation score.</p>
    </Card>
  )
}

// =====================================================================================================
// Listening academy
// =====================================================================================================

const CATEGORIES: Record<string, string> = { basic: 'Basic English', conversation: 'Conversations', story: 'Stories', announcement: 'Announcements', professional: 'Professional' }

export function ListeningListPage() {
  const state = useCachedApi<ListeningSummary[]>('/api/listening')
  const hindi = useHindi()
  return (
    <div>
      <PageHeader title="Listening" subtitle={<>Listen first, answer the questions, then read the transcript.{hindi.show && <span className="block" lang="hi">पहले सुनिए, सवालों के जवाब दीजिए, फिर लिखा हुआ पढ़िए।</span>}</>} actions={<HindiToggle {...hindi} />} />
      {state.fromCache && !state.loading && <OfflineNote />}
      {state.error && <ErrorState message={state.error} onRetry={state.retry} />}
      {!state.data && !state.error && <Skeleton className="h-48" />}
      <div className="space-y-6">
        {Object.entries(CATEGORIES).map(([key, title]) => {
          const list = (state.data ?? []).filter((x) => x.category === key)
          if (list.length === 0) return null
          return (
            <section key={key}>
              <h2 className="mb-2 font-semibold">{title}</h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {list.map((x) => (
                  <Link key={x.slug} to={`/listening/${x.slug}`}>
                    <Card className="flex h-full items-center gap-3 transition hover:-translate-y-0.5 hover:shadow-md">
                      <Headphones className="h-8 w-8 shrink-0 text-brand-600" />
                      <span className="min-w-0"><span className="block font-medium">{x.title}</span><span className="text-xs text-slate-500">{lvl(x.level)} · {x.questions} questions</span></span>
                    </Card>
                  </Link>
                ))}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}

export function ListeningExercisePage() {
  const { slug = '' } = useParams()
  const state = useCachedApi<ListeningExercise>(`/api/listening/${encodeURIComponent(slug)}`)
  const { caps } = useSpeechCapabilities()
  const hindi = useHindi()
  const [playing, setPlaying] = useState<number | null>(null)
  const [slow, setSlow] = useState(false)
  const [finished, setFinished] = useState(false)
  const [run, setRun] = useState(0)
  const stopRef = useMemo(() => ({ stop: false }), [])
  useEffect(() => () => { stopRef.stop = true; stopSaying() }, [stopRef])

  const x = state.data
  const speakers = useMemo(() => [...new Set(x?.lines.map((l) => l.speaker) ?? [])], [x])
  const playFrom = async (start: number, only = false) => {
    if (!x) return
    stopRef.stop = false
    for (let i = start; i < x.lines.length && !stopRef.stop; i++) {
      setPlaying(i)
      await say(x.lines[i].text, { slow, voiceIndex: speakers.indexOf(x.lines[i].speaker), serverVoice: caps?.serverVoice })
      if (only) break
    }
    setPlaying(null)
  }
  const stop = () => { stopRef.stop = true; stopSaying(); setPlaying(null) }

  return (
    <div>
      <BackLink to="/listening">Listening</BackLink>
      {state.error && <ErrorState message={state.error} onRetry={state.retry} />}
      {!x && !state.error && <Skeleton className="h-64" />}
      {x && (
        <>
          <PageHeader title={x.title} subtitle={<span className="flex gap-1.5"><Badge tone="brand">{CATEGORIES[x.category]}</Badge><Badge>{lvl(x.level)}</Badge></span>} actions={<HindiToggle {...hindi} />} />
          <Card className="mb-5">
            <div className="flex flex-wrap items-center gap-2">
              {playing === null
                ? <Button onClick={() => void playFrom(0)}><Play className="h-4 w-4" />Play</Button>
                : <Button variant="secondary" onClick={stop}><Pause className="h-4 w-4" />Stop</Button>}
              <Button variant="ghost" onClick={() => setSlow((s) => !s)} aria-pressed={slow}><Snail className="h-4 w-4" />{slow ? 'Slow: on' : 'Slow: off'}</Button>
              <span className="text-sm text-slate-500"><Ear className="mr-1 inline h-4 w-4" />{x.lines.length} parts · {speakers.length} speaker{speakers.length === 1 ? '' : 's'}</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Replay one part">
              {x.lines.map((l, i) => (
                <button key={i} onClick={() => void playFrom(i, true)} className={cx('rounded-lg px-2.5 py-1 text-xs ring-1', playing === i ? 'bg-brand-600 text-white ring-brand-600' : 'ring-slate-200 dark:ring-slate-700')}>
                  {finished ? l.speaker : `Part ${i + 1}`}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-slate-500">Replay any part as often as you like. Voices: {caps?.serverVoice ? 'server' : 'your device'}{!caps?.serverVoice && speakers.length > 1 ? ' (different speakers use different voices where your device has them)' : ''}.</p>
          </Card>

          {!finished ? (
            <QuizRunner key={run} hindi={hindi.show} exitLabel="Show transcript" onExit={() => setFinished(true)}
              set={{ quizKey: x.quizKey, mode: 'listening', title: x.title, timeLimitSeconds: null, instantFeedback: true, questions: x.questions, passages: [] }} />
          ) : (
            <Card>
              <div className="flex items-center justify-between"><h2 className="font-semibold">Transcript</h2><Button size="sm" variant="secondary" onClick={() => { setFinished(false); setRun((r) => r + 1) }}><RotateCcw className="h-4 w-4" />Answer again</Button></div>
              <div className="mt-3 space-y-2">
                {x.lines.map((l, i) => (
                  <p key={i} className={cx(playing === i && 'rounded bg-brand-50 dark:bg-brand-900/30')}><span className="font-semibold">{l.speaker}:</span> {l.text}</p>
                ))}
              </div>
              {hindi.show && x.hindiSummary && <p className="mt-4 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/60" lang="hi">{x.hindiSummary}</p>}
              <div className="mt-4"><Link to="/speak/pronunciation" className="inline-flex items-center gap-1 text-sm font-medium text-brand-600"><Mic2 className="h-4 w-4" />Practise saying these sentences</Link></div>
            </Card>
          )}
        </>
      )}
    </div>
  )
}
