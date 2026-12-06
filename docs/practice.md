# Phase 3: daily practice, quizzes and smart revision

## Question bank
About 2 500 questions, rebuilt automatically whenever the bundled content changes (keys never change, so history
and revision stay valid; removed questions are deactivated, not deleted).

| Source | What becomes questions |
|---|---|
| Grammar Academy (29 topics) | each MCQ, fill-in-the-blank and sentence correction (`g-<topic>-<id>`) |
| Lessons (49 self-contained) | quiz MCQs and typed practice items (`l-<lesson>-<id>`) |
| Curated dictionary (280 words) | "What does X mean?" and "Which word means …?" with same-part-of-speech distractors (`v-`, `vr-`) |
| `learning-content/questions/*.json` | 510 authored: true/false, match, rearrange, find the mistake, Hindi→English, English→Hindi, conversation Q&A, dictation, writing, speaking |
| `learning-content/reading/passages.json` | 24 original passages (Pre-A1 → C1) with 138 questions |
| Admin import (CSV / Excel) | anything, same columns as the template |

Types: all 11 in spec §14 plus dictation (listening), writing and speaking. Format: `learning-content/README.md`.

## Grading — device first, server authoritative
- The app grades instantly (works offline). Typed answers are matched exactly after normalising case, spacing,
  quotes and final punctuation against the answer and listed alternatives. If a learner's wording is correct but
  different, they can tap “count mine as correct”; that answer is stored as **their rating**.
- Writing, speaking, open conversation answers and English→Hindi translations are **self-checked** against a model
  answer and checklist. They count in the attempt score, are labelled as self-rated, and are **excluded** from
  weak-topic and accuracy analysis. No automatic scores are invented for them (speech recognition is Phase 4).
- When the attempt syncs (`quiz.submit`), the server re-grades every answer from its own copy of the question,
  records one `QuizResponses` row per answer, awards XP and updates revision. `frontend/src/features/learn/answers.ts`
  and `backend/.../Practice/Grading.cs` must stay identical; both test suites run
  `learning-content/tools/grading-vectors.json`.

## Daily Practice Center
One plan per learner per day (their time zone), stored on the server so every device shows the same set:
10 vocabulary · 10 grammar · 10 fill-in · 10 corrections · 5 Hindi→English · 5 English→Hindi · 5 conversation ·
1 reading passage · 1 listening exercise (5 dictations) · 1 writing task · 1 speaking task.
Difficulty: Easy = a level below the learner's level, Medium = their level, Hard = a level above (widening
automatically if a level has too few questions). Questions answered in the last 14 days are avoided when possible.
Changing difficulty rebuilds only unfinished sections. A section is complete when its attempt (quiz key
`daily/<date>/<section>`) exists — offline completions show immediately and sync later.

## Quiz & Examination Center
Daily quiz (10, same for the day), random 10, topic practice (unlimited — the next set excludes what was already
seen), level test (20 questions, 15 min), weekly examination (30 questions, 30 min, about 40% from the learner's weak
topics), practise my mistakes, and custom (types, level, topic, 5–50 questions, optional timer). Instant mode shows
the answer and explanation after each question; timed tests show results at the end and auto-submit at zero.
Score history opens a full review of any attempt. Analysis: accuracy by topic (weakest first), by question type and
week by week, over the last 90 days.

## Smart Revision Engine
SM-2 spaced repetition (`Sm2.Review`, quality 0–5; below 3 = back tomorrow, ease never below 1.3):
- a wrong auto-graded answer schedules that question for tomorrow; later correct answers push it further out;
- every word saved to the vocabulary notebook is scheduled (from the next day) and reviewed as a flashcard
  (Again / Hard / Good / Easy = quality 1 / 3 / 4 / 5); deleting the word removes it.
Revision page: due questions and words, the next 14 days, weak topics, and recommendations — grammar topics to
revise, difficult vocabulary, sentence-correction practice, and listening / speaking / writing practice when they
have been neglected or are weak.

## Admin
Admin → Questions: browse/filter the bank with per-question accuracy, hide/show questions, import CSV or Excel
(.xlsx; the first sheet is read with a small built-in reader, external entities refused), download the template
(one example of every type) and export. Imports are all-or-nothing and cannot overwrite built-in keys.
CSV conventions: `options`, `accept`, `segments`, `checklist` use `|`; `pairs` are `left=right|left=right`;
MCQ `answer` is a letter (A–E), a 1-based number or the option text; `mistake` is 1-based.
