// Checks the dictionary module against the real bulk files in public/dict (built by tools/build-dictionary.py).
import 'fake-indexeddb/auto'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'

const store = new Map<string, string>()
;(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) }
const dir = join(__dirname, '../../public/dict')
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const rel = String(input).replace(/^.*\/dict\//, '')
  const p = join(dir, rel)
  return existsSync(p) ? new Response(readFileSync(p, 'utf8'), { status: 200 }) : new Response('', { status: 404 })
}) as typeof fetch

const { localFetch } = await import('./http')
await import('./core')
await import('./content')
let auth = ''
const call = async (path: string, body?: unknown) => {
  const r = await localFetch(path, { method: body ? 'POST' : 'GET', headers: { Authorization: auth }, body: body ? JSON.stringify(body) : null })
  return r.json()
}

describe.skipIf(!existsSync(join(dir, 'meta.json')))('bulk dictionary (real files)', () => {
  beforeAll(async () => {
    const r = await call('/api/auth/register', { userName: 'tester', displayName: 'T', password: 'Testing123' })
    auth = `Bearer local.${r.user.id}`
  })
  it('finds words that are only in the bulk dictionary, with Hindi', async () => {
    const res = await call('/api/dictionary/search?q=dire')
    const text = JSON.stringify(res)
    expect(text).toContain('direction')
    const word = await call('/api/dictionary/words/dire')
    expect(JSON.stringify(word)).toContain('निराश')
  })
  it('searches Hindi', async () => {
    expect(JSON.stringify(await call('/api/dictionary/search?q=' + encodeURIComponent('निराश')))).toMatch(/desperate|dire|hopeless/i)
  })
})
