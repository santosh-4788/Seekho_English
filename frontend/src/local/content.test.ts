import 'fake-indexeddb/auto'
import { beforeAll, describe, expect, it } from 'vitest'
import './core'
import { DotNetRandom, enChunk, hiChunk, hindiKey } from './content'
import { localFetch } from './http'
import type { Curriculum, DailyChallenge, Dashboard, DictionaryHistoryItem, DictionarySearch, DictionarySource, DictionaryWord, GrammarSummary, GrammarTopic, Lesson, WordOfTheDay } from '../services/types'

// The test environment is plain Node: give the session store a localStorage.
if (typeof globalThis.localStorage === 'undefined') {
  const m = new Map<string, string>()
  globalThis.localStorage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), clear: () => m.clear(), key: () => null, length: 0 } as Storage
}

// ---- small sample of the bulk dictionary served at <base>/dict/
const bulk: Record<string, unknown> = {
  'dict/meta.json': { entries: 3, sources: [{ name: 'FreeDict English–Hindi', licence: 'GPL-2.0-or-later', url: 'https://freedict.org', entries: 2 }, { name: 'Open English WordNet', licence: 'CC BY 4.0', url: null, entries: 1 }] },
  'dict/en/zy.json': [
    { w: 'zygote', p: 'noun', h: ['युग्मज'], d: 'a fertilised egg cell', x: null, s: [], a: [], src: 'wordnet' },
    { w: 'zymase', p: 'noun', h: [], d: 'an enzyme', x: 'Yeast contains zymase.', s: [], a: [], src: 'wordnet' },
  ],
  'dict/en/ha.json': [{ w: 'happy', p: 'adjective', h: ['आनंदित'], d: 'enjoying', x: null, s: [], a: [], src: 'freedict' }],
  [`dict/hi/${'य'.charCodeAt(0).toString(16).padStart(4, '0')}.json`]: { 'युग्मज': ['zygote'] },
}
const fetched: string[] = []
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const path = String(input).replace(/^.*?(dict\/)/, '$1')
  fetched.push(path)
  return path in bulk ? new Response(JSON.stringify(bulk[path]), { status: 200 }) : new Response('not found', { status: 404 })
}) as typeof fetch

let auth: Record<string, string> = {}
async function call<T>(path: string, method = 'GET', body?: unknown): Promise<{ status: number; data: T }> {
  const r = await localFetch(path, { method, headers: { ...auth, 'Content-Type': 'application/json' }, body: body === undefined ? null : JSON.stringify(body) })
  const text = await r.text()
  return { status: r.status, data: (text ? JSON.parse(text) : null) as T }
}
const get = async <T,>(path: string) => { const r = await call<T>(path); expect(r.status, path).toBe(200); return r.data }

beforeAll(async () => {
  const r = await call<{ user: { id: string } }>('/api/auth/register', 'POST', { userName: 'tester', displayName: 'Tester', password: 'secret123' })
  expect(r.status).toBe(200)
  auth = { Authorization: `Bearer local.${r.data.user.id}` }
})

describe('local content server', () => {
  it('needs a signed-in user', async () => {
    const r = await localFetch('/api/curriculum', { method: 'GET', headers: {} })
    expect(r.status).toBe(401)
  })

  it('serves the curriculum and opens a lesson with previous/next', async () => {
    const c = await get<Curriculum>('/api/curriculum')
    expect(c.levels.length).toBeGreaterThan(3)
    expect(c.levels[0].cefr).toBe('PreA1')
    const lessons = c.levels.flatMap((l) => l.courses).flatMap((x) => x.lessons)
    expect(lessons.length).toBeGreaterThan(20)
    expect(lessons[0].hash).toMatch(/^[0-9a-f]{16}$/)
    const second = lessons[1]
    const l = await get<Lesson>(`/api/lessons/${second.slug}`)
    expect(l.title).toBe(second.title)
    expect(l.previousSlug).toBe(lessons[0].slug)
    expect(l.levelSlug).toBe(c.levels[0].slug)
    expect(l.body).toBeTruthy()
    const grammarLesson = lessons.find((x) => x.kind === 'grammar')
    if (grammarLesson) expect((await get<Lesson>(`/api/lessons/${grammarLesson.slug}`)).grammar?.slug).toBe(grammarLesson.grammarTopic)
    expect((await call('/api/lessons/no-such-lesson')).status).toBe(404)
  })

  it('lists and opens grammar topics', async () => {
    const list = await get<GrammarSummary[]>('/api/grammar')
    expect(list.length).toBeGreaterThan(10)
    const g = await get<GrammarTopic>('/api/grammar/nouns')
    expect(g.title).toBe('Nouns')
    expect(g.level).toBe('A1')
    expect(g.body.rules.length).toBeGreaterThan(0)
    expect((await call('/api/grammar/nope')).status).toBe(404)
  })

  it('searches the dictionary in English, curated first, then bulk entries', async () => {
    const s = await get<DictionarySearch>('/api/dictionary/search?q=Hap&limit=20')
    expect(s.direction).toBe('en')
    expect(s.results[0]).toMatchObject({ headword: 'happy', curated: true })
    expect(s.results.filter((r) => r.headword === 'happy')).toHaveLength(1) // bulk "happy" is folded into the curated hit
    const z = await get<DictionarySearch>('/api/dictionary/search?q=zy')
    expect(z.results.map((r) => r.headword)).toEqual(['zygote', 'zymase'])
    expect(z.results[0].curated).toBe(false)
    expect((await get<DictionarySearch>('/api/dictionary/search?q=%25')).results).toEqual([]) // LIKE wildcard is literal
    expect((await get<DictionarySearch>('/api/dictionary/search?q=qq')).results).toEqual([]) // missing chunk = no bulk results
  })

  it('searches in Hindi, with or without nukta', async () => {
    expect(hindiKey('नाराज़')).toBe(hindiKey('नाराज'))
    const withNukta = await get<DictionarySearch>(`/api/dictionary/search?q=${encodeURIComponent('नाराज़')}`)
    const without = await get<DictionarySearch>(`/api/dictionary/search?q=${encodeURIComponent('नाराज')}`)
    expect(withNukta.direction).toBe('hi')
    expect(withNukta.results.length).toBeGreaterThan(0)
    expect(without.results).toEqual(withNukta.results)
    const khush = await get<DictionarySearch>(`/api/dictionary/search?q=${encodeURIComponent('खुश')}`)
    expect(khush.results[0].headword).toBe('happy')
    const bulkHi = await get<DictionarySearch>(`/api/dictionary/search?q=${encodeURIComponent('युग्म')}`)
    expect(bulkHi.results).toEqual([{ headword: 'zygote', partOfSpeech: 'noun', hindiMeaning: 'युग्मज', level: null, curated: false }])
  })

  it('opens a word, records history and clears it', async () => {
    const w = await get<DictionaryWord>('/api/dictionary/words/Happy')
    expect(w.headword).toBe('happy')
    expect(w.entries[0].curated).toBe(true)
    expect(w.entries[0].hindiMeaning).toBe('खुश')
    expect(w.entries.at(-1)).toMatchObject({ curated: false, source: 'FreeDict', hindiMeaning: 'आनंदित' })
    expect((await get<DictionaryWord>('/api/dictionary/words/zymase')).entries[0].examples).toEqual([{ en: 'Yeast contains zymase.', hi: null }])
    await get('/api/dictionary/words/sad?record=false')
    expect((await call('/api/dictionary/words/notaword')).status).toBe(404)
    const h = await get<DictionaryHistoryItem[]>('/api/dictionary/history')
    expect(h.map((x) => x.headword)).toEqual(['zymase', 'happy'])
    expect((await call('/api/dictionary/history', 'DELETE')).status).toBe(204)
    expect(await get<DictionaryHistoryItem[]>('/api/dictionary/history')).toEqual([])
  })

  it('gives a word of the day, a daily challenge, sources and the curated list', async () => {
    const w = await get<WordOfTheDay>('/api/dictionary/word-of-the-day')
    expect(w.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(w.entry.curated).toBe(true)
    const c = await get<DailyChallenge>('/api/dictionary/daily-challenge')
    expect(c.questions).toHaveLength(5)
    for (const q of c.questions) { expect(q.options).toHaveLength(4); expect(q.answer).toBeGreaterThanOrEqual(0) }
    const s = await get<DictionarySource[]>('/api/dictionary/sources')
    expect(s.map((x) => x.name)).toEqual(['Seekho English curated dictionary', 'FreeDict English–Hindi', 'Open English WordNet'])
    expect((await get<unknown[]>('/api/dictionary/curated')).length).toBe(s[0].entries)
  })

  it('matches .NET Random and the chunk naming', () => {
    const r = new DotNetRandom(42)
    expect([r.next(), r.next(), r.next()]).toEqual([1434747710, 302596119, 269548474]) // new Random(42).Next() ×3 in .NET
    expect(enChunk('dim')).toBe('di'); expect(enChunk("o'clock")).toBe('o_'); expect(hiChunk('कल')).toBe('0915')
  })

  it('admin summary is read-only', async () => {
    const st = await get<{ lessons: number; grammarTopics: number; dictionary: unknown[] }>('/api/admin/content')
    expect(st.lessons).toBeGreaterThan(20); expect(st.grammarTopics).toBeGreaterThan(10)
    const up = await call<{ detail: string }>('/api/admin/content/reimport', 'POST')
    expect(up.status).toBe(400)
    expect(up.data.detail).toMatch(/GitHub version/)
  })

  it('recommends the next lessons on the dashboard', async () => {
    const c = await get<Curriculum>('/api/curriculum')
    const first = c.levels[0].courses[0].lessons
    const push = await call('/api/sync/push', 'POST', { operations: [{ operationId: 'op-1', type: 'lesson.complete', clientTime: new Date().toISOString(), payload: { contentKey: `lesson/${first[0].slug}` } }] })
    expect(push.status).toBe(200)
    const d = await get<Dashboard>('/api/dashboard')
    expect(d.recommendedLessons).toHaveLength(3)
    expect(d.recommendedLessons![0]).toEqual({ kind: 'lesson', title: first[1].title, reason: `next in your course · Pre-A1 · ${first[1].minutes} min`, link: `/learn/${first[1].slug}` })
  })
})
