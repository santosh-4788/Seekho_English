/**
 * Learning content for the in-browser server (GitHub-only mode): curriculum, lessons, Grammar Academy and the
 * English ↔ Hindi dictionary. Port of ContentService, DictionaryService and LessonRecommender; the JSON files in
 * /learning-content are turned into the same rows/DTOs ContentImporter produced (bundled content only — there is
 * no admin upload in this build, so everything is published and Source = "Bundled").
 *
 * Content is loaded lazily (Vite dynamic imports) and cached in module variables.
 *
 * Table row shapes owned here:
 *   lookups      { id, userId, headword, viewedAt, seq }   — dictionary history (newest = highest seq, 200 kept)
 */
import { dashboardExtras, levelIndex, LEVELS, newId, nowIso, profileOf, requireAdmin, today } from './core'
import { fail, NO_CONTENT, route } from './http'
import { t, type Row } from './store'
import type {
  CefrLevel, ContentStatus, Curriculum, DailyChallenge, DictionaryEntry, DictionaryHistoryItem, DictionaryHit, DictionarySearch,
  DictionarySource, DictionaryWord, GrammarSummary, GrammarTopic, Lesson, LessonSummary, Recommendation, WordOfTheDay,
} from '../services/types'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Loader = () => Promise<unknown>
const curriculumFile = import.meta.glob('../../../learning-content/curriculum/curriculum.json', { import: 'default' }) as Record<string, Loader>
const lessonFiles = import.meta.glob('../../../learning-content/curriculum/lessons/*.json', { import: 'default' }) as Record<string, Loader>
const grammarFiles = import.meta.glob('../../../learning-content/grammar/*.json', { import: 'default' }) as Record<string, Loader>
const dictionaryFiles = import.meta.glob('../../../learning-content/dictionary/*.json', { import: 'default' }) as Record<string, Loader>

/** Files in name order, like BundledContent.Load() (ordinal order of resource names). */
const loadAll = (files: Record<string, Loader>) => Promise.all(Object.keys(files).sort().map(async (k) => [k, await files[k]()] as const))
const trunc = (s: string | null | undefined, n: number) => (s == null ? null : s.length > n ? s.slice(0, n) : s)
const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/
const isLevel = (l: unknown): l is CefrLevel => LEVELS.includes(l as CefrLevel)

/** Short content hash (16 hex chars) used by the app to spot stale offline copies — SHA-256 of the compact JSON. */
async function hashOf(doc: unknown) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(doc)))
  return [...new Uint8Array(bytes)].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('')
}

// =====================================================================================================
// Grammar
// =====================================================================================================
let grammarCache: Promise<GrammarTopic[]> | null = null
/** Every grammar topic (with body), in Grammar Academy order. */
export function loadGrammarTopics(): Promise<GrammarTopic[]> {
  grammarCache ??= (async () => {
    const out = new Map<string, GrammarTopic>()
    for (const [, raw] of await loadAll(grammarFiles)) {
      const g = raw as any
      if (!g || typeof g.slug !== 'string' || !SLUG.test(g.slug) || !isLevel(g.level) || typeof g.order !== 'number' || !g.exercises) continue
      out.set(g.slug, {
        slug: g.slug, title: trunc(g.title, 150)!, hindiTitle: trunc(g.hindiTitle, 150)!, category: g.category, level: g.level, order: g.order,
        summary: trunc(g.summary, 500)!, hash: await hashOf(g), body: g,
      })
    }
    return [...out.values()].sort((a, b) => a.order - b.order)
  })()
  return grammarCache
}
const grammarSummary = (g: GrammarTopic): GrammarSummary => ({ slug: g.slug, title: g.title, hindiTitle: g.hindiTitle, category: g.category, level: g.level, order: g.order, summary: g.summary, hash: g.hash })

// =====================================================================================================
// Curriculum + lessons
// =====================================================================================================
interface LessonRow { slug: string; title: string; hindiTitle: string; kind: 'lesson' | 'grammar'; grammarTopic: string | null; minutes: number; hash: string; body: any; courseSlug: string | null; order: number }
interface CourseRow { slug: string; title: string; hindiTitle: string; order: number; levelSlug: string }
interface LevelRow { slug: string; title: string; hindiTitle: string; cefr: CefrLevel; order: number; description: string; hindiDescription: string }
interface Catalogue { levels: LevelRow[]; courses: CourseRow[]; lessons: Map<string, LessonRow>; ordered: LessonRow[] }

let catalogueCache: Promise<Catalogue> | null = null
function catalogue(): Promise<Catalogue> {
  catalogueCache ??= (async () => {
    const [[, cur]] = (await loadAll(curriculumFile)) as unknown as [string, any][]
    const levels: LevelRow[] = []; const courses: CourseRow[] = []
    const placement = new Map<string, { courseSlug: string; order: number }>()
    for (const lf of cur?.levels ?? []) {
      levels.push({ slug: lf.slug, title: lf.title, hindiTitle: lf.hindiTitle, cefr: lf.cefr, order: lf.order ?? 0, description: lf.description, hindiDescription: lf.hindiDescription })
      for (const cf of lf.courses ?? []) {
        courses.push({ slug: cf.slug, title: cf.title, hindiTitle: cf.hindiTitle, order: cf.order ?? 0, levelSlug: lf.slug })
        ;(cf.lessons ?? []).forEach((s: string, i: number) => placement.set(s, { courseSlug: cf.slug, order: i + 1 }))
      }
    }
    levels.sort((a, b) => a.order - b.order)
    courses.sort((a, b) => a.order - b.order)
    const grammarSlugs = new Set((await loadGrammarTopics()).map((g) => g.slug))
    const lessons = new Map<string, LessonRow>()
    for (const [, raw] of await loadAll(lessonFiles)) {
      const l = raw as any
      if (!l || typeof l.slug !== 'string' || !SLUG.test(l.slug) || !(l.minutes >= 1 && l.minutes <= 60)) continue
      if (l.kind !== 'lesson' && l.kind !== 'grammar') continue
      if (l.kind === 'grammar' && !grammarSlugs.has(l.grammarTopic)) continue
      const p = placement.get(l.slug)
      lessons.set(l.slug, {
        slug: l.slug, title: trunc(l.title, 150)!, hindiTitle: trunc(l.hindiTitle, 150)!, kind: l.kind, grammarTopic: l.kind === 'grammar' ? l.grammarTopic : null,
        minutes: l.minutes, hash: await hashOf(l), body: l, courseSlug: p?.courseSlug ?? null, order: p?.order ?? 0,
      })
    }
    // Curriculum order: level order → course order → lesson order (lessons outside the curriculum are left out).
    const levelOrder = new Map(levels.map((l) => [l.slug, l.order]))
    const courseOf = new Map(courses.map((c) => [c.slug, c]))
    const ordered = [...lessons.values()].filter((l) => l.courseSlug && courseOf.has(l.courseSlug)).sort((a, b) => {
      const ca = courseOf.get(a.courseSlug!)!; const cb = courseOf.get(b.courseSlug!)!
      return (levelOrder.get(ca.levelSlug)! - levelOrder.get(cb.levelSlug)!) || (ca.order - cb.order) || (a.order - b.order)
    })
    return { levels, courses, lessons, ordered }
  })()
  return catalogueCache
}

const summaryOf = (l: LessonRow): LessonSummary => ({ slug: l.slug, title: l.title, hindiTitle: l.hindiTitle, kind: l.kind, grammarTopic: l.grammarTopic, minutes: l.minutes, hash: l.hash })

/** The curriculum as the API returned it (levels → courses → lesson summaries). */
export async function loadCurriculum(): Promise<Curriculum> {
  const c = await catalogue()
  return {
    levels: c.levels.map((l) => ({
      slug: l.slug, title: l.title, hindiTitle: l.hindiTitle, cefr: l.cefr, order: l.order, description: l.description, hindiDescription: l.hindiDescription,
      courses: c.courses.filter((x) => x.levelSlug === l.slug).map((x) => ({
        slug: x.slug, title: x.title, hindiTitle: x.hindiTitle, order: x.order,
        lessons: [...c.lessons.values()].filter((s) => s.courseSlug === x.slug).sort((a, b) => a.order - b.order).map(summaryOf),
      })),
    })),
  }
}

/** One lesson with previous/next (curriculum order) and its grammar topic for grammar lessons; null if unknown. */
export async function loadLesson(slug: string): Promise<Lesson | null> {
  const c = await catalogue()
  const l = c.lessons.get(slug)
  if (!l) return null
  const order = c.ordered.map((x) => x.slug)
  const i = order.indexOf(l.slug)
  const course = l.courseSlug ? c.courses.find((x) => x.slug === l.courseSlug) ?? null : null
  const level = course ? c.levels.find((x) => x.slug === course.levelSlug) ?? null : null
  const grammar = l.kind === 'grammar' && l.grammarTopic ? (await loadGrammarTopics()).find((g) => g.slug === l.grammarTopic) ?? null : null
  return {
    slug: l.slug, title: l.title, hindiTitle: l.hindiTitle, kind: l.kind, grammarTopic: l.grammarTopic, minutes: l.minutes, hash: l.hash,
    levelSlug: level?.slug ?? null, levelTitle: level?.title ?? null, courseSlug: course?.slug ?? null, courseTitle: course?.title ?? null,
    previousSlug: i > 0 ? order[i - 1] : null, nextSlug: i >= 0 && i < order.length - 1 ? order[i + 1] : null,
    body: l.body, grammar,
  }
}

export interface OrderedLesson { slug: string; title: string; kind: 'lesson' | 'grammar'; grammarTopic: string | null; cefr: CefrLevel; minutes: number; levelSlug: string; courseSlug: string }
/** Every curriculum lesson in curriculum order (levels → courses → lessons), with its CEFR level and minutes. */
export async function lessonOrder(): Promise<OrderedLesson[]> {
  const c = await catalogue()
  const courseOf = new Map(c.courses.map((x) => [x.slug, x]))
  const levelOf = new Map(c.levels.map((x) => [x.slug, x]))
  return c.ordered.map((l) => {
    const course = courseOf.get(l.courseSlug!)!
    return { slug: l.slug, title: l.title, kind: l.kind, grammarTopic: l.grammarTopic, cefr: levelOf.get(course.levelSlug)!.cefr, minutes: l.minutes, levelSlug: course.levelSlug, courseSlug: course.slug }
  })
}

// =====================================================================================================
// Recommended lessons (LessonRecommender)
// =====================================================================================================
const levelLabel = (l: CefrLevel) => (l === 'PreA1' ? 'Pre-A1' : l)
/** Next unfinished curriculum lessons from `level` upwards, built only from the learner's own progress rows. */
export async function recommendLessons(userId: string, level: string, take: number, reason: string): Promise<Recommendation[]> {
  const done = new Set((await t('progress').byUser(userId)).filter((p) => p.status === 'Completed' && String(p.contentKey).startsWith('lesson/')).map((p) => String(p.contentKey).slice(7)))
  const min = levelIndex(level)
  return (await lessonOrder()).filter((l) => levelIndex(l.cefr) >= min && !done.has(l.slug)).slice(0, take)
    .map((l) => ({ kind: 'lesson', title: l.title, reason: `${reason} · ${levelLabel(l.cefr)} · ${l.minutes} min`, link: `/learn/${l.slug}` }))
}
dashboardExtras.push(async (userId) => ({ recommendedLessons: await recommendLessons(userId, (await profileOf(userId)).currentLevel, 3, 'next in your course') }))

// =====================================================================================================
// Dictionary
// =====================================================================================================
/** Hindi search normalisation (HindiText.Key): nukta removed, ँ → ं, NFC, danda → space, spaces collapsed. */
export function hindiKey(s: string) {
  const d = s.normalize('NFD').replace(/़/g, '').replace(/ँ/g, 'ं')
  return d.normalize('NFC').replace(/।/g, ' ').trim().toLowerCase().replace(/\s+/g, ' ')
}
export const isHindi = (s: string) => /[ऀ-ॿ]/.test(s)

export interface DictRow {
  id: number; headword: string; key: string; sense: number; rank: number; source: string
  translations: { hindi: string; key: string; order: number }[]
  dto: DictionaryEntry
}
let dictCache: Promise<DictRow[]> | null = null
/** All curated entries, normalised like ContentImporter.FromFile (ids in file order, rank restarts per file). */
export function loadDictionary(): Promise<DictRow[]> {
  dictCache ??= (async () => {
    const rows: DictRow[] = []
    let id = 0
    for (const [, raw] of await loadAll(dictionaryFiles)) {
      let rank = 0
      for (const e of ((raw as any)?.entries ?? []) as any[]) {
        if (!e || typeof e.word !== 'string' || !e.word.trim() || typeof e.hindi !== 'string') continue
        const headword = e.word.trim()
        const hindiMeaning = trunc(e.hindi.trim(), 300)
        const hindis = [...new Set([e.hindi, ...(e.hindiAlt ?? [])].filter((h: unknown) => typeof h === 'string' && h.trim()).map((h: string) => h.trim()))]
        const translations = hindis.map((h, order) => ({ hindi: trunc(h, 300)!, key: trunc(hindiKey(h), 300)!, order }))
        const row: DictRow = {
          id: ++id, headword, key: headword.toLowerCase(), sense: e.sense ?? 1, rank: rank++, source: 'Bundled', translations,
          dto: {
            id, headword, sense: e.sense ?? 1, partOfSpeech: e.pos ?? null, ipa: trunc(e.ipa, 100), respelling: trunc(e.respelling, 100), hindiMeaning,
            hindiAlt: translations.map((x) => x.hindi).filter((h) => h !== hindiMeaning),
            definition: trunc(e.definition, 1000), hindiExplanation: trunc(e.hindiExplanation, 1000), level: isLevel(e.level) ? e.level : null,
            formal: trunc(e.formal, 300), informal: trunc(e.informal, 300),
            examples: (e.examples ?? []).map((x: any) => ({ en: trunc(x.en, 500)!, hi: trunc(x.hi, 500) })),
            synonyms: [...new Set<string>(e.synonyms ?? [])].map((w) => trunc(w, 120)!), antonyms: [...new Set<string>(e.antonyms ?? [])].map((w) => trunc(w, 120)!),
            extra: {
              forms: (e.forms ?? []).map((f: any) => ({ label: f.label, form: f.form })),
              idioms: (e.idioms ?? []).map((x: any) => ({ en: x.en, meaning: x.meaning, hi: x.hi ?? null })),
              phrases: (e.phrases ?? []).map((x: any) => ({ en: x.en, hi: x.hi ?? null })),
              related: e.related ?? [],
            },
            source: 'Bundled', curated: true,
          },
        }
        rows.push(row)
      }
    }
    return rows
  })()
  return dictCache
}

// ---- bulk dictionary (FreeDict + Open English WordNet + Wiktionary), published as static chunks under <base>/dict/.
// Loaded one chunk at a time on demand; a missing chunk (404, offline) simply means "no bulk results".
interface BulkEntry { w: string; p: string | null; h: string[]; d: string | null; x: string | null; s: string[]; a: string[]; src: string }
interface BulkMeta { entries: number; sources: { name: string; licence: string; url: string | null; entries: number }[] }
const BULK_RANK = 1000 // same as FreeDict's Rank in ContentImporter: always after curated entries
const BULK_SOURCE: Record<string, string> = { freedict: 'FreeDict', wordnet: 'WordNet', wiktionary: 'Wiktionary' }
const bulkFiles = new Map<string, Promise<unknown>>()
/** GET <base>/dict/<path> (browser HTTP cache + in-memory cache); null when it is missing or the device is offline. */
function bulkFile<T>(path: string): Promise<T | null> {
  if (!bulkFiles.has(path)) {
    const base = (import.meta.env?.BASE_URL ?? '/').replace(/\/?$/, '/')
    bulkFiles.set(path, (async () => {
      try {
        const r = await fetch(`${base}dict/${path}`, { cache: 'force-cache' })
        return r.ok ? await r.json() : null
      } catch { return null }
    })())
  }
  return bulkFiles.get(path) as Promise<T | null>
}
/** en/<first 2 letters>.json — a-z kept, anything else becomes "_" (one letter for one-letter words). */
export const enChunk = (key: string) => [...key.slice(0, 2)].map((ch) => (ch >= 'a' && ch <= 'z' ? ch : '_')).join('')
/** hi/<UTF-16 code of the first character of the Hindi key, 4 hex digits>.json */
export const hiChunk = (key: string) => key.charCodeAt(0).toString(16).padStart(4, '0')

let bulkId = 10_000_000
const bulkRows = new Map<string, Promise<DictRow[]>>()
/** Bulk entries of one en/ chunk as dictionary rows (rank 1000, not curated). */
function bulkChunk(key: string): Promise<DictRow[]> {
  const name = enChunk(key)
  if (!name) return Promise.resolve([])
  if (!bulkRows.has(name)) bulkRows.set(name, bulkFile<BulkEntry[]>(`en/${name}.json`).then((list) => {
    const senses = new Map<string, number>()
    return (Array.isArray(list) ? list : []).filter((e) => e && typeof e.w === 'string' && e.w.trim()).map((e): DictRow => {
      const headword = e.w.trim(); const k = headword.toLowerCase()
      const sense = (senses.get(k) ?? 0) + 1; senses.set(k, sense)
      const h = (e.h ?? []).filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim())
      const source = BULK_SOURCE[e.src] ?? e.src ?? 'Imported'
      const id = ++bulkId
      return {
        id, headword, key: k, sense, rank: BULK_RANK, source, translations: h.map((x, order) => ({ hindi: x, key: hindiKey(x), order })),
        dto: {
          id, headword, sense, partOfSpeech: e.p ?? null, ipa: null, respelling: null, hindiMeaning: h[0] ?? null, hindiAlt: h.slice(1),
          definition: e.d ?? null, hindiExplanation: null, level: null, formal: null, informal: null,
          examples: e.x ? [{ en: e.x, hi: null }] : [], synonyms: e.s ?? [], antonyms: e.a ?? [], extra: null, source, curated: false,
        },
      }
    })
  }))
  return bulkRows.get(name)!
}
const bulkMeta = () => bulkFile<BulkMeta>('meta.json')

const MAX_QUERY = 60
const HISTORY_KEPT = 200
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
const hit = (r: DictRow): DictionaryHit => ({ headword: r.headword, partOfSpeech: r.dto.partOfSpeech, hindiMeaning: r.dto.hindiMeaning, level: r.dto.level, curated: r.dto.curated })
const firstPerKey = <T>(rows: T[], key: (r: T) => string) => { const seen = new Set<string>(); return rows.filter((r) => { const k = key(r); if (seen.has(k)) return false; seen.add(k); return true }) }

/** Same results as DictionarySearchAsync. Matching is literal (no wildcards): exact or prefix, then "contains". */
export async function searchDictionary(query: string | null, limitIn: number): Promise<DictionarySearch> {
  let q = (query ?? '').trim()
  if (q.length > MAX_QUERY) q = q.slice(0, MAX_QUERY)
  const limit = Math.min(50, Math.max(1, Number.isFinite(limitIn) ? Math.trunc(limitIn) : 20))
  if (!q) return { direction: 'en', query: q, results: [] }
  const curated = await loadDictionary()

  if (isHindi(q)) {
    const key = hindiKey(q)
    if (!key) return { direction: 'hi', query: q, results: [] }
    // Candidates: curated translations + the bulk Hindi index (hindiKey → English headwords), ranked like the server.
    type Cand = { hk: string; order: number; rank: number; headKey: string; row: DictRow | null }
    const cands: Cand[] = curated.flatMap((e) => e.translations.filter((x) => x.key.startsWith(key)).map((x) => ({ hk: x.key, order: x.order, rank: e.rank, headKey: e.key, row: e })))
    const index = await bulkFile<Record<string, string[]>>(`hi/${hiChunk(key)}.json`)
    if (index && typeof index === 'object')
      for (const [hk, words] of Object.entries(index))
        if (hk.startsWith(key) && Array.isArray(words)) words.forEach((w, order) => { if (typeof w === 'string' && w.trim()) cands.push({ hk, order, rank: BULK_RANK, headKey: w.trim().toLowerCase(), row: null }) })
    const top = firstPerKey(cands.sort((a, b) => (Number(a.hk !== key) - Number(b.hk !== key)) || (a.rank - b.rank) || (a.order - b.order) || (a.hk.length - b.hk.length)).slice(0, limit * 6), (c) => c.headKey).slice(0, limit)
    const results: DictionaryHit[] = []
    for (const c of top) {
      // Bulk headwords: show the entry that carries this Hindi meaning (else the first sense of the word).
      const row = c.row ?? (await (async () => { const rows = (await bulkChunk(c.headKey)).filter((e) => e.key === c.headKey); return rows.find((e) => e.translations.some((x) => x.key === c.hk)) ?? rows[0] ?? null })())
      if (row) results.push(hit(row))
    }
    return { direction: 'hi', query: q, results }
  }

  const k = q.toLowerCase()
  const all = [...curated, ...(await bulkChunk(k))]
  const found = all.filter((e) => e.key.startsWith(k))
    .sort((a, b) => (Number(a.key !== k) - Number(b.key !== k)) || (Number(a.rank >= 1000) - Number(b.rank >= 1000)) || (a.key.length - b.key.length) || cmp(a.key, b.key) || (a.rank - b.rank))
    .slice(0, limit * 4)
  if (found.length < limit && k.length >= 3)
    found.push(...all.filter((e) => e.key.includes(k) && !e.key.startsWith(k)).sort((a, b) => (a.rank - b.rank) || (a.key.length - b.key.length)).slice(0, limit * 2))
  return { direction: 'en', query: q, results: firstPerKey(found, (r) => r.key).slice(0, limit).map(hit) }
}

interface LookupRow extends Row { userId: string; headword: string; viewedAt: string; seq: number }
const lookups = () => t<LookupRow>('lookups')

/** Every entry for a headword (rank, then sense). Records the lookup in the user's history when userId is given. */
export async function dictionaryWord(headword: string, userId: string | null): Promise<DictionaryWord | null> {
  const key = headword.trim().toLowerCase()
  if (key.length === 0 || key.length > 120) return null
  const entries = [...(await loadDictionary()), ...(await bulkChunk(key))].filter((e) => e.key === key).sort((a, b) => (a.rank - b.rank) || (a.sense - b.sense))
  if (!entries.length) return null
  if (userId) {
    const mine = (await lookups().byUser(userId)).sort((a, b) => b.seq - a.seq)
    await lookups().put({ id: newId(), userId, headword: entries[0].headword, viewedAt: nowIso(), seq: (mine[0]?.seq ?? 0) + 1 })
    for (const stale of mine.slice(HISTORY_KEPT - 1)) await lookups().del(stale.id)
  }
  return { headword: entries[0].headword, entries: entries.map((e) => e.dto) }
}

/** The learner's calendar day in their profile time zone (falls back to this device's day). */
async function learnerDay(userId: string) {
  const tz = (await profileOf(userId)).timeZone
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()) } catch { return today() }
}
/** DateOnly.DayNumber: days since 0001-01-01. */
const dayNumber = (day: string) => { const [y, m, d] = day.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 86400000) + 719162 }

/** System.Random(seed) as .NET implements it for seeded instances (Knuth subtractive generator), so the daily challenge matches the server's. */
export class DotNetRandom {
  private seeds = new Array<number>(56).fill(0)
  private inext = 0
  private inextp = 21
  constructor(seed: number) {
    const MBIG = 2147483647
    const sub = seed === -2147483648 ? MBIG : Math.abs(seed)
    let mj = 161803398 - sub
    this.seeds[55] = mj
    let mk = 1; let ii = 0
    for (let i = 1; i < 55; i++) {
      if ((ii += 21) >= 55) ii -= 55
      this.seeds[ii] = mk
      mk = mj - mk; if (mk < 0) mk += MBIG
      mj = this.seeds[ii]
    }
    for (let k = 1; k < 5; k++)
      for (let i = 1; i < 56; i++) {
        let n = i + 30; if (n >= 55) n -= 55
        this.seeds[i] -= this.seeds[1 + n]; if (this.seeds[i] < 0) this.seeds[i] += MBIG
      }
  }
  next(): number {
    const MBIG = 2147483647
    let a = this.inext + 1; if (a >= 56) a = 1
    let b = this.inextp + 1; if (b >= 56) b = 1
    let r = this.seeds[a] - this.seeds[b]
    if (r === MBIG) r--
    if (r < 0) r += MBIG
    this.seeds[a] = r; this.inext = a; this.inextp = b
    return r
  }
}
/** LINQ OrderBy(_ => rng.Next()): one key per element, drawn in order, then a stable sort. */
const shuffle = <T>(items: T[], rng: DotNetRandom) => items.map((v) => ({ v, k: rng.next() })).sort((a, b) => a.k - b.k).map((x) => x.v)

const bundledSorted = async () => (await loadDictionary()).filter((e) => e.source === 'Bundled').sort((a, b) => cmp(a.key, b.key) || (a.sense - b.sense))

/** Five words for today: the word of the day plus four more, the same all day for this learner. */
export async function wordsOfTheDay(userId: string, n = 5): Promise<{ date: string; entries: DictionaryEntry[] }> {
  const date = await learnerDay(userId)
  const rows = await bundledSorted()
  const out: DictionaryEntry[] = []
  const seen = new Set<string>()
  for (let k = 0; out.length < Math.min(n, rows.length) && k < n * 20; k++) {
    const e = rows[(dayNumber(date) * 7919 + k * 104729) % rows.length]
    if (seen.has(e.key)) continue
    seen.add(e.key); out.push(e.dto)
  }
  return { date, entries: out }
}

export async function wordOfTheDay(userId: string): Promise<WordOfTheDay | null> {
  const date = await learnerDay(userId)
  const rows = await bundledSorted()
  if (!rows.length) return null
  return { date, entry: rows[(dayNumber(date) * 7919) % rows.length].dto }
}

export async function dailyChallenge(userId: string): Promise<DailyChallenge | null> {
  const date = await learnerDay(userId)
  const pool = (await bundledSorted()).filter((e) => e.dto.hindiMeaning != null).map((e) => ({ headword: e.headword, hindi: e.dto.hindiMeaning!, definition: e.dto.definition }))
  const meanings = [...new Set(pool.map((p) => p.hindi))]
  if (pool.length < 5 || meanings.length < 4) return null
  const rng = new DotNetRandom(dayNumber(date))
  const picked = firstPerKey(shuffle(pool, rng), (p) => p.headword).slice(0, 5)
  const questions = picked.map((p) => {
    const options = shuffle([...shuffle(meanings.filter((m) => m !== p.hindi), rng).slice(0, 3), p.hindi], rng)
    return {
      headword: p.headword, prompt: `What does “${p.headword}” mean?`, options, answer: options.indexOf(p.hindi),
      explanation: `${p.headword} = ${p.hindi}` + (p.definition == null ? '' : ` — ${p.definition}`),
    }
  })
  return { date, quizKey: `dictionary/daily/${date}`, questions }
}

export async function dictionarySources(): Promise<DictionarySource[]> {
  const n = (await loadDictionary()).length
  const out: DictionarySource[] = n ? [{ name: 'Seekho English curated dictionary', entries: n, licence: 'Original content of this portal', note: 'Full entries: pronunciation, examples, synonyms, idioms.' }] : []
  const meta = await bulkMeta()
  for (const s of Array.isArray(meta?.sources) ? meta!.sources : [])
    out.push({ name: s.name, entries: s.entries, licence: s.licence, note: ['Basic entries; quality varies. Curated entries are shown first.', s.url].filter(Boolean).join(' ') })
  return out
}

// =====================================================================================================
// Routes (all signed-in only, like the [Authorize] controllers)
// =====================================================================================================
route('GET', '/api/curriculum', async (c) => { c.uid(); return loadCurriculum() })
route('GET', '/api/lessons/:slug', async (c) => { c.uid(); return (await loadLesson(c.params.slug)) ?? fail(404, 'Lesson not found.') })
route('GET', '/api/grammar', async (c) => { c.uid(); return (await loadGrammarTopics()).map(grammarSummary) })
route('GET', '/api/grammar/:slug', async (c) => { c.uid(); return (await loadGrammarTopics()).find((g) => g.slug === c.params.slug) ?? fail(404, 'Grammar topic not found.') })

route('GET', '/api/dictionary/search', async (c) => { c.uid(); return searchDictionary(c.query.get('q'), c.query.has('limit') ? Number(c.query.get('limit')) : 20) })
route('GET', '/api/dictionary/words/:headword', async (c) => {
  const userId = c.uid()
  const record = (c.query.get('record') ?? 'true').toLowerCase() !== 'false'
  return (await dictionaryWord(c.params.headword, record ? userId : null)) ?? fail(404, 'Word not found.')
})
route('GET', '/api/dictionary/history', async (c): Promise<DictionaryHistoryItem[]> => {
  const rows = (await lookups().byUser(c.uid())).sort((a, b) => b.seq - a.seq).slice(0, HISTORY_KEPT)
  return firstPerKey(rows, (h) => h.headword.toLowerCase()).slice(0, 30).map((h) => ({ headword: h.headword, viewedAt: h.viewedAt }))
})
route('DELETE', '/api/dictionary/history', async (c) => {
  for (const r of await lookups().byUser(c.uid())) await lookups().del(r.id)
  return NO_CONTENT
})
route('GET', '/api/dictionary/word-of-the-day', async (c) => (await wordOfTheDay(c.uid())) ?? fail(404, 'No word of the day.'))
route('GET', '/api/dictionary/daily-challenge', async (c) => (await dailyChallenge(c.uid())) ?? fail(404, 'No challenge today.'))
route('GET', '/api/dictionary/sources', async (c) => { c.uid(); return dictionarySources() })
route('GET', '/api/dictionary/curated', async (c) => { c.uid(); return (await bundledSorted()).map((e) => e.dto) })

// ---- admin: read-only summary; content is compiled into the site, so nothing can be imported or hidden here.
route('GET', '/api/admin/content', async (c): Promise<ContentStatus> => {
  await requireAdmin(c.uid())
  const cat = await catalogue()
  const grammar = await loadGrammarTopics()
  const courseOf = new Map(cat.courses.map((x) => [x.slug, x]))
  const levelOrder = new Map(cat.levels.map((l) => [l.slug, l.order]))
  // Same order as the server: lessons outside the curriculum (no course) first, then level → course → lesson order.
  const lessons = [...cat.lessons.values()].sort((a, b) => {
    const ca = a.courseSlug ? courseOf.get(a.courseSlug) : undefined; const cb = b.courseSlug ? courseOf.get(b.courseSlug) : undefined
    if (!ca || !cb) return Number(!!ca) - Number(!!cb)
    return (levelOrder.get(ca.levelSlug)! - levelOrder.get(cb.levelSlug)!) || (ca.order - cb.order) || (a.order - b.order)
  })
  return {
    levels: cat.levels.length, courses: cat.courses.length, lessons: lessons.length, hiddenLessons: 0, grammarTopics: grammar.length, hiddenGrammarTopics: 0,
    dictionary: await dictionarySources(), recentImports: [],
    lessonItems: lessons.map((l) => ({ slug: l.slug, title: l.title, source: 'Bundled', isPublished: true, group: l.courseSlug ? courseOf.get(l.courseSlug)?.title ?? null : null })),
    grammarItems: grammar.map((g) => ({ slug: g.slug, title: g.title, source: 'Bundled', isPublished: true, group: g.level })),
  }
})
const NOT_HERE = 'Not available in the GitHub version: content is built into the site.'
for (const [method, path] of [
  ['POST', '/api/admin/content/reimport'], ['POST', '/api/admin/content/upload'], ['POST', '/api/admin/content/dictionary-csv'], ['POST', '/api/admin/content/freedict'],
  ['PUT', '/api/admin/content/lessons/:slug/published'], ['PUT', '/api/admin/content/grammar/:slug/published'],
] as const) route(method, path, async (c) => { await requireAdmin(c.uid()); return fail(400, NOT_HERE) })
