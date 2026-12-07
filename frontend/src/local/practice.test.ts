import 'fake-indexeddb/auto'
import { beforeAll, describe, expect, it } from 'vitest'
import './core'
import { bankProblems, getBank, getPassages, gradeQuestion, pickQuestions, sm2Review } from './practice'
import { DotNetRandom, seed } from './practice-bank'
import { localFetch } from './http'
import type { DailyPractice, Dashboard, PassageSummary, Question, QuizHistoryItem, QuizReview, QuizSet, QuizStats, RevisionSummary, TopicInfo } from '../services/types'

// The test environment is plain Node: give the session store a localStorage.
if (typeof globalThis.localStorage === 'undefined') {
  const m = new Map<string, string>()
  globalThis.localStorage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), clear: () => m.clear(), key: () => null, length: 0 } as Storage
}

let auth: Record<string, string> = {}
let me = ''
async function call<T>(path: string, method = 'GET', body?: unknown): Promise<{ status: number; data: T }> {
  const r = await localFetch(path, { method, headers: { ...auth, 'Content-Type': 'application/json' }, body: body === undefined ? null : JSON.stringify(body) })
  const text = await r.text()
  return { status: r.status, data: (text && r.headers.get('Content-Type')?.includes('json') ? JSON.parse(text) : text) as T }
}
const ok = async <T,>(path: string, method = 'GET', body?: unknown) => { const r = await call<T>(path, method, body); expect(r.status, `${method} ${path}: ${JSON.stringify(r.data)}`).toBe(200); return r.data }
const build = (body: Record<string, unknown>) => ok<QuizSet>('/api/quizzes/build', 'POST', body)
let opN = 0
const push = (type: string, payload: unknown) =>
  ok<{ results: { outcome: string; message: string | null }[] }>('/api/sync/push', 'POST', { operations: [{ operationId: `op-${++opN}-${Date.now()}`, type, clientTime: new Date().toISOString(), payload }] })
const login = async (userName: string, password: string) => {
  const r = await ok<{ user: { id: string } }>('/api/auth/login', 'POST', { userName, password })
  me = r.user.id; auth = { Authorization: `Bearer local.${me}` }
}
/** A response that is certainly wrong for an auto-graded question. */
const wrongAnswer = (q: Question) => (q.type === 'Mcq' ? String((Number(q.answer) + 1) % q.options.length) : q.type === 'TrueFalse' ? String(q.answer !== 'true') : q.type === 'FindMistake' ? String(((q.mistake ?? 0) + 1) % q.segments.length) : q.type === 'Match' ? '[1,0]' : 'zzz wrong')
const rightAnswer = (q: Question) => (q.type === 'FindMistake' ? String(q.mistake) : q.type === 'Match' ? JSON.stringify(q.pairs.map((_, i) => i)) : q.answer)

beforeAll(async () => {
  const r = await call<{ user: { id: string } }>('/api/auth/register', 'POST', { userName: 'tester', displayName: 'Tester', password: 'secret123' })
  me = r.data.user.id; auth = { Authorization: `Bearer local.${me}` }
  await ok('/api/admin/users', 'POST', { userName: 'second', displayName: 'Second', role: 'Adult', temporaryPassword: 'secret123' })
})

describe('question bank', () => {
  it('builds from content files and derived questions, like the server', async () => {
    const bank = await getBank()
    expect(await bankProblems()).toEqual([])
    expect(bank.length).toBeGreaterThan(2300)
    expect(bank.length).toBeLessThan(3200)
    expect(new Set(bank.map((q) => q.key)).size).toBe(bank.length)
    const prefixes = ['v-', 'vr-', 'g-', 'l-', 'rp-', 'lx-', 'mt-']
    for (const p of prefixes) expect(bank.some((q) => q.key.startsWith(p)), p).toBe(true)
    expect(bank.some((q) => q.key === 'v-happy')).toBe(true)
    expect(bank.filter((q) => q.passage).length).toBeGreaterThan(100)
    expect((await getPassages()).length).toBeGreaterThan(10)
    // every auto-graded question accepts its own answer
    for (const q of bank.filter((x) => x.type !== 'Match' && x.type !== 'FindMistake')) {
      const g = gradeQuestion(q, q.answer)
      if (g !== null) expect(g, q.key).toBe(true)
    }
  })

  it('ports .NET Random and the SHA-256 seed exactly', () => {
    const r = new DotNetRandom(42)
    expect([r.next(), r.next(), r.next()]).toEqual([1434747710, 302596119, 269548474])
    // BitConverter.ToInt32(SHA256("abc")) — digest starts ba 78 16 bf
    expect(seed('abc')).toBe(0xbf1678ba | 0)
  })

  it('picks deterministically and mixes types', async () => {
    const a = await pickQuestions({ level: 'A1', spread: 1, count: 20, seed: 7 })
    const b = await pickQuestions({ level: 'A1', spread: 1, count: 20, seed: 7 })
    expect(a).toEqual(b)
    expect(a).toHaveLength(20)
    const bank = new Map((await getBank()).map((q) => [q.key, q]))
    expect(new Set(a.map((k) => bank.get(k)!.type)).size).toBeGreaterThan(3)
  })
})

describe('quizzes', () => {
  it('builds every mode', async () => {
    for (const mode of ['daily', 'weekly', 'level', 'random', 'custom']) {
      const s = await build({ mode })
      expect(s.mode).toBe(mode)
      expect(s.questions.length, mode).toBeGreaterThan(0)
    }
    expect((await build({ mode: 'weekly' })).questions).toHaveLength(30)
    const topic = await build({ mode: 'topic', topic: 'grammar/nouns' })
    expect(topic.questions.every((q) => q.topic === 'grammar/nouns')).toBe(true)
    const reading = await build({ mode: 'topic', topic: 'reading' })
    expect(reading.passages).toHaveLength(1)
    expect(reading.questions.every((q) => q.passage === reading.passages[0].slug)).toBe(true)
    const custom = await build({ mode: 'custom', types: ['Correction'], count: 5, timeLimitMinutes: 5 })
    expect(custom.questions.every((q) => q.type === 'Correction')).toBe(true)
    expect(custom.timeLimitSeconds).toBe(300)
    expect((await call('/api/quizzes/build', 'POST', { mode: 'mistakes' })).status).toBe(400)
    expect((await call('/api/quizzes/build', 'POST', { mode: 'nope' })).status).toBe(400)
    const topics = await ok<TopicInfo[]>('/api/quizzes/topics')
    expect(topics.find((x) => x.key === 'reading')?.group).toBe('Skills')
    expect(topics.find((x) => x.key === 'grammar/nouns')?.title).toBe('Nouns')
  })

  it('daily quiz is the same for the day (seeded per learner and day, like the server)', async () => {
    const a = await build({ mode: 'daily' })
    const b = await build({ mode: 'daily' })
    expect(a.questions.map((q) => q.key)).toEqual(b.questions.map((q) => q.key))
    expect(a.questions).toHaveLength(10)
    const first = me
    await login('second', 'secret123')
    const other = await build({ mode: 'daily' })
    expect(other.quizKey).toBe(a.quizKey)
    expect(other.questions).toHaveLength(10)
    // the server seeds with "<userId>|daily|<date>", so each learner gets their own daily set
    await login('tester', 'secret123')
    expect(me).toBe(first)
  })

  it('submits: stores the attempt, re-grades, schedules revision, awards XP; mistakes mode returns the misses', async () => {
    const set = await build({ mode: 'random', count: 10 })
    const [wrong, right, ...rest] = set.questions
    const before = await ok<Dashboard>('/api/dashboard')
    const id = crypto.randomUUID()
    const res = await push('quiz.submit', {
      id, quizKey: set.quizKey, mode: 'random', title: set.title, durationSeconds: 90,
      responses: [
        { questionKey: wrong.key, response: wrongAnswer(wrong), selfCorrect: null },  // client may claim anything; the server re-grades
        { questionKey: right.key, response: rightAnswer(right), selfCorrect: null },
        ...rest.map((q) => ({ questionKey: q.key, response: rightAnswer(q), selfCorrect: null })),
        { questionKey: 'no-such-question', response: 'x', selfCorrect: true },
      ],
    })
    expect(res.results[0].outcome).toBe('applied')
    const history = await ok<QuizHistoryItem[]>('/api/quizzes/history')
    const h = history.find((x) => x.id === id)!
    expect(h).toMatchObject({ mode: 'random', title: set.title, score: 9, maxScore: 10, selfChecked: 0, durationSeconds: 90 })
    const review = await ok<QuizReview>(`/api/quizzes/${id}`)
    expect(review.responses.map((r) => r.questionKey)).toEqual(set.questions.map((q) => q.key))
    expect(review.responses[0].isCorrect).toBe(false)

    const after = await ok<Dashboard>('/api/dashboard')
    expect(after.totalXp - before.totalXp).toBe(5 + 9) // 5 + 90% / 10
    expect(after.revisionDue).toBe(0) // the missed question is due tomorrow

    expect((await push('quiz.submit', { id, quizKey: set.quizKey, responses: [{ questionKey: wrong.key, response: 'x' }] })).results[0].outcome).toBe('duplicate')
    expect((await push('quiz.submit', { id: crypto.randomUUID(), quizKey: 'BAD KEY', responses: [] })).results[0].outcome).toBe('rejected')

    const mistakes = await build({ mode: 'mistakes' })
    expect(mistakes.questions.map((q) => q.key)).toEqual([wrong.key])
    const stats = await ok<QuizStats>('/api/quizzes/stats')
    expect(stats.answered).toBe(10)
    expect(stats.correct).toBe(9)
  })

  it('counts a near-miss as right when the learner says so (self-assessed)', async () => {
    const q = (await getBank()).find((x) => x.type === 'FillBlank')!
    const id = crypto.randomUUID()
    await push('quiz.submit', { id, quizKey: 'quiz/custom/x1', mode: 'custom', title: 'T', responses: [{ questionKey: q.key, response: 'zzz', selfCorrect: true }] })
    const h = (await ok<QuizHistoryItem[]>('/api/quizzes/history')).find((x) => x.id === id)!
    expect(h).toMatchObject({ score: 1, maxScore: 1, selfChecked: 1 })
  })
})

describe('daily practice', () => {
  it('has every section and is stable; difficulty rebuilds it', async () => {
    const a = await ok<DailyPractice>('/api/practice/daily')
    expect(a.sections.map((s) => s.key)).toEqual(['vocabulary', 'grammar', 'fill', 'correction', 'hi-en', 'en-hi', 'conversation', 'reading', 'listening', 'writing', 'speaking'])
    expect(a.difficulty).toBe('Medium')
    expect(a.sections.find((s) => s.key === 'vocabulary')!.questions).toHaveLength(10)
    expect(a.sections.find((s) => s.key === 'reading')!.passage).not.toBeNull()
    const b = await ok<DailyPractice>('/api/practice/daily')
    expect(b).toEqual(a)

    // finish one section, then switch difficulty: the finished section keeps its questions
    const vocab = a.sections[0]
    await push('quiz.submit', { id: crypto.randomUUID(), quizKey: vocab.quizKey, mode: 'daily', title: vocab.title, responses: vocab.questions.map((q) => ({ questionKey: q.key, response: q.answer })) })
    const hard = await ok<DailyPractice>('/api/practice/daily?difficulty=Hard')
    expect(hard.difficulty).toBe('Hard')
    expect(hard.sections[0]).toMatchObject({ completed: true, score: 10, maxScore: 10 })
    expect(hard.sections[0].questions.map((q) => q.key)).toEqual(vocab.questions.map((q) => q.key))
    const dash = await ok<Dashboard>('/api/dashboard')
    expect(dash.dailyPracticeDone).toBe(1)
    expect(dash.dailyPracticeTotal).toBe(11)
    const hist = await ok<{ date: string; completed: number; total: number }[]>('/api/practice/daily/history?days=7')
    expect(hist).toHaveLength(7)
    expect(hist[6]).toMatchObject({ completed: 1, total: 11 })
  })
})

describe('revision', () => {
  it('SM-2 matches the server', () => {
    const s = sm2Review({ ease: 2.5, intervalDays: 0, repetitions: 0, lapses: 0, dueDate: '2026-01-01' }, 4, '2026-01-01')
    expect(s).toMatchObject({ intervalDays: 1, repetitions: 1, dueDate: '2026-01-02' })
    const s2 = sm2Review(sm2Review(s, 4, '2026-01-02'), 5, '2026-01-08')
    expect(s2.intervalDays).toBe(16) // round(6 * 2.6)
    expect(sm2Review(s2, 1, '2026-01-10')).toMatchObject({ intervalDays: 1, repetitions: 0, lapses: 1 })
  })

  it('a saved word enters revision; reviewing reschedules', async () => {
    const wordId = crypto.randomUUID()
    expect((await push('vocab.upsert', { id: wordId, term: 'patience', hindiMeaning: 'धैर्य', baseVersion: 0 })).results[0].outcome).toBe('applied')
    let sum = await ok<RevisionSummary>('/api/revision')
    expect(sum.scheduled).toBeGreaterThanOrEqual(2) // the missed question + the word
    expect(sum.due.find((d) => d.itemKey === wordId)).toBeUndefined() // words are due tomorrow
    expect(sum.next14Days[1]).toBeGreaterThanOrEqual(2)

    // review the word now ("again") → due tomorrow with one lapse
    expect((await push('revision.review', { itemType: 'word', itemKey: wordId, quality: 1 })).results[0].outcome).toBe('applied')
    expect((await push('revision.review', { itemType: 'word', itemKey: wordId, quality: 9 })).results[0].outcome).toBe('rejected')
    // a question never answered can still be reviewed (creates a schedule)
    const q = (await getBank())[0]
    await push('revision.review', { itemType: 'question', itemKey: q.key, quality: 5 })
    sum = await ok<RevisionSummary>('/api/revision')
    expect(sum.scheduled).toBeGreaterThanOrEqual(3)
    expect(sum.recommendations.some((r) => r.kind === 'speaking')).toBe(true)

    await push('vocab.delete', { id: wordId, baseVersion: 1 })
    const after = await ok<RevisionSummary>('/api/revision')
    expect(after.scheduled).toBe(sum.scheduled - 1)
  })
})

describe('reading, writing, admin', () => {
  it('lists passages and writing tasks', async () => {
    const list = await ok<PassageSummary[]>('/api/reading/passages')
    expect(list.length).toBeGreaterThan(10)
    const p = await ok<QuizSet>(`/api/reading/passages/${list[0].slug}`)
    expect(p.quizKey).toBe(`reading/${list[0].slug}`)
    expect(p.passages[0].slug).toBe(list[0].slug)
    expect((await call('/api/reading/passages/nope')).status).toBe(404)
    const tasks = await ok<Question[]>('/api/writing/tasks')
    expect(tasks.length).toBeGreaterThan(10)
    expect(tasks.every((x) => x.type === 'Writing' && x.passage === null)).toBe(true)
  })

  it('admin question list is paged; import is not available', async () => {
    const page = await ok<{ items: { key: string; source: string }[]; total: number; pageSize: number }>('/api/admin/questions?page=2&pageSize=20&type=Mcq')
    expect(page.items).toHaveLength(20)
    expect(page.total).toBeGreaterThan(1000)
    expect(page.items[0].source).toBe('Bundled')
    expect((await call('/api/admin/questions/import', 'POST')).status).toBe(400)
    const tpl = await call<string>('/api/admin/questions/template')
    expect(tpl.status).toBe(200)
    expect(tpl.data).toContain('key,type,topic')
  })
})
