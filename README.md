# Seekho English — English Learning Portal

A private English learning portal for a family or small group (about 10 accounts) — children through
working professionals — with Hindi explanations, offline support and progress that follows each learner
across phone, tablet, laptop and desktop.

* **Frontend:** React 19 + Vite + TypeScript + Tailwind, installable PWA, hosted free on **GitHub Pages**
* **Backend:** ASP.NET Core 9 Web API + EF Core + **SQLite**, self-hosted on an always-on machine
* **No paid APIs, subscriptions or mandatory third-party services** — see `docs/dependency-register.md`

## Live site — GitHub only, no server
**https://santosh-4788.github.io/Seekho_English/** runs entirely in the browser (`VITE_LOCAL_MODE=true`, code in
`frontend/src/local/`): every feature works from GitHub Pages with no server, no PC and no paid service.
* Accounts and progress are stored **on each device**. The first person to open the site on a device creates an account
  there and becomes that device's admin (Admin → Users to add family members). Profile → *Move to another device*
  saves/imports a backup file.
* Dictionary: 280 curated entries + 129,725 words from FreeDict, Open English WordNet and Wiktionary
  (`frontend/public/dict`, rebuilt with `tools/build-dictionary.py`; licences in `frontend/public/dict/SOURCES.md`).
* News: the Pages workflow fetches headlines every 3 hours from the feeds switched on in `news/feeds.json`.
* Not available without a server: AI tutor/translation (Ollama), private speech recognition (Vosk), server voices (Piper),
  sharing progress between devices automatically.

The ASP.NET Core backend below remains available for a self-hosted, multi-device setup.

## Status
**All 8 phases are complete** (6 December 2026). Remaining acceptance checks need your real devices, GitHub
repository and public server — see `docs/acceptance-status.md`.

| Phase | What it delivers | Details |
|---|---|---|
| 1 | Accounts & roles, secure sign-in, admin panel, parent view, onboarding with placement check, dashboard, offline-first sync, vocabulary notebook, PWA, CI/CD, backup/restore | `docs/architecture.md` |
| + | Practice module: interview Q&A by role, daily and family sentences, "how to reply", stories | `learning-content/practice/` |
| 2 | 67-lesson curriculum (Pre-A1 → C1–C2), 29-topic Grammar Academy, English ↔ Hindi dictionary | `docs/content.md` |
| 3 | Daily practice, quiz & examination centre (~2 500 questions, CSV/Excel import), SM-2 smart revision | `docs/practice.md` |
| 4 | Speaking tutor, role-plays, pronunciation trainer, listening academy; optional Ollama / LanguageTool / Vosk / Piper with built-in fallbacks | `docs/speaking.md` |
| 5 | Kids Learning Zone (stars, stickers, missions, parent reports) and 20 learning games | `docs/games.md` |
| 6 | News & current affairs from free RSS, interview & corporate English, Hindi ↔ English translation, Reading & Writing Academy | `docs/news-writing-translation.md` |
| 7 | Fluency assessment, 7/15/30/90-day challenges, weekly/monthly challenges, milestones, certificates, optional leaderboard, weekly/monthly reports, admin statistics | `docs/progress-and-challenges.md` |
| 8 | OWASP ASVS L1 self-review with fixes, dependency audit, 10-user load test, acceptance status, user and admin guides | `docs/security-review.md` |

## Quick start (local development)
Requirements: .NET 9 SDK, Node 22.

```bash
# 1. API — http://localhost:5080 (creates App_Data/englishlearning.db and a dev admin)
cd backend/EnglishLearning.API
dotnet run
#    sign in as  admin / ChangeMe123  (development only) — you'll be asked to choose a new password

# 2. Web app — http://localhost:5173
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

Tests: `cd backend && dotnet test` (117) · `cd frontend && npm test` (38) · `npm run build` type-checks.
Against a running API: `node tools/smoke-phase7.mjs <api> <user> <password>` and
`node tools/load-test.mjs <api> <admin> <password>` (throw-away database only).

## Repository layout
```
backend/            EnglishLearning.{API,Application,Domain,Infrastructure,Tests}
frontend/           React app (src/{components,context,features,layouts,pages,services,styles})
learning-content/   Authored content: curriculum, grammar, dictionary, questions, practice, kids, games
tools/              smoke test and load test scripts
database/           migrations/ (generated SQL), scripts/ (backup & restore), backups/ (never committed)
deployment/         backend/ (Windows service, systemd, Caddy), documentation/, github-actions/
docs/               architecture, API, dependency register, roadmap, testing plan
.github/workflows/  Pages deploy + backend CI
```

## Documentation
| Topic | File |
|---|---|
| Architecture, auth flow, sync design, ER diagram, security | `docs/architecture.md` |
| REST API | `docs/api.md` |
| Deploying the API (Windows, Linux, home PC, HTTPS, tunnels, backups, restore) | `deployment/documentation/backend-deployment.md` |
| Deploying the frontend to GitHub Pages | `deployment/documentation/github-pages.md` |
| Licences, costs, hardware of every dependency | `docs/dependency-register.md` |
| Phases & requirement decisions | `docs/roadmap.md` |
| Test plan, acceptance checklist, load-test results | `docs/testing-plan.md` |
| Learner's guide | `docs/user-guide.md` |
| Administrator's guide | `docs/admin-guide.md` |
| Security self-review (OWASP ASVS L1) | `docs/security-review.md` |
| Final acceptance status (spec §39) | `docs/acceptance-status.md` |
| Optional speech & AI services | `deployment/documentation/speech-services.md` |

## Important notes
* **iPhone/Safari:** use a custom domain shared by the site and API (e.g. `learn.example.com` + `api.example.com`)
  so the sign-in cookie isn't blocked as third-party. Details in `docs/architecture.md` §3.
* The placement check, fluency check, levels and certificates are platform estimates and completion records, **not** official CEFR certification.
* Never commit `appsettings.Production.json`, `.env` files, databases or backups (`.gitignore` covers them).
