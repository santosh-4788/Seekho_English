import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowDown, ArrowRight, ArrowUp, Bell, BookHeart, BookOpen, Check, ChevronLeft, ChevronRight, CircleCheck, Compass, Flame,
  Gauge, ListChecks, Medal, NotebookPen, PenLine, RotateCcw, Sparkles, Trash2, Trophy, X,
} from 'lucide-react'
import { api } from '../../services/api'
import { useToast } from '../../context/ToastContext'
import { useApiData } from '../../features/useApiData'
import { useSavedTerms } from '../../features/practice/progress'
import type { DictionaryEntry, GrammarCheck, Mcq } from '../../services/types'
import { Badge, Button, Card, EmptyState, ErrorState, Input, PageHeader, Skeleton, Textarea, cx, formatDate, formatDateTime } from '../../components/ui'
import { BackLink, HindiToggle, ListenButton, SaveButton, useHindi } from '../practice/parts'

/* eslint-disable @typescript-eslint/no-explicit-any */
const Loading = () => <div className="space-y-3"><Skeleton className="h-24" /><Skeleton className="h-40" /></div>
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

/** Grammar checker result: each issue with its correction. */
export function GrammarFeedback({ g, input, hindi }: { g: GrammarCheck; input: string; hindi: boolean }) {
  if (g.issues.length === 0) return <p className="flex items-center gap-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-300"><CircleCheck className="h-4 w-4" />The checker found no common mistakes. (It knows the mistakes Hindi speakers make most often — not every possible error.)</p>
  return (
    <div className="space-y-2">
      <ul className="space-y-2">{g.issues.map((i, k) => (
        <li key={k} className="rounded-xl bg-amber-50 p-3 text-sm dark:bg-amber-900/20">
          <p><span className="text-rose-700 line-through dark:text-rose-300">{input.slice(i.offset, i.offset + i.length)}</span>{i.replacements[0] && <> → <b className="text-emerald-700 dark:text-emerald-300">{i.replacements[0]}</b></>}</p>
          <p className="mt-0.5 text-slate-600 dark:text-slate-300">{i.message}</p>
          {hindi && i.messageHindi && <p className="text-slate-500" lang="hi">{i.messageHindi}</p>}
        </li>
      ))}</ul>
      {g.corrected && g.corrected !== input.trim() && <p className="rounded-xl bg-emerald-50 p-3 text-sm dark:bg-emerald-900/20"><b>Improved:</b> {g.corrected}</p>}
    </div>
  )
}

// =====================================================================================================
// Mistake history
// =====================================================================================================
interface MistakeItem { id: string; source: string; prompt: string; given: string | null; correct: string; explanation: string | null; count: number; lastAt: string; corrected: boolean; practice: { options: string[]; answer: number } | null; link: string | null }
interface Mistakes { items: MistakeItem[]; summary: { total: number; open: number; repeated: number; corrected: number; bySource: Record<string, number> } }
const SOURCE_LABEL: Record<string, string> = { quiz: 'Quiz', grammar: 'Grammar', vocabulary: 'Vocabulary', listening: 'Listening', journey: 'Journey test', game: 'Game', writing: 'Writing', diary: 'Diary', thinking: 'Thinking mode', picture: 'Picture', conversation: 'Conversation' }

export function MistakesPage() {
  const toast = useToast()
  const { data, error, reload } = useApiData<Mistakes>('/api/mistakes')
  const [filter, setFilter] = useState<'open' | 'repeated' | 'corrected' | 'all'>('open')
  const [source, setSource] = useState('all')
  const [practice, setPractice] = useState<MistakeItem[] | null>(null)
  const items = (data?.items ?? []).filter((m) => (filter === 'all' || (filter === 'open' ? !m.corrected : filter === 'corrected' ? m.corrected : m.count > 1)) && (source === 'all' || m.source === source))
  const practisable = (data?.items ?? []).filter((m) => !m.corrected && m.practice && !m.id.startsWith('quiz:'))
  return (
    <div>
      <PageHeader title="My mistakes" subtitle="Every mistake from quizzes, journey tests, games, writing, your diary and conversations — with the right answer. Practise them until they are corrected." />
      {error && <ErrorState message={error} onRetry={reload} />}
      {!data && !error && <Loading />}
      {data && (practice ? <MistakePractice items={practice} onDone={() => { setPractice(null); reload() }} /> : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {([['open', 'Not corrected', data.summary.open], ['repeated', 'Repeated', data.summary.repeated], ['corrected', 'Corrected', data.summary.corrected], ['all', 'All', data.summary.total]] as const).map(([k, l, n]) => (
              <button key={k} onClick={() => setFilter(k)} aria-pressed={filter === k} className={cx('rounded-2xl p-3 text-left ring-1', filter === k ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white ring-slate-200 dark:bg-slate-900 dark:ring-slate-800')}>
                <p className="text-2xl font-bold">{n}</p><p className="text-sm opacity-80">{l}</p>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Where" value={source} onChange={(e) => setSource(e.target.value)} className="rounded-xl bg-white px-3 py-2 text-base ring-1 ring-slate-200 sm:text-sm dark:bg-slate-900 dark:ring-slate-700">
              <option value="all">Everywhere</option>
              {Object.keys(data.summary.bySource).map((s) => <option key={s} value={s}>{SOURCE_LABEL[s] ?? s} ({data.summary.bySource[s]})</option>)}
            </select>
            {practisable.length > 0 && <Button onClick={() => setPractice(practisable.slice(0, 10))}><RotateCcw className="h-4 w-4" />Practise {Math.min(10, practisable.length)} mistakes</Button>}
            {(data.items.some((m) => m.id.startsWith('quiz:') && !m.corrected)) && <Link to="/revision"><Button variant="secondary">Quiz mistakes → Revision</Button></Link>}
          </div>
          {items.length === 0 ? <EmptyState icon={<CircleCheck className="h-10 w-10 text-emerald-500" />} title={data.summary.total === 0 ? 'No mistakes saved yet' : 'Nothing here'}>{data.summary.total === 0 ? 'Mistakes appear here automatically as you practise.' : 'Try another filter.'}</EmptyState> : (
            <ul className="space-y-3">{items.slice(0, 200).map((m) => (
              <li key={m.id}><Card className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5"><Badge tone="brand">{SOURCE_LABEL[m.source] ?? m.source}</Badge>{m.count > 1 && <Badge tone="amber">{m.count} times</Badge>}{m.corrected && <Badge tone="green">Corrected</Badge>}<span className="ml-auto text-xs text-slate-500">{formatDateTime(m.lastAt)}</span></div>
                <p className="font-medium">{m.prompt}</p>
                {m.given && m.given !== m.prompt && <p className="flex items-start gap-1.5 text-sm text-rose-700 dark:text-rose-300"><X className="mt-0.5 h-4 w-4 shrink-0" />Your answer: {m.given}</p>}
                <p className="flex items-start gap-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-300"><Check className="mt-0.5 h-4 w-4 shrink-0" />{m.correct}<ListenButton text={m.correct} compact /></p>
                {m.explanation && <p className="text-sm text-slate-600 dark:text-slate-300">{m.explanation}</p>}
                <div className="flex flex-wrap gap-3 pt-1 text-sm">
                  {m.link && <Link to={m.link} className="font-medium text-brand-600 hover:underline">Open where it happened</Link>}
                  {!m.id.includes(':') || m.id.split(':').length > 1 && !/^(quiz|journey|talk):/.test(m.id) ? (
                    <button className="inline-flex items-center gap-1 text-slate-500 hover:text-rose-600" onClick={async () => { try { await api(`/api/mistakes/${encodeURIComponent(m.id)}`, { method: 'DELETE' }); reload() } catch (e) { toast((e as Error).message, 'error') } }}><Trash2 className="h-4 w-4" />Remove</button>
                  ) : null}
                </div>
              </Card></li>
            ))}</ul>
          )}
        </div>
      ))}
    </div>
  )
}

function MistakePractice({ items, onDone }: { items: MistakeItem[]; onDone: () => void }) {
  const [i, setI] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const [right, setRight] = useState(0)
  const m = items[i]
  if (!m) return <Card className="text-center"><p className="text-xl font-bold">{right} of {items.length} right</p><p className="mt-1 text-slate-500">Correct answers are marked as corrected.</p><Button className="mt-4" onClick={onDone}>Back to my mistakes</Button></Card>
  const p = m.practice!
  const choose = async (k: number) => {
    setPicked(k)
    if (k === p.answer) setRight((r) => r + 1)
    await api(`/api/mistakes/${encodeURIComponent(m.id)}/review`, { method: 'POST', body: { correct: k === p.answer } }).catch(() => {})
  }
  return (
    <Card>
      <p className="text-sm text-slate-500">Mistake {i + 1} of {items.length}</p>
      <p className="mt-2 text-lg font-medium">{m.prompt}</p>
      <div className="mt-3 grid gap-2">{p.options.map((o, k) => (
        <button key={k} disabled={picked !== null} onClick={() => void choose(k)} className={cx('rounded-xl px-4 py-3 text-left ring-1', picked === null ? 'ring-slate-200 hover:bg-slate-50 dark:ring-slate-700 dark:hover:bg-slate-800' : k === p.answer ? 'bg-emerald-50 ring-2 ring-emerald-500 dark:bg-emerald-900/30' : k === picked ? 'bg-rose-50 ring-2 ring-rose-400 dark:bg-rose-900/30' : 'opacity-60 ring-slate-200 dark:ring-slate-700')}>{o}</button>
      ))}</div>
      {picked !== null && (
        <div className="mt-3 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
          <p className="font-semibold">{picked === p.answer ? 'Correct — marked as corrected.' : `The answer is “${p.options[p.answer]}”.`}</p>
          {m.explanation && <p className="mt-1">{m.explanation}</p>}
          <div className="mt-2 flex justify-end"><Button onClick={() => { setI(i + 1); setPicked(null) }}>Next<ArrowRight className="h-4 w-4" /></Button></div>
        </div>
      )}
    </Card>
  )
}

// =====================================================================================================
// English diary
// =====================================================================================================
interface DiaryEntry { date: string; text: string; words: number; issues: { original: string; replacement: string; message: string; messageHindi: string | null }[]; updatedAt: string }
interface DiaryReport { from: string; to: string; entries: number; words: number; issues: number; issuesPer100Words: number | null; previous: { entries: number; words: number; issuesPer100Words: number | null }; commonIssues: { message: string; count: number }[] }

export function DiaryPage() {
  const hindi = useHindi()
  const toast = useToast()
  const list = useApiData<DiaryEntry[]>('/api/diary')
  const rep = useApiData<DiaryReport>('/api/diary-report')
  const [date, setDate] = useState(todayIso())
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ g: GrammarCheck; input: string } | null>(null)
  useEffect(() => { setText(list.data?.find((e) => e.date === date)?.text ?? ''); setResult(null) }, [date, list.data])
  const save = async () => {
    setBusy(true)
    try { const r = await api<{ grammar: GrammarCheck }>(`/api/diary/${date}`, { method: 'PUT', body: { text } }); setResult({ g: r.grammar, input: text.trim() }); list.reload(); rep.reload(); toast('Saved in your diary', 'success') }
    catch (e) { toast((e as Error).message, 'error') } finally { setBusy(false) }
  }
  return (
    <div>
      <PageHeader title="My English diary" subtitle={<>Write a few lines every day — what you did, what you felt, what you plan. Only you can read your diary.{hindi.show && <span className="block" lang="hi">रोज़ कुछ पंक्तियाँ लिखिए। आपकी डायरी सिर्फ़ आप पढ़ सकते हैं।</span>}</>} actions={<HindiToggle {...hindi} />} />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-sm font-medium" htmlFor="diary-date">Day</label>
              <Input id="diary-date" type="date" value={date} max={todayIso()} onChange={(e) => setDate(e.target.value)} className="w-auto" />
            </div>
            <Textarea aria-label="Diary entry" value={text} onChange={(e) => setText(e.target.value)} placeholder="Today I …" className="min-h-[180px]" maxLength={6000} />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm text-slate-500">{(text.match(/[A-Za-z0-9']+/g) ?? []).length} words</span>
              <Button loading={busy} disabled={!text.trim()} onClick={() => void save()}><NotebookPen className="h-4 w-4" />Save and check</Button>
            </div>
            {result && <GrammarFeedback g={result.g} input={result.input} hindi={hindi.show} />}
          </Card>
          <Card>
            <h2 className="font-semibold">Earlier entries</h2>
            {!list.data ? <Skeleton className="mt-2 h-20" /> : list.data.length === 0 ? <p className="mt-2 text-sm text-slate-500">No entries yet.</p> : (
              <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">{list.data.slice(0, 60).map((e) => (
                <li key={e.date}><button onClick={() => setDate(e.date)} className="w-full py-2 text-left hover:text-brand-600">
                  <span className="flex items-center justify-between gap-2 text-sm font-medium">{formatDate(e.date)}<span className="text-xs text-slate-500">{e.words} words · {e.issues.length} suggestion{e.issues.length === 1 ? '' : 's'}</span></span>
                  <span className="line-clamp-1 text-sm text-slate-500">{e.text}</span>
                </button></li>
              ))}</ul>
            )}
          </Card>
        </div>
        <Card className="h-fit space-y-2">
          <h2 className="flex items-center gap-2 font-semibold"><BookHeart className="h-5 w-5 text-rose-500" />This week</h2>
          {!rep.data ? <Skeleton className="h-24" /> : (
            <>
              <p className="text-sm">{rep.data.entries} entr{rep.data.entries === 1 ? 'y' : 'ies'} · {rep.data.words} words <span className="text-slate-500">(last week: {rep.data.previous.entries} · {rep.data.previous.words})</span></p>
              <p className="text-sm">Suggestions per 100 words: <b>{rep.data.issuesPer100Words ?? '—'}</b> <span className="text-slate-500">(last week {rep.data.previous.issuesPer100Words ?? '—'}; lower is better)</span></p>
              {rep.data.commonIssues.length > 0 && <><p className="pt-2 text-sm font-medium">Most common</p><ul className="list-disc pl-5 text-sm text-slate-600 dark:text-slate-300">{rep.data.commonIssues.map((c) => <li key={c.message}>{c.message} ×{c.count}</li>)}</ul></>}
            </>
          )}
        </Card>
      </div>
    </div>
  )
}

// =====================================================================================================
// Daily writing challenge
// =====================================================================================================
interface WritingPrompt { id: string; type: string; level: string; prompt: string; hindi: string; tips: string[]; minWords: number }
interface DailyWriting { date: string; prompt: WritingPrompt; doneToday: boolean; history: { id: string; taskKey: string; category: string; words: number; grammarIssues: number; createdAt: string; text: string }[]; stats: { pieces: number; words: number; issuesPer100Words: number | null } }

export function WritingChallengePage() {
  const hindi = useHindi()
  const toast = useToast()
  const { data, error, reload } = useApiData<DailyWriting>('/api/writing/daily')
  const prompts = useApiData<WritingPrompt[]>('/api/writing/prompts')
  const [chosen, setChosen] = useState<WritingPrompt | null>(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ g: GrammarCheck; input: string } | null>(null)
  const p = chosen ?? data?.prompt
  const words = (text.match(/[A-Za-z0-9']+/g) ?? []).length
  const submit = async () => {
    if (!p) return
    setBusy(true)
    try {
      const r = await api<{ grammar: GrammarCheck }>('/api/writing', { method: 'POST', body: { taskKey: `daily/${p.id}`, category: p.type, text } })
      setResult({ g: r.grammar, input: text.trim() })
      for (const i of r.grammar.issues.slice(0, 10)) {
        const original = text.trim().slice(i.offset, i.offset + i.length)
        if (original && i.replacements[0]) void api('/api/mistakes', { method: 'POST', body: { source: 'writing', key: `grammar:${i.ruleId}:${original.toLowerCase()}`, prompt: original, given: original, correct: i.replacements[0], explanation: i.message } }).catch(() => {})
      }
      reload(); toast('Saved in your writing history', 'success')
    } catch (e) { toast((e as Error).message, 'error') } finally { setBusy(false) }
  }
  return (
    <div>
      <PageHeader title="Daily writing challenge" subtitle="A new topic every day — sentences, paragraphs, stories, emails and messages." actions={<><HindiToggle {...hindi} /><Link to="/diary"><Button variant="secondary"><NotebookPen className="h-4 w-4" />My diary</Button></Link></>} />
      {error && <ErrorState message={error} onRetry={reload} />}
      {!data && !error && <Loading />}
      {data && p && (
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <Card className="space-y-3">
              <div className="flex flex-wrap gap-1.5"><Badge tone="brand">{chosen ? 'Chosen topic' : "Today's topic"}</Badge><Badge>{p.type}</Badge><Badge>{p.level}</Badge><Badge>at least {p.minWords} words</Badge>{data.doneToday && !chosen && <Badge tone="green">Done today</Badge>}</div>
              <p className="text-lg font-semibold">{p.prompt}</p>
              {hindi.show && <p className="text-sm text-slate-500" lang="hi">{p.hindi}</p>}
              {p.tips.length > 0 && <ul className="list-disc pl-5 text-sm text-slate-600 dark:text-slate-300">{p.tips.map((t) => <li key={t}>{t}</li>)}</ul>}
              <Textarea aria-label="Your writing" value={text} onChange={(e) => { setText(e.target.value); setResult(null) }} className="min-h-[200px]" maxLength={8000} />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={cx('text-sm', words >= p.minWords ? 'text-emerald-600' : 'text-slate-500')}>{words} / {p.minWords} words</span>
                <Button loading={busy} disabled={words < Math.min(5, p.minWords)} onClick={() => void submit()}><PenLine className="h-4 w-4" />Submit and check</Button>
              </div>
              {result && <GrammarFeedback g={result.g} input={result.input} hindi={hindi.show} />}
            </Card>
            {prompts.data && (
              <Card>
                <h2 className="font-semibold">Or pick another topic</h2>
                <div className="mt-2 flex flex-wrap gap-2">{['sentence', 'paragraph', 'story', 'email', 'message'].map((type) => {
                  const list = prompts.data!.filter((x) => x.type === type)
                  return <Button key={type} size="sm" variant="secondary" disabled={!list.length} onClick={() => { setChosen(list[Math.floor(Math.random() * list.length)]); setText(''); setResult(null) }}>{type}</Button>
                })}</div>
              </Card>
            )}
          </div>
          <Card className="h-fit space-y-2">
            <h2 className="font-semibold">Your writing report</h2>
            <p className="text-sm">{data.stats.pieces} pieces · {data.stats.words} words</p>
            <p className="text-sm">Checker suggestions per 100 words: <b>{data.stats.issuesPer100Words ?? '—'}</b></p>
            <ul className="divide-y divide-slate-100 text-sm dark:divide-slate-800">{data.history.slice(0, 10).map((h) => (
              <li key={h.id} className="py-1.5"><span className="flex justify-between gap-2"><span>{h.category}</span><span className="text-slate-500">{formatDate(h.createdAt)}</span></span><span className="text-xs text-slate-500">{h.words} words · {h.grammarIssues} suggestions</span></li>
            ))}</ul>
          </Card>
        </div>
      )}
    </div>
  )
}

// =====================================================================================================
// Five words of the day
// =====================================================================================================
export function WordsTodayPage() {
  const hindi = useHindi()
  const saved = useSavedTerms()
  const { data, error, reload } = useApiData<{ date: string; entries: DictionaryEntry[] }>('/api/dictionary/words-of-the-day')
  return (
    <div>
      <PageHeader title="Today's 5 words" subtitle={<>Five useful words a day, with Hindi meaning, examples and opposites. Save them to review on a 1-3-7-15-day schedule.{hindi.show && <span className="block" lang="hi">रोज़ 5 नए शब्द।</span>}</>} actions={<HindiToggle {...hindi} />} />
      {error && <ErrorState message={error} onRetry={reload} />}
      {!data && !error && <Loading />}
      <div className="grid gap-4 md:grid-cols-2">
        {data?.entries.map((e) => (
          <Card key={e.id} className="space-y-2">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <Link to={`/dictionary/${encodeURIComponent(e.headword)}`} className="text-2xl font-bold hover:text-brand-600">{e.headword}</Link>
                <p className="text-sm text-slate-500">{[e.partOfSpeech, e.ipa ? `/${e.ipa}/` : null, e.respelling].filter(Boolean).join(' · ')}</p>
              </div>
              <ListenButton text={e.headword} compact />
              <SaveButton compact saved={saved.has(e.headword)} onSaved={saved.refresh} spec={{ term: e.headword, hindiMeaning: e.hindiMeaning ?? undefined, englishMeaning: e.definition ?? undefined, example: e.examples[0]?.en, kind: 'word', collection: 'Words of the day' }} />
            </div>
            {e.hindiMeaning && <p className="text-lg" lang="hi">{e.hindiMeaning}</p>}
            {e.definition && <p className="text-sm text-slate-600 dark:text-slate-300">{e.definition}</p>}
            {e.examples.slice(0, 2).map((x) => <p key={x.en} className="text-sm italic">“{x.en}”{hindi.show && x.hi && <span className="block not-italic text-slate-500" lang="hi">{x.hi}</span>}</p>)}
            {e.synonyms.length > 0 && <p className="text-sm"><b>Similar:</b> {e.synonyms.slice(0, 5).join(', ')}</p>}
            {e.antonyms.length > 0 && <p className="text-sm"><b>Opposite:</b> {e.antonyms.slice(0, 5).join(', ')}</p>}
          </Card>
        ))}
      </div>
    </div>
  )
}

// =====================================================================================================
// Personal learning coach
// =====================================================================================================
interface Coach { date: string; hasData: boolean; plan: { kind: string; title: string; reason: string; link: string; minutes: number }[]; totalMinutes: number; week: { xp: number; activeDays: number }; streak: number; todayXp: number; dailyGoalXp: number }
export function CoachPage() {
  const { data, error, reload } = useApiData<Coach>('/api/coach')
  return (
    <div>
      <PageHeader title="My learning coach" subtitle="Today's plan, made from your own results: what is due, what is weak, and what you have not practised for a while." />
      {error && <ErrorState message={error} onRetry={reload} />}
      {!data && !error && <Loading />}
      {data && (
        <div className="grid gap-5 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <h2 className="flex items-center gap-2 text-lg font-semibold"><Compass className="h-5 w-5 text-brand-600" />Today's plan · about {data.totalMinutes} minutes</h2>
            {!data.hasData && <p className="mt-1 text-sm text-slate-500">You have not practised yet, so the plan starts at the beginning. It will adapt as you learn.</p>}
            <ol className="mt-3 space-y-2">{data.plan.map((x, i) => (
              <li key={i}><Link to={x.link} className="flex items-center gap-3 rounded-xl p-3 ring-1 ring-slate-200 hover:bg-slate-50 dark:ring-slate-800 dark:hover:bg-slate-800/60">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-100 font-bold text-brand-700 dark:bg-brand-900/40 dark:text-brand-200">{i + 1}</span>
                <span className="min-w-0 flex-1"><span className="block font-medium">{x.title}</span><span className="block text-sm text-slate-500">{x.reason}</span></span>
                <Badge>{x.minutes} min</Badge><ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
              </Link></li>
            ))}</ol>
          </Card>
          <Card className="h-fit space-y-2 text-sm">
            <h2 className="font-semibold">This week</h2>
            <p><Flame className="mr-1 inline h-4 w-4 text-amber-500" />{data.streak}-day streak</p>
            <p>{data.week.xp} XP on {data.week.activeDays} of 7 days</p>
            <p>Today: {data.todayXp} / {data.dailyGoalXp} XP</p>
            <p className="pt-2 text-slate-500">More: <Link className="text-brand-600 hover:underline" to="/scorecard">scorecard</Link> · <Link className="text-brand-600 hover:underline" to="/calendar">calendar</Link> · <Link className="text-brand-600 hover:underline" to="/mistakes">mistakes</Link></p>
          </Card>
        </div>
      )}
    </div>
  )
}

// =====================================================================================================
// Scorecard
// =====================================================================================================
interface Scorecard {
  overall: { level: string; source: 'fluency' | 'placement' | 'profile'; at: string | null }
  skills: { skill: string; percent: number | null; samples: number; previousPercent: number | null; cefr: string | null }[]
  week: { xp: number; previousXp: number; accuracy: number; previousAccuracy: number | null; activeDays: number }
  month: { xp: number; previousXp: number; accuracy: number; previousAccuracy: number | null; activeDays: number }
  fluencyTakenAt: string | null
}
const CEFR_LABEL: Record<string, string> = { PreA1: 'Pre-A1', A1: 'A1', A2: 'A2', B1: 'B1', B2: 'B2', C1: 'C1', C2: 'C2' }
const SKILL_LINK: Record<string, string> = { vocabulary: '/words-today', grammar: '/grammar', speaking: '/skills-lab', listening: '/listening', writing: '/writing-challenge', reading: '/reading-writing' }

function Change({ now, before, unit = '' }: { now: number | null; before: number | null; unit?: string }) {
  if (now === null || before === null) return null
  const d = now - before
  if (d === 0) return <span className="text-xs text-slate-500">no change</span>
  return <span className={cx('inline-flex items-center text-xs font-medium', d > 0 ? 'text-emerald-600' : 'text-rose-600')}>{d > 0 ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />}{Math.abs(d)}{unit}</span>
}

export function ScorecardPage() {
  const { data, error, reload } = useApiData<Scorecard>('/api/scorecard')
  return (
    <div>
      <PageHeader title="My English scorecard" subtitle="Your accuracy in each skill over the last 30 days, compared with the 30 days before. Levels come only from your assessments — never from time spent." />
      {error && <ErrorState message={error} onRetry={reload} />}
      {!data && !error && <Loading />}
      {data && (
        <div className="space-y-5">
          <Card className="flex flex-wrap items-center gap-4">
            <Gauge className="h-10 w-10 text-brand-600" />
            <div className="min-w-0 flex-1">
              <p className="text-sm text-slate-500">Overall English level</p>
              <p className="text-3xl font-bold">{CEFR_LABEL[data.overall.level] ?? data.overall.level}</p>
              <p className="text-sm text-slate-500">{data.overall.source === 'fluency' ? `From your fluency check on ${formatDate(data.overall.at)} (a practice estimate, not an official certificate).` : data.overall.source === 'placement' ? `From your placement check on ${formatDate(data.overall.at)}.` : 'The level set in your profile — take the fluency check for an estimate.'}</p>
            </div>
            <Link to="/assessment"><Button variant="secondary">{data.fluencyTakenAt ? 'Retake fluency check' : 'Take the fluency check'}</Button></Link>
          </Card>
          <Card>
            <h2 className="text-lg font-semibold">Skills (last 30 days)</h2>
            <ul className="mt-3 space-y-4">{data.skills.map((s) => (
              <li key={s.skill}>
                <div className="flex flex-wrap items-center gap-2">
                  <Link to={SKILL_LINK[s.skill]} className="w-24 font-medium capitalize hover:text-brand-600">{s.skill}</Link>
                  {s.cefr ? <Badge tone="brand">{CEFR_LABEL[s.cefr]}</Badge> : <Badge>level: not assessed</Badge>}
                  <span className="ml-auto text-sm tabular-nums">{s.percent === null ? <span className="text-slate-500">not enough practice yet</span> : <><b>{s.percent}%</b> <Change now={s.percent} before={s.previousPercent} unit=" pts" /></>}</span>
                </div>
                <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" role="img" aria-label={`${s.skill}: ${s.percent ?? 'no'} percent`}>
                  {s.percent !== null && <div className="h-full rounded-full bg-brand-500" style={{ width: `${s.percent}%` }} />}
                </div>
                <p className="mt-0.5 text-xs text-slate-500">{s.samples} answers / items checked{s.previousPercent !== null ? ` · previous 30 days ${s.previousPercent}%` : ''}</p>
              </li>
            ))}</ul>
            <p className="mt-4 text-xs text-slate-500">Speaking = words the speech recogniser matched in pronunciation and shadowing practice (not a pronunciation grade). Writing = share of your sentences the grammar checker had no suggestion for. Skill levels are estimated from your last fluency check only.</p>
          </Card>
          <div className="grid gap-4 sm:grid-cols-2">
            {([['This week', data.week], ['This month', data.month]] as const).map(([title, x]) => (
              <Card key={title} className="space-y-1 text-sm">
                <h2 className="text-base font-semibold">{title}</h2>
                <p>{x.xp} XP <Change now={x.xp} before={x.previousXp} /> · {x.activeDays} active days</p>
                <p>Accuracy {x.accuracy}% <Change now={x.accuracy} before={x.previousAccuracy} unit=" pts" /></p>
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// =====================================================================================================
// Family competition
// =====================================================================================================
interface Family { period: string; from: string; optedIn: boolean; canOptIn: boolean; members: number; boards: Record<string, { displayName: string; value: number; isMe: boolean }[]> }
const BOARDS: [string, string, string][] = [['xp', 'XP', 'XP'], ['journey', 'Journey sessions', 'sessions'], ['grammar', 'Grammar', 'right answers'], ['vocabulary', 'Vocabulary', 'right answers'], ['listening', 'Listening', 'right answers'], ['quizzes', 'Quizzes', 'quizzes'], ['streak', 'Streak', 'days']]
export function FamilyPage() {
  const toast = useToast()
  const [period, setPeriod] = useState<'week' | 'month'>('week')
  const [board, setBoard] = useState('xp')
  const { data, error, reload } = useApiData<Family>(`/api/family?period=${period}`)
  const join = async (optIn: boolean) => { try { await api('/api/leaderboard/opt-in', { method: 'PUT', body: { optIn } }); reload() } catch (e) { toast((e as Error).message, 'error') } }
  const rows = data?.boards[board] ?? []
  const unit = BOARDS.find((b) => b[0] === board)?.[2] ?? ''
  return (
    <div>
      <PageHeader title="Family competition" subtitle="Friendly weekly and monthly competitions. Only people who choose to join are shown, and only these totals — never private answers. Children are not listed." />
      {error && <ErrorState message={error} onRetry={reload} />}
      {!data && !error && <Loading />}
      {data && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {(['week', 'month'] as const).map((p) => <Button key={p} size="sm" variant={period === p ? 'primary' : 'secondary'} onClick={() => setPeriod(p)}>This {p}</Button>)}
            {data.canOptIn && <Button size="sm" variant="ghost" onClick={() => void join(!data.optedIn)}>{data.optedIn ? 'Leave the competition' : 'Join the competition'}</Button>}
          </div>
          <div className="no-scrollbar flex gap-2 overflow-x-auto" role="tablist">
            {BOARDS.map(([k, l]) => <button key={k} role="tab" aria-selected={board === k} onClick={() => setBoard(k)} className={cx('shrink-0 rounded-full px-3 py-1.5 text-sm font-medium ring-1', board === k ? 'bg-brand-600 text-white ring-brand-600' : 'ring-slate-200 dark:ring-slate-700')}>{l}</button>)}
          </div>
          <Card>
            {rows.length === 0 ? <EmptyState icon={<Trophy className="h-10 w-10 text-amber-500" />} title="Nobody has joined yet">{data.canOptIn ? 'Join to start the family competition.' : ''}</EmptyState> : (
              <ol className="divide-y divide-slate-100 dark:divide-slate-800">{rows.map((r, i) => (
                <li key={r.displayName} className={cx('flex items-center gap-3 py-2.5', r.isMe && 'font-semibold')}>
                  <span className={cx('flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold', i === 0 ? 'bg-amber-100 text-amber-700' : i === 1 ? 'bg-slate-200 text-slate-700' : i === 2 ? 'bg-orange-100 text-orange-700' : 'bg-slate-100 text-slate-500 dark:bg-slate-800')}>{i < 3 ? <Medal className="h-4 w-4" /> : i + 1}</span>
                  <span className="min-w-0 flex-1 truncate">{r.displayName}{r.isMe && ' (you)'}</span>
                  <span className="tabular-nums">{r.value} <span className="text-xs font-normal text-slate-500">{unit}</span></span>
                </li>
              ))}</ol>
            )}
          </Card>
          <p className="text-sm text-slate-500">Daily challenges, badges and streaks: <Link to="/challenges" className="text-brand-600 hover:underline">Challenges</Link> · <Link to="/games/daily-english-challenge" className="text-brand-600 hover:underline">Daily English Challenge</Link></p>
        </div>
      )}
    </div>
  )
}

// =====================================================================================================
// Learning calendar + reminders
// =====================================================================================================
interface CalDay { date: string; xp: number; activities: number; types: string[]; sessionsPassed: number; missed: boolean; revisionDue: number }
interface Calendar { month: string; today: string; days: CalDay[]; streak: number; longest: number; firstActive: string | null }
export const REMINDER_KEY = 'seekho-reminder'
export function CalendarPage() {
  const toast = useToast()
  const [month, setMonth] = useState(todayIso().slice(0, 7))
  const { data, error, reload } = useApiData<Calendar>(`/api/calendar?month=${month}`)
  const [rem, setRem] = useState<{ on: boolean; time: string }>(() => { try { return { on: false, time: '19:00', ...JSON.parse(localStorage.getItem(REMINDER_KEY) ?? '{}') } } catch { return { on: false, time: '19:00' } } })
  const shift = (n: number) => { const [y, m] = month.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`) }
  const saveReminder = async (next: { on: boolean; time: string }) => {
    if (next.on && 'Notification' in window && Notification.permission === 'default') await Notification.requestPermission().catch(() => 'denied')
    localStorage.setItem(REMINDER_KEY, JSON.stringify(next)); setRem(next)
    toast(next.on ? `Reminder set for ${next.time}${'Notification' in window && Notification.permission === 'granted' ? '' : ' (shown inside the app)'}` : 'Reminder off', 'success')
  }
  const lead = data ? (new Date(data.days[0].date + 'T00:00:00').getDay() + 6) % 7 : 0
  const max = Math.max(1, ...(data?.days.map((d) => d.xp) ?? [1]))
  return (
    <div>
      <PageHeader title="Learning calendar" subtitle="Days you studied, sessions passed, missed days and the revision coming up." />
      {error && <ErrorState message={error} onRetry={reload} />}
      {!data && !error && <Loading />}
      {data && (
        <div className="grid gap-5 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <div className="flex items-center justify-between">
              <Button size="sm" variant="ghost" onClick={() => shift(-1)} aria-label="Previous month"><ChevronLeft className="h-4 w-4" /></Button>
              <h2 className="font-semibold">{new Date(month + '-01T00:00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h2>
              <Button size="sm" variant="ghost" onClick={() => shift(1)} aria-label="Next month"><ChevronRight className="h-4 w-4" /></Button>
            </div>
            <div className="mt-3 grid grid-cols-7 gap-1 text-center text-xs text-slate-500">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <span key={d}>{d}</span>)}</div>
            <div className="mt-1 grid grid-cols-7 gap-1">
              {Array.from({ length: lead }, (_, i) => <span key={`x${i}`} />)}
              {data.days.map((d) => {
                const level = d.xp === 0 ? 0 : Math.ceil((3 * d.xp) / max)
                return (
                  <div key={d.date} title={`${d.date}: ${d.xp} XP, ${d.activities} activities${d.sessionsPassed ? `, ${d.sessionsPassed} session(s) passed` : ''}${d.revisionDue ? `, ${d.revisionDue} to revise` : ''}${d.missed ? ', missed' : ''}`}
                    className={cx('relative flex aspect-square flex-col items-center justify-center rounded-lg text-sm',
                      d.date === data.today && 'ring-2 ring-brand-500',
                      level === 3 ? 'bg-emerald-500 text-white' : level === 2 ? 'bg-emerald-300 dark:bg-emerald-700' : level === 1 ? 'bg-emerald-100 dark:bg-emerald-900/50' : d.missed ? 'bg-slate-100 text-slate-400 dark:bg-slate-800' : 'bg-white ring-1 ring-slate-100 dark:bg-slate-900 dark:ring-slate-800')}>
                    {Number(d.date.slice(8))}
                    <span className="flex gap-0.5">{d.sessionsPassed > 0 && <span className="h-1.5 w-1.5 rounded-full bg-brand-700 dark:bg-brand-300" />}{d.revisionDue > 0 && <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />}{d.missed && <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />}</span>
                  </div>
                )
              })}
            </div>
            <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-600 dark:text-slate-300">
              <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-emerald-300" />studied (darker = more XP)</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-brand-700" />session passed</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-500" />revision due</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-rose-400" />missed day</span>
            </div>
          </Card>
          <div className="space-y-4">
            <Card className="space-y-1 text-sm">
              <h2 className="text-base font-semibold"><Flame className="mr-1 inline h-5 w-5 text-amber-500" />Streak</h2>
              <p>Current: <b>{data.streak}</b> days · longest {data.longest}</p>
              <p>This month: {data.days.filter((d) => d.activities > 0).length} days studied, {data.days.filter((d) => d.missed).length} missed, {data.days.reduce((s, d) => s + d.sessionsPassed, 0)} sessions passed</p>
            </Card>
            <Card className="space-y-2 text-sm">
              <h2 className="text-base font-semibold"><Bell className="mr-1 inline h-5 w-5 text-brand-600" />Daily reminder</h2>
              <label className="flex items-center gap-2"><input type="checkbox" checked={rem.on} onChange={(e) => void saveReminder({ ...rem, on: e.target.checked })} />Remind me to study</label>
              <label className="flex items-center gap-2">at <Input type="time" value={rem.time} onChange={(e) => void saveReminder({ ...rem, time: e.target.value })} className="w-auto" /></label>
              <p className="text-xs text-slate-500">Free and on this device only: the reminder appears when the app is open (or in the background tab) and you have not studied yet that day. Phones may not show it while the app is closed.</p>
            </Card>
          </div>
        </div>
      )}
    </div>
  )
}

// =====================================================================================================
// Interactive stories
// =====================================================================================================
interface StorySummary { slug: string; level: string; genre: string; title: string; hindiTitle: string; emoji: string; endings: number; endingsFound: number; bestScore: number | null; reads: number }
interface StoryNode { text: string; hi: string; choices?: { label: string; next: string }[]; end?: boolean; moral?: { en: string; hi: string } }
interface Story { slug: string; level: string; genre: string; title: string; hindiTitle: string; emoji: string; start: string; nodes: Record<string, StoryNode>; vocabulary: { word: string; hi: string; meaning: string }[]; questions: Mcq[] }

export function StoriesPage() {
  const hindi = useHindi()
  const { data, error, reload } = useApiData<StorySummary[]>('/api/stories')
  const [level, setLevel] = useState('all')
  const list = (data ?? []).filter((s) => level === 'all' || s.level === level)
  return (
    <div>
      <PageHeader title="Stories" subtitle={<>Read short stories and choose what happens next. Each story has more than one ending, new words and a few questions.{hindi.show && <span className="block" lang="hi">कहानी पढ़िए और तय कीजिए कि आगे क्या होगा।</span>}</>} actions={<HindiToggle {...hindi} />} />
      {error && <ErrorState message={error} onRetry={reload} />}
      {!data && !error && <Loading />}
      <div className="mb-4 flex flex-wrap gap-2">{['all', 'beginner', 'intermediate', 'advanced'].map((l) => <Button key={l} size="sm" variant={level === l ? 'primary' : 'secondary'} onClick={() => setLevel(l)}>{l === 'all' ? 'All' : l[0].toUpperCase() + l.slice(1)}</Button>)}</div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{list.map((s) => (
        <Link key={s.slug} to={`/stories/${s.slug}`}><Card className="h-full transition hover:shadow-md">
          <p className="text-4xl" aria-hidden>{s.emoji}</p>
          <p className="mt-2 font-semibold">{s.title}</p>
          {hindi.show && <p className="text-sm text-slate-500" lang="hi">{s.hindiTitle}</p>}
          <div className="mt-2 flex flex-wrap gap-1.5"><Badge tone="brand">{s.level}</Badge><Badge>{s.genre}</Badge><Badge tone={s.endingsFound > 0 ? 'green' : 'slate'}>{s.endingsFound}/{s.endings} endings</Badge>{s.bestScore !== null && <Badge tone="green">quiz {s.bestScore}%</Badge>}</div>
        </Card></Link>
      ))}</div>
    </div>
  )
}

export function StoryPage() {
  const { slug = '' } = useParams()
  const hindi = useHindi()
  const toast = useToast()
  const { data: s, error } = useApiData<Story>(`/api/stories/${encodeURIComponent(slug)}`)
  const [path, setPath] = useState<string[]>([])
  const [answers, setAnswers] = useState<(number | null)[]>([])
  const [result, setResult] = useState<{ score: number; max: number } | null>(null)
  useEffect(() => { if (s) { setPath([s.start]); setAnswers(s.questions.map(() => null)); setResult(null) } }, [s])
  const node = s && path.length ? s.nodes[path[path.length - 1]] : null
  const finish = async () => {
    try { setResult(await api<{ score: number; max: number }>(`/api/stories/${slug}/finish`, { method: 'POST', body: { ending: path[path.length - 1], answers } })) } catch (e) { toast((e as Error).message, 'error') }
  }
  const pages = useMemo(() => (s ? path.map((id) => ({ id, n: s.nodes[id] })) : []), [s, path])
  return (
    <div>
      <BackLink to="/stories">All stories</BackLink>
      {error && <ErrorState message={error} />}
      {!s && !error && <Loading />}
      {s && node && (
        <div className="mx-auto max-w-2xl space-y-4">
          <PageHeader title={<>{s.emoji} {s.title}</>} subtitle={hindi.show ? <span lang="hi">{s.hindiTitle}</span> : undefined} actions={<HindiToggle {...hindi} />} />
          {pages.map(({ id, n }, k) => (
            <Card key={`${id}-${k}`} className={cx(k < pages.length - 1 && 'opacity-70')}>
              <p className="whitespace-pre-line text-lg leading-relaxed">{n.text}</p>
              {hindi.show && <p className="mt-2 whitespace-pre-line text-sm text-slate-500" lang="hi">{n.hi}</p>}
              <div className="mt-2"><ListenButton text={n.text} /></div>
            </Card>
          ))}
          {node.choices && !node.end && (
            <Card><p className="font-semibold">What should happen next?</p><div className="mt-2 grid gap-2">{node.choices.map((c) => <Button key={c.next} variant="secondary" className="justify-start text-left" onClick={() => setPath([...path, c.next])}>{c.label}</Button>)}</div></Card>
          )}
          {node.end && (
            <>
              <Card className="bg-emerald-50 dark:bg-emerald-900/20">
                <p className="flex items-center gap-2 font-semibold"><Sparkles className="h-5 w-5 text-emerald-600" />The end{node.moral && ' — the lesson'}</p>
                {node.moral && <p className="mt-1">{node.moral.en}{hindi.show && <span className="block text-sm text-slate-600 dark:text-slate-300" lang="hi">{node.moral.hi}</span>}</p>}
                <Button size="sm" variant="ghost" className="mt-2" onClick={() => { setPath([s.start]); setResult(null) }}><RotateCcw className="h-4 w-4" />Read again and choose differently</Button>
              </Card>
              <Card>
                <h2 className="flex items-center gap-2 font-semibold"><BookOpen className="h-5 w-5 text-brand-600" />New words</h2>
                <ul className="mt-2 grid gap-2 sm:grid-cols-2">{s.vocabulary.map((v) => <li key={v.word} className="rounded-xl bg-slate-50 p-2 text-sm dark:bg-slate-800/60"><b>{v.word}</b> <span lang="hi">{v.hi}</span><span className="block text-slate-500">{v.meaning}</span></li>)}</ul>
              </Card>
              <Card>
                <h2 className="flex items-center gap-2 font-semibold"><ListChecks className="h-5 w-5 text-brand-600" />Questions</h2>
                <ol className="mt-3 space-y-4">{s.questions.map((q, qi) => (
                  <li key={q.id}><p className="font-medium">{qi + 1}. {q.question}</p>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">{q.options.map((o, oi) => (
                      <button key={oi} disabled={!!result} onClick={() => setAnswers(answers.map((a, i) => (i === qi ? oi : a)))} className={cx('rounded-xl px-3 py-2 text-left text-sm ring-1', result && oi === q.answer ? 'bg-emerald-50 ring-emerald-400 dark:bg-emerald-900/30' : result && answers[qi] === oi ? 'bg-rose-50 ring-rose-400 dark:bg-rose-900/30' : answers[qi] === oi ? 'bg-brand-50 ring-brand-400 dark:bg-brand-900/30' : 'ring-slate-200 dark:ring-slate-700')}>{o}</button>
                    ))}</div>
                    {result && <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{q.explanation}{hindi.show && q.explanationHindi && <span className="block text-slate-500" lang="hi">{q.explanationHindi}</span>}</p>}
                  </li>
                ))}</ol>
                {result ? <p className="mt-4 font-semibold">Score: {result.score} / {result.max}</p> : <Button className="mt-4" disabled={answers.some((a) => a === null)} onClick={() => void finish()}>Check answers</Button>}
              </Card>
            </>
          )}
        </div>
      )}
    </div>
  )
}
