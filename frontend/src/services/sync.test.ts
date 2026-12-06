import 'fake-indexeddb/auto'
import { describe, expect, it, beforeEach } from 'vitest'
import { LocalStore } from './localdb'
import { SyncEngine, type SyncTransport } from './sync'
import { ApiError } from './api'
import { saveVocab, deleteVocab, exportCsv } from '../features/vocabulary/vocab'
import type { SyncOperation, SyncPullResponse, Vocabulary } from './types'

/** In-memory stand-in for the API that mimics the server's idempotency and change cursor. */
class FakeServer implements SyncTransport {
  seen = new Set<string>()
  rows = new Map<string, Vocabulary>()
  seq = 0
  offline = false
  pushes: SyncOperation[][] = []

  async push(ops: SyncOperation[]) {
    if (this.offline) throw new ApiError(0, 'You are offline.')
    this.pushes.push(ops)
    const results = ops.map((op) => {
      if (this.seen.has(op.operationId)) return { operationId: op.operationId, outcome: 'duplicate' as const, message: null }
      this.seen.add(op.operationId)
      const p = op.payload as { id: string; term?: string; isFavourite?: boolean }
      const existing = this.rows.get(p.id)
      const version = (existing?.version ?? 0) + 1
      this.rows.set(p.id, {
        ...(existing ?? { hindiMeaning: null, englishMeaning: null, example: null, notes: null, collection: 'Daily English', kind: 'word', createdAt: '', updatedAt: '' }),
        id: p.id, term: p.term ?? existing?.term ?? '', isFavourite: p.isFavourite ?? false,
        deleted: op.type === 'vocab.delete', version, changeSeq: ++this.seq,
      } as Vocabulary)
      return { operationId: op.operationId, outcome: 'applied' as const, message: null }
    })
    return { results, serverSeq: this.seq, serverTime: new Date().toISOString() }
  }

  async pull(since: number): Promise<SyncPullResponse> {
    if (this.offline) throw new ApiError(0, 'You are offline.')
    return { serverSeq: this.seq, serverTime: '', hasMore: false, vocabulary: [...this.rows.values()].filter((r) => r.changeSeq > since), progress: [], quizAttempts: [] }
  }
}

let n = 0
async function device(server: FakeServer, user = `u${++n}`) {
  const store = await LocalStore.open(user)
  const engine = new SyncEngine(store, server)
  engine.schedule = () => {} // tests drive syncNow() explicitly instead of timers
  await engine.init()
  return engine
}

describe('SyncEngine', () => {
  let server: FakeServer
  beforeEach(() => { server = new FakeServer() })

  it('keeps changes made offline and pushes them when back online', async () => {
    const phone = await device(server)
    server.offline = true
    await saveVocab(phone, { term: 'patience', hindiMeaning: 'धैर्य', collection: 'Daily English', kind: 'word', isFavourite: false })
    await phone.syncNow()
    expect(phone.status.pending).toBe(1)
    expect(phone.status.online).toBe(false)
    expect((await phone.store.allVocab())[0].term).toBe('patience')

    server.offline = false
    await phone.syncNow()
    expect(phone.status.pending).toBe(0)
    expect([...server.rows.values()][0].term).toBe('patience')
  })

  it('a second device of the same user receives the changes', async () => {
    const user = `shared-${++n}`
    const phone = await device(server, user)
    await saveVocab(phone, { term: 'eager', collection: 'Daily English', kind: 'word', isFavourite: true })
    await phone.syncNow()

    const laptop = await device(server, `${user}-laptop`)
    await laptop.syncNow()
    const words = await laptop.store.allVocab()
    expect(words.map((w) => w.term)).toEqual(['eager'])
    expect(words[0].isFavourite).toBe(true)
    expect(words[0].pending).toBe(false)
  })

  it('a retried push is not applied twice', async () => {
    const phone = await device(server)
    await saveVocab(phone, { term: 'retry', collection: 'Daily English', kind: 'word', isFavourite: false })
    const [op] = await phone.store.outbox()
    await server.push([op])            // first attempt reached the server but the response was "lost"
    await phone.syncNow()              // the device retries the same operation id
    expect(server.rows.get((op.payload as { id: string }).id)!.version).toBe(1)
  })

  it('deletes propagate to other devices', async () => {
    const user = `del-${++n}`
    const a = await device(server, user)
    const row = await saveVocab(a, { term: 'gone', collection: 'Daily English', kind: 'word', isFavourite: false })
    await a.syncNow()
    const b = await device(server, `${user}-b`)
    await b.syncNow()
    expect(await b.store.allVocab()).toHaveLength(1)

    await deleteVocab(a, { ...row, version: 1 })
    await a.syncNow()
    await b.syncNow()
    expect(await b.store.allVocab()).toHaveLength(0)
  })

  it('exports CSV with a BOM and escaped quotes', () => {
    const csv = exportCsv([{ id: '1', term: 'say "hi"', hindiMeaning: 'नमस्ते', englishMeaning: null, example: null, notes: null, collection: 'Daily English', kind: 'phrase', isFavourite: true, createdAt: '', updatedAt: '', deleted: false, version: 1, changeSeq: 1 }])
    expect(csv.startsWith('﻿')).toBe(true)
    expect(csv).toContain('"say ""hi"""')
  })
})
