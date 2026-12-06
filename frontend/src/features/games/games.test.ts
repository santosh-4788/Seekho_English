import { describe, expect, it } from 'vitest'
import { buildWordSearch, choices, lineCells, scrambleWord, seeded, starsFor } from './games'

describe('game rules', () => {
  it('stars match the server (40 / 70 / 90 %)', () => {
    expect([starsFor(9, 10), starsFor(7, 10), starsFor(4, 10), starsFor(3, 10), starsFor(0, 0)]).toEqual([3, 2, 1, 0, 0])
  })
  it('seeded random is repeatable (same daily challenge on every device)', () => {
    const a = seeded(42), b = seeded(42)
    expect([a(), a(), a()]).toEqual([b(), b(), b()])
  })
  it('choices contain the answer once and no duplicates', () => {
    const c = choices('cat', ['dog', 'cat', 'cow', 'dog', 'Cat'], 4, seeded(1))
    expect(c.filter((x) => x.toLowerCase() === 'cat')).toHaveLength(1)
    expect(new Set(c).size).toBe(c.length)
  })
  it('scramble never returns the word unchanged', () => {
    for (let i = 0; i < 20; i++) expect(scrambleWord('apple', seeded(i)).join('')).not.toBe('apple')
  })
})

describe('word search', () => {
  it('places every word along a straight line that reads correctly', () => {
    const words = ['LION', 'TIGER', 'ZEBRA', 'BEAR', 'DEER']
    const p = buildWordSearch(words, 8, true, seeded(7))!
    expect(p.placed.length).toBeGreaterThanOrEqual(4)
    for (const w of p.placed) {
      expect(w.cells.map(([r, c]) => p.grid[r][c]).join('')).toBe(w.word)
      const line = lineCells(w.cells[0], w.cells[w.cells.length - 1])
      expect(line).toEqual(w.cells)
    }
    expect(p.grid.every((row) => row.length === 8 && row.every((ch) => /^[A-Z]$/.test(ch)))).toBe(true)
  })
  it('rejects selections that are not straight lines', () => {
    expect(lineCells([0, 0], [1, 3])).toEqual([])
    expect(lineCells([2, 2], [0, 0])).toEqual([[2, 2], [1, 1], [0, 0]])
  })
})
