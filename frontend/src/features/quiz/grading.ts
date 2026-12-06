import { isCorrect } from '../learn/answers'
import { newId, type SyncEngine } from '../../services/sync'
import type { Question, QuestionType } from '../../services/types'

/*
 * Instant grading on the device. Mirrors backend Grading.Grade exactly; the server re-grades every synced attempt
 * from its own copy of the question, so this is for feedback only.
 */

const SELF_CHECKED: QuestionType[] = ['TranslateEnHi', 'Writing', 'Speaking']
export const isSelfChecked = (q: Question) => SELF_CHECKED.includes(q.type) || (q.type === 'QuestionAnswer' && !q.autoGrade)
export const isTyped = (q: Question) => ['FillBlank', 'Correction', 'TranslateHiEn', 'Dictation', 'Rearrange'].includes(q.type) || (q.type === 'QuestionAnswer' && q.autoGrade)

/** true / false for auto-graded questions; null when the learner must rate their own answer. */
export function grade(q: Question, response: string | null | undefined): boolean | null {
  if (isSelfChecked(q)) return null
  const r = (response ?? '').trim()
  switch (q.type) {
    case 'Mcq':
    case 'TrueFalse':
      return r.toLowerCase() === q.answer.toLowerCase()
    case 'FindMistake':
      return r !== '' && Number(r) === q.mistake
    case 'Match':
      try {
        const order = JSON.parse(r) as number[]
        return Array.isArray(order) && order.length === q.pairs.length && order.every((v, i) => v === i)
      } catch { return false }
    default:
      return isCorrect(r, q.answer, q.accept)
  }
}

/** The correct answer as text, for showing after an answer. */
export function answerText(q: Question): string {
  switch (q.type) {
    case 'Mcq': return q.options[Number(q.answer)] ?? q.answer
    case 'TrueFalse': return q.answer === 'true' ? 'True' : 'False'
    case 'FindMistake': return q.mistake !== null ? `“${q.segments[q.mistake]}” → “${q.answer}”` : q.answer
    case 'Match': return q.pairs.map(([a, b]) => `${a} → ${b}`).join(' · ')
    default: return q.answer
  }
}

export interface Answer {
  key: string
  response: string
  /** Auto grade (null = self-checked). */
  auto: boolean | null
  /** Learner's own rating for self-checked items, or "count mine as correct" for a near-miss typed answer. */
  selfCorrect: boolean | null
}

export const isRight = (a: Answer) => a.auto === true || a.selfCorrect === true

export function score(answers: Answer[]) {
  return {
    score: answers.filter(isRight).length,
    max: answers.length,
    selfChecked: answers.filter((a) => a.auto === null || (a.auto === false && a.selfCorrect === true)).length,
  }
}

/**
 * Saves a finished quiz on this device and queues it for the server (works offline). Mirrors the server's
 * QuizAttempt so section completion shows immediately.
 */
export async function submitAttempt(engine: SyncEngine, quizKey: string, mode: string, title: string, answers: Answer[], durationSeconds: number | null) {
  const id = newId()
  const s = score(answers)
  const topic = 'mixed'
  await engine.store.putQuiz({ id, quizKey, topicKey: topic, score: s.score, maxScore: Math.max(1, s.max), completedAt: new Date().toISOString(), changeSeq: 0 })
  await engine.enqueue('quiz.submit', {
    id, quizKey, mode, title, durationSeconds,
    responses: answers.map((a) => ({ questionKey: a.key, response: a.response, selfCorrect: a.selfCorrect })),
  }, id)
  return { id, ...s }
}

/** Revision flashcard rating → SM-2 quality. */
export const QUALITY = { again: 1, hard: 3, good: 4, easy: 5 } as const

export async function reviewItem(engine: SyncEngine, itemType: 'question' | 'word', itemKey: string, quality: number) {
  await engine.enqueue('revision.review', { itemType, itemKey, quality }, `revision:${itemType}:${itemKey}`)
}

/** Shuffle with a seed so a re-render never reorders options under the learner's finger. */
export function seededShuffle<T>(items: T[], seed: string): T[] {
  let h = 2166136261
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  const rnd = () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296 }
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] }
  return a
}

export const wordCount = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0)
