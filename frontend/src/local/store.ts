import { openDB, type IDBPDatabase } from 'idb'

/**
 * GitHub-only mode: the "server" runs inside the browser. Every table the ASP.NET API kept in SQLite is an
 * IndexedDB object store here (key "id", index "userId"). Data stays on this device; the Profile page can
 * export it to a file and import it on another device.
 */
export const TABLES = [
  'users', 'profiles', 'activity', 'streaks', 'syncState', 'syncOps', 'vocab', 'progress', 'quizAttempts', 'quizResponses',
  'favourites', 'lookups', 'revision', 'dailyPractice', 'speakingSessions', 'speakingMessages', 'speakingAssessments',
  'pronunciation', 'gameScores', 'achievements', 'writing', 'assessments', 'goals', 'parentLinks', 'audit', 'kv',
  // version 2 (My Learning Journey): new tables only — existing tables and rows are never touched by an upgrade.
  'journey', 'journeyAttempts',
  // version 3 (practice features): mistake history, private diary, log of thinking / picture / story practice.
  'mistakes', 'diary', 'extrasLog',
] as const
export type TableName = (typeof TABLES)[number]
export interface Row { id: string; userId?: string; [k: string]: unknown }

const DB_NAME = 'seekho-local-server'
/** Raise by one whenever TABLES gains a table (1 = original, 2 = journey, 3 = mistakes/diary/extras). */
const DB_VERSION = 3
let dbp: Promise<IDBPDatabase> | null = null
function db() {
  dbp ??= openDB(DB_NAME, DB_VERSION, {
    upgrade(d) {
      // Additive upgrades: create whichever tables this device does not have yet.
      for (const t of TABLES) {
        if (d.objectStoreNames.contains(t)) continue
        const s = d.createObjectStore(t, { keyPath: 'id' })
        s.createIndex('userId', 'userId')
      }
    },
  })
  return dbp
}

export class Table<T extends Row = Row> {
  constructor(readonly name: TableName) {}
  async get(id: string): Promise<T | undefined> { return (await db()).get(this.name, id) as Promise<T | undefined> }
  async put(row: T): Promise<T> { await (await db()).put(this.name, row); return row }
  async del(id: string) { await (await db()).delete(this.name, id) }
  async all(): Promise<T[]> { return (await db()).getAll(this.name) as Promise<T[]> }
  async byUser(userId: string): Promise<T[]> { return (await db()).getAllFromIndex(this.name, 'userId', userId) as Promise<T[]> }
  async where(userId: string, f: (r: T) => boolean): Promise<T[]> { return (await this.byUser(userId)).filter(f) }
  async clear() { await (await db()).clear(this.name) }
}

const cache = new Map<TableName, Table>()
/** t('vocab') etc. Row shapes are documented next to the module that owns each table. */
export function t<T extends Row = Row>(name: TableName): Table<T> {
  if (!cache.has(name)) cache.set(name, new Table(name))
  return cache.get(name) as unknown as Table<T>
}

/** Whole database as plain JSON (backup / move to another device). */
export async function exportAll(): Promise<Record<string, Row[]>> {
  const out: Record<string, Row[]> = {}
  for (const n of TABLES) out[n] = await t(n).all()
  return out
}
export async function importAll(data: Record<string, Row[]>) {
  for (const n of TABLES) {
    const rows = data[n]
    if (!Array.isArray(rows)) continue
    const tbl = t(n)
    for (const r of rows) if (r && typeof r.id === 'string') await tbl.put(r)
  }
}
