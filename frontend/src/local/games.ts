/**
 * Games (spec §21) and Kids Zone (§20) for the in-browser server: game catalogue with unlocks/stars, round
 * content, the "game.score" sync op (server-computed stars, 40 game XP a day), achievements, kids content /
 * today / missions / stickers, the parent's learning report for a linked child and the admin game switches.
 * Port of GamesService.cs, GameCatalog.cs and GameControllers.cs.
 *
 * Table row shapes owned here:
 *   gameScores   { id, userId, gameSlug, level, score, maxScore, correct, total, stars, durationSeconds, context, playedAt, localDate }
 *   achievements { id: userId:key, userId, key, earnedAt }
 *   kv           { id: 'games.inactive', slugs: string[] }   (games switched off by an administrator)
 */
import { starsFor } from '../features/games/games'
import type { Achievement, CefrLevel, GameData, GamePicture, GameWord, KidStory, Question } from '../services/types'
import { fail, NO_CONTENT, route, syncHandlers } from './http'
import { t, type Row } from './store'
import {
  activityOf, addDays, audit, clampClientTime, dateOf, isLinkedParent, LEVELS, levelIndex, nowIso, recordActivity, reject, requireAdmin, today, users, xpFor,
} from './core'
import { dictionary, kids, pickQuestions, AUTO_TYPES, orderRandom, rngOf, seedOf, type Pick } from './games-bank'

// ------------------------------------------------------------------ catalogue
export interface GameDef { slug: string; number: number; title: string; hindiTitle: string; description: string; engine: string; audience: string; maxLevel: number; feeds: string; scoreCap: number }
const g = (slug: string, number: number, title: string, hindiTitle: string, description: string, engine: string, audience: string, maxLevel: number, feeds: string, scoreCap: number): GameDef =>
  ({ slug, number, title, hindiTitle, description, engine, audience, maxLevel, feeds, scoreCap })
export const GAMES: GameDef[] = [
  g('word-guessing', 1, 'Word Guessing', 'शब्द पहचानो', 'Guess the word letter by letter from its Hindi meaning.', 'guess', 'all', 5, 'words', 1000),
  g('picture-matching', 2, 'Picture Matching', 'चित्र मिलाओ', 'Match each picture with its word.', 'match', 'all', 5, 'pictures', 1000),
  g('word-scramble', 3, 'Word Scramble', 'उलझे अक्षर', 'Put the jumbled letters in order.', 'scramble', 'all', 5, 'words', 1000),
  g('sentence-formation', 4, 'Sentence Formation', 'वाक्य बनाओ', 'Build the English sentence for the Hindi meaning.', 'tiles', 'all', 5, 'formation', 1000),
  g('spelling-challenge', 5, 'Spelling Challenge', 'वर्तनी चुनौती', 'Listen to the word and spell it.', 'spelling', 'all', 5, 'words', 1000),
  g('grammar-battle', 6, 'Grammar Battle', 'व्याकरण की जंग', 'Answer grammar questions fast — three lives!', 'choice', 'all', 5, 'grammar', 2000),
  g('vocabulary-challenge', 7, 'Vocabulary Challenge', 'शब्दावली चुनौती', 'Pick the right meaning.', 'choice', 'all', 5, 'vocabulary', 1500),
  g('fill-blanks-race', 8, 'Fill in the Blanks Race', 'रिक्त स्थान दौड़', 'Type the missing word before time runs out.', 'typed', 'all', 5, 'fill', 2000),
  g('memory-cards', 9, 'Memory Cards', 'याददाश्त कार्ड', 'Flip the cards and find matching pairs.', 'memory', 'all', 5, 'words', 1500),
  g('synonym-antonym', 10, 'Synonym & Antonym', 'समानार्थी और विलोम', 'Same or opposite? Pick the right word.', 'choice', 'all', 5, 'synant', 1500),
  g('word-search', 11, 'Word Search', 'शब्द खोजो', 'Find the hidden words in the grid.', 'wordsearch', 'all', 5, 'pictures', 1500),
  g('daily-english-challenge', 12, 'Daily English Challenge', 'रोज़ की अंग्रेज़ी चुनौती', 'Ten mixed questions — new every day.', 'choice', 'all', 5, 'daily', 1500),
  g('listening-guess', 13, 'Listening Guess', 'सुनो और पहचानो', 'Listen and choose what you heard.', 'choice', 'all', 5, 'listening', 1500),
  g('complete-the-sentence', 14, 'Complete the Sentence', 'वाक्य पूरा करो', 'Choose the words that complete the sentence.', 'choice', 'all', 5, 'complete', 1500),
  g('cartoon-story-quiz', 15, 'Cartoon Story Quiz', 'कार्टून कहानी क्विज़', 'Read a picture story with Mitthu, then answer.', 'story', 'all', 2, 'stories', 1000),
  g('correct-the-sentence', 16, 'Correct the Sentence', 'वाक्य सुधारो', 'Tap the wrong word in each sentence.', 'mistake', 'all', 5, 'mistake', 1500),
  g('missing-word', 17, 'Missing Word Challenge', 'छूटा हुआ शब्द', 'Which word is missing from the example?', 'choice', 'all', 5, 'missing', 1500),
  g('sentence-rearrangement', 18, 'Sentence Rearrangement', 'वाक्य क्रम', 'Put the words in the right order.', 'tiles', 'all', 5, 'rearrange', 1500),
  g('vocabulary-speed-test', 19, 'Vocabulary Speed Test', 'शब्दावली स्पीड टेस्ट', 'How many meanings can you get in 60 seconds?', 'choice', 'all', 5, 'vocabulary', 3000),
  g('grammar-treasure-hunt', 20, 'Grammar Treasure Hunt', 'व्याकरण खज़ाना खोज', 'Answer at each stop on the map to find the treasure.', 'treasure', 'all', 5, 'grammar', 1500),
  // More word games (built on the device; the 'words' feed only keeps the shared data endpoint working)
  g('idioms', 21, 'Idioms', 'मुहावरे', 'Learn everyday English idioms and what they mean.', 'device', 'all', 3, 'words', 1500),
  g('phrasal-verbs', 22, 'Phrasal Verbs', 'फ़्रेज़ल वर्ब', 'Give up, look after, find out: learn the meaning and use.', 'device', 'all', 3, 'words', 1500),
  g('preposition-pop', 23, 'Preposition Pop', 'सही प्रीपोज़िशन', 'In, on or at? Pick the right preposition.', 'device', 'all', 3, 'words', 1500),
  g('article-check', 24, 'Article Check', 'a, an या the', 'Choose a, an or the.', 'device', 'all', 3, 'words', 1500),
  g('confusing-words', 25, 'Confusing Words', 'उलझन वाले शब्द', 'Their or there? Lose or loose? Choose the right word.', 'device', 'all', 3, 'words', 1500),
  g('word-rescue', 26, 'Word Rescue', 'शब्द बचाओ', 'Guess the word letter by letter before your hearts run out.', 'device', 'all', 3, 'words', 1000),
  g('sentence-sprint', 27, 'Sentence Sprint', 'वाक्य दौड़', 'Type everyday sentences quickly and correctly.', 'device', 'all', 3, 'words', 1000),
  // English Practice Arena (built on the device from learning-content/extras/games-2.json)
  g('describe-the-picture', 28, 'Describe the Picture', 'चित्र का वर्णन', 'Pick the sentence that describes the picture.', 'device', 'all', 3, 'words', 1200),
  g('word-association', 29, 'Word Association', 'शब्दों का संबंध', 'Which word goes with which? Find the link.', 'device', 'all', 3, 'words', 1200),
  g('antonym-challenge', 30, 'Antonym Challenge', 'विलोम शब्द', 'Find the opposite word.', 'device', 'all', 3, 'words', 1200),
  g('grammar-detective', 31, 'Grammar Detective', 'व्याकरण जासूस', 'Spot the mistake in each sentence.', 'device', 'all', 3, 'words', 1200),
  g('story-completion', 32, 'Story Completion', 'कहानी पूरी करो', 'Choose the ending that makes sense.', 'device', 'all', 3, 'words', 1200),
  g('sentence-transformation', 33, 'Sentence Transformation', 'वाक्य बदलो', 'Make it negative, a question, past, passive…', 'device', 'all', 3, 'words', 1200),
  g('english-riddles', 34, 'English Riddles', 'अंग्रेज़ी पहेलियाँ', 'Read the riddle and find the answer.', 'device', 'all', 3, 'words', 1200),
  g('translation-challenge', 35, 'Translation Challenge', 'अनुवाद चुनौती', 'Pick the natural English for the Hindi sentence.', 'device', 'all', 3, 'words', 1200),
  g('conversation-completion', 36, 'Conversation Completion', 'बातचीत पूरी करो', 'Choose the best reply in the conversation.', 'device', 'all', 3, 'words', 1200),
  // Kids Zone activities (not part of the 20, but earn stars and count for missions)
  g('kids-cards', 101, 'Learn with pictures', 'चित्रों से सीखो', 'Tap each picture to hear its name.', 'kids', 'kids', 1, 'pictures', 100),
  g('kids-picture-quiz', 102, 'Picture Quiz', 'चित्र क्विज़', 'Hear a word and tap the right picture.', 'kids', 'kids', 3, 'pictures', 1000),
  g('kids-matching', 103, 'Matching Game', 'जोड़ी मिलाओ', 'Match pictures with words.', 'kids', 'kids', 3, 'pictures', 1000),
  g('kids-drag-drop', 104, 'Drag and Drop', 'खींचो और रखो', 'Drag each word onto its picture.', 'kids', 'kids', 3, 'pictures', 1000),
  g('kids-story', 105, 'Story Time', 'कहानी का समय', 'Listen to a story and answer.', 'kids', 'kids', 1, 'stories', 1000),
  g('kids-draw', 106, 'Draw and Paint', 'चित्र बनाओ', 'Draw and paint anything you like.', 'kids', 'kids', 1, 'pictures', 100),
  g('kids-colouring', 107, 'Colouring', 'रंग भरो', 'Fill the pictures with colours.', 'kids', 'kids', 1, 'pictures', 100),
  g('kids-trace', 108, 'Trace A B C', 'A B C लिखो', 'Trace letters and numbers with your finger.', 'kids', 'kids', 3, 'pictures', 100),
  g('kids-bubble-pop', 109, 'Bubble Pop', 'बुलबुले फोड़ो', 'Pop the bubble with the letter you hear.', 'kids', 'kids', 3, 'pictures', 1000),
  g('kids-odd-one-out', 110, 'Odd One Out', 'अलग कौन है?', 'Find the picture that does not belong.', 'kids', 'kids', 3, 'pictures', 1000),
  g('kids-first-letter', 111, 'First Letter', 'पहला अक्षर', 'Which letter does the word start with?', 'kids', 'kids', 3, 'pictures', 1000),
  g('kids-counting', 112, 'Count and Tap', 'गिनो और चुनो', 'Count the pictures and tap the number.', 'kids', 'kids', 3, 'pictures', 1000),
  g('kids-tables', 113, 'Tables', 'पहाड़े', 'Learn and practise multiplication tables 1 to 20.', 'kids', 'kids', 3, 'pictures', 1000),
  g('kids-count-write', 114, 'Count and Write', 'गिनो और लिखो', 'Count the pictures and write the number.', 'kids', 'kids', 3, 'pictures', 1000),
  g('kids-colour-match', 115, 'Colour Match', 'रंग पहचानो', 'Tap the colour you hear.', 'kids', 'kids', 3, 'pictures', 1000),
  g('kids-shape-hunt', 116, 'Shape Hunt', 'आकार खोजो', 'Find the shape you hear.', 'kids', 'kids', 3, 'pictures', 1000),
  g('kids-animal-sounds', 117, 'Animal Sounds', 'जानवरों की आवाज़', 'Which animal makes this sound?', 'kids', 'kids', 3, 'pictures', 1000),
  g('kids-missing-letter', 118, 'Missing Letter', 'छूटा अक्षर', 'Find the letter missing from the word.', 'kids', 'kids', 3, 'pictures', 1000),
  g('kids-spell-it', 119, 'Spell It', 'शब्द बनाओ', 'Tap the letters to spell the picture word.', 'kids', 'kids', 3, 'pictures', 1000),
  g('kids-memory', 120, 'Memory Pairs', 'जोड़ी याद करो', 'Turn the cards and find matching pairs.', 'kids', 'kids', 3, 'pictures', 1000),
  g('kids-what-next', 121, 'What Comes Next?', 'आगे क्या आएगा?', 'Find what comes next: days, months, numbers and letters.', 'kids', 'kids', 3, 'pictures', 1000),
]
export const findGame = (slug: string) => GAMES.find((x) => x.slug === slug)
export const isKids = (slug: string) => slug.startsWith('kids-')
const isKidsScore = (slug: string) => isKids(slug) || slug === 'cartoon-story-quiz'
/** Game level → CEFR band of the content used. */
export const band = (level: number): [CefrLevel, CefrLevel] =>
  level === 1 ? ['PreA1', 'A1'] : level === 2 ? ['A1', 'A2'] : level === 3 ? ['A2', 'B1'] : level === 4 ? ['B1', 'B2'] : ['B2', 'C2']
/** Stars come from the share of correct answers (never from the client). */
export const gameStars = starsFor
export const STARS_TO_UNLOCK = 2
export const DAILY_GAME_XP_CAP = 40

// ------------------------------------------------------------------ achievements
interface AchievementDef { key: string; emoji: string; title: string; hindiTitle: string; description: string }
const a = (key: string, emoji: string, title: string, hindiTitle: string, description: string): AchievementDef => ({ key, emoji, title, hindiTitle, description })
export const ACHIEVEMENTS: AchievementDef[] = [
  a('first-game', '🎮', 'First game', 'पहला खेल', 'Finish your first game.'),
  a('ten-games', '🔟', 'Ten games', 'दस खेल', 'Finish 10 games.'),
  a('fifty-games', '🏅', 'Game champion', 'खेल चैंपियन', 'Finish 50 games.'),
  a('perfect-round', '🌟', 'Perfect round', 'शानदार राउंड', 'Get three stars in a game.'),
  a('five-perfect', '✨', 'Star collector', 'सितारे जमा करने वाले', 'Get three stars five times.'),
  a('game-explorer', '🧭', 'Game explorer', 'खेलों के खोजी', 'Play 10 different games.'),
  a('all-twenty', '🏆', 'All twenty', 'सभी बीस', 'Play all 20 games.'),
  a('level-five', '🚀', 'Top level', 'सबसे ऊँचा स्तर', 'Finish a level-5 game with two stars or more.'),
  a('speedster', '⚡', 'Speedster', 'तेज़ रफ़्तार', 'Get 20 or more right in the Vocabulary Speed Test.'),
  a('treasure-hunter', '🗝️', 'Treasure hunter', 'खज़ाने का खोजी', 'Find the treasure in the Grammar Treasure Hunt.'),
  a('daily-three', '📅', 'Three days in a row', 'लगातार तीन दिन', 'Play the Daily English Challenge three days in a row.'),
  a('daily-seven', '🔥', 'Seven-day streak', 'सात दिन लगातार', 'Play the Daily English Challenge seven days in a row.'),
  a('first-star', '⭐', 'First star', 'पहला सितारा', 'Earn your first star in the Kids Zone.'),
  a('stars-50', '🌈', '50 stars', '50 सितारे', 'Earn 50 stars in the Kids Zone.'),
  a('stars-200', '👑', '200 stars', '200 सितारे', 'Earn 200 stars in the Kids Zone.'),
  a('story-lover', '📚', 'Story lover', 'कहानी प्रेमी', 'Finish 5 stories.'),
  a('all-themes', '🎨', 'Picture explorer', 'चित्रों के खोजी', 'Learn every picture theme in the Kids Zone.'),
  a('program-7', '🥉', '7-day challenge', '7 दिन की चुनौती', 'Finish the 7-day kick-start.'),
  a('program-15', '🥈', '15-day challenge', '15 दिन की चुनौती', 'Finish the 15-day booster.'),
  a('program-30', '🥇', '30-day challenge', '30 दिन की चुनौती', 'Finish the 30-day English challenge.'),
  a('program-90', '💎', '90-day journey', '90 दिन का सफ़र', 'Finish the 90-day journey.'),
]

interface AchievementRow extends Row { userId: string; key: string; earnedAt: string }
const achievementTable = () => t<AchievementRow>('achievements')

/** Awards an achievement once (used by games and by the challenges module for program-* badges). Returns true when newly earned. */
export async function awardAchievement(userId: string, key: string): Promise<boolean> {
  const id = `${userId}:${key}`
  if (await achievementTable().get(id)) return false
  await achievementTable().put({ id, userId, key, earnedAt: nowIso() })
  return true
}
/** The full catalogue with this user's earned dates (AchievementDto list). */
export async function achievementsOf(userId: string): Promise<Achievement[]> {
  const earned = new Map((await achievementTable().byUser(userId)).map((r) => [r.key, r.earnedAt]))
  return ACHIEVEMENTS.map((x) => ({ key: x.key, emoji: x.emoji, title: x.title, hindiTitle: x.hindiTitle, description: x.description, earnedAt: earned.get(x.key) ?? null }))
}

// ------------------------------------------------------------------ scores
export interface ScoreRow extends Row {
  userId: string; gameSlug: string; level: number; score: number; maxScore: number; correct: number; total: number; stars: number
  durationSeconds: number | null; context: string | null; playedAt: string; localDate: string
}
const scoreTable = () => t<ScoreRow>('gameScores')
export const scoresOf = (userId: string) => scoreTable().byUser(userId)

const INACTIVE = 'games.inactive'
async function inactiveGames(): Promise<Set<string>> { return new Set(((await t('kv').get(INACTIVE)) as { slugs?: string[] } | undefined)?.slugs ?? []) }

const unlocked = (levels: { bestStars: number }[], max: number) => {
  let u = 1
  while (u < max && levels[u - 1].bestStars >= STARS_TO_UNLOCK) u++
  return u
}

async function overview(userId: string) {
  const off = await inactiveGames()
  const scores = await scoresOf(userId)
  const games = GAMES.filter((x) => !off.has(x.slug)).map((x) => {
    const mine = scores.filter((s) => s.gameSlug === x.slug)
    const levels = Array.from({ length: x.maxLevel }, (_, i) => {
      const at = mine.filter((s) => s.level === i + 1)
      return { level: i + 1, bestScore: at.length ? Math.max(...at.map((s) => s.score)) : 0, bestStars: at.length ? Math.max(...at.map((s) => s.stars)) : 0, plays: at.length }
    })
    return { slug: x.slug, number: x.number, title: x.title, hindiTitle: x.hindiTitle, description: x.description, engine: x.engine, audience: x.audience, maxLevel: x.maxLevel, unlockedLevel: unlocked(levels, x.maxLevel), plays: mine.length, levels }
  })
  const recent = [...scores].sort((p, q) => q.playedAt.localeCompare(p.playedAt)).slice(0, 20).map((s) => ({
    id: s.id, game: s.gameSlug, title: findGame(s.gameSlug)?.title ?? s.gameSlug, level: s.level, score: s.score, stars: s.stars, correct: s.correct, total: s.total, durationSeconds: s.durationSeconds, playedAt: s.playedAt,
  }))
  return { games, achievements: await achievementsOf(userId), recent, totalPlays: scores.length }
}

// ------------------------------------------------------------------ round content
async function words(from: CefrLevel, to: CefrLevel, feeds: string, rng: { next(): number }): Promise<GameWord[]> {
  const rows = (await dictionary()).filter((e) => e.hindiMeaning != null)
  let pool = rows.filter((e) => e.level != null && levelIndex(e.level) >= levelIndex(from) && levelIndex(e.level) <= levelIndex(to))
  if (pool.length < 12) pool = rows // small bands fall back to every curated word
  if (feeds === 'synant') pool = pool.filter((e) => e.synonyms.length > 0 || e.antonyms.length > 0)
  const has = (s: string, w: string) => s.toLowerCase().includes(w.toLowerCase())
  if (feeds === 'missing') pool = pool.filter((e) => e.examples.some((x) => has(x, e.headword)))
  return orderRandom(pool.filter((e) => /^[\p{L}-]+$/u.test(e.headword)), rng).slice(0, 40).map((e) => ({
    word: e.headword, hindi: e.hindiMeaning, definition: e.definition,
    example: e.examples.find((x) => has(x, e.headword)) ?? e.examples[0] ?? null,
    synonyms: e.synonyms, antonyms: e.antonyms, partOfSpeech: e.partOfSpeech,
  }))
}

async function questions(feeds: string, from: CefrLevel, to: CefrLevel, seed: number): Promise<Question[]> {
  const mid = LEVELS[Math.floor((levelIndex(from) + levelIndex(to)) / 2)]
  const base = { level: mid, difficulty: null, seed }
  const pick: Pick =
    feeds === 'grammar' ? { ...base, types: ['Mcq', 'TrueFalse'], spread: 1, count: 30, topicPrefix: 'grammar/' }
      : feeds === 'vocabulary' ? { ...base, types: ['Mcq'], spread: 1, count: 60, topics: ['vocabulary'] }
        : feeds === 'fill' || feeds === 'complete' ? { ...base, types: ['FillBlank'], spread: 1, count: 30 }
          : feeds === 'mistake' ? { ...base, types: ['FindMistake'], spread: 2, count: 20 }
            : feeds === 'rearrange' ? { ...base, types: ['Rearrange'], spread: 2, count: 15 }
              : feeds === 'formation' ? { ...base, types: ['TranslateHiEn'], spread: 2, count: 30 }
                : feeds === 'listening' ? { ...base, types: ['Dictation'], spread: 2, count: 20 }
                  : { ...base, types: AUTO_TYPES.filter((x) => x !== 'Dictation' && x !== 'TranslateHiEn'), spread: 1, count: 10 } // daily
  let list = await pickQuestions(pick)
  // Sentence formation needs short answers so the word tiles stay manageable.
  if (feeds === 'formation') list = list.filter((q) => q.answer.split(' ').length <= 10).slice(0, 12)
  return list
}

async function gameData(slug: string, rawLevel: number, theme: string | null): Promise<GameData | null> {
  const x = findGame(slug)
  if (!x) return null
  const level = Math.min(x.maxLevel, Math.max(1, rawLevel))
  const [from, to] = band(level)
  // The daily challenge is the same for everyone on a given day; other games vary every time.
  const seed = x.feeds === 'daily' ? seedOf(`${today()}|daily-challenge|${level}`) : Math.floor(Math.random() * 2147483647)
  const rng = rngOf(seed)
  let ws: GameWord[] = [], qs: Question[] = [], pictures: GamePicture[] = [], stories: KidStory[] = []
  switch (x.feeds) {
    case 'words': case 'missing': case 'synant':
      ws = await words(from, to, x.feeds, rng)
      break
    case 'pictures': {
      const k = await kids()
      const playable = k.themes.filter((th) => (th as { pictureGames?: boolean }).pictureGames !== false)
      let themes = playable.filter((th) => theme == null || th.slug === theme)
      if (themes.length === 0) themes = playable
      const seenPic = new Set<string>()   // one item per picture: look-alike emojis are shared by some items
      pictures = orderRandom(themes.flatMap((th) => th.items.map((i) => ({ word: i.word, emoji: i.emoji, hindi: i.hindi, sentence: i.sentence, theme: th.slug })))
        .filter((p) => theme != null || p.theme !== 'alphabet'), rng).filter((p) => !seenPic.has(p.emoji) && !!seenPic.add(p.emoji)).slice(0, 40)
      break
    }
    case 'stories': {
      const ages = level === 1 ? '4-7' : '8-12'
      stories = orderRandom((await kids()).stories.filter((s) => slug === 'kids-story' || s.ages === ages || s.ages === '4-12'), rng)
      break
    }
    default:
      qs = await questions(x.feeds, from, to, seed)
  }
  return { game: slug, level, from, to, seed, words: ws, questions: qs, pictures, stories }
}

// ------------------------------------------------------------------ sync op "game.score"
const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/
const int = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? v : typeof v === 'string' && /^-?\d+$/.test(v) ? Number(v) : NaN)

syncHandlers['game.score'] = async (userId, op) => {
  const p = op.payload ?? {}
  const x = findGame(String(p.game ?? '')) ?? reject('unknown game')
  if (!p.id || p.id === '00000000-0000-0000-0000-000000000000') reject('id is required')
  const level = int(p.level), total = int(p.total), correct = int(p.correct), maxScore = int(p.maxScore), score = int(p.score)
  const duration = p.durationSeconds == null ? null : int(p.durationSeconds)
  if (!(level >= 1 && level <= x.maxLevel)) reject('level out of range')
  if (!(total >= 1 && total <= 200 && correct >= 0 && correct <= total)) reject('correct/total out of range')
  if (!(maxScore >= 1 && maxScore <= x.scoreCap && score >= 0 && score <= maxScore)) reject('score out of range')
  if (duration !== null && !(duration >= 0 && duration <= 7200)) reject('duration out of range')
  if (await scoreTable().get(String(p.id))) return ['applied', 'already recorded']

  const playedAt = clampClientTime(op.clientTime)
  const localDate = dateOf(new Date(playedAt))
  const stars = gameStars(correct, total)
  const ctx = typeof p.context === 'string' && SLUG.test(p.context) ? p.context : null
  await scoreTable().put({ id: String(p.id), userId, gameSlug: x.slug, level, score, maxScore, correct, total, stars, durationSeconds: duration, context: ctx, playedAt, localDate })

  // XP: 2 + stars per round, at most 40 game XP a day.
  const todayXp = (await activityOf(userId)).filter((r) => r.activityType === 'game.play' && r.localDate === localDate).reduce((s, r) => s + r.xpEarned, 0)
  const xp = Math.min(xpFor('game.play', stars), Math.max(0, DAILY_GAME_XP_CAP - todayXp))
  if (xp > 0) await recordActivity(userId, 'game.play', x.slug, xp, op.clientTime, op.operationId)
  await awardGameAchievements(userId)
  return ['applied', null]
}

async function awardGameAchievements(userId: string) {
  const s = await scoresOf(userId)
  const games = s.filter((x) => !isKids(x.gameSlug))
  const kidsScores = s.filter((x) => isKidsScore(x.gameSlug))
  const dailyDays = [...new Set(games.filter((x) => x.gameSlug === 'daily-english-challenge').map((x) => x.localDate))].sort()
  let best = 0, run = 0, prev: string | null = null
  for (const d of dailyDays) { run = prev && d === addDays(prev, 1) ? run + 1 : 1; best = Math.max(best, run); prev = d }
  const themes = (await kids()).themes.map((th) => th.slug)
  const distinct = new Set(games.map((x) => x.gameSlug)).size
  const kidStars = kidsScores.reduce((n, x) => n + x.stars, 0)
  const learned = new Set(s.filter((x) => x.gameSlug === 'kids-cards' && x.context).map((x) => x.context!))
  const rules: Record<string, boolean> = {
    'first-game': games.length >= 1,
    'ten-games': games.length >= 10,
    'fifty-games': games.length >= 50,
    'perfect-round': s.some((x) => x.stars === 3),
    'five-perfect': s.filter((x) => x.stars === 3).length >= 5,
    'game-explorer': distinct >= 10,
    'all-twenty': distinct >= 20,
    'level-five': games.some((x) => x.level === 5 && x.stars >= 2),
    speedster: games.some((x) => x.gameSlug === 'vocabulary-speed-test' && x.correct >= 20),
    'treasure-hunter': games.some((x) => x.gameSlug === 'grammar-treasure-hunt' && x.correct === x.total),
    'daily-three': best >= 3,
    'daily-seven': best >= 7,
    'first-star': kidStars >= 1,
    'stars-50': kidStars >= 50,
    'stars-200': kidStars >= 200,
    'story-lover': new Set(s.filter((x) => (x.gameSlug === 'kids-story' || x.gameSlug === 'cartoon-story-quiz') && x.context).map((x) => x.context)).size >= 5,
    'all-themes': themes.length > 0 && themes.every((th) => learned.has(th)),
  }
  for (const [key, ok] of Object.entries(rules)) if (ok) await awardAchievement(userId, key)
}

// ------------------------------------------------------------------ kids zone: stars, stickers, missions
interface MissionTemplate { key: string; title: string; hindiTitle: string; emoji: string; link: string; target: number; count: (t: ScoreRow[]) => number }
const countOf = (slug: string) => (rows: ScoreRow[]) => rows.filter((x) => x.gameSlug === slug).length
const MISSIONS: MissionTemplate[] = [
  { key: 'learn-pictures', title: 'Learn a picture theme', hindiTitle: 'एक चित्र-विषय सीखो', emoji: '🖼️', link: '/kids', target: 1, count: countOf('kids-cards') },
  { key: 'picture-quiz', title: 'Play a picture quiz', hindiTitle: 'चित्र क्विज़ खेलो', emoji: '❓', link: '/kids/play/kids-picture-quiz', target: 1, count: countOf('kids-picture-quiz') },
  { key: 'matching', title: 'Play the matching game', hindiTitle: 'जोड़ी मिलाओ खेलो', emoji: '🧩', link: '/kids/play/kids-matching', target: 1, count: countOf('kids-matching') },
  { key: 'drag-drop', title: 'Drag words to pictures', hindiTitle: 'शब्दों को चित्रों पर रखो', emoji: '✋', link: '/kids/play/kids-drag-drop', target: 1, count: countOf('kids-drag-drop') },
  { key: 'draw', title: 'Draw or colour a picture', hindiTitle: 'एक चित्र बनाओ या रंग भरो', emoji: '🎨', link: '/kids/draw', target: 1, count: (rows) => rows.filter((x) => x.gameSlug === 'kids-draw' || x.gameSlug === 'kids-colouring').length },
  { key: 'trace', title: 'Trace 3 letters', hindiTitle: '3 अक्षर लिखो', emoji: '✏️', link: '/kids/trace', target: 3, count: countOf('kids-trace') },
  { key: 'story', title: 'Listen to a story', hindiTitle: 'एक कहानी सुनो', emoji: '📖', link: '/kids/stories', target: 1, count: countOf('kids-story') },
  { key: 'stars-5', title: 'Earn 5 stars today', hindiTitle: 'आज 5 सितारे कमाओ', emoji: '⭐', link: '/kids', target: 5, count: (rows) => rows.reduce((n, x) => n + x.stars, 0) },
  { key: 'two-games', title: 'Play 2 games', hindiTitle: '2 खेल खेलो', emoji: '🎮', link: '/kids', target: 2, count: (rows) => rows.length },
]
/** The three missions of a day for a child (same every time for that child and day). */
const missionsFor = (userId: string, day: string) =>
  orderRandom(MISSIONS, rngOf(seedOf(`${userId}|missions|${day}`))).slice(0, 3).sort((p, q) => MISSIONS.indexOf(p) - MISSIONS.indexOf(q))

async function kidsToday(userId: string) {
  const day = today()
  const kidsScores = (await scoresOf(userId)).filter((s) => isKidsScore(s.gameSlug))
  const todays = kidsScores.filter((s) => s.localDate === day)
  const total = kidsScores.reduce((n, s) => n + s.stars, 0)
  const k = await kids()
  return {
    date: day, totalStars: total, todayStars: todays.reduce((n, s) => n + s.stars, 0),
    missions: missionsFor(userId, day).map((m) => { const n = m.count(todays); return { key: m.key, title: m.title, hindiTitle: m.hindiTitle, emoji: m.emoji, link: m.link, target: m.target, progress: Math.min(n, m.target), done: n >= m.target } }),
    unlockedStickers: k.stickers.filter((st) => st.stars <= total).map((st) => st.slug),
    learnedThemes: [...new Set(kidsScores.filter((s) => s.gameSlug === 'kids-cards' && s.context).map((s) => s.context!))],
    finishedStories: [...new Set(kidsScores.filter((s) => s.gameSlug === 'kids-story' && s.context && s.stars > 0).map((s) => s.context!))],
  }
}

// ------------------------------------------------------------------ parent report
async function childReport(parentId: string, childId: string) {
  const child = await users().get(childId)
  if (!child || child.isDisabled || !(await isLinkedParent(parentId, childId))) fail(403, 'You can only see reports for your own linked children.')
  const day = today()
  const scores = await scoresOf(childId)
  const kidsScores = scores.filter((s) => isKidsScore(s.gameSlug))
  const week = Array.from({ length: 7 }, (_, i) => addDays(day, i - 6))
  const since = new Date(Date.now() - 7 * 86400000).toISOString()
  const quizzes = (await t('quizAttempts').byUser(childId)).filter((q) => String(q.completedAt) >= since)
  const quizSeconds = quizzes.reduce((n, q) => n + ((q.durationSeconds as number | null) ?? 0), 0)
  const gameSeconds = scores.filter((s) => s.playedAt >= since).reduce((n, s) => n + (s.durationSeconds ?? 0), 0)

  // A "mission day" = every mission of that day completed (recomputed from that day's plays).
  let missionDays = 0
  for (let i = 0; i < 14; i++) {
    const d = addDays(day, -i)
    const dayScores = kidsScores.filter((s) => s.localDate === d)
    if (dayScores.length > 0 && missionsFor(childId, d).every((m) => m.count(dayScores) >= m.target)) missionDays++
  }
  const recent = (await activityOf(childId)).sort((p, q) => q.recordedAt.localeCompare(p.recordedAt)).slice(0, 15)
    .map((r) => ({ id: r.id, activityType: r.activityType, reference: r.reference, xpEarned: r.xpEarned, occurredAt: r.occurredAt }))
  const k = await kids()
  const themeTitles = new Map(k.themes.map((th) => [th.slug, th.title]))
  const storyTitles = new Map(k.stories.map((st) => [st.slug, st.title]))
  const groups = new Map<string, ScoreRow[]>()
  for (const s of scores) groups.set(s.gameSlug, [...(groups.get(s.gameSlug) ?? []), s])
  return {
    childId, displayName: child!.displayName, totalStars: kidsScores.reduce((n, s) => n + s.stars, 0),
    starsLast7Days: week.map((d) => kidsScores.filter((s) => s.localDate === d).reduce((n, s) => n + s.stars, 0)),
    minutesLast7Days: Math.round((gameSeconds + quizSeconds) / 60), missionDaysLast14: missionDays,
    games: [...groups].map(([slug, rows]) => ({
      game: slug, title: findGame(slug)?.title ?? slug, plays: rows.length, bestStars: Math.max(...rows.map((r) => r.stars)),
      lastPlayed: rows.map((r) => r.playedAt).sort().at(-1)!,
    })).sort((p, q) => q.lastPlayed.localeCompare(p.lastPlayed)),
    achievements: (await achievementsOf(childId)).filter((x) => x.earnedAt != null),
    learnedThemes: [...new Set(scores.filter((s) => s.gameSlug === 'kids-cards' && s.context).map((s) => themeTitles.get(s.context!) ?? s.context!))],
    finishedStories: [...new Set(scores.filter((s) => s.gameSlug === 'kids-story' && s.context && s.stars > 0).map((s) => storyTitles.get(s.context!) ?? s.context!))],
    quizzesLast7Days: quizzes.length,
    lessonsCompleted: (await t('progress').byUser(childId)).filter((p) => p.status === 'Completed').length,
    recent,
  }
}

// ------------------------------------------------------------------ routes
route('GET', '/api/games', async (c) => overview(c.uid()))
route('GET', '/api/games/:slug/data', async (c) => {
  c.uid()
  const lv = Number.parseInt(c.query.get('level') ?? '1', 10)
  if (Number.isNaN(lv)) fail(400, 'level must be a number.')
  return (await gameData(c.params.slug, lv, c.query.get('theme'))) ?? fail(404, 'Game not found.')
})
route('GET', '/api/achievements', async (c) => achievementsOf(c.uid()))
route('GET', '/api/kids/content', async (c) => { c.uid(); return kids() })
route('GET', '/api/kids/today', async (c) => kidsToday(c.uid()))
route('GET', '/api/parent/children/:id/report', async (c) => childReport(c.uid(), c.params.id))

route('GET', '/api/admin/games', async (c) => {
  await requireAdmin(c.uid())
  const off = await inactiveGames()
  return [...GAMES].sort((p, q) => p.number - q.number).map((x) => ({ slug: x.slug, number: x.number, title: x.title, audience: x.audience, isActive: !off.has(x.slug) }))
})
route('PUT', '/api/admin/games/:slug/active', async (c) => {
  const me = await requireAdmin(c.uid())
  const active = c.body?.active
  if (typeof active !== 'boolean') fail(400, 'active is required.')
  const slug = c.params.slug
  if (!findGame(slug)) fail(404, 'Game not found.')
  const off = await inactiveGames()
  if (active) off.delete(slug); else off.add(slug)
  await t('kv').put({ id: INACTIVE, slugs: [...off] })
  await audit('games.active', null, me.id, `${slug}: ${active ? 'on' : 'off'}`)
  return NO_CONTENT
})
