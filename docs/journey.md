# My Learning Journey

A guided, session-wise path for beginners: **Level → Chapter → Session**, each session taught in the same steps
(Learn → Practice → Test → Summary). It sits on top of the existing app — the Learn lessons, Grammar Academy,
quizzes and games are unchanged and still available.

## For learners

* Menu → **My Learning Journey** (phone: **Journey** in the bottom bar), or **Continue learning** on the dashboard.
* The highlighted session is where to start. Read the lesson → tap **I have read this** → do the practice → take the
  test. Score the pass mark (80 % unless the admin changes it) and the next session opens. Retry as often as you like;
  a failed test puts the session on the "To revise" list.
* Completed sessions stay open. **Bookmark** and **Mark for revision** collect sessions at the top of the journey page.

## For admins (Admin → Learning journey)

* **Rules:** pass mark (40–100 %), whether practice is required before the test, and "open every session" (no locking).
* **Learners' progress:** sessions completed, current session, average best score, attempts; **Export CSV**.
* **Session content:** edit a level as JSON (format in `learning-content/journey/README.md`). The edit is checked
  before it is saved. In the GitHub version an edit applies on that device only — **Download file** and add it to
  `learning-content/journey/` in the repository to publish it for everyone. **Reset** removes the device's edit.

## Content

* `learning-content/journey/outline.json` — all 8 levels and 103 session titles (with Hindi).
* `learning-content/journey/level-1.json` — Level 1 (sessions 1–10) with full teaching content.
* Levels 2–8 show as **Coming soon** until their `level-<n>.json` is added. `npm run validate` in
  `learning-content/tools` (or `node learning-content/tools/validate.mjs`) checks every file.

## Where the data lives

| Version | Progress | Attempts | Settings | Admin content edits |
|---|---|---|---|---|
| GitHub (in-browser) | IndexedDB `journey` | IndexedDB `journeyAttempts` | `kv` "journey-settings" | `kv` "journey-level:<n>" |
| Server | table `JourneyProgress` | table `JourneyAttempts` | `SystemSettings` "journey.settings" | table `JourneyLevelOverrides` |

Both are additive: the browser database upgrade (version 1 → 2) only creates the two new tables; the server migration
`Phase9Journey` only creates the three new tables. No existing table, row or API changes.
A device's journey progress is included in Profile → **Move data** export/import like every other table.

## API

| Method | Path | Notes |
|---|---|---|
| GET | `/api/journey` | levels, chapters, session cards with status (completed / current / available / locked / coming-soon), totals, recent scores |
| GET | `/api/journey/sessions/{id}` | session content + progress; 403 when locked or coming soon |
| POST | `/api/journey/sessions/{id}/learned` | lesson read |
| POST | `/api/journey/sessions/{id}/practice` | `{ correct, total }` |
| PUT | `/api/journey/sessions/{id}/flags` | `{ bookmarked?, markedRevision? }` |
| POST | `/api/journey/sessions/{id}/attempt` | `{ answers: number[] }` — graded on the server; 409 until lesson (and practice) are done |
| GET/PUT | `/api/admin/journey/settings` | `{ passMark, requirePractice, unlockAll }` |
| GET | `/api/admin/journey/progress` | every learner |
| GET | `/api/admin/journey/content`, `/content/{level}` | level list / editable document |
| PUT/DELETE | `/api/admin/journey/content/{level}` | save (checked) / reset an edit |

`GET /api/dashboard` gains an optional `journey` field (current session, level, chapter, completed, percent, last score).
