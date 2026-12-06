# Learning content (Phase 2): curriculum, Grammar Academy, dictionary

## What ships with the portal
| Content | Where | Count |
|---|---|---|
| Curriculum: 6 levels (Absolute Beginner → Expert, Pre-A1 → C1–C2), 16 courses | `learning-content/curriculum/curriculum.json` | 67 lessons |
| Lessons — self-contained (explanation EN + HI, rules, examples, word lists, tables, typed practice, quiz) | `learning-content/curriculum/lessons/*.json` | 49 |
| Lessons — built on a Grammar Academy topic | same folder, `"kind": "grammar"` | 18 |
| Grammar Academy topics — the 13 parts the spec asks for (Hindi explanation, definition, rules, formulas, basic/intermediate/advanced examples, correct vs incorrect, daily use, MCQ, fill-in, sentence correction, explained answers) | `learning-content/grammar/*.json` | 29 (the 12 tenses are covered in 3 topics) |
| Curated English–Hindi dictionary (IPA, simple respelling, Hindi meanings, definition, Hindi explanation, examples, synonyms, antonyms, related words, forms, idioms, phrases, formal/informal notes, level) | `learning-content/dictionary/core-*.json` | 280 words |

All of it is original writing for this portal. Formats: `learning-content/README.md`. Validate with
`node learning-content/tools/validate.mjs` (CI runs it; the backend tests also re-check every bundled file).

## How content reaches learners
1. The JSON files are compiled into the API (`EnglishLearning.Application` embeds them).
2. At start-up the API compares a hash of all bundled files with the last import and, only if something changed,
   upserts levels, courses, lessons, grammar topics and replaces the curated dictionary (`ContentImports` logs it).
   Bundled items removed from the files are hidden, not deleted, so learners' progress keys stay valid.
3. The app reads `/api/curriculum`, `/api/lessons/{slug}`, `/api/grammar[/{slug}]`, `/api/dictionary/*`.
   Each lesson/topic has a content hash; the device keeps a copy in IndexedDB and knows when it is out of date.
4. **Offline:** every lesson/topic opened is saved on the device; “Download for offline” on the Learn page saves a
   whole level. The curated dictionary is saved too, so dictionary search works offline (curated words only).

Progress uses the existing sync operations: `lesson.complete` with keys `lesson/<slug>` and `grammar/<slug>`,
`quiz.complete` for lesson/grammar quizzes (topic key = the same key, so weak topics appear on the dashboard) and
for the daily vocabulary challenge (`dictionary/daily/<date>`, topic `vocabulary/daily`). Bookmarks use the new
`favourite.set` operation. Typed practice answers are checked by exact match after normalising case, spacing,
quotes and final punctuation; the model answer is always shown, and the UI says a correct answer written
differently may be marked “not quite” — no invented scores.

## Admin: adding and managing content (Admin → Content)
- **Re-import built-in content** — reloads what ships with the server version.
- **Upload a pack** (`.json`, ≤ 2 MB): a grammar topic, a lesson (add `"course": "<course-slug>"` and optionally
  `"order"`) or a dictionary pack (`{"source": "...", "entries": [...]}`) in the same format as the bundled files.
  Built-in slugs cannot be overwritten; re-uploading your own slug updates it.
- **Import a word list** (`.csv`, ≤ 5 MB, ≤ 20 000 rows): columns `word, pos, hindi, definition, example,
  example_hindi, synonyms, antonyms, level` (`word` and `hindi` required; separate several values with `;`).
- **Import FreeDict** (see below).
- **Hide / show** any lesson or grammar topic. Every action is written to the audit log.

## Optional: FreeDict English–Hindi (≈ 25 600 words, free, GPL)
The curated dictionary covers common words in depth. For broad coverage you can add FreeDict's English–Hindi
dictionary (based on IIIT Hyderabad's Shabdanjali). It is **not** stored in the repository.
1. `database/scripts/get-freedict.ps1` (Windows) or `get-freedict.sh` (Linux) — downloads release 1.6 and
   verifies its SHA-512 checksum.
2. Import either with the API stopped: `EnglishLearning.API import-freedict <path>/eng-hin/eng-hin.tei`
   (≈ 20 s), or while it runs: Admin → Content → *Import FreeDict*. A re-import replaces the previous one.

What to expect: Hindi meanings (FreeDict's `~` word joiners become spaces) and some English example sentences
(examples mixing Hindi and English are skipped). There is no IPA, definition, synonym or level data, and FreeDict
itself rates this dictionary's quality as low — so curated entries are always listed first, FreeDict entries are
labelled “basic”, and its licence (GPL-2.0-or-later, © its authors) is shown on the dictionary's *Sources* page.
Using it on your own server for your users is fine under the GPL; if you redistribute the data, keep the licence.

## Adding or changing content as a developer
Edit the JSON, run the validator, run `dotnet test` (it re-checks every bundled file), commit. On the next deploy
the server imports the change by itself; the app shows “update” on levels whose saved lessons changed.
`EnglishLearning.API import-content` forces a full re-import from the command line.
