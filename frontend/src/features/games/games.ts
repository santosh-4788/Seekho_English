import { newId, type SyncEngine } from '../../services/sync'

/** What every game engine reports when a round ends. The server derives stars from correct/total. */
export interface RoundResult { score: number; maxScore: number; correct: number; total: number; context?: string }

export const starsFor = (correct: number, total: number) => {
  if (total <= 0) return 0
  const pct = Math.floor((100 * correct) / total)
  return pct >= 90 ? 3 : pct >= 70 ? 2 : pct >= 40 ? 1 : 0
}

/** Saves a finished round on the device and queues it for the server (works offline). */
export async function submitScore(engine: SyncEngine, game: string, level: number, r: RoundResult, durationSeconds: number) {
  const id = newId()
  const maxScore = Math.max(1, Math.round(r.maxScore))
  await engine.enqueue('game.score', {
    id, game, level, score: Math.max(0, Math.min(maxScore, Math.round(r.score))), maxScore,
    correct: Math.max(0, Math.min(r.correct, r.total)), total: Math.max(1, r.total), durationSeconds: Math.round(durationSeconds), context: r.context,
  }, id)
  return id
}

export function shuffled<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] }
  return a
}

/** Seeded random (mulberry32) so the daily challenge is identical on every device. */
export function seeded(seed: number) {
  let t = seed >>> 0
  return () => {
    t += 0x6d2b79f5
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

/** Multiple-choice options: the answer plus distinct distractors, shuffled. */
export function choices(answer: string, pool: readonly string[], count: number, random: () => number = Math.random): string[] {
  const others = shuffled([...new Set(pool.filter((p) => p.trim().toLowerCase() !== answer.trim().toLowerCase()))], random).slice(0, count - 1)
  return shuffled([answer, ...others], random)
}

/** Places words in a square letter grid (across, down and — at higher levels — diagonal). Returns null if they don't fit. */
export function buildWordSearch(words: string[], size: number, diagonal: boolean, random: () => number = Math.random) {
  const grid: (string | null)[][] = Array.from({ length: size }, () => Array<string | null>(size).fill(null))
  const dirs: [number, number][] = diagonal ? [[0, 1], [1, 0], [1, 1]] : [[0, 1], [1, 0]]
  const placed: { word: string; cells: [number, number][] }[] = []
  for (const raw of words) {
    const word = raw.toUpperCase().replace(/[^A-Z]/g, '')
    if (word.length < 2 || word.length > size) continue
    let ok = false
    for (let attempt = 0; attempt < 200 && !ok; attempt++) {
      const [dr, dc] = dirs[Math.floor(random() * dirs.length)]
      const r0 = Math.floor(random() * (size - dr * (word.length - 1)))
      const c0 = Math.floor(random() * (size - dc * (word.length - 1)))
      const cells: [number, number][] = [...word].map((_, i) => [r0 + dr * i, c0 + dc * i])
      if (cells.every(([r, c], i) => grid[r][c] === null || grid[r][c] === word[i])) {
        cells.forEach(([r, c], i) => { grid[r][c] = word[i] })
        placed.push({ word, cells })
        ok = true
      }
    }
  }
  const letters = 'ABCDEFGHIJKLMNOPRSTUVWY'
  const filled = grid.map((row) => row.map((ch) => ch ?? letters[Math.floor(random() * letters.length)]))
  return placed.length === 0 ? null : { grid: filled, placed }
}

/** The letters along a straight line between two cells (empty if not a straight line). */
export function lineCells(a: [number, number], b: [number, number]): [number, number][] {
  const dr = Math.sign(b[0] - a[0]), dc = Math.sign(b[1] - a[1])
  const len = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]))
  if (!(a[0] === b[0] || a[1] === b[1] || Math.abs(b[0] - a[0]) === Math.abs(b[1] - a[1]))) return []
  return Array.from({ length: len + 1 }, (_, i) => [a[0] + dr * i, a[1] + dc * i] as [number, number])
}

export const scrambleWord = (word: string, random: () => number = Math.random) => {
  const letters = [...word.toLowerCase()]
  for (let i = 0; i < 10; i++) {
    const s = shuffled(letters, random)
    if (s.join('') !== letters.join('')) return s
  }
  return [...letters].reverse()
}
