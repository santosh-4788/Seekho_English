# Fluency check, challenges, gamification and reports (Phase 7)

## English Fluency Assessment (§17) — `/assessment`
* **Parts:** 8 grammar and 8 vocabulary questions, one reading passage with its questions, one listening exercise
  (auto-marked questions only), one writing task and one speaking task, all at the level the learner chooses.
* **Scoring:**
  * Grammar, vocabulary, reading and listening: percentage correct.
  * Writing: `(100 − 8 × grammar issues per 100 words) × length factor`, where the length factor compares the word
    count with the task's target.
  * Speaking: the same formula on the recognised text, **only if the answer was spoken**. A typed answer gets "not
    assessed — the answer was typed". Words per minute are reported when the duration is known.
  * Overall = the average of the scored skills.
  * Estimated level = the chosen level +1 (≥ 85%), the same (≥ 65%), −1 (≥ 45%), otherwise −2.
* **Result:** separate scores with how each was measured, strong areas (≥ 75%), weak areas (< 60%), improvement
  suggestions (per weak skill and missed grammar topic), the next three unfinished curriculum lessons at the estimated
  level, comparison with the previous check, and a fixed disclaimer that this is an estimate and not an official CEFR
  result or certificate.
* 20 XP at most once a week. Results are stored in `AssessmentResults` (type `fluency`).

## Challenge programmes (§16) — `/challenges`
| Programme | Plan |
|---|---|
| 7-day kick-start | vocabulary, grammar, sentence formation, reading, listening + pronunciation, speaking, final assessment |
| 15-day booster | 2 vocabulary, 3 grammar (present/past/future), 2 sentence, 2 reading, 2 listening, 2 speaking, role-play, assessment |
| 30-day challenge | follows the spec's order: 5 days basic vocabulary → grammar → 4 sentence formation → 4 reading → 4 listening → 4 speaking → 3 real-life conversations → final assessment |
| 90-day journey | curriculum lessons in order, a weekly review every 7th day, practice days when lessons run out, final assessment |

* Day 1 unlocks when the learner starts; one more day unlocks each calendar day (in the learner's time zone).
* A task is done when matching activity exists on or after the day's unlock date, for example a completed lesson,
  daily-practice section, game, conversation with 3+ replies, or saved words. Nothing is ticked by hand.
* Each finished day gives 10 XP once. Finishing every day awards the `program-N` badge and a certificate.
* Leaving marks the enrolment as abandoned (it can be started again from day 1); XP already earned stays. Starting a programme that is already running returns 409.

## Gamification (§27)
* **XP, streaks, stars, badges, daily missions:** from earlier phases.
* **Weekly challenges:** 3 chosen per ISO week from 7 (XP, daily sections, games, speaking, lessons, words, active days).
  **Monthly challenges:** 2 from 5. Progress comes from the period's activity.
* **Personal milestones:** 21 thresholds (XP, streak, words, lessons, quizzes, games, speaking…).
* **Certificates:** one for completing every lesson of a level, one for each completed programme. Printable, with a
  10-character code and the wording "Certificate of completion … not an official CEFR qualification".
* **Optional leaderboard:** off by default. A learner joins from Challenges, appears with display name and XP for the
  week or month only, and can leave at any time. Child accounts can't join (403) and never appear.

## Dashboard and reports (§26)
The dashboard adds speaking sessions, reading and writing progress, grammar accuracy, badges earned and three recommended
lessons (the next unfinished lessons from the learner's level). The **weekly / monthly report** shows XP and accuracy
compared with the previous period, active days, minutes, lessons, quizzes, accuracy by skill, words saved, speaking,
writing, reading, listening, games, daily-practice days and new badges. Every number comes from the learner's own rows.

**Admin → Statistics** lists totals per learner (last active, XP this week and in total, streak, lessons, quizzes,
accuracy, speaking, games, words). It shows no writing text, recordings or word lists.

## PWA / offline (§30)
**Profile → Offline data on this device** shows saved lessons and pages, changes waiting to sync, and storage used, with
"Remove saved lessons" (words, progress and unsynced changes are kept). Online/offline state, the pending count and the
last sync are shown by the sync indicator (Phase 1).

## Tables (migration `Phase7Gamification`, script `database/migrations/007_Phase7Gamification.sql`)
`LearningGoals` (challenge enrolment: user, programme, started, completed, abandoned, rewarded days) and
`UserProfiles.LeaderboardOptIn`.
