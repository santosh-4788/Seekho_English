// A device that already has its own account: family accounts are added; an administrator only with a published password.
import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'

const ls = new Map<string, string>()
;(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => void ls.set(k, v), removeItem: (k: string) => void ls.delete(k) }
let file: unknown = null
globalThis.fetch = (async (u: RequestInfo | URL) => (file && String(u).endsWith('accounts.json')
  ? new Response(JSON.stringify(file), { status: 200 }) : new Response('', { status: 404 }))) as typeof fetch

describe('family accounts on a device that already has an account', () => {
  it('adds the learners; an administrator without a published password is not added', async () => {
    const { users, ensureStarterAccounts } = await import('./core')
    await users().put({ id: 'own', userName: 'papa', userNameLower: 'papa', displayName: 'Papa', email: null, role: 'SuperAdmin', passwordHash: 'x', salt: 'x', mustChangePassword: false, isDisabled: false, createdAt: new Date().toISOString(), lastLoginAt: null, failed: 0, lockoutUntil: null })
    file = { accounts: [{ userName: 'admin', displayName: 'Administrator', role: 'SuperAdmin' }, { userName: 'Shivansh', displayName: 'Shivansh', role: 'Student' }, { userName: 'Deepa', displayName: 'Deepa', role: 'Student' }] }
    await ensureStarterAccounts()
    const names = (await users().all()).map((u) => `${u.userName}:${u.role}`).sort()
    expect(names).toEqual(['Deepa:Student', 'Shivansh:Student', 'papa:SuperAdmin'])
  })
})
