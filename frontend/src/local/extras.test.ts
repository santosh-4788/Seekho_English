// Phase 5–6 practice features in the GitHub version: mistakes, diary, scorecard, coach, calendar, family, parent controls.
import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'

const ls = new Map<string, string>()
;(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => void ls.set(k, v), removeItem: (k: string) => void ls.delete(k) }
globalThis.fetch = (async () => new Response('', { status: 404 })) as typeof fetch

const { localFetch } = await import('./index')
const { wordReview } = await import('./practice')
const extras = import.meta.glob('../../../learning-content/extras/*.json', { eager: true, import: 'default' }) as Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

let auth = ''
const call = async (method: string, path: string, body?: unknown) => {
  const r = await localFetch(path, { method, headers: { Authorization: auth }, body: body === undefined ? null : JSON.stringify(body) })
  const text = await r.text()
  return { status: r.status, json: text ? JSON.parse(text) : null }
}
const signIn = async (userName: string, password: string) => { const r = await call('POST', '/api/auth/login', { userName, password }); auth = `Bearer local.${r.json.user.id}`; return r.json.user.id as string }
const day = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

describe('saved words: 1-3-7-15 schedule', () => {
  it('follows the ladder, halves on "hard", resets on a wrong answer', () => {
    const s0 = { ease: 2.5, intervalDays: 0, repetitions: 0, lapses: 0, dueDate: '2026-01-01' }
    const s1 = wordReview(s0, 4, '2026-01-01')
    expect(s1.intervalDays).toBe(3)
    const s2 = wordReview(s1, 4, '2026-01-04')
    expect(s2.intervalDays).toBe(7)
    const s3 = wordReview(s2, 5, '2026-01-11')
    expect(s3.intervalDays).toBe(15)
    expect(wordReview(s2, 3, '2026-01-11').intervalDays).toBe(8)
    expect(wordReview(s3, 1, '2026-01-26')).toMatchObject({ intervalDays: 1, repetitions: 0 })
  })
})

describe('practice features', () => {
  it('mistakes, diary, scorecard, coach, calendar, words, family and parent controls', async () => {
    const reg = await call('POST', '/api/auth/register', { userName: 'admin', displayName: 'Administrator', password: 'Family-2026' })
    auth = `Bearer local.${reg.json.user.id}`
    await call('POST', '/api/admin/users', { userName: 'Mom', displayName: 'Mom', role: 'Parent', temporaryPassword: 'Temp-12345' })
    const kid = (await call('POST', '/api/admin/users', { userName: 'Kid', displayName: 'Kid', role: 'Child', temporaryPassword: 'Temp-12345' })).json
    const other = (await call('POST', '/api/admin/users', { userName: 'Ravi', displayName: 'Ravi', role: 'Student', temporaryPassword: 'Temp-12345' })).json

    // Mistakes: saved by games, deduplicated and counted, practised until corrected.
    for (let i = 0; i < 2; i++) expect((await call('POST', '/api/mistakes', { source: 'game', key: 'grammar-detective:She go', prompt: 'She go to school.', given: 'go', correct: 'She goes to school.', explanation: 'he/she/it + -s', options: ['go', 'goes'], answer: 1 })).status).toBe(204)
    expect((await call('POST', '/api/mistakes', { source: 'hacker', key: 'x', prompt: 'x', correct: 'y' })).status).toBe(400)
    let m = (await call('GET', '/api/mistakes')).json
    const g = m.items.find((x: any) => x.source === 'game') // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(g.count).toBe(2)
    expect(g.practice).toEqual({ options: ['go', 'goes'], answer: 1 })
    expect((await call('POST', `/api/mistakes/${encodeURIComponent(g.id)}/review`, { correct: true })).status).toBe(204)
    m = (await call('GET', '/api/mistakes')).json
    expect(m.summary.corrected).toBe(1)

    // Journey test mistakes show up too.
    await call('POST', '/api/journey/sessions/s001/learned')
    await call('POST', '/api/journey/sessions/s001/practice', { correct: 1, total: 1 })
    const test = (await call('GET', '/api/journey/sessions/s001')).json.session.test
    await call('POST', '/api/journey/sessions/s001/attempt', { answers: test.map((q: any) => (q.answer + 1) % q.options.length) }) // eslint-disable-line @typescript-eslint/no-explicit-any
    m = (await call('GET', '/api/mistakes')).json
    expect(m.summary.bySource.journey).toBe(test.length)

    // Diary: grammar suggestions become mistakes; weekly report; not for future days.
    const d = await call('PUT', `/api/diary/${day()}`, { text: 'Yesterday I go to the market. She go to school every day.' })
    expect(d.status).toBe(200)
    expect(d.json.grammar.issues.length).toBeGreaterThanOrEqual(2)
    expect((await call('PUT', '/api/diary/2999-01-01', { text: 'x' })).status).toBe(400)
    expect((await call('GET', '/api/diary')).json).toHaveLength(1)
    const rep = (await call('GET', '/api/diary-report')).json
    expect(rep.entries).toBe(1)
    expect(rep.words).toBe(12)
    expect((await call('GET', '/api/mistakes')).json.summary.bySource.diary).toBeGreaterThanOrEqual(2)

    // Words of the day: five different words.
    const w = (await call('GET', '/api/dictionary/words-of-the-day')).json
    expect(w.entries).toHaveLength(5)
    expect(new Set(w.entries.map((e: any) => e.headword)).size).toBe(5) // eslint-disable-line @typescript-eslint/no-explicit-any

    // Scorecard only from real answers: journey test (0%) and diary sentences.
    const sc = (await call('GET', '/api/scorecard')).json
    expect(sc.skills.map((s: any) => s.skill)).toEqual(['vocabulary', 'grammar', 'speaking', 'listening', 'writing', 'reading']) // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(sc.skills.find((s: any) => s.skill === 'vocabulary').percent).toBe(0) // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(sc.skills.find((s: any) => s.skill === 'speaking').percent).toBeNull() // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(sc.skills.every((s: any) => s.cefr === null)).toBe(true) // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(sc.overall.source).toBe('profile')

    // Coach: journey first, then the open mistakes, never invented data.
    const coach = (await call('GET', '/api/coach')).json
    expect(coach.plan[0].kind).toBe('journey')
    expect(coach.plan.some((p: any) => p.kind === 'mistakes')).toBe(true) // eslint-disable-line @typescript-eslint/no-explicit-any

    // Calendar: today studied (diary + XP).
    const cal = (await call('GET', `/api/calendar?month=${day().slice(0, 7)}`)).json
    expect(cal.days.find((x: any) => x.date === day()).activities).toBeGreaterThan(0) // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(cal.streak).toBe(1)

    // Family competition: only opted-in, never children.
    expect((await call('GET', '/api/family')).json.members).toBe(0)
    await call('PUT', '/api/leaderboard/opt-in', { optIn: true })
    const fam = (await call('GET', '/api/family?period=month')).json
    expect(fam.members).toBe(1)
    expect(fam.boards.xp[0].isMe).toBe(true)

    // Parent controls: only for a linked child.
    const momId = (await call('GET', '/api/admin/users')).json.find((u: any) => u.userName === 'Mom').id // eslint-disable-line @typescript-eslint/no-explicit-any
    await call('POST', '/api/admin/parent-links', { parentUserId: momId, childUserId: kid.id })
    // Diary is private: another learner sees only their own (empty) diary.
    await signIn('Ravi', 'Temp-12345')
    expect((await call('GET', '/api/diary')).json).toEqual([])
    expect((await call('GET', '/api/mistakes')).json.summary.total).toBe(0)
    void other
    await signIn('Mom', 'Temp-12345')
    expect((await call('PUT', `/api/parent/children/${kid.id}/goal`, { dailyGoalXp: 40 })).status).toBe(204)
    expect((await call('PUT', `/api/parent/children/${kid.id}/goal`, { dailyGoalXp: 5000 })).status).toBe(400)
    expect((await call('GET', `/api/parent/children/${kid.id}/journey`)).json.current.id).toBe('s001')
    expect((await call('PUT', `/api/parent/children/${other.id}/goal`, { dailyGoalXp: 40 })).status).toBe(403)
    expect((await call('GET', '/api/parent/children')).json[0].dashboard.dailyGoalXp).toBe(40)
  })

  it('content-driven features answer from the bundled files', async () => {
    const names = Object.keys(extras).map((k) => k.replace(/^.*\//, ''))
    if (names.includes('stories.json')) {
      const list = (await call('GET', '/api/stories')).json
      expect(list.length).toBeGreaterThan(0)
      const s = (await call('GET', `/api/stories/${list[0].slug}`)).json
      const ending = Object.keys(s.nodes).find((k) => s.nodes[k].end)
      const r = (await call('POST', `/api/stories/${s.slug}/finish`, { ending, answers: s.questions.map((q: any) => q.answer) })).json // eslint-disable-line @typescript-eslint/no-explicit-any
      expect(r.score).toBe(s.questions.length)
      expect((await call('POST', `/api/stories/${s.slug}/finish`, { ending: 'nope' })).status).toBe(400)
    }
    if (names.includes('pictures.json')) {
      const pics = (await call('GET', '/api/extras/pictures')).json
      const p = pics[0]
      const r = (await call('POST', '/api/extras/check', { kind: 'picture', refId: p.id, text: p.model.en })).json
      expect(r.keywordsMissed).toEqual([])
    }
    if (names.includes('thinking.json')) {
      const t = (await call('GET', '/api/extras/thinking')).json
      const r = (await call('POST', '/api/extras/check', { kind: 'thinking', refId: t[0].id, text: 'He go to office daily.' })).json
      expect(r.grammar.issues.length).toBeGreaterThan(0)
    }
    if (names.includes('writing.json')) expect((await call('GET', '/api/writing/daily')).json.prompt.id).toBeTruthy()
    if (names.includes('games-2.json')) {
      const games = extras[Object.keys(extras).find((k) => k.endsWith('games-2.json'))!]
      for (const list of ['describePicture', 'wordAssociation', 'antonyms', 'grammarDetective', 'storyCompletion', 'transformation', 'riddles', 'translation', 'conversation'])
        for (const q of games[list]) { expect(q.answer).toBeGreaterThanOrEqual(0); expect(q.answer).toBeLessThan(q.options.length) }
    }
  })
})
