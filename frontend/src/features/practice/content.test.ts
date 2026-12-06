import { describe, expect, it } from 'vitest'
import { CONTENT_KEY, KNOWN_ICONS, describeKey, keys, loadInterview, loadPhrases, loadReplies, loadStories, phraseCheck, shuffle } from './content'

const DEVANAGARI = /[ऀ-ॿ]/
const ID = /^[a-z0-9][a-z0-9-]*$/
const unique = (xs: string[]) => new Set(xs).size === xs.length

describe('practice content files', () => {
  it('interview: roles and questions are complete, unique, and key phrases appear in the model answer', async () => {
    const set = await loadInterview()
    expect(set.roles.length).toBeGreaterThanOrEqual(10)
    expect(unique(set.roles.map((r) => r.id))).toBe(true)
    for (const role of set.roles) {
      expect(role.id).toMatch(ID)
      expect(KNOWN_ICONS).toContain(role.icon)
      expect(role.hindiTitle).toMatch(DEVANAGARI)
      expect(role.questions.length).toBeGreaterThanOrEqual(5)
      expect(unique(role.questions.map((q) => q.id))).toBe(true)
      for (const q of role.questions) {
        expect(q.id).toMatch(ID)
        expect(keys.interview(role.id, q.id)).toMatch(CONTENT_KEY)
        expect(q.hindi, q.id).toMatch(DEVANAGARI)
        expect(q.tipHindi, q.id).toMatch(DEVANAGARI)
        expect(q.answer.length, q.id).toBeGreaterThan(80)
        expect(q.keyPhrases.length, q.id).toBeGreaterThanOrEqual(2)
        // Every suggested phrase must really be in the model answer, or the phrase check would be unfair.
        expect(phraseCheck(q.answer, q.keyPhrases).missing, `${role.id}/${q.id}`).toEqual([])
      }
    }
  })

  for (const kind of ['daily', 'family'] as const) {
    it(`${kind}: categories and sentences have English, Hindi and unique ids`, async () => {
      const set = await loadPhrases(kind)
      expect(set.categories.length).toBeGreaterThanOrEqual(8)
      expect(unique(set.categories.map((c) => c.id))).toBe(true)
      for (const c of set.categories) {
        expect(keys.phrases(kind, c.id)).toMatch(CONTENT_KEY)
        expect(KNOWN_ICONS).toContain(c.icon)
        expect(c.hindiTitle).toMatch(DEVANAGARI)
        expect(unique(c.phrases.map((p) => p.id))).toBe(true)
        for (const p of c.phrases) {
          expect(p.en.trim().length, p.id).toBeGreaterThan(2)
          expect(p.en.length, p.id).toBeLessThanOrEqual(200) // notebook term limit
          expect(p.hi, p.id).toMatch(DEVANAGARI)
        }
      }
    })
  }

  it('replies: every situation has replies with a valid tone and Hindi', async () => {
    const set = await loadReplies()
    expect(set.categories.length).toBeGreaterThanOrEqual(8)
    expect(unique(set.categories.map((c) => c.id))).toBe(true)
    expect(unique(set.categories.flatMap((c) => c.items.map((i) => i.id)))).toBe(true)
    for (const c of set.categories) {
      expect(keys.replies(c.id)).toMatch(CONTENT_KEY)
      expect(KNOWN_ICONS).toContain(c.icon)
      for (const item of c.items) {
        expect(item.situationHi, item.id).toMatch(DEVANAGARI)
        expect(item.replies.length, item.id).toBeGreaterThanOrEqual(1)
        for (const r of item.replies) {
          expect(['casual', 'neutral', 'formal']).toContain(r.tone)
          expect(r.hi, item.id).toMatch(DEVANAGARI)
          expect(r.en.length).toBeLessThanOrEqual(200)
        }
        if (item.avoid) expect(item.avoid.why.length, item.id).toBeGreaterThan(10)
      }
    }
  })

  it('stories: themes, quizzes and vocabulary are consistent', async () => {
    const set = await loadStories()
    const themes = new Set(set.themes.map((t) => t.id))
    expect(set.stories.length).toBeGreaterThanOrEqual(12)
    expect(unique(set.stories.map((s) => s.id))).toBe(true)
    for (const t of set.themes) {
      expect(KNOWN_ICONS).toContain(t.icon)
      expect(set.stories.some((s) => s.theme === t.id), `theme ${t.id} has stories`).toBe(true)
    }
    for (const s of set.stories) {
      expect(themes.has(s.theme), s.id).toBe(true)
      expect(keys.story(s.id)).toMatch(CONTENT_KEY)
      expect(`stories/${s.theme}`).toMatch(CONTENT_KEY)
      expect(['kids', 'adults', 'all']).toContain(s.audience)
      expect(s.paragraphs.length, s.id).toBeGreaterThanOrEqual(3)
      for (const text of [s.hindiTitle, s.hindiSummary, s.moralHindi, s.reflectionHindi]) expect(text, s.id).toMatch(DEVANAGARI)
      expect(s.questions.length, s.id).toBeGreaterThanOrEqual(3)
      for (const q of s.questions) {
        expect(q.options.length, s.id).toBeGreaterThanOrEqual(2)
        expect(unique(q.options), `${s.id}: ${q.q}`).toBe(true)
        expect(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length, `${s.id}: ${q.q}`).toBe(true)
        expect(q.explanation.length).toBeGreaterThan(5)
      }
      for (const v of s.vocabulary) {
        expect(v.hi, `${s.id}/${v.word}`).toMatch(DEVANAGARI)
        // The word should actually occur in what the learner reads (story or its lesson).
        expect([...s.paragraphs, s.moral].join(' ').toLowerCase(), `${s.id}/${v.word}`).toContain(v.word.toLowerCase())
      }
      for (const p of s.usefulPhrases) expect(p.hi).toMatch(DEVANAGARI)
    }
  })
})

describe('practice helpers', () => {
  it('phraseCheck matches whole phrases, ignoring case and punctuation', () => {
    const r = phraseCheck("Hello! In my CURRENT role, I'm now looking for growth.", ['In my current role', "I'm now looking for", 'I enjoy'])
    expect(r.used).toEqual(['In my current role', "I'm now looking for"])
    expect(r.missing).toEqual(['I enjoy'])
    expect(phraseCheck('I enjoyed it', ['I enjoy']).used).toEqual([]) // no partial-word matches
    expect(phraseCheck('I’m now looking for', ["I'm now looking for"]).used).toHaveLength(1) // curly apostrophe
    expect(phraseCheck("I said, 'I'm sorry for the trouble.'", ["I'm sorry for the trouble"]).used).toHaveLength(1) // quoted speech
  })

  it('shuffle keeps every item', () => {
    const xs = [1, 2, 3, 4, 5, 6]
    expect([...shuffle(xs)].sort()).toEqual(xs)
    expect(xs).toEqual([1, 2, 3, 4, 5, 6])
  })

  it('describeKey gives readable labels', () => {
    expect(describeKey('practice/interview/hr-general/tell-me-about-yourself')).toBe('Interview · hr general')
    expect(describeKey('practice/stories/lost-wallet')).toBe('Story · lost wallet')
  })
})
