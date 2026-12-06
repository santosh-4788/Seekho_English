import { openDB, deleteDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { FavouriteRecord, ProgressRecord, QuizAttemptRecord, SyncOperation, Vocabulary } from './types'

/**
 * Per-user offline store (IndexedDB). Each account gets its own database so people sharing a family
 * device never see each other's data; it is deleted on sign-out.
 */
export interface OutboxEntry extends SyncOperation {
  seq?: number
  entityId: string | null
  queuedAt: number
}

export type LocalVocab = Vocabulary & { pending?: boolean }

/** A cached copy of a read-only API response (lessons, grammar, dictionary) kept for offline use. */
export interface CachedContent { path: string; data: unknown; hash: string | null; savedAt: string }
export type LocalFavourite = Omit<FavouriteRecord, 'deleted'> & { id: string }
export const favouriteId = (type: string, key: string) => `${type}:${key}`

interface SeekhoDB extends DBSchema {
  outbox: { key: number; value: OutboxEntry; indexes: { 'by-entity': string } }
  vocab: { key: string; value: LocalVocab }
  progress: { key: string; value: ProgressRecord }
  quizzes: { key: string; value: QuizAttemptRecord }
  meta: { key: string; value: unknown }
  content: { key: string; value: CachedContent }
  favourites: { key: string; value: LocalFavourite }
}

export const dbName = (userId: string) => `seekho-english-${userId}`

export class LocalStore {
  private constructor(readonly db: IDBPDatabase<SeekhoDB>, readonly name: string) {}

  static async open(userId: string): Promise<LocalStore> {
    const name = dbName(userId)
    const db = await openDB<SeekhoDB>(name, 2, {
      upgrade(d, oldVersion) {
        if (oldVersion < 1) {
          const outbox = d.createObjectStore('outbox', { keyPath: 'seq', autoIncrement: true })
          outbox.createIndex('by-entity', 'entityId')
          d.createObjectStore('vocab', { keyPath: 'id' })
          d.createObjectStore('progress', { keyPath: 'contentKey' })
          d.createObjectStore('quizzes', { keyPath: 'id' })
          d.createObjectStore('meta')
        }
        if (oldVersion < 2) {
          // Phase 2: offline copies of lessons / grammar / dictionary, and synced bookmarks.
          d.createObjectStore('content', { keyPath: 'path' })
          d.createObjectStore('favourites', { keyPath: 'id' })
        }
      },
    })
    return new LocalStore(db, name)
  }

  static async destroy(userId: string) {
    await deleteDB(dbName(userId))
  }

  close() { this.db.close() }

  // ----- outbox -----
  async queue(entry: OutboxEntry) { await this.db.add('outbox', entry) }
  outbox(limit = 50) { return this.db.getAll('outbox', undefined, limit) }
  pendingCount() { return this.db.count('outbox') }
  async removeFromOutbox(seqs: number[]) {
    const tx = this.db.transaction('outbox', 'readwrite')
    await Promise.all(seqs.map((s) => tx.store.delete(s)))
    await tx.done
  }
  async hasPendingFor(entityId: string) { return (await this.db.countFromIndex('outbox', 'by-entity', entityId)) > 0 }

  // ----- data -----
  allVocab() { return this.db.getAll('vocab') }
  getVocab(id: string) { return this.db.get('vocab', id) }
  putVocab(v: LocalVocab) { return this.db.put('vocab', v) }
  deleteVocab(id: string) { return this.db.delete('vocab', id) }
  putProgress(p: ProgressRecord) { return this.db.put('progress', p) }
  putQuiz(q: QuizAttemptRecord) { return this.db.put('quizzes', q) }
  allProgress() { return this.db.getAll('progress') }

  allQuizzes() { return this.db.getAll('quizzes') }

  // ----- offline content -----
  getContent(path: string) { return this.db.get('content', path) }
  putContent(c: CachedContent) { return this.db.put('content', c) }
  allContent() { return this.db.getAll('content') }
  clearContent() { return this.db.clear('content') }

  // ----- favourites -----
  allFavourites() { return this.db.getAll('favourites') }
  putFavourite(f: LocalFavourite) { return this.db.put('favourites', f) }
  deleteFavourite(id: string) { return this.db.delete('favourites', id) }

  // ----- meta -----
  async getMeta<T>(key: string): Promise<T | undefined> { return (await this.db.get('meta', key)) as T | undefined }
  setMeta(key: string, value: unknown) { return this.db.put('meta', value, key) }
}
