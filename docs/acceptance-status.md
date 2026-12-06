# Final acceptance status (spec §39)

Status on 6 December 2026, after Phase 8. Each line says how it was checked.
* **Verified** means automated tests or a run against a live API on the development machine.
* **Ready to verify** means the feature and its instructions are complete, but the check needs your real devices,
  GitHub repository or public server. Use the referenced row of `docs/testing-plan.md` §3.

| # | Acceptance test | Status | Evidence |
|---|---|---|---|
| 1 | All 10 user accounts can log in | ✅ Verified | Load test: 10 accounts (admin + 9) signed in and used the API together; the 11th account was refused (cap). Tests: bootstrap admin, cap, lockout |
| 2 | Each user sees only their own private data | ✅ Verified | Tests: users can't read or overwrite each other's words, favourites, progress, reviews, writing, speaking sessions; parents see only linked children; admin statistics show totals only |
| 3 | The same user can log in from mobile and laptop | ✅ Verified (API) · Ready to verify on devices (A2, A10) | Tests sign one user in on two simulated devices with separate refresh sessions |
| 4 | Learning progress synchronises correctly | ✅ Verified (API) · devices A2, A15 | Phone → laptop propagation tests (lessons, quizzes, XP, streak) |
| 5 | Quiz history is saved | ✅ Verified | Tests: server re-grades and stores every attempt; history and review endpoints |
| 6 | Vocabulary favourites are synchronised | ✅ Verified | Tests: favourites sync with last-writer-wins and tombstones |
| 7 | Daily streaks are maintained | ✅ Verified | Unit tests of streak rules (same day, gap, late activity rebuild) and the 3-day streak achievement |
| 8 | Admin can manage users and content | ✅ Verified | Tests: create, disable, reset, roles, settings, content upload/hide, question import, games on/off, news feeds; admin statistics |
| 9 | Kids have a separate learning experience | ✅ Verified (API) · devices A30–A32 | Kids Zone is the home page for child accounts; child-only scenarios; no leaderboard, email or cloud speech for children (tests) |
| 10 | Grammar and dictionary modules work | ✅ Verified | Content import/serving tests; English + Hindi dictionary search tests; grammar practice through quizzes |
| 11 | Speaking works where supported | ✅ Verified without services · Ready to verify with Vosk/Ollama/Piper/LanguageTool (A26–A29) | Basic tutor, built-in grammar and typing work with nothing installed (tests and live). Optional services tested against protocol-faithful fakes, not real installations |
| 12 | Offline learning works for cached content | ✅ Verified (engine) · devices A9, A16 | Frontend tests with fake IndexedDB; downloaded lessons served from the device |
| 13 | Offline progress synchronises safely | ✅ Verified | Tests: idempotent replay, newest edit wins with a stale notice, invalid operations rejected alone |
| 14 | GitHub Pages deployment works | Ready to verify | `.github/workflows/deploy-frontend.yml`, `deployment/documentation/github-pages.md`. The production build passes locally |
| 15 | Backend is reachable securely through HTTPS | Ready to verify | HSTS + HTTPS redirect in Production; Caddy and tunnel guides in `backend-deployment.md` §4; post-deployment checks in `security-review.md` |
| 16 | Database backup and restoration work | ✅ Verified (backup and data) · Ready to verify with the service scripts (A12) | Online backup during use (VACUUM INTO) → API started on the copy → same 52 tables, users and words; `PRAGMA integrity_check` ok. The restore scripts also stop/start the service |
| 17 | No paid API is required for core functionality | ✅ Verified | Every feature works with no external service; optional services are self-hosted and free (`dependency-register.md`) |
| 18 | No non-functional buttons or misleading demo features remain | ✅ Reviewed | No sample data; features that need an optional service say so and offer the fallback; multiplayer is documented as a design, not shown in the app |
| 19 | Mobile, desktop and MacBook layouts are tested | Ready to verify (A11) | Responsive layouts (bottom navigation on phones, sidebar from 1024 px). Real-device check still to be done |
| 20 | Application documentation is complete | ✅ | README, user guide, admin guide, architecture, API, deployment (backend, Pages, speech services), dependency register, roadmap, testing plan, security review, module documents |

## What you need to do to close the "Ready to verify" items
1. Push to GitHub and let the Pages workflow publish the site (item 14).
2. Deploy the API with HTTPS following `backend-deployment.md`, then run the three checks in `security-review.md` (item 15).
3. Run testing-plan §3 rows A1–A13 on an Android phone, an iPhone, a Windows laptop and a MacBook (items 3, 4, 9, 12, 16, 19).
4. Optionally install Vosk, Ollama, Piper and LanguageTool (`speech-services.md`) and run A26–A29 (item 11).
