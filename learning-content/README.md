# Learning content

Plain JSON files, reviewed like code. The API imports them into the database at start-up (only files whose hash
changed are re-imported) and serves them to the app; admins can also upload extra content packs in the same format.
Run `node learning-content/tools/validate.mjs` after any edit — CI runs the same checks.

General rules for every file
- UTF-8, no comments. Hindi in Devanagari, natural everyday Hindi (not literal word-for-word), Hinglish words such as
  "ऑफ़िस", "मोबाइल" are fine when that is what people say.
- Slugs / ids: lowercase `a-z 0-9 -` only, unique within their file (slugs unique across the whole folder).
- Indian context in examples (names, places, rupees, festivals) is welcome; never real private people.
- Original writing only — do not copy text from books or websites.
- Levels are CEFR labels used as a guide (`PreA1, A1, A2, B1, B2, C1, C2`); the app never claims official CEFR certification.

## grammar/<slug>.json — one Grammar Academy topic

```jsonc
{
  "slug": "nouns", "title": "Nouns", "hindiTitle": "संज्ञा (Noun)",
  "category": "parts-of-speech",          // parts-of-speech | tenses | verbs | sentences | transformation | usage
  "level": "A1", "order": 1,              // order = position in the Academy list (1..n)
  "summary": "One line in English.",
  "hindiExplanation": "3–6 sentences in Hindi explaining the idea simply, like a good teacher.",
  "definition": "Short, precise English definition.",
  "rules":     [{ "en": "...", "hi": "..." }],                          // ≥ 3
  "formulas":  [{ "formula": "Subject + V1(s/es) + Object", "example": "She reads books." }], // ≥ 1 (use a pattern, even for non-verb topics)
  "examples": {
    "basic":        [{ "en": "...", "hi": "..." }],                    // ≥ 3 each
    "intermediate": [{ "en": "...", "hi": "..." }],
    "advanced":     [{ "en": "...", "hi": "..." }]
  },
  "correctIncorrect": [{ "incorrect": "...", "correct": "...", "why": "...", "whyHindi": "..." }], // ≥ 4
  "dailyUse": [{ "en": "...", "hi": "..." }],                          // ≥ 4
  "exercises": {
    "mcq":        [{ "id": "m1", "question": "...", "options": ["..",".."], "answer": 0, "explanation": "...", "explanationHindi": "..." }], // ≥ 5, 3–4 options, answer = index
    "fillBlank":  [{ "id": "f1", "sentence": "She ___ to school every day.", "answer": "goes", "accept": ["goes"], "hint": "verb", "explanation": "..." }],    // ≥ 4, exactly one ___
    "correction": [{ "id": "c1", "incorrect": "...", "correct": "...", "accept": [], "explanation": "..." }]                   // ≥ 3
  }
}
```
`accept` lists other answers that are also right (the app compares case-insensitively, ignoring final punctuation).

## curriculum/curriculum.json — levels → courses → lesson order

Levels (Absolute Beginner … Expert) map to CEFR; each course lists lesson slugs in order. Every slug must have a file.

## curriculum/lessons/<slug>.json — one lesson

Grammar lessons reuse a Grammar Academy topic (its explanation, practice and quiz):
```json
{ "slug": "beginner-nouns", "kind": "grammar", "grammarTopic": "nouns", "title": "Nouns", "hindiTitle": "संज्ञा",
  "minutes": 15, "intro": { "en": "...", "hi": "..." } }
```

All other lessons are complete in themselves:
```jsonc
{
  "slug": "colours", "kind": "lesson", "title": "Colours", "hindiTitle": "रंग", "minutes": 10,
  "intro": { "en": "...", "hi": "..." },
  "sections": [                                              // ≥ 2
    { "heading": "...", "en": "explanation", "hi": "हिंदी व्याख्या",
      "rules":    [{ "en": "...", "hi": "..." }],             // optional
      "examples": [{ "en": "...", "hi": "...", "note": "optional" }], // optional
      "table":    { "columns": ["..", ".."], "rows": [["..", ".."]] },  // optional
      "words":    [{ "en": "red", "hi": "लाल", "emoji": "🔴", "example": "My bag is red." }] } // optional
  ],
  "practice": [                                              // ≥ 4 — learner types, then checks
    { "id": "p1", "type": "translate", "prompt": "मेरी कार नीली है।", "answer": "My car is blue.", "accept": [], "explanation": "..." }
  ],                                                         // type: translate | answer | fill | rewrite
  "quiz": [ { "id": "q1", "question": "...", "options": ["..",".."], "answer": 1, "explanation": "...", "explanationHindi": "..." } ] // ≥ 5
}
```
Each section needs at least one of rules / examples / table / words.

## dictionary/core-*.json — curated dictionary entries

```jsonc
{ "source": "seekho-core", "entries": [ {
  "word": "happy", "pos": "adjective",                // noun verb adjective adverb pronoun preposition conjunction interjection determiner phrase
  "ipa": "/ˈhæp.i/", "respelling": "HAP-ee",           // respelling: simple capitalised-stress spelling
  "hindi": "खुश", "hindiAlt": ["प्रसन्न", "सुखी"],
  "definition": "feeling or showing pleasure",
  "hindiExplanation": "जब मन अच्छा हो और आप संतुष्ट हों, तब आप happy होते हैं।",
  "level": "A1",
  "examples": [{ "en": "I am happy today.", "hi": "मैं आज खुश हूँ।" }],      // ≥ 2
  "synonyms": ["glad", "cheerful"], "antonyms": ["sad", "unhappy"], "related": ["happiness", "happily"],
  "forms": [{ "label": "comparative", "form": "happier" }],
  "idioms": [{ "en": "happy-go-lucky", "meaning": "relaxed and cheerful", "hi": "बेफ़िक्र" }],
  "phrases": [{ "en": "happy birthday", "hi": "जन्मदिन मुबारक" }],
  "formal": "content, pleased", "informal": "over the moon"   // optional notes on register
} ] }
```
`word` is unique across all core files (same spelling with a different part of speech: add `"sense": 2`).

Large open datasets (FreeDict English–Hindi, GPL) are not stored here; see `database/scripts/get-freedict.*` and
the dictionary section of `docs/content.md`.

## questions/<set>.json — Phase 3 question bank

Lesson quizzes/practice and Grammar Academy exercises are added to the bank automatically. These files add the
other question types. `key` is unique across all question files and never reused (progress and revision use it).

```jsonc
{ "set": "tf-match-1", "questions": [
  // common fields: key (slug), type, topic, level (PreA1..C2), difficulty (easy|medium|hard), prompt,
  //                promptHindi (optional), explanation, explanationHindi (optional)
  { "key": "tf-0001", "type": "trueFalse", "topic": "grammar/nouns", "level": "A1", "difficulty": "easy",
    "prompt": "'Delhi' is a proper noun.", "answer": "true", "explanation": "..." },
  { "key": "mcq-0001", "type": "mcq", "options": ["..", "..", ".."], "answer": 1, ... },             // answer = option index
  { "key": "fb-0001", "type": "fillBlank", "prompt": "She ___ to school every day. (go)", "answer": "goes", "accept": [] },
  { "key": "mt-0001", "type": "match", "prompt": "Match each word with its opposite.",
    "pairs": [["hot", "cold"], ["big", "small"], ["early", "late"]] },                               // 3–6 pairs, all items unique
  { "key": "ra-0001", "type": "rearrange", "prompt": "Put the words in the right order.",
    "answer": "She is reading a book.", "accept": [] },                                              // words are shuffled from the answer
  { "key": "co-0001", "type": "correction", "prompt": "He go to office daily.", "answer": "He goes to the office daily.", "accept": [] },
  { "key": "fm-0001", "type": "findMistake", "prompt": "Find the mistake.",
    "segments": ["She", "don't", "like", "coffee."], "mistake": 1, "answer": "doesn't" },             // answer = the corrected segment
  { "key": "he-0001", "type": "translateHiEn", "prompt": "मैं रोज़ सुबह चाय पीता हूँ।", "answer": "I drink tea every morning.", "accept": [] },
  { "key": "eh-0001", "type": "translateEnHi", "prompt": "Where is the station?", "answer": "स्टेशन कहाँ है?" },            // self-checked
  { "key": "qa-0001", "type": "questionAnswer", "topic": "conversation", "prompt": "What do you usually do on Sundays?",
    "answer": "A model answer…", "checklist": ["Use the present simple", "Give two or three details"] },                 // self-checked
  { "key": "di-0001", "type": "dictation", "topic": "listening", "prompt": "Listen and type the sentence.",
    "answer": "The train leaves at six.", "accept": ["The train leaves at 6."] },                      // the app speaks "answer"
  { "key": "wr-0001", "type": "writing", "topic": "writing", "prompt": "Write a message to your manager asking for leave tomorrow (50–80 words).",
    "answer": "A model answer…", "checklist": ["Greeting", "Reason", "Polite closing"], "minWords": 50 },               // self-checked
  { "key": "sp-0001", "type": "speaking", "topic": "speaking", "prompt": "Talk for one minute about your favourite festival.",
    "answer": "A model answer…", "checklist": ["…"] }                                                // self-checked
] }
```
`topic` is `grammar/<grammar-slug>` (must exist) or one of `vocabulary, sentence-formation, translation,
conversation, reading, listening, writing, speaking`. Typed answers (fillBlank, rearrange, correction,
translateHiEn, dictation) are matched exactly after normalising case, spaces, curly quotes and final punctuation,
so list every genuinely correct alternative (contractions, numbers as words/digits) in `accept`.

## reading/passages.json — reading comprehension

```jsonc
{ "passages": [ { "slug": "the-new-job", "title": "…", "level": "A2", "text": "original passage, paragraphs separated by \n\n",
  "hindiSummary": "…", "questions": [ /* mcq / trueFalse / questionAnswer items as above, topic "reading" */ ] } ] }
```

## speaking/scenarios.json — Phase 4 tutor topics and role-plays

```jsonc
{ "scenarios": [ {
  "slug": "hr-interview", "kind": "roleplay",            // tutor (conversation practice on a topic) | roleplay (the AI plays the other person)
  "category": "interview",                               // daily-life office shopping travel restaurant interview meetings telephone school professional general free
  "title": "HR interview", "hindiTitle": "एचआर इंटरव्यू", "level": "B1", "audience": "adults",   // all | adults | kids
  "description": "…", "hindiDescription": "…",
  "aiRole": "You are Neha, an HR manager at a mid-sized IT company in Pune, interviewing the learner for…",  // instructions for the AI (English)
  "learnerRole": "You are a candidate for a junior accountant job.",   // shown to the learner
  "goal": "Answer the interviewer's questions clearly and politely.",
  "opening": "Good morning! Please have a seat. Shall we begin?",      // the AI's / tutor's first line
  "followUps": ["Tell me about yourself.", "…"],                        // ≥ 8 — used in order by the basic (non-AI) tutor
  "usefulPhrases": [{ "en": "…", "hi": "…" }],                          // ≥ 5
  "vocabulary": [{ "word": "…", "hi": "…" }],                           // ≥ 5
  "evaluationFocus": ["Uses past tense for experience", "…"]           // ≥ 2
} ] }
```

## speaking/pronunciation.json — pronunciation trainer sets

```jsonc
{ "sets": [ { "slug": "v-and-w", "title": "V and W", "hindiTitle": "V और W की आवाज़", "level": "A1",
  "focus": "v vs w", "tip": "For V, touch your top teeth to your lower lip…", "tipHindi": "…",
  "items": [ { "text": "very well", "ipa": "/ˈveri wel/", "hint": "optional", "hindiHint": "optional" } ] } ] }   // ≥ 8 items; words or sentences
```

## listening/exercises.json — Listening Academy

```jsonc
{ "exercises": [ { "slug": "at-the-station", "title": "…", "category": "announcement",   // basic | conversation | story | announcement | professional
  "level": "A2", "hindiSummary": "…",
  "lines": [ { "speaker": "Announcer", "text": "…" } ],   // ≥ 3 lines; one speaker name per voice
  "questions": [ /* mcq / trueFalse / questionAnswer, as in the question bank; keys lx-<nn>-<n> */ ] } ] }
```
The app reads the lines aloud (on-device or Piper voice). The transcript is shown only after the questions are answered.

## kids/kids.json — Phase 5 Kids Learning Zone

```jsonc
{
  "mascot": { "name": "Mitthu", "hindiName": "मिट्ठू", "kind": "parrot",
    "greetings": [{ "en": "Hello, friend! Let's learn!", "hi": "नमस्ते दोस्त! चलो सीखें!" }],      // ≥ 5
    "praise":    [{ "en": "Super!", "hi": "शाबाश!" }],                                          // ≥ 8 (said after a right answer)
    "encourage": [{ "en": "Try again!", "hi": "फिर से कोशिश करो!" }] },                         // ≥ 5 (after a wrong answer)
  "themes": [ { "slug": "animals", "title": "Animals", "hindiTitle": "जानवर", "emoji": "🐘", "ages": "4-12",   // 4-7 | 8-12 | 4-12
      "items": [ { "word": "elephant", "emoji": "🐘", "hindi": "हाथी", "sentence": "The elephant is big." } ] } ],  // ≥ 10 items
  "stories": [ { "slug": "the-thirsty-crow-cousin", "title": "…", "hindiTitle": "…", "ages": "4-7", "emoji": "🐦",
      "pages": [ { "emoji": "🌞🐦", "text": "One hot day, a little bird was thirsty.", "hindi": "…" } ],          // 4–8 pages
      "questions": [ { "question": "Who was thirsty?", "options": ["🐦 the bird", "🐘 the elephant"], "answer": 0 } ] } ],  // ≥ 3
  "stickers": [ { "slug": "star-lion", "emoji": "🦁", "name": "Brave Lion", "stars": 5 } ]       // ≥ 20, unlocked by total stars (ascending)
}
```
Alphabet theme items use the letter as `word` ("A") with an example word in `sentence` ("A is for apple."). Emoji
must be single, standard Unicode emoji that clearly show the word. Stories are original; text for 4–7 uses very
short sentences (≤ 8 words per sentence).
