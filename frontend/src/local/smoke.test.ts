// Whole GitHub-version journey with every module loaded together (as the built site does).
import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'

const ls = new Map<string, string>()
;(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => void ls.set(k, v), removeItem: (k: string) => void ls.delete(k) }
globalThis.fetch = (async () => new Response('', { status: 404 })) as typeof fetch   // no news.json / dict files offline

const { localFetch } = await import('./index')
let auth = ''
const call = async (method: string, path: string, body?: unknown) => {
  const r = await localFetch(path, { method, headers: { Authorization: auth }, body: body === undefined ? null : JSON.stringify(body) })
  const text = await r.text()
  return { status: r.status, json: text ? JSON.parse(text) : null }
}

describe('GitHub version: full journey', () => {
  it('works from first account to reports', async () => {
    expect((await call('GET', '/api/auth/registration')).json.enabled).toBe(true)
    const reg = await call('POST', '/api/auth/register', { userName: 'admin', displayName: 'Administrator', password: 'Family-2026' })
    expect(reg.status).toBe(200)
    auth = `Bearer local.${reg.json.user.id}`
    expect((await call('GET', '/api/auth/registration')).json.enabled).toBe(false)
    expect((await call('PUT', '/api/profile', { onboardingCompleted: true, currentLevel: 'A2', learnerType: 'WorkingProfessional' })).json.profile.onboardingCompleted).toBe(true)
    const kid = await call('POST', '/api/admin/users', { userName: 'Shivansh', displayName: 'Shivansh', role: 'Student', temporaryPassword: 'Temp-12345' })
    expect(kid.status).toBe(200)

    const paths = ['/api/dashboard', '/api/curriculum', '/api/grammar', '/api/dictionary/word-of-the-day', '/api/practice/daily', '/api/revision', '/api/quizzes/topics',
      '/api/speaking/scenarios', '/api/speech/capabilities', '/api/listening', '/api/pronunciation/sets', '/api/games', '/api/achievements', '/api/kids/content',
      '/api/news', '/api/challenges', '/api/leaderboard', '/api/certificates', '/api/reports?period=week', '/api/assessment/fluency/start?level=A2',
      '/api/reading/passages', '/api/writing/tasks', '/api/admin/users', '/api/admin/stats', '/api/admin/settings', '/api/assessment/placement']
    for (const p of paths) {
      const r = await call('GET', p)
      expect(r.status, p).toBe(200)
    }
    const quiz = await call('POST', '/api/quizzes/build', { mode: 'random', level: 'A2', count: 10 })
    expect(quiz.json.questions.length).toBe(10)
    const lesson = (await call('GET', '/api/curriculum')).json.levels[0].courses[0].lessons[0].slug
    const push = await call('POST', '/api/sync/push', { operations: [{ operationId: crypto.randomUUID(), type: 'lesson.complete', clientTime: new Date().toISOString(), payload: { contentKey: `lesson/${lesson}`, scorePercent: 90 } }] })
    expect(push.json.results[0].outcome).toBe('applied')
    const dash = (await call('GET', '/api/dashboard')).json
    expect(dash.totalXp).toBe(10)
    expect(dash.completedLessons).toBe(1)
    expect(dash.recommendedLessons.length).toBe(3)
    expect((await call('POST', '/api/translate', { text: 'I have finished my homework.', direction: 'auto' })).status).toBe(200)
    expect((await call('POST', '/api/speech/grammar', { text: "He don't like tea." })).json.issues.length).toBeGreaterThan(0)
  })
})
