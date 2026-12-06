# Testing plan

## 1. Automated — backend (`cd backend && dotnet test`)
117 tests, all passing (6 December 2026). Integration tests start the real API (`WebApplicationFactory`) on a throw-away SQLite file.

| Area | Tests |
|---|---|
| Auth | bootstrap admin must change password; lockout after 5 failures; login without CSRF header blocked; refresh rotation; logout ends session; public registration off by default; disabled account loses access immediately; forgot-password queues a request without leaking existence |
| Admin | learners get 403 / anonymous 401; Admin can't create SuperAdmin; reset forces change and signs out other devices; child accounts never store email & parent sees only linked children; max-users cap |
| Sync | phone → laptop propagation (vocab, favourite, lesson, quiz, dashboard numbers, streak); replayed op applied once; users can't read or overwrite each other's rows; concurrent offline edits → newest wins, older reported stale; delete tombstones; invalid ops rejected without affecting others; lesson XP once; placement hides answers |
| Practice | practice progress keys accepted, best score kept, XP awarded once |
| Content (Phase 2) | bundled curriculum/grammar import and serving; every bundled file passes server validation; import skipped when unchanged and idempotent when forced; admin-only content endpoints, invalid packs rejected, built-in slugs protected, hide/show; dictionary English + Hindi (nukta-insensitive) search, LIKE wildcards treated literally, quoted CSV, per-user history and clearing; FreeDict TEI mapping, re-import replaces, `~` joiners; TEI with a DTD refused (XXE); favourites sync with last-writer-wins and tombstones; Hindi search keys |
| Practice (Phase 3) | shared grading vectors; SM-2; bank built from all content without problems; every quiz mode builds, daily quiz identical across devices, topic practice never repeats; server re-grades submissions and schedules misses; mistakes mode; self-checked answers flagged and excluded from stats; daily plan has every section, is stable, keeps finished sections when difficulty changes; notebook words enter revision, reviews reschedule, other users can't review them; admin CSV/Excel import all-or-nothing, template imports, built-in keys protected |
| Speaking (Phase 4) | built-in grammar rules find and fix 14 common mistakes and stay silent on 10 correct sentences; word-level diff; WAV validation; transcript tidying; basic tutor full conversation (corrections with Hindi, measured assessment, XP, private deletable history); children see only child-suitable scenarios and no browser recogniser; pronunciation (unsure words only from Vosk); listening exercises through quiz.submit; with fake Ollama / LanguageTool / Piper: AI turn, fallback on a broken AI reply, AI evaluation, LanguageTool issues with Hindi merged, Piper disk cache; fake vosk-server following the real message protocol |
| Games & kids (Phase 5) | stars/level rules; every game returns content for every level (synonym, missing-word and mistake data checked); daily challenge identical for two users; invalid scores rejected (level, correct > total, score > max, unknown game); unlocks, XP and daily XP cap; achievements incl. 3-day streak; kids stars, all missions done, stickers, learned themes/stories; parent report only for the linked parent |
| News, translation, writing (Phase 6) | RSS and Atom parsing (dates, HTML stripped, excerpt cut, non-http links dropped); refresh adds, skips items older than 30 days, deletes after 60; feeds off by default and admin-only (403 for learners); feed URLs must be public — 14 address cases incl. IPv6, CGNAT, link-local and IPv4-mapped (SSRF guard); article words and quiz; translation: exact and similar matches, word meanings, tense in both directions, honest note without AI; writing check, history and delete only for the owner; reading passages; 10 mock-interview scenarios |
| Assessment & gamification (Phase 7) | fluency check has all six parts and no answers; per-skill scores, typed speaking not scored, estimated level, disclaimer, recommended lessons, comparison with the previous check, XP once a week; programmes: enrol, second enrol 409, day 1 unlocked and day 2 locked, day completion from real activity, 10 XP per day once, leave; weekly/monthly challenges and milestones; leaderboard opt-in, children refused (403) and never listed; certificates for completed levels/programmes; weekly and monthly reports; dashboard recommended lessons; admin statistics admin-only |
| Unit | streak rules (same day, gap, effective streak, rebuild from late activity); placement scoring; image signature check |

Content files: `node learning-content/tools/validate.mjs` (structure, Hindi present, answers point at real options, unique ids/slugs, curriculum ↔ lesson files ↔ grammar cross-references). Runs in backend CI.

## 2. Automated — frontend (`cd frontend && npm test`)
Sync engine against an in-memory fake server with `fake-indexeddb`: offline queueing and later push; second
device receives changes; retried push not double-applied; deletes propagate; CSV export escaping/BOM.
Practice content (`content.test.ts`): unique ids, server-valid progress keys, Hindi present, every interview key phrase
really occurs in its model answer, story quiz answers point at a real option, story words occur in the story;
phrase-check matching (case, punctuation, quotes, no partial words).
Phase 2 (`learn.test.ts`): typed-answer normalisation, offline download/out-of-date state, offline dictionary search.
Phase 5 (`games.test.ts`): stars match the server, seeded randomness, choice building, scrambles, word-search placement and line selection.
Phase 4 (`speech.test.ts`): WAV header and downsampling match what the server accepts; browser recognition never offered without consent or for children.
Phase 3 (`grading.test.ts`): the same shared grading vectors as the backend, grading of every question type, self-check scoring, seeded shuffles.
38 tests, all passing. `npm run build` also type-checks the whole app (`tsc --noEmit`).

API smoke test against a running server (Phases 6–7): `node tools/smoke-phase7.mjs <api> <user> <password>` — 19 checks,
all passing on a fresh database (fluency check end to end, programme enrol/leave/409/404, leaderboard, certificates,
week and month reports, dashboard fields, admin statistics, anonymous request refused).

## 3. Manual acceptance run (per release)
Use two physical devices (e.g. Android phone + Windows laptop) and an iPhone/Mac for Safari.

| # | Check | Expected |
|---|---|---|
| A1 | Admin creates 9 accounts (mix of roles); each signs in and sets a password | All succeed; 11th active account refused at cap 10 |
| A2 | User A saves 3 words on phone; open laptop as A | Words appear after sign-in or within 2 min / on tab focus |
| A3 | User B signs in on the same laptop browser | A's local data is wiped; B sees none of A's words |
| A4 | Phone in airplane mode: add 2 words, favourite 1 | Indicator shows "Offline" then "2 to sync"; reconnect → "Synced"; laptop shows them |
| A5 | Edit the same word on both devices offline, reconnect both | Later edit wins on both; earlier device shows an info toast |
| A6 | Sign out with unsynced changes | Warning dialog offers "Stay and sync" |
| A7 | Admin disables a signed-in user | Their next request fails; they are returned to sign-in |
| A8 | Forgot password → admin sets temporary password | User must choose a new one at sign-in |
| A9 | Stop the API; reload the app on a device used before | App opens from the offline copy with a banner; vocabulary works; changes sync after restart |
| A10 | Safari on iPhone, default settings | With custom shared domain: stays signed in. Without: re-sign-in after ~15 min (documented limitation) |
| A11 | Layouts: 375 px phone, 768 px tablet, 1440 px MacBook, dark + light | Bottom nav on phone, sidebar ≥1024 px, no overflow |
| A12 | Backup + restore on the server | Restored data matches the backup; `/health` ok |
| A13 | Install as PWA (Android "Add to Home screen", iOS Share → Add to Home Screen, desktop install icon) | Opens standalone; works offline for cached shell |
| A14 | Practice: open each section, Listen, save a sentence, finish flashcards, a story quiz and "I practised this" on phone; open laptop | Saved items in Vocabulary; ticks/best scores and XP appear on the laptop; works with the API stopped after first visit |
| A15 | Learn: open a lesson, do practice + quiz on the phone; open the laptop | Tick + best score on both; XP once; "Continue learning" moves on |
| A16 | Learn → "Download for offline" for a level, then airplane mode | Every lesson of that level opens; quiz results sync after reconnecting |
| A17 | Grammar topic: Learn tab readable at 375 px; Practice: test, fill-in, correction | Explanations shown for every answer; result saved |
| A18 | Dictionary: search "decide", "निर्णय", "जरूरी" (no nukta); open a word; bookmark; history; clear history | Results both ways; bookmark appears on the other device; history only for this user |
| A19 | Admin → Content: upload a sample lesson pack, hide it, upload a CSV; optional FreeDict import | Lesson appears in its course then disappears; words searchable; sources page shows GPL attribution |
| A20 | Daily practice on the phone: change difficulty, finish 3 sections (one offline); open the laptop | Same plan on both; finished sections ticked; offline section syncs and ticks after reconnecting |
| A21 | Quiz centre: level test with timer — let it run out | Auto-submits; results with explanations; appears in score history with review |
| A22 | Answer some questions wrongly; next day open Revision; review words with Again/Good/Easy | Missed questions due; words come back later according to the rating |
| A23 | Admin → Questions: download template, import it as CSV and as .xlsx (saved from Excel), import a file with one bad row | Template imports; bad file imports nothing and lists the row problem |
| A24 | Speaking task: record and play back; check the network tab | Recording plays locally; no audio is uploaded |
| A25 | Without any speech services: Speaking page panel; role-play "Restaurant" by typing; end | Panel says basic tutor / basic grammar / typing; corrections with Hindi; feedback shows measured numbers only |
| A26 | After installing Vosk (deployment guide): speak in a conversation and in Pronunciation on a phone and a laptop | "Speak (private)" offered; text appears for review before sending; pronunciation shows unsure words |
| A27 | After installing Ollama: free conversation; role-play HR interview; end | Badge "AI tutor"; replies in character; AI estimate shown and labelled as the model's opinion |
| A28 | Adult opts in to browser recognition on Chrome; child account on the same device | Consent dialog explains audio leaves the device; the child account never sees the option |
| A29 | Listening exercise with two speakers on Android, iPhone and Windows; slow mode; replay a part | Different voices where the device has them; transcript only after answering |
| A30 | Child account (age 4–7) on a phone: lands on Kids Zone; picture theme; picture quiz; drag & drop; story | Big buttons, Mitthu speaks, stars awarded, missions tick; works with touch (tap-to-place fallback) |
| A31 | Same child offline: play a picture quiz; reconnect | Stars appear after sync |
| A32 | Parent account opens My children | Report shows stars per day, minutes, missions, games, themes, stories, badges |
| A33 | Adult plays each of the 20 games at level 1; earns 2 stars in one | Each game playable to the end; next level unlocks; achievements appear |
| A34 | Admin switches a game off | It disappears from Games; scores remain in history |
| A35 | Admin → News: enable one suggested feed, "Refresh now"; learner opens News on a phone | Headlines with source and age; article page shows excerpt, words, quiz and the link to the publisher; no full article text |
| A36 | Translate "मैं कल ऑफ़िस जाऊँगा" and "I have finished my homework" without Ollama, then with Ollama | Without: matches, word meanings, tense and a note that full translation needs the AI service. With: an AI translation marked as such |
| A37 | Reading & writing: read a passage and answer; write an email task; check grammar; delete it from history | Score saved; issues listed with corrections; deleted piece gone on the other device too |
| A38 | Speaking → Mock interview (Software developer) by voice on a phone | Interviewer asks role questions; evaluation at the end |
| A39 | Fluency check on a laptop, speaking part by voice; repeat a week later | Six scores (speaking scored only when spoken), estimated level with the "not CEFR" note, suggestions and recommended lessons; second result shows the comparison |
| A40 | Start the 7-day challenge on the phone; do day 1's tasks on the laptop | Day 1 ticks on both devices, +10 XP once; day 2 unlocks the next day |
| A41 | Two adults join the leaderboard; a child account opens Challenges | Both adults listed by display name and XP; the child sees no leaderboard |
| A42 | Finish every lesson of one level (or a programme); open Certificates → print | Certificate shows the name, "Certificate of completion", the code and the not-CEFR note; printout has no menus |
| A43 | Dashboard: switch Weekly / Monthly report; admin → Statistics | Numbers match the learner's activity; admin sees totals only |
| A44 | Profile → Offline data: note counts; "Remove saved lessons"; Learn → download again | Count drops to 0 and words/progress stay; download works again |

## 4. Security checks
Full ASVS Level 1 self-review: `docs/security-review.md`.
- `curl -X OPTIONS` with a foreign `Origin` → no `Access-Control-Allow-Origin` header (verified).
- Refresh cookie flags `HttpOnly; Secure; SameSite=None; Path=/api/auth` (verified).
- API headers on every response: `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` (verified 6 Dec 2026).
- Built site carries a meta CSP with `script-src 'self'` and no inline scripts (verified in `dist/index.html`).
- Start-up fails with missing/short JWT key, wildcard CORS, or the dev key in Production.
- `npm audit --omit=dev` → 0; `dotnet list package --vulnerable --include-transitive` → none (6 Dec 2026). Repeat before each release.

## 5. Load test — 10 concurrent users
`node tools/load-test.mjs <api> <admin> <password> --users 10 --seconds 60 --think 300` against a throw-away database.
It creates 9 learner accounts (the 10th user is the admin, because the portal allows 10 accounts), then each user
repeats a 16-step journey (dashboard, curriculum, a lesson, daily practice, build a quiz, dictionary search, push and
pull a sync change, revision, games, game data, news, challenges, report, leaderboard, grammar check) with a 150–450 ms pause.

**Run of 6 December 2026** — development laptop (Windows 11), API in Development mode with `dotnet run`, SQLite file on local disk:

| Endpoint | Requests | Errors | p50 ms | p95 ms | max ms |
|---|---:|---:|---:|---:|---:|
| GET /api/dashboard | 121 | 0 | 4 | 7 | 40 |
| GET /api/curriculum | 122 | 0 | 4 | 7 | 57 |
| GET /api/lessons/{slug} | 123 | 0 | 3 | 7 | 90 |
| GET /api/practice/daily | 123 | 0 | 5 | 22 | 315 |
| POST /api/quizzes/build | 123 | 0 | 10 | 20 | 87 |
| GET /api/dictionary/search | 123 | 0 | 3 | 5 | 80 |
| POST /api/sync/push | 123 | 0 | 6 | 16 | 173 |
| GET /api/sync/pull | 122 | 0 | 2 | 5 | 104 |
| GET /api/revision | 120 | 0 | 4 | 8 | 119 |
| GET /api/games | 121 | 0 | 2 | 4 | 84 |
| GET /api/games/{slug}/data | 121 | 0 | 10 | 20 | 103 |
| GET /api/news | 120 | 0 | 2 | 4 | 14 |
| GET /api/challenges | 120 | 0 | 4 | 8 | 27 |
| GET /api/reports | 120 | 0 | 3 | 4 | 9 |
| GET /api/leaderboard | 120 | 0 | 3 | 5 | 8 |
| POST /api/speech/grammar | 120 | 0 | 2 | 3 | 16 |

Total 1942 requests in 60 s (32.4/s), 0 errors, overall p50 3 ms, p95 14 ms.

**Stress run** (`--think 0`, 30 s): the per-user limit of 600 requests a minute (30 for the grammar check) held every
user to their share. The server answered about 3 660 requests a second (allowed ones and `429` refusals), with a 2 ms
median and 6 ms 95th percentile, and no errors other than `429`. So 10 people using the portal at the same time need
only a small fraction of one machine. The limits stop one runaway device from slowing the others.

## 6. Cross-device acceptance matrix
What has been checked, and how. **Auto** = automated tests on every build (117 backend + 38 frontend).
**Server run** = run on the development machine against a live API (smoke test, load test, backup/restore, headers,
production build). **Devices** = still to be done by hand on the real devices with the §3 checklist. Nothing in the
Devices column has been checked yet.

| Area | Auto | Server run | Devices (manual, §3) |
|---|---|---|---|
| Sign-in, roles, password change, 10-account cap | ✅ | ✅ (load test signs in 10 users; 11th account refused) | A1, A7, A8, A10 |
| Each user sees only their own data | ✅ | — | A3 |
| Cross-device sync (words, favourites, lessons, quizzes, streak) | ✅ (two simulated devices) | ✅ (sync push/pull under load) | A2, A4, A5, A6 |
| Offline use and later sync | ✅ (fake IndexedDB) | — | A4, A9, A16, A31 |
| Curriculum, grammar, dictionary | ✅ | ✅ (load test) | A15–A19 |
| Daily practice, quizzes, revision | ✅ | ✅ (load test) | A20–A23 |
| Speaking without services (typing, basic tutor, built-in grammar) | ✅ | ✅ (grammar check under load) | A24, A25 |
| Speaking with Vosk / Ollama / Piper / LanguageTool | ✅ (protocol-faithful fakes) | — not installed | A26–A29 |
| Kids Zone and games | ✅ | ✅ (game data under load) | A30–A34 |
| News, translation, reading & writing | ✅ (fake feed server) | — no live feed enabled | A35–A38 |
| Fluency check, challenges, certificates, reports, admin statistics | ✅ | ✅ (smoke test, 19 checks) | A39–A44 |
| Layouts 375 / 768 / 1440 px, dark + light, MacBook | — | production build ✅ | A11 |
| PWA install | — | service worker + manifest built ✅ | A13 |
| Backup and restore | — | ✅ online backup → API started on the copy → same 52 tables, users and words; integrity ok | A12 (with the service scripts) |
| GitHub Pages + HTTPS backend | CI workflows | — | after deployment, `security-review.md` checklist |
