// The seven adult word games built on the device: content, questions and scores.
import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import content from '../../../learning-content/games/adult-games.json'
import core1 from '../../../learning-content/dictionary/core-1.json'
import core2 from '../../../learning-content/dictionary/core-2.json'
import daily from '../../../learning-content/practice/daily.json'
import family from '../../../learning-content/practice/family.json'

const ls = new Map<string, string>()
;(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => void ls.set(k, v), removeItem: (k: string) => void ls.delete(k) }
globalThis.fetch = (async () => new Response('', { status: 404 })) as typeof fetch

const HINDI = /[ऀ-ॿ]/
type C = typeof content

describe('adult game content', () => {
  it('is complete and consistent', () => {
    const c = content as C
    expect(c.idioms.length).toBeGreaterThanOrEqual(30)
    for (const i of c.idioms) { expect(i.phrase && i.meaning && i.example).toBeTruthy(); expect(HINDI.test(i.hindi)).toBe(true) }
    expect(new Set(c.idioms.map((i) => i.meaning)).size).toBe(c.idioms.length)
    for (const p of c.phrasalVerbs) {
      expect(p.example, p.verb).toContain('___')
      expect(HINDI.test(p.hindi), p.verb).toBe(true)
    }
    expect(new Set(c.phrasalVerbs.map((p) => p.answerInExample.toLowerCase())).size).toBe(c.phrasalVerbs.length)
    for (const set of [c.prepositions, c.confusing]) for (const b of set) {
      expect(b.sentence, b.sentence).toContain('___')
      expect((b as { options: string[] }).options, b.sentence).toContain(b.answer)
      expect(HINDI.test(b.hindi)).toBe(true)
    }
    for (const a of c.articles) { expect(a.sentence).toContain('___'); expect(['a', 'an', 'the']).toContain(a.answer.toLowerCase()) }
  })
  it('gives Word Rescue and Sentence Sprint enough material at every level', () => {
    const words = [...(core1 as { entries: { word: string }[] }).entries, ...(core2 as { entries: { word: string }[] }).entries].map((e) => e.word).filter((w) => /^[a-z]+$/.test(w))
    expect(words.filter((w) => w.length <= 5).length).toBeGreaterThanOrEqual(5)
    expect(words.filter((w) => w.length >= 5 && w.length <= 7).length).toBeGreaterThanOrEqual(5)
    expect(words.filter((w) => w.length >= 7).length).toBeGreaterThanOrEqual(5)
    const sentences = [daily, family].flatMap((d) => (d as { categories: { phrases: { en: string }[] }[] }).categories.flatMap((c) => c.phrases))
      .map((p) => p.en.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').trim().split(/\s+/).length)
    expect(sentences.filter((n) => n <= 6).length).toBeGreaterThanOrEqual(5)
    expect(sentences.filter((n) => n >= 6 && n <= 9).length).toBeGreaterThanOrEqual(5)
    expect(sentences.filter((n) => n >= 9).length).toBeGreaterThanOrEqual(5)
  })
})

describe('adult game questions', () => {
  it('always include the answer among distinct options', async () => {
    const { buildAdultQuestions } = await import('../pages/games/MoreAdultGames')
    for (const slug of ['idioms', 'phrasal-verbs', 'preposition-pop', 'article-check', 'confusing-words'])
      for (const level of [1, 2, 3]) for (let run = 0; run < 30; run++) {
        const qs = buildAdultQuestions(slug, content as never, level)
        expect(qs.length, slug).toBe([8, 10, 12][level - 1])
        for (const q of qs) {
          expect(q.options, slug).toContain(q.answer)
          expect(new Set(q.options).size, slug).toBe(q.options.length)
        }
      }
  })
  it('scores from all seven games are accepted and earn XP', async () => {
    const { localFetch } = await import('./index')
    const reg = await (await localFetch('/api/auth/register', { method: 'POST', headers: {}, body: JSON.stringify({ userName: 'grownup', displayName: 'G', password: 'Family-2026' }) })).json()
    const auth = { Authorization: `Bearer local.${reg.user.id}` }
    const slugs = ['idioms', 'phrasal-verbs', 'preposition-pop', 'article-check', 'confusing-words', 'word-rescue', 'sentence-sprint']
    const ops = slugs.map((game) => { const id = crypto.randomUUID(); return { operationId: id, type: 'game.score', clientTime: new Date().toISOString(), payload: { id, game, level: 1, score: 800, maxScore: 1000, correct: 8, total: 10, durationSeconds: 60 } } })
    const push = await (await localFetch('/api/sync/push', { method: 'POST', headers: auth, body: JSON.stringify({ operations: ops }) })).json()
    expect(push.results.map((r: { outcome: string }) => r.outcome)).toEqual(slugs.map(() => 'applied'))
    const games = await (await localFetch('/api/games', { method: 'GET', headers: auth })).json()
    for (const s of slugs) expect(games.games.find((g: { slug: string }) => g.slug === s)?.unlockedLevel, s).toBe(2)
  })
})
