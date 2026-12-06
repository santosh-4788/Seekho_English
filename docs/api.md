# API reference (Phases 1–8)

Base URL: your API host, e.g. `https://api.example.com`. JSON everywhere; enums are strings.
Errors use RFC 7807 problem details: `{ "title", "status", "detail", "type"? }`.

Auth: `Authorization: Bearer <accessToken>` unless marked **anonymous**.
Endpoints marked **CSRF** also need header `X-Requested-With: EnglishLearningPortal` (the frontend sends it on every call).

## Health
| Method | Path | Notes |
|---|---|---|
| GET | `/health` | anonymous · `{status:"ok"}` or 503 if the database is unavailable |

## Auth — `/api/auth`
| Method | Path | Body | Result |
|---|---|---|---|
| POST | `/login` | `{userName, password}` (username or email) | anonymous, CSRF · `AuthResponse` + refresh cookie. 401 bad credentials, 423 locked, 403 disabled |
| POST | `/refresh` | — (cookie) | anonymous, CSRF · rotated cookie + new `AuthResponse`; 401 when the session ended |
| POST | `/logout` | — | anonymous, CSRF · revokes this login on the server, clears cookie |
| GET | `/registration` | — | anonymous · `{enabled}` |
| POST | `/register` | `{userName, displayName, email?, password}` | anonymous, CSRF · only if a Super Admin enabled it and under the user cap |
| POST | `/forgot-password` | `{userNameOrEmail}` | anonymous · always 200; queues a request for admins |
| POST | `/change-password` | `{currentPassword, newPassword}` | CSRF · new `AuthResponse`; other devices signed out |
| GET | `/me` | — | `CurrentUser` |

`AuthResponse = { accessToken, accessTokenExpiresAt, user: CurrentUser }`
`CurrentUser = { id, userName, displayName, email, roles[], mustChangePassword, hasAvatar, profile }`

## Profile — `/api/profile`
| Method | Path | Notes |
|---|---|---|
| PUT | `/` | any of `displayName, email, learnerType, explanationLanguage, currentLevel, ageGroup, dailyGoalXp (10–500), timeZone (IANA), theme, onboardingCompleted`; children cannot set email |
| POST | `/avatar` | multipart `file`, PNG/JPEG/WebP ≤ 1 MB |
| GET | `/avatar/{userId}` | own; linked child (parents); anyone (admins) — else 404 |
| DELETE | `/avatar` | |
| GET | `/sessions` | active signed-in devices, `isCurrent` flag |
| DELETE | `/sessions/{id}` | sign out that device |
| GET | `/logins` | last 30 sign-in / failed / sign-out events |

## Learning
| Method | Path | Notes |
|---|---|---|
| GET | `/api/dashboard` | `Dashboard` computed from the caller's own rows |
| GET | `/api/assessment/placement` | 20 questions **without answers** |
| POST | `/api/assessment/placement` | `{answers: {questionId: optionIndex}}` → score, per-level breakdown, recommended level, answer review. First attempt earns 20 XP |
| POST | `/api/sync/push` | `{operations: [{operationId, type, clientTime, payload}]}` (≤200) → per-op `outcome` |
| GET | `/api/sync/pull?since=<seq>` | changes after the cursor: `vocabulary[]`, `progress[]`, `quizAttempts[]`, `favourites[]`, `serverSeq`, `hasMore` |

### Sync operation types
| type | payload | XP |
|---|---|---|
| `vocab.upsert` | `{id, term, hindiMeaning?, englishMeaning?, example?, notes?, collection, kind: word\|phrase\|sentence, isFavourite, baseVersion}` | 2 on create |
| `vocab.delete` | `{id, baseVersion}` | — |
| `lesson.complete` | `{contentKey, scorePercent?}` | 10, first completion only |
| `quiz.complete` | `{id, quizKey, topicKey, score, maxScore}` | 5 + score%/10 |
| `quiz.submit` | `{id, quizKey, mode, title?, durationSeconds?, responses: [{questionKey, response, selfCorrect?}]}` (≤100) — server re-grades from its own bank, records responses, updates revision | 5 + score%/10 (self-checked only: 5) |
| `revision.review` | `{itemType: question\|word, itemKey, quality: 0-5}` — SM-2 update | — |
| `game.score` | `{id, game, level, score, maxScore, correct, total, durationSeconds?, context?}` — checked against each game's limits; stars computed by the server | 2 + stars (≤ 40/day) |
| `favourite.set` | `{itemType: word\|grammar\|lesson, itemKey, on}` — bookmark; last change by device time wins; max 2000 | — |

Outcomes: `applied`, `merged` (concurrent edit, this one newer), `stale` (server copy newer, kept), `duplicate` (already processed), `rejected` (invalid; message explains).

## Curriculum & Grammar Academy (any signed-in user)
| Method | Path | Notes |
|---|---|---|
| GET | `/api/curriculum` | levels → courses → lesson summaries (`slug, title, hindiTitle, kind, grammarTopic, minutes, hash`) |
| GET | `/api/lessons/{slug}` | full lesson: `body` (intro, sections, practice, quiz), level/course, previous/next slugs; grammar lessons include `grammar` (the topic) |
| GET | `/api/grammar` | topic list (ordered) |
| GET | `/api/grammar/{slug}` | full topic `body` (explanations, rules, formulas, examples, exercises with answers) |

Progress keys: `lesson/<slug>`, `grammar/<slug>` (via `lesson.complete` / `quiz.complete`). Content details: `docs/content.md`.

## Dictionary (any signed-in user)
| Method | Path | Notes |
|---|---|---|
| GET | `/api/dictionary/search?q=&limit=20` | English prefix (then contains) or Hindi search (auto-detected; nukta/chandrabindu-insensitive). Curated first |
| GET | `/api/dictionary/words/{headword}?record=true` | all entries for a word; adds it to the caller's own history |
| GET / DELETE | `/api/dictionary/history` | the caller's recently viewed words (last 30 distinct; 200 kept) / clear them |
| GET | `/api/dictionary/word-of-the-day` | same word for everyone on a date (learner's time zone) |
| GET | `/api/dictionary/daily-challenge` | 5 meaning questions for today with answers; record with `quiz.complete` |
| GET | `/api/dictionary/sources` | entry counts and licence per source |
| GET | `/api/dictionary/curated` | all curated entries (the device keeps them for offline search) |

## Practice, quizzes, revision (any signed-in user)
| Method | Path | Notes |
|---|---|---|
| POST | `/api/quizzes/build` | `{mode: daily\|weekly\|level\|topic\|random\|mistakes\|custom, level?, topic?, types?, count?, timeLimitMinutes?, exclude?}` → `QuizSet` (questions with answers, passages, time limit, instant-feedback flag) |
| GET | `/api/quizzes/topics` | topics with question counts |
| GET | `/api/quizzes/history?take=` | the caller's quiz attempts |
| GET | `/api/quizzes/{id}` | one attempt with every response, answer and explanation |
| GET | `/api/quizzes/stats` | last 90 days: accuracy by topic, type and week (self-checked answers excluded) |
| GET | `/api/practice/daily?difficulty=Easy\|Medium\|Hard` | today's plan (created on first request; a new difficulty rebuilds unfinished sections) |
| GET | `/api/practice/daily/history?days=` | sections completed per day |
| GET | `/api/revision` | due items (questions + words), 14-day outlook, weak topics, recommendations |

Completion of a daily section = a `quiz.submit` with `quizKey` `daily/<date>/<section>`.

## Speaking, pronunciation, listening (any signed-in user)
| Method | Path | Notes |
|---|---|---|
| GET | `/api/speech/capabilities` | which optional services are reachable: `aiTutor, aiModel, grammarChecker, serverRecognition, serverVoice, browserRecognitionAllowed` (false for children) |
| POST | `/api/speech/transcribe` | multipart `audio` = 16 kHz 16-bit mono WAV, ≤ 60 s → `{text, words[{word,conf,start,end}], seconds}` (Vosk; 503 if not installed). Audio is not stored |
| POST | `/api/speech/tts` | `{text}` (≤ 600 chars) → `audio/wav` from Piper (503 if not installed; clients use the device voice) |
| POST | `/api/speech/grammar` | `{text, fromSpeech?}` → `{source: languagetool\|basic, issues[], corrected}` |
| GET | `/api/speaking/scenarios` | tutor topics and role-plays (children: child-suitable only) |
| POST | `/api/speaking/sessions` | `{scenario}` → new session with the tutor's opening |
| GET | `/api/speaking/sessions` · `/{id}` | the caller's conversations / one with all messages and feedback |
| POST | `/api/speaking/sessions/{id}/reply` | `{text, inputMode: voice\|text, durationMs?}` → feedback on the learner's message + the tutor's reply |
| POST | `/api/speaking/sessions/{id}/end` | ends the session; measured metrics (+ AI estimate when available); 10 XP with ≥ 3 replies |
| DELETE | `/api/speaking/sessions/{id}` · `/api/speaking/sessions` | delete one / all of the caller's conversations |
| GET | `/api/pronunciation/sets` | practice sets |
| POST | `/api/pronunciation/check` | `{expected, recognised, engine: vosk\|browser\|typed, words?}` → word-level diff, accuracy, unsure words (Vosk only), grammar |
| GET | `/api/pronunciation/history` | the caller's recent attempts |
| GET | `/api/listening` · `/api/listening/{slug}` | exercises / one exercise with lines and questions; answers go through `quiz.submit` (`quizKey` `listening/<slug>`) |

Rate limit `speech`: 30 requests/minute per user on transcribe, tts, grammar, reply and pronunciation check.

## Games & Kids Zone (any signed-in user)
| Method | Path | Notes |
|---|---|---|
| GET | `/api/games` | catalogue with the caller's progress per level (best score/stars, unlocked level), achievements, recent games |
| GET | `/api/games/{slug}/data?level=&theme=` | content for one round (words, questions, pictures or stories); the daily challenge uses the same seed for everyone that day |
| GET | `/api/achievements` | all badges with the caller's earned dates |
| GET | `/api/kids/content` | mascot lines, picture themes, stories, stickers |
| GET | `/api/kids/today` | total/today stars, today's three missions with progress, unlocked stickers, learned themes, finished stories |

## News, translation, reading & writing (Phase 6, any signed-in user)
| Method | Path | Notes |
|---|---|---|
| GET | `/api/news?category=` | headlines of the last 30 days from enabled feeds (title, source, ≤400-char excerpt, link, date) |
| GET | `/api/news/{id}` | one item + simple-English/Hindi explanation (if the local AI wrote one), important words, words quiz |
| POST | `/api/translate` | `{text ≤500, direction: auto\|hi-en\|en-hi}` → matches, word meanings, tense, structure; AI translation only if Ollama is set up. Limit 30/min per user |
| GET | `/api/writing/tasks` | the 40 Writing Academy tasks |
| POST | `/api/writing` | `{taskKey?, category, text ≤8000}` → grammar issues, corrected text, word count; saved to the learner's history. 30/min |
| GET · DELETE | `/api/writing` · `/api/writing/{id}` | own writing history / delete one piece |
| GET | `/api/reading/passages` · `/api/reading/passages/{slug}` | graded passages / one passage as a quiz set |

## Assessment, challenges, reports (Phase 7, any signed-in user)
| Method | Path | Notes |
|---|---|---|
| GET | `/api/assessment/fluency/start?level=` | the six-part check (questions without answers) |
| POST | `/api/assessment/fluency` | `{level, answers: [{questionKey, response, mode: voice\|text, durationMs}]}` → per-skill scores, overall, estimated level, strong/weak, suggestions, recommended lessons, comparison, disclaimer. 30/min |
| GET | `/api/assessment/fluency/history` | last 20 results |
| GET | `/api/challenges` | programmes with own progress, weekly + monthly challenges, milestones |
| GET | `/api/challenges/{slug}` | day-by-day plan (`challenge-7`, `-15`, `-30`, `-90`); 404 if unknown |
| POST | `/api/challenges/{slug}/enrol` · `/leave` | start (409 if already running) / leave |
| GET | `/api/leaderboard?period=week\|month` | opted-in learners only (display name + XP); own XP always |
| PUT | `/api/leaderboard/opt-in` | `{optIn}` — 403 for child accounts |
| GET | `/api/certificates` | earned completion certificates (level, programme) with codes |
| GET | `/api/reports?period=week\|month` | weekly/monthly report with comparison to the previous period |

`GET /api/dashboard` also returns `speakingSessions, readingDone, writingDone, grammarAccuracy, achievementsEarned, recommendedLessons`.

## Parent — `/api/parent` (role Parent)
| GET | `/children` | linked, enabled children with their dashboards |
| GET | `/children/{id}/report` | Kids Zone & games report for one linked child (404 for anyone else's child) |
|---|---|---|

## Admin — `/api/admin` (roles Admin, SuperAdmin)
| Method | Path | Notes |
|---|---|---|
| GET | `/users` | all accounts with level, XP, streak, links, lock state |
| POST | `/users` | `{userName, displayName, email?, role, temporaryPassword, ageGroup?}` → `{id}`; only SuperAdmin may create Admin/SuperAdmin |
| PUT | `/users/{id}` | `{displayName?, email?, role?, ageGroup?}` |
| POST | `/users/{id}/disabled` | `{disabled}` — also signs the user out everywhere |
| POST | `/users/{id}/reset-password` | `{temporaryPassword}` — forces change at next sign-in, signs out everywhere, resolves pending requests |
| GET | `/users/{id}/dashboard` | progress review |
| POST / DELETE | `/parent-links` | link `{parentUserId, childUserId}` / unlink via query string |
| GET | `/reset-requests` | pending "forgot password" requests |
| GET | `/audit?page&pageSize&userId` | paged audit log |
| GET / PUT | `/settings` | `{publicRegistrationEnabled, maxUsers}` — PUT is SuperAdmin only |

### Admin: content — `/api/admin/content`
| Method | Path | Notes |
|---|---|---|
| GET | `/api/admin/content` | counts, dictionary sources, recent imports, all lessons/topics with visibility |
| POST | `/api/admin/content/reimport` | re-import the bundled content |
| POST | `/api/admin/content/upload` | multipart `file` (.json ≤ 2 MB): grammar topic, lesson (needs `course`) or dictionary pack. 422 + `problems[]` if invalid |
| POST | `/api/admin/content/dictionary-csv` | multipart `file` (.csv ≤ 5 MB) |
| POST | `/api/admin/content/freedict` | multipart `file` (eng-hin.tei ≤ 25 MB); DTDs refused |
| PUT | `/api/admin/content/lessons/{slug}/published`, `/grammar/{slug}/published` | `{published}` hide/show |

### Admin: games — `/api/admin/games`
| GET | `/api/admin/games` · PUT `/api/admin/games/{slug}/active` `{active}` | list / switch games on or off |
|---|---|---|

### Admin: question bank — `/api/admin/questions`
| Method | Path | Notes |
|---|---|---|
| GET | `/api/admin/questions?q&type&topic&source&page&pageSize` | paged list with answer counts and accuracy |
| PUT | `/api/admin/questions/{key}/active` | `{active}` |
| POST | `/api/admin/questions/import` | multipart `file` (.csv/.xlsx ≤ 5 MB, ≤ 5 000 rows); all-or-nothing; 422 + `problems[]` |
| GET | `/api/admin/questions/export?all=` | CSV (uploaded questions, or all) |
| GET | `/api/admin/questions/template` | CSV template with one example of every type |

### Admin: news — `/api/admin/news`
| Method | Path | Notes |
|---|---|---|
| GET | `/api/admin/news/feeds` | feeds with last fetch, last error and item counts |
| POST · PUT · DELETE | `/api/admin/news/feeds` · `/feeds/{id}` | `{url, sourceName, category, isEnabled, note}`; only public http(s) addresses; audited |
| POST | `/api/admin/news/refresh` | fetch enabled feeds now → `{added, removed, explained, errors[]}` |

### Admin: statistics — `/api/admin/stats`
| GET | `/api/admin/stats` | per learner: last active, XP (week/total), streak, lessons, quizzes, accuracy, speaking, games, words — totals only |
|---|---|---|

## CLI (run on the server, from the publish folder)
```
dotnet EnglishLearning.API.dll migrate            # apply migrations and exit
dotnet EnglishLearning.API.dll backup <folder>    # consistent online backup (VACUUM INTO)
dotnet EnglishLearning.API.dll import-content     # force a full re-import of the bundled learning content
dotnet EnglishLearning.API.dll import-freedict <path/to/eng-hin.tei>   # optional FreeDict English–Hindi (stop the API first)
dotnet EnglishLearning.API.dll create-user <username> <display name> <Adult|Student|Parent|Child> <temporary password>
dotnet EnglishLearning.API.dll reset-password <username> <temporary password>   # e.g. recover a locked-out admin
```
