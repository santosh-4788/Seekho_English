/**
 * Phase 6 & 7 of the in-browser server (GitHub-only mode): Daily News (from the news.json the Pages workflow
 * publishes), the Hindi ↔ English translation helper (phrasebook + dictionary + tense clues), the Writing Academy,
 * the fluency assessment, challenge programmes / weekly & monthly challenges / milestones, the device leaderboard,
 * certificates, weekly & monthly reports and admin learning statistics.
 * Ports of NewsService, TranslationService, WritingService, FluencyService, ChallengeService, ReportService.
 *
 * Without a server there is no AI (Ollama): news articles have no simple-English/Hindi explanation and translation
 * is phrasebook-only (exact or similar sentences from the portal's content, word meanings, tense, structure).
 *
 * Table row shapes owned here:
 *   writing      { id, userId, taskKey, category, text, words, grammarIssues, grammarSource, createdAt }
 *   assessments  (fluency rows) { id, userId, assessmentType: 'fluency', score, maxScore: 100, recommendedLevel, breakdown: { assessedAt, estimated, skills }, createdAt }
 *   goals        { id, userId, num, programSlug, startedOn, completedOn, abandoned, rewardedDays: number[], createdAt }
 */
import {
  activityOf, addDays, dateOf, LEVELS, levelIndex, newId, nowIso, profileOf, recordActivity, requireAdmin, streakOf, today, users, xpFor,
  type ActivityRow, type ProfileRow,
} from './core'
import { fail, NO_CONTENT, route, type Ctx } from './http'
import { t, type Row } from './store'
import { hindiKey, isHindi, loadCurriculum, loadDictionary, lessonOrder, recommendLessons } from './content'
import { DotNetRandom, gradeQuestion, loadBank, passageDto, pickQuestions, questionDto, roundEven, seed as quizSeed, type BankQuestion, type PickOptions } from './practice-bank'
import { checkGrammar, getListeningExercises, listeningDto } from './speaking'
import { words as wordList } from './speaking-grammar'
import { achievementsOf, awardAchievement } from './games'
import type {
  Achievement, AdminUserStats, CefrLevel, Certificate, ChallengeDay, FluencyResult, FluencySection, FluencyTest, Gamification, GrammarCheck, Leaderboard,
  Milestone, NewsArticle, NewsFeed, NewsListItem, PeriodChallenge, Program, ProgramSummary, Recommendation, Report, SkillScore, Translation,
  WritingSubmission,
} from '../services/types'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any

const DAY_MS = 86400000
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
const isLevel = (l: unknown): l is CefrLevel => LEVELS.includes(l as CefrLevel)
/** Monday of the week containing `day` (ISO weeks, like the server's DayOfWeek arithmetic). */
const weekStart = (day: string) => { const [y, m, d] = day.split('-').map(Number); const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); return addDays(day, -((dow + 6) % 7)) }
const monthStart = (day: string) => day.slice(0, 8) + '01'
const addMonths = (day: string, n: number) => { const [y, m] = day.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01` }
/** DateOnly at 00:00 UTC minus 14 h — the server's "approximate UTC window" for tables without a local date. */
const utcWindow = (day: string) => Date.parse(day + 'T00:00:00Z') - 14 * 3600000

// =====================================================================================================
// News (news.json written by the GitHub Action — see tools/fetch-news.mjs)
// =====================================================================================================
interface NewsItem { id: number; category: string; source: string; title: string; link: string; snippet: string | null; publishedAt: string }
interface NewsDoc { generatedAt: string | null; feeds: { source: string; category: string; url: string; items: number; error: string | null }[]; items: NewsItem[] }
const VISIBLE_DAYS = 30
const NEWS_CACHE_MS = 5 * 60000
let newsCache: { at: number; doc: Promise<NewsDoc> } | null = null

function loadNews(): Promise<NewsDoc> {
  if (newsCache && Date.now() - newsCache.at < NEWS_CACHE_MS) return newsCache.doc
  const doc = (async (): Promise<NewsDoc> => {
    // No headlines published yet (first deploy, local development) or offline: an empty list, not an error.
    let j: Partial<NewsDoc> = {}
    try {
      const res = await fetch(`${import.meta.env.BASE_URL ?? '/'}news.json`, { cache: 'no-cache' })
      if (res.ok) j = (await res.json()) as Partial<NewsDoc>
    } catch { /* offline */ }
    return {
      generatedAt: typeof j.generatedAt === 'string' ? j.generatedAt : null,
      feeds: Array.isArray(j.feeds) ? j.feeds : [],
      items: (Array.isArray(j.items) ? j.items : []).filter((i) => i && Number.isInteger(i.id) && typeof i.title === 'string' && typeof i.link === 'string' && !Number.isNaN(Date.parse(i.publishedAt))),
    }
  })()
  newsCache = { at: Date.now(), doc }
  doc.catch(() => { if (newsCache?.doc === doc) newsCache = null })
  return doc
}
/** Forget the cached news.json (tests, or after the app comes back online). */
export function resetNewsCache() { newsCache = null }

const ageDays = (published: string) => Math.max(0, Math.floor((Date.now() - Date.parse(published)) / DAY_MS))
const slugOf = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/^-+|-+$/g, '')

/** Curated A2+ first senses by headword key (NewsService.RefreshAsync's dictionary). */
let newsDictP: Promise<Map<string, { word: string; hindi: string | null; example: string | null }>> | null = null
function newsDictionary() {
  newsDictP ??= loadDictionary().then((rows) => {
    const m = new Map<string, { word: string; hindi: string | null; example: string | null }>()
    for (const e of rows) {
      if (e.source !== 'Bundled' || e.sense !== 1 || !e.dto.level || levelIndex(e.dto.level) < levelIndex('A2') || m.has(e.key)) continue
      m.set(e.key, { word: e.headword, hindi: e.dto.hindiMeaning, example: e.dto.examples[0]?.en ?? null })
    }
    return m
  })
  return newsDictP
}

route('GET', '/api/news', async (c): Promise<NewsListItem[]> => {
  c.uid()
  const category = c.query.get('category')?.trim()
  const page = Math.max(1, Number(c.query.get('page') ?? 1) || 1)
  const since = Date.now() - VISIBLE_DAYS * DAY_MS
  const items = (await loadNews()).items.filter((a) => Date.parse(a.publishedAt) >= since && (!category || a.category === category))
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
  return items.slice((page - 1) * 30, page * 30).map((a) => ({
    id: a.id, category: a.category, title: a.title, source: a.source, publishedAt: a.publishedAt, snippet: a.snippet ?? null, hasExplanation: false, ageDays: ageDays(a.publishedAt),
  }))
})

route('GET', '/api/news/:id', async (c): Promise<NewsArticle> => {
  c.uid()
  if (!/^\d+$/.test(c.params.id)) fail(404, 'Not found.')
  const a = (await loadNews()).items.find((x) => x.id === Number(c.params.id)) ?? fail(404, 'Not found.')
  const dict = await newsDictionary()
  const tokens = [...new Set(`${a.title} ${a.snippet ?? ''}`.toLowerCase().match(/[a-z]+/g) ?? [])]
  const vocabulary = tokens.filter((w) => dict.has(w)).slice(0, 6).map((w) => dict.get(w)!)
  // The quiz uses the dictionary's own meaning questions for the article's words, so it is graded like any quiz.
  const bank = await loadBank()
  const quiz = vocabulary.map((v) => bank.byKey.get('v-' + slugOf(v.word))).filter((q): q is BankQuestion => !!q && q.isActive).map((q) => questionDto(q, null))
  return {
    id: a.id, category: a.category, title: a.title, link: a.link, source: a.source, publishedAt: a.publishedAt, snippet: a.snippet ?? null,
    simpleEnglish: null, hindiExplanation: null, aiModel: null, vocabulary, quiz, quizKey: `news/${a.id}`, ageDays: ageDays(a.publishedAt),
  }
})

const FEEDS_IN_REPO = 'In the GitHub version, news feeds are chosen in news/feeds.json in the repository.'
route('GET', '/api/admin/news/feeds', async (c): Promise<NewsFeed[]> => {
  await requireAdmin(c.uid())
  let doc: NewsDoc
  try { doc = await loadNews() } catch { doc = { generatedAt: null, feeds: [], items: [] } }
  return doc.feeds.map((f, i) => ({
    id: i + 1, url: f.url, sourceName: f.source, category: f.category, isEnabled: true, note: null,
    lastFetchedAt: doc.generatedAt, lastError: f.error ?? null, articles: doc.items.filter((x) => x.source === f.source && x.category === f.category).length,
  })).sort((a, b) => cmp(a.category, b.category) || cmp(a.sourceName, b.sourceName))
})
const feedsReadOnly = async (c: Ctx) => { await requireAdmin(c.uid()); return fail(400, FEEDS_IN_REPO) }
route('POST', '/api/admin/news/feeds', feedsReadOnly)
route('PUT', '/api/admin/news/feeds/:id', feedsReadOnly)
route('DELETE', '/api/admin/news/feeds/:id', feedsReadOnly)
route('POST', '/api/admin/news/refresh', feedsReadOnly)

// =====================================================================================================
// Translation (phrasebook only — full free-text translation needs the AI service)
// =====================================================================================================
interface Pair { en: string; hi: string }
/** Every bundled content file under the server's resource names (content/<folder>/<file>), so walking order matches BundledContent.Load(). */
const contentFiles: Record<string, () => Promise<unknown>> = {}
const addFiles = (files: Record<string, () => Promise<unknown>>, folder: string) => {
  for (const [path, load] of Object.entries(files)) contentFiles[`content/${folder}/${path.split('/').pop()}`] = load
}
addFiles(import.meta.glob('../../../learning-content/grammar/*.json', { import: 'default' }), 'grammar')
addFiles(import.meta.glob('../../../learning-content/curriculum/curriculum.json', { import: 'default' }), 'curriculum')
addFiles(import.meta.glob('../../../learning-content/curriculum/lessons/*.json', { import: 'default' }), 'lessons')
addFiles(import.meta.glob('../../../learning-content/dictionary/*.json', { import: 'default' }), 'dictionary')
addFiles(import.meta.glob('../../../learning-content/questions/*.json', { import: 'default' }), 'questions')
addFiles(import.meta.glob('../../../learning-content/reading/*.json', { import: 'default' }), 'reading')
addFiles(import.meta.glob('../../../learning-content/speaking/*.json', { import: 'default' }), 'speaking')
addFiles(import.meta.glob('../../../learning-content/listening/*.json', { import: 'default' }), 'listening')
addFiles(import.meta.glob('../../../learning-content/kids/*.json', { import: 'default' }), 'kids')
addFiles(import.meta.glob('../../../learning-content/practice/*.json', { import: 'default' }), 'practice')

const strProp = (o: Json, n: string): string | null => (o && typeof o === 'object' && !Array.isArray(o) && typeof o[n] === 'string' && o[n].trim() ? o[n] : null)
let corpusP: Promise<Pair[]> | null = null
/** All English–Hindi sentence pairs found in the bundled content (TranslationService.Corpus). */
export function translationCorpus(): Promise<Pair[]> {
  corpusP ??= (async () => {
    const pairs: Pair[] = []
    const walk = (el: Json) => {
      if (Array.isArray(el)) { for (const x of el) walk(x); return }
      if (!el || typeof el !== 'object') return
      const en = strProp(el, 'en'), hi = strProp(el, 'hi')
      if (en !== null && hi !== null && isHindi(hi) && !isHindi(en) && en.length <= 200) pairs.push({ en: en.trim(), hi: hi.trim() })
      const p = strProp(el, 'prompt'), a = strProp(el, 'answer')
      if (strProp(el, 'type') === 'translateHiEn' && p !== null && a !== null) pairs.push({ en: a.trim(), hi: p.trim() })
      for (const v of Object.values(el)) walk(v)
    }
    for (const name of Object.keys(contentFiles).sort()) walk(await contentFiles[name]())
    const seen = new Set<string>()
    return pairs.filter((p) => { const k = norm(p.en) + '|' + hindiKey(p.hi); if (seen.has(k)) return false; seen.add(k); return true })
  })()
  return corpusP
}

const norm = (s: string) => s.toLowerCase().replace(/’/g, "'").replace(/[^a-z0-9' ]+/g, ' ').trim().replace(/\s+/g, ' ')
const tokens = (s: string) => new Set(s.split(' ').filter((x) => x.length > 0))
const similarity = (a: Set<string>, b: Set<string>) => {
  if (a.size === 0 || b.size === 0) return 0
  let inter = 0
  for (const x of a) if (b.has(x)) inter++
  return roundEven((100 * inter) / (a.size + b.size - inter))
}

/** Tense clues in Hindi verb endings. */
export function hindiTense(s: string): [string | null, string | null] {
  const x = hindiKey(s)
  const has = (re: RegExp) => re.test(x)
  if (has(/रहा था|रही थी|रहे थे/)) return ['past continuous', 'रहा था → was/were + verb-ing']
  if (has(/रहा हूं|रहा है|रही है|रहे हैं|रही हूं|रहे हो/)) return ['present continuous', 'रहा है → am/is/are + verb-ing']
  if (has(/चुका है|चुकी है|चुके हैं|चुका हूं|चुकी हूं/)) return ['present perfect', 'चुका है → has/have + past participle (V3)']
  if (has(/चुका था|चुकी थी|चुके थे/)) return ['past perfect', 'चुका था → had + past participle (V3)']
  if (has(/(ता|ती|ते) (था|थी|थे)/)) return ['past habit', 'करता था → used to + verb / past simple']
  if (has(/(ता|ती|ते) (हूं|है|हैं|हो)/)) return ['present simple', 'करता है → verb / verb + s']
  if (has(/(गा|गी|गे)(\s|$|।)/)) return ['future simple', 'करेगा → will + verb']
  if (has(/(था|थी|थे)(\s|$)/)) return ['past (to be)', 'था → was / were']
  if (has(/(हूं|है|हैं)(\s|$)/)) return ['present (to be)', 'है → am / is / are']
  return [null, null]
}

const ENGLISH_TENSES: [RegExp, string, string][] = [
  [/ (will|shall) have been \w+ing /, 'future perfect continuous', 'होता रहेगा'],
  [/ (will|shall) have \w+ /, 'future perfect', 'चुका होगा'],
  [/ (will|shall) be \w+ing /, 'future continuous', 'रहा होगा'],
  [/ (have|has) been \w+ing /, 'present perfect continuous', 'से … रहा है'],
  [/ had been \w+ing /, 'past perfect continuous', 'से … रहा था'],
  [/ (have|has|'ve|'s) (\w+ed|been|done|gone|seen|eaten|written|taken|given|made|got) /, 'present perfect', 'चुका है'],
  [/ had \w+ /, 'past perfect', 'चुका था'],
  [/ (am|is|are|'m|'re) \w+ing /, 'present continuous', 'रहा है'],
  [/ (was|were) \w+ing /, 'past continuous', 'रहा था'],
  [/ (will|shall|'ll) \w+ /, 'future simple', 'करेगा'],
  [/ (did|was|were|went|ate|came|saw|\w+ed) /, 'past simple', 'किया / था'],
  [/ (am|is|are|do|does|\w+s) /, 'present simple', 'करता है / है'],
]
/** Tense clues from English auxiliaries. */
export function englishTense(s: string): [string | null, string | null] {
  const x = ' ' + norm(s) + ' '
  const hit = ENGLISH_TENSES.find(([re]) => re.test(x))
  return hit ? [hit[1], `Hindi clue: ${hit[2]}`] : [null, null]
}

const ENGLISH_STOP = new Set(['the', 'and', 'you', 'are', 'was', 'were', 'for', 'with', 'this', 'that', 'have', 'has', 'had', 'will', 'your', 'our', 'their', 'his', 'her', 'its', 'but', 'not', 'can', 'all', 'from', 'they', 'she', 'him', 'them'])
const HINDI_STOP = new Set(['है', 'हैं', 'हूं', 'था', 'थी', 'थे', 'को', 'का', 'की', 'के', 'में', 'से', 'पर', 'और', 'भी', 'तो', 'ने', 'यह', 'वह', 'मैं', 'हम', 'तुम', 'आप', 'एक', 'नहीं'])

async function wordMeanings(text: string, fromHindi: boolean) {
  const dict = await loadDictionary()
  const result: Translation['words'] = []
  if (fromHindi) {
    const toks = [...new Set(hindiKey(text).split(' ').filter((x) => x.length > 1 && !HINDI_STOP.has(x)))].slice(0, 12)
    for (const tk of toks) {
      const hit = dict.filter((e) => e.translations.some((x) => x.key === tk)).sort((a, b) => a.rank - b.rank || a.id - b.id)[0]
      if (hit) result.push({ word: tk, meaning: hit.headword, partOfSpeech: hit.dto.partOfSpeech })
    }
  } else {
    const toks = [...new Set(text.toLowerCase().match(/[a-z']+/g) ?? [])].filter((x) => x.length > 2 && !ENGLISH_STOP.has(x)).slice(0, 12)
    for (const tk of toks) {
      const hit = dict.filter((e) => e.key === tk && e.dto.hindiMeaning != null).sort((a, b) => a.rank - b.rank || a.id - b.id)[0]
      if (hit) result.push({ word: tk, meaning: hit.dto.hindiMeaning!, partOfSpeech: hit.dto.partOfSpeech })
    }
  }
  return result
}

export async function translate(input: string, direction: string | null | undefined): Promise<Translation> {
  const text = input.trim()
  const dir: 'hi-en' | 'en-hi' = direction === 'hi-en' || direction === 'en-hi' ? direction : isHindi(text) ? 'hi-en' : 'en-hi'
  const fromHindi = dir === 'hi-en'
  const key = fromHindi ? hindiKey(text) : norm(text)
  const inputTokens = tokens(key)
  const phrasebook = (await translationCorpus())
    .map((p) => { const src = fromHindi ? hindiKey(p.hi) : norm(p.en); return { p, sim: src === key ? 100 : similarity(inputTokens, tokens(src)) } })
    .filter((x) => x.sim >= 45).sort((a, b) => b.sim - a.sim).slice(0, 4)
    .map((x) => ({ source: fromHindi ? x.p.hi : x.p.en, target: fromHindi ? x.p.en : x.p.hi, similarity: x.sim }))
  const [tense, tenseHint] = fromHindi ? hindiTense(text) : englishTense(text)
  const structure = fromHindi
    ? 'Hindi usually puts the verb at the end (Subject + Object + Verb: “मैं चाय पीता हूँ”). English puts the verb after the subject (Subject + Verb + Object: “I drink tea”).'
    : 'English: Subject + Verb + Object (“She reads books”). Hindi usually puts the verb last (“वह किताबें पढ़ती है”).'
  const translation = phrasebook.find((m) => m.similarity === 100)?.target ?? null
  const note = translation !== null
    ? "Exact match from the portal's own sentence collection."
    : "Full sentence translation needs the AI service, which is not available in the GitHub version. Below are similar sentences from the portal's collection, the meaning of each word and the tense — use them to build your translation."
  return {
    direction: dir, input: text, translation, natural: null, alternatives: [], tense, tenseHint, structure, grammar: null,
    words: await wordMeanings(text, fromHindi), phrasebook, source: 'phrasebook', note,
  }
}

route('POST', '/api/translate', async (c) => {
  c.uid()
  const text = c.body?.text
  if (typeof text !== 'string' || text.length < 1 || text.length > 500) fail(400, 'Enter between 1 and 500 characters.')
  const dir = c.body?.direction
  if (dir != null && !['auto', 'hi-en', 'en-hi'].includes(dir)) fail(400, 'Direction must be auto, hi-en or en-hi.')
  return translate(text, dir)
})

// =====================================================================================================
// Writing Academy (own writing with grammar feedback — private and deletable)
// =====================================================================================================
interface WritingRow extends Row { userId: string; taskKey: string | null; category: string; text: string; words: number; grammarIssues: number; grammarSource: string; createdAt: string }
const writingTable = () => t<WritingRow>('writing')
const writingDto = (w: WritingRow): WritingSubmission => ({ id: w.id, taskKey: w.taskKey, category: w.category, text: w.text, words: w.words, grammarIssues: w.grammarIssues, grammarSource: w.grammarSource, createdAt: w.createdAt })

route('POST', '/api/writing', async (c) => {
  const userId = c.uid()
  const b = c.body ?? {}
  if (b.taskKey != null && (typeof b.taskKey !== 'string' || b.taskKey.length > 80)) fail(400, 'Task key is too long.')
  if (typeof b.category !== 'string' || !/^[a-z-]{1,30}$/.test(b.category)) fail(400, 'Category is invalid.')
  if (typeof b.text !== 'string' || b.text.length < 1 || b.text.length > 8000) fail(400, 'Write between 1 and 8000 characters.')
  const grammar: GrammarCheck = await checkGrammar(b.text, false)
  const row = await writingTable().put({
    id: newId(), userId, taskKey: b.taskKey ?? null, category: b.category, text: b.text.trim(), words: wordList(b.text).length,
    grammarIssues: grammar.issues.length, grammarSource: grammar.source, createdAt: nowIso(),
  })
  return { submission: writingDto(row), grammar }
})
route('GET', '/api/writing', async (c) =>
  (await writingTable().byUser(c.uid())).sort((a, b) => cmp(b.createdAt, a.createdAt)).slice(0, 100).map(writingDto))
route('DELETE', '/api/writing/:id', async (c) => {
  const userId = c.uid()
  const w = await writingTable().get(c.params.id)
  if (!w || w.userId !== userId) fail(404, 'Not found.')
  await writingTable().del(w!.id)
  return NO_CONTENT
})

// =====================================================================================================
// Fluency assessment (practice estimate — never an official CEFR result)
// =====================================================================================================
const FLUENCY = 'fluency'
const DISCLAIMER = 'This is a practice estimate from this portal, not an official CEFR certificate or exam result.'
interface Breakdown { assessedAt: CefrLevel; estimated: CefrLevel; skills: SkillScore[] }
interface AssessmentRow extends Row { userId: string; assessmentType: string; score: number; maxScore: number; recommendedLevel: string; breakdown: unknown; createdAt: string }
const assessments = () => t<AssessmentRow>('assessments')
const fluencyRows = async (userId: string) => (await assessments().where(userId, (a) => a.assessmentType === FLUENCY)).sort((a, b) => cmp(b.createdAt, a.createdAt))
const randInt = () => Math.floor(Math.random() * 2147483647)
/** LINQ OrderBy(distance).ThenBy(random) → first. */
const nearest = <T>(xs: T[], level: (x: T) => string, lv: string) =>
  xs.map((x) => ({ x, d: Math.abs(levelIndex(level(x)) - levelIndex(lv)), r: Math.random() })).sort((a, b) => a.d - b.d || a.r - b.r)[0]?.x ?? null

export async function buildFluency(userId: string, level: CefrLevel | null): Promise<FluencyTest> {
  const lv: CefrLevel = level ?? ((await profileOf(userId)).currentLevel as CefrLevel) ?? 'A1'
  const s = randInt()
  const bank = await loadBank()
  const pick = async (p: PickOptions) => (await pickQuestions(p)).map((k) => bank.byKey.get(k)!).filter(Boolean).map((q) => questionDto(q, null))

  const grammarQs = await pick({ types: ['Mcq', 'TrueFalse'], level: lv, spread: 0, difficulty: null, count: 8, seed: s, topicPrefix: 'grammar/' })
  const vocabQs = await pick({ types: ['Mcq'], level: lv, spread: 0, difficulty: null, count: 8, seed: s + 1, topics: ['vocabulary'] })

  // Reading: one passage near the level with all its auto-graded questions.
  const passage = nearest(bank.passages, (p) => p.level, lv)
  const readingQs = passage === null ? [] : bank.questions.filter((q) => q.passage === passage.slug && q.isActive && q.type !== 'QuestionAnswer')
    .sort((a, b) => cmp(a.key, b.key)).map((q) => questionDto(q, passage.slug))

  // Listening: one exercise near the level.
  const ex = nearest(await getListeningExercises(), (x) => x.level, lv)
  let listen = ex ? listeningDto(ex) : null
  if (listen) listen = { ...listen, questions: listen.questions.filter((q) => q.type !== 'QuestionAnswer') }

  const writing = await pick({ types: ['Writing'], level: lv, spread: 0, difficulty: null, count: 1, seed: s + 2, autoOnly: false })
  const speaking = await pick({ types: ['Speaking'], level: lv, spread: 0, difficulty: null, count: 1, seed: s + 3, autoOnly: false })

  const sections: FluencySection[] = [
    { skill: 'grammar', title: 'Grammar', questions: grammarQs, passage: null, listening: null },
    { skill: 'vocabulary', title: 'Vocabulary', questions: vocabQs, passage: null, listening: null },
  ]
  if (passage && readingQs.length) sections.push({ skill: 'reading', title: 'Reading', questions: readingQs, passage: passageDto(passage), listening: null })
  if (listen && listen.questions.length) sections.push({ skill: 'listening', title: 'Listening', questions: listen.questions, passage: null, listening: listen })
  if (writing.length) sections.push({ skill: 'writing', title: 'Writing', questions: writing, passage: null, listening: null })
  if (speaking.length) sections.push({ skill: 'speaking', title: 'Speaking', questions: speaking, passage: null, listening: null })
  return { level: lv, sections }
}

const skillOf = (q: BankQuestion) =>
  q.type === 'Writing' ? 'writing' : q.type === 'Speaking' ? 'speaking' : q.passage !== null ? 'reading' : q.listening !== null ? 'listening' : q.topic === 'vocabulary' ? 'vocabulary' : 'grammar'

const NEXT: Record<string, [string, string]> = {
  grammar: ['Practise grammar in the Grammar Academy', '/grammar'],
  vocabulary: ['Build vocabulary: dictionary, word games and revision', '/games/vocabulary-challenge'],
  reading: ['Read a passage at your level', '/reading-writing'],
  listening: ['Train your ear in the Listening Academy', '/listening'],
  writing: ['Write a paragraph and check your grammar', '/reading-writing'],
  speaking: ['Talk with the tutor or try a role-play', '/speak'],
}

function fluencyDto(r: AssessmentRow, previous: AssessmentRow | undefined, weakGrammarTopics: string[]): FluencyResult {
  const b = r.breakdown as Breakdown
  const strong = b.skills.filter((s) => s.score != null && s.score >= 75).map((s) => s.skill)
  const weak = b.skills.filter((s) => s.score != null && s.score < 60).map((s) => s.skill)
  const suggestions: Recommendation[] = weak.map((s) => ({ kind: s, title: NEXT[s][0], reason: `${b.skills.find((x) => x.skill === s)!.score}% in ${s}`, link: NEXT[s][1] }))
  for (const tp of [...new Set(weakGrammarTopics)].slice(0, 3))
    suggestions.push({ kind: 'grammar', title: `Revise grammar: ${tp.replace(/-/g, ' ')}`, reason: 'you missed a question on this', link: `/grammar/${tp}` })
  if (b.skills.find((s) => s.skill === 'speaking')?.score == null)
    suggestions.push({ kind: 'speaking', title: 'Speak your answer next time to get a speaking score', reason: 'the speaking part needs your voice', link: '/speak' })
  const pb = previous?.breakdown as Breakdown | undefined
  return {
    id: r.id, takenAt: r.createdAt, assessedAt: b.assessedAt, overall: r.score, estimatedLevel: b.estimated, skills: b.skills, strong, weak, suggestions,
    previous: previous && pb ? { takenAt: previous.createdAt, overall: previous.score, skills: Object.fromEntries(pb.skills.map((s) => [s.skill, s.score])) } : null,
    disclaimer: DISCLAIMER, recommendedLessons: null,
  }
}

interface FluencyAnswer { questionKey: string; response?: string | null; durationMs?: number | null; mode?: string | null }
export async function submitFluency(userId: string, level: CefrLevel, raw: FluencyAnswer[]): Promise<FluencyResult> {
  // last answer per question, in first-seen order (GroupBy → Last)
  const byKey = new Map<string, FluencyAnswer>()
  for (const a of raw) { if (byKey.has(a.questionKey)) byKey.delete(a.questionKey); byKey.set(a.questionKey, a) }
  const order = [...new Set(raw.map((a) => a.questionKey))]
  const answers = order.map((k) => byKey.get(k)!)
  const bank = await loadBank()

  const tallies: Record<string, { correct: number; total: number }> = Object.fromEntries(['grammar', 'vocabulary', 'reading', 'listening', 'writing', 'speaking'].map((s) => [s, { correct: 0, total: 0 }]))
  let writingScore: number | null = null, speakingScore: number | null = null
  let writingBasis = 'not taken', speakingBasis = 'not taken'
  const weakGrammarTopics: string[] = []
  for (const a of answers) {
    const q = bank.byKey.get(a.questionKey)
    if (!q) continue
    const skill = skillOf(q)
    if (skill === 'writing' || skill === 'speaking') {
      const text = a.response ?? ''
      const n = wordList(text).length
      if (skill === 'speaking' && a.mode !== 'voice') { speakingBasis = 'not assessed — the answer was typed, not spoken'; continue }
      const check = await checkGrammar(text, skill === 'speaking')
      const per100 = n === 0 ? 100 : (100 * check.issues.length) / n
      const target = skill === 'writing' ? Math.max(30, q.minWords ?? 50) : 40
      const score = n === 0 ? 0 : roundEven(Math.min(100, Math.max(0, 100 - per100 * 8)) * Math.min(1, n / target))
      const basis = `measured: ${n} words, ${check.issues.length} grammar point(s) (${check.source} checker)`
      if (skill === 'writing') { writingScore = score; writingBasis = basis } else {
        const wpm = a.durationMs != null && a.durationMs > 2000 ? roundEven(n / (a.durationMs / 60000)) : null
        speakingScore = score; speakingBasis = basis + (wpm === null ? '' : `, ${wpm} words per minute`)
      }
      continue
    }
    const ok = gradeQuestion(q, a.response) === true
    tallies[skill].total++
    if (ok) tallies[skill].correct++
    if (!ok && q.topic.startsWith('grammar/')) weakGrammarTopics.push(q.topic.slice(8))
  }

  const skills: SkillScore[] = ['grammar', 'vocabulary', 'reading', 'listening'].map((s) => {
    const { correct: c, total: n } = tallies[s]
    return { skill: s, score: n === 0 ? null : roundEven((100 * c) / n), basis: n === 0 ? 'not taken' : `${c} of ${n} correct`, correct: c, total: n }
  })
  skills.push({ skill: 'writing', score: writingScore, basis: writingBasis, correct: 0, total: 0 })
  skills.push({ skill: 'speaking', score: speakingScore, basis: speakingBasis, correct: 0, total: 0 })
  const scored = skills.filter((s) => s.score != null)
  const overall = scored.length === 0 ? 0 : roundEven(scored.reduce((a, s) => a + s.score!, 0) / scored.length)
  const shift = overall >= 85 ? 1 : overall >= 65 ? 0 : overall >= 45 ? -1 : -2
  const estimate = LEVELS[Math.min(LEVELS.length - 1, Math.max(0, levelIndex(level) + shift))] as CefrLevel

  const previous = (await fluencyRows(userId))[0]
  const row = await assessments().put({
    id: newId(), userId, assessmentType: FLUENCY, score: overall, maxScore: 100, recommendedLevel: estimate,
    breakdown: { assessedAt: level, estimated: estimate, skills } satisfies Breakdown, createdAt: nowIso(),
  })
  // 20 XP at most once a week.
  const weekAgo = Date.now() - 7 * DAY_MS
  if (!(await activityOf(userId)).some((x) => x.activityType === 'assessment.fluency' && Date.parse(x.recordedAt) >= weekAgo))
    await recordActivity(userId, 'assessment.fluency', FLUENCY, xpFor('assessment.fluency'))
  return { ...fluencyDto(row, previous, weakGrammarTopics), recommendedLessons: await recommendLessons(userId, estimate, 3, 'at your estimated level') }
}

route('GET', '/api/assessment/fluency/start', async (c) => {
  const lv = c.query.get('level')
  if (lv && !isLevel(lv)) fail(400, 'Unknown level.')
  return buildFluency(c.uid(), (lv as CefrLevel) || null)
})
route('POST', '/api/assessment/fluency', async (c) => {
  const userId = c.uid()
  const b = c.body ?? {}
  if (!isLevel(b.level)) fail(400, 'Level is required.')
  if (!Array.isArray(b.answers) || b.answers.length > 80) fail(400, 'Answers are required (at most 80).')
  for (const a of b.answers as Json[]) {
    if (!a || typeof a.questionKey !== 'string' || !a.questionKey || a.questionKey.length > 80) fail(400, 'Each answer needs a question key.')
    if (a.response != null && (typeof a.response !== 'string' || a.response.length > 8000)) fail(400, 'An answer is too long.')
    if (a.durationMs != null && !(typeof a.durationMs === 'number' && a.durationMs >= 0 && a.durationMs <= 300000)) fail(400, 'Duration is invalid.')
    if (a.mode != null && a.mode !== 'voice' && a.mode !== 'text') fail(400, 'Mode must be voice or text.')
  }
  return submitFluency(userId, b.level, b.answers)
})
route('GET', '/api/assessment/fluency/history', async (c) => {
  const rows = (await fluencyRows(c.uid())).slice(0, 20)
  return rows.map((r, i) => fluencyDto(r, rows[i + 1], []))
})

// =====================================================================================================
// Challenge programmes (days complete automatically from real activity)
// =====================================================================================================
interface TaskDef { kind: string; arg: string; title: string; link: string }
interface DayDef { theme: string; tasks: TaskDef[] }
const PROGRAMS = [
  { slug: 'challenge-7', days: 7, title: '7-day kick-start', hindiTitle: '7 दिन की शुरुआत', description: 'One skill a day — words, grammar, sentences, reading, listening, speaking — and a final check.' },
  { slug: 'challenge-15', days: 15, title: '15-day booster', hindiTitle: '15 दिन का बूस्टर', description: 'Two weeks to strengthen every skill, ending with role-play and an assessment.' },
  { slug: 'challenge-30', days: 30, title: '30-day English challenge', hindiTitle: '30 दिन की अंग्रेज़ी चुनौती', description: 'Basic vocabulary → grammar → sentence formation → reading → listening → speaking → real-life conversations → final assessment.' },
  { slug: 'challenge-90', days: 90, title: '90-day journey', hindiTitle: '90 दिन का सफ़र', description: 'Work through the curriculum lesson by lesson with weekly reviews and a final assessment.' },
]
const words = (n: number): TaskDef => ({ kind: 'words', arg: String(n), title: `Save ${n} new words to your notebook`, link: '/dictionary' })
const daily = (section: string, title: string): TaskDef => ({ kind: 'daily', arg: section, title: `Daily practice: ${title}`, link: `/daily#${section}` })
const grammar = (slug: string, title: string): TaskDef => ({ kind: 'grammar', arg: slug, title: `Grammar: ${title} — pass the test`, link: `/grammar/${slug}` })
const lesson = (slug: string, title: string): TaskDef => ({ kind: 'lesson', arg: slug, title: `Lesson: ${title}`, link: `/learn/${slug}` })
const game = (slug: string, title: string): TaskDef => ({ kind: 'game', arg: slug, title: `Play ${title}`, link: `/games/${slug}` })
const READING: TaskDef = { kind: 'reading', arg: '', title: 'Read a passage and answer the questions', link: '/reading-writing' }
const LISTENING: TaskDef = { kind: 'listening', arg: '', title: 'Finish a listening exercise', link: '/listening' }
const SPEAKING: TaskDef = { kind: 'speaking', arg: '', title: 'Have a conversation with the tutor (3+ replies)', link: '/speak' }
const ROLEPLAY: TaskDef = { kind: 'roleplay', arg: '', title: 'Complete a role-play (3+ replies)', link: '/speak' }
const PRONUNCIATION: TaskDef = { kind: 'pronunciation', arg: '5', title: 'Practise 5 pronunciation items', link: '/speak/pronunciation' }
const ASSESSMENT: TaskDef = { kind: 'assessment', arg: '', title: 'Take the fluency assessment', link: '/assessment' }
const day = (theme: string, ...tasks: TaskDef[]): DayDef => ({ theme, tasks })

function thirty(): DayDef[] {
  const d: DayDef[] = []
  for (let i = 0; i < 5; i++) d.push(i % 2 === 0 ? day('Basic vocabulary', words(5), daily('vocabulary', 'vocabulary')) : day('Basic vocabulary', game(i === 1 ? 'memory-cards' : 'word-scramble', i === 1 ? 'Memory Cards' : 'Word Scramble'), words(5)))
  for (const [slug, title] of [['nouns', 'Nouns'], ['verbs', 'Verbs'], ['present-tenses', 'Present tenses'], ['past-tenses', 'Past tenses'], ['future-tenses', 'Future tenses']]) d.push(day('Grammar', grammar(slug, title)))
  d.push(day('Sentence formation', lesson('sentence-formation', 'Sentence formation')))
  d.push(day('Sentence formation', game('sentence-formation', 'Sentence Formation')))
  d.push(day('Sentence formation', lesson('question-formation', 'Question formation'), daily('correction', 'sentence corrections')))
  d.push(day('Sentence formation', game('sentence-rearrangement', 'Sentence Rearrangement')))
  for (let i = 0; i < 4; i++) d.push(i === 0 ? day('Reading', lesson('reading-comprehension', 'Reading comprehension')) : day('Reading', READING))
  for (let i = 0; i < 4; i++) d.push(i === 3 ? day('Listening', LISTENING, game('listening-guess', 'Listening Guess')) : day('Listening', LISTENING))
  for (let i = 0; i < 4; i++) d.push(i % 2 === 0 ? day('Speaking', SPEAKING) : day('Speaking', SPEAKING, PRONUNCIATION))
  for (let i = 0; i < 3; i++) d.push(day('Real-life conversations', ROLEPLAY))
  d.push(day('Final assessment', ASSESSMENT))
  return d
}
async function ninety(): Promise<DayDef[]> {
  const lessons = await lessonOrder()
  const d: DayDef[] = []
  let li = 0
  const extras = [READING, LISTENING, SPEAKING, game('daily-english-challenge', 'the Daily English Challenge')]
  for (let n = 1; n <= 89; n++) {
    if (n % 7 === 0) d.push(day('Weekly review', daily('grammar', 'grammar'), game('daily-english-challenge', 'the Daily English Challenge')))
    else if (li < lessons.length) { const l = lessons[li++]; d.push(day('Curriculum', lesson(l.slug, l.title))) }
    else d.push(day('Practice', extras[n % extras.length]))
  }
  d.push(day('Final assessment', ASSESSMENT))
  return d
}
async function daysOf(slug: string): Promise<DayDef[]> {
  switch (slug) {
    case 'challenge-7': return [
      day('Vocabulary', words(5), daily('vocabulary', 'vocabulary')),
      day('Grammar', grammar('present-tenses', 'Present tenses')),
      day('Sentence formation', game('sentence-formation', 'Sentence Formation'), daily('correction', 'sentence corrections')),
      day('Reading', READING),
      day('Listening', LISTENING, PRONUNCIATION),
      day('Speaking', SPEAKING),
      day('Final assessment', ASSESSMENT),
    ]
    case 'challenge-15': return [
      day('Vocabulary', words(5), daily('vocabulary', 'vocabulary')),
      day('Vocabulary', game('vocabulary-challenge', 'Vocabulary Challenge'), words(5)),
      day('Grammar: present', grammar('present-tenses', 'Present tenses')),
      day('Grammar: past', grammar('past-tenses', 'Past tenses')),
      day('Grammar: future', grammar('future-tenses', 'Future tenses')),
      day('Sentence formation', game('sentence-formation', 'Sentence Formation')),
      day('Sentence formation', game('sentence-rearrangement', 'Sentence Rearrangement'), daily('correction', 'sentence corrections')),
      day('Reading', READING),
      day('Reading', READING, daily('fill', 'fill in the blanks')),
      day('Listening', LISTENING),
      day('Listening', LISTENING, game('listening-guess', 'Listening Guess')),
      day('Speaking', SPEAKING, PRONUNCIATION),
      day('Speaking', SPEAKING),
      day('Real-life conversation', ROLEPLAY),
      day('Final assessment', ASSESSMENT),
    ]
    case 'challenge-30': return thirty()
    default: return ninety()
  }
}

/** Tutor scenarios: a speaking session on any other scenario (role-play or mock interview) counts as a role-play. */
const scenarioFiles = import.meta.glob('../../../learning-content/speaking/scenarios.json', { import: 'default' })
let tutorSlugsP: Promise<Set<string>> | null = null
const tutorSlugs = () => (tutorSlugsP ??= (async () => {
  const out = new Set<string>()
  for (const k of Object.keys(scenarioFiles)) for (const s of (((await scenarioFiles[k]()) as Json)?.scenarios ?? []) as Json[]) if (s?.kind === 'tutor') out.add(s.slug)
  return out
})())

interface GoalRow extends Row { userId: string; num: number; programSlug: string; startedOn: string; completedOn: string | null; abandoned: boolean; rewardedDays: number[]; createdAt: string }
const goals = () => t<GoalRow>('goals')
const programGoals = async (userId: string) => (await goals().byUser(userId)).filter((g) => typeof g.programSlug === 'string')
const activeEnrolment = async (userId: string, slug: string) =>
  (await programGoals(userId)).filter((g) => g.programSlug === slug && !g.abandoned).sort((a, b) => b.num - a.num)[0]

export async function programOf(userId: string, slug: string): Promise<Program | null> {
  const def = PROGRAMS.find((p) => p.slug === slug)
  if (!def) return null
  const days = await daysOf(slug)
  const now = today()
  const enrol = await activeEnrolment(userId, slug)
  const summary = (e: GoalRow | undefined, daysDone: number): ProgramSummary => ({
    slug: def.slug, days: def.days, title: def.title, hindiTitle: def.hindiTitle, description: def.description,
    enrolled: !!e, startedOn: e?.startedOn ?? null, daysDone, completedOn: e?.completedOn ?? null,
  })
  if (!enrol)
    return { summary: summary(undefined, 0), days: days.map((d, i) => ({ day: i + 1, theme: d.theme, unlocksOn: addDays(now, i), unlocked: false, done: false, tasks: d.tasks.map((x) => ({ kind: x.kind, title: x.title, link: x.link, done: false })) })) }

  const acts = (await activityOf(userId)).filter((a) => a.localDate >= enrol.startedOn)
  const tutors = await tutorSlugs()
  const fluencyDays = (await assessments().where(userId, (a) => a.assessmentType === FLUENCY)).map((a) => dateOf(new Date(a.createdAt)))
  const isDone = (x: TaskDef, from: string) => {
    const a = acts.filter((y) => y.localDate >= from)
    const ref = (y: ActivityRow) => y.reference ?? ''
    switch (x.kind) {
      case 'lesson': return acts.some((y) => y.activityType === 'lesson.complete' && y.reference === `lesson/${x.arg}`)
      case 'grammar': return acts.some((y) => y.activityType === 'lesson.complete' && y.reference === `grammar/${x.arg}`)
      case 'daily': return a.some((y) => y.activityType === 'quiz.complete' && y.reference != null && ref(y).startsWith('daily/') && ref(y).endsWith(`/${x.arg}`))
      case 'words': return a.filter((y) => y.activityType === 'vocabulary.add').length >= Number(x.arg)
      case 'game': return a.some((y) => y.activityType === 'game.play' && y.reference === x.arg)
      case 'reading': return a.some((y) => y.activityType === 'quiz.complete' && y.reference != null && (ref(y).startsWith('reading/') || ref(y).startsWith('quiz/topic/reading')))
      case 'listening': return a.some((y) => y.activityType === 'quiz.complete' && y.reference != null && ref(y).startsWith('listening/'))
      case 'speaking': return a.some((y) => y.activityType === 'speaking.session')
      case 'roleplay': return a.some((y) => y.activityType === 'speaking.session' && y.reference != null && !tutors.has(ref(y)))
      case 'pronunciation': return a.filter((y) => y.activityType === 'pronunciation.practice').length >= Number(x.arg)
      case 'assessment': return fluencyDays.some((d) => d >= addDays(from, -1))
      default: return false
    }
  }

  const rewarded = new Set(enrol.rewardedDays ?? [])
  const dayDtos: ChallengeDay[] = []
  for (let i = 0; i < days.length; i++) {
    const unlock = addDays(enrol.startedOn, i)
    const unlocked = unlock <= now
    const tasks = days[i].tasks.map((x) => ({ kind: x.kind, title: x.title, link: x.link, done: unlocked && isDone(x, unlock) }))
    const done = unlocked && tasks.every((x) => x.done)
    dayDtos.push({ day: i + 1, theme: days[i].theme, unlocksOn: unlock, unlocked, done, tasks })
    if (done && !rewarded.has(i + 1)) {
      rewarded.add(i + 1)
      await recordActivity(userId, 'challenge.day', `${slug}/day-${i + 1}`, xpFor('challenge.day'))
    }
  }
  enrol.rewardedDays = [...rewarded].sort((a, b) => a - b)
  const daysDone = dayDtos.filter((d) => d.done).length
  if (daysDone === days.length && !enrol.completedOn) {
    enrol.completedOn = now
    await awardAchievement(userId, `program-${def.days}`)
  }
  await goals().put(enrol)
  return { summary: summary(enrol, daysDone), days: dayDtos }
}

// ---- weekly / monthly challenges
const WEEKLY = [
  ['xp', 'Earn 300 XP this week', 300], ['daily-sections', 'Finish 15 daily practice sections', 15], ['games', 'Play 10 games', 10],
  ['speaking', 'Have 3 speaking sessions', 3], ['lessons', 'Complete 5 lessons or grammar topics', 5], ['words', 'Save 20 new words', 20], ['active-days', 'Learn on 5 different days', 5],
] as const
const MONTHLY = [
  ['active-days', 'Learn on 20 days this month', 20], ['lessons', 'Complete 15 lessons or grammar topics', 15], ['words', 'Save 60 new words', 60],
  ['xp', 'Earn 1,500 XP this month', 1500], ['quizzes', 'Finish 25 quizzes or practice sections', 25],
] as const

async function periodChallenges(userId: string, now: string, weekly: boolean): Promise<PeriodChallenge[]> {
  const from = weekly ? weekStart(now) : monthStart(now)
  const to = weekly ? addDays(from, 6) : addDays(addMonths(from, 1), -1)
  const acts = (await activityOf(userId)).filter((a) => a.localDate >= from && a.localDate <= to)
  const isLessonRef = (r: string | null) => !!r && (r.startsWith('lesson/') || r.startsWith('grammar/'))
  const value = (key: string) => {
    switch (key) {
      case 'xp': return acts.reduce((s, a) => s + a.xpEarned, 0)
      case 'daily-sections': return acts.filter((a) => a.activityType === 'quiz.complete' && a.reference?.startsWith('daily/')).length
      case 'games': return acts.filter((a) => a.activityType === 'game.play').length
      case 'speaking': return acts.filter((a) => a.activityType === 'speaking.session').length
      case 'lessons': return acts.filter((a) => a.activityType === 'lesson.complete' && isLessonRef(a.reference)).length
      case 'words': return acts.filter((a) => a.activityType === 'vocabulary.add').length
      case 'active-days': return new Set(acts.map((a) => a.localDate)).size
      case 'quizzes': return acts.filter((a) => a.activityType === 'quiz.complete').length
      default: return 0
    }
  }
  const rng = new DotNetRandom(quizSeed(`${userId}|${weekly ? 'w' : 'm'}|${from}`))
  const templates = (weekly ? WEEKLY : MONTHLY).map((x) => ({ x, k: rng.next() })).sort((a, b) => a.k - b.k).map((p) => p.x).slice(0, weekly ? 3 : 2)
  return templates.map(([key, title, target]) => {
    const v = value(key)
    return { key, title, period: weekly ? 'week' : 'month', target, progress: Math.min(v, target), done: v >= target, ends: to }
  })
}

// ---- milestones
async function milestones(userId: string): Promise<Milestone[]> {
  const xp = (await activityOf(userId)).reduce((s, a) => s + a.xpEarned, 0)
  const streak = (await streakOf(userId)).longest
  const wordCount = (await t('vocab').byUser(userId)).filter((v) => !v.deleted).length
  const lessons = (await t('progress').byUser(userId)).filter((p) => p.status === 'Completed' && String(p.contentKey).startsWith('lesson/')).length
  const quizCount = (await t('quizAttempts').byUser(userId)).length
  const speaking = (await t('speakingSessions').byUser(userId)).filter((s) => s.endedAt != null).length
  const games = (await t('gameScores').byUser(userId)).length
  const list: Milestone[] = []
  const add = (key: string, title: (n: string) => string, emoji: string, value: number, ...targets: number[]) => {
    for (const n of targets) list.push({ key: `${key}-${n}`, title: title(n.toLocaleString('en-US')), emoji, target: n, value, reached: value >= n })
  }
  add('xp', (n) => `${n} XP`, '⭐', xp, 100, 500, 1000, 5000, 10000)
  add('streak', (n) => `${n}-day streak`, '🔥', streak, 7, 30, 100)
  add('words', (n) => `${n} words saved`, '📒', wordCount, 25, 100, 300)
  add('lessons', (n) => `${n} lessons completed`, '🎓', lessons, 10, 30, 67)
  add('quizzes', (n) => `${n} quizzes`, '📝', quizCount, 10, 50, 200)
  add('speaking', (n) => `${n} conversations`, '🗣️', speaking, 5, 25)
  add('games', (n) => `${n} games played`, '🎮', games, 10, 100)
  return list
}

route('GET', '/api/challenges', async (c): Promise<Gamification> => {
  const userId = c.uid()
  const now = today()
  const programs: ProgramSummary[] = []
  for (const p of PROGRAMS) programs.push((await programOf(userId, p.slug))!.summary)
  return { programs, weekly: await periodChallenges(userId, now, true), monthly: await periodChallenges(userId, now, false), milestones: await milestones(userId) }
})
route('GET', '/api/challenges/:slug', async (c) => (await programOf(c.uid(), c.params.slug)) ?? fail(404, 'Unknown challenge.'))
route('POST', '/api/challenges/:slug/enrol', async (c) => {
  const userId = c.uid()
  const slug = c.params.slug
  if (!PROGRAMS.some((p) => p.slug === slug)) fail(409, 'Unknown challenge.')
  const mine = await programGoals(userId)
  if (mine.some((g) => g.programSlug === slug && !g.abandoned && !g.completedOn)) fail(409, 'You have already started this challenge.')
  const num = (await goals().all()).reduce((m, g) => Math.max(m, typeof g.num === 'number' ? g.num : 0), 0) + 1
  await goals().put({ id: newId(), userId, num, programSlug: slug, startedOn: today(), completedOn: null, abandoned: false, rewardedDays: [], createdAt: nowIso() })
  return NO_CONTENT
})
route('POST', '/api/challenges/:slug/leave', async (c) => {
  const userId = c.uid()
  const active = (await programGoals(userId)).filter((g) => g.programSlug === c.params.slug && !g.abandoned && !g.completedOn)
  if (!active.length) fail(404, 'You have not started this challenge.')
  for (const g of active) await goals().put({ ...g, abandoned: true })
  return NO_CONTENT
})

// ---- leaderboard (accounts on this device; opt-in; never children)
route('GET', '/api/leaderboard', async (c): Promise<Leaderboard> => {
  const userId = c.uid()
  const period = c.query.get('period') === 'month' ? 'month' : 'week'
  const now = today()
  const from = period === 'month' ? monthStart(now) : weekStart(now)
  const all = await users().all()
  const childIds = new Set(all.filter((u) => u.role === 'Child').map((u) => u.id))
  const me = await profileOf(userId)
  const profiles = await t<ProfileRow>('profiles').all()
  const optedIn = all.filter((u) => !u.isDisabled && !childIds.has(u.id) && profiles.some((p) => p.userId === u.id && p.leaderboardOptIn))
  const xpOf = async (id: string) => (await activityOf(id)).filter((a) => a.localDate >= from).reduce((s, a) => s + a.xpEarned, 0)
  const rows = await Promise.all(optedIn.map(async (u) => ({ displayName: u.displayName, xp: await xpOf(u.id), isMe: u.id === userId })))
  rows.sort((a, b) => b.xp - a.xp || cmp(a.displayName, b.displayName))
  return { period, optedIn: me.leaderboardOptIn, canOptIn: !childIds.has(userId), myXp: await xpOf(userId), rows: rows.map((r, i) => ({ rank: i + 1, ...r })) }
})
route('PUT', '/api/leaderboard/opt-in', async (c) => {
  const userId = c.uid()
  const optIn = c.body?.optIn
  if (typeof optIn !== 'boolean') fail(400, 'optIn is required.')
  if (optIn && (await users().get(userId))?.role === 'Child') fail(403, 'Leaderboards are not available for child accounts.')
  await t<ProfileRow>('profiles').put({ ...(await profileOf(userId)), leaderboardOptIn: optIn })
  return NO_CONTENT
})

// ---- certificates (completion only — never CEFR)
async function certificateCode(userId: string, key: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${userId}|${key}`)))
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase().slice(0, 10)
}
route('GET', '/api/certificates', async (c): Promise<Certificate[]> => {
  const userId = c.uid()
  const name = (await users().get(userId))!.displayName
  const done = new Map<string, string>()
  for (const p of await t('progress').byUser(userId))
    if (p.status === 'Completed' && String(p.contentKey).startsWith('lesson/')) done.set(String(p.contentKey).slice(7), String(p.completedAt ?? nowIso()))
  const list: Certificate[] = []
  for (const l of (await loadCurriculum()).levels) {
    const slugs = l.courses.flatMap((x) => x.lessons.map((s) => s.slug))
    if (!slugs.length || !slugs.every((s) => done.has(s))) continue
    const last = slugs.map((s) => done.get(s)!).sort().pop()!
    const key = `level-${l.slug}`
    list.push({ key, title: `${l.title} level completed`, description: `for completing all ${slugs.length} lessons of the ${l.title} level`, earnedOn: new Date(last).toISOString().slice(0, 10), code: await certificateCode(userId, key), name })
  }
  for (const g of (await programGoals(userId)).filter((x) => x.completedOn).sort((a, b) => a.num - b.num)) {
    const p = PROGRAMS.find((x) => x.slug === g.programSlug)
    if (!p) continue
    const key = `${p.slug}-${g.num}`
    list.push({ key, title: `${p.title} completed`, description: `for completing every day of the ${p.title}`, earnedOn: g.completedOn!, code: await certificateCode(userId, key), name })
  }
  return list.sort((a, b) => cmp(b.earnedOn, a.earnedOn))
})

// =====================================================================================================
// Reports (week | month) and admin statistics — all from real records
// =====================================================================================================
export async function report(userId: string, periodIn: string | null): Promise<Report> {
  const now = today()
  const month = periodIn === 'month'
  const from = month ? monthStart(now) : weekStart(now)
  const prevFrom = month ? addMonths(from, -1) : addDays(from, -7)
  const acts = (await activityOf(userId)).filter((a) => a.localDate >= prevFrom && a.localDate <= now)
  const cur = acts.filter((a) => a.localDate >= from)
  const prev = acts.filter((a) => a.localDate < from)

  const utcFrom = utcWindow(from), utcPrevFrom = utcWindow(prevFrom)
  const responses = (await t('quizResponses').byUser(userId)).filter((r) => !r.selfAssessed && Date.parse(String(r.answeredAt)) >= utcPrevFrom)
  const curR = responses.filter((r) => Date.parse(String(r.answeredAt)) >= utcFrom)
  const prevR = responses.filter((r) => Date.parse(String(r.answeredAt)) < utcFrom)
  const skillOfTopic = (tp: string) => tp.startsWith('grammar/') ? 'grammar' : tp === 'vocabulary' ? 'vocabulary' : tp === 'reading' ? 'reading' : tp === 'listening' ? 'listening' : tp.startsWith('lesson/') ? 'lessons' : 'other'
  const groups = new Map<string, boolean[]>()
  for (const r of curR) { const k = skillOfTopic(String(r.topicKey)); groups.set(k, [...(groups.get(k) ?? []), !!r.isCorrect]) }
  const acc = (xs: boolean[]) => (xs.length === 0 ? 0 : roundEven((100 * xs.filter(Boolean).length) / xs.length))
  const skills = [...groups].map(([skill, xs]) => ({ skill, answered: xs.length, percent: acc(xs) })).sort((a, b) => cmp(a.skill, b.skill))

  const attempts = (await t('quizAttempts').byUser(userId)).filter((a) => Date.parse(String(a.completedAt)) >= utcFrom)
  const gameSeconds = (await t('gameScores').byUser(userId)).filter((g) => String(g.localDate) >= from).reduce((s, g) => s + (Number(g.durationSeconds) || 0), 0)
  const sessions = (await t('speakingSessions').byUser(userId)).filter((s) => Date.parse(String(s.startedAt)) >= utcFrom)
  const speakingSeconds = sessions.reduce((s, x) => s + Math.min(3600, (Date.parse(String(x.lastActivityAt ?? x.startedAt)) - Date.parse(String(x.startedAt))) / 1000), 0)
  const minutes = roundEven((attempts.reduce((s, a) => s + (Number(a.durationSeconds) || 0), 0) + gameSeconds + speakingSeconds) / 60)
  const writing = (await writingTable().byUser(userId)).filter((w) => Date.parse(w.createdAt) >= utcFrom).length
  const achievementsEarned: Achievement[] = (await achievementsOf(userId)).filter((a) => a.earnedAt && Date.parse(a.earnedAt) >= utcFrom)
  const quizKey = (a: Row) => String(a.quizKey)

  const daily = []
  for (let d = from; d <= now; d = addDays(d, 1)) daily.push({ date: d, xp: cur.filter((a) => a.localDate === d).reduce((s, a) => s + a.xpEarned, 0) })
  return {
    period: month ? 'month' : 'week', from, to: now, xp: cur.reduce((s, a) => s + a.xpEarned, 0), previousXp: prev.reduce((s, a) => s + a.xpEarned, 0),
    activeDays: new Set(cur.map((a) => a.localDate)).size, minutes,
    lessonsCompleted: cur.filter((a) => a.activityType === 'lesson.complete' && !!a.reference && (a.reference.startsWith('lesson/') || a.reference.startsWith('grammar/'))).length,
    quizzesTaken: cur.filter((a) => a.activityType === 'quiz.complete').length,
    accuracyPercent: acc(curR.map((r) => !!r.isCorrect)), previousAccuracyPercent: prevR.length === 0 ? null : acc(prevR.map((r) => !!r.isCorrect)), skills,
    wordsSaved: cur.filter((a) => a.activityType === 'vocabulary.add').length, speakingSessions: sessions.filter((s) => Number(s.learnerTurns) > 0).length, writingPieces: writing,
    readingDone: attempts.filter((a) => quizKey(a).startsWith('reading/') || quizKey(a).startsWith('quiz/topic/reading')).length,
    listeningDone: attempts.filter((a) => quizKey(a).startsWith('listening/')).length,
    gamesPlayed: cur.filter((a) => a.activityType === 'game.play').length,
    dailyPracticeDays: new Set(cur.filter((a) => a.activityType === 'quiz.complete' && a.reference?.startsWith('daily/')).map((a) => a.localDate)).size,
    achievementsEarned, daily,
  }
}
route('GET', '/api/reports', async (c) => report(c.uid(), c.query.get('period')))

route('GET', '/api/admin/stats', async (c): Promise<AdminUserStats[]> => {
  await requireAdmin(c.uid())
  const weekAgo = new Date(Date.now() - 7 * DAY_MS).toISOString().slice(0, 10)
  const monthAgo = Date.now() - 30 * DAY_MS
  const all = (await users().all()).sort((a, b) => cmp(a.displayName, b.displayName))
  return Promise.all(all.map(async (u) => {
    const acts = await activityOf(u.id)
    const count = (type: string) => acts.filter((a) => a.activityType === type).length
    const resp = (await t('quizResponses').byUser(u.id)).filter((r) => !r.selfAssessed && Date.parse(String(r.answeredAt)) >= monthAgo)
    const last = acts.length ? acts.map((a) => a.recordedAt).sort().pop()! : null
    return {
      id: u.id, displayName: u.displayName, role: u.role ?? '', lastActive: last,
      xpThisWeek: acts.filter((a) => a.localDate >= weekAgo).reduce((s, a) => s + a.xpEarned, 0), totalXp: acts.reduce((s, a) => s + a.xpEarned, 0),
      streak: (await streakOf(u.id)).current, lessons: count('lesson.complete'), quizzes: count('quiz.complete'),
      accuracy: resp.length === 0 ? null : roundEven((100 * resp.filter((r) => r.isCorrect).length) / resp.length),
      speakingSessions: count('speaking.session'), games: count('game.play'), words: count('vocabulary.add'),
    }
  }))
})

