/**
 * Speaking, pronunciation and listening (port of SpeakingControllers.cs, TutorService.cs basic tutor,
 * PracticeSpeechServices.cs and SpeechCapabilities). The GitHub version has no Ollama, Vosk, Piper or
 * LanguageTool: the basic tutor answers, grammar comes from the built-in rules, voices come from the browser.
 *
 * Table row shapes owned here:
 *   speakingSessions    { id, userId, scenarioSlug, kind, engine, startedAt, endedAt, lastActivityAt, learnerTurns, followUpIndex }
 *   speakingMessages    { id: sessionId:n, userId, sessionId, n, role, text, inputMode, durationMs, createdAt, feedback }
 *   speakingAssessments { id (=sessionId), userId, sessionId, source, metrics, feedback, createdAt }
 *   pronunciation       { id, userId, expected, recognised, expectedWords, matchedWords, engine, createdAt }
 */
import { fail, NO_CONTENT, route } from './http'
import { t, type Row } from './store'
import { activityOf, dashboardExtras, isChild, LEVELS, levelIndex, newId, recordActivity, today, xpFor } from './core'
import { checkGrammar, compareWords, fillerCount, roundEven, words } from './speaking-grammar'
import type {
  GrammarCheck, ListeningExercise, ListeningSummary, MessageFeedback, PronunciationSet, Question, Scenario, ScenarioSummary,
  SpeakingMessage, SpeakingMetrics, SpeakingSession, SpeechCapabilities,
} from '../services/types'

export { checkGrammar } from './speaking-grammar'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any

// ------------------------------------------------------------------ content (lazy, cached)
const speakingFiles = import.meta.glob('../../../learning-content/speaking/*.json', { import: 'default' })
const listeningFiles = import.meta.glob('../../../learning-content/listening/*.json', { import: 'default' })
const interviewFiles = import.meta.glob('../../../learning-content/practice/interview.json', { import: 'default' })
const loadFile = async (files: Record<string, () => Promise<unknown>>, name: string): Promise<Json | null> => {
  const key = Object.keys(files).find((k) => k.endsWith('/' + name))
  return key ? ((await files[key]()) as Json) : null
}

interface ScenarioBody {
  slug: string; kind: string; category: string; title: string; hindiTitle: string; level: string; audience: string
  description: string; hindiDescription: string; aiRole: string; learnerRole: string; goal: string; opening: string; followUps: string[]
  usefulPhrases: { en: string; hi: string }[]; vocabulary: { word: string; hi: string }[]; evaluationFocus: string[]
}
const str = (o: Json, k: string): string | null => (o && typeof o[k] === 'string' ? o[k] : null)
const SLUG = /^[a-z0-9][a-z0-9-]*$/

let scenariosP: Promise<ScenarioBody[]> | null = null
/** All scenarios as ContentImporter builds them: speaking/scenarios.json + one mock interview per job role. */
function scenarios(): Promise<ScenarioBody[]> {
  scenariosP ??= (async () => {
    const out: ScenarioBody[] = []
    const seen = new Set<string>()
    const doc = await loadFile(speakingFiles, 'scenarios.json')
    for (const el of (doc?.scenarios ?? []) as Json[]) {
      const slug = str(el, 'slug') ?? ''
      if (!SLUG.test(slug) || seen.has(slug)) continue
      seen.add(slug)
      out.push({
        ...el,
        followUps: Array.isArray(el.followUps) ? el.followUps : [],
        usefulPhrases: Array.isArray(el.usefulPhrases) ? el.usefulPhrases : [],
        vocabulary: Array.isArray(el.vocabulary) ? el.vocabulary : [],
        evaluationFocus: Array.isArray(el.evaluationFocus) ? el.evaluationFocus : [],
        level: LEVELS.includes(el.level) ? el.level : 'A1',
        audience: str(el, 'audience') ?? 'all',
      })
    }
    const interview = await loadFile(interviewFiles, 'interview.json')
    for (const role of (interview?.roles ?? []) as Json[]) {
      const roleSlug = str(role, 'id') ?? ''
      const roleTitle = str(role, 'title') ?? roleSlug
      const roleHindi = str(role, 'hindiTitle') ?? roleTitle
      const questions = (role.questions ?? []) as Json[]
      const slug = `mock-interview-${roleSlug}`
      if (!SLUG.test(slug) || seen.has(slug)) continue
      seen.add(slug)
      const qs = questions.map((q) => str(q, 'question'))
      out.push({
        slug, kind: 'interview', category: 'interview', title: `Mock interview: ${roleTitle}`, hindiTitle: `मॉक इंटरव्यू: ${roleHindi}`,
        level: 'B1', audience: 'adults',
        description: `Practise a job interview for ${roleTitle} roles. ${str(role, 'description') ?? ''}`,
        hindiDescription: `${roleHindi} की नौकरी के इंटरव्यू का अभ्यास कीजिए।`,
        aiRole: `You are a friendly but professional interviewer at a fictional Indian company, interviewing the learner for a ${roleTitle} position. Ask one interview question at a time, react briefly to each answer, and keep it realistic. Use these questions as your guide: ` + qs.map((q) => q ?? '').join(' | '),
        learnerRole: `You are a candidate applying for a ${roleTitle} job.`,
        goal: 'Give clear, honest answers with an example, in a polite and confident tone.',
        opening: 'Good morning, and thank you for coming in today. Please have a seat. Shall we begin?',
        followUps: qs.filter((q): q is string => q !== null),
        usefulPhrases: [...new Set(questions.flatMap((q) => (Array.isArray(q.keyPhrases) ? q.keyPhrases.map((x: unknown) => (typeof x === 'string' ? x : '')) : [])).filter((x: string) => x.length > 0))]
          .slice(0, 8).map((x) => ({ en: x as string, hi: '' })),
        vocabulary: [],
        evaluationFocus: ['Answers have a clear structure (situation, action, result)', 'Uses a relevant example from experience', 'Polite, confident, professional tone'],
      })
    }
    return out
  })().catch((e) => { scenariosP = null; throw e })
  return scenariosP
}
const scenarioBySlug = async (slug: string) => (await scenarios()).find((s) => s.slug === slug)

const summaryDto = (b: ScenarioBody): ScenarioSummary => ({
  slug: b.slug, kind: b.kind as ScenarioSummary['kind'], category: b.category, title: b.title, hindiTitle: b.hindiTitle, level: b.level as ScenarioSummary['level'],
  audience: b.audience, description: b.description, hindiDescription: b.hindiDescription,
})
const scenarioDto = (b: ScenarioBody): Scenario => ({
  ...summaryDto(b), learnerRole: b.learnerRole, goal: b.goal,
  usefulPhrases: b.usefulPhrases.map((p) => ({ en: p.en, hi: p.hi })), vocabulary: b.vocabulary.map((v) => ({ word: v.word, hi: v.hi })), evaluationFocus: b.evaluationFocus,
})
const missingScenario = (slug: string): Scenario => ({
  slug, kind: 'tutor', category: 'general', title: slug, hindiTitle: slug, level: 'A1', audience: 'all', description: '', hindiDescription: '',
  learnerRole: '', goal: '', usefulPhrases: [], vocabulary: [], evaluationFocus: [],
})

// ------------------------------------------------------------------ capabilities + speech
route('GET', '/api/speech/capabilities', async (c): Promise<SpeechCapabilities> => ({
  aiTutor: false, aiModel: null, grammarChecker: 'basic', serverRecognition: false, serverVoice: false,
  // Children never get the browser recogniser (it may send audio to the browser vendor's servers).
  browserRecognitionAllowed: !(await isChild(c.uid())),
}))

const MAX_AUDIO_BYTES = 16000 * 2 * 60 + 4096
/** Capabilities report serverRecognition=false, so the app never calls this; kept for parity with the API (503). */
route('POST', '/api/speech/transcribe', async (c) => {
  c.uid()
  const audio = c.form?.get('audio')
  if (!(audio instanceof Blob) || audio.size === 0 || audio.size > MAX_AUDIO_BYTES) fail(400, 'Recordings can be up to 60 seconds.')
  return fail(503, 'Speech recognition is not available in this version of the app. You can type instead.')
})
/** Capabilities report serverVoice=false, so the app uses the browser voice; kept for parity with the API (503). */
route('POST', '/api/speech/tts', async (c) => { c.uid(); return fail(503, 'Server voices are not set up. Your device’s voice is used instead.') })

const requiredText = (v: unknown, max: number, name: string, min = 1): string => {
  if (typeof v !== 'string' || !v.trim()) return fail(400, `${name} is required.`)
  if (v.length < min || v.length > max) return fail(400, `${name} must be at most ${max} characters.`)
  return v
}

route('POST', '/api/speech/grammar', async (c): Promise<GrammarCheck> => {
  c.uid()
  const text = requiredText(c.body?.text, 2000, 'Text')
  return checkGrammar(text, c.body?.fromSpeech === true)
})

// ------------------------------------------------------------------ speaking sessions
interface SessionRow extends Row { userId: string; scenarioSlug: string; kind: string; engine: string; startedAt: string; endedAt: string | null; lastActivityAt: string; learnerTurns: number; followUpIndex: number }
interface MessageRow extends Row { userId: string; sessionId: string; n: number; role: 'tutor' | 'learner'; text: string; inputMode: string | null; durationMs: number | null; createdAt: string; feedback: MessageFeedback | null }
interface AssessmentRow extends Row { userId: string; sessionId: string; source: 'measured' | 'ai'; metrics: SpeakingMetrics; feedback: null; createdAt: string }
const sessions = () => t<SessionRow>('speakingSessions')
const messages = () => t<MessageRow>('speakingMessages')
const assessments = () => t<AssessmentRow>('speakingAssessments')

export const MAX_LEARNER_TURNS = 60
const PRAISE = ['Nice answer!', 'Well said.', 'Good answer.', 'Great, thank you.', "That's clear."]
const normalise = (s: string) => words(s).join(' ')
const isoPlus = (ms: number) => new Date(Date.now() + ms).toISOString()

async function ownSession(userId: string, id: string) {
  const s = await sessions().get(id)
  return s && s.userId === userId ? s : undefined
}
const messagesOf = async (userId: string, sessionId: string) =>
  (await messages().where(userId, (m) => m.sessionId === sessionId)).sort((a, b) => a.n - b.n)
const messageDto = (m: MessageRow): SpeakingMessage => ({ id: m.n, role: m.role, text: m.text, inputMode: m.inputMode, createdAt: m.createdAt, feedback: m.feedback })

async function sessionDto(userId: string, id: string): Promise<SpeakingSession | null> {
  const s = await ownSession(userId, id)
  if (!s) return null
  const b = await scenarioBySlug(s.scenarioSlug)
  const a = await assessments().get(id)
  return {
    id: s.id, scenario: b ? scenarioDto(b) : missingScenario(s.scenarioSlug), engine: s.engine, startedAt: s.startedAt, endedAt: s.endedAt,
    messages: (await messagesOf(userId, id)).map(messageDto),
    assessment: a ? { source: a.source, metrics: a.metrics, ai: null, createdAt: a.createdAt } : null,
  }
}

route('GET', '/api/speaking/scenarios', async (c): Promise<ScenarioSummary[]> => {
  const child = await isChild(c.uid())
  // Ordered by kind (ordinal), then level, as the API's OrderBy(Kind).ThenBy(Level); ties keep file order.
  return (await scenarios())
    .filter((s) => !child || s.audience !== 'adults')
    .map((s, i) => [s, i] as const)
    .sort((a, b) => (a[0].kind < b[0].kind ? -1 : a[0].kind > b[0].kind ? 1 : 0) || levelIndex(a[0].level) - levelIndex(b[0].level) || a[1] - b[1])
    .map(([s]) => summaryDto(s))
})

route('GET', '/api/speaking/sessions', async (c) => {
  const userId = c.uid()
  const rows = (await sessions().byUser(userId)).sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, 100)
  const all = await scenarios()
  return rows.map((r) => ({
    id: r.id, scenarioSlug: r.scenarioSlug, title: all.find((s) => s.slug === r.scenarioSlug)?.title ?? r.scenarioSlug,
    kind: r.kind, engine: r.engine, startedAt: r.startedAt, endedAt: r.endedAt, learnerTurns: r.learnerTurns,
  }))
})

route('POST', '/api/speaking/sessions', async (c) => {
  const userId = c.uid()
  const slug = requiredText(c.body?.scenario, 64, 'Scenario')
  const b = await scenarioBySlug(slug)
  if (!b || ((await isChild(userId)) && b.audience === 'adults')) fail(404, 'This conversation is not available.')
  const now = new Date().toISOString()
  const s: SessionRow = { id: newId(), userId, scenarioSlug: slug, kind: b!.kind, engine: 'basic', startedAt: now, endedAt: null, lastActivityAt: now, learnerTurns: 0, followUpIndex: 0 }
  const add = (n: number, text: string, createdAt: string) =>
    messages().put({ id: `${s.id}:${n}`, userId, sessionId: s.id, n, role: 'tutor', text, inputMode: null, durationMs: null, createdAt, feedback: null })
  await add(1, b!.opening, now)
  if (b!.followUps.length > 0) {
    // The basic tutor asks its first question straight away so the learner always has something to answer.
    await add(2, b!.followUps[0], isoPlus(1))
    s.followUpIndex = 1
  }
  await sessions().put(s)
  return sessionDto(userId, s.id)
})

route('GET', '/api/speaking/sessions/:id', async (c) => (await sessionDto(c.uid(), c.params.id)) ?? fail(404, 'Not found.'))

/** One learner turn: feedback on what they said (built-in grammar rules), then the basic tutor's next line. */
route('POST', '/api/speaking/sessions/:id/reply', async (c) => {
  const userId = c.uid()
  const raw = requiredText(c.body?.text, 1000, 'Text')
  const inputMode = c.body?.inputMode ?? null
  if (inputMode !== null && inputMode !== 'voice' && inputMode !== 'text') fail(400, 'inputMode must be voice or text.')
  const durationMs = c.body?.durationMs ?? null
  if (durationMs !== null && !(typeof durationMs === 'number' && Number.isInteger(durationMs) && durationMs >= 0 && durationMs <= 120000)) fail(400, 'durationMs must be between 0 and 120000.')
  const s = (await ownSession(userId, c.params.id)) ?? fail(404, 'Not found.')
  if (s.endedAt) fail(409, 'This conversation has ended. Start a new one to keep practising.')
  if (s.learnerTurns >= MAX_LEARNER_TURNS) fail(409, `A conversation can have up to ${MAX_LEARNER_TURNS} replies. End this one to see your feedback.`)
  const b = (await scenarioBySlug(s.scenarioSlug)) ?? { ...missingScenario(s.scenarioSlug), aiRole: '', opening: '', followUps: [] as string[] } as ScenarioBody
  const text = raw.trim()
  const check = checkGrammar(text, inputMode === 'voice')
  const history = await messagesOf(userId, s.id)

  // ---- basic tutor turn (TutorService.BasicTurn)
  const hasIssues = check.issues.length > 0
  const corrected = hasIssues && normalise(check.corrected) !== normalise(text) ? check.corrected : null
  const explanation = hasIssues ? [...new Set(check.issues.map((i) => i.message))].slice(0, 3).join(' ') : null
  const hindiList = [...new Set(check.issues.filter((i) => i.messageHindi !== null).map((i) => i.messageHindi as string))].slice(0, 3)
  const hindi = hasIssues && hindiList.length > 0 ? hindiList.join(' ') : null
  // A vocabulary tip the learner hasn't used yet in this conversation.
  const said = [...history.filter((m) => m.role === 'learner').map((m) => m.text), text].join(' ').toLowerCase()
  const tip = b.vocabulary.find((v) => !said.includes(v.word.toLowerCase()))
  const wordCount = words(text).length
  const phrase = wordCount < 5 ? b.usefulPhrases[s.learnerTurns % Math.max(1, b.usefulPhrases.length)] : undefined
  const feedback: MessageFeedback = {
    corrected, explanation, explanationHindi: hindi, alternatives: phrase ? [phrase.en] : [],
    vocabulary: tip ? [{ word: tip.word, meaning: tip.hi }] : [], issues: check.issues, grammarSource: check.source,
  }
  const opener = corrected !== null ? `Good try! A better way to say it: “${corrected}”` : PRAISE[s.learnerTurns % PRAISE.length]
  let next: string
  if (s.followUpIndex < b.followUps.length) next = b.followUps[s.followUpIndex++]
  else next = 'That was the last question in this practice. You can keep talking, or tap “End and get feedback” to see how you did.'
  if (wordCount < 4 && s.followUpIndex <= b.followUps.length) next = `Try to answer in a full sentence. ${next}`

  const n = (history.at(-1)?.n ?? 0) + 1
  const learner: MessageRow = { id: `${s.id}:${n}`, userId, sessionId: s.id, n, role: 'learner', text, inputMode: inputMode ?? 'text', durationMs, createdAt: new Date().toISOString(), feedback }
  const tutor: MessageRow = { id: `${s.id}:${n + 1}`, userId, sessionId: s.id, n: n + 1, role: 'tutor', text: `${opener} ${next}`, inputMode: null, durationMs: null, createdAt: isoPlus(1), feedback: null }
  await messages().put(learner)
  await messages().put(tutor)
  s.learnerTurns++
  s.lastActivityAt = new Date().toISOString()
  await sessions().put(s)
  return { learner: messageDto(learner), tutor: messageDto(tutor), engine: s.engine, notice: null }
})

/** Indicators that can honestly be measured from the transcript (no invented scores). */
export function measure(msgs: MessageRow[]): SpeakingMetrics {
  const learner = msgs.filter((m) => m.role === 'learner')
  const all = learner.flatMap((m) => words(m.text))
  const issues = learner.flatMap((m) => m.feedback?.issues ?? [])
  const voiced = learner.filter((m) => m.inputMode === 'voice' && (m.durationMs ?? 0) > 1000)
  const wpm = voiced.length === 0 ? null
    : roundEven(voiced.reduce((a, m) => a + words(m.text).length, 0) / (voiced.reduce((a, m) => a + (m.durationMs as number), 0) / 60000))
  const groups = new Map<string, number>()
  for (const i of issues) groups.set(i.message, (groups.get(i.message) ?? 0) + 1)
  return {
    learnerTurns: learner.length, words: all.length, averageWordsPerTurn: learner.length === 0 ? 0 : roundEven(all.length / learner.length, 1),
    vocabularyVarietyPercent: all.length === 0 ? 0 : roundEven((100 * new Set(all).size) / all.length), grammarIssues: issues.length,
    issuesPer100Words: all.length === 0 ? 0 : roundEven((100 * issues.length) / all.length, 1),
    fillerWords: learner.reduce((a, m) => a + fillerCount(m.text), 0), wordsPerMinute: wpm,
    commonIssues: [...groups].map((g, i) => [g, i] as const).sort((a, b) => b[0][1] - a[0][1] || a[1] - b[1]).slice(0, 3).map(([g]) => g[0]),
  }
}

route('POST', '/api/speaking/sessions/:id/end', async (c) => {
  const userId = c.uid()
  const s = (await ownSession(userId, c.params.id)) ?? fail(404, 'Not found.')
  if (!s.endedAt) {
    s.endedAt = new Date().toISOString()
    const metrics = measure(await messagesOf(userId, s.id))
    await assessments().put({ id: s.id, userId, sessionId: s.id, source: 'measured', metrics, feedback: null, createdAt: new Date().toISOString() })
    await sessions().put(s)
    if (metrics.learnerTurns >= 3) await recordActivity(userId, 'speaking.session', s.scenarioSlug, xpFor('speaking.session'), undefined, s.id)
  }
  return sessionDto(userId, s.id)
})

async function deleteSessions(userId: string, id: string | null): Promise<boolean> {
  const rows = (await sessions().byUser(userId)).filter((s) => id === null || s.id === id)
  for (const s of rows) {
    for (const m of await messages().where(userId, (m) => m.sessionId === s.id)) await messages().del(m.id)
    await assessments().del(s.id)
    await sessions().del(s.id)
  }
  return rows.length > 0
}
/** Learners can delete any of their conversations, or all of them. */
route('DELETE', '/api/speaking/sessions/:id', async (c) => ((await deleteSessions(c.uid(), c.params.id)) ? NO_CONTENT : fail(404, 'Not found.')))
route('DELETE', '/api/speaking/sessions', async (c) => { await deleteSessions(c.uid(), null); return NO_CONTENT })

dashboardExtras.push(async (userId) => ({ speakingSessions: (await sessions().byUser(userId)).filter((s) => s.learnerTurns > 0).length }))

// ------------------------------------------------------------------ pronunciation
export const PRONUNCIATION_DAILY_XP_CAP = 20
const UNSURE_BELOW = 0.6
let setsP: Promise<PronunciationSet[]> | null = null
function pronunciationSets(): Promise<PronunciationSet[]> {
  setsP ??= loadFile(speakingFiles, 'pronunciation.json').then((d) => ((d?.sets ?? []) as Json[]).map((s) => ({
    slug: s.slug, title: s.title, hindiTitle: s.hindiTitle, level: s.level, focus: s.focus, tip: s.tip, tipHindi: s.tipHindi,
    items: ((s.items ?? []) as Json[]).map((i) => ({ text: i.text, ipa: i.ipa ?? null, hint: i.hint ?? null, hindiHint: i.hindiHint ?? null })),
  }))).catch((e) => { setsP = null; throw e })
  return setsP
}
interface AttemptRow extends Row { userId: string; expected: string; recognised: string; expectedWords: number; matchedWords: number; engine: string; createdAt: string; seq: number }
const attempts = () => t<AttemptRow>('pronunciation')
const pct = (m: number, e: number) => (e === 0 ? 0 : roundEven((100 * m) / e))

route('GET', '/api/pronunciation/sets', async (c) => { c.uid(); return pronunciationSets() })

route('POST', '/api/pronunciation/check', async (c) => {
  const userId = c.uid()
  const b = c.body ?? {}
  const expected = requiredText(b.expected, 300, 'Expected')
  const recognised = requiredText(b.recognised, 1000, 'Recognised')
  const engine = b.engine
  if (!['vosk', 'browser', 'typed'].includes(engine)) fail(400, 'Engine must be vosk, browser or typed.')
  const diff = compareWords(expected, recognised)
  // Only Vosk reports per-word confidence; nothing is guessed for other recognisers.
  const ws = Array.isArray(b.words) ? (b.words as Json[]) : []
  const unsure = engine === 'vosk' && ws.length > 0
    ? [...new Set(ws.filter((w) => typeof w?.conf === 'number' && w.conf < UNSURE_BELOW).map((w) => String(w.word)))].slice(0, 10) : []
  const grammar = diff.expectedWords >= 4 && recognised.trim().length > 0 ? checkGrammar(recognised, engine !== 'typed') : null

  const prev = await attempts().byUser(userId)
  await attempts().put({
    id: newId(), userId, expected: expected.slice(0, 300), recognised: recognised.slice(0, 1000), expectedWords: diff.expectedWords,
    matchedWords: diff.matched, engine, createdAt: new Date().toISOString(), seq: prev.reduce((m, a) => Math.max(m, a.seq ?? 0), 0) + 1,
  })
  const day = today()
  const xpToday = (await activityOf(userId)).filter((a) => a.activityType === 'pronunciation.practice' && a.localDate === day).length
  if (engine !== 'typed' && xpToday < PRONUNCIATION_DAILY_XP_CAP)
    await recordActivity(userId, 'pronunciation.practice', expected.slice(0, 100), xpFor('pronunciation.practice'))

  const note = engine === 'vosk' ? 'Compared word by word with what the speech recogniser heard. Words it was unsure about are listed — practise those sounds.'
    : engine === 'browser' ? "Compared word by word with what your browser's recogniser heard. It does not report how sure it was, so there is no sound-level feedback."
      : 'Typed answer — this checks the words only, not your pronunciation.'
  return { tokens: diff.tokens, expectedWords: diff.expectedWords, matchedWords: diff.matched, accuracyPercent: pct(diff.matched, diff.expectedWords), unsureWords: unsure, grammar, note }
})

route('GET', '/api/pronunciation/history', async (c) =>
  (await attempts().byUser(c.uid())).sort((a, b) => (b.seq ?? 0) - (a.seq ?? 0) || b.createdAt.localeCompare(a.createdAt)).slice(0, 50)
    .map((a) => ({ expected: a.expected, recognised: a.recognised, accuracyPercent: pct(a.matchedWords, a.expectedWords), engine: a.engine, createdAt: a.createdAt })))

// ------------------------------------------------------------------ listening
export interface ListeningItem {
  slug: string; title: string; category: string; level: string; hindiSummary?: string | null
  lines: { speaker: string; text: string }[]; questions: Json[]
}
let listeningP: Promise<ListeningItem[]> | null = null
/** Raw listening exercises from learning-content/listening/*.json (cached). */
export function getListeningExercises(): Promise<ListeningItem[]> {
  listeningP ??= (async () => {
    const out: ListeningItem[] = []
    for (const k of Object.keys(listeningFiles).sort()) {
      const d = (await listeningFiles[k]()) as Json
      for (const x of (d?.exercises ?? []) as ListeningItem[]) if (!out.some((o) => o.slug === x.slug)) out.push(x)
    }
    return out
  })().catch((e) => { listeningP = null; throw e })
  return listeningP
}

const difficultyFor = (level: string) => (levelIndex(level) <= levelIndex('A2') ? 'Easy' : levelIndex(level) <= levelIndex('B1') ? 'Medium' : 'Hard')
const pascal = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s)
const answerText = (a: unknown) => (a === undefined || a === null ? '' : typeof a === 'boolean' ? String(a) : typeof a === 'string' ? a : typeof a === 'number' ? String(a) : JSON.stringify(a))
const opt = (s: unknown) => (typeof s === 'string' && s.trim() ? s.trim() : null)

/** QuestionBank.Apply + ToDto for a listening question. */
function listeningQuestion(q: Json, level: string): Question {
  return {
    key: q.key, type: pascal(String(q.type)) as Question['type'], topic: q.topic ?? 'listening', level: level as Question['level'],
    difficulty: (q.difficulty ? pascal(String(q.difficulty)) : difficultyFor(level)) as Question['difficulty'],
    prompt: String(q.prompt ?? '').trim(), promptHindi: opt(q.promptHindi),
    options: Array.isArray(q.options) ? q.options.map((o: string) => o.trim()) : [], answer: answerText(q.answer).trim(),
    accept: Array.isArray(q.accept) && q.accept.length > 0 ? q.accept : [], pairs: q.pairs ?? [], segments: q.segments ?? [],
    mistake: q.mistake ?? null, checklist: q.checklist ?? [], minWords: q.minWords ?? null, autoGrade: q.autoGrade === true,
    explanation: q.explanation ?? null, explanationHindi: q.explanationHindi ?? null, passage: null,
  }
}

/** ListeningExerciseDto: questions ordered by key, quizKey "listening/<slug>". */
export function listeningDto(x: ListeningItem): ListeningExercise {
  return {
    slug: x.slug, title: x.title, category: x.category, level: x.level as ListeningExercise['level'], hindiSummary: x.hindiSummary ?? null,
    lines: (x.lines ?? []).map((l) => ({ speaker: l.speaker, text: l.text })),
    questions: (x.questions ?? []).map((q) => listeningQuestion(q, x.level)).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)),
    quizKey: `listening/${x.slug}`,
  }
}

route('GET', '/api/listening', async (c): Promise<ListeningSummary[]> => {
  c.uid()
  return [...(await getListeningExercises())]
    .sort((a, b) => levelIndex(a.level) - levelIndex(b.level) || (a.title < b.title ? -1 : a.title > b.title ? 1 : 0))
    .map((x) => ({ slug: x.slug, title: x.title, category: x.category, level: x.level as ListeningSummary['level'], questions: (x.questions ?? []).length }))
})
route('GET', '/api/listening/:slug', async (c) => {
  c.uid()
  const x = (await getListeningExercises()).find((e) => e.slug === c.params.slug)
  return x ? listeningDto(x) : fail(404, 'Not found.')
})
