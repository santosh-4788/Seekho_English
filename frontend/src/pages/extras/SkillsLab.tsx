import { useMemo, useState } from 'react'
import { Brain, Image as ImageIcon, Mic, RotateCcw, Snail, Volume2, Waves } from 'lucide-react'
import { api } from '../../services/api'
import { useToast } from '../../context/ToastContext'
import { useApiData } from '../../features/useApiData'
import { browserConsentGiven, browserRecognitionSupported, giveBrowserConsent, recogniseInBrowser, say } from '../../features/speech/speech'
import type { GrammarCheck, PronunciationHistoryItem, PronunciationResult, PronunciationSet } from '../../services/types'
import { Badge, Button, Card, ErrorState, PageHeader, Skeleton, Textarea, cx } from '../../components/ui'
import { HindiToggle, useHindi } from '../practice/parts'
import { GrammarFeedback } from './PracticePlusPages'

type Tab = 'shadow' | 'thinking' | 'picture'

/** Listen with the browser's recogniser (asks once, because some browsers send audio to their maker). */
async function listen(): Promise<string | null> {
  if (!browserRecognitionSupported) return null
  if (!browserConsentGiven()) {
    if (!window.confirm('Speech recognition is done by your browser. Some browsers (for example Chrome) send the audio to their maker to turn it into text. Continue?')) return null
    giveBrowserConsent(true)
  }
  return recogniseInBrowser().promise
}

function MicButton({ onText, label = 'Speak' }: { onText: (t: string) => void; label?: string }) {
  const [on, setOn] = useState(false)
  const toast = useToast()
  if (!browserRecognitionSupported) return null
  return (
    <Button variant="secondary" disabled={on} onClick={async () => {
      setOn(true)
      try { const t = await listen(); if (t) onText(t) } catch { toast('Could not hear you. Check the microphone permission.', 'error') } finally { setOn(false) }
    }}><Mic className={cx('h-4 w-4', on && 'animate-pulse text-rose-600')} />{on ? 'Listening…' : label}</Button>
  )
}

export function SkillsLabPage() {
  const hindi = useHindi()
  const [tab, setTab] = useState<Tab>('shadow')
  return (
    <div>
      <PageHeader title="Speaking lab" subtitle={<>Shadow speaking, thinking in English and describing pictures.{hindi.show && <span className="block" lang="hi">सुनकर साथ बोलना, अंग्रेज़ी में सोचना और चित्र का वर्णन।</span>}</>} actions={<HindiToggle {...hindi} />} />
      <div className="mb-5 inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800" role="tablist">
        {([['shadow', 'Shadow speaking', Waves], ['thinking', 'Thinking mode', Brain], ['picture', 'Describe a picture', ImageIcon]] as const).map(([k, l, I]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cx('inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium', tab === k ? 'bg-white shadow-sm dark:bg-slate-900' : 'text-slate-500')}><I className="h-4 w-4" />{l}</button>
        ))}
      </div>
      {tab === 'shadow' && <Shadow />}
      {tab === 'thinking' && <Thinking hindi={hindi.show} />}
      {tab === 'picture' && <Pictures hindi={hindi.show} />}
    </div>
  )
}

// ------------------------------------------------------------------ shadow speaking
function Shadow() {
  const toast = useToast()
  const sets = useApiData<PronunciationSet[]>('/api/pronunciation/sets')
  const history = useApiData<PronunciationHistoryItem[]>('/api/pronunciation/history')
  const [setSlug, setSetSlug] = useState<string | null>(null)
  const [i, setI] = useState(0)
  const [plays, setPlays] = useState(0)
  const [typed, setTyped] = useState('')
  const [result, setResult] = useState<PronunciationResult | null>(null)
  const set = sets.data?.find((s) => s.slug === (setSlug ?? sets.data?.[0]?.slug))
  const sentence = set?.items[i]?.text ?? ''
  const mine = useMemo(() => (history.data ?? []).filter((h) => h.expected === sentence).slice(0, 5), [history.data, sentence])
  const check = async (recognised: string, engine: 'browser' | 'typed') => {
    try { setResult(await api<PronunciationResult>('/api/pronunciation/check', { method: 'POST', body: { expected: sentence, recognised, engine } })); history.reload() }
    catch (e) { toast((e as Error).message, 'error') }
  }
  if (sets.error) return <ErrorState message={sets.error} onRetry={sets.reload} />
  if (!sets.data || !set) return <Skeleton className="h-64" />
  return (
    <div className="grid gap-5 lg:grid-cols-3">
      <Card className="space-y-4 lg:col-span-2">
        <ol className="list-decimal space-y-0.5 pl-5 text-sm text-slate-600 dark:text-slate-300">
          <li>Listen two or three times (try slow first).</li><li>Speak along with it, copying the rhythm.</li><li>Say it alone and see which words were heard.</li>
        </ol>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Practice set" value={set.slug} onChange={(e) => { setSetSlug(e.target.value); setI(0); setResult(null); setPlays(0) }} className="rounded-xl bg-white px-3 py-2 text-base ring-1 ring-slate-200 sm:text-sm dark:bg-slate-900 dark:ring-slate-700">
            {sets.data.map((s) => <option key={s.slug} value={s.slug}>{s.title}</option>)}
          </select>
          <span className="text-sm text-slate-500">Sentence {i + 1} of {set.items.length}</span>
        </div>
        <p className="rounded-2xl bg-brand-50 p-4 text-2xl font-semibold dark:bg-brand-900/30">{sentence}</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => { void say(sentence); setPlays((p) => p + 1) }}><Volume2 className="h-4 w-4" />Listen</Button>
          <Button variant="secondary" onClick={() => { void say(sentence, { slow: true }); setPlays((p) => p + 1) }}><Snail className="h-4 w-4" />Slow</Button>
          <MicButton label="Say it" onText={(t) => void check(t, 'browser')} />
          <span className="self-center text-sm text-slate-500">Listened {plays}×</span>
        </div>
        {!browserRecognitionSupported && (
          <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (typed.trim()) void check(typed, 'typed') }}>
            <p className="w-full text-sm text-slate-500">This browser cannot recognise speech. Say it aloud, then type what you said to compare the words.</p>
            <input value={typed} onChange={(e) => setTyped(e.target.value)} className="min-w-0 flex-1 rounded-xl px-3 py-2 text-base ring-1 ring-slate-200 sm:text-sm dark:bg-slate-900 dark:ring-slate-700" aria-label="What you said" />
            <Button type="submit" variant="secondary">Compare</Button>
          </form>
        )}
        {result && (
          <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
            <p className="font-semibold">{result.accuracyPercent}% of the words were heard</p>
            <p className="mt-1">{result.tokens.map((t, k) => <span key={k} className={cx('mr-1', t.status === 'correct' ? 'text-emerald-700 dark:text-emerald-300' : t.status === 'missing' ? 'text-rose-600 underline' : 'text-slate-400 line-through')}>{t.word}</span>)}</p>
            <p className="mt-1 text-xs text-slate-500">{result.note} Green = heard, red = missing, grey = extra.</p>
          </div>
        )}
        <div className="flex justify-between">
          <Button variant="ghost" disabled={i === 0} onClick={() => { setI(i - 1); setResult(null); setPlays(0) }}>Previous</Button>
          <Button onClick={() => { setI((i + 1) % set.items.length); setResult(null); setPlays(0) }}>Next sentence</Button>
        </div>
      </Card>
      <Card className="h-fit">
        <h2 className="font-semibold">Your attempts at this sentence</h2>
        {mine.length === 0 ? <p className="mt-1 text-sm text-slate-500">None yet.</p> : (
          <ul className="mt-2 space-y-1 text-sm">{mine.map((h, k) => <li key={k} className="flex justify-between gap-2"><span className="truncate">“{h.recognised}”</span><Badge tone={h.accuracyPercent >= 90 ? 'green' : 'amber'}>{h.accuracyPercent}%</Badge></li>)}</ul>
        )}
        <p className="mt-3 text-xs text-slate-500">This compares the words the recogniser heard. It is not a precise pronunciation score.</p>
      </Card>
    </div>
  )
}

// ------------------------------------------------------------------ thinking mode
interface Situation { id: string; level: string; theme: string; situation: { en: string; hi: string }; prompt: string; starters: string[]; model: string[]; expressions: { avoid: string; natural: string; hi: string }[] }
interface CheckResult { grammar: GrammarCheck; words: number; sentences: number; keywordsUsed: string[]; keywordsMissed: string[] }

function Thinking({ hindi }: { hindi: boolean }) {
  const toast = useToast()
  const { data, error, reload } = useApiData<Situation[]>('/api/extras/thinking')
  const [level, setLevel] = useState('beginner')
  const [k, setK] = useState(0)
  const [text, setText] = useState('')
  const [spoken, setSpoken] = useState(false)
  const [res, setRes] = useState<CheckResult | null>(null)
  const [busy, setBusy] = useState(false)
  const list = (data ?? []).filter((s) => s.level === level)
  const s = list[k % Math.max(1, list.length)]
  const check = async () => {
    setBusy(true)
    try { setRes(await api<CheckResult>('/api/extras/check', { method: 'POST', body: { kind: 'thinking', refId: s.id, text, spoken } })) } catch (e) { toast((e as Error).message, 'error') } finally { setBusy(false) }
  }
  if (error) return <ErrorState message={error} onRetry={reload} />
  if (!data) return <Skeleton className="h-64" />
  if (!s) return <Card>Situations are being added.</Card>
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">{['beginner', 'intermediate', 'advanced'].map((l) => <Button key={l} size="sm" variant={level === l ? 'primary' : 'secondary'} onClick={() => { setLevel(l); setK(0); setText(''); setRes(null) }}>{l}</Button>)}</div>
      <Card className="space-y-3">
        <p className="text-sm text-slate-500">Situation {(k % list.length) + 1} of {list.length} · {s.theme}</p>
        <p className="text-lg">{s.situation.en}</p>
        {hindi && <p className="text-sm text-slate-500" lang="hi">{s.situation.hi}</p>}
        <p className="font-semibold">{s.prompt}</p>
        <p className="text-sm text-slate-500">Think in English — no translating. Try starting with: {s.starters.map((x) => <i key={x} className="mr-2">“{x}”</i>)}</p>
        <Textarea aria-label="Your answer" value={text} onChange={(e) => { setText(e.target.value); setSpoken(false); setRes(null) }} className="min-h-[110px]" maxLength={3000} />
        <div className="flex flex-wrap gap-2">
          <MicButton label="Speak your answer" onText={(t) => { setText(t); setSpoken(true); setRes(null) }} />
          <Button loading={busy} disabled={!text.trim()} onClick={() => void check()}>Check</Button>
          <Button variant="ghost" onClick={() => { setK(k + 1); setText(''); setRes(null) }}>Next situation</Button>
        </div>
        {res && (
          <div className="space-y-3">
            <GrammarFeedback g={res.grammar} input={text.trim()} hindi={hindi} />
            <div className="rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
              <p className="font-semibold">A natural answer</p>
              <ul className="mt-1 list-disc pl-5">{s.model.map((m) => <li key={m}>{m}</li>)}</ul>
              {s.expressions.length > 0 && <>
                <p className="mt-2 font-semibold">Say it naturally</p>
                <ul className="mt-1 space-y-1">{s.expressions.map((x) => <li key={x.avoid}><span className="text-rose-600 line-through">{x.avoid}</span> → <b className="text-emerald-700 dark:text-emerald-300">{x.natural}</b>{hindi && <span className="block text-slate-500" lang="hi">{x.hi}</span>}</li>)}</ul>
              </>}
            </div>
          </div>
        )}
      </Card>
    </div>
  )
}

// ------------------------------------------------------------------ picture description
interface Picture { id: string; level: string; title: string; hindiTitle: string; scene: string[]; vocabulary: { en: string; hi: string }[]; keywords: string[]; questions: string[]; model: { en: string; hi: string } }

function Pictures({ hindi }: { hindi: boolean }) {
  const toast = useToast()
  const { data, error, reload } = useApiData<Picture[]>('/api/extras/pictures')
  const [k, setK] = useState(0)
  const [text, setText] = useState('')
  const [spoken, setSpoken] = useState(false)
  const [res, setRes] = useState<CheckResult | null>(null)
  const [busy, setBusy] = useState(false)
  if (error) return <ErrorState message={error} onRetry={reload} />
  if (!data) return <Skeleton className="h-64" />
  if (!data.length) return <Card>Pictures are being added.</Card>
  const p = data[k % data.length]
  const check = async () => {
    setBusy(true)
    try { setRes(await api<CheckResult>('/api/extras/check', { method: 'POST', body: { kind: 'picture', refId: p.id, text, spoken } })) } catch (e) { toast((e as Error).message, 'error') } finally { setBusy(false) }
  }
  return (
    <div className="grid gap-5 lg:grid-cols-3">
      <Card className="space-y-3 lg:col-span-2">
        <div className="flex flex-wrap items-center gap-2"><Badge tone="brand">{p.level}</Badge><span className="font-semibold">{p.title}</span>{hindi && <span className="text-sm text-slate-500" lang="hi">{p.hindiTitle}</span>}</div>
        <div className="rounded-2xl bg-gradient-to-b from-sky-50 to-emerald-50 p-4 text-center text-3xl leading-snug dark:from-slate-800 dark:to-slate-900 sm:text-5xl" role="img" aria-label={p.title}>{p.scene.map((r, i) => <div key={i} className="whitespace-nowrap">{r}</div>)}</div>
        <ul className="list-disc pl-5 text-sm text-slate-600 dark:text-slate-300">{p.questions.map((q) => <li key={q}>{q}</li>)}</ul>
        <Textarea aria-label="Your description" value={text} onChange={(e) => { setText(e.target.value); setSpoken(false); setRes(null) }} placeholder="In this picture, I can see …" className="min-h-[120px]" maxLength={3000} />
        <div className="flex flex-wrap gap-2">
          <MicButton label="Describe aloud" onText={(t) => { setText(t); setSpoken(true); setRes(null) }} />
          <Button loading={busy} disabled={!text.trim()} onClick={() => void check()}>Check</Button>
          <Button variant="ghost" onClick={() => { setK(k + 1); setText(''); setRes(null) }}><RotateCcw className="h-4 w-4" />Next picture</Button>
        </div>
        {res && (
          <div className="space-y-3">
            <p className="text-sm"><b>{res.words}</b> words in <b>{res.sentences}</b> sentence{res.sentences === 1 ? '' : 's'} · useful words used: <b>{res.keywordsUsed.length}</b> of {res.keywordsUsed.length + res.keywordsMissed.length}</p>
            {res.keywordsMissed.length > 0 && <p className="text-sm">Try also: {res.keywordsMissed.map((w) => <Badge key={w}>{w}</Badge>)}</p>}
            <GrammarFeedback g={res.grammar} input={text.trim()} hindi={hindi} />
            <div className="rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/60"><p className="font-semibold">A model description</p><p className="mt-1">{p.model.en}</p>{hindi && <p className="mt-1 text-slate-500" lang="hi">{p.model.hi}</p>}</div>
          </div>
        )}
      </Card>
      <Card className="h-fit">
        <h2 className="font-semibold">Useful words</h2>
        <ul className="mt-2 grid grid-cols-2 gap-1.5 text-sm">{p.vocabulary.map((v) => <li key={v.en}><b>{v.en}</b>{hindi && <span className="block text-slate-500" lang="hi">{v.hi}</span>}</li>)}</ul>
      </Card>
    </div>
  )
}
