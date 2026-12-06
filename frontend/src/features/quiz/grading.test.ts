import { describe, expect, it } from 'vitest'
import vectors from '../../../../learning-content/tools/grading-vectors.json'
import { isCorrect } from '../learn/answers'
import { answerText, grade, isSelfChecked, score, seededShuffle, wordCount } from './grading'
import { describeKey } from '../practice/content'
import type { Question } from '../../services/types'

const base: Question = {
  key: 'k', type: 'Mcq', topic: 'vocabulary', level: 'A1', difficulty: 'Easy', prompt: 'p', promptHindi: null, options: [], answer: '', accept: [],
  pairs: [], segments: [], mistake: null, checklist: [], minWords: null, autoGrade: false, explanation: null, explanationHindi: null, passage: null,
}
const q = (x: Partial<Question>): Question => ({ ...base, ...x })

describe('grading parity with the server', () => {
  it('matches every shared vector (also run by the backend tests)', () => {
    for (const c of vectors.cases) expect(isCorrect(c.input, c.answer, c.accept), `${c.input} vs ${c.answer}`).toBe(c.expected)
  })
})

describe('grade by question type', () => {
  it('auto-grades every objective type', () => {
    expect(grade(q({ type: 'Mcq', options: ['a', 'b'], answer: '1' }), '1')).toBe(true)
    expect(grade(q({ type: 'Mcq', options: ['a', 'b'], answer: '1' }), '0')).toBe(false)
    expect(grade(q({ type: 'TrueFalse', answer: 'false' }), 'false')).toBe(true)
    expect(grade(q({ type: 'FindMistake', segments: ['She', "don't", 'like'], mistake: 1, answer: "doesn't" }), '1')).toBe(true)
    expect(grade(q({ type: 'FindMistake', segments: ['She', "don't", 'like'], mistake: 1, answer: "doesn't" }), '')).toBe(false)
    const match = q({ type: 'Match', pairs: [['hot', 'cold'], ['big', 'small'], ['up', 'down']] })
    expect(grade(match, '[0,1,2]')).toBe(true)
    expect(grade(match, '[1,0,2]')).toBe(false)
    expect(grade(match, 'not json')).toBe(false)
    expect(grade(q({ type: 'Rearrange', answer: 'She is reading a book.' }), 'She is reading a book')).toBe(true)
    expect(grade(q({ type: 'Dictation', answer: 'The train leaves at six.', accept: ['The train leaves at 6.'] }), 'the train leaves at 6')).toBe(true)
    expect(grade(q({ type: 'QuestionAnswer', answer: 'Yes, I do.', autoGrade: true }), 'yes, i do')).toBe(true)
  })
  it('leaves open tasks to the learner', () => {
    for (const type of ['Writing', 'Speaking', 'TranslateEnHi', 'QuestionAnswer'] as const) {
      expect(isSelfChecked(q({ type }))).toBe(true)
      expect(grade(q({ type, answer: 'model' }), 'anything')).toBeNull()
    }
  })
  it('scores self-ratings and near-miss overrides separately', () => {
    const s = score([
      { key: 'a', response: '', auto: true, selfCorrect: null },
      { key: 'b', response: '', auto: false, selfCorrect: true },
      { key: 'c', response: '', auto: null, selfCorrect: false },
      { key: 'd', response: '', auto: false, selfCorrect: null },
    ])
    expect(s).toEqual({ score: 2, max: 4, selfChecked: 2 })
  })
  it('shows answers readably', () => {
    expect(answerText(q({ type: 'Mcq', options: ['x', 'y'], answer: '1' }))).toBe('y')
    expect(answerText(q({ type: 'TrueFalse', answer: 'true' }))).toBe('True')
    expect(answerText(q({ type: 'Match', pairs: [['a', 'b']] }))).toBe('a → b')
  })
})

describe('helpers', () => {
  it('shuffles deterministically and keeps every item', () => {
    const xs = ['a', 'b', 'c', 'd', 'e']
    expect(seededShuffle(xs, 's1')).toEqual(seededShuffle(xs, 's1'))
    expect([...seededShuffle(xs, 's1')].sort()).toEqual(xs)
  })
  it('counts words', () => { expect(wordCount('  one two   three ')).toBe(3); expect(wordCount('')).toBe(0) })
  it('labels quiz activity', () => {
    expect(describeKey('daily/2026-12-05/hi-en')).toBe('Daily practice · hi en')
    expect(describeKey('quiz/level/b1/abcd1234')).toBe('Level test · B1')
    expect(describeKey('quiz/weekly/2026-w49')).toBe('Weekly examination')
  })
})
