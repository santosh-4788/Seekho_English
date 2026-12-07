// Starter accounts (public/accounts.json): created on a new device, password chosen at the first sign-in.
import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ls = new Map<string, string>()
;(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => void ls.set(k, v), removeItem: (k: string) => void ls.delete(k) }
globalThis.fetch = (async (u: RequestInfo | URL) => String(u).endsWith('accounts.json')
  ? new Response(readFileSync(join(__dirname, '../../public/accounts.json'), 'utf8'), { status: 200 })
  : new Response('', { status: 404 })) as typeof fetch

const { localFetch } = await import('./index')
const post = async (path: string, body: unknown, auth = '') => {
  const r = await localFetch(path, { method: 'POST', headers: { Authorization: auth }, body: JSON.stringify(body) })
  return { status: r.status, json: await r.json() }
}

describe('starter accounts', () => {
  it('admin, Shivansh and Deepa exist; the first sign-in sets the password', async () => {
    const reg = await localFetch('/api/auth/registration', { method: 'GET' })
    expect((await reg.json()).enabled).toBe(false)                       // accounts already exist on this device
    expect((await post('/api/auth/login', { userName: 'admin', password: 'short' })).status).toBe(400)   // weak password refused
    const first = await post('/api/auth/login', { userName: 'admin', password: 'Family-2026' })
    expect(first.status).toBe(200)
    expect(first.json.user.roles).toEqual(['SuperAdmin'])
    expect((await post('/api/auth/login', { userName: 'admin', password: 'Other-9999' })).status).toBe(401) // now fixed
    expect((await post('/api/auth/login', { userName: 'admin', password: 'Family-2026' })).status).toBe(200)
    const s = await post('/api/auth/login', { userName: 'shivansh', password: 'Shivansh-01' })
    expect(s.json.user.roles).toEqual(['Student'])
    const d = await post('/api/auth/login', { userName: 'Deepa', password: 'Deepa-2026' })
    expect(d.json.user.roles).toEqual(['Student'])
    const list = await localFetch('/api/admin/users', { method: 'GET', headers: { Authorization: `Bearer local.${d.json.user.id}` } })
    expect(list.status).toBe(403)                                         // students are not admins
  })
})

