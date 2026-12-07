/**
 * Moving a learner to another device (GitHub-only mode has no server to sync through):
 * export one account's rows to a file, import the file on the other device. The account (with its hashed
 * password) comes along, so the same username and password work there.
 */
import { t, TABLES, type Row } from './store'

export interface Backup { format: 'seekho-english-backup'; version: 1; exportedAt: string; userId: string; userName: string; tables: Record<string, Row[]> }

const ownedBy = (table: string, r: Row, userId: string) =>
  r.userId === userId || (['users', 'profiles', 'streaks', 'syncState'].includes(table) && r.id === userId)

export async function exportUser(userId: string): Promise<Backup> {
  const tables: Record<string, Row[]> = {}
  for (const name of TABLES) {
    const rows = (await t(name).all()).filter((r) => ownedBy(name, r, userId))
    // Avatars are binary blobs; keep the file small and portable by leaving them out.
    tables[name] = name === 'kv' ? rows.filter((r) => !String(r.id).startsWith('avatar:')) : rows
  }
  const u = tables.users[0]
  return { format: 'seekho-english-backup', version: 1, exportedAt: new Date().toISOString(), userId, userName: String(u?.userName ?? ''), tables }
}

/** Returns the imported account's user name. Refuses a file whose user name belongs to a different account here. */
export async function importUser(b: Backup): Promise<string> {
  if (b?.format !== 'seekho-english-backup' || b.version !== 1 || !b.tables?.users?.length) throw new Error('This is not a Seekho English backup file.')
  const incoming = b.tables.users[0]
  const clash = (await t('users').all()).find((u) => String(u.userNameLower) === String(incoming.userNameLower) && u.id !== incoming.id)
  if (clash) throw new Error(`An account named "${incoming.userName}" already exists on this device. Remove it or rename it first.`)
  for (const name of TABLES) {
    for (const r of b.tables[name] ?? []) {
      if (!r || typeof r.id !== 'string' || !ownedBy(name, r, b.userId)) continue   // only that account's rows
      await t(name).put(r)
    }
  }
  return String(incoming.userName)
}
