import { useEffect, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import type { ProgressRecord } from '../../services/types'
import { newId, type SyncEngine } from '../../services/sync'

/**
 * Practice progress is written to this device first (so it works offline and shows immediately) and queued for the
 * server, which awards XP once per item and returns the authoritative record on the next pull.
 */
export async function markComplete(engine: SyncEngine, contentKey: string, scorePercent?: number) {
  const all = await engine.store.allProgress()
  const existing = all.find((p) => p.contentKey === contentKey)
  const score = scorePercent === undefined ? null : Math.max(0, Math.min(100, Math.round(scorePercent)))
  await engine.store.putProgress({
    contentKey,
    status: 'Completed',
    bestScorePercent: score === null ? existing?.bestScorePercent ?? null : Math.max(existing?.bestScorePercent ?? 0, score),
    completedAt: existing?.completedAt ?? new Date().toISOString(),
    changeSeq: existing?.changeSeq ?? 0,
  })
  await engine.enqueue('lesson.complete', score === null ? { contentKey } : { contentKey, scorePercent: score }, `progress:${contentKey}`)
}

export async function recordQuiz(engine: SyncEngine, quizKey: string, topicKey: string, score: number, maxScore: number) {
  const id = newId()
  await engine.store.putQuiz({ id, quizKey, topicKey, score, maxScore, completedAt: new Date().toISOString(), changeSeq: 0 })
  await engine.enqueue('quiz.complete', { id, quizKey, topicKey, score, maxScore }, id)
}

/** Progress records (keys starting with `prefix`) keyed by content key; refreshes after every sync and local change. */
export function usePracticeProgress(prefix = 'practice/') {
  const { engine, dataVersion } = useAuth()
  const [progress, setProgress] = useState<Map<string, ProgressRecord> | null>(null)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!engine) { setProgress(new Map()); return }
    let live = true
    void engine.store.allProgress().then((rows) => {
      if (live) setProgress(new Map(rows.filter((r) => r.contentKey.startsWith(prefix)).map((r) => [r.contentKey, r])))
    })
    return () => { live = false }
  }, [engine, dataVersion, tick, prefix])
  return { progress, refresh: () => setTick((t) => t + 1) }
}

/** Lower-cased terms already in the learner's notebook, so "Save" buttons can show "Saved". */
export function useSavedTerms() {
  const { engine, dataVersion } = useAuth()
  const [terms, setTerms] = useState<Set<string>>(new Set())
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!engine) return
    let live = true
    void engine.store.allVocab().then((rows) => { if (live) setTerms(new Set(rows.filter((r) => !r.deleted).map((r) => r.term.trim().toLowerCase()))) })
    return () => { live = false }
  }, [engine, dataVersion, tick])
  return { has: (term: string) => terms.has(term.trim().toLowerCase()), refresh: () => setTick((t) => t + 1) }
}
