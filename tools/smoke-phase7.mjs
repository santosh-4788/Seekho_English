// Smoke test for the Phase 7 API against a running server. Usage:
//   node tools/smoke-phase7.mjs [baseUrl] [user] [password]
// Signs in, runs a fluency check, enrols in the 7-day challenge (and leaves it), reads the leaderboard,
// certificates and the weekly report, and (for admins) the statistics. Prints one line per check.
const base = process.argv[2] ?? 'http://localhost:5080'
const user = process.argv[3] ?? 'admin'
const pass = process.argv[4]
if (!pass) { console.error('Give the password as the third argument.'); process.exit(2) }

let token = null

let cookie = ''
async function call(method, path, body) {
  const headers = { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' }
  if (token) headers.Authorization = `Bearer ${token}`
  headers['X-Requested-With'] = 'EnglishLearningPortal'
  if (cookie) headers.Cookie = cookie
  const r = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  const set = r.headers.getSetCookie?.() ?? []
  if (set.length) cookie = set.map((c) => c.split(';')[0]).join('; ')
  const text = await r.text()
  return { status: r.status, json: text ? JSON.parse(text) : null, headers: r.headers }
}
let failed = 0
const check = (name, ok, extra = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? `  — ${extra}` : ''}`) }

const login = await call('POST', '/api/auth/login', { userName: user, password: pass })
check('sign in', login.status === 200, `status ${login.status}`)
if (login.status !== 200) process.exit(1)
token = login.json.accessToken
if (login.json.user.mustChangePassword) {
  // Fresh database: the seeded admin must pick a new password first. Use NEW_PASSWORD or a throwaway one.
  const next = process.env.NEW_PASSWORD ?? `Smoke-${Date.now()}9`
  const ch = await call('POST', '/api/auth/change-password', { currentPassword: pass, newPassword: next })
  check('forced password change', ch.status === 200, `status ${ch.status}`)
  token = ch.json?.accessToken ?? token
}


const test = await call('GET', '/api/assessment/fluency/start?level=A2')
const skills = test.json?.sections?.map((s) => s.skill) ?? []
check('fluency test has sections', test.status === 200 && skills.includes('grammar') && skills.includes('writing'), skills.join(','))
const answers = []
for (const s of test.json.sections) for (const q of s.questions) {
  if (s.skill === 'writing') answers.push({ questionKey: q.key, response: 'I go to office every day by bus. I like my work because my team is very helpful and kind. On weekends I visit my parents and we cook food together.', mode: 'text' })
  else if (s.skill === 'speaking') answers.push({ questionKey: q.key, response: 'My name is Ravi and I work in a bank. I like reading books.', mode: 'text' })
  else answers.push({ questionKey: q.key, response: q.type === 'Mcq' ? '0' : q.type === 'TrueFalse' ? 'true' : q.answer ?? 'x' })
}
const result = await call('POST', '/api/assessment/fluency', { level: 'A2', answers })
check('fluency result', result.status === 200 && typeof result.json?.overall === 'number' && result.json.skills.length === 6,
  result.status === 200 ? `overall ${result.json.overall}%, estimated ${result.json.estimatedLevel}, speaking ${result.json.skills.find((x) => x.skill === 'speaking').basis}` : `status ${result.status}`)
check('fluency disclaimer says not CEFR', /not an official/i.test(result.json?.disclaimer ?? ''))
const hist = await call('GET', '/api/assessment/fluency/history')
check('fluency history', hist.status === 200 && hist.json.length >= 1, `${hist.json?.length} result(s)`)

const overview = await call('GET', '/api/challenges')
check('challenge overview', overview.status === 200 && overview.json.programs.length === 4 && overview.json.weekly.length === 3 && overview.json.monthly.length === 2,
  `${overview.json?.programs?.length} programmes, ${overview.json?.milestones?.length} milestones`)
const already = overview.json.programs.find((p) => p.slug === 'challenge-7')?.enrolled
if (!already) {
  const enrol = await call('POST', '/api/challenges/challenge-7/enrol')
  check('enrol in 7-day challenge', enrol.status === 204, `status ${enrol.status}`)
}
const prog = await call('GET', '/api/challenges/challenge-7')
check('programme days', prog.status === 200 && prog.json.days.length === 7 && prog.json.days[0].unlocked && !prog.json.days[1].unlocked, `day 1: ${prog.json?.days?.[0]?.theme}`)
const again = await call('POST', '/api/challenges/challenge-7/enrol')
check('second enrol is refused', again.status === 409)
if (!already) {
  const leave = await call('POST', '/api/challenges/challenge-7/leave')
  check('leave programme', leave.status === 204)
}
const unknown = await call('GET', '/api/challenges/nope')
check('unknown programme 404', unknown.status === 404)

const lb = await call('GET', '/api/leaderboard?period=week')
check('leaderboard', lb.status === 200 && typeof lb.json.optedIn === 'boolean', `opted in: ${lb.json?.optedIn}, rows ${lb.json?.rows?.length}`)
const certs = await call('GET', '/api/certificates')
check('certificates', certs.status === 200 && Array.isArray(certs.json), `${certs.json?.length} earned`)
for (const p of ['week', 'month']) {
  const rep = await call('GET', `/api/reports?period=${p}`)
  check(`${p} report`, rep.status === 200 && rep.json.period === p && rep.json.daily.length >= 1, `${rep.json?.xp} XP, ${rep.json?.activeDays} active days`)
}
const dash = await call('GET', '/api/dashboard')
check('dashboard new fields', dash.status === 200 && 'speakingSessions' in dash.json && 'grammarAccuracy' in dash.json)
const stats = await call('GET', '/api/admin/stats')
check('admin statistics', stats.status === 200 || stats.status === 403, stats.status === 200 ? `${stats.json.length} learners` : 'not an admin (403)')

token = null
const anon = await call('GET', '/api/challenges')
check('anonymous request refused', anon.status === 401)
console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed')
process.exit(failed ? 1 : 0)
