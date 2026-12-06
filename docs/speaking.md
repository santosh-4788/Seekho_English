# Phase 4: speaking tutor, role-plays, pronunciation and listening

## What learners get
- **Speaking → Conversation**: 12 tutor topics. The tutor corrects each reply (corrected sentence, explanation,
  Hindi explanation), suggests natural alternatives and useful words, and keeps the conversation going with
  follow-up questions. Conversations are saved privately and can be deleted (one or all).
- **Speaking → Role-play**: 12 real-life situations; the tutor plays the other person (HR manager, waiter, airline
  agent…). "End and get feedback" produces an assessment.
- **Pronunciation**: 14 sets (V/W, TH, Z/J, S/SH, ship/sheep, silent letters, -ed and -s endings, word stress,
  commonly mispronounced words, consonant clusters, minimal pairs, tongue twisters, office/interview sentences).
- **Listening**: 30 exercises in five categories with comprehension questions; transcript after answering.
- Writing tasks and open answers anywhere in quizzes get a **Check my grammar** button.

## Two tutor engines — always labelled
| | AI tutor (Ollama installed) | Basic tutor (default) |
|---|---|---|
| Conversation | Free, follows what the learner says; role-play in character | Asks the scenario's 8–12 prepared questions in order |
| Corrections | Model's correction + English and Hindi explanation, informed by the grammar checker's findings | Grammar checker's corrections; Hindi from the built-in rules |
| Alternatives / vocabulary | From the model | Scenario phrases and words the learner hasn't used yet |
| End-of-session | Measured metrics + the model's 1–5 estimate (labelled as the model's opinion) | Measured metrics only |
If the AI fails on a turn, the basic tutor answers that turn and the learner sees a note.

## Measured, not invented
End-of-session metrics come straight from the transcript: replies, words, average words per reply, vocabulary
variety (distinct words ÷ words), grammar issues (per 100 words), filler words, and speaking speed (words per minute,
only for spoken replies, from the recording length). Pronunciation shows **which words were heard** (correct /
missing / extra) and word accuracy — not a sound-level score. With Vosk, words the recogniser was unsure about
(confidence < 0.6) are listed; other recognisers provide no such data, so none is shown.

## Speech input and privacy
- **Speak (private)** — 16 kHz WAV recorded in the browser, sent only to this portal's server, recognised by Vosk in
  memory, discarded. Learners see the text and can fix it before sending.
- **Speak (browser)** — the browser's recogniser; may send audio to Google/Microsoft/Apple. Off until an adult opts in
  (saved per device); never offered to child accounts; admins can disable it (`Speech:AllowBrowserRecognition`).
- **Type** — always available.
Child accounts only see scenarios marked for children and the AI receives extra child-safety instructions.

## Built-in grammar checker
`backend/EnglishLearning.Application/Speaking/BasicGrammar.cs`: ~20 conservative rules for frequent Indian-English
mistakes (am/is/are + base verb, he don't, he go, did + past, I am agree, discuss about, return back, cousin brother,
more better, one of my friend, since two years, informations, a/an, explain me, married with, Myself Rahul, good name,
out of station, I am having a car), each with an English and Hindi explanation. Tests check both that they fire and
that correct sentences are left alone. LanguageTool, when installed, replaces it (its findings get the Hindi
explanation of a matching built-in rule).

## Content
`learning-content/speaking/scenarios.json`, `speaking/pronunciation.json`, `listening/exercises.json` — formats in
`learning-content/README.md`, validated by `tools/validate.mjs`.
