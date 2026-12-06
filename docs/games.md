# Phase 5: Kids Learning Zone and English learning games

## Games (spec §21) — `/games`
All 20 games are built from content already in the portal (curated dictionary, question bank, kids picture
themes, kids stories), so they have plenty of variety without separate game content.

| # | Game | Engine | Content | Level changes |
|---|---|---|---|---|
| 1 | Word Guessing | letter guessing, 6 misses | dictionary words + Hindi clue | word length, CEFR band |
| 2 | Picture Matching | tap picture → word | kids picture themes | number of pairs |
| 3 | Word Scramble | letter tiles | dictionary | word length, band |
| 4 | Sentence Formation | word tiles + extra tiles | Hindi→English questions | band |
| 5 | Spelling Challenge | hear (voice) → type | dictionary | word length, band |
| 6 | Grammar Battle | timed MCQ, 3 lives | grammar MCQ / true-false | band, time per question |
| 7 | Vocabulary Challenge | timed MCQ | dictionary meaning questions | band |
| 8 | Fill in the Blanks Race | typed, overall timer | fill-in questions | band, total time |
| 9 | Memory Cards | flip pairs word ↔ Hindi | dictionary | 4–10 pairs |
| 10 | Synonym & Antonym | MCQ | dictionary synonyms/antonyms | band |
| 11 | Word Search | letter grid | picture-theme words | grid 7–11, diagonals from level 3 |
| 12 | Daily English Challenge | mixed question types | question bank, same set for everyone each day | band |
| 13 | Listening Guess | hear → choose | dictation sentences | band |
| 14 | Complete the Sentence | MCQ from fill-in answers | fill-in questions | band |
| 15 | Cartoon Story Quiz | picture story + questions, Mitthu narrates | kids stories | ages 4–7 / 8–12 |
| 16 | Correct the Sentence | tap the wrong word | find-the-mistake questions | band |
| 17 | Missing Word | MCQ, word blanked in an example | dictionary examples | band |
| 18 | Sentence Rearrangement | word tiles | rearrange questions | band |
| 19 | Vocabulary Speed Test | 60-second MCQ sprint | dictionary meaning questions | band |
| 20 | Grammar Treasure Hunt | map with 6 stops, MCQ at each | grammar questions | band |

**Levels:** 1–5 map to CEFR bands (Pre-A1/A1 … B2–C2). A level unlocks with ≥ 2 stars on the previous one.
**Points / stars:** points per game (speed and accuracy); stars are computed by the server from correct/total
(★ 40 %, ★★ 70 %, ★★★ 90 %). **XP:** 2 + stars per round, at most 40 game XP a day. **Achievements:** 17 badges
(first game, 10/50 games, perfect rounds, explorer, all 20, level 5, speedster, treasure hunter, daily streaks,
kids stars, stories, all picture themes), awarded by the server. **Progress history:** best score/stars per level,
recent games. Rounds work offline once a level has been played; scores sync through `game.score`.

## Kids Learning Zone (spec §20) — `/kids` (home screen for child accounts)
- **Cartoon tutor:** Mitthu the parrot (original SVG artwork) greets, reads aloud, cheers and encourages, in
  English and Hindi.
- **Animated lessons:** 9 picture themes — alphabet, animals, fruits, vegetables, colours, numbers, family, body
  parts, basic words (167 pictures) — big animated cards; tap to hear the word and a sentence.
- **Picture quizzes** (hear a word, tap the picture; ages 4–7 get 3 pictures and audio-only prompts), **matching**,
  **drag and drop** (pointer drag, or tap word → tap picture), **stories** (10 original picture stories read aloud
  page by page, with picture questions), **audio pronunciation** everywhere.
- **Stars, rewards, daily missions:** every activity earns stars; 30 stickers unlock as stars grow; three missions
  a day (e.g. "Play a picture quiz", "Listen to a story", "Earn 5 stars") with progress.
- **Separate interface:** child accounts land on the Kids Zone and get a simple menu (Kids Zone, Games, Stickers,
  Speaking, My progress, Profile). Ages 8–12 also see the main games.
- **Parent dashboard and reports:** parents see, per linked child, stars per day, minutes of games and quizzes,
  days with all missions done, games played with best stars, themes learned, stories finished, badges and
  recent activity — plus the existing learning dashboard.
- **Privacy:** no chat, no free-text sharing, no public leaderboards; display names only; browser cloud speech
  recognition is never offered to children (Phase 4); kids-only speaking scenarios.

## Admin
Admin → Content → **Games**: switch any game or kids activity off (scores are kept).

## Multiplayer
Prepared as a design only (`docs/multiplayer.md`), not enabled.
