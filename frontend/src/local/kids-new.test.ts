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
    const slugs = ['kids-draw', 'kids-colouring', 'kids-trace', 'kids-bubble-pop', 'kids-odd-one-out', 'kids-first-letter', 'kids-counting']
    const ops = slugs.map((game) => {
      const id = crypto.randomUUID()
      return { operationId: id, type: 'game.score', clientTime: new Date().toISOString(), payload: { id, game, level: 1, score: 100, maxScore: 100, correct: 1, total: 1, durationSeconds: 30, context: 'test' } }
    })
    const push = await (await localFetch('/api/sync/push', { method: 'POST', headers: auth, body: JSON.stringify({ operations: ops }) })).json()
    expect(push.results.map((r: { outcome: string }) => r.outcome)).toEqual(slugs.map(() => 'applied'))
    const today = await (await localFetch('/api/kids/today', { method: 'GET', headers: auth })).json()
    expect(today.totalStars).toBe(21)
  })
})
