# Practice features added with the learning journey (GitHub version)

All free, all on the device (IndexedDB), all computed from the learner's own activity — nothing is invented.
Code: `frontend/src/local/extras.ts` (in-browser server), pages in `frontend/src/pages/extras/`.
Content: `learning-content/extras/` (format in its README).

| Feature | Where | Notes |
|---|---|---|
| My mistakes | `/mistakes` | Gathered from quizzes / daily practice, journey tests and practice, games, writing, diary, thinking mode, picture description and the conversation tutor's corrections. Shows your answer, the right answer and why; repeated / corrected; "Practise my mistakes" marks them corrected. |
| English diary | `/diary` | One entry per day, grammar suggestions, weekly report. Private: no admin or parent route can read it. |
| Daily writing challenge | `/writing-challenge` | 40 prompts (sentence, paragraph, story, email, message) chosen by level; saved in the existing writing history; suggestions go to My mistakes. |
| Today's 5 words | `/words-today` | Five dictionary words a day with Hindi, definition, examples, synonyms, antonyms, pronunciation; save to vocabulary. |
| Interactive stories | `/stories` | 9 stories (3 per level; moral, adventure, daily life), choices with several endings, new words, questions. |
| Speaking lab | `/skills-lab` | Shadow speaking (listen / slow / say it, word comparison, attempt history), English Thinking Mode (36 situations, model answers, natural expressions), Picture Description (20 scenes, useful-word coverage, grammar, model description). |
| Practice Arena | `/games` | 9 new games: Describe the Picture, Word Association, Antonym Challenge, Grammar Detective, Story Completion, Sentence Transformation, English Riddles, Translation Challenge, Conversation Completion (3 levels, hints, explanations; wrong answers saved as mistakes). |
| Learning coach | `/coach` | Today's plan from real data: next journey session, revision due, daily practice, open mistakes, weak topics, skills not practised lately. |
| Scorecard | `/scorecard` | Six skills, last 30 days vs the 30 before, week / month XP and accuracy. Overall level from the fluency or placement check; skill levels only from the latest fluency check. |
| Calendar + reminder | `/calendar` | Studied / missed days, sessions passed, revision due, streak. The reminder works only while the app is open (no paid push service). |
| Family competition | `/family` | Weekly / monthly boards (XP, journey sessions, grammar, vocabulary, listening, quizzes, streak) for people who opted in; children are never listed. |
| Parent controls | `/children` | Set a linked child's daily goal; see the child's journey progress and test scores (diary and mistakes stay private). |
| Conversation partner | `/speak` | Beginner / Intermediate / Advanced filter on the existing tutor, role-play and interview scenarios. |
| Vocabulary revision | `/revision` | Saved words come back 1, 3, 7 and 15 days apart, then grow with SM-2; "hard" halves the gap, wrong brings it back tomorrow. |

Browser database version 3 adds three tables (`mistakes`, `diary`, `extrasLog`); nothing existing is changed.
The server version (`backend/`) has the learning journey and the new games in its catalogue; the features above are
built for the GitHub version, which is the one in use.
