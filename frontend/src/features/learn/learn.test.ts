import { describe, expect, it } from 'vitest'
import { isCorrect, normaliseAnswer, scorePercent } from './answers'
import { levelDownloadState, lessonPath } from './offline'
import { searchLocal } from '../../pages/learn/DictionaryPages'
import type { DictionaryEntry, LevelInfo } from '../../services/types'

describe('typed answers', () => {
  it('ignores case, spacing, curly quotes and final punctuation', () => {
    expect(isCorrect('  the SKY is   blue ', 'The sky is blue.')).toBe(true)
    expect(isCorrect('I’m fine, thank you!', "I'm fine, thank you.")).toBe(true)
    expect(isCorrect('Im fine', "I'm fine")).toBe(false)
    expect(isCorrect('It is white', 'Milk is white.', ['It is white.'])).toBe(true)
    expect(isCorrect('', 'x')).toBe(false)
    expect(normaliseAnswer('Hello ,world .')).toBe('hello, world')
  })
  it('keeps meaningful words — no partial credit', () => {
    expect(isCorrect('The cars is red', 'The cars are red.')).toBe(false)
  })
  it('computes percentages safely', () => {
    expect(scorePercent(3, 4)).toBe(75)
    expect(scorePercent(0, 0)).toBe(0)
  })
})

describe('offline download state', () => {
  const level = { slug: 'x', courses: [{ lessons: [{ slug: 'a', hash: 'h1' }, { slug: 'b', hash: 'h2' }] }] } as unknown as LevelInfo
  it('counts saved and outdated lessons', () => {
    expect(levelDownloadState(level, new Map())).toEqual({ total: 2, saved: 0, outdated: 0 })
    expect(levelDownloadState(level, new Map([[lessonPath('a'), 'h1'], [lessonPath('b'), 'old']]))).toEqual({ total: 2, saved: 2, outdated: 1 })
  })
})

describe('offline dictionary search', () => {
  const entry = (headword: string, hindiMeaning: string, hindiAlt: string[] = []) =>
    ({ headword, hindiMeaning, hindiAlt, partOfSpeech: 'adjective', level: 'A1' }) as unknown as DictionaryEntry
  const entries = [entry('happy', 'खुश', ['प्रसन्न']), entry('happiness', 'ख़ुशी'), entry('sad', 'उदास')]
  it('searches English by prefix, shortest first', () => {
    expect(searchLocal(entries, 'HAP').map((h) => h.headword)).toEqual(['happy', 'happiness'])
  })
  it('searches Hindi meanings, ignoring nukta', () => {
    expect(searchLocal(entries, 'खुशी').map((h) => h.headword)).toEqual(['happiness'])
    expect(searchLocal(entries, 'प्रसन्न').map((h) => h.headword)).toEqual(['happy'])
    expect(searchLocal(entries, '  ')).toEqual([])
  })
})
