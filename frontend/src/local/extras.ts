/**
 * Practice features added with the learning journey (GitHub version):
 * mistake history, private English diary, English Thinking Mode, Picture Description, interactive stories, daily writing
 * challenge, five words of the day, personal learning coach, skill scorecard, family competition, learning calendar
 * and parent controls. Everything is computed from the learner's own saved activity — nothing is invented.
 *
 * Table row shapes owned here:
 *   mistakes   { id, userId, source, key, prompt, given, correct, explanation, options, answer, count, firstAt, lastAt, correctedAt }
 *   diary      { id: userId:date, userId, date, text, words, issues: [{ original, replacement, message, messageHindi }], createdAt, updatedAt }
 *   extrasLog  { id, userId, kind ('thinking'|'picture'|'story'), refId, text, words, issues, score, max, ending, at }
 */
import { activityOf, addDays, dashboard, effectiveStreak, isLinkedParent, newId, nowIso, profileOf, recordActivity, streakOf, today, users, XP, type ProfileRow } from './core'
import { fail, NO_CONTENT, route } from './http'
import { t, type Row } from './store'
import { checkGrammar } from './speaking-grammar'
import { journeyOverview } from './journey'
import { getBank } from './practice'
import { wordsOfTheDay } from './content'
import { report } from './phase67'
import type { GrammarIssue } from '../services/types'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any
type Loader = () => Promise<unknown>
const files = import.meta.glob('../../../learning-content/extras/*.json', { import: 'default' }) as Record<string, Loader>
const cache = new Map<string, Promise<Json>>()
const extra = (name: string): Promise<Json> => {
  if (!cache.has(name)) {
    const k = Object.keys(files).find((f) => f.endsWith(`/${name}.json`))
    cache.set(name, k ? files[k]() : Promise.resolve({}))
  }
  return cache.get(name)!
}

XP['diary.write'] = () => 5
XP['thinking.practice'] = () => 3
XP['picture.practice'] = () => 3
XP['story.read'] = () => 5

const wordCount = (s: string) => (s.match(/[A-Za-z0-9']+/g) ?? []).length
const sentenceCount = (s: string) => Math.max(1, s.split(/[.!?]+/).filter((x) => x.trim().length > 0).length)
const LEVEL_OF: Record<string, 'beginner' | 'intermediate' | 'advanced'> = { PreA1: 'beginner', A1: 'beginner', A2: 'intermediate', B1: 'intermediate', B2: 'advanced', C1: 'advanced', C2: 'advanced' }
const dayNo = (day: string) => Math.round(Date.parse(day + 'T00:00:00Z') / 86400000)
const text = (v: unknown, max: number, what: string) => {
  if (typeof v !== 'string' || !v.trim()) fail(400, `${what} is required.`)
  const s = (v as string).trim()
  if (s.length > max) fail(400, `${what} is too long (at most ${max} characters).`)
  return s
}

// =====================================================================================================
// Mistake history
// =====================================================================================================
interface MistakeRow extends Row {
  userId: string; source: string; key: string; prompt: string; given: string | null; correct: string; explanation: string | null
  options: string[] | null; answer: number | null; count: number; firstAt: string; lastAt: string; correctedAt: string | null
}
const mistakes = () => t<MistakeRow>('mistakes')
const SOURCES = ['journey', 'game', 'writing', 'diary', 'thinking', 'picture', 'vocabulary', 'listening', 'conversation']

export async function saveMistake(userId: string, m: { source: string; key: string; prompt: string; given?: string | null; correct: string; explanation?: string | null; options?: string[] | null; answer?: number | null }) {
  const id = `${userId}:${m.key}`
  const old = await mistakes().get(id)
  const at = nowIso()
  await mistakes().put({
    id, userId, source: m.source, key: m.key, prompt: m.prompt.slice(0, 400), given: m.given?.slice(0, 400) ?? null, correct: m.correct.slice(0, 400),
    explanation: m.explanation?.slice(0, 500) ?? null, options: m.options ?? old?.options ?? null, answer: m.answer ?? old?.answer ?? null,
    count: (old?.count ?? 0) + 1, firstAt: old?.firstAt ?? at, lastAt: at, correctedAt: null,
  })
}

/** Grammar issues found in the learner's own writing become mistakes (one per rule + phrase). */
async function saveGrammarMistakes(userId: string, source: string, input: string, issues: GrammarIssue[]) {
  for (const i of issues.slice(0, 10)) {
    const original = input.slice(i.offset, i.offset + i.length)
    if (!original || !i.replacements[0]) continue
    await saveMistake(userId, { source, key: `grammar:${i.ruleId}:${original.toLowerCase()}`, prompt: original, given: original, correct: i.replacements[0], explanation: i.message })
  }
}

interface MistakeItem { id: string; source: string; prompt: string; given: string | null; correct: string; explanation: string | null; count: number; lastAt: string; corrected: boolean; practice: { options: string[]; answer: number } | null; link: string | null }

async function mistakeItems(userId: string): Promise<MistakeItem[]> {
  const out: MistakeItem[] = []
  for (const m of await mistakes().byUser(userId))
    out.push({ id: m.id, source: m.source, prompt: m.prompt, given: m.given, correct: m.correct, explanation: m.explanation, count: m.count, lastAt: m.lastAt, corrected: !!m.correctedAt,
      practice: m.options && m.answer !== null ? { options: m.options, answer: m.answer } : null, link: null })

  // Quiz and daily-practice answers (auto-graded only). Corrected = answered right later.
  const responses = (await t('quizResponses').byUser(userId)).filter((r: Json) => !r.selfAssessed).sort((a: Json, b: Json) => String(a.answeredAt).localeCompare(String(b.answeredAt)))
  const byKey = new Map<string, Json[]>()
  for (const r of responses) byKey.set(String(r.questionKey), [...(byKey.get(String(r.questionKey)) ?? []), r])
  // The question bank is large: only load it when there is a wrong quiz answer to look up.
  const anyWrong = [...byKey.values()].some((rs) => rs.some((r) => !r.isCorrect))
  const bank = new Map(anyWrong ? (await getBank()).map((q) => [q.key, q] as const) : [])
  for (const [key, rs] of byKey) {
    const wrong = rs.filter((r) => !r.isCorrect)
    if (!wrong.length) continue
    const q = bank.get(key)
    if (!q) continue
    const lastWrong = wrong[wrong.length - 1]
    const opts = q.options.length >= 2 ? q.options : null
    out.push({ id: `quiz:${key}`, source: q.topic === 'listening' ? 'listening' : q.topic.startsWith('grammar') ? 'grammar' : q.topic === 'vocabulary' ? 'vocabulary' : 'quiz',
      prompt: q.prompt, given: lastWrong.response ?? null, correct: q.answer, explanation: q.explanation, count: wrong.length, lastAt: String(lastWrong.answeredAt),
      corrected: rs.some((r) => r.isCorrect && String(r.answeredAt) > String(lastWrong.answeredAt)),
      practice: opts && opts.includes(q.answer) ? { options: opts, answer: opts.indexOf(q.answer) } : null, link: '/revision' })
  }

  // Journey session tests. Corrected = a later attempt of that session got the question right.
  const attempts = (await t('journeyAttempts').byUser(userId)).sort((a: Json, b: Json) => (a.ord ?? 0) - (b.ord ?? 0) || String(a.at).localeCompare(String(b.at)))
  const seen = new Map<string, MistakeItem>()
  const lastIdx = new Map<string, number>()
  for (const [idx, a] of (attempts as Json[]).entries()) {
    for (const w of a.wrong ?? []) {
      const k = `journey:${a.sessionId}:${w.id}`
      const prev = seen.get(k)
      lastIdx.set(k, idx)
      seen.set(k, { id: k, source: 'journey', prompt: w.question, given: w.picked, correct: w.answer, explanation: null, count: (prev?.count ?? 0) + 1, lastAt: a.at, corrected: false, practice: null, link: `/journey/session/${a.sessionId}` })
    }
    for (const [k, item] of seen) if (k.startsWith(`journey:${a.sessionId}:`) && (lastIdx.get(k) ?? idx) < idx && !(a.wrong ?? []).some((w: Json) => k.endsWith(`:${w.id}`))) item.corrected = true
  }
  out.push(...seen.values())

  // Conversation partner: the corrections the tutor gave on the learner's own messages.
  for (const m of (await t('speakingMessages').byUser(userId)) as Json[]) {
    if (m.role !== 'learner' || !m.feedback?.corrected || m.feedback.corrected === m.text) continue
    out.push({ id: `talk:${m.id}`, source: 'conversation', prompt: m.text, given: m.text, correct: m.feedback.corrected, explanation: m.feedback.explanation ?? null,
      count: 1, lastAt: m.createdAt, corrected: false, practice: null, link: `/speak/session/${m.sessionId}` })
  }
  return out.sort((a, b) => b.lastAt.localeCompare(a.lastAt))
}

route('GET', '/api/mistakes', async (c) => {
  const items = await mistakeItems(c.uid())
  const bySource: Record<string, number> = {}
  for (const i of items) bySource[i.source] = (bySource[i.source] ?? 0) + 1
  return { items: items.slice(0, 500), summary: { total: items.length, open: items.filter((i) => !i.corrected).length, repeated: items.filter((i) => i.count > 1).length, corrected: items.filter((i) => i.corrected).length, bySource } }
})
route('POST', '/api/mistakes', async (c) => {
  const userId = c.uid()
  const b = c.body ?? {}
  if (!SOURCES.includes(b.source)) fail(400, 'Unknown mistake source.')
  const key = text(b.key, 200, 'Key')
  const options = Array.isArray(b.options) && b.options.length >= 2 && b.options.length <= 6 && b.options.every((o: unknown) => typeof o === 'string') ? (b.options as string[]).map((o) => o.slice(0, 200)) : null
  const answer = options && Number.isInteger(b.answer) && b.answer >= 0 && b.answer < options.length ? (b.answer as number) : null
  await saveMistake(userId, { source: b.source, key: `${b.source}:${key}`, prompt: text(b.prompt, 400, 'Prompt'), given: typeof b.given === 'string' ? b.given : null,
    correct: text(b.correct, 400, 'Correct answer'), explanation: typeof b.explanation === 'string' ? b.explanation : null, options, answer })
  return NO_CONTENT
})
route('POST', '/api/mistakes/:id/review', async (c) => {
  const userId = c.uid()
  const m = await mistakes().get(c.params.id)
  if (!m || m.userId !== userId) fail(404, 'Not found.')
  if (c.body?.correct === true) { m!.correctedAt = nowIso(); await mistakes().put(m!) }
  else if (c.body?.correct === false) { m!.count += 1; m!.lastAt = nowIso(); m!.correctedAt = null; await mistakes().put(m!) }
  else fail(400, 'Say whether the answer was correct.')
  return NO_CONTENT
})
route('DELETE', '/api/mistakes/:id', async (c) => {
  const userId = c.uid()
  const m = await mistakes().get(c.params.id)
  if (!m || m.userId !== userId) fail(404, 'Not found.')
  await mistakes().del(m!.id)
  return NO_CONTENT
})

// =====================================================================================================
// English diary (private: only the writer can read it — no admin or parent route exposes it)
// =====================================================================================================
interface DiaryRow extends Row { userId: string; date: string; text: string; words: number; issues: { original: string; replacement: string; message: string; messageHindi: string | null }[]; createdAt: string; updatedAt: string }
const diary = () => t<DiaryRow>('diary')
const DATE = /^\d{4}-\d{2}-\d{2}$/

route('GET', '/api/diary', async (c) => (await diary().byUser(c.uid())).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 400))
route('PUT', '/api/diary/:date', async (c) => {
  const userId = c.uid()
  const date = c.params.date
  if (!DATE.test(date) || date > today()) fail(400, 'Choose today or an earlier day.')
  const body = text(c.body?.text, 6000, 'Your entry')
  const g = checkGrammar(body, false)
  const old = await diary().get(`${userId}:${date}`)
  const row: DiaryRow = { id: `${userId}:${date}`, userId, date, text: body, words: wordCount(body),
    issues: g.issues.map((i) => ({ original: body.slice(i.offset, i.offset + i.length), replacement: i.replacements[0] ?? '', message: i.message, messageHindi: i.messageHindi })),
    createdAt: old?.createdAt ?? nowIso(), updatedAt: nowIso() }
  await diary().put(row)
  if (!old) await recordActivity(userId, 'diary.write', date, XP['diary.write']())
  await saveGrammarMistakes(userId, 'diary', body, g.issues)
  return { entry: row, grammar: g }
})
route('DELETE', '/api/diary/:date', async (c) => { await diary().del(`${c.uid()}:${c.params.date}`); return NO_CONTENT })
route('GET', '/api/diary-report', async (c) => {
  const userId = c.uid()
  const to = today(), from = addDays(to, -6)
  const rows = (await diary().byUser(userId)).filter((r) => r.date >= from && r.date <= to)
  const prev = (await diary().byUser(userId)).filter((r) => r.date >= addDays(from, -7) && r.date < from)
  const words = rows.reduce((s, r) => s + r.words, 0)
  const issues = rows.reduce((s, r) => s + r.issues.length, 0)
  const common = new Map<string, number>()
  for (const r of rows) for (const i of r.issues) common.set(i.message, (common.get(i.message) ?? 0) + 1)
  const per100 = (w: number, n: number) => (w ? Math.round((1000 * n) / w) / 10 : null)
  return { from, to, entries: rows.length, words, issues, issuesPer100Words: per100(words, issues),
    previous: { entries: prev.length, words: prev.reduce((s, r) => s + r.words, 0), issuesPer100Words: per100(prev.reduce((s, r) => s + r.words, 0), prev.reduce((s, r) => s + r.issues.length, 0)) },
    commonIssues: [...common].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([message, count]) => ({ message, count })) }
})

// =====================================================================================================
// Thinking Mode, Picture Description, stories, daily writing, words of the day
// =====================================================================================================
const log = () => t('extrasLog')

route('GET', '/api/extras/thinking', async (c) => { c.uid(); return (await extra('thinking')).situations ?? [] })
route('GET', '/api/extras/pictures', async (c) => { c.uid(); return (await extra('pictures')).pictures ?? [] })

const stem = (w: string) => w.toLowerCase().replace(/(ing|ed|es|s)$/, '')
route('POST', '/api/extras/check', async (c) => {
  const userId = c.uid()
  const kind = c.body?.kind
  if (kind !== 'thinking' && kind !== 'picture') fail(400, 'Kind must be thinking or picture.')
  const refId = text(c.body?.refId, 40, 'Item')
  const body = text(c.body?.text, 3000, 'Your answer')
  const spoken = c.body?.spoken === true
  const g = checkGrammar(body, spoken)
  let keywordsUsed: string[] = [], keywordsMissed: string[] = []
  if (kind === 'picture') {
    const pic = ((await extra('pictures')).pictures ?? []).find((p: Json) => p.id === refId) ?? fail(404, 'No such picture.')
    const mine = new Set((body.toLowerCase().match(/[a-z']+/g) ?? []).map(stem))
    for (const k of pic.keywords as string[]) (k.split(/\s+/).every((w) => mine.has(stem(w))) ? keywordsUsed : keywordsMissed).push(k)
  }
  const words = wordCount(body)
  await log().put({ id: newId(), userId, kind, refId, text: body, words, issues: g.issues.length, score: kind === 'picture' ? keywordsUsed.length : null, max: kind === 'picture' ? keywordsUsed.length + keywordsMissed.length : null, ending: null, at: nowIso() })
  const day = today()
  const doneToday = (await activityOf(userId)).filter((a) => a.activityType === `${kind}.practice` && a.localDate === day).length
  if (doneToday < 5) await recordActivity(userId, `${kind}.practice`, refId, XP[`${kind}.practice`]())
  await saveGrammarMistakes(userId, kind, spoken ? g.corrected : body, spoken ? [] : g.issues)
  return { grammar: g, words, sentences: sentenceCount(body), keywordsUsed, keywordsMissed }
})

route('GET', '/api/stories', async (c) => {
  const userId = c.uid()
  const logs = (await log().byUser(userId)).filter((l: Json) => l.kind === 'story')
  return ((await extra('stories')).stories ?? []).map((s: Json) => {
    const mine = logs.filter((l: Json) => l.refId === s.slug)
    const endings = Object.values(s.nodes as Record<string, Json>).filter((n) => n.end).length
    return { slug: s.slug, level: s.level, genre: s.genre, title: s.title, hindiTitle: s.hindiTitle, emoji: s.emoji, endings,
      endingsFound: new Set(mine.map((l: Json) => l.ending)).size, bestScore: mine.reduce((m: number | null, l: Json) => (l.max ? Math.max(m ?? 0, Math.round((100 * l.score) / l.max)) : m), null), reads: mine.length }
  })
})
route('GET', '/api/stories/:slug', async (c) => { c.uid(); return ((await extra('stories')).stories ?? []).find((s: Json) => s.slug === c.params.slug) ?? fail(404, 'No such story.') })
route('POST', '/api/stories/:slug/finish', async (c) => {
  const userId = c.uid()
  const s = ((await extra('stories')).stories ?? []).find((x: Json) => x.slug === c.params.slug) ?? fail(404, 'No such story.')
  const ending = String(c.body?.ending ?? '')
  if (!s.nodes[ending]?.end) fail(400, 'That is not an ending of this story.')
  const answers: unknown[] = Array.isArray(c.body?.answers) ? c.body.answers : []
  const score = (s.questions as Json[]).filter((q, i) => answers[i] === q.answer).length
  const before = (await log().byUser(userId)).some((l: Json) => l.kind === 'story' && l.refId === s.slug && l.ending === ending)
  await log().put({ id: newId(), userId, kind: 'story', refId: s.slug, text: null, words: null, issues: null, score, max: s.questions.length, ending, at: nowIso() })
  if (!before) await recordActivity(userId, 'story.read', s.slug, XP['story.read']())
  return { score, max: s.questions.length }
})

route('GET', '/api/writing/daily', async (c) => {
  const userId = c.uid()
  const p = await profileOf(userId)
  const all: Json[] = (await extra('writing')).prompts ?? []
  if (!all.length) fail(404, 'No writing prompts yet.')
  const level = LEVEL_OF[p.currentLevel] ?? 'beginner'
  const fit = all.filter((x) => x.level === level)
  const list = fit.length ? fit : all
  const day = today()
  const prompt = list[dayNo(day) % list.length]
  const mine = (await t('writing').byUser(userId)).filter((w: Json) => String(w.taskKey ?? '').startsWith('daily/')).sort((a: Json, b: Json) => String(b.createdAt).localeCompare(String(a.createdAt)))
  const words = mine.reduce((s: number, w: Json) => s + (w.words ?? 0), 0)
  const issues = mine.reduce((s: number, w: Json) => s + (w.grammarIssues ?? 0), 0)
  return { date: day, prompt, doneToday: mine.some((w: Json) => String(w.createdAt).slice(0, 10) === day || w.taskKey === `daily/${prompt.id}`),
    history: mine.slice(0, 30).map((w: Json) => ({ id: w.id, taskKey: w.taskKey, category: w.category, words: w.words, grammarIssues: w.grammarIssues, createdAt: w.createdAt, text: w.text })),
    stats: { pieces: mine.length, words, issuesPer100Words: words ? Math.round((1000 * issues) / words) / 10 : null } }
})
route('GET', '/api/writing/prompts', async (c) => { c.uid(); return (await extra('writing')).prompts ?? [] })

route('GET', '/api/dictionary/words-of-the-day', async (c) => wordsOfTheDay(c.uid(), 5))

// =====================================================================================================
// Scorecard (only from real answers and assessments)
// =====================================================================================================
const SKILLS = ['vocabulary', 'grammar', 'speaking', 'listening', 'writing', 'reading'] as const
type Skill = (typeof SKILLS)[number]
const LEVELS = ['PreA1', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2']

async function skillSamples(userId: string, from: string, to: string): Promise<Record<Skill, { ok: number; n: number }>> {
  const inRange = (iso: string) => iso.slice(0, 10) >= from && iso.slice(0, 10) <= to
  const s = Object.fromEntries(SKILLS.map((k) => [k, { ok: 0, n: 0 }])) as Record<Skill, { ok: number; n: number }>
  for (const r of (await t('quizResponses').byUser(userId)) as Json[]) {
    if (r.selfAssessed || !inRange(String(r.answeredAt))) continue
    const topic = String(r.topicKey)
    const k: Skill | null = topic === 'vocabulary' ? 'vocabulary' : topic.startsWith('grammar') || topic === 'sentence-formation' || topic === 'translation' ? 'grammar'
      : topic === 'listening' ? 'listening' : topic === 'reading' ? 'reading' : null
    if (k) { s[k].n++; if (r.isCorrect) s[k].ok++ }
  }
  // Journey tests: grammar levels (2, 4, 5, 8) count as grammar, level 1 / 6 as vocabulary, 7 as listening.
  for (const a of (await t('journeyAttempts').byUser(userId)) as Json[]) {
    if (!inRange(String(a.at))) continue
    const n = Number(String(a.sessionId).slice(1))
    const k: Skill = n <= 10 || (n >= 66 && n <= 80) ? 'vocabulary' : n >= 81 && n <= 90 ? 'listening' : 'grammar'
    s[k].n += a.max; s[k].ok += a.score
  }
  for (const p of (await t('pronunciation').byUser(userId)) as Json[]) {
    if (!inRange(String(p.createdAt)) || p.engine === 'typed') continue
    s.speaking.n += p.expectedWords; s.speaking.ok += p.matchedWords
  }
  // Writing: share of sentences the checker found nothing wrong with (writing, diary, thinking, picture).
  const pieces: { text: string; issues: number; at: string }[] = [
    ...((await t('writing').byUser(userId)) as Json[]).map((w) => ({ text: String(w.text ?? ''), issues: Number(w.grammarIssues ?? 0), at: String(w.createdAt) })),
    ...((await diary().byUser(userId)).map((d) => ({ text: d.text, issues: d.issues.length, at: d.updatedAt }))),
    ...((await log().byUser(userId)) as Json[]).filter((l) => l.kind !== 'story' && typeof l.text === 'string').map((l) => ({ text: l.text, issues: Number(l.issues ?? 0), at: String(l.at) })),
  ]
  for (const p of pieces) { if (!inRange(p.at)) continue; const n = sentenceCount(p.text); s.writing.n += n; s.writing.ok += Math.max(0, n - p.issues) }
  return s
}

route('GET', '/api/scorecard', async (c) => {
  const userId = c.uid()
  const day = today()
  const cur = await skillSamples(userId, addDays(day, -29), day)
  const prev = await skillSamples(userId, addDays(day, -59), addDays(day, -30))
  const pct = (x: { ok: number; n: number }, min: number) => (x.n >= min ? Math.round((100 * x.ok) / x.n) : null)
  const assessments = ((await t('assessments').byUser(userId)) as Json[]).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
  const fluency = assessments.find((a) => a.assessmentType === 'fluency')
  const placement = assessments.find((a) => a.assessmentType === 'placement')
  // A skill's CEFR estimate comes only from the latest fluency check: ≥75 % at the level tested = that level,
  // 50–74 % = one level below, under 50 % = two below. No fluency check → no skill level.
  const cefrFor = (skill: string): string | null => {
    const sc = fluency?.breakdown?.skills?.find((x: Json) => x.skill === skill)?.score
    if (sc == null) return null
    const i = LEVELS.indexOf(fluency.breakdown.assessedAt)
    return LEVELS[Math.max(0, i - (sc >= 75 ? 0 : sc >= 50 ? 1 : 2))]
  }
  const p = await profileOf(userId)
  const week = await report(userId, 'week')
  const month = await report(userId, 'month')
  return {
    overall: fluency ? { level: fluency.breakdown.estimated, source: 'fluency', at: fluency.createdAt }
      : placement ? { level: placement.recommendedLevel, source: 'placement', at: placement.createdAt } : { level: p.currentLevel, source: 'profile', at: null },
    skills: SKILLS.map((k) => ({ skill: k, percent: pct(cur[k], k === 'writing' ? 3 : 5), samples: cur[k].n, previousPercent: pct(prev[k], k === 'writing' ? 3 : 5), cefr: cefrFor(k) })),
    week: { xp: week.xp, previousXp: week.previousXp, accuracy: week.accuracyPercent, previousAccuracy: week.previousAccuracyPercent, activeDays: week.activeDays },
    month: { xp: month.xp, previousXp: month.previousXp, accuracy: month.accuracyPercent, previousAccuracy: month.previousAccuracyPercent, activeDays: month.activeDays },
    fluencyTakenAt: fluency?.createdAt ?? null,
  }
})

// =====================================================================================================
// Personal learning coach (a plan built from the learner's own data)
// =====================================================================================================
route('GET', '/api/coach', async (c) => {
  const userId = c.uid()
  const day = today()
  const d: Json = await dashboard(userId)
  const j = await journeyOverview(userId)
  const acts = await activityOf(userId)
  const lastOf = (types: string[]) => acts.filter((a) => types.includes(a.activityType)).map((a) => a.localDate).sort().at(-1) ?? null
  const daysSince = (date: string | null) => (date ? dayNo(day) - dayNo(date) : null)
  const items: { kind: string; title: string; reason: string; link: string; minutes: number }[] = []
  if (j.current) items.push({ kind: 'journey', title: `Session ${j.current.number}: ${j.current.title}`, reason: j.completed === 0 ? 'Start of your learning journey.' : `Next step on your journey (${j.completed} sessions done).`, link: `/journey/session/${j.current.id}`, minutes: j.current.minutes ?? 15 })
  if (d.revisionDue > 0) items.push({ kind: 'revision', title: `Revise ${d.revisionDue} item${d.revisionDue === 1 ? '' : 's'}`, reason: 'They are due today — reviewing on time is what makes them stick.', link: '/revision', minutes: Math.min(15, 2 + d.revisionDue) })
  if (d.dailyPracticeTotal > 0 && d.dailyPracticeDone < d.dailyPracticeTotal) items.push({ kind: 'daily', title: 'Finish today\'s practice', reason: `${d.dailyPracticeDone} of ${d.dailyPracticeTotal} sections done.`, link: '/daily', minutes: 10 })
  const open = (await mistakeItems(userId)).filter((m) => !m.corrected)
  if (open.length >= 3) items.push({ kind: 'mistakes', title: `Practise ${Math.min(open.length, 10)} of your mistakes`, reason: `${open.length} mistakes are not corrected yet.`, link: '/mistakes', minutes: 8 })
  for (const w of (d.weakTopics ?? []).slice(0, 2)) items.push({ kind: 'weak', title: `Practise: ${String(w.topicKey).replace(/^.*\//, '').replace(/-/g, ' ')}`, reason: `Your average there is ${w.averagePercent}% over ${w.attempts} answers.`, link: '/quiz', minutes: 10 })
  const speak = daysSince(lastOf(['speaking.session', 'pronunciation.practice']))
  if (speak === null || speak >= 3) items.push({ kind: 'speaking', title: 'Speaking practice: shadow 5 sentences', reason: speak === null ? 'You have not practised speaking yet.' : `Last speaking practice ${speak} days ago.`, link: '/skills-lab', minutes: 10 })
  const writeDays = daysSince(lastOf(['diary.write', 'thinking.practice', 'picture.practice']))
  if (writeDays === null || writeDays >= 3) items.push({ kind: 'writing', title: 'Write today: diary or daily writing', reason: writeDays === null ? 'You have not written anything yet.' : `Last writing ${writeDays} days ago.`, link: '/writing-challenge', minutes: 10 })
  const vocab = (await t('revision').byUser(userId)).filter((r: Json) => r.itemType === 'word' && r.dueDate <= day).length
  if (vocab > 0 && d.revisionDue === 0) items.push({ kind: 'vocabulary', title: `Review ${vocab} saved word${vocab === 1 ? '' : 's'}`, reason: 'Saved words come back on a 1-3-7-15-day schedule.', link: '/revision', minutes: 5 })
  if (items.length < 3) items.push({ kind: 'words', title: 'Learn today\'s 5 words', reason: 'Five new words a day add up to over 1,800 a year.', link: '/words-today', minutes: 5 })
  const last7 = acts.filter((a) => a.localDate >= addDays(day, -6))
  return {
    date: day, hasData: acts.length > 0, plan: items.slice(0, 6), totalMinutes: items.slice(0, 6).reduce((s, x) => s + x.minutes, 0),
    week: { xp: last7.reduce((s, a) => s + a.xpEarned, 0), activeDays: new Set(last7.map((a) => a.localDate)).size },
    streak: d.currentStreak, todayXp: d.todayXp, dailyGoalXp: d.dailyGoalXp,
  }
})

// =====================================================================================================
// Learning calendar
// =====================================================================================================
route('GET', '/api/calendar', async (c) => {
  const userId = c.uid()
  const month = /^\d{4}-\d{2}$/.test(c.query.get('month') ?? '') ? c.query.get('month')! : today().slice(0, 7)
  const day = today()
  const acts = await activityOf(userId)
  const first = acts.map((a) => a.localDate).sort()[0] ?? null
  const attempts = (await t('journeyAttempts').byUser(userId)) as Json[]
  const revision = (await t('revision').byUser(userId)) as Json[]
  const [y, m] = month.split('-').map(Number)
  const len = new Date(y, m, 0).getDate()
  const days = Array.from({ length: len }, (_, i) => {
    const date = `${month}-${String(i + 1).padStart(2, '0')}`
    const mine = acts.filter((a) => a.localDate === date)
    return {
      date, xp: mine.reduce((s, a) => s + a.xpEarned, 0), activities: mine.length,
      types: [...new Set(mine.map((a) => a.activityType.split('.')[0]))],
      sessionsPassed: attempts.filter((a) => a.passed && String(a.at).slice(0, 10) === date).length,
      missed: !!first && date >= first && date < day && mine.length === 0,
      revisionDue: date < day ? 0 : revision.filter((r) => (date === day ? r.dueDate <= date : r.dueDate === date)).length,
    }
  })
  const s = await streakOf(userId)
  return { month, today: day, days, streak: effectiveStreak(s, day), longest: s.longest, firstActive: first }
})

// =====================================================================================================
// Family competition (only learners who opted in to the leaderboard; children are never listed)
// =====================================================================================================
route('GET', '/api/family', async (c) => {
  const userId = c.uid()
  const period = c.query.get('period') === 'month' ? 'month' : 'week'
  const day = today()
  const [yy, mm, dd] = day.split('-').map(Number)
  const from = period === 'month' ? day.slice(0, 8) + '01' : addDays(day, -((new Date(Date.UTC(yy, mm - 1, dd)).getUTCDay() + 6) % 7))
  const all = await users().all()
  const profiles = await t<ProfileRow>('profiles').all()
  const opted = all.filter((u) => !u.isDisabled && u.role !== 'Child' && profiles.some((p) => p.userId === u.id && p.leaderboardOptIn))
  const me = await profileOf(userId)
  const boards: Record<string, { displayName: string; value: number; isMe: boolean }[]> = { xp: [], journey: [], grammar: [], vocabulary: [], listening: [], quizzes: [], streak: [] }
  for (const u of opted) {
    const acts = (await activityOf(u.id)).filter((a) => a.localDate >= from)
    const resp = ((await t('quizResponses').byUser(u.id)) as Json[]).filter((r) => !r.selfAssessed && r.isCorrect && String(r.answeredAt).slice(0, 10) >= from)
    const count = (f: (topic: string) => boolean) => resp.filter((r) => f(String(r.topicKey))).length
    const row = (v: number) => ({ displayName: u.displayName, value: v, isMe: u.id === userId })
    boards.xp.push(row(acts.reduce((s, a) => s + a.xpEarned, 0)))
    boards.journey.push(row(acts.filter((a) => a.activityType === 'journey.session').length))
    boards.grammar.push(row(count((t2) => t2.startsWith('grammar') || t2 === 'sentence-formation')))
    boards.vocabulary.push(row(count((t2) => t2 === 'vocabulary')))
    boards.listening.push(row(count((t2) => t2 === 'listening')))
    boards.quizzes.push(row(acts.filter((a) => a.activityType === 'quiz.complete').length))
    boards.streak.push(row(effectiveStreak(await streakOf(u.id), day)))
  }
  for (const k of Object.keys(boards)) boards[k].sort((a, b) => b.value - a.value || a.displayName.localeCompare(b.displayName))
  return { period, from, optedIn: !!me.leaderboardOptIn, canOptIn: (await users().get(userId))?.role !== 'Child', members: opted.length, boards }
})

// =====================================================================================================
// Parent / guardian controls
// =====================================================================================================
route('GET', '/api/parent/children/:id/journey', async (c) => {
  const parentId = c.uid()
  if (!(await isLinkedParent(parentId, c.params.id))) fail(403, 'This learner is not linked to you.')
  return journeyOverview(c.params.id)
})
route('PUT', '/api/parent/children/:id/goal', async (c) => {
  const parentId = c.uid()
  if (!(await isLinkedParent(parentId, c.params.id))) fail(403, 'This learner is not linked to you.')
  const goal = Number(c.body?.dailyGoalXp)
  if (!Number.isInteger(goal) || goal < 10 || goal > 200) fail(400, 'Daily goal must be between 10 and 200 XP.')
  const p = await profileOf(c.params.id)
  await t<ProfileRow>('profiles').put({ ...p, dailyGoalXp: goal })
  return NO_CONTENT
})
