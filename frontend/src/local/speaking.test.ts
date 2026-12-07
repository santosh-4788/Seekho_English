import 'fake-indexeddb/auto'
import { beforeAll, describe, expect, it } from 'vitest'
import { localFetch, session } from './http'
import './core'
import { basicCheck, applyIssues, compareWords, fillerCount, tidyTranscript } from './speaking-grammar'
import { checkGrammar, getListeningExercises, listeningDto } from './speaking'
// The test environment is plain Node: give the session store a localStorage.
if (typeof globalThis.localStorage === 'undefined') {
  const m = new Map<string, string>()
  globalThis.localStorage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), clear: () => m.clear(), key: () => null, length: 0 } as Storage
}
import type { ListeningExercise, ListeningSummary, PronunciationResult, ReplyResponse, ScenarioSummary, SpeakingSession, SpeechCapabilities } from '../services/types'

// ------------------------------------------------------------------ built-in grammar (ported from SpeakingTests.cs)
describe('basic grammar', () => {
  it.each([
    ['I am go to office every day.', 'I am going to office every day.', 'BE_BASE_VERB'],
    ["He don't like tea.", "He doesn't like tea.", 'DONT_3RD'],
    ['She go to school.', 'She goes to school.', 'THIRD_PERSON_S'],
    ['Did you went there?', 'Did you go there?', 'DID_PAST'],
    ['We discussed about the plan.', 'We discussed the plan.', 'DISCUSS_ABOUT'],
    ['Please return back the book.', 'Please return the book.', 'REDUNDANT_BACK'],
    ['I need some informations.', 'I need some information.', 'UNCOUNTABLE_PLURAL'],
    ['I ate a apple.', 'I ate an apple.', 'A_AN_VOWEL'],
    ['He is one of my friend.', 'He is one of my friends.', 'ONE_OF_PLURAL'],
    ['I am working here since two years.', 'I am working here for two years.', 'SINCE_DURATION'],
    ['I am agree with you.', 'I agree with you.', 'AM_AGREE'],
    ['This is more better.', 'This is better.', 'MORE_COMPARATIVE'],
    ['I am having a car.', 'I have a car.', 'HAVING_POSSESSION'],
    ['Myself Rahul from Pune.', 'My name is Rahul from Pune.', 'MYSELF_NAME'],
    ['Yesterday I go to the market.', 'Yesterday I went to the market.', 'PAST_TIME_BASE'],
    ['Two days ago she eat pizza.', 'Two days ago she ate pizza.', 'PAST_TIME_BASE'],
    ['Last week, he goes to Delhi.', 'Last week, he went to Delhi.', 'PAST_TIME_BASE'],
    ['He make it go faster.', 'He makes it go faster.', 'THIRD_PERSON_S'],
  ])('fixes "%s"', (input, expected, rule) => {
    const issues = basicCheck(input)
    const hits = issues.filter((i) => i.ruleId === rule)
    expect(hits).toHaveLength(1)
    expect(hits[0].messageHindi).toBeTruthy()
    expect(applyIssues(input, issues)).toBe(expected)
  })

  it.each([
    'I am going to the office.', 'Does he go to school?', 'Can she have tea now?', 'Why does he work so late?',
    'He goes there every day and she has a car.', 'I am reading a book about an hour of history.', 'We discussed the plan at a university.',
    'I have lived here for two years, since 2020.', 'I agree. It is better now.', 'I am sorry, I am tired and I am having lunch.',
    'Yesterday I went to the market.', "Last week she didn't come.", 'Yesterday I could go there.', 'Let it go, let her study.',
  ])('stays silent on "%s"', (input) => expect(basicCheck(input)).toEqual([]))

  it('word diff, transcript tidying and fillers', () => {
    const r = compareWords('I live in Pune.', 'i leave in pune city')
    expect(r.expectedWords).toBe(4)
    expect(r.matched).toBe(3)
    expect(r.tokens.map((x) => x.status)).toEqual(['correct', 'missing', 'extra', 'correct', 'correct', 'extra'])
    expect(r.tokens[1].word).toBe('live')
    expect(compareWords('Hello', '').matched).toBe(0)
    expect(tidyTranscript('i am go   to office')).toBe('I am go to office.')
    expect(fillerCount('um I think uh you know it is fine')).toBe(3)
    expect(checkGrammar('i am go to office', true)).toMatchObject({ source: 'basic', corrected: 'I am going to office.' })
  })
})

// ------------------------------------------------------------------ routes
let adminId = ''
let childId = ''
let token = ''
async function call<T>(method: string, path: string, body?: unknown): Promise<{ status: number; data: T }> {
  const res = await localFetch(path, { method, headers: { Authorization: `Bearer ${token}` }, body: body === undefined ? null : JSON.stringify(body) })
  const text = await res.text()
  return { status: res.status, data: (text ? JSON.parse(text) : null) as T }
}
const as = (id: string) => { session.set(id); token = `local.${id}` }

beforeAll(async () => {
  const r = await localFetch('/api/auth/register', { method: 'POST', body: JSON.stringify({ userName: 'kabir', displayName: 'Kabir', password: 'Learner123' }) })
  adminId = ((await r.json()) as { user: { id: string } }).user.id
  as(adminId)
  childId = (await call<{ id: string }>('POST', '/api/admin/users', { userName: 'chotu', displayName: 'Chotu', role: 'Child', temporaryPassword: 'Learner123', ageGroup: 'Age8To12' })).data.id
}, 30000)

describe('speaking routes', () => {
  it('runs a full basic-tutor conversation', async () => {
    as(adminId)
    const caps = (await call<SpeechCapabilities>('GET', '/api/speech/capabilities')).data
    expect(caps).toEqual({ aiTutor: false, aiModel: null, grammarChecker: 'basic', serverRecognition: false, serverVoice: false, browserRecognitionAllowed: true })
    const scenarios = (await call<ScenarioSummary[]>('GET', '/api/speaking/scenarios')).data
    expect(scenarios).toHaveLength(34)
    expect(scenarios.filter((s) => s.slug.startsWith('mock-interview-'))).toHaveLength(10)

    const start = await call<SpeakingSession>('POST', '/api/speaking/sessions', { scenario: 'hr-interview' })
    expect(start.status).toBe(200)
    const s = start.data
    expect(s.engine).toBe('basic')
    expect(s.messages).toHaveLength(2)

    const say = async (text: string, inputMode = 'text', durationMs?: number) => {
      const r = await call<ReplyResponse>('POST', `/api/speaking/sessions/${s.id}/reply`, { text, inputMode, durationMs })
      expect(r.status).toBe(200)
      return r.data
    }
    const first = await say("i am go to office every day and he don't like it", 'voice', 6000)
    expect(first.learner.feedback!.corrected).toBe("I am going to office every day and he doesn't like it.")
    expect(first.learner.feedback!.explanationHindi).toContain('-ing')
    expect(first.tutor.text.startsWith('Good try!')).toBe(true)
    const second = await say('I have three years of experience in accounts.')
    expect(second.learner.feedback!.corrected).toBeNull()
    await say('I want to grow in a bigger company.')

    const ended = (await call<SpeakingSession>('POST', `/api/speaking/sessions/${s.id}/end`)).data
    expect(ended.assessment!.source).toBe('measured')
    expect(ended.assessment!.metrics.learnerTurns).toBe(3)
    expect(ended.assessment!.metrics.grammarIssues).toBe(2)
    expect(ended.assessment!.metrics.wordsPerMinute).not.toBeNull()
    expect(ended.assessment!.ai).toBeNull()
    expect(ended.messages).toHaveLength(8)
    expect((await call('POST', `/api/speaking/sessions/${s.id}/reply`, { text: 'more' })).status).toBe(409)
    await call('POST', `/api/speaking/sessions/${s.id}/end`)   // ending again awards nothing
    const dash = (await call<{ totalXp: number; speakingSessions: number }>('GET', '/api/dashboard')).data
    expect(dash.totalXp).toBe(10)
    expect(dash.speakingSessions).toBe(1)

    // private history, deletable
    expect((await call<unknown[]>('GET', '/api/speaking/sessions')).data).toHaveLength(1)
    as(childId)
    expect((await call('GET', `/api/speaking/sessions/${s.id}`)).status).toBe(404)
    as(adminId)
    expect((await call('DELETE', `/api/speaking/sessions/${s.id}`)).status).toBe(204)
    expect((await call<unknown[]>('GET', '/api/speaking/sessions')).data).toEqual([])
    expect((await call('GET', `/api/speaking/sessions/${s.id}`)).status).toBe(404)
  })

  it('children see only child-suitable scenarios and no browser recogniser', async () => {
    as(childId)
    const list = (await call<ScenarioSummary[]>('GET', '/api/speaking/scenarios')).data
    expect(list.length).toBeGreaterThan(0)
    expect(list.some((s) => s.audience === 'adults')).toBe(false)
    expect((await call('POST', '/api/speaking/sessions', { scenario: 'hr-interview' })).status).toBe(404)
    expect((await call<SpeechCapabilities>('GET', '/api/speech/capabilities')).data.browserRecognitionAllowed).toBe(false)
  })

  it('grammar route, and server-only speech routes refuse', async () => {
    as(adminId)
    const g = await call<{ source: string; corrected: string }>('POST', '/api/speech/grammar', { text: 'I am go to office.' })
    expect(g.data).toMatchObject({ source: 'basic', corrected: 'I am going to office.' })
    expect((await call('POST', '/api/speech/grammar', { text: '' })).status).toBe(400)
    expect((await call('POST', '/api/speech/tts', { text: 'Hello' })).status).toBe(503)
  })

  it('pronunciation compares words', async () => {
    as(adminId)
    expect((await call<unknown[]>('GET', '/api/pronunciation/sets')).data).toHaveLength(14)
    const r = (await call<PronunciationResult>('POST', '/api/pronunciation/check', {
      expected: 'Very well, thank you.', recognised: 'wery well thank you', engine: 'vosk',
      words: [{ word: 'wery', conf: 0.41, start: 0, end: 0.4 }, { word: 'well', conf: 0.98, start: 0.4, end: 0.8 }],
    })).data
    expect(r.accuracyPercent).toBe(75)
    expect(r.unsureWords).toEqual(['wery'])
    expect(r.tokens.map((x) => x.status)).toEqual(['missing', 'extra', 'correct', 'correct', 'correct'])
    expect(r.grammar).not.toBeNull()
    const browser = (await call<PronunciationResult>('POST', '/api/pronunciation/check', { expected: 'Very well', recognised: 'very well', engine: 'browser', words: [{ word: 'very', conf: 0.1, start: 0, end: 0 }] })).data
    expect(browser.unsureWords).toEqual([])
    expect(browser.accuracyPercent).toBe(100)
    expect((await call<unknown[]>('GET', '/api/pronunciation/history')).data).toHaveLength(2)
  })

  it('listening list and detail', async () => {
    as(adminId)
    const list = (await call<ListeningSummary[]>('GET', '/api/listening')).data
    expect(list).toHaveLength(30)
    expect(list[0].level).toBe('PreA1')
    const x = (await call<ListeningExercise>('GET', `/api/listening/${list[0].slug}`)).data
    expect(x.lines.length).toBeGreaterThanOrEqual(3)
    expect(x.questions.length).toBeGreaterThanOrEqual(3)
    expect(x.quizKey).toBe(`listening/${x.slug}`)
    expect(x.questions[0]).toMatchObject({ type: 'Mcq', topic: 'listening', difficulty: 'Easy', passage: null })
    expect(x.questions.some((q) => q.type === 'TrueFalse' && (q.answer === 'true' || q.answer === 'false'))).toBe(true)
    expect(listeningDto((await getListeningExercises()).find((e) => e.slug === x.slug)!)).toEqual(x)
    expect((await call('GET', '/api/listening/nope')).status).toBe(404)
  })
})
