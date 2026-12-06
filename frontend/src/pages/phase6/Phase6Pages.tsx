import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowRightLeft, BookOpen, Briefcase, ExternalLink, Languages, Newspaper, PenLine, Sparkles, Trash2 } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { api } from '../../services/api'
import { useCachedApi } from '../../features/learn/offline'
import { useSavedTerms } from '../../features/practice/progress'
import { wordCount } from '../../features/quiz/grading'
import type { GrammarCheck, NewsArticle, NewsListItem, PassageSummary, Question, QuizSet, Translation, WritingSubmission } from '../../services/types'
import { Badge, Button, Card, EmptyState, ErrorState, Modal, PageHeader, Select, Skeleton, Textarea, cx, formatDate, formatDateTime } from '../../components/ui'
import { BackLink, HindiToggle, ListenButton, SaveButton, useHindi } from '../practice/parts'
import { OfflineNote } from '../learn/GrammarPages'
import { QuizRunner } from '../quiz/QuizRunner'

// =====================================================================================================
// News & current affairs
// =====================================================================================================

const NEWS_CATEGORIES: [string, string][] = [
  ['', 'All'], ['india', 'India'], ['world', 'World'], ['business', 'Business'], ['stock-market', 'Stock market'], ['technology', 'Technology'],
  ['science', 'Science'], ['sports', 'Sports'], ['education', 'Education'], ['environment', 'Environment'], ['general-knowledge', 'General knowledge'],
]
const ago = (iso: string) => {
  const h = Math.floor((Date.now() - new Date(iso).getTime()) / 3600000)
  return h < 1 ? 'less than an hour ago' : h < 24 ? `${h} hour${h === 1 ? '' : 's'} ago` : `${Math.floor(h / 24)} day${h < 48 ? '' : 's'} ago`
}

export function NewsPage() {
  const [category, setCategory] = useState('')
  const state = useCachedApi<NewsListItem[]>(`/api/news${category ? `?category=${category}` : ''}`)
  const hindi = useHindi()
  return (
    <div>
      <PageHeader title="News & current affairs" subtitle={<>Real headlines with simple explanations and new words. Each item links to the original article.{hindi.show && <span className="block" lang="hi">असली ख़बरें, आसान व्याख्या और नए शब्दों के साथ।</span>}</>} actions={<HindiToggle {...hindi} />} />
      <div className="mb-4 flex gap-1 overflow-x-auto pb-1">
        {NEWS_CATEGORIES.map(([k, l]) => <button key={k} onClick={() => setCategory(k)} className={cx('whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium ring-1', category === k ? 'bg-brand-600 text-white ring-brand-600' : 'ring-slate-200 dark:ring-slate-700')}>{l}</button>)}
      </div>
      {state.fromCache && !state.loading && <OfflineNote />}
      {state.error && <ErrorState message={state.error} onRetry={state.retry} />}
      {!state.data && !state.error && <Skeleton className="h-48" />}
      {state.data && state.data.length === 0 && (
        <EmptyState icon={<Newspaper className="h-8 w-8" />} title="No headlines yet">News appears once your administrator turns on news feeds (Admin → News). Headlines older than 30 days are not shown.</EmptyState>
      )}
      <div className="space-y-3">
        {state.data?.map((n) => (
          <Link key={n.id} to={`/news/${n.id}`} className="block">
            <Card className="transition hover:shadow-md">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <Badge tone="brand">{NEWS_CATEGORIES.find(([k]) => k === n.category)?.[1] ?? n.category}</Badge>
                <span>{n.source}</span><span>· published {ago(n.publishedAt)}</span>
                {n.hasExplanation && <Badge tone="green">Simple explanation</Badge>}
              </div>
              <p className="mt-1 text-lg font-semibold">{n.title}</p>
              {n.snippet && <p className="mt-1 line-clamp-2 text-sm text-slate-600 dark:text-slate-300">{n.snippet}</p>}
            </Card>
          </Link>
        ))}
      </div>
      <p className="mt-4 text-xs text-slate-500">Headlines come from free RSS feeds chosen by your administrator. Only the headline, a short excerpt and the link are shown — read the full article on the publisher's website.</p>
    </div>
  )
}

export function NewsArticlePage() {
  const { id = '' } = useParams()
  const state = useCachedApi<NewsArticle>(`/api/news/${id}`)
  const hindi = useHindi()
  const saved = useSavedTerms()
  const [quiz, setQuiz] = useState(false)
  const a = state.data
  if (state.error) return <ErrorState message={state.error} onRetry={state.retry} />
  if (!a) return <Skeleton className="h-64" />
  if (quiz) return <QuizRunner hindi={hindi.show} exitLabel="Back to the article" onExit={() => setQuiz(false)}
    set={{ quizKey: a.quizKey, mode: 'news', title: `News words: ${a.title}`, timeLimitSeconds: null, instantFeedback: true, questions: a.quiz, passages: [] }} />
  return (
    <div>
      <BackLink to="/news">News</BackLink>
      <PageHeader title={a.title} subtitle={<>{a.source} · published {formatDate(a.publishedAt)} ({ago(a.publishedAt)}){a.ageDays > 7 && <Badge tone="amber">older news</Badge>}</>} actions={<HindiToggle {...hindi} />} />
      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          {a.snippet && <Card><p className="text-xs font-semibold uppercase text-slate-500">From {a.source}</p><blockquote className="mt-1 border-l-4 border-slate-200 pl-3 italic dark:border-slate-700">{a.snippet}</blockquote></Card>}
          <Card>
            <p className="flex items-center gap-2 font-semibold"><Sparkles className="h-4 w-4 text-brand-600" />In simple English</p>
            {a.simpleEnglish ? (
              <>
                <p className="mt-2 leading-relaxed">{a.simpleEnglish}</p>
                <ListenButton text={a.simpleEnglish} />
                {hindi.show && a.hindiExplanation && <p className="mt-3 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/60" lang="hi">{a.hindiExplanation}</p>}
                <p className="mt-2 text-xs text-slate-500">Written by the local AI model ({a.aiModel}) from the headline and excerpt only. It may contain mistakes — the original article is the reliable source.</p>
              </>
            ) : <p className="mt-2 text-sm text-slate-500">A simple explanation is written automatically when your administrator has set up the free local AI service. Until then, read the excerpt above and the words on the right.</p>}
          </Card>
          <a href={a.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 font-medium text-brand-600">Read the full article at {a.source}<ExternalLink className="h-4 w-4" /></a>
        </div>
        <aside className="space-y-4">
          <Card>
            <p className="font-semibold">Important words</p>
            {a.vocabulary.length === 0 ? <p className="mt-2 text-sm text-slate-500">No dictionary words found in this headline.</p> : (
              <ul className="mt-2 space-y-3">{a.vocabulary.map((v) => (
                <li key={v.word} className="flex items-start gap-2">
                  <div className="min-w-0 flex-1"><Link to={`/dictionary/${encodeURIComponent(v.word)}`} className="font-medium hover:text-brand-600">{v.word}</Link>{v.hindi && <span className="ml-2 text-sm" lang="hi">{v.hindi}</span>}{v.example && <p className="text-xs text-slate-500">{v.example}</p>}</div>
                  <ListenButton text={v.word} compact />
                  <SaveButton compact saved={saved.has(v.word)} onSaved={saved.refresh} spec={{ term: v.word, hindiMeaning: v.hindi ?? undefined, example: v.example ?? undefined, kind: 'word', collection: 'Advanced Vocabulary', notes: `From the news: ${a.title}` }} />
                </li>
              ))}</ul>
            )}
            {a.quiz.length > 0 && <Button className="mt-4 w-full" onClick={() => setQuiz(true)}>Quiz: these words</Button>}
          </Card>
        </aside>
      </div>
    </div>
  )
}

// =====================================================================================================
// Translation helper
// =====================================================================================================

export function TranslatePage() {
  const toast = useToast()
  const hindi = useHindi()
  const [text, setText] = useState('')
  const [direction, setDirection] = useState<'auto' | 'hi-en' | 'en-hi'>('auto')
  const [result, setResult] = useState<Translation | null>(null)
  const [busy, setBusy] = useState(false)
  const run = async () => {
    if (!text.trim()) return
    setBusy(true)
    try { setResult(await api<Translation>('/api/translate', { body: { text, direction } })) }
    catch (e) { toast((e as Error).message, 'error') }
    finally { setBusy(false) }
  }
  const r = result
  return (
    <div>
      <PageHeader title="Translate" subtitle={<>Hindi ↔ English with word meanings, tense and sentence structure.{hindi.show && <span className="block" lang="hi">हिंदी ↔ अंग्रेज़ी — शब्दों के अर्थ, काल और वाक्य-रचना के साथ।</span>}</>} actions={<HindiToggle {...hindi} />} />
      <Card>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <Select value={direction} onChange={(e) => setDirection(e.target.value as typeof direction)} className="w-auto" aria-label="Direction">
            <option value="auto">Detect language</option><option value="hi-en">Hindi → English</option><option value="en-hi">English → Hindi</option>
          </Select>
          <span className="text-xs text-slate-500">Up to 500 characters</span>
        </div>
        <Textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={500} rows={3} placeholder="मैं कल ऑफ़िस जाऊँगा।  /  I have finished my homework." aria-label="Text to translate" />
        <div className="mt-3 flex justify-end"><Button loading={busy} disabled={!text.trim()} onClick={() => void run()}><ArrowRightLeft className="h-4 w-4" />Translate</Button></div>
      </Card>
      {r && (
        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          <Card className="lg:col-span-2">
            <div className="flex flex-wrap items-center gap-2"><Badge tone={r.source === 'ai' ? 'brand' : 'green'}>{r.source === 'ai' ? 'AI translation (approximate)' : r.translation ? 'Exact phrasebook match' : 'Helper mode'}</Badge><span className="text-xs text-slate-500">{r.direction === 'hi-en' ? 'Hindi → English' : 'English → Hindi'}</span></div>
            {r.translation ? (
              <>
                <p className="mt-3 text-2xl font-semibold" lang={r.direction === 'en-hi' ? 'hi' : undefined}>{r.translation}</p>
                {r.direction === 'hi-en' && <ListenButton text={r.translation} />}
                {r.natural && r.natural !== r.translation && <p className="mt-2"><span className="text-sm text-slate-500">Natural, everyday version: </span><strong>{r.natural}</strong></p>}
                {r.alternatives.length > 0 && <p className="mt-1 text-sm"><span className="text-slate-500">Also correct: </span>{r.alternatives.join(' · ')}</p>}
              </>
            ) : null}
            <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">{r.note}</p>
          </Card>
          <Card>
            <p className="font-semibold">Tense and structure</p>
            <p className="mt-2 text-sm"><strong>Tense:</strong> {r.tense ?? 'not recognised'}{r.tenseHint && <span className="text-slate-500"> — {r.tenseHint}</span>}</p>
            <p className="mt-2 text-sm">{r.structure}</p>
            {r.grammar && <p className="mt-2 text-sm">{r.grammar}</p>}
            {r.tense && <Link to="/grammar" className="mt-2 inline-block text-sm font-medium text-brand-600">Revise tenses in the Grammar Academy →</Link>}
          </Card>
          <Card>
            <p className="font-semibold">Word meanings</p>
            {r.words.length === 0 ? <p className="mt-2 text-sm text-slate-500">No dictionary entries found for these words.</p> : (
              <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">{r.words.map((w) => <li key={w.word}><strong lang={r.direction === 'hi-en' ? 'hi' : undefined}>{w.word}</strong> → <span lang={r.direction === 'en-hi' ? 'hi' : undefined}>{w.meaning}</span>{w.partOfSpeech && <span className="text-xs text-slate-500"> ({w.partOfSpeech})</span>}</li>)}</ul>
            )}
          </Card>
          {r.phrasebook.length > 0 && (
            <Card className="lg:col-span-2">
              <p className="font-semibold">Similar sentences from the portal</p>
              <ul className="mt-2 space-y-2 text-sm">{r.phrasebook.map((p, i) => <li key={i} className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60"><span lang={r.direction === 'hi-en' ? 'hi' : undefined}>{p.source}</span><span className="mx-2 text-slate-400">→</span><strong lang={r.direction === 'en-hi' ? 'hi' : undefined}>{p.target}</strong><span className="ml-2 text-xs text-slate-500">{p.similarity}% similar</span></li>)}</ul>
            </Card>
          )}
        </div>
      )}
    </div>
  )
}

// =====================================================================================================
// Reading & Writing Academy
// =====================================================================================================

const WRITING_CATEGORIES: [string, string, string][] = [
  ['sentence', 'Sentence writing', 'वाक्य लेखन'], ['paragraph', 'Paragraphs', 'अनुच्छेद'], ['essay', 'Essays', 'निबंध'], ['story', 'Stories', 'कहानी'],
  ['formal-letter', 'Formal letters', 'औपचारिक पत्र'], ['informal-letter', 'Informal letters', 'अनौपचारिक पत्र'], ['email', 'Emails', 'ईमेल'],
  ['office', 'Office communication', 'दफ़्तरी संवाद'], ['report', 'Reports', 'रिपोर्ट'], ['professional', 'Professional writing', 'पेशेवर लेखन'],
]
const categoryOf = (key: string) => (key.startsWith('wa-') ? WRITING_CATEGORIES.find(([c]) => key.startsWith(`wa-${c}-`))?.[0] ?? 'more' : 'more')

export function ReadingWritingPage() {
  const hindi = useHindi()
  const [tab, setTab] = useState<'reading' | 'writing'>('reading')
  const passages = useCachedApi<PassageSummary[]>('/api/reading/passages')
  const tasks = useCachedApi<Question[]>('/api/writing/tasks')
  const [reading, setReading] = useState<QuizSet | null>(null)
  const [writing, setWriting] = useState<Question | null>(null)
  const toast = useToast()

  if (reading) return <QuizRunner hindi={hindi.show} exitLabel="Back to reading" onExit={() => setReading(null)} set={reading} />
  if (writing) return <WritingEditor task={writing} hindi={hindi.show} onBack={() => setWriting(null)} />

  const openPassage = async (slug: string) => {
    try { setReading(await api<QuizSet>(`/api/reading/passages/${slug}`)) } catch (e) { toast((e as Error).message, 'error') }
  }
  const byLevel = (passages.data ?? []).reduce<Record<string, PassageSummary[]>>((m, p) => { (m[p.level] ??= []).push(p); return m }, {})

  return (
    <div>
      <PageHeader title="Reading & writing" subtitle="Read stories, articles and passages at your level; write anything from sentences to reports and get grammar feedback." actions={<HindiToggle {...hindi} />} />
      <div className="mb-5 inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800" role="tablist">
        {([['reading', 'Reading', BookOpen], ['writing', 'Writing', PenLine]] as const).map(([t, l, I]) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={cx('inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-sm font-medium', tab === t ? 'bg-white shadow-sm dark:bg-slate-900' : 'text-slate-500')}><I className="h-4 w-4" />{l}</button>
        ))}
      </div>

      {tab === 'reading' ? (
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <Link to="/kids/stories"><Card className="h-full hover:shadow-md"><p className="font-semibold">📖 Beginner stories</p><p className="text-sm text-slate-500">Short picture stories read aloud.</p></Card></Link>
            <Link to="/practice/stories"><Card className="h-full hover:shadow-md"><p className="font-semibold">🌱 Moral & life stories</p><p className="text-sm text-slate-500">Good behaviour, mindset, staying calm.</p></Card></Link>
            <Link to="/news"><Card className="h-full hover:shadow-md"><p className="font-semibold">📰 News articles</p><p className="text-sm text-slate-500">Today's headlines with new words.</p></Card></Link>
          </div>
          {passages.error && <ErrorState message={passages.error} onRetry={passages.retry} />}
          {!passages.data && !passages.error && <Skeleton className="h-32" />}
          {Object.entries(byLevel).map(([level, list]) => (
            <section key={level}>
              <h2 className="mb-2 font-semibold">{level === 'PreA1' ? 'Pre-A1' : level} passages{['B2', 'C1', 'C2'].includes(level) && <span className="ml-2 text-sm font-normal text-slate-500">· advanced</span>}</h2>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {list.map((p) => <button key={p.slug} onClick={() => void openPassage(p.slug)} className="text-left"><Card className="h-full hover:shadow-md"><p className="font-medium">{p.title}</p><p className="text-xs text-slate-500">about {Math.round(p.words / 10) * 10} words · questions</p></Card></button>)}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="space-y-5">
          {tasks.error && <ErrorState message={tasks.error} onRetry={tasks.retry} />}
          {!tasks.data && !tasks.error && <Skeleton className="h-32" />}
          {[...WRITING_CATEGORIES, ['more', 'More writing tasks', 'और लेखन']].map(([c, title, hi]) => {
            const list = (tasks.data ?? []).filter((t) => categoryOf(t.key) === c)
            if (list.length === 0) return null
            return (
              <section key={c}>
                <h2 className="mb-2 font-semibold">{title}{hindi.show && <span className="ml-2 text-sm font-normal text-slate-500" lang="hi">{hi}</span>}</h2>
                <div className="grid gap-2 sm:grid-cols-2">
                  {list.map((t) => <button key={t.key} onClick={() => setWriting(t)} className="text-left"><Card className="h-full hover:shadow-md"><div className="flex gap-1.5"><Badge tone="brand">{t.level}</Badge>{t.minWords && <Badge>{t.minWords}+ words</Badge>}</div><p className="mt-1 line-clamp-2 text-sm">{t.prompt}</p></Card></button>)}
                </div>
              </section>
            )
          })}
          <WritingHistory />
        </div>
      )}
    </div>
  )
}

function WritingEditor({ task, hindi, onBack }: { task: Question; hindi: boolean; onBack: () => void }) {
  const toast = useToast()
  const [text, setText] = useState('')
  const [result, setResult] = useState<GrammarCheck | null>(null)
  const [busy, setBusy] = useState(false)
  const [showModel, setShowModel] = useState(false)
  const words = wordCount(text)
  const submit = async () => {
    setBusy(true)
    try {
      const r = await api<{ grammar: GrammarCheck }>('/api/writing', { body: { taskKey: task.key, category: categoryOf(task.key) === 'more' ? 'free' : categoryOf(task.key), text } })
      setResult(r.grammar)
      toast('Saved with grammar feedback', 'success')
    } catch (e) { toast((e as Error).message, 'error') }
    finally { setBusy(false) }
  }
  return (
    <div className="mx-auto max-w-3xl">
      <button onClick={onBack} className="mb-3 text-sm font-medium text-slate-500 hover:text-brand-600">← All writing tasks</button>
      <Card>
        <div className="flex gap-1.5"><Badge tone="brand">{task.level}</Badge>{task.minWords && <Badge>at least {task.minWords} words</Badge>}</div>
        <p className="mt-2 text-lg font-medium">{task.prompt}</p>
        {hindi && task.promptHindi && <p className="text-sm text-slate-500" lang="hi">{task.promptHindi}</p>}
        {task.checklist.length > 0 && <ul className="mt-2 ml-5 list-disc text-sm text-slate-600 dark:text-slate-300">{task.checklist.map((c) => <li key={c}>{c}</li>)}</ul>}
        <Textarea className="mt-4 min-h-56" value={text} onChange={(e) => { setText(e.target.value); setResult(null) }} maxLength={8000} placeholder="Start writing…" aria-label="Your writing" />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <span className={cx('text-sm', task.minWords && words < task.minWords ? 'text-amber-600' : 'text-slate-500')}>{words} words{task.minWords ? ` / ${task.minWords}` : ''}</span>
          <div className="flex gap-2"><Button variant="ghost" onClick={() => setShowModel(true)}>Model answer</Button><Button loading={busy} disabled={words < 3} onClick={() => void submit()}>Check & save</Button></div>
        </div>
        {result && (
          <div className="mt-4 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/60" role="status">
            {result.issues.length === 0 ? <p className="font-medium text-emerald-700 dark:text-emerald-300">No grammar problems found{result.source === 'basic' ? ' by the basic checker (it knows only common mistakes)' : ''}.</p> : (
              <>
                <p className="font-medium">{result.issues.length} point{result.issues.length === 1 ? '' : 's'} to check ({result.source === 'basic' ? 'basic checker' : 'LanguageTool'}):</p>
                <ul className="ml-5 mt-1 list-disc">{result.issues.slice(0, 15).map((i, k) => <li key={k}>“{text.slice(i.offset, i.offset + i.length)}” — {i.message}{i.replacements[0] && <> → <strong>{i.replacements[0]}</strong></>}{hindi && i.messageHindi && <span className="block text-slate-500" lang="hi">{i.messageHindi}</span>}</li>)}</ul>
              </>
            )}
          </div>
        )}
      </Card>
      <Modal open={showModel} onClose={() => setShowModel(false)} title="Model answer" wide>
        <p className="whitespace-pre-line leading-relaxed">{task.answer}</p>
        {task.explanation && <p className="mt-3 text-sm text-slate-500">{task.explanation}</p>}
      </Modal>
    </div>
  )
}

function WritingHistory() {
  const toast = useToast()
  const { offline } = useAuth()
  const [items, setItems] = useState<WritingSubmission[] | null>(null)
  const [open, setOpen] = useState<WritingSubmission | null>(null)
  useEffect(() => { if (!offline) api<WritingSubmission[]>('/api/writing').then(setItems).catch(() => setItems([])) }, [offline])
  const remove = async (id: string) => {
    try { await api(`/api/writing/${id}`, { method: 'DELETE' }); setItems((x) => x?.filter((w) => w.id !== id) ?? null); setOpen(null) } catch (e) { toast((e as Error).message, 'error') }
  }
  if (!items || items.length === 0) return null
  return (
    <Card>
      <p className="font-semibold">Your writing</p>
      <ul className="mt-2 divide-y divide-slate-100 text-sm dark:divide-slate-800">
        {items.slice(0, 20).map((w) => (
          <li key={w.id}><button onClick={() => setOpen(w)} className="flex w-full justify-between gap-2 py-2 text-left hover:text-brand-600"><span className="min-w-0 truncate">{w.text}</span><span className="shrink-0 text-xs text-slate-500">{w.words} words · {w.grammarIssues} issues · {formatDateTime(w.createdAt)}</span></button></li>
        ))}
      </ul>
      <Modal open={!!open} onClose={() => setOpen(null)} title="Your writing" wide>
        {open && <><p className="whitespace-pre-line">{open.text}</p><div className="mt-4 flex justify-end"><Button variant="danger" onClick={() => void remove(open.id)}><Trash2 className="h-4 w-4" />Delete</Button></div></>}
      </Modal>
    </Card>
  )
}

// =====================================================================================================
// Interview & Corporate English Academy (hub of existing modules + mock interviews)
// =====================================================================================================

export function AcademyPage() {
  const hindi = useHindi()
  const sections = useMemo(() => [
    { title: 'Self introduction', hi: 'अपना परिचय', links: [['Lesson', '/learn/self-introduction'], ['Role-play', '/speak'], ['Interview answers', '/practice/interview/hr-general']] },
    { title: 'HR interview', hi: 'एचआर इंटरव्यू', links: [['Questions & model answers', '/practice/interview/hr-general'], ['Lesson: interview preparation', '/learn/interview-preparation'], ['Mock interview', '/speak?tab=interview']] },
    { title: 'Technical interview', hi: 'तकनीकी इंटरव्यू', links: [['Software developer questions', '/practice/interview/software-developer'], ['All job roles', '/practice/interview'], ['Mock interview', '/speak?tab=interview']] },
    { title: 'Office meetings', hi: 'दफ़्तर की मीटिंग', links: [['Lesson: professional communication', '/learn/professional-communication'], ['Role-play: office meeting', '/speak']] },
    { title: 'Client communication', hi: 'क्लाइंट से बातचीत', links: [['Role-play: client discussion', '/speak'], ['Lesson: business English', '/learn/business-english']] },
    { title: 'Business calls', hi: 'बिज़नेस कॉल', links: [['Telephone conversation', '/speak'], ['Role-play: customer support call', '/speak'], ['Daily English: phone calls', '/practice/daily/phone-calls']] },
    { title: 'Email writing', hi: 'ईमेल लेखन', links: [['Lesson: email writing', '/learn/email-writing'], ['Writing tasks: emails', '/reading-writing']] },
    { title: 'Presentations', hi: 'प्रेज़ेंटेशन', links: [['Lesson: presentation skills', '/learn/presentation-skills'], ['Role-play: public speaking', '/speak']] },
    { title: 'Professional vocabulary', hi: 'पेशेवर शब्दावली', links: [['Lesson', '/learn/professional-vocabulary'], ['Dictionary', '/dictionary']] },
    { title: 'Team communication', hi: 'टीम संवाद', links: [['Lesson: corporate communication', '/learn/corporate-communication'], ['How to reply: office', '/practice/replies/office']] },
    { title: 'Leadership', hi: 'नेतृत्व', links: [['Lesson: leadership communication', '/learn/leadership-communication']] },
    { title: 'Negotiation', hi: 'मोलभाव', links: [['Lesson: negotiation', '/learn/negotiation'], ['Lesson: debate & discussion', '/learn/debate-and-discussion']] },
    { title: 'Public speaking', hi: 'सार्वजनिक भाषण', links: [['Lesson: public speaking', '/learn/public-speaking'], ['Role-play: public speaking', '/speak']] },
  ], [])
  return (
    <div>
      <PageHeader title="Interview & corporate English" subtitle="Everything for interviews and the workplace in one place — with voice or text mock interviews." actions={<HindiToggle {...hindi} />} />
      <Link to="/speak?tab=interview" className="mb-5 flex items-center gap-4 rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 p-5 text-white shadow-lg">
        <Briefcase className="h-10 w-10 shrink-0" />
        <span><span className="block text-lg font-semibold">Mock interviews for 10 job roles</span><span className="text-sm text-white/80">Speak or type your answers; get corrections and end-of-interview feedback.</span></span>
      </Link>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {sections.map((s) => (
          <Card key={s.title}>
            <p className="font-semibold">{s.title}</p>
            {hindi.show && <p className="text-xs text-slate-500" lang="hi">{s.hi}</p>}
            <ul className="mt-2 space-y-1 text-sm">{s.links.map(([label, to]) => <li key={label}><Link to={to} className="text-brand-600 hover:underline">{label} →</Link></li>)}</ul>
          </Card>
        ))}
      </div>
      <p className="mt-4 flex items-center gap-1.5 text-xs text-slate-500"><Languages className="h-3.5 w-3.5" />Need a sentence in English? Use <Link to="/translate" className="font-medium text-brand-600">Translate</Link>.</p>
    </div>
  )
}
