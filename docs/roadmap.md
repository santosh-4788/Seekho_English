# Roadmap & status

The master specification is delivered in the eight phases it defines. Each phase ships working, tested
features only — the navigation never shows a module that isn't built yet.

## Phase 1 — Authentication, shared accounts, database, dashboard ✅ (this delivery)
- [x] Clean repository structure, architecture, ER diagram, API docs, dependency register, testing plan
- [x] ASP.NET Core API · EF Core · SQLite (WAL) · migrations · health check · CLI backup
- [x] Identity accounts, 6 roles, invite-only by default, optional public registration, user cap (default 10)
- [x] JWT (memory) + rotating HttpOnly refresh cookie with reuse detection; lockout; rate limiting; CORS allow-list; CSRF guard
- [x] Forced password change for admin-issued passwords; change password; forgot password → admin queue
- [x] Profile: details, learning preferences, theme, time zone, profile picture, signed-in devices, login history
- [x] Onboarding: learner type, explanation language (Hindi default), daily goal, 20-question placement check with recommendation and "start from beginner" option
- [x] Dashboard from real records: level, XP, today vs goal, streaks, vocabulary, lessons, quiz average, 14-day chart, weak topics, recent activity
- [x] Offline-first sync engine (IndexedDB outbox, idempotent push, cursor pull, conflict handling) — used by the Vocabulary notebook now and by lessons/quizzes later
- [x] Vocabulary notebook: words/phrases/sentences, Hindi meaning, notes, collections, favourites, search, listen, CSV export
- [x] Admin panel: users (create, edit, role, disable, reset password, review progress), parent↔child links, reset requests, audit log, settings
- [x] Parent view of linked children's progress; child accounts never store email
- [x] PWA shell (installable, opens offline), online/offline/pending/last-sync indicator
- [x] GitHub Actions: frontend test+build+Pages deploy; backend build+test+publish artifact
- [x] Backend deployment guides (Windows, Linux, home PC, tunnels), backup & restore scripts (restore verified)

## Added early (on request) — Practice module ✅
Content in `learning-content/practice/*.json`, validated by `frontend/src/features/practice/content.test.ts`.
- [x] **Interview practice by role** — 10 roles (HR/general, fresher, software developer, customer support, sales, accounts, insurance, teacher, healthcare, office admin), 64 questions: Hindi question, tip, model answer, key phrases; "type your answer" phrase check (clearly labelled as a phrase check, not a grade); mark practised
- [x] **Daily English** — 10 situations × 8 sentences (morning, office, phone, shopping, travel, restaurant, health, bank, small talk, polite requests)
- [x] **Family & home** — 10 home situations (kitchen, meals, chores, parents–children, elders, guests, festivals, homework, bedtime)
- [x] **How to reply** — 9 groups, 40 situations: what someone says → natural replies tagged casual/everyday/formal, with common mistakes to avoid
- [x] **Stories** — 13 stories on good behaviour, mindset, staying calm and handling situations; Hindi summary, lesson, words, comprehension quiz with explanations, reflection question
- [x] Listen (browser speech), save any sentence/word to the notebook, flashcards/self-check (self-ratings labelled as such), progress + XP through the existing `lesson.complete` / `quiz.complete` sync ops, works offline
- Phase 6 still adds voice mock interviews and corporate English on top of this.

## Phase 2 — Curriculum, Grammar Academy, Dictionary ✅
Details: `docs/content.md`.
- [x] Tables `LearningLevels, Courses, Lessons, GrammarTopics, DictionaryEntries, DictionaryTranslations, ExampleSentences, Synonyms, Antonyms, UserFavourites, DictionaryLookups, ContentImports` (migration `Phase2Content`)
- [x] Content as versioned JSON in `learning-content/`, validated (`tools/validate.mjs` in CI + server-side checks), imported automatically at start-up when it changes
- [x] **Curriculum:** 6 levels (Pre-A1 → C1–C2), 16 courses, 67 lessons covering every topic in spec §7; each with English + Hindi explanation, rules, examples, typed practice with answers, quiz with explained answers, progress tracking; "Continue learning"; previous/next
- [x] **Grammar Academy:** all 27 topics in spec §8 as 29 topics (12 tenses in 3), each with the 13 required parts; test → score, progress, weak-topic tracking
- [x] **Dictionary:** two-way English ↔ Hindi search (Hindi nukta-insensitive), 280 curated entries with IPA, respelling, audio (browser voice), meanings, definition, Hindi explanation, examples, synonyms, antonyms, related words, forms, idioms, phrases, formal/informal, level; search suggestions; private search history (clearable); bookmarks synced across devices; word of the day; daily 5-word challenge; save to vocabulary notebook; sources/licence page
- [x] Optional FreeDict English–Hindi import (≈25 600 words, GPL, checksum-verified download script), CSV word-list import
- [x] Offline: opened lessons/topics saved on the device; "Download for offline" per level with out-of-date detection; offline dictionary search over curated words
- [x] Admin → Content: status, re-import, upload packs/CSV/FreeDict, hide/show lessons and topics (audited)
- [x] Mobile navigation: four main tabs + "More"
- Not included (needs later phases or was judged out of scope): Wiktionary import (large CC BY-SA dataset — FreeDict covers breadth for now), admin in-browser lesson editor (packs are uploaded as JSON), pictures/audio files in lessons (browser speech is used)

## Phase 3 — Daily practice, quizzes, smart revision ✅
Details: `docs/practice.md`.
- [x] Tables `PracticeQuestions, QuestionOptions, ReadingPassages, QuizResponses, DailyPractice, RevisionSchedule`; `QuizAttempts` gains mode, title, duration and self-checked count (migration `Phase3Practice`)
- [x] **Question bank** (~2 500 questions): all 11 spec types — MCQ, true/false, fill in the blanks, match the following, rearrange words, sentence correction, find the mistake, Hindi→English, English→Hindi, question & answer, reading comprehension — plus listening (dictation), writing and speaking tasks. Built from lessons, Grammar Academy and the dictionary, plus 510 new questions and 24 original reading passages (138 questions)
- [x] **Daily Practice Center** (§13): exactly the spec's daily set (10 vocabulary, 10 grammar, 10 fill-in, 10 corrections, 5+5 translations, 5 conversation, 1 reading, 1 listening, 1 writing, 1 speaking), Easy / Medium / Hard, same plan on every device, completion tracking with a 14-day strip and dashboard card
- [x] **Quiz & Examination Center** (§14): daily quiz, random, topic practice (unlimited, no repeats), level tests (timed), weekly examination (timed, weighted to weak topics), practise-my-mistakes, custom (types / level / count / timer); instant results with explanations; retake; score history with full review; weak-topic, question-type and week-by-week analysis
- [x] **Admin import** of questions from CSV or Excel (.xlsx, read without third-party libraries), template, export, hide/show, per-question accuracy
- [x] **Smart Revision Engine** (§15): SM-2 spaced repetition for missed questions and notebook words; personal schedule (next 14 days); recommendations for grammar topics, difficult vocabulary, sentence correction, listening, speaking and writing practice
- [x] Grading runs on the device (instant, offline) and again on the server from its own question bank (shared test vectors keep both identical); self-checked answers are labelled and excluded from analysis
- Speaking tasks use on-device recording + self-check until Phase 4 adds speech recognition; the 7/15/30/90-day challenges stay in Phase 7 as planned

## Phase 4 — Speaking tutor, pronunciation, listening ✅
Details: `docs/speaking.md`; setting up the optional services: `deployment/documentation/speech-services.md`.
- [x] Tables `ConversationScenarios, SpeakingSessions, SpeakingMessages, SpeakingAssessments, ListeningExercises, PronunciationAttempts` (migration `Phase4Speaking`)
- [x] **Personal English Tutor** (§10): 12 conversation topics (daily life, office, shopping, travel, restaurant, interview, meetings, telephone, school, professional, general, free) — sentence correction, grammar checking, vocabulary suggestions, natural alternatives, Hindi explanations, follow-up questions, conversation history (deletable), learning feedback; voice or text
- [x] **Conversation Simulator** (§11): 12 role-plays (HR interview, meeting, client, restaurant, shopping, airport, hotel, customer support, self-introduction, public speaking, doctor, parent–teacher) with the tutor playing the other person; end-of-session evaluation of grammar, structure, vocabulary, relevance and fluency indicators
- [x] **Pronunciation Trainer** (§12): 14 sets / 184 items for sounds Hindi speakers find hard; listen (normal/slow) → speak → recognised text → correct / missing / extra words, word accuracy, words the recogniser was unsure about (Vosk only), grammar feedback; no invented pronunciation scores
- [x] **Listening Academy** (§19): 30 original exercises (basic, conversations, stories, announcements, professional) with multi-voice playback, slow playback, replay by part, comprehension questions and the transcript after answering
- [x] Ollama (tutor), LanguageTool (grammar), Vosk (recognition), Piper (voices) — all optional, self-hosted, detected at runtime, each with a working fallback (basic tutor, built-in grammar rules, typing / opt-in browser recogniser, device voice)
- [x] Privacy: audio processed in memory and never stored; browser (cloud) recognition opt-in only and never for children; child accounts see only child-suitable scenarios and get extra AI safety instructions; per-user rate limits
- [x] "Check my grammar" on writing and open-answer tasks in quizzes and daily practice
- Not yet verified against real Ollama/LanguageTool/Vosk/Piper installations (tested against protocol-faithful fakes) — see the deployment guide's checklist

## Phase 5 — Kids Zone & games ✅
Details: `docs/games.md`; multiplayer design: `docs/multiplayer.md`.
- [x] Tables `LearningGames, GameScores, UserAchievements` (migration `Phase5Games`)
- [x] **20 games** (§21): word guessing, picture matching, word scramble, sentence formation, spelling, grammar battle, vocabulary challenge, fill-in race, memory cards, synonym & antonym, word search, daily English challenge, listening guess, complete the sentence, cartoon story quiz, correct the sentence, missing word, sentence rearrangement, vocabulary speed test, grammar treasure hunt — levels 1–5, points, timers, server-computed stars, unlocks, 17 achievements, rewards, progress history; offline play with synced scores
- [x] **Kids Learning Zone** (§20): separate cartoon interface (home for child accounts) with Mitthu the parrot, ages 4–7 / 8–12, 9 animated picture themes (alphabet, animals, fruits, vegetables, colours, numbers, family, body parts, basic words), picture quizzes, matching, drag & drop, 10 read-aloud picture stories, audio pronunciation, stars, 30 sticker rewards, 3 daily missions
- [x] **Parent dashboard and learning reports**: stars per day, minutes, mission days, games, themes, stories, badges, activity
- [x] Admin: switch games on/off
- [x] Optional multiplayer architecture with self-hosted SignalR — design document only (not enabled; no half-built UI)

## Phase 6 — News, interview academy, professional English, translation, reading & writing ✅
Details: `docs/news-writing-translation.md`.
- [x] Tables `NewsFeeds, NewsArticles, WritingSubmissions` (migration `Phase6NewsWriting`)
- [x] **Daily News & Current Affairs** (§22): free RSS/Atom feeds chosen by the admin (7 suggested BBC feeds, off until the admin has checked the publisher's terms), refreshed every 3 hours; only headline, a ≤400-character excerpt, date and link are stored — never the article; items older than 30 days hidden and 60 days deleted; simple-English + Hindi explanation by the local AI when installed (clearly labelled); important words with Hindi, save-to-notebook and a words quiz; 11 categories
- [x] **Interview & Corporate English Academy** (§24): mock interviews for 10 job roles as speaking sessions (voice or text) with end-of-interview evaluation; professional writing tasks (email, report, office communication); the existing interview Q&A practice
- [x] **Hindi-to-English translation tool** (§25): both directions; exact and similar matches from all bundled Hindi/English content, word meanings from the dictionary, tense and sentence structure; full free-text translation by the local AI when installed — without it the tool says so instead of guessing
- [x] **Reading & Writing Academy** (§18): graded reading passages with comprehension quizzes; 40 writing tasks (sentences → essays, stories, formal/informal letters, emails, office writing, reports) checked by LanguageTool or the built-in rules, with word counts, history and delete
- [x] SSRF protection for feed fetching (public addresses only, checked after DNS and on every redirect) — added in the Phase 8 review

## Phase 7 — Analytics, gamification, PWA ✅
Details: `docs/progress-and-challenges.md`.
- [x] Table `LearningGoals` (challenge enrolments) and `UserProfiles.LeaderboardOptIn` (migration `Phase7Gamification`); fluency results in `AssessmentResults`
- [x] **English Fluency Assessment** (§17): grammar, vocabulary, reading, listening, writing and speaking with separate scores, overall result, estimated level, strong/weak areas, improvement suggestions, recommended next lessons and comparison with the previous check; always says it is not an official CEFR result; speaking is scored only when actually spoken
- [x] **7 / 15 / 30 / 90-day challenges** (§16): day-by-day plans (the 30-day plan follows the spec's progression vocabulary → grammar → sentences → reading → listening → speaking → conversations → final assessment); one day unlocks per day; completion detected from real activity; 10 XP per finished day; badge and certificate on completion
- [x] **Gamification** (§27): weekly (3) and monthly (2) challenges, 21 personal milestones, 4 new badges, completion certificates (printable, with a code, worded as completion — not CEFR), optional leaderboard (off by default, display name + XP only, never children)
- [x] **Dashboard** (§26): adds speaking sessions, reading and writing progress, grammar accuracy, badges, recommended lessons and weekly / monthly reports (XP, active days, minutes, lessons, quizzes, accuracy by skill with comparison to the previous period, words, speaking, writing, reading, listening, games, daily practice)
- [x] **Admin statistics** tab: per-learner totals (no private content)
- [x] **PWA / offline** (§30): profile panel showing saved lessons, pending changes and storage, with "remove saved lessons"; certificate page prints cleanly

## Phase 8 — Security testing, deployment, documentation ✅
- [x] OWASP ASVS 4.0 Level 1 self-review: `docs/security-review.md` — found and fixed: SSRF via DNS/redirects in feed fetching; unbounded decompression of an uploaded spreadsheet's shared strings; no Content-Security-Policy on the built site (now a strict meta CSP; the inline theme script moved to a file)
- [x] Dependency audit: `dotnet list package --vulnerable` clean; `npm audit --omit=dev` clean (4 moderate findings in build-only tooling, assessed in the review)
- [x] Load test for 10 concurrent users (`tools/load-test.mjs`) — results in `docs/testing-plan.md` §5
- [x] API smoke test for Phases 6–7 (`tools/smoke-phase7.mjs`)
- [x] Cross-device acceptance matrix and spec §39 status: `docs/acceptance-status.md`
- [x] User guide (`docs/user-guide.md`), admin guide (`docs/admin-guide.md`), updated README, API, architecture, deployment and testing documents

## Enhancement plan (2026-12-07): session-wise learning journey and more — see `docs/journey.md`
- [x] E2 — My Learning Journey engine: Level → Chapter → Session, 80 % pass mark, unlocking, retries, revision/bookmarks, dashboard Continue learning, admin rules/progress/content editor; Level 1 (sessions 1–10) with full content; roadmap of all 8 levels (103 sessions)
- [x] E3 — Levels 2–4 content (basic grammar, small sentences, sentence formation): sessions 11–52
- [x] E4 — Levels 5–8 content (12 tenses, daily conversation, speaking & listening, advanced English): sessions 53–103 — all 103 sessions written; each lesson opens with a recap of the previous session
- [x] E5 — Practical features: conversation partner levels, vocabulary revision 1/3/7/15, daily writing, interactive stories, shadow speaking, thinking mode, picture description, private diary, mistake history (see docs/practice-plus.md)
- [x] E6 — Personalisation and games: 9 new Practice Arena games (36 adult games in all), learning coach, skill scorecard, family competition, parent goals + child journey, learning calendar with free reminders
- [x] E7 — Final regression (141 frontend + 128 server tests), phone-size checks, deployment check

## Requirement adjustments (explained, per the spec's instruction)
| Spec item | Decision | Why |
|---|---|---|
| "Forgot password" | Admin-assisted reset instead of email link | Email delivery needs an SMTP provider (often paid/third-party). Optional self-hosted SMTP can be added later. |
| "JWT or secure cookie" | Both: short-lived JWT in memory + HttpOnly refresh cookie | Meets "no long-lived tokens in localStorage". |
| Safari + github.io | Works best with a custom domain shared by site and API | Safari blocks third-party cookies; see architecture §3. |
| Folder `deployment/github-actions/` | Real workflows live in `.github/workflows/` | GitHub only runs workflows from that folder. |
| Table names | `UserSessions` holds refresh sessions; login history comes from `AuditLogs` | Avoids a duplicate table. |
| Leaderboard | Opt-in, off by default, never shows children | Privacy (spec: "optional leaderboard", "additional privacy protections" for children). |
| News articles | Headline, short excerpt and link only; feeds off until the admin enables them | Spec: "do not reproduce copyrighted full articles without permission". |
| Translation of free text | Only with the local AI (Ollama); otherwise phrase matches + word meanings + tense, and a clear note | No paid translation API; no fake output. |
| Pronunciation / speaking scores | Measured indicators only (word accuracy, grammar issues, length, words per minute) | Spec: "do not fabricate pronunciation scores". |
| Fluency "proficiency" | An estimate with a fixed disclaimer | Spec: "do not claim official CEFR certification". |
| Multiplayer games | Design only (`docs/multiplayer.md`) | Not required by §21; avoids a half-built feature. |
