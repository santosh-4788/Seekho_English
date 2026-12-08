// Family accounts (public/accounts.json): every sign-in needs the password the admin published; nothing can be claimed.
import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'

const ls = new Map<string, string>()
;(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => void ls.set(k, v), removeItem: (k: string) => void ls.delete(k) }

/** Same hashing as the app (PBKDF2-SHA256, 120,000 rounds, 16-byte salt). Test-only passwords. */
async function hashed(secret: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 120000, hash: 'SHA-256' }, key, 256)
  return { passwordHash: Buffer.from(new Uint8Array(bits)).toString('base64'), salt: Buffer.from(salt).toString('base64') }
}
let file: unknown = null
globalThis.fetch = (async (u: RequestInfo | URL) => (String(u).endsWith('accounts.json') && file
  ? new Response(JSON.stringify(file), { status: 200 }) : new Response('', { status: 404 }))) as typeof fetch

const { localFetch } = await import('./index')
const { ensureStarterAccounts, users } = await import('./core')
const call = async (method: string, path: string, body?: unknown, auth = '') => {
  const r = await localFetch(path, { method, headers: { Authorization: auth }, body: body === undefined ? null : JSON.stringify(body) })
  const t = await r.text()
  return { status: r.status, json: t ? JSON.parse(t) : null }
}

describe('family accounts', () => {
  it('sign in only with the published password; unpublished accounts cannot be claimed; nobody can register', async () => {
    const t1 = '2026-01-01T00:00:00.000Z'
    file = { accounts: [
      { userName: 'admin', displayName: 'Administrator', role: 'SuperAdmin', ...(await hashed('Test-Admin-111')), passwordSetAt: t1 },
      { userName: 'Shivansh', displayName: 'Shivansh', role: 'Student', ...(await hashed('Test-Kid-222')), passwordSetAt: t1 },
      { userName: 'Deepa', displayName: 'Deepa', role: 'Student' },   // no published password
    ] }

    expect((await call('GET', '/api/auth/registration')).json.enabled).toBe(false)
    expect((await call('POST', '/api/auth/register', { userName: 'hacker', displayName: 'Hacker', password: 'Hacker-1234' })).status).toBe(403)

    // Typing any new password no longer claims an account.
    expect((await call('POST', '/api/auth/login', { userName: 'admin', password: 'Anything-123' })).status).toBe(401)
    expect((await call('POST', '/api/auth/login', { userName: 'Deepa', password: 'Anything-123' })).status).toBe(401)
    const ok = await call('POST', '/api/auth/login', { userName: 'admin', password: 'Test-Admin-111' })
    expect(ok.status).toBe(200)
    expect(ok.json.user.roles).toEqual(['SuperAdmin'])
    const kid = await call('POST', '/api/auth/login', { userName: 'shivansh', password: 'Test-Kid-222' })
    expect(kid.json.user.roles).toEqual(['Student'])
    expect((await call('GET', '/api/admin/users', undefined, `Bearer local.${kid.json.user.id}`)).status).toBe(403)

    // The admin's publish file holds hashes only, never the password.
    await call('POST', '/api/auth/login', { userName: 'admin', password: 'Test-Admin-111' })
    const pub = await call('GET', '/api/admin/accounts-file', undefined, `Bearer local.${ok.json.user.id}`)
    expect(pub.status).toBe(200)
    expect(JSON.stringify(pub.json)).not.toContain('Test-Admin-111')
    expect(pub.json.accounts.map((a: { userName: string }) => a.userName).sort()).toEqual(['Shivansh', 'admin'])   // Deepa has no password yet

    // A newer publish replaces the password on this device; the old one stops working.
    file = { accounts: [{ userName: 'Deepa', displayName: 'Deepa', role: 'Student', ...(await hashed('Test-Deepa-333')), passwordSetAt: '2026-02-01T00:00:00.000Z' },
      { userName: 'Shivansh', displayName: 'Shivansh', role: 'Student', ...(await hashed('Test-Kid-999')), passwordSetAt: '2026-02-01T00:00:00.000Z' }] }
    const core = await import('./core')
    ;(core as unknown as { resetStarterForTests?: () => void }).resetStarterForTests?.()
    await ensureStarterAccounts()
    expect((await call('POST', '/api/auth/login', { userName: 'Deepa', password: 'Test-Deepa-333' })).status).toBe(200)
    expect((await call('POST', '/api/auth/login', { userName: 'Shivansh', password: 'Test-Kid-222' })).status).toBe(401)
    expect((await call('POST', '/api/auth/login', { userName: 'Shivansh', password: 'Test-Kid-999' })).status).toBe(200)
    expect((await users().all()).find((u) => u.userName === 'Deepa')!.publishedAt).toBe('2026-02-01T00:00:00.000Z')
  })
})
