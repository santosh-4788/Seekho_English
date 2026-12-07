// A device that already has its own account: Shivansh and Deepa are added, an unclaimed admin is not.
import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ls = new Map<string, string>()
;(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => void ls.set(k, v), removeItem: (k: string) => void ls.delete(k) }
let serveAccounts = false
globalThis.fetch = (async (u: RequestInfo | URL) => serveAccounts && String(u).endsWith('accounts.json')
  ? new Response(readFileSync(join(__dirname, '../../public/accounts.json'), 'utf8'), { status: 200 })
  : new Response('', { status: 404 })) as typeof fetch

describe('starter accounts on a device that already has an account', () => {
  it('adds the learners only', async () => {
    const { users } = await import('./core')
    await users().put({ id: 'own', userName: 'papa', userNameLower: 'papa', displayName: 'Papa', email: null, role: 'SuperAdmin', passwordHash: 'x', salt: 'x', mustChangePassword: false, isDisabled: false, createdAt: new Date().toISOString(), lastLoginAt: null, failed: 0, lockoutUntil: null })
    serveAccounts = true
    const { ensureStarterAccounts } = await import('./core')
    await ensureStarterAccounts()
    const names = (await users().all()).map((u) => `${u.userName}:${u.role}`).sort()
    expect(names).toEqual(['Deepa:Student', 'Shivansh:Student', 'papa:SuperAdmin'])
  })
})
