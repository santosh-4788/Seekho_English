# My Learning Journey — content format

The journey is **Level → Chapter → Session**. A learner starts at Session 1 and each session unlocks the next
once its lesson is read, its practice is done and its test is passed (default pass mark 80 %, set by the admin).

* `outline.json` — the whole roadmap (all 8 levels, every session title). A session listed here whose content
  is not written yet shows as "Coming soon" and can never be opened.
* `level-<n>.json` — full content for one level. Sessions here replace the outline entry with the same `id`.

Sessions are numbered across the whole journey (1, 2, 3 …), like the roadmap. `id` is `s<number>` with three digits
(`s001`, `s010`, `s041`). Never reuse or renumber an id once published — learners' progress is stored by id.

## Level file

```jsonc
{
  "level": 1,
  "slug": "english-fundamentals",
  "title": "English Fundamentals", "hindiTitle": "अंग्रेज़ी की नींव",
  "cefr": "PreA1",
  "description": "…", "hindiDescription": "…",
  "chapters": [
    { "id": "l1-c1", "title": "…", "hindiTitle": "…", "sessions": [ /* Session objects, in order */ ] }
  ]
}
```

## Session (the 15-step teaching format)

```jsonc
{
  "id": "s021", "number": 21, "kind": "session",          // "assessment" for a level test (only test + summary needed)
  "title": "Is, Am, Are", "hindiTitle": "is, am, are का प्रयोग", "minutes": 20,
  "objective":   { "en": "…", "hi": "…" },                 // 1. learning objective
  "explanation": { "en": "…", "hi": "…" },                 // 2. simple explanation (several short paragraphs, \n\n between)
  "rules":   [ { "en": "…", "hi": "…" } ],                 // 3. important rules
  "formula": [ { "en": "Subject + am/is/are + …", "hi": "…" } ],   // 4. formula / sentence structure (may be [])
  "sections": [ LessonSection ],                           // optional extra teaching blocks: tables, word cards (same shape as lesson sections)
  "examples": [ { "en": "…", "hi": "…", "note": "…" } ],   // 5–6. 10–15 practical examples with Hindi meaning
  "mistakes": [ { "wrong": "…", "right": "…", "en": "why", "hi": "क्यों" } ],   // 7. common mistakes
  "fill":      [ { "id": "f1", "sentence": "I ___ a student.", "answer": "am", "accept": [], "hint": "…", "explanation": "…" } ],  // 8.
  "mcq":       [ Mcq ],                                    // 9. practice multiple choice (id, question, options, answer index, explanation, explanationHindi)
  "build":     [ { "id": "b1", "words": ["am", "I", "student", "a"], "answer": "I am a student.", "accept": [], "explanation": "…" } ],  // 10. put the words in order
  "translate": [ { "id": "t1", "hi": "मैं एक छात्र हूँ।", "answer": "I am a student.", "accept": ["I'm a student."], "explanation": "…" } ],  // 11.
  "speak":     [ { "en": "…", "hi": "…" } ],               // 12. sentences to listen to and say aloud
  "test":      [ Mcq ],                                    // 13–14. session test, 8–12 questions, every one with explanation (+ Hindi)
  "summary":   [ { "en": "…", "hi": "…" } ],               // 15. what you learned (3–6 points)
  "related": { "lessons": ["alphabet"], "grammar": ["verbs"] }   // optional links to existing lessons / grammar topics
}
```

Rules for authors

* Short, simple, one concept per session; Hindi in Devanagari, natural and correct.
* `fill.sentence` contains exactly one `___`. `accept` lists other correct answers (matching ignores case and final punctuation).
* `build.words` are the answer's words in a shuffled order, punctuation attached to the word as it appears in the answer.
* Test questions must be answerable from the session itself, with exactly one correct option.
* Original content only.
