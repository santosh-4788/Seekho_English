# Extra practice content (Phase 5–6 features)

All files are JSON, UTF-8, original content. Hindi in Devanagari. `level` is one of `beginner`, `intermediate`, `advanced`.

## thinking.json — English Thinking Mode
```jsonc
{ "situations": [ {
  "id": "th-01", "level": "beginner", "theme": "morning",            // theme: morning, home, food, school, work, travel, shopping, feelings, opinions, plans, weekend, weather
  "situation": { "en": "You have just woken up. Describe your morning.", "hi": "आप अभी उठे हैं। अपनी सुबह के बारे में बताइए।" },
  "prompt": "What do you do first in the morning?",                 // the question the learner answers in English
  "starters": ["First, I …", "Then I …"],                           // 2–4 sentence starters
  "model": ["First, I brush my teeth.", "Then I drink a cup of tea."], // 3–5 model answer sentences
  "expressions": [ { "avoid": "I am having tea daily.", "natural": "I have tea every day.", "hi": "मैं रोज़ चाय पीता हूँ।" } ]  // 2–3 translation habits → natural English
} ] }
```

## pictures.json — Picture Description
```jsonc
{ "pictures": [ {
  "id": "pic-01", "level": "beginner", "title": "A park in the evening", "hindiTitle": "शाम को पार्क",
  "scene": ["🌳 🌳 🏃‍♂️ 🌳", "👧 ⚽ 🐕 👦", "👵 🪑 🌇"],             // 2–4 rows of emoji forming the picture
  "vocabulary": [ { "en": "bench", "hi": "बेंच" } ],               // 6–10 useful words
  "keywords": ["park", "playing", "running", "dog", "bench"],       // 5–8 words a good description should use (lower case)
  "questions": ["Where are the people?", "What is the dog doing?"],  // 2–4 guiding questions
  "model": { "en": "This is a park in the evening. Two children are playing football…", "hi": "…" }  // 3–6 sentences
} ] }
```

## stories.json — Story-Based Learning (interactive)
```jsonc
{ "stories": [ {
  "slug": "the-lost-wallet", "level": "beginner", "genre": "moral",   // genre: moral, adventure, daily-life
  "title": "The Lost Wallet", "hindiTitle": "खोया हुआ बटुआ", "emoji": "👛",
  "start": "n1",
  "nodes": {
    "n1": { "text": "Ravi finds a wallet on the bus…", "hi": "…", "choices": [ { "label": "Give it to the conductor", "next": "n2" }, { "label": "Keep it", "next": "n3" } ] },
    "n2": { "text": "…", "hi": "…", "end": true, "moral": { "en": "Honesty…", "hi": "…" } }
  },
  "vocabulary": [ { "word": "conductor", "hi": "कंडक्टर", "meaning": "the person who checks tickets on a bus" } ],  // 6–10
  "questions": [ Mcq ]                                                  // 3–5 comprehension MCQs (id, question, options, answer, explanation, explanationHindi)
} ] }
```
Every story has 6–10 nodes, at least 2 choice points and at least 2 different endings; every `next` must exist; every path ends at a node with `"end": true`.

## writing.json — Daily Writing Challenge
```jsonc
{ "prompts": [ { "id": "w-01", "type": "sentence", "level": "beginner",   // type: sentence, paragraph, story, email, message
  "prompt": "Write 5 sentences about your family.", "hindi": "अपने परिवार के बारे में 5 वाक्य लिखिए।",
  "tips": ["Use has/have", "Start each sentence with a capital letter"], "minWords": 30 } ] }
```

## games-2.json — English Practice Arena (new games)
Each list item is one question; every game list has at least 25 items; `answer` is the index of the correct option; options 3–4, all different.
```jsonc
{
  "describePicture":   [ { "scene": ["👨‍🍳 🍳", "🔥"], "options": ["The man is cooking.", "The man is sleeping.", "The man is driving."], "answer": 0, "explanation": "…", "level": "beginner" } ],
  "wordAssociation":   [ { "word": "doctor", "options": ["hospital", "river", "kite", "sugar"], "answer": 0, "explanation": "A doctor works in a hospital.", "level": "beginner" } ],
  "antonyms":          [ { "word": "ancient", "options": ["modern", "old", "huge", "quiet"], "answer": 0, "hi": "प्राचीन ↔ आधुनिक", "level": "intermediate" } ],
  "grammarDetective":  [ { "sentence": "She don't like coffee.", "options": ["She", "don't", "like", "coffee"], "answer": 1, "correct": "She doesn't like coffee.", "explanation": "…", "level": "beginner" } ],
  "storyCompletion":   [ { "story": "Asha missed the bus, so she …", "options": ["took an auto-rickshaw", "ate the bus", "is sky"], "answer": 0, "explanation": "…", "level": "beginner" } ],
  "transformation":    [ { "instruction": "Make it negative", "sentence": "He plays cricket.", "options": ["He doesn't play cricket.", "He don't play cricket.", "He not plays cricket."], "answer": 0, "explanation": "…", "level": "beginner" } ],
  "riddles":           [ { "riddle": "I have keys but open no locks. What am I?", "options": ["a piano", "a door", "a car"], "answer": 0, "hint": "music", "explanation": "…", "level": "intermediate" } ],
  "translation":       [ { "hi": "मुझे भूख लगी है।", "options": ["I am hungry.", "I have hunger.", "Me hungry."], "answer": 0, "explanation": "…", "level": "beginner" } ],
  "conversation":      [ { "lines": ["A: Thank you so much!", "B: …"], "options": ["You're welcome.", "Yes, thanks.", "I am fine."], "answer": 0, "explanation": "…", "level": "beginner" } ]
}
```
`explanation` is short English; add `"hi"` (Hindi) where it helps. Riddles must be real, fair riddles with one clear answer.
