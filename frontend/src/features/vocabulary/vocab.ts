import type { LocalVocab } from '../../services/localdb'
import { newId, type SyncEngine } from '../../services/sync'

export const COLLECTIONS = ['Daily English', 'Office English', 'Interview Words', 'Family & Home', 'How to Reply', 'Stories', 'Advanced Vocabulary', 'Travel English', 'Difficult Words'] as const

export interface VocabInput {
  term: string
  hindiMeaning?: string
  englishMeaning?: string
  example?: string
  notes?: string
  collection: string
  kind: 'word' | 'phrase' | 'sentence'
  isFavourite: boolean
}

const clean = (s?: string | null) => (s && s.trim() ? s.trim() : null)

/** Saves locally first (works offline), then queues the change for the server. */
export async function saveVocab(engine: SyncEngine, input: VocabInput, existing?: LocalVocab): Promise<LocalVocab> {
  const now = new Date().toISOString()
  const row: LocalVocab = {
    id: existing?.id ?? newId(),
    term: input.term.trim(),
    hindiMeaning: clean(input.hindiMeaning),
    englishMeaning: clean(input.englishMeaning),
    example: clean(input.example),
    notes: clean(input.notes),
    collection: input.collection,
    kind: input.kind,
    isFavourite: input.isFavourite,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    deleted: false,
    version: existing?.version ?? 0,      // last version confirmed by the server
    changeSeq: existing?.changeSeq ?? 0,
    pending: true,
  }
  await engine.store.putVocab(row)
  await engine.enqueue('vocab.upsert', {
    id: row.id, term: row.term, hindiMeaning: row.hindiMeaning, englishMeaning: row.englishMeaning, example: row.example,
    notes: row.notes, collection: row.collection, kind: row.kind, isFavourite: row.isFavourite, baseVersion: row.version,
  }, row.id)
  return row
}

export async function toggleFavourite(engine: SyncEngine, v: LocalVocab) {
  return saveVocab(engine, { ...v, hindiMeaning: v.hindiMeaning ?? undefined, englishMeaning: v.englishMeaning ?? undefined, example: v.example ?? undefined, notes: v.notes ?? undefined, isFavourite: !v.isFavourite }, v)
}

export async function deleteVocab(engine: SyncEngine, v: LocalVocab) {
  await engine.store.deleteVocab(v.id)
  await engine.enqueue('vocab.delete', { id: v.id, baseVersion: v.version }, v.id)
}

export function exportCsv(rows: LocalVocab[]): string {
  const esc = (s: string | null | undefined) => `"${(s ?? '').replace(/"/g, '""')}"`
  const header = ['Term', 'Kind', 'Hindi meaning', 'English meaning', 'Example', 'Notes', 'Collection', 'Favourite']
  const lines = rows.map((r) => [r.term, r.kind, r.hindiMeaning, r.englishMeaning, r.example, r.notes, r.collection, r.isFavourite ? 'yes' : 'no'].map(esc).join(','))
  // BOM so Excel opens Devanagari text correctly.
  return '﻿' + [header.map(esc).join(','), ...lines].join('\r\n')
}
