/**
 * A tiny request router so the app's existing api('/api/...') calls are answered inside the browser
 * (GitHub-only mode). Handlers receive the signed-in user and return the same JSON the ASP.NET API returned.
 */
export interface Ctx {
  method: string
  path: string
  params: Record<string, string>
  query: URLSearchParams
  body: any // eslint-disable-line @typescript-eslint/no-explicit-any
  form: FormData | null
  userId: string | null
  /** Throws 401 when nobody is signed in. */
  uid(): string
}

export class HttpError extends Error {
  constructor(readonly status: number, message: string, readonly extra?: Record<string, unknown>) { super(message) }
}
export const fail = (status: number, message: string, extra?: Record<string, unknown>): never => { throw new HttpError(status, message, extra) }
/** Return this from a handler for an empty 204 response. */
export const NO_CONTENT = Symbol('no-content')
/** Return this from a handler to send binary data. */
export class BlobResult { constructor(readonly blob: Blob) {} }

type Handler = (c: Ctx) => unknown | Promise<unknown>
interface RouteDef { method: string; re: RegExp; keys: string[]; handler: Handler }
const routes: RouteDef[] = []

/** route('GET', '/api/lessons/:slug', handler). More specific routes should be registered first. */
export function route(method: string, pattern: string, handler: Handler) {
  const keys: string[] = []
  const re = new RegExp('^' + pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/:(\w+)/g, (_, k: string) => { keys.push(k); return '([^/]+)' }) + '/?$')
  routes.push({ method, re, keys, handler })
}

/** Sync operation types handled by modules: (userId, op) → [outcome, message]. */
export interface SyncOp { operationId: string; type: string; clientTime: string; payload: any } // eslint-disable-line @typescript-eslint/no-explicit-any
export type SyncHandler = (userId: string, op: SyncOp, seq: () => Promise<number>) => Promise<[string, string | null]>
export const syncHandlers: Record<string, SyncHandler> = {}

/** Hooks between modules (e.g. a saved word enters revision). */
export const hooks = {
  wordAdded: [] as ((userId: string, wordId: string) => Promise<void>)[],
  wordRemoved: [] as ((userId: string, wordId: string) => Promise<void>)[],
}

const SESSION = 'seekho-local-session'
export const session = {
  get: () => localStorage.getItem(SESSION),
  set: (id: string | null) => (id ? localStorage.setItem(SESSION, id) : localStorage.removeItem(SESSION)),
}
export const tokenFor = (userId: string) => `local.${userId}`

const json = (status: number, data: unknown) =>
  new Response(data === undefined ? null : JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })

export async function localFetch(path: string, init: { method?: string; headers?: Record<string, string>; body?: BodyInit | null }): Promise<Response> {
  const method = (init.method ?? 'GET').toUpperCase()
  const url = new URL(path, 'http://local')
  const auth = init.headers?.Authorization ?? ''
  const tokenUser = auth.startsWith('Bearer local.') ? auth.slice('Bearer local.'.length) : null
  const userId = tokenUser && tokenUser === session.get() ? tokenUser : null
  let body: unknown = undefined
  let form: FormData | null = null
  if (init.body instanceof FormData) form = init.body
  else if (typeof init.body === 'string' && init.body.length) { try { body = JSON.parse(init.body) } catch { return json(400, { title: 'Bad request', detail: 'Malformed JSON.' }) } }

  for (const r of routes) {
    if (r.method !== method) continue
    const m = r.re.exec(url.pathname)
    if (!m) continue
    const params: Record<string, string> = {}
    r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]) })
    const ctx: Ctx = {
      method, path: url.pathname, params, query: url.searchParams, body, form, userId,
      uid: () => userId ?? fail(401, 'Not signed in.'),
    }
    try {
      const out = await r.handler(ctx)
      if (out === NO_CONTENT || out === undefined) return new Response(null, { status: 204 })
      if (out instanceof BlobResult) return new Response(out.blob, { status: 200 })
      return json(200, out)
    } catch (e) {
      if (e instanceof HttpError) return json(e.status, { title: e.message, detail: e.message, status: e.status, ...e.extra })
      console.error('local server error', method, url.pathname, e)
      return json(500, { title: 'Something went wrong', detail: (e as Error).message })
    }
  }
  return json(404, { title: 'Not available', detail: 'This feature needs the online server and is not available in the GitHub version.' })
}
