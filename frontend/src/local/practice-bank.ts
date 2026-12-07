/**
 * The practice question bank for the in-browser server — a port of backend QuestionBank.cs (ImportBundledAsync +
 * DeriveAsync) and the selection helpers of QuizService.cs (Seed, Mix, PickAsync).
 *
 * Sources, in the same order the server inserts them: reading passages, listening exercises, authored question files
 * (learning-content/questions/*.json), then questions derived from the Grammar Academy, lessons (quiz + practice) and
 * the curated dictionary ("v-<slug>" / "vr-<slug>"). Every item is validated with the server's QuestionValidator
 * rules; invalid or duplicate items are left out (see bankProblems()).
 */
import { grade } from '../features/quiz/grading'
import type { CefrLevel, Difficulty, Passage, Question, QuestionType } from '../services/types'
import { LEVELS, levelIndex } from './core'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any

// ------------------------------------------------------------------ content (lazy, cached)
const questionFiles = import.meta.glob('../../../learning-content/questions/*.json', { import: 'default' })
const passageFiles = import.meta.glob('../../../learning-content/reading/passages.json', { import: 'default' })
const listeningFiles = import.meta.glob('../../../learning-content/listening/exercises.json', { import: 'default' })
const grammarFiles = import.meta.glob('../../../learning-content/grammar/*.json', { import: 'default' })
const lessonFiles = import.meta.glob('../../../learning-content/curriculum/lessons/*.json', { import: 'default' })
const curriculumFiles = import.meta.glob('../../../learning-content/curriculum/curriculum.json', { import: 'default' })
const dictionaryFiles = import.meta.glob('../../../learning-content/dictionary/*.json', { import: 'default' })

async function loadAll(g: Record<string, () => Promise<unknown>>): Promise<Json[]> {
  const names = Object.keys(g).sort()
  return Promise.all(names.map((n) => g[n]()))
}

// ------------------------------------------------------------------ .NET-compatible hashing and randomness
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
])
const enc = new TextEncoder()
/** First word of SHA-256(UTF-8 s), i.e. the first 4 digest bytes, synchronous (crypto.subtle is async). */
function sha256FirstBytes(s: string): Uint8Array {
  const msg = enc.encode(s)
  const len = ((msg.length + 9 + 63) >> 6) << 6
  const buf = new Uint8Array(len)
  buf.set(msg); buf[msg.length] = 0x80
  const bits = msg.length * 8
  const dv = new DataView(buf.buffer)
  dv.setUint32(len - 4, bits >>> 0); dv.setUint32(len - 8, Math.floor(bits / 0x100000000))
  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a, h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19
  const w = new Uint32Array(64)
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n))
  for (let off = 0; off < len; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4)
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15], b = w[i - 2]
      w[i] = (w[i - 16] + (rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3)) + w[i - 7] + (rotr(b, 17) ^ rotr(b, 19) ^ (b >>> 10))) >>> 0
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0
  }
  return new Uint8Array([h0 >>> 24, (h0 >>> 16) & 255, (h0 >>> 8) & 255, h0 & 255])
}
/** QuizService.Seed / Mix: BitConverter.ToInt32(SHA256(UTF-8 s), 0) — little-endian signed int of the first 4 bytes. */
export function seed(s: string): number {
  const b = sha256FirstBytes(s)
  return (b[0] | (b[1] << 8) | (b[2] << 16) | (b[3] << 24)) | 0
}
export const mix = seed

/** System.Random(seed) (the .NET "Net5Compat" subtractive generator), so a seed always gives the same sequence. */
export class DotNetRandom {
  private a = new Int32Array(56)
  private inext = 0
  private inextp = 21
  constructor(s: number) {
    const MBIG = 2147483647
    const sub = s === -2147483648 ? MBIG : Math.abs(s)
    let mj = 161803398 - sub
    this.a[55] = mj
    let mk = 1, ii = 0
    for (let i = 1; i < 55; i++) {
      if ((ii += 21) >= 55) ii -= 55
      this.a[ii] = mk
      mk = mj - mk; if (mk < 0) mk += MBIG
      mj = this.a[ii]
    }
    for (let k = 1; k < 5; k++)
      for (let i = 1; i < 56; i++) {
        let n = i + 30; if (n >= 55) n -= 55
        let v = this.a[i] - this.a[1 + n]; if (v < 0) v += MBIG
        this.a[i] = v
      }
  }
  next(): number {
    let i = this.inext + 1; if (i >= 56) i = 1
    let j = this.inextp + 1; if (j >= 56) j = 1
    let r = this.a[i] - this.a[j]
    if (r === 2147483647) r--
    if (r < 0) r += 2147483647
    this.a[i] = r; this.inext = i; this.inextp = j
    return r
  }
}

/** Stable sort by several keys (LINQ OrderBy/ThenBy). Keys are computed once per element, level by level, like LINQ. */
export function orderBy<T>(xs: T[], ...keys: ((x: T) => number | string)[]): T[] {
  const cols = keys.map((k) => xs.map(k))
  const idx = xs.map((_, i) => i)
  idx.sort((i, j) => {
    for (const c of cols) { const a = c[i], b = c[j]; if (a < b) return -1; if (a > b) return 1 }
    return i - j
  })
  return idx.map((i) => xs[i])
}
/** Math.Round (banker's rounding, MidpointRounding.ToEven). */
export function roundEven(x: number): number {
  const f = Math.floor(x), d = x - f
  if (Math.abs(d - 0.5) < 1e-9) return f % 2 === 0 ? f : f + 1
  return Math.round(x)
}

// ------------------------------------------------------------------ bank rows
const TYPES: QuestionType[] = ['Mcq', 'TrueFalse', 'FillBlank', 'Match', 'Rearrange', 'Correction', 'FindMistake', 'TranslateHiEn', 'TranslateEnHi', 'QuestionAnswer', 'Dictation', 'Writing', 'Speaking']
const DIFFS: Difficulty[] = ['Easy', 'Medium', 'Hard']
const enumOf = <T extends string>(all: readonly T[], v: unknown): T | null => (typeof v === 'string' ? all.find((x) => x.toLowerCase() === v.toLowerCase()) ?? null : null)

export interface BankQuestion {
  key: string; type: QuestionType; topic: string; level: CefrLevel; difficulty: Difficulty; prompt: string; promptHindi: string | null
  options: string[]; answer: string; accept: string[]; pairs: [string, string][]; segments: string[]; mistake: number | null
  checklist: string[]; minWords: number | null; autoGrade: boolean; explanation: string | null; explanationHindi: string | null
  /** Reading passage slug (PassageId) and listening exercise slug (ListeningId). */
  passage: string | null; listening: string | null; isActive: boolean; order: number
}
export interface PassageRow { slug: string; title: string; level: CefrLevel; text: string; hindiSummary: string | null; order: number }

/** An authored item before storage (QuestionItem). */
interface Item {
  key: string; type: QuestionType | null; topic: string | null; level: CefrLevel | null; difficulty: Difficulty | null; prompt: string; promptHindi: string | null
  answer: unknown; options: string[] | null; accept: string[] | null; pairs: string[][] | null; segments: string[] | null; mistake: number | null
  checklist: string[] | null; minWords: number | null; explanation: string | null; explanationHindi: string | null; autoGrade: boolean | null
}
const answerText = (a: unknown): string => (a === undefined || a === null ? '' : typeof a === 'string' ? a : typeof a === 'boolean' ? String(a) : JSON.stringify(a))
const strs = (v: unknown): string[] | null => (Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : '')) : null)
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null)
function itemFromJson(q: Json): Item {
  return {
    key: String(q.key ?? ''), type: enumOf(TYPES, q.type), topic: str(q.topic), level: enumOf(LEVELS, q.level), difficulty: enumOf(DIFFS, q.difficulty),
    prompt: String(q.prompt ?? ''), promptHindi: str(q.promptHindi), answer: q.answer, options: strs(q.options), accept: strs(q.accept),
    pairs: Array.isArray(q.pairs) ? q.pairs.map((p: unknown) => (Array.isArray(p) ? p.map(String) : [])) : null, segments: strs(q.segments),
    mistake: typeof q.mistake === 'number' ? q.mistake : null, checklist: strs(q.checklist), minWords: typeof q.minWords === 'number' ? q.minWords : null,
    explanation: str(q.explanation), explanationHindi: str(q.explanationHindi), autoGrade: typeof q.autoGrade === 'boolean' ? q.autoGrade : null,
  }
}
const blank = (s: string | null | undefined) => !s || !s.trim()
export const isHindi = (s: string) => /[ऀ-ॿ]/.test(s)
const GENERAL_TOPICS = ['vocabulary', 'sentence-formation', 'translation', 'conversation', 'reading', 'listening', 'writing', 'speaking']

/** QuestionValidator.Validate. */
function validate(q: Item, topicExists: (t: string) => boolean, inPassage: boolean): string[] {
  const e: string[] = []
  if (blank(q.key) || q.key.length > 80 || !/^[a-z0-9][a-z0-9-]*$/.test(q.key)) e.push('key must be a lowercase slug (a-z, 0-9, -) up to 80 characters')
  if (!q.type) { e.push('unknown type'); return e }
  const topic = q.topic ?? (inPassage ? 'reading' : null)
  if (topic === null || !(GENERAL_TOPICS.includes(topic) || topicExists(topic))) e.push(`topic '${topic}' is not valid`)
  if (!inPassage && (q.level === null || q.difficulty === null)) e.push('level and difficulty are required')
  if (blank(q.prompt)) e.push('prompt is required')
  if (q.prompt.length > 2000) e.push('prompt is too long')
  const answer = answerText(q.answer)
  switch (q.type) {
    case 'Mcq': {
      const o = q.options
      if (!o || o.length < 2 || o.length > 5 || o.some(blank) || new Set(o.map((x) => x.trim())).size !== o.length) e.push('mcq needs 2–5 different options')
      const a = /^[+-]?\d+$/.test(answer.trim()) ? Number(answer) : NaN
      if (!Number.isInteger(a) || a < 0 || a >= (o?.length ?? 0)) e.push('mcq answer must be the index of an option')
      break
    }
    case 'TrueFalse': if (answer !== 'true' && answer !== 'false') e.push('answer must be true or false'); break
    case 'Match': {
      const p = q.pairs
      if (!p || p.length < 3 || p.length > 6 || p.some((x) => x.length !== 2 || x.some(blank))) e.push('match needs 3–6 pairs')
      else if (new Set(p.map((x) => x[0])).size !== p.length || new Set(p.map((x) => x[1])).size !== p.length) e.push('match items must be unique')
      break
    }
    case 'FindMistake': {
      const s = q.segments
      if (!s || s.length < 3 || s.some(blank)) e.push('findMistake needs at least 3 segments')
      else if (q.mistake === null || q.mistake < 0 || q.mistake >= s.length) e.push('mistake must be a segment index')
      else if (blank(answer) || answer === s[q.mistake]) e.push('answer must be the corrected segment')
      break
    }
    case 'FillBlank':
      if (q.prompt.split('___').length !== 2) e.push('fillBlank prompt needs exactly one ___')
      if (blank(answer)) e.push('answer is required')
      break
    case 'Rearrange': { const n = answer.split(' ').filter(Boolean).length; if (n < 3 || n > 16) e.push('rearrange answer must have 3–16 words'); break }
    case 'TranslateHiEn': if (!isHindi(q.prompt) || blank(answer)) e.push('translateHiEn needs a Hindi prompt and an English answer'); break
    case 'TranslateEnHi': if (!isHindi(answer)) e.push('translateEnHi needs a Hindi model answer'); break
    default: if (blank(answer)) e.push('answer is required')
  }
  if (answer.length > 4000) e.push('answer is too long')
  if (inPassage && !['Mcq', 'TrueFalse', 'QuestionAnswer'].includes(q.type)) e.push('passage questions must be mcq, trueFalse or questionAnswer')
  return e
}

/** QuestionBank.Apply: an authored item as stored. */
function toRow(q: Item, passage: string | null, listening: string | null, order: number): BankQuestion {
  const answer = answerText(q.answer).trim()
  return {
    key: q.key, type: q.type!, topic: q.topic ?? 'reading', level: q.level ?? 'A1', difficulty: q.difficulty ?? 'Medium',
    prompt: q.prompt.trim(), promptHindi: blank(q.promptHindi) ? null : q.promptHindi!.trim(), options: (q.options ?? []).map((o) => o.trim()),
    answer, accept: q.accept && q.accept.length ? q.accept : [], pairs: (q.pairs ?? []) as [string, string][], segments: q.segments ?? [],
    mistake: q.mistake, checklist: q.checklist ?? [], minWords: q.minWords, autoGrade: q.autoGrade === true,
    explanation: q.explanation, explanationHindi: q.explanationHindi, passage, listening, isActive: true, order,
  }
}

export const difficultyFor = (l: CefrLevel): Difficulty => (levelIndex(l) <= levelIndex('A2') ? 'Easy' : levelIndex(l) <= levelIndex('B1') ? 'Medium' : 'Hard')
const key = (prefix: string, slug: string, id: string | null) => { const k = `${prefix}-${slug}-${id ?? 'x'}`; return k.length <= 80 ? k : k.slice(0, 80) }
const slugify = (s: string) => s.toLowerCase().split('').map((c) => (/[a-z0-9]/.test(c) ? c : '-')).join('').replace(/^-+|-+$/g, '')
const shuffle = (xs: string[], s: string) => orderBy(xs, (x) => mix(s + '|' + x))
const mk = (p: Partial<Item> & { key: string; type: QuestionType; prompt: string }): Item => ({
  topic: null, level: null, difficulty: null, promptHindi: null, answer: undefined, options: null, accept: null, pairs: null, segments: null,
  mistake: null, checklist: null, minWords: null, explanation: null, explanationHindi: null, autoGrade: null, ...p,
})

/** QuestionBank.DeriveAsync: questions from grammar exercises, lesson quizzes/practice and the curated dictionary. */
function derive(grammar: Json[], lessons: Json[], lessonLevel: Map<string, CefrLevel>, dictionary: Json[]): Item[] {
  const list: Item[] = []
  for (const g of grammar) {
    const ex = g.exercises ?? {}
    const topic = `grammar/${g.slug}`
    const level = enumOf(LEVELS, g.level) ?? 'A1'
    for (const m of ex.mcq ?? [])
      list.push(mk({ key: key('g', g.slug, str(m.id)), type: 'Mcq', topic, level, difficulty: 'Medium', prompt: str(m.question) ?? '', answer: m.answer, options: strs(m.options), explanation: str(m.explanation), explanationHindi: str(m.explanationHindi) }))
    for (const f of ex.fillBlank ?? []) {
      const hint = str(f.hint)
      list.push(mk({ key: key('g', g.slug, str(f.id)), type: 'FillBlank', topic, level, difficulty: 'Medium', prompt: str(f.sentence) ?? '', promptHindi: hint === null ? null : `Hint: ${hint}`, answer: f.answer, accept: strs(f.accept), explanation: str(f.explanation) }))
    }
    for (const c of ex.correction ?? [])
      list.push(mk({ key: key('g', g.slug, str(c.id)), type: 'Correction', topic, level, difficulty: 'Medium', prompt: str(c.incorrect) ?? '', answer: c.correct, accept: strs(c.accept), explanation: str(c.explanation) }))
  }
  for (const l of lessons) {
    const level = lessonLevel.get(l.slug)
    if (l.kind !== 'lesson' || !level) continue
    const topic = `lesson/${l.slug}`
    for (const m of l.quiz ?? [])
      list.push(mk({ key: key('l', l.slug, str(m.id)), type: 'Mcq', topic, level, difficulty: difficultyFor(level), prompt: str(m.question) ?? '', answer: m.answer, options: strs(m.options), explanation: str(m.explanation), explanationHindi: str(m.explanationHindi) }))
    for (const p of l.practice ?? []) {
      const prompt = str(p.prompt) ?? ''
      const answer = str(p.answer) ?? ''
      const type: QuestionType = isHindi(answer) ? 'TranslateEnHi' : str(p.type) === 'translate' && isHindi(prompt) ? 'TranslateHiEn' : prompt.split('___').length === 2 ? 'FillBlank' : 'QuestionAnswer'
      list.push(mk({ key: key('l', l.slug, str(p.id)), type, topic, level, difficulty: difficultyFor(level), prompt, answer: p.answer, accept: strs(p.accept), explanation: str(p.explanation), autoGrade: type === 'QuestionAnswer' ? true : null }))
    }
  }
  // Dictionary: meaning (English → Hindi) and reverse (Hindi → English) questions with same-part-of-speech distractors.
  const entries = orderBy(
    dictionary.flatMap((d) => d.entries ?? []).filter((e: Json) => (e.sense ?? 1) === 1 && typeof e.hindi === 'string')
      .map((e: Json) => ({ headword: String(e.word).trim(), key: String(e.word).trim().toLowerCase(), pos: str(e.pos), hindi: String(e.hindi).trim().slice(0, 300), definition: str(e.definition)?.slice(0, 1000) ?? null, level: enumOf(LEVELS, e.level) })),
    (e) => e.key)
  for (const e of entries) {
    const slug = slugify(e.headword)
    if (!slug) continue
    const level = e.level ?? 'A2'
    const candidates = orderBy(entries.filter((o) => o.headword !== e.headword && o.hindi !== e.hindi), (o) => (o.pos === e.pos ? 0 : 1), (o) => mix(e.headword + o.headword))
    const seen = new Set<string>(); const others: typeof entries = []
    for (const o of candidates) { if (seen.has(o.hindi)) continue; seen.add(o.hindi); others.push(o); if (others.length === 3) break }
    if (others.length < 3) continue
    const explanation = `${e.headword} (${e.pos ?? ''}) = ${e.hindi}.` + (e.definition === null ? '' : ` ${e.definition}.`)
    const meanings = shuffle([...others.map((o) => o.hindi), e.hindi], e.headword)
    list.push(mk({ key: `v-${slug}`, type: 'Mcq', topic: 'vocabulary', level, difficulty: difficultyFor(level), prompt: `What does “${e.headword}” mean?`, answer: meanings.indexOf(e.hindi), options: meanings, explanation }))
    const words = shuffle([...others.map((o) => o.headword), e.headword], e.headword + '#r')
    list.push(mk({ key: `vr-${slug}`, type: 'Mcq', topic: 'vocabulary', level, difficulty: difficultyFor(level), prompt: `Which English word means “${e.hindi}”?`, answer: words.indexOf(e.headword), options: words, explanation }))
  }
  return list
}

export interface Bank {
  questions: BankQuestion[]
  byKey: Map<string, BankQuestion>
  passages: PassageRow[]
  passageBySlug: Map<string, PassageRow>
  titles: Map<string, string>
  problems: string[]
}

let bankPromise: Promise<Bank> | null = null
async function build(): Promise<Bank> {
  const [qFiles, pFiles, lFiles, grammar, lessons, curricula, dictionary] = await Promise.all([
    loadAll(questionFiles), loadAll(passageFiles), loadAll(listeningFiles), loadAll(grammarFiles), loadAll(lessonFiles), loadAll(curriculumFiles), loadAll(dictionaryFiles),
  ])
  const problems: string[] = []
  const grammarSlugs = new Set(grammar.map((g) => g.slug as string))
  const lessonSlugs = new Set(lessons.map((l) => l.slug as string))
  const topicExists = (t: string) => (t.startsWith('grammar/') && grammarSlugs.has(t.slice(8))) || (t.startsWith('lesson/') && lessonSlugs.has(t.slice(7)))
  const titles = new Map<string, string>()
  for (const g of grammar) titles.set(`grammar/${g.slug}`, g.title)
  for (const l of lessons) titles.set(`lesson/${l.slug}`, l.title)

  const items: { q: Item; passage: string | null; listening: string | null }[] = []
  const passages: PassageRow[] = []
  for (const d of pFiles)
    for (const p of d.passages ?? []) {
      const level = enumOf(LEVELS, p.level) ?? 'A1'
      passages.push({ slug: p.slug, title: p.title, level, text: p.text, hindiSummary: p.hindiSummary ?? null, order: passages.length })
      for (const raw of p.questions ?? []) {
        const q = itemFromJson(raw)
        items.push({ q: { ...q, topic: q.topic ?? 'reading', level, difficulty: q.difficulty ?? difficultyFor(level) }, passage: p.slug, listening: null })
      }
    }
  for (const d of lFiles)
    for (const x of d.exercises ?? []) {
      const level = enumOf(LEVELS, x.level) ?? 'A1'
      for (const raw of x.questions ?? []) {
        const q = itemFromJson(raw)
        items.push({ q: { ...q, topic: q.topic ?? 'listening', level, difficulty: q.difficulty ?? difficultyFor(level) }, passage: null, listening: x.slug })
      }
    }
  for (const d of qFiles) for (const raw of d.questions ?? []) items.push({ q: itemFromJson(raw), passage: null, listening: null })

  // Lessons belong to a course (and take its level's CEFR) only when curriculum.json lists them.
  const lessonLevel = new Map<string, CefrLevel>()
  for (const c of curricula) for (const lv of c.levels ?? []) for (const course of lv.courses ?? []) for (const s of course.lessons ?? []) lessonLevel.set(s, enumOf(LEVELS, lv.cefr) ?? 'A1')
  for (const q of derive(grammar, lessons, lessonLevel, dictionary)) items.push({ q, passage: null, listening: null })

  const seen = new Set<string>()
  const questions: BankQuestion[] = []
  for (const { q, passage, listening } of items) {
    const errs = validate(q, topicExists, passage !== null || listening !== null)
    if (seen.has(q.key)) errs.push('duplicate key')
    seen.add(q.key)
    if (errs.length) { problems.push(`question ${q.key}: ${errs.join('; ')}`); continue }
    questions.push(toRow(q, passage, listening, questions.length))
  }
  return {
    questions, byKey: new Map(questions.map((q) => [q.key, q])), passages, passageBySlug: new Map(passages.map((p) => [p.slug, p])), titles, problems,
  }
}
/** The whole bank (built once per page load). */
export const loadBank = () => (bankPromise ??= build())

// ------------------------------------------------------------------ DTOs and grading
export function questionDto(q: BankQuestion, passageSlug: string | null = q.passage): Question {
  return {
    key: q.key, type: q.type, topic: q.topic, level: q.level, difficulty: q.difficulty, prompt: q.prompt, promptHindi: q.promptHindi,
    options: [...q.options], answer: q.answer, accept: [...q.accept], pairs: q.pairs.map((p) => [p[0], p[1]] as [string, string]), segments: [...q.segments],
    mistake: q.mistake, checklist: [...q.checklist], minWords: q.minWords, autoGrade: q.autoGrade, explanation: q.explanation, explanationHindi: q.explanationHindi,
    passage: passageSlug ?? null,
  }
}
export const passageDto = (p: PassageRow): Passage => ({ slug: p.slug, title: p.title, level: p.level, text: p.text, hindiSummary: p.hindiSummary })
/** Grading.Grade with the bank's copy of the question: true/false, or null for self-checked types. */
export const gradeQuestion = (q: BankQuestion, response: string | null | undefined): boolean | null => grade(questionDto(q), response)

// ------------------------------------------------------------------ selection (QuizService.PickAsync)
export const AUTO_TYPES: QuestionType[] = ['Mcq', 'TrueFalse', 'FillBlank', 'Match', 'Rearrange', 'Correction', 'FindMistake', 'TranslateHiEn', 'Dictation']
export interface PickOptions {
  types?: QuestionType[] | null; level: CefrLevel; spread: number; difficulty?: Difficulty | null; count: number; seed: number
  topics?: string[] | null; exclude?: Set<string> | null; autoOnly?: boolean; includePassageQuestions?: boolean; topicPrefix?: string | null
}
/**
 * Picks question keys: level window first (exact level preferred, widening when there are too few), types and then
 * topics mixed round-robin so none dominates, deterministic for a given seed.
 */
export async function pickQuestions(p: PickOptions): Promise<string[]> {
  if (p.count <= 0) return []
  const bank = await loadBank()
  let rows = bank.questions.filter((x) => x.isActive)
  if (!p.includePassageQuestions) rows = rows.filter((x) => x.passage === null && x.listening === null)
  if (p.types) { const ts = p.types; rows = rows.filter((x) => ts.includes(x.type)) }
  if (p.topics && p.topics.length) { const ts = p.topics; rows = rows.filter((x) => ts.includes(x.topic)) }
  if (p.topicPrefix) { const pre = p.topicPrefix; rows = rows.filter((x) => x.topic.startsWith(pre)) }
  if (p.autoOnly ?? true) rows = rows.filter((r) => r.type !== 'QuestionAnswer' || r.autoGrade)
  if (p.exclude && p.exclude.size) { const ex = p.exclude; rows = rows.filter((r) => !ex.has(r.key)) }

  const target = levelIndex(p.level)
  const rng = new DotNetRandom(p.seed)
  const chosen: string[] = []
  const chosenSet = new Set<string>()
  for (let spread = p.spread; spread <= 6 && chosen.length < p.count; spread++) {
    const window = orderBy(rows.filter((r) => Math.abs(levelIndex(r.level) - target) <= spread && !chosenSet.has(r.key)),
      (r) => (r.level === p.level ? 0 : 1), (r) => (p.difficulty && r.difficulty === p.difficulty ? 0 : 1), () => rng.next())
    const typeGroups = groupBy(window, (r) => r.type)
    const byType = orderBy(typeGroups, () => rng.next()).map((g) => {
      const topics = orderBy(groupBy(g, (r) => r.topic).map((t) => t.map((x) => x.key)), () => rng.next())
      const interleaved: string[] = []
      for (let i = 0; topics.some((t) => t.length > i); i++) for (const t of topics) if (t.length > i) interleaved.push(t[i])
      return interleaved
    })
    const pos = byType.map(() => 0)
    while (chosen.length < p.count && byType.some((b, i) => pos[i] < b.length))
      for (let i = 0; i < byType.length; i++) {
        if (pos[i] >= byType[i].length) continue
        const k = byType[i][pos[i]++]
        chosen.push(k); chosenSet.add(k)
        if (chosen.length >= p.count) break
      }
  }
  return chosen
}
function groupBy<T>(xs: T[], k: (x: T) => string): T[][] {
  const m = new Map<string, T[]>()
  for (const x of xs) { const key = k(x); const g = m.get(key); if (g) g.push(x); else m.set(key, [x]) }
  return [...m.values()]
}
