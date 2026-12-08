/**
 * My Learning Journey (Level → Chapter → Session) for the in-browser server.
 *
 * Content: learning-content/journey/outline.json (every level and session title) + level-<n>.json (full sessions).
 * An admin can replace a level's content on this device (kv "journey-level:<n>") and export it as a file to publish.
 *
 * Rules: sessions are taken in number order. Session 1 is open; each next session opens when the one before is
 * completed. A session is completed when its lesson has been read, its practice done (unless the admin turned that
 * off) and its test passed (default 80 %, admin setting). Tests can be retaken any number of times; completed
 * sessions can always be reopened. Grading happens here, from the stored answer key, never in the page.
 *
 * Table row shapes owned here:
 *   journey          { id: userId:sessionId, userId, sessionId, learnedAt, practiceDoneAt, practiceCorrect, practiceTotal,
 *                      bestScore, lastScore, attempts, passedAt, bookmarked, markedRevision, updatedAt }
 *   journeyAttempts  { id, userId, sessionId, score, max, percent, passed, at, wrong: [{ id, question, picked, answer }] }
 *   kv "journey-settings" { passMark, requirePractice, unlockAll } · kv "journey-level:<n>" { level: <level JSON>, savedAt, savedBy }
 */
import { audit, dashboardExtras, newId, nowIso, recordActivity, requireAdmin, users, XP } from './core'
import { fail, NO_CONTENT, route } from './http'
import { t, type Row } from './store'
import type {
  EnHi, JourneyAttempt, JourneyAttemptResult, JourneyCard, JourneyDashboard, JourneyLevel, JourneyOverview, JourneyProgress,
  JourneySession, JourneySessionView, JourneySettings, JourneyStatus, JourneyUserProgress, Mcq,
} from '../services/types'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Loader = () => Promise<unknown>
const outlineFile = import.meta.glob('../../../learning-content/journey/outline.json', { import: 'default' }) as Record<string, Loader>
const levelFiles = import.meta.glob('../../../learning-content/journey/level-*.json', { import: 'default' }) as Record<string, Loader>

XP['journey.session'] = () => 15

export interface JourneyRow extends Row {
  userId: string; sessionId: string; learnedAt: string | null; practiceDoneAt: string | null; practiceCorrect: number | null; practiceTotal: number | null
  bestScore: number | null; lastScore: number | null; attempts: number; passedAt: string | null; bookmarked: boolean; markedRevision: boolean; updatedAt: string
}
interface AttemptRow extends Row, Omit<JourneyAttempt, 'id'> { userId: string; ord?: number }
/** Newest first. Two attempts can share a millisecond, so the per-learner running number decides. */
const newestFirst = (a: AttemptRow, b: AttemptRow) => (b.ord ?? 0) - (a.ord ?? 0) || b.at.localeCompare(a.at)

const SETTINGS = 'journey-settings'
const LEVEL_KEY = (n: number) => `journey-level:${n}`
const SESSION_ID = /^s\d{3}$/

// =====================================================================================================
// Content
// =====================================================================================================
interface OutlineSession { id: string; number: number; title: string; hindiTitle: string; kind?: 'session' | 'assessment' }
interface OutlineLevel { level: number; slug: string; title: string; hindiTitle: string; cefr: string; description: string; hindiDescription: string; chapters: { id: string; title: string; hindiTitle: string; sessions: OutlineSession[] }[] }
interface Entry { session: OutlineSession; full: JourneySession | null; level: OutlineLevel; chapter: OutlineLevel['chapters'][number] }
interface Content { passMark: number; levels: OutlineLevel[]; entries: Entry[]; byId: Map<string, Entry> }

const isEnHi = (x: any): x is EnHi => !!x && typeof x.en === 'string' && typeof x.hi === 'string'
const isMcq = (q: any): q is Mcq => !!q && typeof q.id === 'string' && typeof q.question === 'string' && Array.isArray(q.options) && q.options.length >= 2
  && q.options.every((o: unknown) => typeof o === 'string') && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length && typeof q.explanation === 'string'

/** Problems with one session's content (empty = usable). Shared by the loader and the admin editor. */
export function sessionProblems(s: any): string[] {
  const p: string[] = []
  const where = `Session ${s?.id ?? '?'}`
  if (!s || typeof s !== 'object') return ['A session is not an object.']
  if (typeof s.id !== 'string' || !SESSION_ID.test(s.id)) p.push(`${where}: id must look like s001.`)
  if (!Number.isInteger(s.number) || s.number < 1) p.push(`${where}: number must be a whole number from 1.`)
  if (typeof s.title !== 'string' || !s.title.trim()) p.push(`${where}: title is missing.`)
  if (typeof s.hindiTitle !== 'string') p.push(`${where}: hindiTitle is missing.`)
  if (s.kind !== undefined && s.kind !== 'session' && s.kind !== 'assessment') p.push(`${where}: kind must be "session" or "assessment".`)
  if (!Array.isArray(s.test) || s.test.length < 3) p.push(`${where}: the test needs at least 3 questions.`)
  else s.test.forEach((q: any, i: number) => { if (!isMcq(q)) p.push(`${where}: test question ${i + 1} is incomplete or its answer number is outside the options.`) })
  const ids = new Set<string>()
  for (const k of ['fill', 'mcq', 'build', 'translate', 'test'] as const) for (const x of s[k] ?? []) {
    if (typeof x?.id !== 'string') { p.push(`${where}: an item in ${k} has no id.`); continue }
    if (ids.has(x.id)) p.push(`${where}: id "${x.id}" is used twice.`)
    ids.add(x.id)
  }
  if ((s.kind ?? 'session') === 'session') {
    if (!isEnHi(s.explanation)) p.push(`${where}: explanation (en + hi) is missing.`)
    for (const f of s.fill ?? []) if (typeof f.sentence !== 'string' || f.sentence.split('___').length !== 2 || typeof f.answer !== 'string') p.push(`${where}: fill "${f.id}" needs one ___ and an answer.`)
    for (const b of s.build ?? []) {
      const norm = (x: string[]) => [...x].map((w) => w.toLowerCase()).sort().join(' ')
      if (!Array.isArray(b.words) || typeof b.answer !== 'string' || norm(b.words) !== norm(b.answer.split(/\s+/))) p.push(`${where}: build "${b.id}" words must be exactly the words of the answer.`)
    }
    for (const x of s.translate ?? []) if (typeof x.hi !== 'string' || typeof x.answer !== 'string') p.push(`${where}: translate "${x.id}" needs hi and answer.`)
    for (const q of s.mcq ?? []) if (!isMcq(q)) p.push(`${where}: practice question "${q?.id}" is incomplete.`)
  }
  return p
}

/** Problems with a whole level file (used before an admin's edit is saved). */
export function levelProblems(l: any): string[] {
  if (!l || typeof l !== 'object') return ['The level is not a JSON object.']
  const p: string[] = []
  if (!Number.isInteger(l.level) || l.level < 1) p.push('level must be a whole number from 1.')
  if (!Array.isArray(l.chapters) || l.chapters.length === 0) p.push('chapters must be a non-empty list.')
  for (const c of l.chapters ?? []) {
    if (typeof c?.id !== 'string' || typeof c.title !== 'string' || !Array.isArray(c.sessions)) { p.push(`Chapter ${c?.id ?? '?'}: id, title and sessions are required.`); continue }
    for (const s of c.sessions) p.push(...sessionProblems(s))
  }
  return p
}

let contentCache: Promise<Content> | null = null
/** Forget cached content (after an admin saves or removes a level on this device). */
export const resetJourneyContent = () => { contentCache = null }

function loadContent(): Promise<Content> {
  contentCache ??= (async () => {
    const outline = (await Object.values(outlineFile)[0]()) as { passMark: number; levels: OutlineLevel[] }
    const full = new Map<string, JourneySession>()
    const chapterOverride = new Map<number, OutlineLevel>()
    const addLevel = (lv: any, source: string) => {
      if (!lv || !Array.isArray(lv.chapters)) return
      for (const c of lv.chapters) for (const s of c.sessions ?? []) {
        const problems = sessionProblems(s)
        if (problems.length) { console.warn(`journey ${source}:`, problems.join(' ')); continue }
        full.set(s.id, { kind: 'session', ...s })
      }
    }
    for (const k of Object.keys(levelFiles).sort()) addLevel(await levelFiles[k](), k)
    // Device overrides (admin edits) win over bundled files.
    for (const o of await t('kv').all()) {
      if (!String(o.id).startsWith('journey-level:')) continue
      const lv = (o as any).level
      if (levelProblems(lv).length) continue
      addLevel(lv, String(o.id))
      chapterOverride.set(lv.level, lv)
    }
    const levels: OutlineLevel[] = outline.levels.map((l) => {
      const o = chapterOverride.get(l.level)
      if (!o) return l
      // An edited level may rename or reorder chapters/sessions; keep the outline's level texts unless edited.
      return { ...l, ...pick(o, ['title', 'hindiTitle', 'description', 'hindiDescription', 'cefr']),
        chapters: o.chapters.map((c) => ({ id: c.id, title: c.title, hindiTitle: c.hindiTitle ?? '', sessions: c.sessions.map((s: any) => ({ id: s.id, number: s.number, title: s.title, hindiTitle: s.hindiTitle, kind: s.kind })) })) }
    })
    const entries: Entry[] = []
    for (const level of levels) for (const chapter of level.chapters) for (const session of chapter.sessions)
      entries.push({ session, full: full.get(session.id) ?? null, level, chapter })
    entries.sort((a, b) => a.session.number - b.session.number)
    return { passMark: outline.passMark ?? 80, levels, entries, byId: new Map(entries.map((e) => [e.session.id, e])) }
  })()
  return contentCache
}
const pick = (o: any, keys: string[]) => Object.fromEntries(keys.filter((k) => typeof o[k] === 'string').map((k) => [k, o[k]]))

// =====================================================================================================
// Settings and progress
// =====================================================================================================
async function settings(): Promise<JourneySettings> {
  const c = await loadContent()
  const s = (await t('kv').get(SETTINGS)) as any
  return { passMark: Number(s?.passMark ?? c.passMark), requirePractice: s?.requirePractice ?? true, unlockAll: s?.unlockAll ?? false }
}
const rowsOf = async (userId: string) => new Map((await t<JourneyRow>('journey').byUser(userId)).map((r) => [r.sessionId, r]))
async function rowFor(userId: string, sessionId: string): Promise<JourneyRow> {
  return (await t<JourneyRow>('journey').get(`${userId}:${sessionId}`)) ?? {
    id: `${userId}:${sessionId}`, userId, sessionId, learnedAt: null, practiceDoneAt: null, practiceCorrect: null, practiceTotal: null,
    bestScore: null, lastScore: null, attempts: 0, passedAt: null, bookmarked: false, markedRevision: false, updatedAt: nowIso(),
  }
}
const save = (r: JourneyRow) => t<JourneyRow>('journey').put({ ...r, updatedAt: nowIso() })

/** Every session's card for one learner, in journey order. */
async function cardsFor(userId: string): Promise<{ cards: JourneyCard[]; content: Content; settings: JourneySettings }> {
  const content = await loadContent()
  const st = await settings()
  const rows = await rowsOf(userId)
  const cards: JourneyCard[] = []
  let prevDone = true
  let currentGiven = false
  for (const e of content.entries) {
    const r = rows.get(e.session.id)
    const done = !!r?.passedAt
    const ready = !!e.full
    let status: JourneyStatus
    if (done) status = 'completed'
    else if (!ready) status = 'coming-soon'
    else if (st.unlockAll) status = currentGiven ? 'available' : 'current'
    else status = prevDone ? 'current' : 'locked'
    if (status === 'current') currentGiven = true
    prevDone = done
    cards.push({
      id: e.session.id, number: e.session.number, title: e.session.title, hindiTitle: e.session.hindiTitle,
      kind: e.full?.kind ?? e.session.kind ?? 'session', minutes: e.full?.minutes ?? null, ready, status,
      bestScore: r?.bestScore ?? null, attempts: r?.attempts ?? 0, bookmarked: !!r?.bookmarked, markedRevision: !!r?.markedRevision,
      level: e.level.level, chapterId: e.chapter.id,
    })
  }
  return { cards, content, settings: st }
}

export async function journeyOverview(userId: string): Promise<JourneyOverview> {
  const { cards, content, settings: st } = await cardsFor(userId)
  const byId = new Map(cards.map((c) => [c.id, c]))
  const levels: JourneyLevel[] = content.levels.map((l) => {
    const chapters = l.chapters.map((c) => ({ id: c.id, title: c.title, hindiTitle: c.hindiTitle, sessions: c.sessions.map((s) => byId.get(s.id)!).filter(Boolean) }))
    const all = chapters.flatMap((c) => c.sessions)
    return { level: l.level, slug: l.slug, title: l.title, hindiTitle: l.hindiTitle, cefr: l.cefr, description: l.description, hindiDescription: l.hindiDescription,
      chapters, completed: all.filter((s) => s.status === 'completed').length, total: all.length, ready: all.filter((s) => s.ready).length }
  })
  const completed = cards.filter((c) => c.status === 'completed').length
  const totalReady = cards.filter((c) => c.ready).length
  const attempts = (await t<AttemptRow>('journeyAttempts').byUser(userId)).sort(newestFirst).slice(0, 10)
  return {
    ...st, levels, current: cards.find((c) => c.status === 'current') ?? null, completed, totalReady, totalAll: cards.length,
    percent: cards.length ? Math.round((100 * completed) / cards.length) : 0,
    pending: cards.filter((c) => c.status === 'current' || c.status === 'available').length,
    locked: cards.filter((c) => c.status === 'locked' || c.status === 'coming-soon').length,
    recentScores: attempts.map((a) => ({ id: a.sessionId, number: byId.get(a.sessionId)?.number ?? 0, title: byId.get(a.sessionId)?.title ?? a.sessionId, percent: a.percent, passed: a.passed, at: a.at })),
  }
}

async function openable(userId: string, id: string) {
  const { cards, content, settings: st } = await cardsFor(userId)
  const i = cards.findIndex((c) => c.id === id)
  if (i < 0) fail(404, 'There is no such session.')
  const card = cards[i]
  if (card.status === 'coming-soon') fail(403, 'This session is coming soon.')
  if (card.status === 'locked') fail(403, `This session is locked. Finish session ${cards[i - 1]?.number ?? ''} first.`, { locked: true })
  return { card, prev: cards[i - 1] ?? null, next: cards[i + 1] ?? null, entry: content.byId.get(id)!, settings: st }
}

const progressOf = async (userId: string, r: JourneyRow): Promise<JourneyProgress> => ({
  learnedAt: r.learnedAt, practiceDoneAt: r.practiceDoneAt, practiceCorrect: r.practiceCorrect, practiceTotal: r.practiceTotal, bestScore: r.bestScore, passedAt: r.passedAt,
  attempts: (await t<AttemptRow>('journeyAttempts').where(userId, (a) => a.sessionId === r.sessionId)).sort(newestFirst)
    .map(({ id, sessionId, score, max, percent, passed, at, wrong }) => ({ id, sessionId, score, max, percent, passed, at, wrong })),
})


// =====================================================================================================
// Routes
// =====================================================================================================
route('GET', '/api/journey', async (c) => journeyOverview(c.uid()))

route('GET', '/api/journey/sessions/:id', async (c): Promise<JourneySessionView> => {
  const userId = c.uid()
  const { card, prev, next, entry, settings: st } = await openable(userId, c.params.id)
  const content = await loadContent()
  return {
    session: entry.full!, card, progress: await progressOf(userId, await rowFor(userId, card.id)), passMark: st.passMark, requirePractice: st.requirePractice,
    level: { level: entry.level.level, title: entry.level.title, hindiTitle: entry.level.hindiTitle },
    chapter: { id: entry.chapter.id, title: entry.chapter.title, hindiTitle: entry.chapter.hindiTitle }, prev, next,
    recap: (() => { const p = prev ? (content.byId.get(prev.id)?.full ?? null) : null; return p?.summary?.length ? { number: p.number, title: p.title, points: p.summary } : null })(),
  }
})

route('POST', '/api/journey/sessions/:id/learned', async (c) => {
  const userId = c.uid()
  const { card } = await openable(userId, c.params.id)
  const r = await rowFor(userId, card.id)
  if (!r.learnedAt) { r.learnedAt = nowIso(); await save(r) }
  return NO_CONTENT
})

route('POST', '/api/journey/sessions/:id/practice', async (c) => {
  const userId = c.uid()
  const { card } = await openable(userId, c.params.id)
  const correct = Number(c.body?.correct), total = Number(c.body?.total)
  if (!Number.isInteger(correct) || !Number.isInteger(total) || total < 0 || correct < 0 || correct > total) fail(400, 'Practice result is not valid.')
  const r = await rowFor(userId, card.id)
  r.practiceDoneAt = nowIso(); r.practiceCorrect = correct; r.practiceTotal = total
  await save(r)
  return NO_CONTENT
})

route('PUT', '/api/journey/sessions/:id/flags', async (c) => {
  const userId = c.uid()
  const { card } = await openable(userId, c.params.id)
  const r = await rowFor(userId, card.id)
  if (typeof c.body?.bookmarked === 'boolean') r.bookmarked = c.body.bookmarked
  if (typeof c.body?.markedRevision === 'boolean') r.markedRevision = c.body.markedRevision
  await save(r)
  return NO_CONTENT
})

route('POST', '/api/journey/sessions/:id/attempt', async (c): Promise<JourneyAttemptResult> => {
  const userId = c.uid()
  const { card, entry, settings: st } = await openable(userId, c.params.id)
  const s = entry.full!
  const r = await rowFor(userId, card.id)
  if (s.kind !== 'assessment' && !r.passedAt) {
    if (!r.learnedAt) fail(409, 'Read the lesson first, then take the test.')
    if (st.requirePractice && !r.practiceDoneAt) fail(409, 'Finish the practice first, then take the test.')
  }
  const answers: unknown[] = Array.isArray(c.body?.answers) ? c.body.answers : fail(400, 'Answers are missing.')
  if (answers.length !== s.test.length) fail(400, 'Answer every question.')
  const results = s.test.map((q, i) => {
    const a = answers[i]
    const picked = Number.isInteger(a) && (a as number) >= 0 && (a as number) < q.options.length ? (a as number) : null
    return { id: q.id, picked, correct: picked === q.answer }
  })
  const score = results.filter((x) => x.correct).length
  const percent = Math.round((100 * score) / s.test.length)
  const passed = percent >= st.passMark
  const attempt: AttemptRow = {
    id: newId(), userId, sessionId: s.id, score, max: s.test.length, percent, passed, at: nowIso(),
    ord: (await t<AttemptRow>('journeyAttempts').byUser(userId)).reduce((m, a) => Math.max(m, a.ord ?? 0), 0) + 1,
    wrong: results.filter((x) => !x.correct).map((x) => { const q = s.test.find((y) => y.id === x.id)!; return { id: q.id, question: q.question, picked: x.picked === null ? null : q.options[x.picked], answer: q.options[q.answer] } }),
  }
  await t<AttemptRow>('journeyAttempts').put(attempt)
  const firstPass = passed && !r.passedAt
  r.attempts += 1
  r.lastScore = percent
  r.bestScore = Math.max(r.bestScore ?? 0, percent)
  if (firstPass) { r.passedAt = attempt.at; r.markedRevision = false }
  else if (!passed && !r.passedAt) r.markedRevision = true   // failed: the session goes on the revision list
  await save(r)
  if (firstPass) await recordActivity(userId, 'journey.session', s.id, XP['journey.session']())
  const { cards } = await cardsFor(userId)
  const i = cards.findIndex((x) => x.id === s.id)
  const { id, sessionId, max, at, wrong } = attempt
  return { attempt: { id, sessionId, score, max, percent, passed, at, wrong }, passed, completed: !!r.passedAt, passMark: st.passMark, results, next: cards[i + 1] ?? null }
})

// ------------------------------------------------------------------ admin
route('GET', '/api/admin/journey/settings', async (c) => { await requireAdmin(c.uid()); return settings() })
route('PUT', '/api/admin/journey/settings', async (c) => {
  const me = await requireAdmin(c.uid())
  const passMark = Number(c.body?.passMark)
  if (!Number.isInteger(passMark) || passMark < 40 || passMark > 100) fail(400, 'Pass mark must be a whole number from 40 to 100.')
  const v = { passMark, requirePractice: c.body?.requirePractice !== false, unlockAll: c.body?.unlockAll === true }
  await t('kv').put({ id: SETTINGS, ...v })
  await audit('journey.settings', null, me.id, JSON.stringify(v))
  return NO_CONTENT
})
route('GET', '/api/admin/journey/progress', async (c): Promise<JourneyUserProgress[]> => {
  await requireAdmin(c.uid())
  const out: JourneyUserProgress[] = []
  for (const u of await users().all()) {
    const { cards } = await cardsFor(u.id)
    const rows = [...(await rowsOf(u.id)).values()]
    const best = rows.filter((r) => r.bestScore !== null).map((r) => r.bestScore as number)
    const cur = cards.find((x) => x.status === 'current')
    out.push({ userId: u.id, displayName: u.displayName, role: u.role, completed: cards.filter((x) => x.status === 'completed').length,
      current: cur ? { number: cur.number, title: cur.title } : null, lastAt: rows.map((r) => r.updatedAt).sort().at(-1) ?? null,
      averageBest: best.length ? Math.round(best.reduce((a, b) => a + b, 0) / best.length) : null, attempts: rows.reduce((a, r) => a + r.attempts, 0) })
  }
  return out.sort((a, b) => a.displayName.localeCompare(b.displayName))
})
route('GET', '/api/admin/journey/content', async (c) => {
  await requireAdmin(c.uid())
  const content = await loadContent()
  const overrides = new Set((await t('kv').all()).filter((o) => String(o.id).startsWith('journey-level:')).map((o) => String(o.id)))
  return content.levels.map((l) => {
    const sessions = content.entries.filter((e) => e.level.level === l.level)
    return { level: l.level, title: l.title, sessions: sessions.length, ready: sessions.filter((e) => e.full).length, source: overrides.has(LEVEL_KEY(l.level)) ? 'device' : 'bundled' }
  })
})
route('GET', '/api/admin/journey/content/:level', async (c) => {
  await requireAdmin(c.uid())
  const n = Number(c.params.level)
  const content = await loadContent()
  const l = content.levels.find((x) => x.level === n) ?? fail(404, 'There is no such level.')
  // The editable document: outline texts + full sessions where written (title-only stubs otherwise).
  return {
    level: l.level, slug: l.slug, title: l.title, hindiTitle: l.hindiTitle, cefr: l.cefr, description: l.description, hindiDescription: l.hindiDescription,
    chapters: l.chapters.map((ch) => ({ id: ch.id, title: ch.title, hindiTitle: ch.hindiTitle,
      sessions: ch.sessions.map((s) => content.byId.get(s.id)?.full ?? { id: s.id, number: s.number, title: s.title, hindiTitle: s.hindiTitle, kind: s.kind ?? 'session' }) })),
  }
})
route('PUT', '/api/admin/journey/content/:level', async (c) => {
  const me = await requireAdmin(c.uid())
  const n = Number(c.params.level)
  const lv = c.body
  if (lv?.level !== n) fail(400, `The document's "level" must be ${n}.`)
  // Stubs (sessions without content yet) are allowed in the editor; only written sessions are checked in full.
  const written = { ...lv, chapters: (lv.chapters ?? []).map((ch: any) => ({ ...ch, sessions: (ch.sessions ?? []).filter((s: any) => Array.isArray(s?.test)) })) }
  const problems = levelProblems(written).concat((lv.chapters ?? []).flatMap((ch: any) => (ch.sessions ?? []).filter((s: any) => typeof s?.id !== 'string' || !SESSION_ID.test(s.id)).map(() => `Chapter ${ch.id}: every session needs an id like s001.`)))
  if (problems.length) fail(400, problems.slice(0, 20).join('\n'), { problems })
  await t('kv').put({ id: LEVEL_KEY(n), level: lv, savedAt: nowIso(), savedBy: me.id })
  await audit('journey.content.save', null, me.id, `Level ${n}`)
  resetJourneyContent()
  return NO_CONTENT
})
route('DELETE', '/api/admin/journey/content/:level', async (c) => {
  const me = await requireAdmin(c.uid())
  await t('kv').del(LEVEL_KEY(Number(c.params.level)))
  await audit('journey.content.reset', null, me.id, `Level ${c.params.level}`)
  resetJourneyContent()
  return NO_CONTENT
})

// ------------------------------------------------------------------ dashboard (also shown to linked parents)
dashboardExtras.push(async (userId): Promise<{ journey: JourneyDashboard }> => {
  const o = await journeyOverview(userId)
  const cur = o.current
  const lv = cur ? o.levels.find((l) => l.level === cur.level) : null
  return { journey: {
    current: cur, levelTitle: lv?.title ?? null, chapterTitle: lv?.chapters.find((ch) => ch.id === cur?.chapterId)?.title ?? null,
    completed: o.completed, totalReady: o.totalReady, totalAll: o.totalAll, percent: o.percent, lastScore: o.recentScores[0]?.percent ?? null,
  } }
})

