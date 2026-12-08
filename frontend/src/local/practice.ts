/**
 * Practice module of the in-browser server: question bank, Quiz & Examination Center, Daily Practice, Smart Revision
 * (SM-2), Reading Academy passages, Writing tasks and the admin question list. Port of QuizService.cs,
 * DailyPracticeService.cs, RevisionService.cs and PracticeControllers.cs; the bank itself is in practice-bank.ts.
 *
 * Table row shapes owned here:
 *   revision      { id: userId:itemType:itemKey, userId, itemType ('question'|'word'), itemKey, topicKey, ease, intervalDays, repetitions, lapses, dueDate, lastQuality, lastReviewedAt }
 *   dailyPractice { id: userId:date, userId, localDate, difficulty, plan: { sections: { key, questions: string[], passage: string|null }[] }, updatedAt }
 * quizAttempts / quizResponses follow core.ts; quizResponses also carry `ord` (insertion order, like the server's identity Id).
 */
import type { CefrLevel, Difficulty, QuestionType, QuizSet } from '../services/types'
import { addDays, cleanText, clampClientTime, dashboardExtras, LEVELS, levelIndex, newId, nowIso, profileOf, recordActivity, reject, requireAdmin, today, validKey, xpFor } from './core'
import { BlobResult, fail, hooks, route, syncHandlers } from './http'
import { AUTO_TYPES, gradeQuestion as gradeOf, loadBank, mix, orderBy, passageDto, pickQuestions, questionDto, roundEven, seed, type BankQuestion } from './practice-bank'
import { t, type Row } from './store'

export { gradeQuestion, pickQuestions, questionDto, passageDto, seed, mix, AUTO_TYPES, type BankQuestion, type PassageRow, type PickOptions } from './practice-bank'

/** All active questions. */
export const getBank = async () => (await loadBank()).questions.filter((q) => q.isActive)
export const getPassages = async () => (await loadBank()).passages
export const bankProblems = async () => (await loadBank()).problems

// ------------------------------------------------------------------ row types
interface AttemptRow extends Row { userId: string; quizKey: string; topicKey: string; mode: string | null; title: string | null; score: number; maxScore: number; selfChecked: number; durationSeconds: number | null; completedAt: string; changeSeq: number }
interface ResponseRow extends Row { userId: string; attemptId: string; questionKey: string; topicKey: string; type: QuestionType; response: string | null; isCorrect: boolean; selfAssessed: boolean; answeredAt: string; ord: number }
interface RevisionRow extends Row { userId: string; itemType: 'question' | 'word'; itemKey: string; topicKey: string | null; ease: number; intervalDays: number; repetitions: number; lapses: number; dueDate: string; lastQuality: number | null; lastReviewedAt: string | null }
interface PlanSection { key: string; questions: string[]; passage: string | null }
interface DailyRow extends Row { userId: string; localDate: string; difficulty: Difficulty; plan: { sections: PlanSection[] }; updatedAt: string }

const attempts = () => t<AttemptRow>('quizAttempts')
const responses = () => t<ResponseRow>('quizResponses')
const revision = () => t<RevisionRow>('revision')
const daily = () => t<DailyRow>('dailyPractice')

const userLevel = async (userId: string) => (await profileOf(userId)).currentLevel as CefrLevel
const trunc = (s: unknown, n: number) => (typeof s === 'string' ? s.slice(0, n) : null)
const daysAgo = (n: number) => Date.now() - n * 86400000
const levelName = (l: CefrLevel) => (l === 'PreA1' ? 'Pre-A1' : l)
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const shortDate = (day: string) => `${Number(day.slice(8, 10))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`
const randomTag = () => newId().replace(/-/g, '').slice(0, 8)

/** ISO-8601 week ("2026-w49") of a calendar day (yyyy-mm-dd) — ISOWeek.GetYear / GetWeekOfYear. */
export function isoWeek(day: string): string {
  const d = new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))))
  const dow = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - dow)
  const year = d.getUTCFullYear()
  const week = Math.ceil(((d.getTime() - Date.UTC(year, 0, 1)) / 86400000 + 1) / 7)
  return `${year}-w${String(week).padStart(2, '0')}`
}

// ------------------------------------------------------------------ titles and sets
const SKILL_TITLES: Record<string, string> = {
  vocabulary: 'Vocabulary', 'sentence-formation': 'Sentence formation', translation: 'Translation', conversation: 'Conversation',
  reading: 'Reading comprehension', listening: 'Listening (dictation)', writing: 'Writing', speaking: 'Speaking', mixed: 'Mixed',
}
async function topicTitle(key: string) { return (await loadBank()).titles.get(key) ?? SKILL_TITLES[key] ?? key }

/** Questions for keys, in key order (missing keys skipped) — QuizService.LoadAsync. */
async function loadQuestions(keys: readonly string[]): Promise<BankQuestion[]> {
  const bank = await loadBank()
  return keys.map((k) => bank.byKey.get(k)).filter((q): q is BankQuestion => !!q)
}
const passageKeys = async (slug: string) => (await getBank()).filter((q) => q.passage === slug).map((q) => q.key).sort()

/** QuizService.SetAsync. */
export async function quizSet(quizKey: string, mode: string, title: string, timeLimitSeconds: number | null, instant: boolean, keys: readonly string[]): Promise<QuizSet> {
  const bank = await loadBank()
  const qs = await loadQuestions(keys)
  const slugs = new Set(qs.map((q) => q.passage).filter((s): s is string => !!s))
  return {
    quizKey, mode, title, timeLimitSeconds, instantFeedback: instant,
    questions: qs.map((q) => questionDto(q)),
    passages: bank.passages.filter((p) => slugs.has(p.slug)).map(passageDto),
  }
}

// ------------------------------------------------------------------ analysis
async function recentResponses(userId: string, days: number, f: (r: ResponseRow) => boolean = () => true) {
  const since = daysAgo(days)
  return (await responses().byUser(userId)).filter((r) => Date.parse(r.answeredAt) >= since && f(r))
}
interface TopicStat { topic: string; title: string; answered: number; correct: number; percent: number }
async function topicStats(userId: string, days: number): Promise<TopicStat[]> {
  const g = new Map<string, { n: number; ok: number }>()
  for (const r of await recentResponses(userId, days, (r) => !r.selfAssessed)) {
    const x = g.get(r.topicKey) ?? { n: 0, ok: 0 }; x.n++; if (r.isCorrect) x.ok++; g.set(r.topicKey, x)
  }
  const list = await Promise.all([...g].map(async ([k, v]) => ({ topic: k, title: await topicTitle(k), answered: v.n, correct: v.ok, percent: roundEven((100 * v.ok) / v.n) })))
  return orderBy(list, (x) => x.percent, (x) => -x.answered)
}
/** Questions whose most recent auto-graded answer (last 90 days) was wrong. */
async function recentMistakes(userId: string): Promise<string[]> {
  const rows = await recentResponses(userId, 90, (r) => !r.selfAssessed || !r.isCorrect)
  const last = new Map<string, ResponseRow>()
  for (const r of rows) { const p = last.get(r.questionKey); if (!p || r.ord > p.ord) last.set(r.questionKey, r) }
  return [...last.values()].filter((r) => !r.isCorrect).map((r) => r.questionKey)
}

// ------------------------------------------------------------------ building quizzes
interface BuildRequest { mode?: string; level?: CefrLevel | null; topic?: string | null; types?: QuestionType[] | null; count?: number | null; timeLimitMinutes?: number | null; exclude?: string[] | null }

async function readingSet(level: CefrLevel, rand: string, exclude: Set<string>) {
  const passages = (await getPassages()).filter((p) => !exclude.has(`passage:${p.slug}`))
  const pick = orderBy(passages, (p) => Math.abs(levelIndex(p.level) - levelIndex(level)), (p) => mix(rand + p.slug))[0]
  if (!pick) fail(400, 'No reading passages available.')
  return quizSet(`quiz/topic/reading/${rand}`, 'topic', 'Reading comprehension', null, true, await passageKeys(pick.slug))
}

export async function buildQuiz(userId: string, req: BuildRequest): Promise<QuizSet> {
  if (!req.mode || !/^(daily|weekly|level|topic|random|mistakes|custom)$/.test(req.mode)) fail(400, 'Choose a quiz mode.')
  if (req.level != null && !LEVELS.includes(req.level)) fail(400, 'Unknown level.')
  if (req.count != null && !(req.count >= 5 && req.count <= 50)) fail(400, 'Count must be between 5 and 50.')
  if (req.timeLimitMinutes != null && !(req.timeLimitMinutes >= 0 && req.timeLimitMinutes <= 90)) fail(400, 'Time limit must be 0–90 minutes.')
  if (req.topic != null && req.topic.length > 100) fail(400, 'Topic is too long.')
  const level = req.level ?? (await userLevel(userId))
  const day = today()
  const rand = randomTag()
  const exclude = new Set((req.exclude ?? []).slice(0, 500))

  switch (req.mode) {
    case 'daily': {
      const keys = await pickQuestions({ types: AUTO_TYPES, level, spread: 1, count: 10, seed: seed(`${userId}|daily|${day}`) })
      return quizSet(`quiz/daily/${day}`, 'daily', `Daily quiz · ${shortDate(day)}`, null, true, keys)
    }
    case 'weekly': {
      const week = isoWeek(day)
      const weak = (await topicStats(userId, 90)).filter((x) => x.percent < 70 && x.answered >= 3).map((x) => x.topic).slice(0, 6)
      const s = seed(`${userId}|weekly|${week}`)
      const fromWeak = weak.length === 0 ? [] : await pickQuestions({ types: AUTO_TYPES, level, spread: 1, count: 12, seed: s, topics: weak })
      const rest = await pickQuestions({ types: AUTO_TYPES, level, spread: 1, count: 30 - fromWeak.length, seed: (s + 1) | 0, exclude: new Set(fromWeak) })
      return quizSet(`quiz/weekly/${week}`, 'weekly', `Weekly examination · week ${week.slice(-2)}`, 30 * 60, false, [...fromWeak, ...rest])
    }
    case 'level': {
      const keys = await pickQuestions({ types: AUTO_TYPES, level, spread: 0, count: 20, seed: seed(rand) })
      return quizSet(`quiz/level/${level.toLowerCase()}/${rand}`, 'level', `${levelName(level)} level test`, 15 * 60, false, keys)
    }
    case 'topic': {
      if (!req.topic || !req.topic.trim()) fail(400, 'Choose a topic.')
      if (req.topic === 'reading') return readingSet(level, rand, exclude)
      const keys = await pickQuestions({ types: null, level, spread: 6, count: req.count ?? 15, seed: seed(rand), topics: [req.topic!], exclude, autoOnly: false })
      if (keys.length === 0) fail(400, exclude.size > 0 ? 'You have answered every question in this topic. Great work!' : 'No questions for this topic yet.')
      return quizSet(`quiz/topic/${req.topic}/${rand}`, 'topic', `Practice · ${await topicTitle(req.topic!)}`, null, true, keys)
    }
    case 'random': {
      const keys = await pickQuestions({ types: AUTO_TYPES, level, spread: 1, count: req.count ?? 10, seed: seed(rand), exclude })
      return quizSet(`quiz/random/${rand}`, 'random', 'Random questions', null, true, keys)
    }
    case 'mistakes': {
      const wrong = await recentMistakes(userId)
      if (wrong.length === 0) fail(400, 'No mistakes to practise — answer some questions first, or everything you missed has since been answered correctly.')
      const keys = orderBy(wrong, (k) => mix(rand + k)).slice(0, req.count ?? 20)
      return quizSet(`quiz/mistakes/${rand}`, 'mistakes', 'Practise your mistakes', null, true, keys)
    }
    default: { // custom
      const types = req.types && req.types.length ? [...new Set(req.types)] : AUTO_TYPES
      const minutes = req.timeLimitMinutes && req.timeLimitMinutes > 0 ? req.timeLimitMinutes : null
      const topics = req.topic && req.topic.trim() ? [req.topic] : null
      const keys = await pickQuestions({ types, level, spread: req.level == null ? 1 : 0, count: req.count ?? 10, seed: seed(rand), topics, exclude, autoOnly: false })
      if (keys.length === 0) fail(400, 'No questions match these choices. Try another level or type.')
      return quizSet(`quiz/custom/${rand}`, 'custom', minutes === null ? 'Custom practice' : `Timed test · ${minutes} min`, minutes === null ? null : minutes * 60, minutes === null, keys)
    }
  }
}

// ------------------------------------------------------------------ SM-2 revision
interface Sm2 { ease: number; intervalDays: number; repetitions: number; lapses: number; dueDate: string }
export function sm2Review(s: Sm2, quality: number, day: string): Sm2 {
  quality = Math.min(5, Math.max(0, quality))
  const ease = Math.max(1.3, s.ease + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)))
  if (quality < 3) return { ease, intervalDays: 1, repetitions: 0, lapses: s.lapses + 1, dueDate: addDays(day, 1) }
  const reps = s.repetitions + 1
  let interval = reps === 1 ? 1 : reps === 2 ? 6 : roundEven(Math.max(1, s.intervalDays) * ease)
  interval = Math.min(interval, 365)
  return { ease, intervalDays: interval, repetitions: reps, lapses: s.lapses, dueDate: addDays(day, interval) }
}
/**
 * Saved words follow a fixed first schedule — reviewed 1, 3, 7 and 15 days apart — then grow with SM-2.
 * A "hard" answer (quality 3) halves the next gap; a wrong one (below 3) brings the word back tomorrow.
 */
export const WORD_LADDER = [1, 3, 7, 15]
export function wordReview(s: Sm2, quality: number, day: string): Sm2 {
  const base = sm2Review(s, quality, day)
  if (quality < 3) return base
  let interval = base.repetitions <= WORD_LADDER.length - 1 ? WORD_LADDER[base.repetitions] : base.intervalDays
  if (quality === 3) interval = Math.max(1, Math.round(interval / 2))
  return { ...base, intervalDays: interval, dueDate: addDays(day, interval) }
}
const revId = (userId: string, type: string, key: string) => `${userId}:${type}:${key}`
const newRevision = (userId: string, itemType: 'question' | 'word', itemKey: string, topicKey: string | null, dueDate: string): RevisionRow =>
  ({ id: revId(userId, itemType, itemKey), userId, itemType, itemKey, topicKey, ease: 2.5, intervalDays: 0, repetitions: 0, lapses: 0, dueDate, lastQuality: null, lastReviewedAt: null })
const applyReview = (item: RevisionRow, quality: number, day: string): RevisionRow =>
  ({ ...item, ...(item.itemType === 'word' ? wordReview(item, quality, day) : sm2Review(item, quality, day)), lastQuality: quality, lastReviewedAt: nowIso() })

/** Planned revision change for an auto-graded answer (RevisionService.OnAnsweredAsync); null = nothing to do. */
async function onAnswered(userId: string, q: BankQuestion, correct: boolean, selfOverride: boolean, day: string): Promise<RevisionRow | null> {
  let item = await revision().get(revId(userId, 'question', q.key))
  if (!item) {
    if (correct || selfOverride) return null
    item = newRevision(userId, 'question', q.key, q.topic, day)
  }
  return applyReview(item, correct ? 4 : selfOverride ? 3 : 1, day)
}

hooks.wordAdded.push(async (userId, wordId) => {
  if (await revision().get(revId(userId, 'word', wordId))) return
  await revision().put(newRevision(userId, 'word', wordId, 'vocabulary', addDays(today(), 1)))
})
hooks.wordRemoved.push(async (userId, wordId) => { await revision().del(revId(userId, 'word', wordId)) })

const liveWords = async (userId: string) => (await t('vocab').byUser(userId)).filter((v) => !v.deleted)

async function revisionSummary(userId: string) {
  const day = today()
  // Words saved before revision existed (or on another path) get a schedule now.
  const scheduled = new Set((await revision().byUser(userId)).filter((r) => r.itemType === 'word').map((r) => r.itemKey))
  for (const w of (await liveWords(userId)).filter((w) => !scheduled.has(w.id)).slice(0, 500)) await revision().put(newRevision(userId, 'word', w.id, 'vocabulary', day))

  const all = await revision().byUser(userId)
  const dueRows = orderBy(all.filter((r) => r.dueDate <= day), (r) => r.dueDate, (r) => r.ease)
  const MAX = 40
  const due = [...dueRows.filter((r) => r.itemType === 'question').slice(0, MAX / 2), ...dueRows.filter((r) => r.itemType === 'word').slice(0, MAX / 2)]
  if (due.length < MAX) { const inDue = new Set(due); due.push(...dueRows.filter((r) => !inDue.has(r)).slice(0, MAX - due.length)) }

  const bank = await loadBank()
  const vocab = new Map((await liveWords(userId)).map((v) => [v.id, v]))
  const items: unknown[] = []
  const passageSlugs = new Set<string>()
  for (const d of due) {
    const base = { itemType: d.itemType, itemKey: d.itemKey, dueDate: d.dueDate, repetitions: d.repetitions, lapses: d.lapses }
    const q = d.itemType === 'question' ? bank.byKey.get(d.itemKey) : undefined
    const v = d.itemType === 'word' ? vocab.get(d.itemKey) : undefined
    if (q) {
      if (q.passage) passageSlugs.add(q.passage)
      items.push({ ...base, topic: d.topicKey, question: questionDto(q), word: null })
    } else if (v) {
      items.push({ ...base, topic: 'vocabulary', question: null, word: { id: v.id, term: v.term, hindiMeaning: v.hindiMeaning ?? null, englishMeaning: v.englishMeaning ?? null, example: v.example ?? null } })
    }
  }
  const next14 = Array.from({ length: 14 }, (_, i) => addDays(day, i)).map((d) => all.filter((r) => (r.dueDate < day ? day : r.dueDate) === d).length)
  const weak = (await topicStats(userId, 60)).filter((x) => x.answered >= 3 && x.percent < 70).slice(0, 8)
  return {
    today: day, dueToday: dueRows.length, scheduled: all.length, next14Days: next14, due: items, weakTopics: weak,
    recommendations: await recommend(userId, weak, all), passages: bank.passages.filter((p) => passageSlugs.has(p.slug)).map(passageDto),
  }
}

async function recommend(userId: string, weak: TopicStat[], all: RevisionRow[]) {
  const rec: { kind: string; title: string; reason: string; link: string }[] = []
  for (const x of weak.filter((x) => x.topic.startsWith('grammar/')).slice(0, 3))
    rec.push({ kind: 'grammar', title: `Revise ${x.title}`, reason: `${x.percent}% correct in your last ${x.answered} answers`, link: `/grammar/${x.topic.slice(8)}` })
  for (const x of weak.filter((x) => x.topic.startsWith('lesson/')).slice(0, 2))
    rec.push({ kind: 'lesson', title: `Go over “${x.title}” again`, reason: `${x.percent}% correct in your last ${x.answered} answers`, link: `/learn/${x.topic.slice(7)}` })
  const hard = all.filter((r) => r.itemType === 'word' && (r.lapses >= 2 || r.ease < 2.0)).length
  if (hard > 0) rec.push({ kind: 'vocabulary', title: 'Difficult vocabulary', reason: `${hard} saved word${hard === 1 ? '' : 's'} you keep forgetting`, link: '/revision' })

  const recent = await recentResponses(userId, 30)
  const count = (...ts: QuestionType[]) => recent.filter((r) => ts.includes(r.type)).length
  const pct = (...ts: QuestionType[]) => { const n = count(...ts); return n === 0 ? -1 : Math.floor((100 * recent.filter((r) => ts.includes(r.type) && r.isCorrect).length) / n) }
  const corr = pct('Correction', 'FindMistake')
  if (corr >= 0 && corr < 70) rec.push({ kind: 'correction', title: 'Sentence correction practice', reason: `${corr}% correct in the last 30 days`, link: '/quiz?mode=custom&types=Correction,FindMistake' })
  const listen = pct('Dictation')
  if (count('Dictation') === 0) rec.push({ kind: 'listening', title: 'Listening practice', reason: 'No dictation practice in the last 30 days', link: '/daily#listening' })
  else if (listen < 70) rec.push({ kind: 'listening', title: 'Listening practice', reason: `${listen}% of dictations correct`, link: '/quiz?mode=custom&types=Dictation' })
  if (count('Speaking') === 0) rec.push({ kind: 'speaking', title: 'Speaking practice', reason: 'No speaking task done in the last 30 days', link: '/daily#speaking' })
  if (count('Writing') === 0) rec.push({ kind: 'writing', title: 'Writing practice', reason: 'No writing task done in the last 30 days', link: '/daily#writing' })
  return rec
}

// ------------------------------------------------------------------ sync: quiz.submit, revision.review
const MAX_RESPONSES = 100
syncHandlers['quiz.submit'] = async (userId, op, seq) => {
  const p = op.payload ?? {}
  if (!p.id || typeof p.id !== 'string') reject('id is required')
  const quizKey = validKey(p.quizKey, 'quizKey')
  if (await attempts().get(p.id)) return ['duplicate', 'attempt already recorded']
  const list = (Array.isArray(p.responses) ? p.responses : []).filter((r: { questionKey?: unknown }) => typeof r?.questionKey === 'string' && r.questionKey.trim()).slice(0, MAX_RESPONSES + 1)
  if (list.length === 0) reject('responses are required')
  if (list.length > MAX_RESPONSES) reject(`at most ${MAX_RESPONSES} responses`)

  const bank = await loadBank()
  const clientTime = clampClientTime(op.clientTime)
  const day = today()
  // Last response per question, in order of first appearance (GroupBy(...).Select(g => g.Last())).
  const lastByKey = new Map<string, { questionKey: string; response?: unknown; selfCorrect?: unknown }>()
  for (const r of list) lastByKey.set(r.questionKey, r)

  const rows: Pick<ResponseRow, 'userId' | 'questionKey' | 'topicKey' | 'type' | 'response' | 'isCorrect' | 'selfAssessed' | 'answeredAt'>[] = []
  const revisions: RevisionRow[] = []
  for (const r of lastByKey.values()) {
    const q = bank.byKey.get(r.questionKey)
    if (!q) continue // question removed since the quiz was built
    const response = r.response == null ? null : trunc(String(r.response), 4000)
    const auto = gradeOf(q, response)
    const selfCorrect = r.selfCorrect === true
    const selfAssessed = auto === null || (auto === false && selfCorrect)
    const correct = auto === null ? selfCorrect : auto || selfCorrect
    rows.push({ userId, questionKey: q.key, topicKey: q.topic, type: q.type, response, isCorrect: correct, selfAssessed, answeredAt: clientTime })
    if (auto !== null && q.listening === null) {
      const rev = await onAnswered(userId, q, auto, selfAssessed && correct, day)
      if (rev) revisions.push(rev)
    }
  }
  if (rows.length === 0) reject('none of these questions exist')

  const changeSeq = await seq()
  const score = rows.filter((x) => x.isCorrect).length
  const selfChecked = rows.filter((x) => x.selfAssessed).length
  const topics = [...new Set(rows.map((x) => x.topicKey))]
  const duration = typeof p.durationSeconds === 'number' && p.durationSeconds >= 0 && p.durationSeconds <= 86400 ? Math.floor(p.durationSeconds) : null
  await attempts().put({
    id: p.id, userId, quizKey, topicKey: topics.length === 1 ? topics[0] : 'mixed', mode: trunc(p.mode, 20), title: trunc(p.title, 150),
    score, maxScore: rows.length, selfChecked, durationSeconds: duration, completedAt: clientTime, changeSeq,
  })
  for (const [i, r] of rows.entries()) await responses().put({ ...r, id: newId(), attemptId: p.id, ord: changeSeq * 1000 + i })
  for (const rev of revisions) await revision().put(rev)
  const pct = roundEven((100 * score) / rows.length)
  const xp = selfChecked === rows.length ? xpFor('quiz.complete', 0) : xpFor('quiz.complete', pct)
  await recordActivity(userId, 'quiz.complete', quizKey, xp, op.clientTime, op.operationId)
  return ['applied', null]
}

syncHandlers['revision.review'] = async (userId, op) => {
  const p = op.payload ?? {}
  if (p.itemType !== 'question' && p.itemType !== 'word') reject('itemType must be question or word')
  const key = cleanText(p.itemKey, 80) ?? reject('itemKey is required')
  const quality = Number(p.quality ?? 0)
  if (!Number.isInteger(quality) || quality < 0 || quality > 5) reject('quality must be 0-5')
  const day = today()
  let item = await revision().get(revId(userId, p.itemType, key))
  if (!item) {
    const vocab = p.itemType === 'word' ? await t('vocab').get(key) : undefined
    if (p.itemType === 'word' && vocab && vocab.userId === userId && !vocab.deleted) item = newRevision(userId, 'word', key, 'vocabulary', day)
    else if (p.itemType === 'question' && (await loadBank()).byKey.has(key)) item = newRevision(userId, 'question', key, null, day)
    else return ['applied', 'nothing to review']
  }
  await revision().put(applyReview(item, quality, day))
  return ['applied', null]
}

// ------------------------------------------------------------------ daily practice
interface SectionDef { key: string; title: string; hindiTitle: string; count: number; types: QuestionType[]; topic?: string; topicPrefix?: string }
export const DAILY_SECTIONS: SectionDef[] = [
  { key: 'vocabulary', title: '10 vocabulary words', hindiTitle: '10 शब्द', count: 10, types: ['Mcq'], topic: 'vocabulary' },
  { key: 'grammar', title: '10 grammar questions', hindiTitle: '10 व्याकरण प्रश्न', count: 10, types: ['Mcq', 'TrueFalse'], topicPrefix: 'grammar/' },
  { key: 'fill', title: '10 fill in the blanks', hindiTitle: '10 रिक्त स्थान', count: 10, types: ['FillBlank'] },
  { key: 'correction', title: '10 sentence corrections', hindiTitle: '10 वाक्य सुधार', count: 10, types: ['Correction', 'FindMistake'] },
  { key: 'hi-en', title: '5 Hindi → English translations', hindiTitle: '5 हिंदी से अंग्रेज़ी अनुवाद', count: 5, types: ['TranslateHiEn'] },
  { key: 'en-hi', title: '5 English → Hindi translations', hindiTitle: '5 अंग्रेज़ी से हिंदी अनुवाद', count: 5, types: ['TranslateEnHi'] },
  { key: 'conversation', title: '5 conversation questions', hindiTitle: '5 बातचीत के प्रश्न', count: 5, types: ['QuestionAnswer'], topic: 'conversation' },
  { key: 'reading', title: '1 reading passage', hindiTitle: '1 पठन अभ्यास', count: 1, types: [] },
  { key: 'listening', title: '1 listening exercise', hindiTitle: '1 सुनने का अभ्यास', count: 5, types: ['Dictation'] },
  { key: 'writing', title: '1 writing task', hindiTitle: '1 लेखन कार्य', count: 1, types: ['Writing'] },
  { key: 'speaking', title: '1 speaking task', hindiTitle: '1 बोलने का कार्य', count: 1, types: ['Speaking'] },
]
const dailyQuizKey = (day: string, section: string) => `daily/${day}/${section}`

/** Best attempt per section for a day (quiz keys daily/<date>/<section>). */
async function completedSections(userId: string, day: string) {
  const prefix = `daily/${day}/`
  const best = new Map<string, AttemptRow>()
  for (const a of await attempts().byUser(userId)) {
    if (!a.quizKey.startsWith(prefix)) continue
    const k = a.quizKey.slice(prefix.length)
    const b = best.get(k)
    if (!b || a.score / a.maxScore > b.score / b.maxScore) best.set(k, a)
  }
  return best
}

async function generatePlan(userId: string, day: string, level: CefrLevel, difficulty: Difficulty, old: DailyRow['plan'] | null, completed: Set<string>) {
  // Easy: one level below to your level. Medium: your level. Hard: your level and one above.
  const li = levelIndex(level)
  const target = LEVELS[difficulty === 'Easy' ? Math.max(0, li - 1) : difficulty === 'Hard' ? Math.min(LEVELS.length - 1, li + 1) : li]
  const recent = new Set((await recentResponses(userId, 14)).map((r) => r.questionKey))
  const s = seed(`${userId}|${day}|${difficulty}`)
  const sections: PlanSection[] = []
  const used = new Set<string>()
  for (const def of DAILY_SECTIONS) {
    const keep = completed.has(def.key) ? old?.sections.find((x) => x.key === def.key) : undefined
    if (keep) { sections.push(keep); continue }
    if (def.key === 'reading') {
      const pick = orderBy(await getPassages(), (x) => Math.abs(levelIndex(x.level) - levelIndex(target)), (x) => seed(`${s}|${x.slug}`))[0]
      if (!pick) continue
      sections.push({ key: def.key, questions: await passageKeys(pick.slug), passage: pick.slug })
      continue
    }
    const base = { types: def.types, level: target, spread: 0, difficulty, topics: def.topic ? [def.topic] : null, topicPrefix: def.topicPrefix ?? null, autoOnly: def.key !== 'conversation' }
    const keys = await pickQuestions({ ...base, count: def.count, seed: (s + def.key.length * 7919) | 0, exclude: new Set([...used, ...recent]) })
    if (keys.length < def.count) // not enough unseen questions: allow recently seen ones
      keys.push(...(await pickQuestions({ ...base, count: def.count - keys.length, seed: (s + 17) | 0, exclude: new Set([...used, ...keys]) })))
    for (const k of keys) used.add(k)
    sections.push({ key: def.key, questions: keys, passage: null })
  }
  return { sections }
}

export async function dailyPractice(userId: string, difficulty: Difficulty | null) {
  const day = today()
  const level = await userLevel(userId)
  const id = `${userId}:${day}`
  let row = await daily().get(id)
  const done = await completedSections(userId, day)
  if (!row || (difficulty && difficulty !== row.difficulty)) {
    // New plan; sections already finished today keep their questions.
    const last = orderBy(await daily().byUser(userId), (d) => d.localDate).pop()
    const chosen = difficulty ?? last?.difficulty ?? 'Medium'
    const plan = await generatePlan(userId, day, level, chosen, row?.plan ?? null, new Set(done.keys()))
    row = await daily().put({ id, userId, localDate: day, difficulty: chosen, plan, updatedAt: nowIso() })
  }
  const bank = await loadBank()
  const sections = []
  for (const def of DAILY_SECTIONS) {
    const s = row.plan.sections.find((x) => x.key === def.key)
    const qs = (s?.questions ?? []).map((k) => bank.byKey.get(k)).filter((q): q is BankQuestion => !!q).map((q) => questionDto(q, s!.passage))
    if (qs.length === 0) continue // nothing in the bank for this section yet
    const result = done.get(def.key)
    const passage = s!.passage ? bank.passageBySlug.get(s!.passage) : undefined
    sections.push({
      key: def.key, title: def.title, hindiTitle: def.hindiTitle, quizKey: dailyQuizKey(day, def.key), questions: qs, passage: passage ? passageDto(passage) : null,
      completed: !!result, score: result?.score ?? null, maxScore: result?.maxScore ?? null,
    })
  }
  return { date: day, difficulty: row.difficulty, level, sections }
}

async function dailyHistory(userId: string, days: number) {
  const day = today()
  const n = Math.min(90, Math.max(1, Number.isFinite(days) ? Math.trunc(days) : 30))
  const from = addDays(day, -(n - 1))
  const byDay = new Map<string, Set<string>>()
  for (const a of await attempts().byUser(userId)) {
    const p = a.quizKey.split('/')
    if (p.length !== 3 || p[0] !== 'daily' || !/^\d{4}-\d{2}-\d{2}$/.test(p[1])) continue
    byDay.set(p[1], (byDay.get(p[1]) ?? new Set()).add(p[2]))
  }
  const totals = new Map((await daily().byUser(userId)).map((d) => [d.localDate, d.plan.sections.filter((s) => s.questions.length > 0).length]))
  return Array.from({ length: n }, (_, i) => addDays(from, i)).map((d) => ({ date: d, completed: byDay.get(d)?.size ?? 0, total: totals.get(d) ?? DAILY_SECTIONS.length }))
}

dashboardExtras.push(async (userId, day) => {
  const revisionDue = (await revision().byUser(userId)).filter((r) => r.dueDate <= day).length
  const plan = await daily().get(`${userId}:${day}`)
  return {
    revisionDue,
    dailyPracticeDone: (await completedSections(userId, day)).size,
    dailyPracticeTotal: plan ? plan.plan.sections.filter((s) => s.questions.length > 0).length : DAILY_SECTIONS.length,
  }
})

// ------------------------------------------------------------------ routes
route('POST', '/api/quizzes/build', async (c) => buildQuiz(c.uid(), (c.body ?? {}) as BuildRequest))
route('GET', '/api/quizzes/topics', async () => {
  const counts = new Map<string, number>()
  for (const q of await getBank()) if (q.passage === null && q.listening === null) counts.set(q.topic, (counts.get(q.topic) ?? 0) + 1)
  const list = await Promise.all([...counts].map(async ([k, n]) => ({ key: k, title: await topicTitle(k), group: k.startsWith('grammar/') ? 'Grammar' : k.startsWith('lesson/') ? 'Lessons' : 'Skills', questions: n })))
  const passages = (await getPassages()).length
  if (passages > 0) list.push({ key: 'reading', title: 'Reading comprehension', group: 'Skills', questions: passages })
  return list.sort((a, b) => a.group.localeCompare(b.group, 'en') || a.title.localeCompare(b.title, 'en'))
})
const historyItem = (a: AttemptRow) => ({ id: a.id, quizKey: a.quizKey, mode: a.mode, title: a.title, score: a.score, maxScore: a.maxScore, selfChecked: a.selfChecked ?? 0, durationSeconds: a.durationSeconds ?? null, completedAt: a.completedAt })
route('GET', '/api/quizzes/history', async (c) => {
  const take = Math.min(200, Math.max(1, Number(c.query.get('take') ?? 50) || 50))
  return orderBy((await attempts().byUser(c.uid())).filter((a) => a.mode != null), (a) => -a.changeSeq).slice(0, take).map(historyItem)
})
route('GET', '/api/quizzes/stats', async (c) => {
  const userId = c.uid()
  const rs = await recentResponses(userId, 90, (r) => !r.selfAssessed)
  const pctOf = (xs: ResponseRow[]) => roundEven((100 * xs.filter((x) => x.isCorrect).length) / xs.length)
  const byType = new Map<QuestionType, ResponseRow[]>()
  for (const r of rs) byType.set(r.type, [...(byType.get(r.type) ?? []), r])
  const types = orderBy([...byType].map(([type, xs]) => ({ type, answered: xs.length, correct: xs.filter((x) => x.isCorrect).length, percent: pctOf(xs) })), (x) => x.percent)
  const byWeek = new Map<string, ResponseRow[]>()
  for (const r of rs) { const w = isoWeek(r.answeredAt.slice(0, 10)); byWeek.set(w, [...(byWeek.get(w) ?? []), r]) }
  const weeks = [...byWeek].map(([week, xs]) => ({ week, answered: xs.length, percent: pctOf(xs) })).sort((a, b) => (a.week < b.week ? -1 : a.week > b.week ? 1 : 0)).slice(-12)
  return {
    attempts: (await attempts().byUser(userId)).filter((a) => a.mode != null).length, answered: rs.length, correct: rs.filter((r) => r.isCorrect).length,
    topics: await topicStats(userId, 90), types, weeks,
  }
})
route('GET', '/api/quizzes/:id', async (c) => {
  const a = await attempts().get(c.params.id)
  if (!a || a.userId !== c.uid()) fail(404, 'Not found.')
  const bank = await loadBank()
  const rs = orderBy((await responses().byUser(a!.userId)).filter((r) => r.attemptId === a!.id), (r) => r.ord)
  return {
    attempt: historyItem(a!),
    responses: rs.map((r) => {
      const q = bank.byKey.get(r.questionKey)
      return q
        ? { questionKey: r.questionKey, type: r.type, prompt: q.prompt, response: r.response, answer: q.answer, options: [...q.options], isCorrect: r.isCorrect, selfAssessed: r.selfAssessed, explanation: q.explanation, explanationHindi: q.explanationHindi }
        : { questionKey: r.questionKey, type: r.type, prompt: '(question removed)', response: r.response, answer: '', options: [], isCorrect: r.isCorrect, selfAssessed: r.selfAssessed, explanation: null, explanationHindi: null }
    }),
  }
})

route('GET', '/api/practice/daily/history', async (c) => dailyHistory(c.uid(), Number(c.query.get('days') ?? 30)))
route('GET', '/api/practice/daily', async (c) => {
  const d = c.query.get('difficulty')
  const difficulty = d ? (['Easy', 'Medium', 'Hard'] as Difficulty[]).find((x) => x.toLowerCase() === d.toLowerCase()) ?? fail(400, 'Unknown difficulty.') : null
  return dailyPractice(c.uid(), difficulty)
})
route('GET', '/api/revision', async (c) => revisionSummary(c.uid()))

// Reading Academy & Writing (Phase 6)
route('GET', '/api/writing/tasks', async () =>
  orderBy((await getBank()).filter((q) => q.type === 'Writing'), (q) => levelIndex(q.level), (q) => q.key).map((q) => questionDto(q, null)))
route('GET', '/api/reading/passages', async () =>
  orderBy(await getPassages(), (p) => levelIndex(p.level), (p) => p.title).map((p) => ({ slug: p.slug, title: p.title, level: p.level, words: Math.trunc(p.text.length / 6) })))
route('GET', '/api/reading/passages/:slug', async (c) => {
  const p = (await loadBank()).passageBySlug.get(c.params.slug) ?? fail(404, 'Passage not found.')
  return quizSet(`reading/${p.slug}`, 'reading', p.title, null, true, await passageKeys(p.slug))
})

// Admin: question bank (read-only in the GitHub version)
const NOT_HERE = 'Not available in the GitHub version.'
const COLUMNS = ['key', 'type', 'topic', 'level', 'difficulty', 'prompt', 'prompt_hindi', 'options', 'answer', 'accept', 'pairs', 'segments', 'mistake', 'checklist', 'min_words', 'explanation', 'explanation_hindi']
const esc = (s: string | null | undefined) => (s == null ? '' : /[,"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)
const csv = (text: string) => new BlobResult(new Blob([text], { type: 'text/csv' }))
route('GET', '/api/admin/questions/template', async (c) => {
  await requireAdmin(c.uid())
  const ex = [
    ['', 'Mcq', 'grammar/articles', 'A1', 'Easy', 'I saw ___ elephant at the zoo.', '', 'a|an|the|no article', 'B', '', '', '', '', '', '', "Elephant starts with a vowel sound, so 'an'.", 'elephant स्वर ध्वनि से शुरू होता है, इसलिए an।'],
    ['', 'TrueFalse', 'vocabulary', 'A2', 'Easy', "'Cheap' is the opposite of 'expensive'.", '', '', 'true', '', '', '', '', '', '', 'Cheap = कम दाम; expensive = महँगा.', ''],
    ['', 'FillBlank', 'grammar/present-tenses', 'A1', 'Medium', 'She ___ to office by bus. (go)', '', '', 'goes', '', '', '', '', '', '', 'He/she/it takes -es with go.', ''],
    ['', 'Match', 'vocabulary', 'A1', 'Easy', 'Match the opposites.', '', '', '-', '', 'hot=cold|big=small|early=late', '', '', '', '', '', ''],
    ['', 'Rearrange', 'sentence-formation', 'A2', 'Medium', 'Put the words in order.', '', '', 'Where do you live?', '', '', '', '', '', '', '', ''],
    ['', 'Correction', 'grammar/subject-verb-agreement', 'B1', 'Medium', "He don't like tea.", '', '', "He doesn't like tea.", 'He does not like tea.', '', '', '', '', '', 'He/she/it takes does.', ''],
    ['', 'FindMistake', 'grammar/subject-verb-agreement', 'A2', 'Medium', 'Find the mistake.', '', '', "doesn't", '', '', "She|don't|like|coffee.", '2', '', '', "With she/he/it we use doesn't.", ''],
    ['', 'TranslateHiEn', 'translation', 'A1', 'Easy', 'मुझे चाय पसंद है।', '', '', 'I like tea.', 'I love tea.', '', '', '', '', '', 'पसंद = like.', ''],
    ['', 'TranslateEnHi', 'translation', 'A1', 'Easy', 'Please sit down.', '', '', 'कृपया बैठिए।', '', '', '', '', '', '', 'Self-checked.', ''],
    ['', 'QuestionAnswer', 'conversation', 'A2', 'Easy', 'What do you do on Sundays?', '', '', 'On Sundays I usually relax with my family.', '', '', '', '', 'Present simple|Two details', '', '', ''],
    ['', 'Dictation', 'listening', 'A2', 'Medium', 'Listen and type the sentence.', '', '', 'The bus is late today.', '', '', '', '', '', '', '', ''],
    ['', 'Writing', 'writing', 'B1', 'Medium', 'Write a leave request to your manager (60–80 words).', '', '', "Dear Ma'am, …", '', '', '', '', 'Greeting|Reason|Dates|Polite closing', '60', '', ''],
    ['', 'Speaking', 'speaking', 'A2', 'Medium', 'Talk for one minute about your family.', '', '', 'There are four people in my family…', '', '', '', '', 'Who they are|What they do|One detail', '', '', ''],
  ]
  return csv('﻿' + [COLUMNS.join(','), ...ex.map((r) => r.map(esc).join(','))].join('\r\n') + '\r\n')
})
route('GET', '/api/admin/questions/export', async (c) => {
  await requireAdmin(c.uid())
  const all = c.query.get('all') === 'true'
  const rows = all ? orderBy((await loadBank()).questions.filter((q) => q.passage === null), (q) => q.key) : [] // nothing can be uploaded here
  const lines = rows.map((x) => [
    x.key, x.type, x.topic, x.level, x.difficulty, x.prompt, x.promptHindi, x.options.join('|'),
    x.type === 'Mcq' && /^\d+$/.test(x.answer) ? String.fromCharCode(65 + Number(x.answer)) : x.answer, x.accept.join('|'),
    x.pairs.map((p) => `${p[0]}=${p[1]}`).join('|'), x.segments.join('|'), x.mistake === null ? '' : String(x.mistake + 1), x.checklist.join('|'),
    x.minWords === null ? null : String(x.minWords), x.explanation, x.explanationHindi,
  ].map(esc).join(','))
  return csv('﻿' + [COLUMNS.join(','), ...lines].join('\r\n') + '\r\n')
})
route('POST', '/api/admin/questions/import', async (c) => { await requireAdmin(c.uid()); return fail(400, NOT_HERE) })
route('PUT', '/api/admin/questions/:key/active', async (c) => { await requireAdmin(c.uid()); return fail(400, NOT_HERE) })
route('GET', '/api/admin/questions', async (c) => {
  await requireAdmin(c.uid())
  const pageSize = Math.min(200, Math.max(10, Number(c.query.get('pageSize') ?? 50) || 50))
  const page = Math.max(1, Number(c.query.get('page') ?? 1) || 1)
  const text = c.query.get('q')?.trim()
  const type = c.query.get('type')
  const topic = c.query.get('topic')?.trim()
  const source = c.query.get('source')
  let rows = (await loadBank()).questions
  if (text) rows = rows.filter((x) => x.key.includes(text) || x.prompt.includes(text))
  if (type) rows = rows.filter((x) => x.type.toLowerCase() === type.toLowerCase())
  if (topic) rows = rows.filter((x) => x.topic === topic)
  if (source === 'uploaded') rows = []
  rows = orderBy(rows, (x) => x.key)
  const pageRows = rows.slice((page - 1) * pageSize, page * pageSize)
  const keys = new Set(pageRows.map((r) => r.key))
  const stats = new Map<string, { n: number; ok: number }>()
  for (const r of await responses().all()) {
    if (!keys.has(r.questionKey) || r.selfAssessed) continue
    const s = stats.get(r.questionKey) ?? { n: 0, ok: 0 }; s.n++; if (r.isCorrect) s.ok++; stats.set(r.questionKey, s)
  }
  return {
    items: pageRows.map((r) => {
      const s = stats.get(r.key)
      return { key: r.key, type: r.type, topic: r.topic, level: r.level, difficulty: r.difficulty, prompt: r.prompt.length > 160 ? r.prompt.slice(0, 160) + '…' : r.prompt, source: 'Bundled', isActive: r.isActive, answered: s?.n ?? 0, percent: s && s.n ? roundEven((100 * s.ok) / s.n) : 0 }
    }),
    total: rows.length, page, pageSize,
  }
})
