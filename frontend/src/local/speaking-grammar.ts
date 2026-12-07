/**
 * Port of EnglishLearning.Application/Speaking/BasicGrammar.cs and SpeakingText.cs (WordDiff, Fluency).
 * The built-in grammar checker knows a fixed list of very common mistakes made by Hindi speakers and is
 * deliberately conservative (few false alarms). The GitHub version has no LanguageTool, so this is the only checker.
 */
import type { GrammarCheck, GrammarIssue } from '../services/types'

// ------------------------------------------------------------------ C# Math.Round (banker's rounding)
/** Same as .NET Math.Round(x, digits): midpoints round to the even neighbour. */
export function roundEven(x: number, digits = 0): number {
  const f = 10 ** digits
  const v = x * f
  const floor = Math.floor(v)
  const diff = v - floor
  let r: number
  if (Math.abs(diff - 0.5) < 1e-9) r = floor % 2 === 0 ? floor : floor + 1
  else r = Math.round(v)
  return r / f
}

// ------------------------------------------------------------------ word lists (OrdinalIgnoreCase dictionaries: keys are lower case)
const Ing: Record<string, string> = {
  go: 'going', come: 'coming', eat: 'eating', work: 'working', play: 'playing', read: 'reading',
  write: 'writing', do: 'doing', make: 'making', take: 'taking', study: 'studying', live: 'living',
  watch: 'watching', run: 'running', sleep: 'sleeping', sit: 'sitting', wait: 'waiting', talk: 'talking',
  speak: 'speaking', learn: 'learning', teach: 'teaching', drive: 'driving', cook: 'cooking', help: 'helping',
  try: 'trying', leave: 'leaving', walk: 'walking', sing: 'singing', dance: 'dancing', call: 'calling',
  visit: 'visiting', travel: 'travelling', buy: 'buying', send: 'sending', look: 'looking', think: 'thinking',
}
const ThirdPerson: Record<string, string> = {
  go: 'goes', do: 'does', have: 'has', want: 'wants', like: 'likes', need: 'needs', know: 'knows',
  work: 'works', live: 'lives', come: 'comes', play: 'plays', eat: 'eats', watch: 'watches',
  study: 'studies', teach: 'teaches', say: 'says', make: 'makes', take: 'takes', get: 'gets', think: 'thinks',
}
const PastToBase: Record<string, string> = {
  went: 'go', ate: 'eat', came: 'come', saw: 'see', wrote: 'write', took: 'take', gave: 'give',
  made: 'make', bought: 'buy', told: 'tell', said: 'say', got: 'get', did: 'do', had: 'have',
  knew: 'know', thought: 'think', brought: 'bring', sent: 'send', left: 'leave', met: 'meet',
}
const PastOf: Record<string, string> = {
  go: 'went', goes: 'went', come: 'came', comes: 'came', eat: 'ate', eats: 'ate', see: 'saw', sees: 'saw',
  buy: 'bought', buys: 'bought', meet: 'met', meets: 'met', have: 'had', has: 'had', do: 'did', does: 'did',
  make: 'made', makes: 'made', take: 'took', takes: 'took', get: 'got', gets: 'got', write: 'wrote', writes: 'wrote',
  tell: 'told', tells: 'told', give: 'gave', gives: 'gave', leave: 'left', leaves: 'left', play: 'played', plays: 'played',
  watch: 'watched', watches: 'watched', visit: 'visited', visits: 'visited', call: 'called', calls: 'called',
  work: 'worked', works: 'worked', study: 'studied', studies: 'studied',
}
const Uncountable: Record<string, string> = {
  informations: 'information', advices: 'advice', furnitures: 'furniture', luggages: 'luggage',
  equipments: 'equipment', knowledges: 'knowledge', feedbacks: 'feedback', homeworks: 'homework', sceneries: 'scenery',
}
const look = (d: Record<string, string>, k: string) => d[k.toLowerCase()]
const isUpper = (ch: string) => ch !== ch.toLowerCase() && ch === ch.toUpperCase()
const keep = (original: string, replacement: string) =>
  isUpper(original[0]) ? replacement[0].toUpperCase() + replacement.slice(1) : replacement

interface Rule { id: string; pattern: RegExp; fix: (m: RegExpExecArray) => string; message: string; hindi: string; category?: string; skip?: (m: RegExpExecArray) => boolean }

// RegexOptions.IgnoreCase | CultureInvariant → 'gi'. No lookbehind here: Safari before 16.4 (older iPhones) cannot
// parse it (a syntax error that would stop the whole app loading), so THIRD_PERSON_S checks the text before the
// match with HELPER_BEFORE instead — the same test as C#'s (?<!\b(?:can|…)\s+).
const O = 'gi'
const HELPER_BEFORE = /\b(?:can|will|shall|should|must|may|might|could|would|did|does|didn't|doesn't|to|let|make|help|why|how|when|where|what)\s+$/i
const R = (source: string, flags = O) => new RegExp(source, flags)

const RULES: Rule[] = [
  { id: 'BE_BASE_VERB', pattern: R(String.raw`\b(I|you|we|they|he|she|it)\s+(am|is|are)\s+(go|come|eat|work|play|read|write|do|make|take|study|live|watch|run|sleep|sit|wait|talk|speak|learn|teach|drive|cook|help|try|leave|walk|sing|dance|call|visit|travel|buy|send|look|think)\b`),
    fix: (m) => `${m[1]} ${m[2]} ${look(Ing, m[3])}`,
    message: 'After am/is/are, use the -ing form (I am going) — or drop am/is/are for a habit (I go).',
    hindi: 'am/is/are के बाद क्रिया में -ing लगाइए (I am going); रोज़ की आदत के लिए am/is/are हटा दीजिए (I go)।' },
  { id: 'DONT_3RD', pattern: R(String.raw`\b(he|she|it)\s+(don't|do not)\b`),
    fix: (m) => `${m[1]} ${m[2].toLowerCase() === "don't" ? "doesn't" : 'does not'}`,
    message: "With he, she and it use doesn't (does not).", hindi: "he, she, it के साथ doesn't (does not) आता है, don't नहीं।" },
  { id: 'PAST_TIME_BASE', pattern: R(String.raw`\b((?:yesterday|last\s+(?:night|week|month|year|sunday|monday|tuesday|wednesday|thursday|friday|saturday)|(?:a|one|two|three|four|five|six|seven|few|many|\d+)\s+(?:days?|weeks?|months?|years?)\s+ago),?\s+(?:I|you|we|they|he|she|it))\s+(go|goes|come|comes|eat|eats|see|sees|buy|buys|meet|meets|have|has|do|does|make|makes|take|takes|get|gets|write|writes|tell|tells|give|gives|leave|leaves|play|plays|watch|watches|visit|visits|call|calls|work|works|study|studies)\b`),
    fix: (m) => `${m[1]} ${look(PastOf, m[2])}`,
    message: 'This happened in the past (yesterday, last week, … ago), so use the past tense (I went).', hindi: 'बीते समय (yesterday, last week, … ago) की बात के लिए क्रिया का past रूप लगाइए (I went)।' },
  { id: 'THIRD_PERSON_S', pattern: R(String.raw`\b(he|she|it)\s+(go|do|have|want|like|need|know|work|live|come|play|eat|watch|study|teach|say|make|take|get|think)\b`),
    skip: (m) => HELPER_BEFORE.test(m.input.slice(0, m.index)), fix: (m) => `${m[1]} ${look(ThirdPerson, m[2])}`,
    message: 'In the present simple, he/she/it takes -s or -es (he goes, she has).', hindi: 'Present simple में he/she/it के साथ क्रिया में -s/-es लगता है (he goes, she has)।' },
  { id: 'DID_PAST', pattern: R(String.raw`\b(did(?:n't|\s+not)?(?:\s+(?:I|you|he|she|it|we|they))?)\s+(went|ate|came|saw|wrote|took|gave|made|bought|told|said|got|did|had|knew|thought|brought|sent|left|met)\b`),
    fix: (m) => `${m[1]} ${look(PastToBase, m[2])}`,
    message: "After did / didn't, use the base verb (did go, didn't eat).", hindi: "did / didn't के बाद क्रिया का पहला रूप आता है (did go, didn't eat)।" },
  { id: 'AM_AGREE', pattern: R(String.raw`\bI\s+am\s+agree\b`), fix: (m) => keep(m[0], 'I agree'),
    message: 'Agree is a verb: say “I agree”, not “I am agree”.', hindi: 'agree खुद क्रिया है — “I agree” कहिए, “I am agree” नहीं।' },
  { id: 'DISCUSS_ABOUT', pattern: R(String.raw`\b(discuss(?:ed|es|ing)?)\s+about\b`), fix: (m) => m[1],
    message: 'Discuss already means “talk about” — no “about” after it.', hindi: 'discuss का मतलब ही “के बारे में बात करना” है, इसके बाद about नहीं लगता।', category: 'STYLE' },
  { id: 'REDUNDANT_BACK', pattern: R(String.raw`\b((?:return|revert|repeat)(?:ed|s|ing)?)\s+(?:back|again)\b`), fix: (m) => m[1],
    message: '“Return/revert/repeat” already include “back/again”.', hindi: 'return, revert, repeat में back/again का अर्थ पहले से है, इसे दोबारा मत जोड़िए।', category: 'STYLE' },
  { id: 'COUSIN_BROTHER', pattern: R(String.raw`\bcousin\s+(brother|sister)\b`), fix: (m) => keep(m[0], 'cousin'),
    message: 'In English a cousin is just “cousin” (no brother/sister).', hindi: 'अंग्रेज़ी में cousin brother/sister नहीं, सिर्फ़ cousin कहते हैं।', category: 'STYLE' },
  { id: 'MORE_COMPARATIVE', pattern: R(String.raw`\bmore\s+(better|easier|bigger|smaller|faster|cheaper|happier|worse|older|younger)\b`), fix: (m) => m[1],
    message: "Don't use “more” with a comparative (better, easier).", hindi: 'better, easier जैसे शब्दों के साथ more नहीं लगता।' },
  { id: 'ONE_OF_PLURAL', pattern: R(String.raw`\b(one\s+of\s+(?:my|the|our|his|her|their|your)\s+(?:friend|brother|sister|colleague|student|teacher|cousin|neighbour|relative|customer|manager))\b(?!s)`),
    fix: (m) => `${m[1]}s`, message: 'After “one of my…”, use a plural noun (one of my friends).', hindi: '“one of my…” के बाद संज्ञा बहुवचन में आती है (one of my friends)।' },
  { id: 'SINCE_DURATION', pattern: R(String.raw`\bsince\s+(\d+|two|three|four|five|six|seven|eight|nine|ten|many|several)\s+(years|months|weeks|days|hours)\b`),
    fix: (m) => `for ${m[1]} ${m[2]}`, message: 'Use “for” with a length of time (for two years); “since” with a starting point (since 2020).', hindi: 'समय की अवधि के लिए for (for two years), शुरुआत के समय के लिए since (since 2020)।' },
  { id: 'UNCOUNTABLE_PLURAL', pattern: R(String.raw`\b(informations|advices|furnitures|luggages|equipments|knowledges|feedbacks|homeworks|sceneries)\b`),
    fix: (m) => keep(m[0], look(Uncountable, m[0])), message: 'This noun is uncountable — it has no plural.', hindi: 'यह संज्ञा गिनी नहीं जाती, इसका बहुवचन नहीं बनता।' },
  { id: 'A_AN_VOWEL', pattern: R(String.raw`\ba\s+(apple|orange|hour|honest|egg|elephant|umbrella|idea|office|engineer|interview|answer|email|exam|example|uncle|aunt|ice|old|easy|important|interesting|hour's)\b`),
    fix: (m) => `${isUpper(m[0][0]) ? 'An' : 'an'} ${m[1]}`, message: 'Use “an” before a vowel sound (an apple, an hour).', hindi: 'स्वर ध्वनि से पहले an आता है (an apple, an hour)।' },
  { id: 'AN_CONSONANT', pattern: R(String.raw`\ban\s+(university|european|one|user|uniform|unique|useful|union|euro)\b`),
    fix: (m) => `${isUpper(m[0][0]) ? 'A' : 'a'} ${m[1]}`, message: 'Use “a” before a “you” or “w” sound (a university, a one-day trip).', hindi: 'जिन शब्दों की शुरुआत “यू” या “व” ध्वनि से हो, उनसे पहले a आता है (a university)।' },
  { id: 'EXPLAIN_ME', pattern: R(String.raw`\b(explain(?:ed|s)?)\s+(me|him|her|us|them)\b`), fix: (m) => `${m[1]} to ${m[2]}`,
    message: 'Say “explain to me” (or “explain it to me”).', hindi: '“explain me” नहीं, “explain to me” कहिए।' },
  { id: 'MARRIED_WITH', pattern: R(String.raw`\b(married)\s+with\b`), fix: (m) => `${m[1]} to`,
    message: 'We say “married to” someone.', hindi: 'किसी से शादी के लिए “married to” कहते हैं, “married with” नहीं।' },
  // C#: ^\s*(?i:myself)\s+([A-Z][a-z]+) without IgnoreCase — only "myself" is case-insensitive, the name must be capitalised.
  { id: 'MYSELF_NAME', pattern: R(String.raw`^\s*[Mm][Yy][Ss][Ee][Ll][Ff]\s+([A-Z][a-z]+)`, 'g'), fix: (m) => `My name is ${m[1]}`,
    message: 'Introduce yourself with “My name is…” or “I am…”, not “Myself…”.', hindi: 'परिचय में “Myself Rahul” नहीं, “My name is Rahul” या “I am Rahul” कहिए।', category: 'STYLE' },
  { id: 'GOOD_NAME', pattern: R(String.raw`\bwhat\s+is\s+your\s+good\s+name\b`), fix: (m) => keep(m[0], 'What is your name'),
    message: '“Good name” is not used in English; just ask “What is your name?”', hindi: 'अंग्रेज़ी में “good name” नहीं कहते; “What is your name?” पूछिए।', category: 'STYLE' },
  { id: 'OUT_OF_STATION', pattern: R(String.raw`\bout\s+of\s+station\b`), fix: () => 'out of town',
    message: 'Outside India, people say “out of town”.', hindi: 'अंतरराष्ट्रीय अंग्रेज़ी में “out of station” की जगह “out of town” कहते हैं।', category: 'STYLE' },
  { id: 'HAVING_POSSESSION', pattern: R(String.raw`\b(I|he|she|we|they|you)\s+(am|is|are)\s+having\s+(a|an|two|three|one)\s+(?=(car|house|bike|phone|laptop|brother|sister|son|daughter|flat|shop|dog|cat)\b)`),
    fix: (m) => `${m[1]} ${m[2].toLowerCase() === 'am' ? 'have' : m[2].toLowerCase() === 'is' ? 'has' : 'have'} ${m[3]} `,
    message: 'For owning something, use “have”, not “am having” (I have a car).', hindi: 'किसी चीज़ के मालिक होने के लिए “have” लगता है, “am having” नहीं (I have a car)।' },
]

/** BasicGrammar.Check: first rule wins where matches overlap; issues ordered by position. */
export function basicCheck(text: string): GrammarIssue[] {
  const issues: GrammarIssue[] = []
  for (const r of RULES) {
    const re = new RegExp(r.pattern.source, r.pattern.flags)
    let m: RegExpExecArray | null
    while ((m = re.exec(text)) !== null) {
      if (m[0].length === 0) { re.lastIndex++; continue }
      if (r.skip?.(m)) continue
      const start = m.index, len = m[0].length
      if (issues.some((i) => start < i.offset + i.length && i.offset < start + len)) continue
      issues.push({ offset: start, length: len, message: r.message, messageHindi: r.hindi, replacements: [r.fix(m)], category: r.category ?? 'GRAMMAR', ruleId: r.id })
    }
  }
  return issues.map((x, i) => [x, i] as const).sort((a, b) => a[0].offset - b[0].offset || a[1] - b[1]).map(([x]) => x)
}

/** BasicGrammar.Apply: applies the first replacement of each issue, from the end of the text backwards. */
export function applyIssues(text: string, issues: GrammarIssue[]): string {
  let result = text
  const ordered = issues.filter((i) => i.replacements.length > 0).map((x, i) => [x, i] as const)
    .sort((a, b) => b[0].offset - a[0].offset || a[1] - b[1]).map(([x]) => x)
  for (const i of ordered)
    if (i.offset >= 0 && i.offset + i.length <= result.length)
      result = result.slice(0, i.offset) + i.replacements[0] + result.slice(i.offset + i.length)
  return result
}

/** GrammarService.CheckAsync without LanguageTool (the GitHub version never has it). */
export function checkGrammar(text: string, spoken: boolean): GrammarCheck {
  const input = spoken ? tidyTranscript(text) : text.trim()
  if (input.length === 0) return { source: 'basic', issues: [], corrected: input }
  const found = basicCheck(input)
  return { source: 'basic', issues: found, corrected: applyIssues(input, found) }
}

// ------------------------------------------------------------------ WordDiff
export interface DiffToken { word: string; status: 'correct' | 'missing' | 'extra' }
export interface DiffResult { tokens: DiffToken[]; expectedWords: number; matched: number }

export function words(s: string): string[] {
  const m = s.toLowerCase().replace(/’/g, "'").match(/[a-z0-9']+/g) ?? []
  return m.map((w) => w.replace(/^'+|'+$/g, '')).filter((w) => w.length > 0)
}

/** Longest-common-subsequence alignment, emitted in reading order. */
export function compareWords(expected: string, recognised: string): DiffResult {
  const a = words(expected).slice(0, 200)
  const b = words(recognised).slice(0, 400)
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
  const tokens: DiffToken[] = []
  let x = 0, y = 0
  while (x < a.length && y < b.length) {
    if (a[x] === b[y]) { tokens.push({ word: a[x], status: 'correct' }); x++; y++ }
    else if (dp[x + 1][y] >= dp[x][y + 1]) tokens.push({ word: a[x++], status: 'missing' })
    else tokens.push({ word: b[y++], status: 'extra' })
  }
  while (x < a.length) tokens.push({ word: a[x++], status: 'missing' })
  while (y < b.length) tokens.push({ word: b[y++], status: 'extra' })
  return { tokens, expectedWords: a.length, matched: dp[0][0] }
}

// ------------------------------------------------------------------ Fluency
const FILLERS = new Set(['um', 'uh', 'umm', 'uhh', 'er', 'erm', 'hmm', 'ah'])
const FILLER_PHRASES = ['you know', 'i mean', 'basically', 'actually']

export function fillerCount(text: string): number {
  const lower = text.toLowerCase()
  return words(lower).filter((w) => FILLERS.has(w)).length
    + FILLER_PHRASES.reduce((n, p) => n + (lower.match(new RegExp(`\\b${p}\\b`, 'g'))?.length ?? 0), 0)
}

/** Formats a raw speech transcript ("i am go to office") for grammar checking. */
export function tidyTranscript(text: string): string {
  let t = text.trim().replace(/\s+/g, ' ')
  if (t.length === 0) return t
  t = t.replace(/\bi\b/g, 'I')
  t = t[0].toUpperCase() + t.slice(1)
  if (!'.?!'.includes(t[t.length - 1])) t += '.'
  return t
}
