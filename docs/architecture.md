# Architecture

## 1. Overview

```
 GitHub repository ──(GitHub Actions: test + build)──► GitHub Pages
                                                       (static React PWA only)
                                                              │
                         HTTPS (fetch, JWT bearer + HttpOnly refresh cookie)
                                                              ▼
                     Reverse proxy / tunnel (TLS)  ──►  ASP.NET Core Web API (Kestrel, 127.0.0.1:5080)
                     Caddy · IIS · nginx · cloudflared         │  EF Core
                                                              ▼
                                                    SQLite (WAL) – App_Data/englishlearning.db
                                                    App_Data/avatars/ (private)

 Optional local services (later phases, same machine or LAN): Ollama · Vosk · Piper TTS · LanguageTool
```

* **GitHub Pages hosts only static files.** No secrets, no backend, no database are ever published there.
* **One centralised backend** is the authority for accounts and progress. It runs on an always-on
  machine you control and must be reachable over **HTTPS** from every network the learners use.
* **Each browser keeps an offline copy** of that user's data in IndexedDB and queues changes while offline.

Deliberately *not* used, because the portal serves ≈10 people: microservices, Kubernetes, message queues,
Redis, external auth providers, paid APIs.

## 2. Backend layout (clean architecture, one deployable)

| Project | Responsibility |
|---|---|
| `EnglishLearning.Domain` | Entities and enums. No dependencies except Identity base types. |
| `EnglishLearning.Application` | DTOs and pure business rules (streak rules, XP table, placement scoring). Embeds `learning-content/assessment/placement.json`. |
| `EnglishLearning.Infrastructure` | EF Core `AppDbContext`, migrations, Identity, JWT/refresh tokens, services (Auth, Sync, Dashboard, Admin, Activity, Settings, Audit), avatar store, backup. |
| `EnglishLearning.API` | Controllers, auth/CORS/rate-limit/security-header pipeline, health check, CLI (`backup`, `migrate`). |
| `EnglishLearning.Tests` | xUnit unit tests + integration tests that run the real API against a temp SQLite file. |

## 3. Authentication flow

```
Browser (github.io)                         API
  │ POST /api/auth/login  {user, password}   │  + header X-Requested-With (CSRF guard)
  │─────────────────────────────────────────►│  Identity password check (PBKDF2), lockout 5 tries / 10 min
  │◄─────────────────────────────────────────│  200 {accessToken (JWT, 15 min), user}
  │   Set-Cookie: el_rt=<256-bit random>;     │  only SHA-256(refresh) stored in UserSessions
  │   HttpOnly; Secure; SameSite=None;        │
  │   Path=/api/auth                          │
  │                                           │
  │ GET /api/... Authorization: Bearer <JWT>  │  JWT validated + security-stamp/disabled check
  │                                           │  (cached ≤30 s, invalidated on admin changes)
  │ (JWT near expiry)                         │
  │ POST /api/auth/refresh  (cookie)          │  rotation: old session revoked, new one issued
  │◄─────────────────────────────────────────│  re-use of a rotated token after 30 s ⇒ whole
                                                 login family revoked (theft detection)
```

* Access token: **memory only** (never localStorage). Refresh token: **HttpOnly cookie** the page cannot read.
* Tabs serialise refreshes with the Web Locks API to avoid rotation races.
* Admin-created / admin-reset accounts carry `MustChangePassword`; the server blocks every endpoint except
  `me`, `change-password`, `logout` until it is changed (`PasswordChangeRequiredFilter`).
* Changing a password, a reset, a role change or disabling an account rotates the **security stamp**, which
  invalidates existing access tokens within one request, and revokes refresh sessions.
* Forgot password: no email service is required. The request is queued for an administrator
  (`PasswordResetRequests`), who sets a temporary password.

### Cookies across GitHub Pages and your API domain — important
`*.github.io` and `api.example.com` are different *sites*, so the refresh cookie is a **third-party cookie**.
Chrome, Edge and Firefox accept it with `SameSite=None; Secure`; **Safari (iPhone/iPad/Mac) blocks it by
default**. Then the user stays signed in only for the 15-minute access-token lifetime per page load.

**Recommended fix (free):** serve both from one registrable domain — e.g. a custom domain on GitHub Pages
`learn.example.com` and the API at `api.example.com`. The cookie becomes first-party, and you can set
`RefreshCookie__SameSite=Lax`. See `deployment/documentation/github-pages.md`.

## 4. Offline-first synchronisation

```
UI change ─► IndexedDB (vocab/progress) ─► outbox (operationId, type, clientTime, payload)
                                               │  push in order, batches of 50
                                               ▼
                         POST /api/sync/push ─► per-op transaction:
                                                 1. (userId, operationId) already in SyncOperations? ⇒ "duplicate"
                                                 2. apply with ownership check (row.UserId == caller)
                                                 3. assign per-user ChangeSeq + server timestamps
                                                 4. record ledger row; commit
                         GET /api/sync/pull?since=<cursor> ─► rows with ChangeSeq > cursor (paged)
```

| Concern | How it is handled |
|---|---|
| Duplicate / retried requests | Client-generated `operationId`; ledger `SyncOperations (UserId, OperationId)` PK ⇒ each op applied at most once, also under concurrent retries. |
| Interrupted connection | Outbox entries are deleted only after the server answers them. |
| Simultaneous edits of one word | `baseVersion` optimistic check; on conflict the edit with the later device time wins (`merged`), the older one is reported `stale` and the server copy is pulled back. Clock skew is clamped to `[now-30d, now]`. |
| Deletes | Tombstones (`DeletedAt`) so every device learns about them. |
| Ordering | Server-assigned `ChangeSeq` per user; pull cursor never skips rows (cut at lowest overflow point). |
| XP integrity | Clients never send XP. The server derives it from the operation type (`XpRules`), lessons award XP once. |
| Streaks | Computed server-side in the user's time zone; late offline activity for an earlier day triggers a rebuild. |
| Privacy on shared devices | One IndexedDB database per user, deleted on sign-out (with a warning if unsynced changes exist) and when a different user signs in. |

## 5. Data model (Phase 1 tables)

```mermaid
erDiagram
    Users ||--|| UserProfiles : has
    Users ||--|| DailyStreaks : has
    Users ||--o{ UserRoles : "in"
    Roles ||--o{ UserRoles : grants
    Users ||--o{ UserSessions : "refresh sessions"
    Users ||--o{ ParentChildAccounts : "parent of"
    Users ||--o{ ParentChildAccounts : "child of"
    Users ||--o{ UserActivity : earns
    Users ||--o{ UserVocabulary : saves
    Users ||--o{ UserProgress : completes
    Users ||--o{ QuizAttempts : takes
    Users ||--o{ AssessmentResults : takes
    Users ||--o{ SyncOperations : "idempotency ledger"
    Users ||--|| UserSyncState : "change cursor"
    Users ||--o{ PasswordResetRequests : requests
    Users |o--o{ AuditLogs : "subject (SET NULL)"

    Users { guid Id PK; string UserName UK; string Email; string PasswordHash; string SecurityStamp; bool IsDisabled; bool MustChangePassword; datetime CreatedAt; datetime UpdatedAt; datetime LastLoginAt }
    UserProfiles { guid UserId PK,FK; int LearnerType; int ExplanationLanguage; int CurrentLevel; int AgeGroup; int DailyGoalXp; string TimeZone; int Theme; bool OnboardingCompleted; string AvatarFile }
    UserSessions { guid Id PK; guid UserId FK; string TokenHash UK; guid FamilyId; datetime ExpiresAt; datetime RevokedAt; guid ReplacedBySessionId }
    ParentChildAccounts { guid ParentUserId PK,FK; guid ChildUserId PK,FK }
    DailyStreaks { guid UserId PK,FK; int CurrentStreak; int LongestStreak; date LastActiveDate }
    UserActivity { guid Id PK; guid UserId FK; string ActivityType; int XpEarned; datetime OccurredAt; datetime RecordedAt; date LocalDate }
    UserVocabulary { guid Id PK; guid UserId FK; string Term; string HindiMeaning; string Collection; string Kind; bool IsFavourite; int Version; long ChangeSeq; datetime DeletedAt }
    UserProgress { long Id PK; guid UserId FK; string ContentKey; int Status; int BestScorePercent; long ChangeSeq }
    QuizAttempts { guid Id PK; guid UserId FK; string QuizKey; string TopicKey; int Score; int MaxScore; long ChangeSeq }
    AssessmentResults { guid Id PK; guid UserId FK; int Score; int MaxScore; int RecommendedLevel; string BreakdownJson }
    SyncOperations { guid UserId PK,FK; guid OperationId PK; string OperationType; string Outcome }
    SystemSettings { string Key PK; string Value }
    AuditLogs { long Id PK; guid UserId FK; guid ActorUserId; string Action; string Detail; string IpAddress; bool Success }
```

Constraints worth knowing: unique `(UserId, ContentKey)` on `UserProgress`; check constraints on daily goal
(10–500), quiz score range, vocabulary kind, and parent ≠ child. All user-owned tables cascade on account
deletion; audit rows survive with `UserId` set to NULL. Every query in services filters by the authenticated
user id. Full DDL: `database/migrations/001_InitialCreate.sql` (generated from the EF migration).

Phase 2 adds the learning-content tables (`LearningLevels → Courses → Lessons`, `GrammarTopics`,
`DictionaryEntries` with `DictionaryTranslations`, `ExampleSentences`, `Synonyms`, `Antonyms`), the user tables
`UserFavourites` (synced bookmarks) and `DictionaryLookups` (private search history), and `ContentImports`.
Lesson and grammar bodies are stored as validated JSON documents (always read and replaced whole); dictionary
data is normalised because it is searched. See `docs/content.md`.

Phase 3 adds `PracticeQuestions` (+ `QuestionOptions`, `ReadingPassages`), `QuizResponses` (one row per answer,
for weak-topic analysis), `DailyPractice` (one plan per user per local date) and `RevisionSchedule` (SM-2 state
per user and item). Quiz grading happens on the device for instant feedback and again on the server when the
attempt syncs; see `docs/practice.md`.

Phase 4 adds `ConversationScenarios`, `SpeakingSessions` / `SpeakingMessages` / `SpeakingAssessments` (per-user,
deletable), `ListeningExercises` (questions live in `PracticeQuestions.ListeningId`) and `PronunciationAttempts`.
No audio is stored anywhere. Optional services (Ollama, LanguageTool, Vosk, Piper) are reached only from the API, on
URLs from server configuration; see `deployment/documentation/speech-services.md`.

Phase 5 adds `LearningGames` (catalogue seeded from code), `GameScores` (one row per finished round, synced via
`game.score`, with the learner's local date for missions) and `UserAchievements`. Kids content (themes, stories,
stickers, mascot lines) is served from the bundled `learning-content/kids/kids.json`. Multiplayer: `docs/multiplayer.md`.

Tables from the master spec that belong to later phases (
reading/listening, games, news, achievements…) are added by their phase's migration — see `docs/roadmap.md`.

### SQLite now, PostgreSQL later
WAL mode + `synchronous=NORMAL` + `BEGIN IMMEDIATE` transactions are ample for ~10 users. Nothing in the
model is SQLite-specific (UTC `DateTime` converter, no raw SQL except `PRAGMA`/`VACUUM INTO`). To move:
add `Npgsql.EntityFrameworkCore.PostgreSQL`, switch `UseSqlite` → `UseNpgsql`, generate a fresh migration,
and copy data with a one-off export.

## 6. Security controls

| Requirement | Implementation |
|---|---|
| Password hashing | ASP.NET Core Identity (PBKDF2-HMAC-SHA512, 100k iterations, per-user salt). |
| Authorisation | Fallback policy = authenticated; role attributes on admin/parent controllers; per-user filtering in every service. |
| Input validation | DataAnnotations on DTOs, server-side length clamps, regex for content keys, `[ApiController]` 400s. |
| SQL injection | EF Core parameterised queries only. |
| XSS | React escapes output (no `dangerouslySetInnerHTML`, no `eval`); API sends `Content-Security-Policy: default-src 'none'`, `nosniff`, `X-Frame-Options: DENY`; the built site carries a meta CSP (`script-src 'self'`, `connect-src` = the API origin, `object-src 'none'`). News links are accepted only as http(s). |
| SSRF | News feeds are fetched by a handler that resolves DNS and connects only to public addresses (also after redirects, max 3); 5 MB response cap. |
| XML | RSS, FreeDict and .xlsx parsing with DTDs prohibited and no resolver (XXE); spreadsheet parts limited to 50 MB inflated. |
| CSRF | Bearer tokens for data APIs; cookie endpoints require a custom header (forces CORS preflight) + Origin allow-list. |
| CORS | Explicit origin list from config; wildcard rejected at start-up; credentials only for listed origins. |
| Rate limiting | 20/min per IP on auth endpoints, 30/min per user on speech/AI/grammar/translation/writing, 600/min per user globally (verified under load — `docs/testing-plan.md` §5). |
| Uploads | Avatars ≤ 1 MB, accepted only by magic bytes (PNG/JPEG/WebP), stored outside any web root, served through an authorised endpoint. |
| Secrets | JWT key from environment; dev key rejected outside Development; nothing in the frontend bundle. |
| Audit | Logins (success/failure), logouts, token reuse, password changes/resets, admin changes, settings. |
| Children | No email stored, cannot set one; parents see only linked children; admins only see progress, never passwords; never on the leaderboard; no cloud (browser) speech recognition; child-suitable scenarios only with extra AI safety instructions. |
| Privacy | Audio is processed in memory and never stored; writing and tutor history are private and deletable; admin statistics show totals only. |

The full ASVS Level 1 walk-through is in `docs/security-review.md`.

## 7. Later-phase modules (Phases 2–7)
All modules follow the same shape: content as JSON in `learning-content/` (validated, embedded, imported at start-up
when its hash changes) → service in `Infrastructure/<Area>` → thin controller → React page under `frontend/src/pages`.
Personal results are written as `UserActivity` rows (XP, streaks, challenge detection, reports all read from them).

| Phase | Tables added (migration) | Module documentation |
|---|---|---|
| 2 | `LearningLevels, Courses, Lessons, GrammarTopics, Dictionary*, UserFavourites, ContentImports` (`Phase2Content`) | `docs/content.md` |
| 3 | `PracticeQuestions, QuestionOptions, QuizResponses, RevisionSchedule, DailyPractice, ReadingPassages` (`Phase3Practice`) | `docs/practice.md` |
| 4 | `ConversationScenarios, SpeakingSessions, SpeakingMessages, SpeakingAssessments, ListeningExercises, PronunciationAttempts` (`Phase4Speaking`) | `docs/speaking.md` |
| 5 | `LearningGames, GameScores, UserAchievements` (`Phase5Games`) | `docs/games.md` |
| 6 | `NewsFeeds, NewsArticles, WritingSubmissions` (`Phase6NewsWriting`) | `docs/news-writing-translation.md` |
| 7 | `LearningGoals`, `UserProfiles.LeaderboardOptIn` (`Phase7Gamification`) | `docs/progress-and-challenges.md` |

SQL scripts for every migration are in `database/migrations/`.
