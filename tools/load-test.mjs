// Load test: simulates N learners (default 10, the portal's maximum) using the API at the same time.
// Uses only Node's built-in fetch — no dependencies, nothing paid.
//
//   node tools/load-test.mjs <baseUrl> <adminUser> <adminPassword> [--users 10] [--seconds 60] [--think 300]
//
// Run it against a THROWAWAY database, never the live one: it creates learner accounts (loadtest-1..N-1; the admin is user N),
// saves words and quiz attempts for them. --think is the pause in ms between a learner's requests (0 = stress).
const args = process.argv.slice(2)
const flag = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? Number(args[i + 1]) : def }
const [base, adminUser, adminPass] = args.filter((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'))
if (!base || !adminUser || !adminPass) { console.error('Usage: node tools/load-test.mjs <baseUrl> <adminUser> <adminPassword> [--users 10] [--seconds 60] [--think 300]'); process.exit(2) }
const USERS = flag('users', 10), SECONDS = flag('seconds', 60), THINK = flag('think', 300)
const PASSWORD = `Load-test-${Date.now() % 100000}9`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

class Client {
  token = null
  async call(method, path, body) {
    const headers = { 'X-Requested-With': 'EnglishLearningPortal' }
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    if (this.token) headers.Authorization = `Bearer ${this.token}`
    for (;;) {
      const t = performance.now()
      const r = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
      const text = await r.text()
      const ms = performance.now() - t
      // Setup only: sign-in is limited to 20 a minute per address, so wait instead of failing.
      if (r.status === 429 && path.startsWith('/api/auth')) { process.stdout.write(' (sign-in limit reached, waiting 60 s)'); await sleep(61000); continue }
      return { status: r.status, json: text && r.headers.get('content-type')?.includes('json') ? JSON.parse(text) : null, ms }
    }
  }
  async signIn(user, pass, next) {
    let r = await this.call('POST', '/api/auth/login', { userName: user, password: pass })
    if (r.status !== 200) throw new Error(`sign-in failed for ${user}: ${r.status}`)
    this.token = r.json.accessToken
    if (r.json.user.mustChangePassword) {
      r = await this.call('POST', '/api/auth/change-password', { currentPassword: pass, newPassword: next })
      if (r.status !== 200) throw new Error(`password change failed for ${user}: ${r.status}`)
      this.token = r.json.accessToken
    }
  }
}

// ----- setup -----
process.stdout.write(`Setting up ${USERS} learners`)
const admin = new Client()
await admin.signIn(adminUser, adminPass, process.env.NEW_ADMIN_PASSWORD ?? `Admin-${Date.now()}9`)
const existing = new Map(((await admin.call('GET', '/api/admin/users')).json ?? []).map((u) => [u.userName, u.id]))
const learners = []
// The portal allows 10 accounts in total, so the admin is one of the simulated users and N-1 learners are created.
for (let i = 1; i <= USERS - 1; i++) {
  const name = `loadtest-${i}`
  if (!existing.has(name)) {
    const r = await admin.call('POST', '/api/admin/users', { userName: name, displayName: `Load test ${i}`, role: 'Adult', temporaryPassword: PASSWORD })
    if (r.status >= 300) throw new Error(`could not create ${name}: ${r.status}`)
  } else {
    const r = await admin.call('POST', `/api/admin/users/${existing.get(name)}/reset-password`, { temporaryPassword: PASSWORD })
    if (r.status >= 300) throw new Error(`could not reset ${name}: ${r.status}`)
  }
  const c = new Client()
  await c.signIn(name, PASSWORD, `${PASSWORD}x`)
  await c.call('PUT', '/api/profile', { displayName: `Load test ${i}`, explanationLanguage: 'Hindi', currentLevel: 'A2', dailyGoalXp: 30, timeZone: 'Asia/Kolkata', theme: 'System', learnerType: 'Professional', onboardingCompleted: true })
  learners.push(c)
  process.stdout.write('.')
}
learners.push(admin)
console.log(' done')

// ----- the journey each learner repeats -----
const curriculum = (await learners[0].call('GET', '/api/curriculum')).json
const lessonSlugs = curriculum.levels.flatMap((l) => l.courses.flatMap((c) => c.lessons.map((x) => x.slug))).slice(0, 40)
const pick = (a) => a[Math.floor(Math.random() * a.length)]
const uuid = () => crypto.randomUUID()
const steps = [
  ['GET /api/dashboard', (c) => c.call('GET', '/api/dashboard')],
  ['GET /api/curriculum', (c) => c.call('GET', '/api/curriculum')],
  ['GET /api/lessons/{slug}', (c) => c.call('GET', `/api/lessons/${pick(lessonSlugs)}`)],
  ['GET /api/practice/daily', (c) => c.call('GET', '/api/practice/daily')],
  ['POST /api/quizzes/build', (c) => c.call('POST', '/api/quizzes/build', { mode: 'random', level: 'A2', count: 10 })],
  ['GET /api/dictionary/search', (c) => c.call('GET', `/api/dictionary/search?q=${pick(['go', 'happy', 'office', 'water', 'time', 'book'])}`)],
  ['POST /api/sync/push', (c) => c.call('POST', '/api/sync/push', { operations: [{ operationId: uuid(), type: 'vocab.upsert', clientTime: new Date().toISOString(), payload: { id: uuid(), term: pick(['schedule', 'meeting', 'deadline', 'colleague']), kind: 'word', hindiMeaning: 'शब्द' } }] })],
  ['GET /api/sync/pull', (c) => c.call('GET', '/api/sync/pull')],
  ['GET /api/revision', (c) => c.call('GET', '/api/revision')],
  ['GET /api/games', (c) => c.call('GET', '/api/games')],
  ['GET /api/games/{slug}/data', (c) => c.call('GET', `/api/games/${pick(['word-scramble', 'spelling-challenge', 'sentence-formation', 'grammar-battle'])}/data?level=${1 + Math.floor(Math.random() * 5)}`)],
  ['GET /api/news', (c) => c.call('GET', '/api/news')],
  ['GET /api/challenges', (c) => c.call('GET', '/api/challenges')],
  ['GET /api/reports', (c) => c.call('GET', '/api/reports?period=week')],
  ['GET /api/leaderboard', (c) => c.call('GET', '/api/leaderboard')],
  ['POST /api/speech/grammar', (c) => c.call('POST', '/api/speech/grammar', { text: 'Yesterday I go to the market and buyed vegetables.' })],
]

const stats = new Map(steps.map(([n]) => [n, { times: [], errors: 0, codes: {} }]))
const deadline = Date.now() + SECONDS * 1000
console.log(`Running ${USERS} learners for ${SECONDS} s (think time ${THINK} ms)…`)
await Promise.all(learners.map(async (c, i) => {
  let s = i % steps.length
  while (Date.now() < deadline) {
    const [name, run] = steps[s]
    const st = stats.get(name)
    try {
      const r = await run(c)
      st.times.push(r.ms)
      if (r.status >= 400) { st.errors++; st.codes[r.status] = (st.codes[r.status] ?? 0) + 1 }
    } catch { st.errors++; st.codes.network = (st.codes.network ?? 0) + 1 }
    s = (s + 1) % steps.length
    if (THINK) await sleep(THINK / 2 + Math.random() * THINK)
  }
}))

// ----- report -----
const pct = (a, p) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] }
let total = 0, errors = 0
const all = []
console.log('\n| Endpoint | Requests | Errors | p50 ms | p95 ms | max ms |\n|---|---:|---:|---:|---:|---:|')
for (const [name, st] of stats) {
  total += st.times.length; errors += st.errors; all.push(...st.times)
  const codes = Object.entries(st.codes).map(([k, v]) => `${k}×${v}`).join(' ')
  console.log(`| ${name} | ${st.times.length} | ${st.errors}${codes ? ` (${codes})` : ''} | ${pct(st.times, 50).toFixed(0)} | ${pct(st.times, 95).toFixed(0)} | ${Math.max(0, ...st.times).toFixed(0)} |`)
}
console.log(`\nTotal ${total} requests in ${SECONDS} s (${(total / SECONDS).toFixed(1)}/s), ${errors} errors, overall p50 ${pct(all, 50).toFixed(0)} ms, p95 ${pct(all, 95).toFixed(0)} ms`)
process.exit(errors ? 1 : 0)
