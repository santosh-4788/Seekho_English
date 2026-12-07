/**
 * Content used by the games module of the in-browser server (GitHub-only mode): kids content, the curated
 * dictionary and a question bank built the same way the server's QuestionBank builds it (authored question
 * files + questions derived from the Grammar Academy, lesson quizzes/practice and the dictionary), plus a port of
 * QuizService.PickAsync. Everything is loaded lazily from ../learning-content and cached in memory.
 *
 * Differences from the server (do not affect behaviour the UI relies on):
 *  - Seeds/mixing use a 32-bit FNV-1a hash instead of SHA-256 (synchronous in the browser), and shuffles use the
 *    mulberry32 generator from features/games instead of .NET's System.Random. Results are still deterministic for
 *    a given seed, so the daily challenge is the same for everyone on this device on a given day.
 *  - Reading/listening passage questions are not loaded (games never use them).
 */
import { seeded } from '../features/games/games'
import type { CefrLevel, Difficulty, KidsContent, Question, QuestionType } from '../services/types'
import { LEVELS, levelIndex } from './core'

// ------------------------------------------------------------------ hashing / random
/** Stable 32-bit signed hash of a string (stand-in for the server's SHA-256 based Seed). */
export function seedOf(s: string): number {
  let h = 0x811c9dc5
  const bytes = new TextEncoder().encode(s)
  for (const b of bytes) { h ^= b; h = Math.imul(h, 0x01000193) }
  return h | 0
}
/** Like .NET's `new Random(seed)`: next() returns a non-negative int. */
export function rngOf(seed: number) {
  const r = seeded(seed)
  return { next: () => Math.floor(r() * 2147483647) }
}
/** LINQ `OrderBy(_ => rng.Next())` (stable). */
export function orderRandom<T>(items: readonly T[], rng: { next(): number }): T[] {
  return items.map((x) => ({ x, k: rng.next() })).sort((a, b) => a.k - b.k).map((p) => p.x)
}

// ------------------------------------------------------------------ raw content (lazy)
const kidsFiles = import.meta.glob<unknown>('../../../learning-content/kids/*.json', { import: 'default' })
const dictFiles = import.meta.glob<unknown>('../../../learning-content/dictionary/*.json', { import: 'default' })
const grammarFiles = import.meta.glob<unknown>('../../../learning-content/grammar/*.json', { import: 'default' })
const questionFiles = import.meta.glob<unknown>('../../../learning-content/questions/*.json', { import: 'default' })
const lessonFiles = import.meta.glob<unknown>('../../../learning-content/curriculum/lessons/*.json', { import: 'default' })
const curriculumFile = () => import('../../../learning-content/curriculum/curriculum.json').then((m) => m.default as unknown)

const loadAll = async (files: Record<string, () => Promise<unknown>>) =>
  Promise.all(Object.keys(files).sort().map((k) => files[k]())) as Promise<any[]> // eslint-disable-line @typescript-eslint/no-explicit-any

// ------------------------------------------------------------------ kids
let kidsP: Promise<KidsContent> | null = null
/** Kids content in the exact KidsContentDto shape. */
export function kids(): Promise<KidsContent> {
  kidsP ??= (async () => {
    const files = await loadAll(kidsFiles)
    const k = files[0] ?? {}
    const line = (l: { en: string; hi: string }) => ({ en: l.en, hi: l.hi })
    const m = k.mascot ?? { name: 'Mitthu', hindiName: 'मिट्ठू', kind: 'parrot' }
    return {
      mascot: { name: m.name, hindiName: m.hindiName, kind: m.kind, greetings: (m.greetings ?? []).map(line), praise: (m.praise ?? []).map(line), encourage: (m.encourage ?? []).map(line) },
      themes: (k.themes ?? []).map((t: any) => ({ // eslint-disable-line @typescript-eslint/no-explicit-any
        slug: t.slug, title: t.title, hindiTitle: t.hindiTitle, emoji: t.emoji, ages: t.ages, pictureGames: t.pictureGames !== false,
        // color (real colour swatch) and shape (drawn shape) are optional and must be passed through
        items: (t.items ?? []).map((i: any) => ({ word: i.word, emoji: i.emoji, hindi: i.hindi, sentence: i.sentence, ...(i.color ? { color: i.color } : {}), ...(i.shape ? { shape: i.shape } : {}) })), // eslint-disable-line @typescript-eslint/no-explicit-any
      })),
      stories: (k.stories ?? []).map((s: any) => ({ // eslint-disable-line @typescript-eslint/no-explicit-any
        slug: s.slug, title: s.title, hindiTitle: s.hindiTitle, ages: s.ages, emoji: s.emoji,
        pages: (s.pages ?? []).map((p: any) => ({ emoji: p.emoji, text: p.text, hindi: p.hindi })), // eslint-disable-line @typescript-eslint/no-explicit-any
        questions: (s.questions ?? []).map((q: any) => ({ question: q.question, options: q.options, answer: q.answer })), // eslint-disable-line @typescript-eslint/no-explicit-any
      })),
      stickers: (k.stickers ?? []).map((s: any) => ({ slug: s.slug, emoji: s.emoji, name: s.name, stars: s.stars })), // eslint-disable-line @typescript-eslint/no-explicit-any
    }
  })()
  return kidsP
}

// ------------------------------------------------------------------ dictionary
export interface DictWord {
  headword: string; key: string; partOfSpeech: string | null; hindiMeaning: string | null; definition: string | null; level: CefrLevel | null
  examples: string[]; synonyms: string[]; antonyms: string[]
}
let dictP: Promise<DictWord[]> | null = null
/** Curated (bundled) dictionary entries, one per headword (sense 1). */
export function dictionary(): Promise<DictWord[]> {
  dictP ??= (async () => {
    const out = new Map<string, DictWord>()
    for (const f of await loadAll(dictFiles)) {
      for (const e of f.entries ?? []) {
        const headword = String(e.word ?? '').trim()
        const key = headword.toLowerCase()
        if (!headword || out.has(key)) continue
        out.set(key, {
          headword, key, partOfSpeech: e.pos ?? null, hindiMeaning: e.hindi ?? null, definition: e.definition ?? null,
          level: LEVELS.includes(e.level) ? e.level : null, examples: (e.examples ?? []).map((x: { en: string }) => x.en),
          synonyms: e.synonyms ?? [], antonyms: e.antonyms ?? [],
        })
      }
    }
    return [...out.values()]
  })()
  return dictP
}

// ------------------------------------------------------------------ question bank
const GENERAL_TOPICS = ['vocabulary', 'sentence-formation', 'translation', 'conversation', 'reading', 'listening', 'writing', 'speaking']
const isHindi = (s: string) => /[ऀ-ॿ]/.test(s)
const difficultyFor = (l: CefrLevel): Difficulty => (levelIndex(l) <= levelIndex('A2') ? 'Easy' : levelIndex(l) <= levelIndex('B1') ? 'Medium' : 'Hard')
const typeName = (t: string) => (t ? (t[0].toUpperCase() + t.slice(1)) as QuestionType : ('' as QuestionType))
const diffName = (d: string | undefined) => (d ? (d[0].toUpperCase() + d.slice(1).toLowerCase()) as Difficulty : null)
const answerText = (a: unknown) => (a == null ? '' : typeof a === 'string' ? a : typeof a === 'boolean' ? String(a) : typeof a === 'number' ? String(a) : JSON.stringify(a))
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/^-+|-+$/g, '')
const keyOf = (prefix: string, slug: string, id: string | undefined) => `${prefix}-${slug}-${id ?? 'x'}`.slice(0, 80)

interface Item {
  key: string; type: QuestionType; topic: string | null; level: CefrLevel | null; difficulty: Difficulty | null; prompt: string; promptHindi?: string | null
  answer: string; options?: string[] | null; accept?: string[] | null; pairs?: [string, string][] | null; segments?: string[] | null; mistake?: number | null
  checklist?: string[] | null; minWords?: number | null; autoGrade?: boolean | null; explanation?: string | null; explanationHindi?: string | null
}

/** QuestionValidator.Validate (files and derived questions alike). */
function problems(q: Item, topicExists: (t: string) => boolean): boolean {
  if (!q.key || q.key.length > 80 || !/^[a-z0-9][a-z0-9-]*$/.test(q.key)) return true
  if (!q.topic || !(GENERAL_TOPICS.includes(q.topic) || topicExists(q.topic))) return true
  if (!q.level || !q.difficulty) return true
  if (!q.prompt?.trim() || q.prompt.length > 2000) return true
  const a = q.answer
  switch (q.type) {
    case 'Mcq': {
      const o = q.options ?? []
      if (o.length < 2 || o.length > 5 || o.some((x) => !x?.trim()) || new Set(o.map((x) => x.trim())).size !== o.length) return true
      const i = /^-?\d+$/.test(a) ? Number(a) : -1
      if (i < 0 || i >= o.length) return true
      break
    }
    case 'TrueFalse': if (a !== 'true' && a !== 'false') return true; break
    case 'Match': {
      const p = q.pairs ?? []
      if (p.length < 3 || p.length > 6 || p.some((x) => x.length !== 2 || x.some((y) => !y?.trim()))) return true
      if (new Set(p.map((x) => x[0])).size !== p.length || new Set(p.map((x) => x[1])).size !== p.length) return true
      break
    }
    case 'FindMistake': {
      const s = q.segments ?? []
      if (s.length < 3 || s.some((x) => !x?.trim())) return true
      if (q.mistake == null || q.mistake < 0 || q.mistake >= s.length) return true
      if (!a.trim() || a === s[q.mistake]) return true
      break
    }
    case 'FillBlank': if (q.prompt.split('___').length !== 2 || !a.trim()) return true; break
    case 'Rearrange': { const w = a.split(' ').filter(Boolean).length; if (w < 3 || w > 16) return true; break }
    case 'TranslateHiEn': if (!isHindi(q.prompt) || !a.trim()) return true; break
    case 'TranslateEnHi': if (!isHindi(a)) return true; break
    default: if (!a.trim()) return true
  }
  return a.length > 4000
}

const toDto = (q: Item): Question => ({
  key: q.key, type: q.type, topic: q.topic ?? 'reading', level: q.level ?? 'A1', difficulty: q.difficulty ?? 'Medium', prompt: q.prompt.trim(),
  promptHindi: q.promptHindi?.trim() ? q.promptHindi.trim() : null, options: (q.options ?? []).map((o) => o.trim()), answer: q.answer.trim(),
  accept: q.accept?.length ? q.accept : [], pairs: q.pairs ?? [], segments: q.segments ?? [], mistake: q.mistake ?? null, checklist: q.checklist ?? [],
  minWords: q.minWords ?? null, autoGrade: q.autoGrade === true, explanation: q.explanation ?? null, explanationHindi: q.explanationHindi ?? null, passage: null,
})

let bankP: Promise<Question[]> | null = null
/** Every active (non-passage) question, keyed like the server's bank. */
export function questionBank(): Promise<Question[]> {
  bankP ??= (async () => {
    const items: Item[] = []
    // authored files
    for (const f of await loadAll(questionFiles)) {
      for (const q of f.questions ?? []) {
        items.push({
          key: q.key, type: typeName(q.type), topic: q.topic ?? null, level: LEVELS.includes(q.level) ? q.level : null, difficulty: diffName(q.difficulty),
          prompt: String(q.prompt ?? ''), promptHindi: q.promptHindi, answer: answerText(q.answer), options: q.options, accept: q.accept, pairs: q.pairs,
          segments: q.segments, mistake: q.mistake, checklist: q.checklist, minWords: q.minWords, autoGrade: q.autoGrade, explanation: q.explanation, explanationHindi: q.explanationHindi,
        })
      }
    }
    // grammar academy
    const grammar = await loadAll(grammarFiles)
    const grammarSlugs = new Set<string>(grammar.map((g) => g.slug))
    for (const g of grammar) {
      const ex = g.exercises ?? {}
      const topic = `grammar/${g.slug}`
      for (const m of ex.mcq ?? [])
        items.push({ key: keyOf('g', g.slug, m.id), type: 'Mcq', topic, level: g.level, difficulty: 'Medium', prompt: m.question ?? '', answer: answerText(m.answer), options: m.options, explanation: m.explanation, explanationHindi: m.explanationHindi })
      for (const f of ex.fillBlank ?? [])
        items.push({ key: keyOf('g', g.slug, f.id), type: 'FillBlank', topic, level: g.level, difficulty: 'Medium', prompt: f.sentence ?? '', promptHindi: f.hint ? `Hint: ${f.hint}` : null, answer: answerText(f.answer), accept: f.accept, explanation: f.explanation })
      for (const c of ex.correction ?? [])
        items.push({ key: keyOf('g', g.slug, c.id), type: 'Correction', topic, level: g.level, difficulty: 'Medium', prompt: c.incorrect ?? '', answer: answerText(c.correct), accept: c.accept, explanation: c.explanation })
    }
    // lessons (only those placed in a course)
    const curriculum = (await curriculumFile()) as { levels: { cefr: CefrLevel; courses: { lessons: string[] }[] }[] }
    const lessonLevel = new Map<string, CefrLevel>()
    for (const lv of curriculum.levels) for (const c of lv.courses) for (const s of c.lessons) if (!lessonLevel.has(s)) lessonLevel.set(s, lv.cefr)
    const lessons = await loadAll(lessonFiles)
    const lessonSlugs = new Set<string>(lessons.map((l) => l.slug))
    for (const l of lessons) {
      const level = lessonLevel.get(l.slug)
      if (!level || (l.kind ?? 'lesson') !== 'lesson') continue
      const topic = `lesson/${l.slug}`
      for (const m of l.quiz ?? [])
        items.push({ key: keyOf('l', l.slug, m.id), type: 'Mcq', topic, level, difficulty: difficultyFor(level), prompt: m.question ?? '', answer: answerText(m.answer), options: m.options, explanation: m.explanation, explanationHindi: m.explanationHindi })
      for (const p of l.practice ?? []) {
        const prompt = String(p.prompt ?? ''); const answer = String(p.answer ?? '')
        const type: QuestionType = isHindi(answer) ? 'TranslateEnHi' : p.type === 'translate' && isHindi(prompt) ? 'TranslateHiEn' : prompt.split('___').length === 2 ? 'FillBlank' : 'QuestionAnswer'
        items.push({ key: keyOf('l', l.slug, p.id), type, topic, level, difficulty: difficultyFor(level), prompt, answer, accept: p.accept, explanation: p.explanation, autoGrade: type === 'QuestionAnswer' ? true : null })
      }
    }
    // dictionary: meaning and reverse questions with same-part-of-speech distractors
    const entries = (await dictionary()).filter((e) => e.hindiMeaning).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    for (const e of entries) {
      const slug = slugify(e.headword)
      if (!slug) continue
      const level = e.level ?? 'A2'
      const seen = new Set<string>()
      const others = entries.filter((o) => o.headword !== e.headword && o.hindiMeaning !== e.hindiMeaning)
        .map((o) => ({ o, a: o.partOfSpeech === e.partOfSpeech ? 0 : 1, b: seedOf(e.headword + o.headword) }))
        .sort((x, y) => x.a - y.a || x.b - y.b).map((x) => x.o)
        .filter((o) => (seen.has(o.hindiMeaning!) ? false : (seen.add(o.hindiMeaning!), true))).slice(0, 3)
      if (others.length < 3) continue
      const explanation = `${e.headword} (${e.partOfSpeech}) = ${e.hindiMeaning}.` + (e.definition == null ? '' : ` ${e.definition}.`)
      const shuffle = (xs: string[], seed: string) => xs.map((x) => ({ x, k: seedOf(seed + '|' + x) })).sort((a, b) => a.k - b.k).map((p) => p.x)
      const meanings = shuffle([...others.map((o) => o.hindiMeaning!), e.hindiMeaning!], e.headword)
      items.push({ key: `v-${slug}`, type: 'Mcq', topic: 'vocabulary', level, difficulty: difficultyFor(level), prompt: `What does “${e.headword}” mean?`, answer: String(meanings.indexOf(e.hindiMeaning!)), options: meanings, explanation })
      const words = shuffle([...others.map((o) => o.headword), e.headword], e.headword + '#r')
      items.push({ key: `vr-${slug}`, type: 'Mcq', topic: 'vocabulary', level, difficulty: difficultyFor(level), prompt: `Which English word means “${e.hindiMeaning}”?`, answer: String(words.indexOf(e.headword)), options: words, explanation })
    }
    // validate + dedupe (first key wins)
    const topicExists = (t: string) => (t.startsWith('grammar/') && grammarSlugs.has(t.slice(8))) || (t.startsWith('lesson/') && lessonSlugs.has(t.slice(7)))
    const keys = new Set<string>()
    const out: Question[] = []
    for (const q of items) {
      if (keys.has(q.key)) continue
      if (problems(q, topicExists)) continue
      keys.add(q.key)
      out.push(toDto(q))
    }
    return out
  })()
  return bankP
}

// ------------------------------------------------------------------ QuizService.PickAsync
export const AUTO_TYPES: QuestionType[] = ['Mcq', 'TrueFalse', 'FillBlank', 'Match', 'Rearrange', 'Correction', 'FindMistake', 'TranslateHiEn', 'Dictation']
export interface Pick { types: QuestionType[] | null; level: CefrLevel; spread: number; difficulty: Difficulty | null; count: number; seed: number; topics?: string[]; topicPrefix?: string; exclude?: Set<string>; autoOnly?: boolean }

/**
 * Picks questions: level window first (exact level preferred, widening when there are too few), types and topics
 * mixed round-robin so none dominates, deterministic for a given seed.
 */
export async function pickQuestions(p: Pick): Promise<Question[]> {
  if (p.count <= 0) return []
  let rows = await questionBank()
  if (p.types) rows = rows.filter((x) => p.types!.includes(x.type))
  if (p.topics?.length) rows = rows.filter((x) => p.topics!.includes(x.topic))
  if (p.topicPrefix) rows = rows.filter((x) => x.topic.startsWith(p.topicPrefix!))
  if (p.autoOnly ?? true) rows = rows.filter((r) => r.type !== 'QuestionAnswer' || r.autoGrade)
  if (p.exclude?.size) rows = rows.filter((r) => !p.exclude!.has(r.key))

  const rng = rngOf(p.seed)
  const target = levelIndex(p.level)
  const chosen: Question[] = []
  const chosenKeys = new Set<string>()
  for (let spread = p.spread; spread <= 6 && chosen.length < p.count; spread++) {
    const window = rows.filter((r) => Math.abs(levelIndex(r.level) - target) <= spread && !chosenKeys.has(r.key))
      .map((r) => ({ r, a: r.level === p.level ? 0 : 1, b: p.difficulty && r.difficulty === p.difficulty ? 0 : 1, c: rng.next() }))
      .sort((x, y) => x.a - y.a || x.b - y.b || x.c - y.c).map((x) => x.r)
    const groupBy = <K>(xs: Question[], k: (q: Question) => K) => {
      const m = new Map<K, Question[]>()
      for (const x of xs) { const key = k(x); const g = m.get(key); if (g) g.push(x); else m.set(key, [x]) }
      return [...m.values()]
    }
    const byType = orderRandom(groupBy(window, (r) => r.type), rng).map((group) => {
      const topics = orderRandom(groupBy(group, (r) => r.topic).map((g) => [...g]), rng)
      const interleaved: Question[] = []
      while (topics.some((q) => q.length > 0)) for (const q of topics) if (q.length > 0) interleaved.push(q.shift()!)
      return interleaved
    })
    while (chosen.length < p.count && byType.some((b) => b.length > 0)) {
      for (const b of byType) {
        if (b.length === 0) continue
        const q = b.shift()!
        chosen.push(q); chosenKeys.add(q.key)
        if (chosen.length >= p.count) break
      }
    }
  }
  return chosen
}
