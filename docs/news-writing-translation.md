# News, interview academy, translation, reading & writing (Phase 6)

## Daily News & Current Affairs (§22)
* **Source:** free RSS or Atom feeds that the admin adds in **Admin → News**. Seven BBC feeds are suggested
  (India, world, business, technology, science, education, environment). They start **switched off**: the admin should
  read the publisher's terms (headlines and links for personal, non-commercial use) before switching one on.
* **What is stored:** headline, source, published date, link and an excerpt of up to 400 characters, never the article
  itself. The full article is always read on the publisher's site, through the link.
* **Freshness:** a background job (`NewsRefresher`) fetches enabled feeds every `News:RefreshHours` (default 3).
  Items older than 30 days are not shown. Items older than 60 days are deleted. Each item shows its age, and items over
  7 days old are marked "older news", so old headlines never look like breaking news.
* **Learning help:** important words are matched against the dictionary (Hindi meaning, example, save to notebook) and
  a short words quiz is built from the question bank. When the local AI (Ollama) is set up, it writes a simple-English
  version and a Hindi explanation **from the headline and excerpt only**, labelled with the model name and a warning
  that it may contain mistakes.
* **Safety:** feeds are parsed with DTDs prohibited. Links are kept only if they are http(s). Feeds are fetched only from
  public internet addresses, checked after DNS and on every redirect, with responses capped at 5 MB (see `security-review.md` F1).

## Interview & Corporate English Academy (§24)
* **Mock interviews:** 10 job roles from `learning-content/practice/interview.json` become speaking scenarios
  (`mock-interview-<role>`). The tutor plays the interviewer; answers can be spoken or typed; there is an evaluation at the end.
  Open them from **Speaking → Mock interview** or **Interview & work**.
* **Professional writing:** email, office-communication, report and professional tasks in the Writing Academy.
* **Interview Q&A practice** (model answers by role) from the Practice module.

## Hindi ↔ English translation (§25)
`POST /api/translate`, up to 500 characters, direction auto / hi-en / en-hi.
1. **Exact and similar matches** from every Hindi/English pair in the bundled content (lessons, grammar, phrases,
   replies, stories, translation questions). Similar means at least 45% word overlap.
2. **Word meanings** from the dictionary for each word.
3. **Tense and sentence structure** (Hindi verb endings → English tense, and the reverse).
4. **Full free-text translation only from the local AI.** Without Ollama the tool says that full translation needs the
   AI service. It never invents a translation.

## Reading & Writing Academy (§18)
* **Reading:** every graded passage in the question bank, listed by level. Each opens as a comprehension quiz, and the
  result is saved like any quiz.
* **Writing:** 40 tasks (`learning-content/questions/writing-academy.json`): sentences, paragraphs, essays, stories,
  formal and informal letters, emails, office writing, reports and professional writing. Each piece gets a word count
  and a grammar check (LanguageTool if installed, otherwise the built-in rules) with corrections. It is saved to the
  learner's private history, where it can be deleted. Limit: 30 checks a minute per user.

## Tables (migration `Phase6NewsWriting`, script `database/migrations/006_Phase6NewsWriting.sql`)
`NewsFeeds` (url, source, category, enabled, note, last fetch/error) · `NewsArticles` (feed, title, link, snippet,
published, vocabulary JSON, AI simple English / Hindi / model) · `WritingSubmissions` (user, task, category, text,
issues JSON, word count, created).
