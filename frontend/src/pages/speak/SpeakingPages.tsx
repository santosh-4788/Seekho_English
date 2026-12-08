import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Bot, BookOpen, Briefcase, CircleCheck, Flag, History, Lightbulb, MessagesSquare, Mic2, Sparkles, Theater, Trash2, Volume2, VolumeX } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { api, LOCAL_MODE } from '../../services/api'
import { say, stopSaying, useSpeechCapabilities } from '../../features/speech/speech'
import type { ReplyResponse, ScenarioSummary, SpeakingAssessment, SpeakingMessage, SpeakingSession, SpeakingSessionSummary, SpeechCapabilities } from '../../services/types'
import { Badge, Button, Card, EmptyState, ErrorState, Modal, PageHeader, Skeleton, cx, formatDateTime } from '../../components/ui'
import { BackLink, HindiToggle, useHindi } from '../practice/parts'
import { SpeechInput, type SpokenAnswer } from './SpeechInput'

const CATEGORY: Record<string, string> = {
  'daily-life': 'Daily life', office: 'Office', shopping: 'Shopping', travel: 'Travel', restaurant: 'Restaurant', interview: 'Interview',
  meetings: 'Meetings', telephone: 'Telephone', school: 'School', professional: 'Professional', general: 'General discussion', free: 'Free conversation',
}
const lvl = (l: string) => (l === 'PreA1' ? 'Pre-A1' : l)

/** Beginner = Pre-A1/A1, Intermediate = A2/B1, Advanced = B2 and above. */
const BAND: Record<string, 'beginner' | 'intermediate' | 'advanced'> = { PreA1: 'beginner', A1: 'beginner', A2: 'intermediate', B1: 'intermediate', B2: 'advanced', C1: 'advanced', C2: 'advanced' }

export function CapabilityPanel({ caps }: { caps: SpeechCapabilities }) {
  const row = (ok: boolean, title: string, on: string, off: string) => (
    <li className="flex gap-2"><span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', ok ? 'bg-emerald-500' : 'bg-slate-300')} /><span><strong>{title}:</strong> {ok ? on : off}</span></li>
  )
  return (
    <Card className="mb-5 text-sm">
      <ul className="grid gap-1.5 md:grid-cols-2">
        {row(caps.aiTutor, 'Tutor', `AI conversation on this server (${caps.aiModel}).`, LOCAL_MODE ? 'Built-in tutor — follows each topic’s questions and corrects common mistakes.' : 'Basic tutor — follows each topic’s questions and corrects common mistakes. (An admin can add a free local AI model for open conversation.)')}
        {row(caps.grammarChecker === 'languagetool', 'Grammar check', 'LanguageTool on this server.', 'Built-in checker for common mistakes made by Hindi speakers.')}
        {row(caps.serverRecognition, 'Speaking', 'Speech recognition on this server — your voice never leaves it.', caps.browserRecognitionAllowed ? (LOCAL_MODE ? 'Type your answers, or turn on your browser’s speech recogniser.' : 'Not installed on the server. You can type, or opt in to your browser’s recogniser.') : (LOCAL_MODE ? 'Please type your answers.' : 'Not installed on the server. Please type your answers.'))}
        {row(caps.serverVoice, 'Voices', 'Natural voices from this server.', 'Your device’s built-in voice.')}
      </ul>
    </Card>
  )
}

export function SpeakingHubPage() {
  const { caps, error } = useSpeechCapabilities()
  const hindi = useHindi()
  const toast = useToast()
  const navigate = useNavigate()
  const [scenarios, setScenarios] = useState<ScenarioSummary[] | null>(null)
  const [history, setHistory] = useState<SpeakingSessionSummary[] | null>(null)
  const [params] = useSearchParams()
  const [tab, setTab] = useState<'tutor' | 'roleplay' | 'interview' | 'history'>(params.get('tab') === 'interview' ? 'interview' : 'tutor')
  const [band, setBand] = useState<'all' | 'beginner' | 'intermediate' | 'advanced'>('all')
  const [starting, setStarting] = useState<string | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)

  useEffect(() => { api<ScenarioSummary[]>('/api/speaking/scenarios').then(setScenarios).catch(() => setScenarios([])) }, [])
  useEffect(() => { if (tab === 'history') api<SpeakingSessionSummary[]>('/api/speaking/sessions').then(setHistory).catch(() => setHistory([])) }, [tab])

  const start = async (slug: string) => {
    setStarting(slug)
    try {
      const s = await api<SpeakingSession>('/api/speaking/sessions', { body: { scenario: slug } })
      navigate(`/speak/session/${s.id}`)
    } catch (e) { toast((e as Error).message, 'error') }
    finally { setStarting(null) }
  }
  const clearAll = async () => {
    try { await api('/api/speaking/sessions', { method: 'DELETE' }); setHistory([]); toast('Conversation history deleted', 'success') }
    catch (e) { toast((e as Error).message, 'error') }
    setConfirmClear(false)
  }

  return (
    <div>
      <PageHeader title="Speaking" subtitle={<>Talk with your English tutor, act out real situations and practise pronunciation.{hindi.show && <span className="block" lang="hi">ट्यूटर से बात कीजिए, असली स्थितियों का अभ्यास कीजिए और उच्चारण सुधारिए।</span>}</>}
        actions={<><HindiToggle {...hindi} /><Link to="/speak/pronunciation"><Button variant="secondary"><Mic2 className="h-4 w-4" />Pronunciation</Button></Link></>} />
      {error && <ErrorState message={error} />}
      {caps && <CapabilityPanel caps={caps} />}

      <div className="mb-5 inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800" role="tablist">
        {([['tutor', 'Conversation', MessagesSquare], ['roleplay', 'Role-play', Theater], ['interview', 'Mock interview', Briefcase], ['history', 'History', History]] as const).map(([t, l, I]) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={cx('inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium', tab === t ? 'bg-white shadow-sm dark:bg-slate-900' : 'text-slate-500')}><I className="h-4 w-4" />{l}</button>
        ))}
      </div>

      {tab !== 'history' && (
        <div className="mb-4 flex flex-wrap gap-2" aria-label="Level">
          {(['all', 'beginner', 'intermediate', 'advanced'] as const).map((b) => (
            <button key={b} onClick={() => setBand(b)} aria-pressed={band === b}
              className={cx('rounded-full px-3 py-1 text-sm font-medium ring-1', band === b ? 'bg-brand-600 text-white ring-brand-600' : 'ring-slate-200 dark:ring-slate-700')}>{b === 'all' ? 'All levels' : b[0].toUpperCase() + b.slice(1)}</button>
          ))}
        </div>
      )}
      {tab !== 'history' && (
        !scenarios ? <Skeleton className="h-48" /> : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {scenarios.filter((s) => s.kind === tab && (band === 'all' || BAND[s.level] === band)).map((s) => (
              <Card key={s.slug} className="flex flex-col">
                <div className="flex flex-wrap gap-1.5"><Badge tone="brand">{CATEGORY[s.category] ?? s.category}</Badge><Badge>{lvl(s.level)}</Badge></div>
                <p className="mt-2 font-semibold">{s.title}</p>
                {hindi.show && <p className="text-xs text-slate-500" lang="hi">{s.hindiTitle}</p>}
                <p className="mt-1 flex-1 text-sm text-slate-600 dark:text-slate-300">{s.description}</p>
                <Button className="mt-3" loading={starting === s.slug} disabled={!!starting} onClick={() => void start(s.slug)}>{s.kind === 'roleplay' ? 'Start role-play' : s.kind === 'interview' ? 'Start interview' : 'Start talking'}</Button>
              </Card>
            ))}
          </div>
        )
      )}

      {tab === 'history' && (
        !history ? <Skeleton className="h-32" /> : history.length === 0 ? <EmptyState title="No conversations yet" icon={<MessagesSquare className="h-8 w-8" />}>Your conversations are kept here, privately, until you delete them.</EmptyState> : (
          <Card className="p-0">
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {history.map((h) => (
                <li key={h.id}>
                  <Link to={`/speak/session/${h.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <span className="min-w-0 flex-1"><span className="block font-medium">{h.title}</span><span className="text-xs text-slate-500">{formatDateTime(h.startedAt)} · {h.learnerTurns} replies · {h.engine === 'basic' ? 'basic tutor' : 'AI tutor'}</span></span>
                    {h.endedAt ? <Badge tone="green">Feedback ready</Badge> : <Badge>Open</Badge>}
                  </Link>
                </li>
              ))}
            </ul>
            <div className="border-t border-slate-100 p-3 text-right dark:border-slate-800">
              <Button variant="ghost" size="sm" onClick={() => setConfirmClear(true)}><Trash2 className="h-4 w-4" />Delete all conversations</Button>
            </div>
          </Card>
        )
      )}
      <Modal open={confirmClear} onClose={() => setConfirmClear(false)} title="Delete all conversations?">
        <p className="text-sm">This permanently deletes your conversation history and feedback. Your XP is kept.</p>
        <div className="mt-5 flex justify-end gap-2"><Button variant="secondary" onClick={() => setConfirmClear(false)}>Cancel</Button><Button variant="danger" onClick={() => void clearAll()}>Delete</Button></div>
      </Modal>
    </div>
  )
}

export function SpeakingSessionPage() {
  const { id = '' } = useParams()
  const { caps } = useSpeechCapabilities()
  const hindi = useHindi()
  const toast = useToast()
  const { dataVersion } = useAuth()
  const navigate = useNavigate()
  const [session, setSession] = useState<SpeakingSession | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [ending, setEnding] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [readAloud, setReadAloud] = useState(() => localStorage.getItem('seekho-read-aloud') !== 'no')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const bottom = useRef<HTMLDivElement>(null)

  useEffect(() => {
    api<SpeakingSession>(`/api/speaking/sessions/${id}`).then(setSession).catch((e) => setError((e as Error).message))
    return () => stopSaying()
  }, [id, dataVersion])
  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [session?.messages.length])

  const speakText = (t: string) => void say(t, { serverVoice: caps?.serverVoice })
  const send = async (a: SpokenAnswer) => {
    if (!session) return
    setSending(true)
    try {
      const r = await api<ReplyResponse>(`/api/speaking/sessions/${session.id}/reply`, { body: { text: a.text, inputMode: a.mode, durationMs: a.durationMs } })
      setSession({ ...session, messages: [...session.messages, r.learner, r.tutor] })
      setNotice(r.notice)
      if (readAloud) speakText(r.tutor.text)
    } catch (e) { toast((e as Error).message, 'error') }
    finally { setSending(false) }
  }
  const end = async () => {
    if (!session) return
    setEnding(true)
    try { setSession(await api<SpeakingSession>(`/api/speaking/sessions/${session.id}/end`, { method: 'POST' })) }
    catch (e) { toast((e as Error).message, 'error') }
    finally { setEnding(false) }
  }
  const remove = async () => {
    try { await api(`/api/speaking/sessions/${id}`, { method: 'DELETE' }); navigate('/speak') }
    catch (e) { toast((e as Error).message, 'error') }
  }

  if (error) return <ErrorState message={error} />
  if (!session) return <Skeleton className="h-96" />
  const s = session.scenario
  const learnerTurns = session.messages.filter((m) => m.role === 'learner').length

  return (
    <div>
      <BackLink to="/speak">Speaking</BackLink>
      <PageHeader title={s.title}
        subtitle={<span className="flex flex-wrap items-center gap-1.5">{hindi.show && <span lang="hi">{s.hindiTitle} ·</span>}<Badge tone="brand">{session.engine === 'basic' ? 'Basic tutor' : 'AI tutor'}</Badge><Badge>{lvl(s.level)}</Badge></span>}
        actions={<>
          <HindiToggle {...hindi} />
          <button onClick={() => { const v = !readAloud; setReadAloud(v); localStorage.setItem('seekho-read-aloud', v ? 'yes' : 'no'); if (!v) stopSaying() }}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm ring-1 ring-slate-200 dark:ring-slate-700" aria-pressed={readAloud}>
            {readAloud ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}{readAloud ? 'Reading aloud' : 'Silent'}
          </button>
          <Button variant="ghost" onClick={() => setConfirmDelete(true)} aria-label="Delete this conversation"><Trash2 className="h-4 w-4" /></Button>
        </>} />

      <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
        <div>
          <Card className="mb-4 bg-brand-50/50 text-sm dark:bg-brand-900/20">
            <p><strong>You are:</strong> {s.learnerRole}</p>
            <p><strong>Goal:</strong> {s.goal}</p>
          </Card>
          <div className="space-y-3" aria-live="polite">
            {session.messages.map((m) => <Bubble key={m.id} m={m} hindi={hindi.show} onListen={speakText} />)}
            {sending && <p className="flex items-center gap-2 text-sm text-slate-500"><Bot className="h-4 w-4 animate-pulse" />{session.engine === 'basic' ? 'Checking…' : 'The tutor is thinking… (a local AI can take a little while)'}</p>}
            <div ref={bottom} />
          </div>
          {notice && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-900/30 dark:text-amber-100">{notice}</p>}

          {session.assessment ? <AssessmentCard a={session.assessment} hindi={hindi.show} /> : (
            <Card className="mt-4">
              <SpeechInput caps={caps} onSubmit={send} disabled={sending} placeholder="Type your reply…" />
              <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                <span className="text-xs text-slate-500">{learnerTurns} repl{learnerTurns === 1 ? 'y' : 'ies'}{learnerTurns < 3 && ' · 3 or more earns XP'}</span>
                <Button variant="secondary" loading={ending} disabled={learnerTurns === 0 || sending} onClick={() => void end()}><Flag className="h-4 w-4" />End and get feedback</Button>
              </div>
            </Card>
          )}
        </div>
        <aside className="space-y-4">
          <Card>
            <p className="flex items-center gap-2 font-semibold"><Lightbulb className="h-4 w-4 text-amber-500" />Useful phrases</p>
            <ul className="mt-2 space-y-2 text-sm">{s.usefulPhrases.map((p) => <li key={p.en}><button onClick={() => speakText(p.en)} className="text-left hover:text-brand-600">{p.en}</button>{hindi.show && <span className="block text-xs text-slate-500" lang="hi">{p.hi}</span>}</li>)}</ul>
          </Card>
          <Card>
            <p className="flex items-center gap-2 font-semibold"><BookOpen className="h-4 w-4 text-brand-600" />Words for this topic</p>
            <ul className="mt-2 space-y-1 text-sm">{s.vocabulary.map((v) => <li key={v.word}><strong>{v.word}</strong>{hindi.show && <span className="text-slate-500" lang="hi"> — {v.hi}</span>}</li>)}</ul>
          </Card>
        </aside>
      </div>
      <Modal open={confirmDelete} onClose={() => setConfirmDelete(false)} title="Delete this conversation?">
        <p className="text-sm">The messages and feedback are deleted permanently.</p>
        <div className="mt-5 flex justify-end gap-2"><Button variant="secondary" onClick={() => setConfirmDelete(false)}>Cancel</Button><Button variant="danger" onClick={() => void remove()}>Delete</Button></div>
      </Modal>
    </div>
  )
}

function Bubble({ m, hindi, onListen }: { m: SpeakingMessage; hindi: boolean; onListen: (t: string) => void }) {
  const tutor = m.role === 'tutor'
  const f = m.feedback
  return (
    <div className={cx('flex', tutor ? 'justify-start' : 'justify-end')}>
      <div className={cx('max-w-[85%]', !tutor && 'text-right')}>
        <div className={cx('inline-block rounded-2xl px-4 py-2.5 text-left', tutor ? 'rounded-tl-sm bg-white shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800' : 'rounded-tr-sm bg-brand-600 text-white')}>
          <p className="whitespace-pre-line">{m.text}</p>
          <span className="mt-1 flex items-center gap-2 text-xs opacity-70">
            {tutor && <button onClick={() => onListen(m.text)} className="inline-flex items-center gap-1" aria-label="Listen"><Volume2 className="h-3.5 w-3.5" />Listen</button>}
            {!tutor && m.inputMode === 'voice' && <span className="inline-flex items-center gap-1"><Mic2 className="h-3 w-3" />spoken</span>}
          </span>
        </div>
        {f && (f.corrected || f.alternatives.length > 0 || f.vocabulary.length > 0 || f.issues.length > 0) && (
          <div className="mt-1.5 rounded-xl bg-amber-50 p-3 text-left text-sm text-amber-950 dark:bg-amber-900/20 dark:text-amber-50">
            {f.corrected ? (
              <>
                <p className="font-semibold">Better: “{f.corrected}”</p>
                {f.explanation && <p className="mt-0.5">{f.explanation}</p>}
                {hindi && f.explanationHindi && <p className="mt-0.5 text-amber-800 dark:text-amber-200" lang="hi">{f.explanationHindi}</p>}
              </>
            ) : <p className="flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-300"><CircleCheck className="h-4 w-4" />No mistakes found{f.grammarSource === 'basic' ? ' by the basic checker' : ''}.</p>}
            {f.alternatives.length > 0 && <p className="mt-1"><span className="font-medium">You could also say:</span> {f.alternatives.map((a) => `“${a}”`).join(' or ')}</p>}
            {f.vocabulary.length > 0 && <p className="mt-1"><span className="font-medium">Useful word:</span> {f.vocabulary.map((v) => `${v.word} (${v.meaning})`).join(', ')}</p>}
          </div>
        )}
      </div>
    </div>
  )
}

function AssessmentCard({ a, hindi }: { a: SpeakingAssessment; hindi: boolean }) {
  const m = a.metrics
  const stat = (label: string, value: string | number, hint: string) => (
    <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60"><p className="text-xs text-slate-500">{label}</p><p className="text-xl font-bold">{value}</p><p className="text-xs text-slate-500">{hint}</p></div>
  )
  return (
    <Card className="mt-4">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><Sparkles className="h-5 w-5 text-brand-600" />Your feedback</h2>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {stat('Replies', m.learnerTurns, `${m.words} words`)}
        {stat('Words per reply', m.averageWordsPerTurn, 'longer answers = more practice')}
        {stat('Grammar issues', m.grammarIssues, `${m.issuesPer100Words} per 100 words`)}
        {stat('Vocabulary variety', `${m.vocabularyVarietyPercent}%`, 'different words used')}
        {stat('Filler words', m.fillerWords, 'um, uh, you know…')}
        {stat('Speaking speed', m.wordsPerMinute === null ? '—' : `${m.wordsPerMinute} wpm`, m.wordsPerMinute === null ? 'only for spoken replies' : 'from your spoken replies')}
      </div>
      {m.commonIssues.length > 0 && <div className="mt-3 text-sm"><p className="font-medium">Most common points:</p><ul className="ml-5 list-disc">{m.commonIssues.map((c) => <li key={c}>{c}</li>)}</ul></div>}
      {a.ai ? (
        <div className="mt-4 rounded-xl bg-brand-50/60 p-4 text-sm dark:bg-brand-900/20">
          <p className="font-semibold">AI tutor's estimate (1–5)</p>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">{([['Grammar', a.ai.grammar], ['Sentence structure', a.ai.sentenceStructure], ['Vocabulary', a.ai.vocabulary], ['Relevance', a.ai.relevance]] as const).map(([k, v]) => <p key={k}>{k}: <strong>{v}/5</strong></p>)}</div>
          <p className="mt-3">{a.ai.summary}</p>
          {hindi && a.ai.summaryHindi && <p className="mt-1 text-slate-600 dark:text-slate-300" lang="hi">{a.ai.summaryHindi}</p>}
          {a.ai.strengths.length > 0 && <><p className="mt-2 font-medium">Strengths</p><ul className="ml-5 list-disc">{a.ai.strengths.map((s) => <li key={s}>{s}</li>)}</ul></>}
          {a.ai.improvements.length > 0 && <><p className="mt-2 font-medium">To improve</p><ul className="ml-5 list-disc">{a.ai.improvements.map((s) => <li key={s}>{s}</li>)}</ul></>}
          <p className="mt-2 text-xs text-slate-500">These ratings are the local AI model's opinion, not an official score.</p>
        </div>
      ) : <p className="mt-3 text-xs text-slate-500">All numbers above are measured from what you said. Ratings of relevance and style need the AI tutor, which isn't set up on this server.</p>}
    </Card>
  )
}
