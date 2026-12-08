/**
 * Core of the in-browser server (GitHub-only mode): profiles & sign-in, profile settings, admin user list,
 * parent links, XP / streaks, sync operations, placement check and the dashboard.
 *
 * Accounts live only on this device. The first account created on a device becomes its administrator and can
 * add the rest of the family. No passwords are built into the code; they are stored only as PBKDF2 hashes.
 *
 * Table row shapes owned here:
 *   users        { id, userName, userNameLower, displayName, email, role, passwordHash, salt, mustChangePassword, isDisabled, createdAt, lastLoginAt, failed, lockoutUntil }
 *   profiles     { id (=userId), userId, learnerType, explanationLanguage, currentLevel, ageGroup, dailyGoalXp, timeZone, theme, onboardingCompleted, leaderboardOptIn }
 *   activity     { id, userId, activityType, reference, xpEarned, occurredAt, recordedAt, localDate }
 *   streaks      { id (=userId), userId, current, longest, lastActive }
 *   syncState    { id (=userId), userId, seq } · syncOps { id: userId:opId, userId, outcome }
 *   vocab        VocabularyDto + { userId, lastClientModifiedAt }
 *   progress     { id: userId:key, userId, contentKey, status, bestScorePercent, completedAt, changeSeq }
 *   quizAttempts { id, userId, quizKey, topicKey, mode, title, score, maxScore, selfChecked, durationSeconds, completedAt, changeSeq }
 *   quizResponses{ id, userId, attemptId, questionKey, topicKey, type, response, isCorrect, selfAssessed, answeredAt }
 *   favourites   { id: userId:type:key, userId, itemType, itemKey, createdAt, deletedAt, lastClientModifiedAt, changeSeq }
 *   assessments  { id, userId, assessmentType, score, maxScore, recommendedLevel, breakdown, createdAt }
 *   parentLinks  { id: parent:child, userId (=parent), childId } · audit { id, userId, actorUserId, action, detail, createdAt, success }
 */
import { BlobResult, fail, hooks, NO_CONTENT, route, session, syncHandlers, tokenFor, type SyncOp } from './http'
import { t, type Row } from './store'

// ------------------------------------------------------------------ shared helpers (used by every module)
export const newId = (): string => crypto.randomUUID()
export const nowIso = () => new Date().toISOString()
const pad = (n: number) => String(n).padStart(2, '0')
export const dateOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
/** The learner's calendar day (this device's time zone). */
export const today = () => dateOf(new Date())
export const addDays = (day: string, n: number) => { const d = new Date(day + 'T00:00:00'); d.setDate(d.getDate() + n); return dateOf(d) }
export const LEVELS = ['PreA1', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const
export const levelIndex = (l: string) => Math.max(0, LEVELS.indexOf(l as (typeof LEVELS)[number]))
export const clampClientTime = (iso: string | undefined) => {
  const now = Date.now(); const v = iso ? Date.parse(iso) : now
  const x = Number.isFinite(v) ? Math.min(now, Math.max(now - 30 * 86400000, v)) : now
  return new Date(x).toISOString()
}

export const XP: Record<string, (pct?: number) => number> = {
  'vocabulary.add': () => 2, 'assessment.placement': () => 20, 'lesson.complete': () => 10,
  'quiz.complete': (p = 0) => 5 + Math.floor(p / 10), 'speaking.session': () => 10, 'pronunciation.practice': () => 1,
  'assessment.fluency': () => 20, 'challenge.day': () => 10, 'game.play': (stars = 0) => 2 + stars,
}
export const xpFor = (type: string, pct?: number) => XP[type]?.(pct) ?? 0

export interface UserRow extends Row { id: string; userName: string; userNameLower: string; displayName: string; email: string | null; role: string; passwordHash: string; salt: string; mustChangePassword: boolean; isDisabled: boolean; createdAt: string; lastLoginAt: string | null; failed: number; lockoutUntil: string | null; /** When this device took the admin's published password (accounts.json passwordSetAt). */ publishedAt?: string }
export interface ProfileRow extends Row { learnerType: string; explanationLanguage: string; currentLevel: string; ageGroup: string; dailyGoalXp: number; timeZone: string; theme: string; onboardingCompleted: boolean; leaderboardOptIn: boolean }
export interface ActivityRow extends Row { userId: string; activityType: string; reference: string | null; xpEarned: number; occurredAt: string; recordedAt: string; localDate: string }

export const users = () => t<UserRow>('users')
export async function profileOf(userId: string): Promise<ProfileRow> {
  const p = await t<ProfileRow>('profiles').get(userId)
  if (p) return p
  const u = await users().get(userId)
  const child = u?.role === 'Child'
  return t<ProfileRow>('profiles').put({
    id: userId, userId, learnerType: child ? 'Child' : 'NotSet', explanationLanguage: 'Hindi', currentLevel: 'PreA1',
    ageGroup: child ? 'Age8To12' : 'NotApplicable', dailyGoalXp: 30, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
    theme: 'System', onboardingCompleted: false, leaderboardOptIn: false,
  })
}
export const isChild = async (userId: string) => (await users().get(userId))?.role === 'Child'
export const isAdminRole = (role: string) => role === 'Admin' || role === 'SuperAdmin'
export async function requireAdmin(userId: string) {
  const u = await users().get(userId)
  if (!u || !isAdminRole(u.role)) fail(403, 'Only an administrator can do this.')
  return u!
}

// ---- streaks (same rules as the server's StreakCalculator)
interface Streak { current: number; longest: number; lastActive: string | null }
const applyDay = (s: Streak, day: string): Streak => {
  if (!s.lastActive) return { current: 1, longest: Math.max(1, s.longest), lastActive: day }
  if (day <= s.lastActive) return s
  const current = day === addDays(s.lastActive, 1) ? s.current + 1 : 1
  return { current, longest: Math.max(s.longest, current), lastActive: day }
}
const rebuild = (days: string[]): Streak => {
  let s: Streak = { current: 0, longest: 0, lastActive: null }
  for (const d of [...new Set(days)].sort()) {
    if (s.lastActive && d !== addDays(s.lastActive, 1)) s = { ...s, current: 0 }
    const current = s.current + 1
    s = { current, longest: Math.max(s.longest, current), lastActive: d }
  }
  return s
}
export const effectiveStreak = (s: Streak, day: string) => (!s.lastActive ? 0 : s.lastActive >= addDays(day, -1) ? s.current : 0)
export async function streakOf(userId: string): Promise<Streak> {
  const r = await t('streaks').get(userId)
  return r ? (r as unknown as Streak) : { current: 0, longest: 0, lastActive: null }
}

/** Records learning activity (XP) and updates the streak — the equivalent of ActivityService.RecordAsync. */
export async function recordActivity(userId: string, type: string, reference: string | null, xp: number, clientTime?: string, id: string = newId()): Promise<ActivityRow> {
  const occurredAt = clampClientTime(clientTime)
  const day = dateOf(new Date(occurredAt))
  const row = await t<ActivityRow>('activity').put({ id, userId, activityType: type, reference, xpEarned: xp, occurredAt, recordedAt: nowIso(), localDate: day })
  let s = await streakOf(userId)
  if (s.lastActive && day < s.lastActive) {
    const days = (await t<ActivityRow>('activity').byUser(userId)).map((a) => a.localDate)
    const r = rebuild(days)
    s = { ...r, longest: Math.max(r.longest, s.longest) }
  } else s = applyDay(s, day)
  await t('streaks').put({ id: userId, userId, ...s })
  return row
}
export const activityOf = (userId: string) => t<ActivityRow>('activity').byUser(userId)

export async function audit(action: string, userId: string | null, actorUserId: string | null, detail: string | null, success = true) {
  await t('audit').put({ id: newId(), userId: userId ?? undefined, actorUserId, action, detail, createdAt: nowIso(), success })
}

// ------------------------------------------------------------------ passwords (PBKDF2 hashes only)
const b64 = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf instanceof Uint8Array ? buf : new Uint8Array(buf))))
async function derive(secret: string, saltB64?: string) {
  const salt = saltB64 ? Uint8Array.from(atob(saltB64), (ch) => ch.charCodeAt(0)) : crypto.getRandomValues(new Uint8Array(16))
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 120000, hash: 'SHA-256' }, key, 256)
  return { hash: b64(bits), salt: b64(salt) }
}
const secretProblem = (p: string) => (p.length < 8 ? 'Use at least 8 characters.' : !/\d/.test(p) ? 'Include at least one number.' : null)

// ------------------------------------------------------------------ DTO mapping
async function currentUserDto(u: UserRow) {
  const p = await profileOf(u.id)
  return {
    id: u.id, userName: u.userName, displayName: u.displayName, email: u.email, roles: [u.role], mustChangePassword: u.mustChangePassword,
    hasAvatar: !!(await t('kv').get(`avatar:${u.id}`)),
    profile: { learnerType: p.learnerType, explanationLanguage: p.explanationLanguage, currentLevel: p.currentLevel, ageGroup: p.ageGroup, dailyGoalXp: p.dailyGoalXp, timeZone: p.timeZone, theme: p.theme, onboardingCompleted: p.onboardingCompleted },
  }
}
const authResponse = async (u: UserRow) => ({ accessToken: tokenFor(u.id), accessTokenExpiresAt: new Date(Date.now() + 365 * 86400000).toISOString(), user: await currentUserDto(u) })

async function createUser(userName: string, displayName: string, role: string, secret: string, opts: { email?: string | null; ageGroup?: string; mustChange?: boolean } = {}) {
  if (!/^[a-zA-Z0-9._-]{3,32}$/.test(userName)) fail(400, 'Username: 3–32 letters, numbers, dots, dashes or underscores.')
  if ((await users().all()).some((x) => x.userNameLower === userName.toLowerCase())) fail(409, 'That username is already taken.')
  const prob = secretProblem(secret); if (prob) fail(400, prob)
  const { hash, salt } = await derive(secret)
  const u = await users().put({
    id: newId(), userName, userNameLower: userName.toLowerCase(), displayName: displayName.trim() || userName, email: role === 'Child' ? null : opts.email ?? null,
    role, passwordHash: hash, salt, mustChangePassword: opts.mustChange ?? true, isDisabled: false, createdAt: nowIso(), lastLoginAt: null, failed: 0, lockoutUntil: null,
  })
  const p = await profileOf(u.id)
  if (role === 'Child' && opts.ageGroup && opts.ageGroup !== 'NotApplicable') await t('profiles').put({ ...p, ageGroup: opts.ageGroup })
  return u
}
/**
 * Family accounts (public/accounts.json) are created on every device. A published account carries its password only as a
 * salted PBKDF2 hash (passwordHash + salt, made by Admin → Users → "Publish sign-in passwords") — never the password itself —
 * so it signs in with the same password on every device. An account without a published password cannot be used on a new
 * device until the admin publishes one: nobody can claim an account by typing a new password.
 * While the file lists accounts, nobody can create the first account of a device (which would make them its administrator).
 */
let starting: Promise<void> | null = null
let familyListed = false
/** The file is read once per app load; tests read it again after changing it. */
export const resetStarterForTests = () => { starting = null }
export function ensureStarterAccounts(): Promise<void> {
  starting ??= (async () => {
    const existing = (await users().all()).length > 0
    let list: { userName?: string; displayName?: string; role?: string; passwordHash?: string; salt?: string; passwordSetAt?: string }[] = []
    try {
      const res = await fetch(`${import.meta.env.BASE_URL ?? '/'}accounts.json`, { cache: 'no-cache' })
      if (res.ok) list = ((await res.json()) as { accounts?: typeof list }).accounts ?? []
    } catch { /* offline on first visit: fall back to creating the first account by hand */ }
    familyListed = list.length > 0
    const B64 = /^[A-Za-z0-9+/=]{16,200}$/
    const published = (a: (typeof list)[number]) =>
      (typeof a.passwordHash === 'string' && B64.test(a.passwordHash) && typeof a.salt === 'string' && B64.test(a.salt) ? { passwordHash: a.passwordHash, salt: a.salt } : null)
    const roles = ['SuperAdmin', 'Admin', 'Adult', 'Student', 'Parent', 'Child']
    for (const a of list.slice(0, 20)) {
      const name = String(a.userName ?? '')
      if (!/^[a-zA-Z0-9._-]{3,32}$/.test(name) || !roles.includes(String(a.role))) continue
      const pw = published(a)
      const setAt = typeof a.passwordSetAt === 'string' && !Number.isNaN(Date.parse(a.passwordSetAt)) ? a.passwordSetAt : null
      const here = (await users().all()).find((x) => x.userNameLower === name.toLowerCase())
      if (here) {
        // A newer published password replaces this device's password (the admin's latest publish wins everywhere);
        // otherwise an account that never had a password here takes the published one.
        const newer = pw && setAt && (!here.publishedAt || String(here.publishedAt) < setAt)
        if (newer || (!here.passwordHash && pw)) await users().put({ ...here, ...pw!, publishedAt: setAt ?? nowIso(), failed: 0, lockoutUntil: null, mustChangePassword: false })
        continue
      }
      // A device that already has accounts never gets an extra administrator without a published password.
      if (existing && isAdminRole(String(a.role)) && !pw) continue
      const u = await users().put({
        id: newId(), userName: name, userNameLower: name.toLowerCase(), displayName: String(a.displayName ?? name).slice(0, 64), email: null, role: String(a.role),
        passwordHash: pw?.passwordHash ?? '', salt: pw?.salt ?? '', publishedAt: pw ? (setAt ?? nowIso()) : undefined, mustChangePassword: false, isDisabled: false, createdAt: nowIso(), lastLoginAt: null, failed: 0, lockoutUntil: null,
      })
      await profileOf(u.id)
    }
  })().catch(() => { starting = null })
  return starting
}
const noAccountsYet = async () => { await ensureStarterAccounts(); return (await users().all()).length === 0 }
/** The first account of a device may register itself only when the site lists no family accounts. */
const registrationOpen = async () => (await noAccountsYet()) && !familyListed

// ------------------------------------------------------------------ auth
route('GET', '/api/auth/registration', async () => ({ enabled: await registrationOpen() }))
/** Only the very first account on a device can register itself (it becomes the device administrator). */
route('POST', '/api/auth/register', async (c) => {
  if (!(await registrationOpen())) fail(403, 'Accounts are created by the family administrator. Ask them to add you (Admin → Users).')
  const b = c.body ?? {}
  const u = await createUser(String(b.userName ?? ''), String(b.displayName ?? ''), 'SuperAdmin', String(b.password ?? ''), { email: b.email, mustChange: false })
  await audit('user.created', u.id, u.id, 'first account on this device')
  session.set(u.id)
  return authResponse(u)
})
route('POST', '/api/auth/login', async (c) => {
  const name = String(c.body?.userName ?? '').trim().toLowerCase()
  await ensureStarterAccounts()
  const u = (await users().all()).find((x) => x.userNameLower === name || (x.email && x.email.toLowerCase() === name))
  if (!u) fail(401, (await noAccountsYet()) ? 'No accounts on this device yet. Choose "Create an account" below.' : 'Incorrect username or password.')
  // An account with no password on this device cannot be claimed by typing one: the admin must publish its password first.
  if (!u!.passwordHash) fail(401, 'This account has no password on this device yet. Ask the family administrator to publish the sign-in passwords (Admin → Users).')
  if (u!.lockoutUntil && Date.parse(u!.lockoutUntil) > Date.now()) fail(423, 'Too many failed attempts. Try again in a few minutes.')
  const { hash } = await derive(String(c.body?.password ?? ''), u!.salt)
  if (hash !== u!.passwordHash) {
    const failed = u!.failed + 1
    await users().put({ ...u!, failed: failed >= 5 ? 0 : failed, lockoutUntil: failed >= 5 ? new Date(Date.now() + 10 * 60000).toISOString() : u!.lockoutUntil })
    await audit('login.failed', u!.id, null, 'bad password', false)
    fail(401, 'Incorrect username or password.')
  }
  if (u!.isDisabled) fail(403, 'This account has been disabled. Ask your administrator.')
  const updated = await users().put({ ...u!, failed: 0, lockoutUntil: null, lastLoginAt: nowIso() })
  await audit('login.success', u!.id, u!.id, null)
  session.set(u!.id)
  return authResponse(updated)
})
route('POST', '/api/auth/refresh', async () => {
  await ensureStarterAccounts()
  const id = session.get()
  const u = id ? await users().get(id) : undefined
  if (!u || u.isDisabled) { session.set(null); fail(401, 'Not signed in.') }
  return authResponse(u!)
})
route('POST', '/api/auth/logout', async () => { session.set(null); return NO_CONTENT })
route('GET', '/api/auth/me', async (c) => currentUserDto((await users().get(c.uid()))!))
route('POST', '/api/auth/forgot-password', async () => ({ message: 'Ask the administrator on this device to set a new password for you (Admin → Users → Reset password).' }))
route('POST', '/api/auth/change-password', async (c) => {
  const u = (await users().get(c.uid()))!
  if ((await derive(String(c.body?.currentPassword ?? ''), u.salt)).hash !== u.passwordHash) fail(400, 'The current password is not correct.')
  const next = String(c.body?.newPassword ?? '')
  const prob = secretProblem(next); if (prob) fail(400, prob)
  const { hash, salt } = await derive(next)
  const saved = await users().put({ ...u, passwordHash: hash, salt, mustChangePassword: false })
  await audit('password.changed', u.id, u.id, null)
  return authResponse(saved)
})

// ------------------------------------------------------------------ profile
route('PUT', '/api/profile', async (c) => {
  const id = c.uid()
  const u = (await users().get(id))!
  const p = await profileOf(id)
  const b = c.body ?? {}
  const child = u.role === 'Child'
  if (typeof b.displayName === 'string' && b.displayName.trim()) u.displayName = b.displayName.trim().slice(0, 64)
  if (b.email !== undefined && b.email !== null) { if (child) fail(403, 'Child accounts do not store an email address.'); u.email = String(b.email).trim() || null }
  const set = (k: keyof ProfileRow, v: unknown) => { if (v !== undefined && v !== null) (p as Record<string, unknown>)[k as string] = v }
  if (!child) set('learnerType', b.learnerType)
  set('explanationLanguage', b.explanationLanguage); set('currentLevel', b.currentLevel)
  if (child && b.ageGroup && b.ageGroup !== 'NotApplicable') p.ageGroup = b.ageGroup
  if (typeof b.dailyGoalXp === 'number' && b.dailyGoalXp >= 10 && b.dailyGoalXp <= 500) p.dailyGoalXp = b.dailyGoalXp
  set('timeZone', b.timeZone); set('theme', b.theme); set('onboardingCompleted', b.onboardingCompleted)
  await users().put(u); await t('profiles').put(p)
  return currentUserDto(u)
})
route('POST', '/api/profile/avatar', async (c) => {
  const f = c.form?.get('file')
  if (!(f instanceof Blob) || f.size > 1_000_000) fail(400, 'Choose a PNG, JPEG or WebP image under 1 MB.')
  const head = new Uint8Array(await (f as Blob).slice(0, 12).arrayBuffer())
  const ok = (head[0] === 0x89 && head[1] === 0x50) || (head[0] === 0xff && head[1] === 0xd8) || (head[8] === 0x57 && head[9] === 0x45)
  if (!ok) fail(400, 'Choose a PNG, JPEG or WebP image under 1 MB.')
  await t('kv').put({ id: `avatar:${c.uid()}`, userId: c.uid(), blob: f, type: (f as Blob).type })
  return NO_CONTENT
})
route('DELETE', '/api/profile/avatar', async (c) => { await t('kv').del(`avatar:${c.uid()}`); return NO_CONTENT })
route('GET', '/api/profile/avatar/:userId', async (c) => {
  const r = await t('kv').get(`avatar:${c.params.userId}`)
  if (!r) fail(404, 'No picture.')
  return new BlobResult(r!.blob as Blob)
})
route('GET', '/api/profile/sessions', async (c) => [{ id: c.uid(), createdAt: nowIso(), lastUsedAt: nowIso(), expiresAt: new Date(Date.now() + 365 * 86400000).toISOString(), userAgent: navigator.userAgent, ipAddress: 'this device', isCurrent: true }])
route('DELETE', '/api/profile/sessions/:id', async () => NO_CONTENT)
route('GET', '/api/profile/logins', async (c) => (await t('audit').byUser(c.uid())).filter((a) => String(a.action).startsWith('login'))
  .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 20)
  .map((a) => ({ at: a.createdAt, success: a.success, action: a.action, ipAddress: 'this device', userAgent: null })))

// ------------------------------------------------------------------ admin (accounts on this device)
async function adminUserDto(u: UserRow) {
  const p = await profileOf(u.id)
  const xp = (await activityOf(u.id)).reduce((s, a) => s + a.xpEarned, 0)
  const links = await t('parentLinks').all()
  return {
    id: u.id, userName: u.userName, displayName: u.displayName, email: u.email, roles: [u.role], isDisabled: u.isDisabled, mustChangePassword: u.mustChangePassword,
    isLockedOut: !!u.lockoutUntil && Date.parse(u.lockoutUntil) > Date.now(), createdAt: u.createdAt, lastLoginAt: u.lastLoginAt, level: p.currentLevel, totalXp: xp,
    currentStreak: effectiveStreak(await streakOf(u.id), today()),
    childIds: links.filter((l) => l.userId === u.id).map((l) => l.childId as string), parentIds: links.filter((l) => l.childId === u.id).map((l) => l.userId as string),
  }
}
const SETTINGS = 'settings'
async function maxUsers() { return ((await t('kv').get(SETTINGS)) as { maxUsers?: number } | undefined)?.maxUsers ?? 10 }
/** The family accounts file (public/accounts.json) with every active account's password as a salted hash — never the password. */
route('GET', '/api/admin/accounts-file', async (c) => {
  const me = await requireAdmin(c.uid()); if (me.role !== 'SuperAdmin') fail(403, 'Only a Super Admin can publish sign-in passwords.')
  const at = nowIso()
  const accounts = (await users().all()).filter((u) => !u.isDisabled && u.passwordHash).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((u) => ({ userName: u.userName, displayName: u.displayName, role: u.role, passwordHash: u.passwordHash, salt: u.salt, passwordSetAt: at }))
  await audit('accounts.published', null, me.id, `${accounts.length} accounts`)
  return { _readme: 'Family accounts for every device. Passwords are stored only as salted PBKDF2-SHA256 hashes (120,000 rounds) — never as text. Made by Admin → Users → Publish sign-in passwords.', accounts }
})
route('GET', '/api/admin/users', async (c) => { await requireAdmin(c.uid()); return Promise.all((await users().all()).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map(adminUserDto)) })
route('POST', '/api/admin/users', async (c) => {
  const me = await requireAdmin(c.uid())
  const b = c.body ?? {}
  if (!['Adult', 'Student', 'Parent', 'Child', 'Admin', 'SuperAdmin'].includes(b.role)) fail(400, 'Unknown role.')
  if (isAdminRole(b.role) && me.role !== 'SuperAdmin') fail(403, 'Only a Super Admin can create administrator accounts.')
  if ((await users().all()).filter((x) => !x.isDisabled).length >= (await maxUsers())) fail(409, 'The maximum number of active users has been reached.')
  const u = await createUser(String(b.userName ?? ''), String(b.displayName ?? ''), b.role, String(b.temporaryPassword ?? ''), { email: b.email, ageGroup: b.ageGroup })
  await audit('user.created', u.id, me.id, `role=${b.role}`)
  return { id: u.id }
})
route('PUT', '/api/admin/users/:id', async (c) => {
  const me = await requireAdmin(c.uid())
  const u = (await users().get(c.params.id)) ?? fail(404, 'User not found.')
  if (isAdminRole(u.role) && me.role !== 'SuperAdmin') fail(403, 'Only a Super Admin can edit administrator accounts.')
  const b = c.body ?? {}
  if (b.displayName) u.displayName = String(b.displayName).slice(0, 64)
  if (b.email !== undefined) u.email = u.role === 'Child' ? null : (b.email || null)
  if (b.role && b.role !== u.role) {
    if (isAdminRole(b.role) && me.role !== 'SuperAdmin') fail(403, 'Only a Super Admin can grant administrator roles.')
    if (u.id === me.id) fail(400, 'You cannot change your own role.')
    u.role = b.role
  }
  await users().put(u)
  if (b.ageGroup && u.role === 'Child') await t('profiles').put({ ...(await profileOf(u.id)), ageGroup: b.ageGroup })
  await audit('user.updated', u.id, me.id, null)
  return NO_CONTENT
})
route('POST', '/api/admin/users/:id/disabled', async (c) => {
  const me = await requireAdmin(c.uid())
  const u = (await users().get(c.params.id)) ?? fail(404, 'User not found.')
  if (u.id === me.id) fail(400, 'You cannot disable your own account.')
  await users().put({ ...u, isDisabled: !!c.body?.disabled })
  return NO_CONTENT
})
route('POST', '/api/admin/users/:id/reset-password', async (c) => {
  const me = await requireAdmin(c.uid())
  const u = (await users().get(c.params.id)) ?? fail(404, 'User not found.')
  if (isAdminRole(u.role) && me.role !== 'SuperAdmin') fail(403, 'Only a Super Admin can reset an administrator password.')
  const next = String(c.body?.temporaryPassword ?? ''); const prob = secretProblem(next); if (prob) fail(400, prob)
  const { hash, salt } = await derive(next)
  await users().put({ ...u, passwordHash: hash, salt, mustChangePassword: true, failed: 0, lockoutUntil: null })
  await audit('password.reset', u.id, me.id, null)
  return NO_CONTENT
})
route('GET', '/api/admin/users/:id/dashboard', async (c) => { await requireAdmin(c.uid()); return dashboard(c.params.id) })
route('POST', '/api/admin/parent-links', async (c) => {
  await requireAdmin(c.uid())
  const { parentUserId, childUserId, linked } = c.body ?? {}
  const id = `${parentUserId}:${childUserId}`
  if (linked === false) await t('parentLinks').del(id)
  else await t('parentLinks').put({ id, userId: parentUserId, childId: childUserId })
  return NO_CONTENT
})
route('DELETE', '/api/admin/parent-links', async (c) => { await requireAdmin(c.uid()); await t('parentLinks').del(`${c.query.get('parentUserId')}:${c.query.get('childUserId')}`); return NO_CONTENT })
route('GET', '/api/admin/reset-requests', async (c) => { await requireAdmin(c.uid()); return [] })
route('GET', '/api/admin/audit', async (c) => {
  await requireAdmin(c.uid())
  const page = Math.max(1, Number(c.query.get('page') ?? 1)); const pageSize = Math.min(100, Math.max(1, Number(c.query.get('pageSize') ?? 25)))
  const all = (await t('audit').all()).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
  const names = new Map((await users().all()).map((u) => [u.id, u.userName]))
  const items = all.slice((page - 1) * pageSize, page * pageSize).map((a, i) => ({
    id: (page - 1) * pageSize + i + 1, createdAt: a.createdAt, userId: a.userId ?? null, userName: names.get(a.userId as string) ?? null,
    actorUserId: a.actorUserId ?? null, actorUserName: names.get(a.actorUserId as string) ?? null, action: a.action, detail: a.detail, ipAddress: 'this device', success: a.success,
  }))
  return { items, total: all.length, page, pageSize }
})
route('GET', '/api/admin/settings', async (c) => { await requireAdmin(c.uid()); return { publicRegistrationEnabled: false, maxUsers: await maxUsers() } })
route('PUT', '/api/admin/settings', async (c) => {
  const me = await requireAdmin(c.uid()); if (me.role !== 'SuperAdmin') fail(403, 'Only a Super Admin can change settings.')
  const max = Number(c.body?.maxUsers); if (!(max >= 1 && max <= 1000)) fail(400, 'Maximum users must be between 1 and 1000.')
  await t('kv').put({ id: SETTINGS, maxUsers: max }); return NO_CONTENT
})

// ------------------------------------------------------------------ parent
async function linkedChildren(parentId: string) { return (await t('parentLinks').byUser(parentId)).map((l) => l.childId as string) }
route('GET', '/api/parent/children', async (c) => {
  const kids = await linkedChildren(c.uid())
  return Promise.all(kids.map(async (id) => { const u = (await users().get(id))!; return { id, displayName: u.displayName, ageGroup: (await profileOf(id)).ageGroup, dashboard: await dashboard(id) } }))
})
export const isLinkedParent = async (parentId: string, childId: string) => (await linkedChildren(parentId)).includes(childId)

// ------------------------------------------------------------------ placement check
interface PlacementDoc { id: string; passMark: number; questions: { id: string; level: string; prompt: string; hindiHint?: string; options: string[]; answer: number; explanation: string }[] }
const placementDoc = () => import('../../../learning-content/assessment/placement.json').then((m) => m.default as unknown as PlacementDoc)
route('GET', '/api/assessment/placement', async () => (await placementDoc()).questions.map((q) => ({ id: q.id, level: q.level, prompt: q.prompt, hindiHint: q.hindiHint ?? null, options: q.options })))
route('POST', '/api/assessment/placement', async (c) => {
  const userId = c.uid(); const doc = await placementDoc(); const answers = (c.body?.answers ?? {}) as Record<string, number>
  const review: unknown[] = []; const breakdown: { level: string; correct: number; total: number }[] = []
  for (const level of LEVELS) {
    const qs = doc.questions.filter((q) => q.level === level); if (!qs.length) continue
    let correct = 0
    for (const q of qs) { const chosen = answers[q.id] ?? -1; if (chosen === q.answer) correct++; review.push({ id: q.id, prompt: q.prompt, chosen, correct: q.answer, explanation: q.explanation }) }
    breakdown.push({ level, correct, total: qs.length })
  }
  let recommended: string = 'PreA1'
  for (const b of breakdown) { if (b.correct < Math.min(doc.passMark, b.total)) break; recommended = LEVELS[Math.min(levelIndex(b.level) + 1, levelIndex('C1'))] }
  const result = { score: breakdown.reduce((s, b) => s + b.correct, 0), maxScore: breakdown.reduce((s, b) => s + b.total, 0), recommendedLevel: recommended, breakdown, review }
  const first = !(await t('assessments').where(userId, (a) => a.assessmentType === 'placement')).length
  await t('assessments').put({ id: newId(), userId, assessmentType: 'placement', score: result.score, maxScore: result.maxScore, recommendedLevel: recommended, breakdown, createdAt: nowIso() })
  if (first) await recordActivity(userId, 'assessment.placement', doc.id, xpFor('assessment.placement'))
  return result
})

// ------------------------------------------------------------------ sync (the app's offline queue, applied locally)
async function nextSeq(userId: string) {
  const s = await t('syncState').get(userId)
  const seq = ((s?.seq as number) ?? 0) + 1
  await t('syncState').put({ id: userId, userId, seq })
  return seq
}
const KEY_RE = /^[a-z0-9][a-z0-9/_.-]{0,127}$/
export const cleanText = (s: unknown, max: number) => (typeof s === 'string' && s.trim() ? s.trim().slice(0, max) : null)
/** Throw from a sync handler to reject one operation without affecting the others. */
export const reject = (m: string): never => { throw Object.assign(new Error(m), { reject: true }) }
export const validKey = (k: unknown, name: string) => (typeof k === 'string' && KEY_RE.test(k) ? k : reject(`${name} is invalid`))

syncHandlers['vocab.upsert'] = async (userId, op, seq) => {
  const p = op.payload ?? {}
  if (!p.id) reject('id is required')
  const term = cleanText(p.term, 200) ?? reject('term is required')
  const ct = clampClientTime(op.clientTime)
  const tbl = t('vocab')
  let row = await tbl.get(p.id)
  if (row && row.userId !== userId) reject('not found')
  let outcome = 'applied'
  if (!row) {
    row = { id: p.id, userId, createdAt: nowIso(), version: 0, lastClientModifiedAt: ct }
    await recordActivity(userId, 'vocabulary.add', term, xpFor('vocabulary.add'), op.clientTime, op.operationId)
    for (const h of hooks.wordAdded) await h(userId, p.id)
  } else if (p.baseVersion !== row.version) {
    if (ct <= String(row.lastClientModifiedAt)) return ['stale', 'a newer edit from another device was kept']
    outcome = 'merged'
  }
  await tbl.put({
    ...row, term, hindiMeaning: cleanText(p.hindiMeaning, 500), englishMeaning: cleanText(p.englishMeaning, 500), example: cleanText(p.example, 500), notes: cleanText(p.notes, 1000),
    collection: cleanText(p.collection, 60) ?? 'Daily English', kind: ['word', 'phrase', 'sentence'].includes(p.kind) ? p.kind : 'word', isFavourite: !!p.isFavourite,
    deleted: false, version: (row.version as number) + 1, updatedAt: nowIso(), lastClientModifiedAt: ct, changeSeq: await seq(),
  })
  return [outcome, null]
}
syncHandlers['vocab.delete'] = async (userId, op, seq) => {
  const p = op.payload ?? {}
  const row = await t('vocab').get(p.id)
  if (!row || row.userId !== userId || row.deleted) return ['applied', 'nothing to delete']
  const ct = clampClientTime(op.clientTime)
  if (p.baseVersion !== row.version && ct <= String(row.lastClientModifiedAt)) return ['stale', 'the word was edited on another device after this delete']
  for (const h of hooks.wordRemoved) await h(userId, p.id)
  await t('vocab').put({ ...row, deleted: true, version: (row.version as number) + 1, updatedAt: nowIso(), lastClientModifiedAt: ct, changeSeq: await seq() })
  return ['applied', null]
}
syncHandlers['lesson.complete'] = async (userId, op, seq) => {
  const p = op.payload ?? {}
  const key = validKey(p.contentKey, 'contentKey')
  if (p.scorePercent != null && (p.scorePercent < 0 || p.scorePercent > 100)) reject('scorePercent must be 0-100')
  const id = `${userId}:${key}`
  const row = await t('progress').get(id)
  const first = !row || row.status !== 'Completed'
  await t('progress').put({
    id, userId, contentKey: key, status: 'Completed', completedAt: row?.completedAt ?? clampClientTime(op.clientTime),
    bestScorePercent: p.scorePercent != null ? Math.max((row?.bestScorePercent as number) ?? 0, p.scorePercent) : row?.bestScorePercent ?? null, changeSeq: await seq(),
  })
  if (first) await recordActivity(userId, 'lesson.complete', key, xpFor('lesson.complete'), op.clientTime, op.operationId)
  return ['applied', null]
}
syncHandlers['quiz.complete'] = async (userId, op, seq) => {
  const p = op.payload ?? {}
  if (!p.id) reject('id is required')
  const quizKey = validKey(p.quizKey, 'quizKey')
  const topicKey = validKey(p.topicKey, 'topicKey')
  if (!(p.maxScore > 0 && p.maxScore <= 1000 && p.score >= 0 && p.score <= p.maxScore)) reject('invalid score')
  if (await t('quizAttempts').get(p.id)) return ['duplicate', 'attempt already recorded']
  await t('quizAttempts').put({ id: p.id, userId, quizKey, topicKey, mode: null, title: null, score: p.score, maxScore: p.maxScore, selfChecked: 0, durationSeconds: null, completedAt: clampClientTime(op.clientTime), changeSeq: await seq() })
  await recordActivity(userId, 'quiz.complete', quizKey, xpFor('quiz.complete', Math.round((100 * p.score) / p.maxScore)), op.clientTime, op.operationId)
  return ['applied', null]
}
syncHandlers['favourite.set'] = async (userId, op, seq) => {
  const p = op.payload ?? {}
  if (!['word', 'grammar', 'lesson'].includes(p.itemType)) reject('itemType must be word, grammar or lesson')
  const key = p.itemType === 'word' ? (cleanText(p.itemKey, 120) ?? reject('itemKey is required')).toLowerCase() : /^[a-z0-9][a-z0-9-]{0,99}$/.test(p.itemKey ?? '') ? p.itemKey : reject('itemKey is invalid')
  const id = `${userId}:${p.itemType}:${key}`
  const ct = clampClientTime(op.clientTime)
  const row = await t('favourites').get(id)
  if (!row && !p.on) return ['applied', 'nothing to remove']
  if (row && ct < String(row.lastClientModifiedAt)) return ['stale', 'a newer change from another device was kept']
  await t('favourites').put({
    id, userId, itemType: p.itemType, itemKey: key, createdAt: p.on && (!row || row.deletedAt) ? nowIso() : row?.createdAt ?? nowIso(),
    deletedAt: p.on ? null : (row?.deletedAt ?? nowIso()), lastClientModifiedAt: ct, changeSeq: await seq(),
  })
  return ['applied', null]
}

route('POST', '/api/sync/push', async (c) => {
  const userId = c.uid()
  const ops = (c.body?.operations ?? []) as SyncOp[]
  const results = []
  for (const op of ops) {
    const opKey = `${userId}:${op.operationId}`
    const prior = await t('syncOps').get(opKey)
    if (prior) { results.push({ operationId: op.operationId, outcome: 'duplicate', message: `already ${prior.outcome}` }); continue }
    let outcome = 'rejected'; let message: string | null = null
    const h = syncHandlers[op.type]
    try {
      if (!h) message = `unknown operation type '${op.type}'`
      else [outcome, message] = await h(userId, op, () => nextSeq(userId))
    } catch (e) {
      if (!(e as { reject?: boolean }).reject) console.error('sync op failed', op.type, e)
      message = (e as Error).message
    }
    await t('syncOps').put({ id: opKey, userId, outcome })
    results.push({ operationId: op.operationId, outcome, message })
  }
  const s = await t('syncState').get(userId)
  return { results, serverSeq: (s?.seq as number) ?? 0, serverTime: nowIso() }
})
route('GET', '/api/sync/pull', async (c) => {
  const userId = c.uid()
  const since = Number(c.query.get('since') ?? 0)
  const s = await t('syncState').get(userId)
  const newer = <T extends Row>(rows: T[]) => rows.filter((r) => ((r.changeSeq as number) ?? 0) > since).sort((a, b) => (a.changeSeq as number) - (b.changeSeq as number))
  return {
    serverSeq: (s?.seq as number) ?? 0, serverTime: nowIso(), hasMore: false,
    vocabulary: newer(await t('vocab').byUser(userId)).map((v) => ({ id: v.id, term: v.term, hindiMeaning: v.hindiMeaning ?? null, englishMeaning: v.englishMeaning ?? null, example: v.example ?? null, notes: v.notes ?? null, collection: v.collection, kind: v.kind, isFavourite: !!v.isFavourite, createdAt: v.createdAt, updatedAt: v.updatedAt, deleted: !!v.deleted, version: v.version, changeSeq: v.changeSeq })),
    progress: newer(await t('progress').byUser(userId)).map((p) => ({ contentKey: p.contentKey, status: p.status, bestScorePercent: p.bestScorePercent ?? null, completedAt: p.completedAt ?? null, changeSeq: p.changeSeq })),
    quizAttempts: newer(await t('quizAttempts').byUser(userId)).map((q) => ({ id: q.id, quizKey: q.quizKey, topicKey: q.topicKey, score: q.score, maxScore: q.maxScore, completedAt: q.completedAt, changeSeq: q.changeSeq })),
    favourites: newer(await t('favourites').byUser(userId)).map((f) => ({ itemType: f.itemType, itemKey: f.itemKey, createdAt: f.createdAt, deleted: !!f.deletedAt, changeSeq: f.changeSeq })),
  }
})

// ------------------------------------------------------------------ dashboard
/** Modules add fields here (revision due, daily practice, speaking, recommended lessons…). */
export const dashboardExtras: ((userId: string, day: string) => Promise<Record<string, unknown>>)[] = []

export async function dashboard(userId: string) {
  const u = (await users().get(userId)) ?? fail(404, 'User not found.')
  const p = await profileOf(userId)
  const day = today()
  const acts = await activityOf(userId)
  const from = addDays(day, -13)
  const series = Array.from({ length: 14 }, (_, i) => addDays(from, i)).map((d) => ({ date: d, xp: acts.filter((a) => a.localDate === d).reduce((s, a) => s + a.xpEarned, 0) }))
  const s = await streakOf(userId)
  const quizzes = await t('quizAttempts').byUser(userId)
  const responses = (await t('quizResponses').byUser(userId)).filter((r) => !r.selfAssessed && Date.parse(String(r.answeredAt)) >= Date.now() - 90 * 86400000)
  const byTopic = new Map<string, { n: number; ok: number }>()
  for (const r of responses) { const k = String(r.topicKey); const x = byTopic.get(k) ?? { n: 0, ok: 0 }; x.n++; if (r.isCorrect) x.ok++; byTopic.set(k, x) }
  const respTopics = [...byTopic].filter(([, v]) => v.n >= 3).map(([k, v]) => ({ topicKey: k, attempts: v.n, averagePercent: Math.round((1000 * v.ok) / v.n) / 10 }))
  const attemptGroups = new Map<string, number[]>()
  for (const q of quizzes) { const k = String(q.topicKey); if (k === 'mixed' || byTopic.has(k)) continue; attemptGroups.set(k, [...(attemptGroups.get(k) ?? []), (100 * (q.score as number)) / (q.maxScore as number)]) }
  const attemptTopics = [...attemptGroups].map(([k, v]) => ({ topicKey: k, attempts: v.length, averagePercent: Math.round((10 * v.reduce((a, b) => a + b, 0)) / v.length) / 10 }))
  const weak = [...respTopics, ...attemptTopics].filter((x) => x.averagePercent < 70).sort((a, b) => a.averagePercent - b.averagePercent).slice(0, 5)
  const grammar = [...byTopic].filter(([k]) => k.startsWith('grammar/'))
  const gN = grammar.reduce((a, [, v]) => a + v.n, 0)
  const placement = (await t('assessments').where(userId, (a) => a.assessmentType === 'placement')).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0]
  const vocab = (await t('vocab').byUser(userId)).filter((v) => !v.deleted)
  const base: Record<string, unknown> = {
    displayName: u.displayName, level: p.currentLevel, totalXp: acts.reduce((a, x) => a + x.xpEarned, 0), todayXp: series[13].xp, dailyGoalXp: p.dailyGoalXp,
    currentStreak: effectiveStreak(s, day), longestStreak: s.longest, lastActiveDate: s.lastActive,
    completedLessons: (await t('progress').byUser(userId)).filter((x) => x.status === 'Completed').length,
    vocabularyCount: vocab.length, favouriteCount: vocab.filter((v) => v.isFavourite).length,
    quizzesTaken: quizzes.length, quizAveragePercent: quizzes.length ? Math.round((10 * quizzes.reduce((a, q) => a + (100 * (q.score as number)) / (q.maxScore as number), 0)) / quizzes.length) / 10 : null,
    last14Days: series, weakTopics: weak,
    recentActivity: [...acts].sort((a, b) => b.recordedAt.localeCompare(a.recordedAt)).slice(0, 10).map((a) => ({ id: a.id, activityType: a.activityType, reference: a.reference, xpEarned: a.xpEarned, occurredAt: a.occurredAt })),
    latestPlacement: placement ? { score: placement.score, maxScore: placement.maxScore, recommendedLevel: placement.recommendedLevel, takenAt: placement.createdAt } : null,
    revisionDue: 0, dailyPracticeDone: 0, dailyPracticeTotal: 0, speakingSessions: 0,
    readingDone: quizzes.filter((q) => String(q.quizKey).startsWith('reading/') || String(q.quizKey).startsWith('quiz/topic/reading')).length,
    writingDone: (await t('writing').byUser(userId)).length, grammarAccuracy: gN ? Math.round((100 * grammar.reduce((a, [, v]) => a + v.ok, 0)) / gN) : null,
    achievementsEarned: (await t('achievements').byUser(userId)).length, recommendedLessons: null,
  }
  for (const extra of dashboardExtras) Object.assign(base, await extra(userId, day))
  return base
}
route('GET', '/api/dashboard', async (c) => dashboard(c.uid()))
