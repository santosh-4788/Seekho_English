import { ApiError } from './api'
import { favouriteId, type LocalStore } from './localdb'
import type { SyncPullResponse, SyncPushResponse, SyncOperation, SyncResult } from './types'

export interface SyncTransport {
  push(ops: SyncOperation[]): Promise<SyncPushResponse>
  pull(since: number): Promise<SyncPullResponse>
}

export interface SyncStatus {
  online: boolean
  syncing: boolean
  pending: number
  lastSyncAt: string | null
  lastError: string | null
  /** Changes the server did not accept (stale edits, invalid data) from the most recent push. */
  notices: SyncResult[]
}

const CURSOR = 'cursor'
const LAST_SYNC = 'lastSyncAt'
const BATCH = 50

export const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (+c ^ (Math.random() * 16) >> (+c / 4)).toString(16))

/**
 * Offline-first sync: every change is written locally, queued in the outbox, then pushed in order.
 * Each queued operation has a unique id, so a retry after a lost response is acknowledged by the server
 * as a duplicate instead of being applied twice. After pushing, changes from other devices are pulled
 * using the server's per-user change cursor. The server is authoritative.
 */
export class SyncEngine {
  private listeners = new Set<(s: SyncStatus) => void>()
  private running: Promise<void> | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private stopped = false
  status: SyncStatus = { online: typeof navigator === 'undefined' ? true : navigator.onLine, syncing: false, pending: 0, lastSyncAt: null, lastError: null, notices: [] }

  constructor(readonly store: LocalStore, private transport: SyncTransport, private onDataChanged: () => void = () => {}) {}

  async init() {
    this.set({ pending: await this.store.pendingCount(), lastSyncAt: (await this.store.getMeta<string>(LAST_SYNC)) ?? null })
  }

  subscribe(fn: (s: SyncStatus) => void) {
    this.listeners.add(fn)
    fn(this.status)
    return () => { this.listeners.delete(fn) }
  }

  private set(patch: Partial<SyncStatus>) {
    this.status = { ...this.status, ...patch }
    this.listeners.forEach((l) => l(this.status))
  }

  setOnline(online: boolean) {
    this.set({ online })
    if (online) this.schedule(0)
  }

  stop() {
    this.stopped = true
    if (this.timer) clearTimeout(this.timer)
  }

  /** Queue a change for the server. The caller has already applied it to the local store. */
  async enqueue(type: string, payload: unknown, entityId: string | null = null) {
    await this.store.queue({ operationId: newId(), type, clientTime: new Date().toISOString(), payload, entityId, queuedAt: Date.now() })
    this.set({ pending: await this.store.pendingCount() })
    this.schedule(800)
  }

  schedule(delayMs = 0) {
    if (this.stopped) return
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => { void this.syncNow() }, delayMs)
  }

  syncNow(): Promise<void> {
    if (this.stopped) return Promise.resolve()
    if (this.running) return this.running
    this.running = this.run().finally(() => { this.running = null })
    return this.running
  }

  private async run() {
    this.set({ syncing: true })
    const notices: SyncResult[] = []
    try {
      // 1. push, oldest first
      for (;;) {
        const batch = await this.store.outbox(BATCH)
        if (batch.length === 0) break
        const res = await this.transport.push(batch.map(({ operationId, type, clientTime, payload }) => ({ operationId, type, clientTime, payload })))
        // Every answered operation leaves the queue: applied/duplicate/merged succeeded; stale/rejected can never succeed
        // and the pull below brings the server's version back.
        const answered = new Set(res.results.map((r) => r.operationId))
        await this.store.removeFromOutbox(batch.filter((b) => answered.has(b.operationId)).map((b) => b.seq!))
        notices.push(...res.results.filter((r) => r.outcome === 'stale' || r.outcome === 'rejected'))
        this.set({ pending: await this.store.pendingCount() })
        if (answered.size === 0) break
      }

      // 2. pull everything newer than our cursor
      let cursor = (await this.store.getMeta<number>(CURSOR)) ?? 0
      let changed = false
      for (;;) {
        const page = await this.transport.pull(cursor)
        changed = (await this.apply(page)) || changed
        cursor = page.serverSeq
        await this.store.setMeta(CURSOR, cursor)
        if (!page.hasMore) break
      }

      const now = new Date().toISOString()
      await this.store.setMeta(LAST_SYNC, now)
      this.set({ lastSyncAt: now, lastError: null, online: true, notices })
      if (changed || notices.length) this.onDataChanged()
    } catch (e) {
      const err = e as ApiError
      this.set({ lastError: err.message ?? 'Sync failed', online: err.isOffline ? false : this.status.online })
      // Retry later; network failures leave the queue untouched.
      if (err.status !== 401) this.schedule(err.isOffline ? 30_000 : 60_000)
    } finally {
      this.set({ syncing: false })
    }
  }

  private async apply(page: SyncPullResponse): Promise<boolean> {
    let changed = false
    for (const v of page.vocabulary) {
      // A word with local edits still queued keeps the local copy; the server's answer arrives on the next pull.
      if (await this.store.hasPendingFor(v.id)) continue
      if (v.deleted) await this.store.deleteVocab(v.id)
      else await this.store.putVocab({ ...v, pending: false })
      changed = true
    }
    for (const p of page.progress) { await this.store.putProgress(p); changed = true }
    for (const q of page.quizAttempts) { await this.store.putQuiz(q); changed = true }
    for (const f of page.favourites ?? []) {
      const id = favouriteId(f.itemType, f.itemKey)
      // A bookmark toggled locally and still queued keeps the local state until the server has it.
      if (await this.store.hasPendingFor(id)) continue
      if (f.deleted) await this.store.deleteFavourite(id)
      else await this.store.putFavourite({ id, itemType: f.itemType, itemKey: f.itemKey, createdAt: f.createdAt, changeSeq: f.changeSeq })
      changed = true
    }
    return changed
  }
}
