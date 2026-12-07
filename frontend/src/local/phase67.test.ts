import 'fake-indexeddb/auto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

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
import './content'
import './practice'
import './speaking'
import './games'
import { englishTense, hindiTense, resetNewsCache, translationCorpus } from './phase67'
import type {
  Certificate, Curriculum, Dashboard, FluencyResult, FluencyTest, Gamification, Leaderboard, NewsArticle, NewsFeed, NewsListItem, Program, Question,
  Report, AdminUserStats, Translation, WritingSubmission, GrammarCheck,
} from '../services/types'

let current = ''
const as = (id: string) => { current = id; localStorage.setItem('seekho-local-session', id) }
async function call<T = unknown>(method: string, path: string, body?: unknown): Promise<{ status: number; data: T }> {
  const res = await localFetch(path, { method, headers: { Authorization: `Bearer local.${current}` }, body: body === undefined ? null : JSON.stringify(body) })
  const text = await res.text()
  return { status: res.status, data: (text ? JSON.parse(text) : null) as T }
}
const get = async <T,>(path: string) => { const r = await call<T>('GET', path); expect(r.status, path).toBe(200); return r.data }
let n = 0
async function push(...operations: unknown[]) {
  const r = await call<{ results: { outcome: string; message: string | null }[] }>('POST', '/api/sync/push', { operations })
  expect(r.status).toBe(200)
  return r.data.results.map((x) => x.outcome)
}
const op = (type: string, payload: unknown) => ({ operationId: `op-${++n}`, type, clientTime: new Date().toISOString(), payload })
const vocab = (term: string) => op('vocab.upsert', { id: crypto.randomUUID(), term, baseVersion: 0 })

let adminId = ''
async function learner(userName: string, role = 'Adult') {
  as(adminId)
  const r = await call<{ id: string }>('POST', '/api/admin/users', { userName, displayName: userName, role, temporaryPassword: 'Learner123' })
  expect(r.status).toBe(200)
  as(r.data.id)
  return r.data.id
}

const realFetch = globalThis.fetch
beforeAll(async () => {
  const r = await call<{ user: { id: string } }>('POST', '/api/auth/register', { userName: 'admin', displayName: 'Admin', password: 'Admin12345' })
  expect(r.status).toBe(200)
  adminId = r.data.user.id
  as(adminId)
  expect((await call('PUT', '/api/admin/settings', { maxUsers: 50 })).status).toBe(204)
})
afterAll(() => { globalThis.fetch = realFetch })

describe('tense clues and phrasebook', () => {
  it.each([
    ['मैं स्कूल जा रहा हूँ।', 'present continuous'],
    ['वह रोज़ चाय पीती है।', 'present simple'],
    ['मैंने खाना खा लिया था, मैं खा चुका था।', 'past perfect'],
    ['हम कल दिल्ली जाएँगे।', 'future simple'],
  ])('Hindi: %s', (text, tense) => expect(hindiTense(text)[0]).toBe(tense))
  it.each([
    ['I am reading a book.', 'present continuous'],
    ['She has finished her work.', 'present perfect'],
    ['They will call you tomorrow.', 'future simple'],
    ['We were watching TV.', 'past continuous'],
  ])('English: %s', (text, tense) => expect(englishTense(text)[0]).toBe(tense))
  it('collects sentence pairs from all content', async () => expect((await translationCorpus()).length).toBeGreaterThan(1500))
})

describe('phase 6', () => {
  it('news comes from news.json with vocabulary and a quiz; feeds are read-only', async () => {
    const fresh = new Date(Date.now() - 2 * 3600000).toISOString()
    const old = new Date(Date.now() - 45 * 86400000).toISOString()
    const doc = {
      generatedAt: new Date().toISOString(),
      feeds: [{ source: 'Example News', category: 'education', url: 'https://news.example.org/rss', items: 2, error: null }],
      items: [
        { id: 101, category: 'education', source: 'Example News', title: 'Students decide to improve their city park', link: 'https://news.example.org/park', snippet: 'A group of students made a decision to improve the park. They want a safe and clean place.', publishedAt: fresh },
        { id: 102, category: 'education', source: 'Example News', title: 'Very old story', link: 'https://news.example.org/old', snippet: 'Old.', publishedAt: old },
        { id: 103, category: 'world', source: 'Example News', title: 'Another story', link: 'https://news.example.org/w', snippet: null, publishedAt: fresh },
      ],
    }
    const urls: string[] = []
    globalThis.fetch = (async (url: string) => { urls.push(String(url)); return new Response(JSON.stringify(doc), { status: 200 }) }) as typeof fetch
    resetNewsCache()

    await learner('neha')
    expect((await call('GET', '/api/admin/news/feeds')).status).toBe(403)
    const list = await get<NewsListItem[]>('/api/news?category=education')
    expect(list).toHaveLength(1)                       // the 45-day-old item is hidden
    expect(list[0]).toMatchObject({ id: 101, source: 'Example News', hasExplanation: false, ageDays: 0 })
    expect(await get<NewsListItem[]>('/api/news')).toHaveLength(2)
    const a = await get<NewsArticle>('/api/news/101')
    expect(a.simpleEnglish).toBeNull()
    expect(a.aiModel).toBeNull()
    expect(a.vocabulary.some((v) => ['decide', 'improve', 'decision', 'safe'].includes(v.word))).toBe(true)
    expect(a.quiz.length).toBeGreaterThan(0)
    expect(a.quiz.every((q) => q.key.startsWith('v-'))).toBe(true)
    expect(a.quizKey).toBe('news/101')
    expect(a.link).toBe('https://news.example.org/park')
    expect((await call('GET', '/api/news/999')).status).toBe(404)
    expect(urls.length).toBe(1)                         // cached for a few minutes

    as(adminId)
    const feeds = await get<NewsFeed[]>('/api/admin/news/feeds')
    expect(feeds).toEqual([expect.objectContaining({ sourceName: 'Example News', category: 'education', isEnabled: true, articles: 2 })])
    const add = await call<{ detail: string }>('POST', '/api/admin/news/feeds', { url: 'https://x.org/rss', sourceName: 'x', category: 'world', isEnabled: true })
    expect(add.status).toBe(400)
    expect(add.data.detail).toContain('news/feeds.json')
    expect((await call('POST', '/api/admin/news/refresh', {})).status).toBe(400)
  })

  it('translation uses the phrasebook and dictionary without AI', async () => {
    await learner('ravi')
    const pair = (await translationCorpus()).find((p) => p.hi.length < 40 && p.en.length < 40)!
    const exact = (await call<Translation>('POST', '/api/translate', { text: pair.hi })).data
    expect(exact.direction).toBe('hi-en')
    expect(exact.translation).toBe(pair.en)
    expect(exact.source).toBe('phrasebook')

    const free = (await call<Translation>('POST', '/api/translate', { text: 'I am happy because my friend will help me tomorrow.' })).data
    expect(free.direction).toBe('en-hi')
    expect(free.words.some((w) => w.word === 'happy')).toBe(true)
    expect(free.tense).not.toBeNull()
    expect(free.translation).toBeNull()
    expect(free.note).toContain('AI service')
    expect((await call('POST', '/api/translate', { text: '' })).status).toBe(400)
  })

  it('writing gets grammar feedback and stays private', async () => {
    const asha = await learner('asha')
    const r = await call<{ submission: WritingSubmission; grammar: GrammarCheck }>('POST', '/api/writing', { taskKey: 'wa-email-1', category: 'email', text: 'Dear Sir, I am agree with the plan. We discussed about it yesterday.' })
    expect(r.status).toBe(200)
    expect(r.data.submission.grammarIssues).toBe(2)
    expect(r.data.submission.words).toBe(13)
    expect(await get<WritingSubmission[]>('/api/writing')).toHaveLength(1)
    await learner('bina')
    expect(await get<WritingSubmission[]>('/api/writing')).toEqual([])
    expect((await call('DELETE', `/api/writing/${r.data.submission.id}`)).status).toBe(404)
    as(asha)
    expect((await call('DELETE', `/api/writing/${r.data.submission.id}`)).status).toBe(204)
    expect(await get<WritingSubmission[]>('/api/writing')).toEqual([])
  })
})

const right = (q: Question) => (q.type === 'FindMistake' ? String(q.mistake) : q.type === 'Match' ? JSON.stringify(q.pairs.map((_, i) => i)) : q.answer)

describe('phase 7', () => {
  it('fluency assessment scores each skill honestly and compares with last time', async () => {
    await learner('priya')
    const test = await get<FluencyTest>('/api/assessment/fluency/start?level=A2')
    expect(test.sections.map((s) => s.skill)).toEqual(['grammar', 'vocabulary', 'reading', 'listening', 'writing', 'speaking'])
    expect(test.sections.find((s) => s.skill === 'reading')!.passage).not.toBeNull()
    expect(test.sections.find((s) => s.skill === 'listening')!.listening).not.toBeNull()

    const answers: { questionKey: string; response: string; mode?: string }[] = test.sections.filter((s) => s.skill !== 'writing' && s.skill !== 'speaking')
      .flatMap((s) => s.questions).map((q) => ({ questionKey: q.key, response: right(q) }))
    answers.push({ questionKey: test.sections.find((s) => s.skill === 'writing')!.questions[0].key, response: Array(20).fill('I go to the office by bus every day and I like my work.').join(' ') })
    answers.push({ questionKey: test.sections.find((s) => s.skill === 'speaking')!.questions[0].key, response: 'I typed this instead of speaking.', mode: 'text' })
    const res = await call<FluencyResult>('POST', '/api/assessment/fluency', { level: 'A2', answers })
    expect(res.status).toBe(200)
    const r = res.data
    for (const s of r.skills.filter((x) => ['grammar', 'vocabulary', 'reading', 'listening'].includes(x.skill))) expect(s.score, s.skill).toBe(100)
    expect(r.skills.find((s) => s.skill === 'writing')!.score).toBe(100)
    expect(r.skills.find((s) => s.skill === 'speaking')!.score).toBeNull()
    expect(r.overall).toBe(100)
    expect(r.estimatedLevel).toBe('B1')
    expect(r.disclaimer).toContain('not an official CEFR')
    expect(r.recommendedLessons).toHaveLength(3)
    expect(r.recommendedLessons!.every((l) => l.link.startsWith('/learn/'))).toBe(true)
    expect(r.previous).toBeNull()

    const second = (await call<FluencyResult>('POST', '/api/assessment/fluency', { level: 'A2', answers: [{ questionKey: test.sections[0].questions[0].key, response: 'nonsense' }] })).data
    expect(second.overall).toBe(0)
    expect(second.previous!.overall).toBe(100)
    expect(second.weak).toContain('grammar')
    const dash = await get<Dashboard>('/api/dashboard')
    expect(dash.totalXp).toBe(20)                      // assessment XP at most once a week
    expect(dash.recommendedLessons).toHaveLength(3)
    expect(await get<FluencyResult[]>('/api/assessment/fluency/history')).toHaveLength(2)
  })

  it('challenge days complete from real activity and reward once', async () => {
    await learner('arun')
    expect((await call('POST', '/api/challenges/challenge-7/enrol', {})).status).toBe(204)
    expect((await call('POST', '/api/challenges/challenge-7/enrol', {})).status).toBe(409)
    expect((await call('POST', '/api/challenges/nope/enrol', {})).status).toBe(409)
    let p = await get<Program>('/api/challenges/challenge-7')
    expect(p.days[0].unlocked).toBe(true)
    expect(p.days[1].unlocked).toBe(false)
    expect(p.days[0].done).toBe(false)

    // Day 1 = save 5 words + finish the daily vocabulary section
    const d = new Date(); const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    await push(...[0, 1, 2, 3, 4].map((i) => vocab(`word${i}`)), op('quiz.complete', { id: crypto.randomUUID(), quizKey: `daily/${day}/vocabulary`, topicKey: 'vocabulary', score: 5, maxScore: 5 }))
    p = await get<Program>('/api/challenges/challenge-7')
    expect(p.days[0].done).toBe(true)
    expect(p.summary.daysDone).toBe(1)
    const xp = (await get<Dashboard>('/api/dashboard')).totalXp
    await get<Program>('/api/challenges/challenge-7')  // looking again doesn't reward again
    expect((await get<Dashboard>('/api/dashboard')).totalXp).toBe(xp)
    expect((await get<Dashboard>('/api/dashboard')).recentActivity.filter((a) => a.activityType === 'challenge.day')).toHaveLength(1)

    const overview = await get<Gamification>('/api/challenges')
    expect(overview.programs).toHaveLength(4)
    expect(overview.weekly).toHaveLength(3)
    expect(overview.monthly).toHaveLength(2)
    expect(overview.milestones.some((m) => m.key === 'words-25' && !m.reached)).toBe(true)
    expect(overview.milestones.find((m) => m.key === 'xp-1000')!.title).toBe('1,000 XP')
    expect((await get<Program>('/api/challenges/challenge-15')).days).toHaveLength(15)
    expect((await get<Program>('/api/challenges/challenge-30')).days).toHaveLength(30)
    expect((await get<Program>('/api/challenges/challenge-90')).days).toHaveLength(90)
    expect((await call('GET', '/api/challenges/nope')).status).toBe(404)
    expect((await call('POST', '/api/challenges/challenge-7/leave', {})).status).toBe(204)
    expect((await call('POST', '/api/challenges/challenge-7/leave', {})).status).toBe(404)
    expect((await get<Program>('/api/challenges/challenge-7')).summary.enrolled).toBe(false)
  })

  it('leaderboard is opt-in and never for children', async () => {
    const anil = await learner('anil')
    const bela = await learner('bela')
    const chiku = await learner('chiku', 'Child')
    as(anil)
    await push(vocab('alpha'))
    expect((await get<Leaderboard>('/api/leaderboard')).rows).toEqual([])
    expect((await call('PUT', '/api/leaderboard/opt-in', { optIn: true })).status).toBe(204)
    as(bela)
    const board = await get<Leaderboard>('/api/leaderboard')
    expect(board.rows).toEqual([{ rank: 1, displayName: 'anil', xp: 2, isMe: false }])
    expect(board.optedIn).toBe(false)
    as(chiku)
    expect((await call('PUT', '/api/leaderboard/opt-in', { optIn: true })).status).toBe(403)
    expect((await get<Leaderboard>('/api/leaderboard')).canOptIn).toBe(false)
    expect((await get<Leaderboard>('/api/leaderboard?period=month')).period).toBe('month')
  })

  it('certificates, reports and admin statistics come from real records', async () => {
    await learner('tanvi')
    const cur = await get<Curriculum>('/api/curriculum')
    const lessons = cur.levels[0].courses.flatMap((c) => c.lessons)
    await push(...lessons.map((l) => op('lesson.complete', { contentKey: `lesson/${l.slug}`, scorePercent: 90 })))
    const certs = await get<Certificate[]>('/api/certificates')
    expect(certs).toHaveLength(1)
    expect(certs[0].key).toBe(`level-${cur.levels[0].slug}`)
    expect(certs[0].name).toBe('tanvi')
    expect(certs[0].code).toMatch(/^[0-9A-F]{10}$/)

    const week = await get<Report>('/api/reports?period=week')
    expect(week.lessonsCompleted).toBe(lessons.length)
    expect(week.xp).toBe(lessons.length * 10)
    expect(week.activeDays).toBe(1)
    expect(week.daily.at(-1)!.xp).toBe(lessons.length * 10)
    const month = await get<Report>('/api/reports?period=month')
    expect(month.period).toBe('month')
    expect(month.from.endsWith('-01')).toBe(true)

    expect((await call('GET', '/api/admin/stats')).status).toBe(403)
    as(adminId)
    const stats = await get<AdminUserStats[]>('/api/admin/stats')
    expect(stats.find((s) => s.displayName === 'tanvi')!.lessons).toBe(lessons.length)
  })
})
