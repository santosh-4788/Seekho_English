import {
  Baby, BookOpen, Briefcase, Building2, Calculator, ChefHat, CircleHelp, Code, Compass, DoorOpen, GraduationCap, Hand, Headset,
  Heart, House, MessageCircle, Moon, PartyPopper, Phone, Scale, Shield, ShoppingBag, Smile, Sprout, Stethoscope, Sunrise,
  TrainFront, TrendingUp, Users, Utensils, Wallet, Wind, type LucideIcon,
} from 'lucide-react'

/*
 * Practice content lives in /learning-content/practice/*.json (plain files, reviewed like code). Each set is loaded on
 * demand as its own chunk; the PWA precaches those chunks, so practice works offline after the first visit.
 */

export interface InterviewQuestion { id: string; question: string; hindi: string; tip: string; tipHindi: string; answer: string; keyPhrases: string[] }
export interface InterviewRole { id: string; title: string; hindiTitle: string; icon: string; description: string; questions: InterviewQuestion[] }
export interface InterviewSet { id: string; title: string; note: string; roles: InterviewRole[] }

export interface Phrase { id: string; en: string; hi: string }
export interface PhraseCategory { id: string; title: string; hindiTitle: string; icon: string; phrases: Phrase[] }
export interface PhraseSet { id: string; title: string; note: string; categories: PhraseCategory[] }

export type Tone = 'casual' | 'neutral' | 'formal'
export interface Reply { en: string; hi: string; tone: Tone }
export interface ReplyItem { id: string; situation: string; situationHi: string; theySay: string; replies: Reply[]; avoid?: { en: string; why: string } }
export interface ReplyCategory { id: string; title: string; hindiTitle: string; icon: string; items: ReplyItem[] }
export interface ReplySet { id: string; title: string; note: string; categories: ReplyCategory[] }

export interface StoryQuestion { q: string; options: string[]; answer: number; explanation: string }
export interface Story {
  id: string; theme: string; title: string; hindiTitle: string; audience: 'kids' | 'adults' | 'all'; level: string; minutes: number
  paragraphs: string[]; hindiSummary: string; moral: string; moralHindi: string
  vocabulary: { word: string; hi: string; meaning: string }[]
  questions: StoryQuestion[]; reflection: string; reflectionHindi: string; usefulPhrases: { en: string; hi: string }[]
}
export interface StoryTheme { id: string; title: string; hindiTitle: string; icon: string }
export interface StorySet { id: string; title: string; note: string; themes: StoryTheme[]; stories: Story[] }

export type PhraseKind = 'daily' | 'family'

export const loadInterview = () => import('../../../../learning-content/practice/interview.json').then((m) => m.default as InterviewSet)
export const loadPhrases = (kind: PhraseKind) =>
  (kind === 'daily'
    ? import('../../../../learning-content/practice/daily.json')
    : import('../../../../learning-content/practice/family.json')).then((m) => m.default as PhraseSet)
export const loadReplies = () => import('../../../../learning-content/practice/responses.json').then((m) => m.default as ReplySet)
export const loadStories = () => import('../../../../learning-content/practice/stories.json').then((m) => m.default as StorySet)

const ICONS: Record<string, LucideIcon> = {
  users: Users, graduation: GraduationCap, code: Code, headset: Headset, trending: TrendingUp, calculator: Calculator,
  shield: Shield, book: BookOpen, heart: Heart, building: Building2, sunrise: Sunrise, briefcase: Briefcase, phone: Phone,
  bag: ShoppingBag, train: TrainFront, utensils: Utensils, stethoscope: Stethoscope, wallet: Wallet, message: MessageCircle,
  hand: Hand, chef: ChefHat, home: House, baby: Baby, door: DoorOpen, party: PartyPopper, moon: Moon, smile: Smile,
  sprout: Sprout, wind: Wind, compass: Compass, help: CircleHelp, scale: Scale,
}
export const KNOWN_ICONS = Object.keys(ICONS)
export const iconFor = (name: string): LucideIcon => ICONS[name] ?? BookOpen

/** Progress keys — must match the server's content-key rule ^[a-z0-9][a-z0-9/_.-]{0,127}$ */
export const keys = {
  interview: (role: string, question: string) => `practice/interview/${role}/${question}`,
  phrases: (kind: PhraseKind, category: string) => `practice/${kind}/${category}`,
  replies: (category: string) => `practice/replies/${category}`,
  story: (id: string) => `practice/stories/${id}`,
}
export const CONTENT_KEY = /^[a-z0-9][a-z0-9/_.-]{0,127}$/

// Lower-case, keep apostrophes only inside words (I'm, don't), turn quotes and other punctuation into spaces.
const normalise = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9']+/g, ' ')
  .replace(/(^|[^a-z0-9])'+|'+(?=[^a-z0-9]|$)/g, '$1 ').replace(/\s+/g, ' ').trim()

/**
 * Checks which of the suggested key phrases appear in what the learner wrote. This is a phrase check only —
 * it does not judge grammar or quality, and the UI says so.
 */
export function phraseCheck(text: string, phrases: string[]) {
  const t = ` ${normalise(text)} `
  const used = phrases.filter((p) => t.includes(` ${normalise(p)} `))
  return { used, missing: phrases.filter((p) => !used.includes(p)) }
}

export function shuffle<T>(items: T[], random: () => number = Math.random): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** Human-readable label for a practice progress key, e.g. for the dashboard's activity list. */
export function describeKey(key: string): string {
  if (key.startsWith('lesson/')) return `Lesson · ${key.slice(7).replace(/-/g, ' ')}`
  if (key.startsWith('grammar/')) return `Grammar · ${key.slice(8).replace(/-/g, ' ')}`
  if (key.startsWith('dictionary/daily/')) return `Daily word challenge · ${key.slice(17)}`
  if (/^(kids-|[a-z]+(-[a-z]+)+$)/.test(key) && GAME_TITLES[key]) return GAME_TITLES[key]
  if (key.startsWith('listening/')) return `Listening · ${key.slice(10).replace(/-/g, ' ')}`
  if (key.startsWith('daily/')) return `Daily practice · ${(key.split('/')[2] ?? '').replace(/-/g, ' ')}`
  if (key.startsWith('quiz/')) {
    const [, mode, a] = key.split('/')
    const names: Record<string, string> = { daily: 'Daily quiz', weekly: 'Weekly examination', level: 'Level test', topic: 'Topic practice', random: 'Random quiz', mistakes: 'Mistakes practice', custom: 'Custom quiz', revision: 'Revision' }
    return mode === 'level' ? `Level test · ${(a ?? '').toUpperCase()}` : names[mode] ?? key
  }
  if (!key.startsWith('practice/')) return key
  const [, section, a] = key.split('/')
  const name = (s?: string) => (s ?? '').replace(/-/g, ' ')
  switch (section) {
    case 'interview': return `Interview · ${name(a)}`
    case 'daily': return `Daily English · ${name(a)}`
    case 'family': return `Family & home · ${name(a)}`
    case 'replies': return `How to reply · ${name(a)}`
    case 'stories': return `Story · ${name(a)}`
    default: return key
  }
}

/** Readable names for game activity references. */
export const GAME_TITLES: Record<string, string> = {
  'word-guessing': 'Game · Word Guessing', 'picture-matching': 'Game · Picture Matching', 'word-scramble': 'Game · Word Scramble',
  'sentence-formation': 'Game · Sentence Formation', 'spelling-challenge': 'Game · Spelling Challenge', 'grammar-battle': 'Game · Grammar Battle',
  'vocabulary-challenge': 'Game · Vocabulary Challenge', 'fill-blanks-race': 'Game · Fill in the Blanks Race', 'memory-cards': 'Game · Memory Cards',
  'synonym-antonym': 'Game · Synonym & Antonym', 'word-search': 'Game · Word Search', 'daily-english-challenge': 'Game · Daily English Challenge',
  'listening-guess': 'Game · Listening Guess', 'complete-the-sentence': 'Game · Complete the Sentence', 'cartoon-story-quiz': 'Game · Cartoon Story Quiz',
  'correct-the-sentence': 'Game · Correct the Sentence', 'missing-word': 'Game · Missing Word', 'sentence-rearrangement': 'Game · Sentence Rearrangement',
  'vocabulary-speed-test': 'Game · Vocabulary Speed Test', 'grammar-treasure-hunt': 'Game · Grammar Treasure Hunt',
  'kids-cards': 'Kids · Learn with pictures', 'kids-picture-quiz': 'Kids · Picture quiz', 'kids-matching': 'Kids · Matching',
  'kids-drag-drop': 'Kids · Drag and drop', 'kids-story': 'Kids · Story time',
}
