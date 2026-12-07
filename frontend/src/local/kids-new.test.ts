// New Kids Zone activities (drawing, colouring, tracing and four games) record stars like the other activities.
import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'

const ls = new Map<string, string>()
;(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => void ls.set(k, v), removeItem: (k: string) => void ls.delete(k) }
globalThis.fetch = (async () => new Response('', { status: 404 })) as typeof fetch
const { localFetch } = await import('./index')

describe('new kids activities', () => {
  it('accept scores and count for stars and missions', async () => {
    const reg = await (await localFetch('/api/auth/register', { method: 'POST', headers: {}, body: JSON.stringify({ userName: 'parent', displayName: 'P', password: 'Family-2026' }) })).json()
    const auth = { Authorization: `Bearer local.${reg.user.id}` }
    const slugs = ['kids-draw', 'kids-colouring', 'kids-trace', 'kids-bubble-pop', 'kids-odd-one-out', 'kids-first-letter', 'kids-counting', 'kids-tables', 'kids-count-write', 'kids-colour-match', 'kids-shape-hunt', 'kids-animal-sounds', 'kids-missing-letter', 'kids-spell-it', 'kids-memory', 'kids-what-next']
    const ops = slugs.map((game) => {
      const id = crypto.randomUUID()
      return { operationId: id, type: 'game.score', clientTime: new Date().toISOString(), payload: { id, game, level: 1, score: 100, maxScore: 100, correct: 1, total: 1, durationSeconds: 30, context: 'test' } }
    })
    const push = await (await localFetch('/api/sync/push', { method: 'POST', headers: auth, body: JSON.stringify({ operations: ops }) })).json()
    expect(push.results.map((r: { outcome: string }) => r.outcome)).toEqual(slugs.map(() => 'applied'))
    const today = await (await localFetch('/api/kids/today', { method: 'GET', headers: auth })).json()
    expect(today.totalStars).toBe(48)
  })
})

describe('numbers 1 to 100', () => {
  it('has English words and Hindi for every number', async () => {
    const { numberWord, hindiNumber } = await import('../pages/kids/NumberPages')
    expect([1, 13, 20, 21, 45, 99, 100].map(numberWord)).toEqual(['one', 'thirteen', 'twenty', 'twenty-one', 'forty-five', 'ninety-nine', 'one hundred'])
    const hindi = Array.from({ length: 100 }, (_, i) => hindiNumber(i + 1))
    expect(hindi.every(Boolean)).toBe(true)
    expect(new Set(hindi).size).toBe(100)
    expect([hindiNumber(1), hindiNumber(50), hindiNumber(79), hindiNumber(100)]).toEqual(['एक', 'पचास', 'उन्यासी', 'सौ'])
  })
})

describe('picture games', () => {
  it('never show two items with the same picture', async () => {
    const reg = await (await localFetch('/api/auth/login', { method: 'POST', headers: {}, body: JSON.stringify({ userName: 'parent', password: 'Family-2026' }) })).json()
    const auth = { Authorization: `Bearer local.${reg.user.id}` }
    for (const game of ['picture-matching', 'word-search']) for (const level of [1, 3, 5]) {
      const data = await (await localFetch(`/api/games/${game}/data?level=${level}`, { method: 'GET', headers: auth })).json()
      const emojis = data.pictures.map((p: { emoji: string }) => p.emoji)
      expect(new Set(emojis).size, `${game} level ${level}`).toBe(emojis.length)
    }
  })
})

describe('new kids game questions', () => {
  it('always have the answer among distinct options', async () => {
    const { buildQuestions } = await import('../pages/kids/MoreKidsGames')
    const kids = (await import('../../../learning-content/kids/kids.json')).default as unknown as import('../services/types').KidsContent
    for (const game of ['kids-colour-match', 'kids-shape-hunt', 'kids-animal-sounds', 'kids-missing-letter', 'kids-what-next', 'kids-bubble-pop', 'kids-odd-one-out', 'kids-first-letter', 'kids-counting']) {
      for (const young of [true, false]) for (let run = 0; run < 30; run++) {
        const qs = buildQuestions(game, kids, young)
        expect(qs.length, game).toBe(young ? 5 : 8)
        for (const q of qs) {
          const keys = q.options.map((o) => o.key)
          expect(keys, `${game} ${q.prompt}`).toContain(q.answer)
          expect(new Set(keys).size, `${game} ${q.prompt}`).toBe(keys.length)
          expect(keys.length, game).toBeGreaterThanOrEqual(3)
        }
      }
    }
  })
})

describe('kids content through the app', () => {
  it('keeps colour swatches, drawn shapes and the learn-only flag', async () => {
    const reg = await (await localFetch('/api/auth/login', { method: 'POST', headers: {}, body: JSON.stringify({ userName: 'parent', password: 'Family-2026' }) })).json()
    const c = await (await localFetch('/api/kids/content', { method: 'GET', headers: { Authorization: `Bearer local.${reg.user.id}` } })).json()
    const theme = (slug: string) => c.themes.find((t: { slug: string }) => t.slug === slug)
    expect(theme('shapes').items.find((i: { word: string }) => i.word === 'cross').shape).toBe('cross')
    expect(theme('colours').items.find((i: { word: string }) => i.word === 'red').color).toBe('#ef4444')
    expect(theme('states').pictureGames).toBe(false)
    expect(theme('animals').pictureGames).toBe(true)
  })
})
