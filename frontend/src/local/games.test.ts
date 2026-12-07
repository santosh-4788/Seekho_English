import 'fake-indexeddb/auto'
import { beforeAll, describe, expect, it } from 'vitest'

// Node has no localStorage; http.ts keeps the signed-in user there.
if (typeof globalThis.localStorage === 'undefined') {
  const m = new Map<string, string>()
  ;(globalThis as Record<string, unknown>).localStorage = {
    getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k), clear: () => m.clear(), key: (i: number) => [...m.keys()][i] ?? null, get length() { return m.size },
  }
}

import { localFetch } from './http'
import './core'
import { GAMES, gameStars } from './games'
import type { Achievement, ChildReport, Dashboard, GameData, GamesOverview, KidsContent, KidsToday } from '../services/types'

let current = ''
const as = (id: string) => { current = id; localStorage.setItem('seekho-local-session', id) }
async function call<T = unknown>(method: string, path: string, body?: unknown): Promise<{ status: number; data: T }> {
  const res = await localFetch(path, { method, headers: { Authorization: `Bearer local.${current}` }, body: body === undefined ? null : JSON.stringify(body) })
  const text = await res.text()
  return { status: res.status, data: (text ? JSON.parse(text) : null) as T }
}
const get = async <T,>(path: string) => { const r = await call<T>('GET', path); expect(r.status, path).toBe(200); return r.data }

let adminId = ''
async function user(userName: string, role: string) {
  as(adminId)
  const r = await call<{ id: string }>('POST', '/api/admin/users', { userName, displayName: userName, role, temporaryPassword: 'Learner123' })
  expect(r.status).toBe(200)
  return r.data.id
}
let n = 0
const score = (game: string, level: number, correct: number, total: number, opts: { score?: number; context?: string; at?: Date } = {}) => ({
  operationId: `op-${++n}`, type: 'game.score', clientTime: (opts.at ?? new Date()).toISOString(),
  payload: { id: `score-${n}`, game, level, score: opts.score ?? correct * 10, maxScore: total * 10, correct, total, durationSeconds: 60, context: opts.context },
})
async function push(...operations: unknown[]) {
  const r = await call<{ results: { outcome: string; message: string | null }[] }>('POST', '/api/sync/push', { operations })
  expect(r.status).toBe(200)
  return r.data.results.map((x) => x.outcome)
}

beforeAll(async () => {
  const r = await call<{ user: { id: string } }>('POST', '/api/auth/register', { userName: 'admin', displayName: 'Admin', password: 'Admin12345' })
  expect(r.status).toBe(200)
  adminId = r.data.user.id
})

describe('local games module', () => {
  it('stars follow the rules and the catalogue is complete', () => {
    expect([gameStars(9, 10), gameStars(7, 10), gameStars(4, 10), gameStars(3, 10)]).toEqual([3, 2, 1, 0])
    expect(GAMES.filter((g) => g.number <= 20)).toHaveLength(20)
    expect(new Set(GAMES.map((g) => g.slug)).size).toBe(GAMES.length)
  })

  it('every game gets content for every level; the daily challenge is the same for everyone', async () => {
    const a = await user('gamer', 'Adult')
    as(a)
    for (const g of GAMES) {
      for (let level = 1; level <= g.maxLevel; level++) {
        const d = await get<GameData>(`/api/games/${g.slug}/data?level=${level}`)
        const items = d.words.length + d.questions.length + d.pictures.length + d.stories.length
        expect(items, `${g.slug} level ${level}`).toBeGreaterThanOrEqual(g.feeds === 'stories' ? 3 : 5)
        if (g.feeds === 'synant') d.words.forEach((w) => expect(w.synonyms.length + w.antonyms.length).toBeGreaterThan(0))
        if (g.feeds === 'missing') d.words.forEach((w) => expect(w.example!.toLowerCase()).toContain(w.word.toLowerCase()))
        if (g.feeds === 'mistake') d.questions.forEach((q) => expect(q.type).toBe('FindMistake'))
      }
    }
    const first = await get<GameData>('/api/games/daily-english-challenge/data?level=2')
    const b = await user('gamer2', 'Adult')
    as(b)
    const second = await get<GameData>('/api/games/daily-english-challenge/data?level=2')
    expect(second.questions.map((q) => q.key)).toEqual(first.questions.map((q) => q.key))
    expect((await call('GET', '/api/games/no-such-game/data')).status).toBe(404)
  })

  it('checks scores, unlocks levels, awards XP (capped per day) and achievements', async () => {
    as(await user('asha', 'Adult'))
    expect(await push(
      score('word-scramble', 1, 9, 10), score('word-scramble', 2, 5, 10), score('word-scramble', 9, 5, 10),
      score('word-scramble', 1, 11, 10), score('word-scramble', 1, 5, 10, { score: 999 }), score('no-such-game', 1, 1, 1),
    )).toEqual(['applied', 'applied', 'rejected', 'rejected', 'rejected', 'rejected'])
    const o = await get<GamesOverview>('/api/games')
    const scramble = o.games.find((g) => g.slug === 'word-scramble')!
    expect(scramble.unlockedLevel).toBe(2)
    expect(scramble.levels[0].bestStars).toBe(3)
    expect(o.totalPlays).toBe(2)
    const ach = (k: string) => o.achievements.find((x) => x.key === k)!.earnedAt
    expect(ach('first-game')).not.toBeNull()
    expect(ach('perfect-round')).not.toBeNull()
    expect(ach('ten-games')).toBeNull()
    expect((await get<Dashboard>('/api/dashboard')).totalXp).toBe(2 + 3 + (2 + 1))

    await push(...Array.from({ length: 12 }, () => score('memory-cards', 1, 10, 10)))
    expect((await get<Dashboard>('/api/dashboard')).totalXp).toBe(40)
  })

  it('daily challenge streak achievement counts consecutive days', async () => {
    as(await user('ravi', 'Adult'))
    const day = 86400000
    await push(score('daily-english-challenge', 1, 8, 10, { at: new Date(Date.now() - 2 * day) }), score('daily-english-challenge', 1, 8, 10, { at: new Date(Date.now() - day) }), score('daily-english-challenge', 1, 8, 10))
    const a = await get<Achievement[]>('/api/achievements')
    expect(a.find((x) => x.key === 'daily-three')!.earnedAt).not.toBeNull()
    expect(a.find((x) => x.key === 'daily-seven')!.earnedAt).toBeNull()
  })

  it('kids zone tracks stars, missions and stickers; only the linked parent sees the report', async () => {
    const childId = await user('munni', 'Child')
    const parentId = await user('papa', 'Parent')
    const strangerId = await user('stranger', 'Parent')
    as(adminId)
    expect((await call('POST', '/api/admin/parent-links', { parentUserId: parentId, childUserId: childId })).status).toBe(204)

    as(childId)
    const content = await get<KidsContent>('/api/kids/content')
    expect(content.themes).toHaveLength(14)
    expect(content.stories.length).toBeGreaterThanOrEqual(6)
    expect(content.mascot.name).toBe('Mitthu')
    const before = await get<KidsToday>('/api/kids/today')
    expect(before.missions).toHaveLength(3)
    before.missions.forEach((m) => expect(m.done).toBe(false))

    await push(score('kids-cards', 1, 10, 10, { context: 'animals' }), score('kids-picture-quiz', 1, 5, 5), score('kids-matching', 1, 6, 6),
      score('kids-drag-drop', 1, 4, 4), score('kids-story', 1, 3, 3, { context: content.stories[0].slug }),
      score('kids-draw', 1, 1, 1), score('kids-trace', 1, 1, 1, { context: 'A' }), score('kids-trace', 1, 1, 1, { context: 'B' }), score('kids-trace', 1, 1, 1, { context: 'C' }))
    const after = await get<KidsToday>('/api/kids/today')
    expect(after.totalStars).toBe(27)
    after.missions.forEach((m) => expect(m.done, m.key).toBe(true))
    expect(after.learnedThemes).toContain('animals')
    expect(after.finishedStories).toContain(content.stories[0].slug)
    expect(after.unlockedStickers).toHaveLength(content.stickers.filter((s) => s.stars <= 27).length)

    as(parentId)
    const report = await get<ChildReport>(`/api/parent/children/${childId}/report`)
    expect(report.totalStars).toBe(27)
    expect(report.starsLast7Days.at(-1)).toBe(27)
    expect(report.missionDaysLast14).toBe(1)
    expect(report.learnedThemes).toContain('Animals')
    expect(report.games).toHaveLength(7)
    expect(report.achievements.some((x) => x.key === 'first-star')).toBe(true)

    as(strangerId)
    expect((await call('GET', `/api/parent/children/${childId}/report`)).status).toBe(403)
  })

  it('an administrator can switch a game off, which hides it', async () => {
    const learner = await user('lila', 'Adult')
    as(learner)
    expect((await call('PUT', '/api/admin/games/word-search/active', { active: false })).status).toBe(403)
    as(adminId)
    expect((await call('PUT', '/api/admin/games/word-search/active', { active: false })).status).toBe(204)
    expect((await call('PUT', '/api/admin/games/nope/active', { active: false })).status).toBe(404)
    const list = await get<{ slug: string; isActive: boolean }[]>('/api/admin/games')
    expect(list).toHaveLength(GAMES.length)
    expect(list.find((g) => g.slug === 'word-search')!.isActive).toBe(false)
    as(learner)
    expect((await get<GamesOverview>('/api/games')).games.some((g) => g.slug === 'word-search')).toBe(false)
    as(adminId)
    await call('PUT', '/api/admin/games/word-search/active', { active: true })
    as(learner)
    expect((await get<GamesOverview>('/api/games')).games.some((g) => g.slug === 'word-search')).toBe(true)
  })
})
