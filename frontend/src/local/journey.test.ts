// My Learning Journey in the GitHub version: unlocking, 80 % pass mark, retries, per-learner progress, admin rules.
import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import outline from '../../../learning-content/journey/outline.json'

const ls = new Map<string, string>()
;(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => void ls.set(k, v), removeItem: (k: string) => void ls.delete(k) }
globalThis.fetch = (async () => new Response('', { status: 404 })) as typeof fetch

const { localFetch } = await import('./index')
const { sessionProblems, levelProblems } = await import('./journey')
const levelFiles = import.meta.glob('../../../learning-content/journey/level-*.json', { eager: true, import: 'default' }) as Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

let auth = ''
const call = async (method: string, path: string, body?: unknown) => {
  const r = await localFetch(path, { method, headers: { Authorization: auth }, body: body === undefined ? null : JSON.stringify(body) })
  const text = await r.text()
  return { status: r.status, json: text ? JSON.parse(text) : null }
}
const signIn = async (userName: string, password: string) => { const r = await call('POST', '/api/auth/login', { userName, password }); auth = `Bearer local.${r.json.user.id}`; return r }
const cards = (o: any) => o.levels.flatMap((l: any) => l.chapters.flatMap((c: any) => c.sessions)) // eslint-disable-line @typescript-eslint/no-explicit-any

describe('journey content', () => {
  it('outline numbers every session 1, 2, 3 … with unique ids', () => {
    const all = outline.levels.flatMap((l) => l.chapters.flatMap((c) => c.sessions))
    expect(all.map((s) => s.number)).toEqual(all.map((_, i) => i + 1))
    expect(new Set(all.map((s) => s.id)).size).toBe(all.length)
    for (const s of all) expect(s.id).toBe(`s${String(s.number).padStart(3, '0')}`)
    expect(outline.levels.map((l) => l.level)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
  })

  it('every written session is complete and matches the outline', () => {
    const byId = new Map(outline.levels.flatMap((l) => l.chapters.flatMap((c) => c.sessions.map((s) => [s.id, { ...s, level: l.level, chapter: c.id }]))))
    const files = Object.values(levelFiles)
    expect(files.length).toBeGreaterThan(0)
    for (const lv of files) {
      expect(levelProblems(lv), `level ${lv.level}`).toEqual([])
      for (const c of lv.chapters) for (const s of c.sessions) {
        const o = byId.get(s.id)
        expect(o, s.id).toBeTruthy()
        expect(s.number).toBe(o!.number)
        expect(c.id).toBe(o!.chapter)
        expect(sessionProblems(s)).toEqual([])
        if ((s.kind ?? 'session') === 'session') {
          expect(s.examples.length, `${s.id} examples`).toBeGreaterThanOrEqual(10)
          expect(s.test.length, `${s.id} test`).toBeGreaterThanOrEqual(8)
          for (const k of ['objective', 'explanation']) expect(s[k]?.hi, `${s.id} ${k} Hindi`).toBeTruthy()
          for (const k of ['rules', 'mistakes', 'fill', 'mcq', 'build', 'translate', 'speak', 'summary']) expect(s[k]?.length, `${s.id} ${k}`).toBeGreaterThan(0)
        } else expect(s.test.length, `${s.id} assessment`).toBeGreaterThanOrEqual(15)
        for (const q of s.test) expect(q.explanationHindi, `${s.id} ${q.id} Hindi`).toBeTruthy()
      }
    }
  })
})

describe('journey progress (GitHub version)', () => {
  it('opens session 1 first, unlocks the next only after an 80% pass, keeps each learner separate', async () => {
    const reg = await call('POST', '/api/auth/register', { userName: 'admin', displayName: 'Administrator', password: 'Family-2026' })
    const adminAuth = `Bearer local.${reg.json.user.id}`
    auth = adminAuth
    const kid = await call('POST', '/api/admin/users', { userName: 'Deepa', displayName: 'Deepa', role: 'Student', temporaryPassword: 'Temp-12345' })
    expect(kid.status).toBe(200)

    let o = (await call('GET', '/api/journey')).json
    expect(o.passMark).toBe(80)
    expect(o.current.id).toBe('s001')
    expect(o.completed).toBe(0)
    const all = cards(o)
    expect(all[0].status).toBe('current')
    expect(all[1].status).toBe('locked')
    expect(all.at(-1).status).toBe('locked')
    expect(all.every((s: any) => s.ready)).toBe(true) // eslint-disable-line @typescript-eslint/no-explicit-any

    // A locked session cannot be opened or tested.
    expect((await call('GET', '/api/journey/sessions/s002')).status).toBe(403)
    expect((await call('POST', '/api/journey/sessions/s002/attempt', { answers: [] })).status).toBe(403)

    const view = (await call('GET', '/api/journey/sessions/s001')).json
    const test = view.session.test as { answer: number; options: string[] }[]
    const right = test.map((q) => q.answer)
    const wrong = test.map((q) => (q.answer + 1) % q.options.length)

    // Lesson and practice come first.
    expect((await call('POST', '/api/journey/sessions/s001/attempt', { answers: right })).status).toBe(409)
    expect((await call('POST', '/api/journey/sessions/s001/learned')).status).toBe(204)
    expect((await call('POST', '/api/journey/sessions/s001/attempt', { answers: right })).status).toBe(409)
    expect((await call('POST', '/api/journey/sessions/s001/practice', { correct: 9, total: 3 })).status).toBe(400)
    expect((await call('POST', '/api/journey/sessions/s001/practice', { correct: 2, total: 3 })).status).toBe(204)
    expect((await call('POST', '/api/journey/sessions/s001/attempt', { answers: right.slice(1) })).status).toBe(400)

    // A failed test: recorded, marked for revision, nothing unlocked.
    const fail = (await call('POST', '/api/journey/sessions/s001/attempt', { answers: wrong })).json
    expect(fail.passed).toBe(false)
    expect(fail.attempt.percent).toBe(0)
    expect(fail.attempt.wrong.length).toBe(test.length)
    o = (await call('GET', '/api/journey')).json
    expect(cards(o)[0].markedRevision).toBe(true)
    expect(cards(o)[1].status).toBe('locked')

    // Just under the pass mark still fails; a retry that reaches it passes.
    const needed = Math.ceil((80 * test.length) / 100)
    const under = right.map((a, i) => (i < needed - 1 ? a : wrong[i]))
    expect((await call('POST', '/api/journey/sessions/s001/attempt', { answers: under })).json.passed).toBe(false)
    const enough = right.map((a, i) => (i < needed ? a : wrong[i]))
    const pass = (await call('POST', '/api/journey/sessions/s001/attempt', { answers: enough })).json
    expect(pass.passed).toBe(true)
    expect(pass.attempt.percent).toBeGreaterThanOrEqual(80)
    expect(pass.next.id).toBe('s002')

    o = (await call('GET', '/api/journey')).json
    expect(cards(o)[0].status).toBe('completed')
    expect(cards(o)[0].markedRevision).toBe(false)
    expect(cards(o)[0].attempts).toBe(3)
    expect(o.current.id).toBe('s002')
    expect(o.recentScores[0].passed).toBe(true)
    const s2 = (await call('GET', '/api/journey/sessions/s002')).json
    expect(s2.recap.number).toBe(1)
    expect(s2.recap.points.length).toBeGreaterThan(0)

    // Completed sessions stay open; a later lower score does not undo completion.
    expect((await call('GET', '/api/journey/sessions/s001')).status).toBe(200)
    expect((await call('POST', '/api/journey/sessions/s001/attempt', { answers: wrong })).json.completed).toBe(true)
    expect(cards((await call('GET', '/api/journey')).json)[0].bestScore).toBeGreaterThanOrEqual(80)

    // Bookmark / mark for revision.
    expect((await call('PUT', '/api/journey/sessions/s001/flags', { bookmarked: true })).status).toBe(204)
    expect(cards((await call('GET', '/api/journey')).json)[0].bookmarked).toBe(true)

    // XP and the dashboard.
    const dash = (await call('GET', '/api/dashboard')).json
    expect(dash.totalXp).toBe(15)
    expect(dash.journey.current.id).toBe('s002')
    expect(dash.journey.completed).toBe(1)

    // Another learner starts from the beginning and cannot see the admin settings.
    const login = await call('POST', '/api/auth/login', { userName: 'Deepa', password: 'Temp-12345' })
    auth = `Bearer local.${login.json.user.id}`
    const ko = (await call('GET', '/api/journey')).json
    expect(ko.current.id).toBe('s001')
    expect(ko.completed).toBe(0)
    expect((await call('GET', '/api/journey/sessions/s002')).status).toBe(403)
    expect((await call('GET', '/api/admin/journey/settings')).status).toBe(403)
    expect((await call('PUT', '/api/admin/journey/settings', { passMark: 50 })).status).toBe(403)

    // Admin rules: pass mark range, open-every-session mode, progress report.
    await signIn('admin', 'Family-2026')
    expect((await call('PUT', '/api/admin/journey/settings', { passMark: 120 })).status).toBe(400)
    expect((await call('PUT', '/api/admin/journey/settings', { passMark: 70, requirePractice: true, unlockAll: true })).status).toBe(204)
    await signIn('Deepa', 'Temp-12345')
    const open = (await call('GET', '/api/journey')).json
    expect(open.passMark).toBe(70)
    expect((await call('GET', '/api/journey/sessions/s002')).status).toBe(200)
    await signIn('admin', 'Family-2026')
    await call('PUT', '/api/admin/journey/settings', { passMark: 80, requirePractice: true, unlockAll: false })
    const report = (await call('GET', '/api/admin/journey/progress')).json
    expect(report.find((r: any) => r.displayName === 'Administrator').completed).toBe(1) // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(report.find((r: any) => r.displayName === 'Deepa').completed).toBe(0) // eslint-disable-line @typescript-eslint/no-explicit-any
  })

  it('admin content editing is checked before it is saved, and can be reset', async () => {
    const doc = (await call('GET', '/api/admin/journey/content/1')).json
    expect(doc.chapters[0].sessions[0].id).toBe('s001')
    const bad = structuredClone(doc)
    bad.chapters[0].sessions[0].test[0].answer = 99
    const r = await call('PUT', '/api/admin/journey/content/1', bad)
    expect(r.status).toBe(400)
    expect(r.json.problems.length).toBeGreaterThan(0)
    const good = structuredClone(doc)
    good.chapters[0].sessions[0].title = 'Welcome to English'
    expect((await call('PUT', '/api/admin/journey/content/1', good)).status).toBe(204)
    expect(cards((await call('GET', '/api/journey')).json)[0].title).toBe('Welcome to English')
    expect((await call('GET', '/api/admin/journey/content')).json[0].source).toBe('device')
    expect((await call('DELETE', '/api/admin/journey/content/1')).status).toBe(204)
    expect(cards((await call('GET', '/api/journey')).json)[0].title).not.toBe('Welcome to English')
  })
})
