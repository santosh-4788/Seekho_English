// Mirrors backend DTOs (EnglishLearning.Application/Dtos.cs). Enums are serialised as strings.

export type LearnerType = 'NotSet' | 'Child' | 'SchoolStudent' | 'CollegeStudent' | 'AdultBeginner' | 'WorkingProfessional' | 'AdvancedLearner'
export type ExplanationLanguage = 'Hindi' | 'EnglishOnly'
export type CefrLevel = 'PreA1' | 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2'
export type AgeGroup = 'NotApplicable' | 'Age4To7' | 'Age8To12'
export type ThemePreference = 'System' | 'Light' | 'Dark'
export type Role = 'SuperAdmin' | 'Admin' | 'Adult' | 'Student' | 'Child' | 'Parent'

export const ROLES: Role[] = ['SuperAdmin', 'Admin', 'Adult', 'Student', 'Child', 'Parent']
export const LEVELS: CefrLevel[] = ['PreA1', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2']

export const LEVEL_LABEL: Record<CefrLevel, string> = {
  PreA1: 'Pre-A1 · Absolute beginner',
  A1: 'A1 · Beginner',
  A2: 'A2 · Elementary',
  B1: 'B1 · Intermediate',
  B2: 'B2 · Upper intermediate',
  C1: 'C1 · Advanced',
  C2: 'C2 · Expert',
}
export const levelShort = (l: CefrLevel) => (l === 'PreA1' ? 'Pre-A1' : l)

export interface Profile {
  learnerType: LearnerType
  explanationLanguage: ExplanationLanguage
  currentLevel: CefrLevel
  ageGroup: AgeGroup
  dailyGoalXp: number
  timeZone: string
  theme: ThemePreference
  onboardingCompleted: boolean
}

export interface CurrentUser {
  id: string
  userName: string
  displayName: string
  email: string | null
  roles: Role[]
  mustChangePassword: boolean
  hasAvatar: boolean
  profile: Profile
}

export interface AuthResponse {
  accessToken: string
  accessTokenExpiresAt: string
  user: CurrentUser
}

export interface DailyXpPoint { date: string; xp: number }
export interface TopicScore { topicKey: string; attempts: number; averagePercent: number }
export interface Activity { id: string; activityType: string; reference: string | null; xpEarned: number; occurredAt: string }
export interface PlacementSummary { score: number; maxScore: number; recommendedLevel: CefrLevel; takenAt: string }

export interface Dashboard {
  displayName: string
  level: CefrLevel
  totalXp: number
  todayXp: number
  dailyGoalXp: number
  currentStreak: number
  longestStreak: number
  lastActiveDate: string | null
  completedLessons: number
  vocabularyCount: number
  favouriteCount: number
  quizzesTaken: number
  quizAveragePercent: number | null
  last14Days: DailyXpPoint[]
  weakTopics: TopicScore[]
  recentActivity: Activity[]
  latestPlacement: PlacementSummary | null
  revisionDue: number
  dailyPracticeDone: number
  dailyPracticeTotal: number
  speakingSessions: number
  readingDone: number
  writingDone: number
  grammarAccuracy: number | null
  achievementsEarned: number
  recommendedLessons: Recommendation[] | null
  /** My Learning Journey summary (GitHub version; absent from older servers). */
  journey?: JourneyDashboard
}

export interface PlacementQuestion { id: string; level: CefrLevel; prompt: string; hindiHint: string | null; options: string[] }
export interface PlacementResult {
  score: number
  maxScore: number
  recommendedLevel: CefrLevel
  breakdown: { level: CefrLevel; correct: number; total: number }[]
  review: { id: string; prompt: string; chosen: number; correct: number; explanation: string }[]
}

export interface Vocabulary {
  id: string
  term: string
  hindiMeaning: string | null
  englishMeaning: string | null
  example: string | null
  notes: string | null
  collection: string
  kind: 'word' | 'phrase' | 'sentence'
  isFavourite: boolean
  createdAt: string
  updatedAt: string
  deleted: boolean
  version: number
  changeSeq: number
}

export interface ProgressRecord { contentKey: string; status: string; bestScorePercent: number | null; completedAt: string | null; changeSeq: number }
export interface QuizAttemptRecord { id: string; quizKey: string; topicKey: string; score: number; maxScore: number; completedAt: string; changeSeq: number }

export interface SyncOperation { operationId: string; type: string; clientTime: string; payload: unknown }
export interface SyncResult { operationId: string; outcome: 'applied' | 'merged' | 'stale' | 'duplicate' | 'rejected'; message: string | null }
export interface SyncPushResponse { results: SyncResult[]; serverSeq: number; serverTime: string }
export interface SyncPullResponse {
  serverSeq: number
  serverTime: string
  hasMore: boolean
  vocabulary: Vocabulary[]
  progress: ProgressRecord[]
  quizAttempts: QuizAttemptRecord[]
  favourites?: FavouriteRecord[]
}

export type FavouriteType = 'word' | 'grammar' | 'lesson'
export interface FavouriteRecord { itemType: FavouriteType; itemKey: string; createdAt: string; deleted: boolean; changeSeq: number }

// ---------- Curriculum, Grammar Academy, Dictionary ----------
export interface LessonSummary { slug: string; title: string; hindiTitle: string; kind: 'lesson' | 'grammar'; grammarTopic: string | null; minutes: number; hash: string }
export interface CourseInfo { slug: string; title: string; hindiTitle: string; order: number; lessons: LessonSummary[] }
export interface LevelInfo { slug: string; title: string; hindiTitle: string; cefr: CefrLevel; order: number; description: string; hindiDescription: string; courses: CourseInfo[] }
export interface Curriculum { levels: LevelInfo[] }

export interface EnHi { en: string; hi: string; note?: string }
export interface Mcq { id: string; question: string; options: string[]; answer: number; explanation: string; explanationHindi?: string }
export interface PracticeItem { id: string; type: 'translate' | 'answer' | 'fill' | 'rewrite'; prompt: string; answer: string; accept?: string[]; explanation: string }
export interface LessonSection {
  heading: string; en: string; hi: string
  rules?: EnHi[]; examples?: EnHi[]
  table?: { columns: string[]; rows: string[][] }
  words?: { en: string; hi: string; emoji?: string; example?: string }[]
}
export interface LessonBody { intro: { en: string; hi: string }; sections?: LessonSection[]; practice?: PracticeItem[]; quiz?: Mcq[] }
export interface FillBlank { id: string; sentence: string; answer: string; accept?: string[]; hint?: string; explanation: string }
export interface Correction { id: string; incorrect: string; correct: string; accept?: string[]; explanation: string }
export interface GrammarBody {
  summary: string; hindiExplanation: string; definition: string
  rules: EnHi[]; formulas: { formula: string; example: string }[]
  examples: { basic: EnHi[]; intermediate: EnHi[]; advanced: EnHi[] }
  correctIncorrect: { incorrect: string; correct: string; why: string; whyHindi: string }[]
  dailyUse: EnHi[]
  exercises: { mcq: Mcq[]; fillBlank: FillBlank[]; correction: Correction[] }
}
export interface GrammarSummary { slug: string; title: string; hindiTitle: string; category: string; level: CefrLevel; order: number; summary: string; hash: string }
export interface GrammarTopic extends GrammarSummary { body: GrammarBody }
export interface Lesson {
  slug: string; title: string; hindiTitle: string; kind: 'lesson' | 'grammar'; grammarTopic: string | null; minutes: number; hash: string
  levelSlug: string | null; levelTitle: string | null; courseSlug: string | null; courseTitle: string | null
  previousSlug: string | null; nextSlug: string | null; body: LessonBody; grammar: GrammarTopic | null
}

export interface DictionaryHit { headword: string; partOfSpeech: string | null; hindiMeaning: string | null; level: CefrLevel | null; curated: boolean }
export interface DictionarySearch { direction: 'en' | 'hi'; query: string; results: DictionaryHit[] }
export interface DictionaryEntry {
  id: number; headword: string; sense: number; partOfSpeech: string | null; ipa: string | null; respelling: string | null
  hindiMeaning: string | null; hindiAlt: string[]; definition: string | null; hindiExplanation: string | null; level: CefrLevel | null
  formal: string | null; informal: string | null; examples: { en: string; hi: string | null }[]; synonyms: string[]; antonyms: string[]
  extra: { forms?: { label: string; form: string }[]; idioms?: { en: string; meaning: string; hi?: string }[]; phrases?: { en: string; hi?: string }[]; related?: string[] } | null
  source: string; curated: boolean
}
export interface DictionaryWord { headword: string; entries: DictionaryEntry[] }
export interface DictionaryHistoryItem { headword: string; viewedAt: string }
export interface WordOfTheDay { date: string; entry: DictionaryEntry }
export interface DailyChallenge { date: string; quizKey: string; questions: { headword: string; prompt: string; options: string[]; answer: number; explanation: string }[] }
export interface DictionarySource { name: string; entries: number; licence: string; note: string | null }

export interface ContentImportInfo { id: number; kind: string; name: string; added: number; updated: number; note: string | null; importedAt: string }
export interface AdminContentItem { slug: string; title: string; source: string; isPublished: boolean; group: string | null }
export interface ContentStatus {
  levels: number; courses: number; lessons: number; hiddenLessons: number; grammarTopics: number; hiddenGrammarTopics: number
  dictionary: DictionarySource[]; recentImports: ContentImportInfo[]; lessonItems: AdminContentItem[]; grammarItems: AdminContentItem[]
}
export interface ImportResult { kind: string; name: string; added: number; updated: number; problems: string[] }

export interface Session { id: string; createdAt: string; lastUsedAt: string; expiresAt: string; userAgent: string | null; ipAddress: string | null; isCurrent: boolean }
export interface LoginHistory { at: string; success: boolean; action: string; ipAddress: string | null; userAgent: string | null }

export interface AdminUser {
  id: string
  userName: string
  displayName: string
  email: string | null
  roles: Role[]
  isDisabled: boolean
  mustChangePassword: boolean
  isLockedOut: boolean
  createdAt: string
  lastLoginAt: string | null
  level: CefrLevel
  totalXp: number
  currentStreak: number
  childIds: string[]
  parentIds: string[]
}
export interface ResetRequest { id: number; userId: string; userName: string; displayName: string; requestedAt: string }
export interface AuditEntry { id: number; createdAt: string; userId: string | null; userName: string | null; actorUserId: string | null; actorUserName: string | null; action: string; detail: string | null; ipAddress: string | null; success: boolean }
export interface Paged<T> { items: T[]; total: number; page: number; pageSize: number }
export interface SystemSettings { publicRegistrationEnabled: boolean; maxUsers: number }
export interface ChildSummary { id: string; displayName: string; ageGroup: AgeGroup; dashboard: Dashboard }

// ---------- Phase 3: question bank, quizzes, daily practice, revision ----------
export type QuestionType = 'Mcq' | 'TrueFalse' | 'FillBlank' | 'Match' | 'Rearrange' | 'Correction' | 'FindMistake'
  | 'TranslateHiEn' | 'TranslateEnHi' | 'QuestionAnswer' | 'Dictation' | 'Writing' | 'Speaking'
export type Difficulty = 'Easy' | 'Medium' | 'Hard'
export interface Question {
  key: string; type: QuestionType; topic: string; level: CefrLevel; difficulty: Difficulty; prompt: string; promptHindi: string | null
  options: string[]; answer: string; accept: string[]; pairs: [string, string][]; segments: string[]; mistake: number | null
  checklist: string[]; minWords: number | null; autoGrade: boolean; explanation: string | null; explanationHindi: string | null; passage: string | null
}
export interface Passage { slug: string; title: string; level: CefrLevel; text: string; hindiSummary: string | null }
export interface QuizSet { quizKey: string; mode: string; title: string; timeLimitSeconds: number | null; instantFeedback: boolean; questions: Question[]; passages: Passage[] }
export interface TopicInfo { key: string; title: string; group: string; questions: number }
export interface QuizHistoryItem { id: string; quizKey: string; mode: string | null; title: string | null; score: number; maxScore: number; selfChecked: number; durationSeconds: number | null; completedAt: string }
export interface QuizResponseReview { questionKey: string; type: QuestionType; prompt: string; response: string | null; answer: string; options: string[]; isCorrect: boolean; selfAssessed: boolean; explanation: string | null; explanationHindi: string | null }
export interface QuizReview { attempt: QuizHistoryItem; responses: QuizResponseReview[] }
export interface TopicStat { topic: string; title: string; answered: number; correct: number; percent: number }
export interface QuizStats { attempts: number; answered: number; correct: number; topics: TopicStat[]; types: { type: QuestionType; answered: number; correct: number; percent: number }[]; weeks: { week: string; answered: number; percent: number }[] }
export interface DailySection { key: string; title: string; hindiTitle: string; quizKey: string; questions: Question[]; passage: Passage | null; completed: boolean; score: number | null; maxScore: number | null }
export interface DailyPractice { date: string; difficulty: Difficulty; level: CefrLevel; sections: DailySection[] }
export interface DailyDay { date: string; completed: number; total: number }
export interface RevisionItem { itemType: 'question' | 'word'; itemKey: string; topic: string | null; dueDate: string; repetitions: number; lapses: number; question: Question | null; word: { id: string; term: string; hindiMeaning: string | null; englishMeaning: string | null; example: string | null } | null }
export interface Recommendation { kind: string; title: string; reason: string; link: string }
export interface RevisionSummary { today: string; dueToday: number; scheduled: number; next14Days: number[]; due: RevisionItem[]; weakTopics: TopicStat[]; recommendations: Recommendation[]; passages: Passage[] }
export interface AdminQuestion { key: string; type: QuestionType; topic: string; level: CefrLevel; difficulty: Difficulty; prompt: string; source: string; isActive: boolean; answered: number; percent: number }

// ---------- Phase 4: speaking, pronunciation, listening ----------
export interface SpeechCapabilities { aiTutor: boolean; aiModel: string | null; grammarChecker: 'languagetool' | 'basic'; serverRecognition: boolean; serverVoice: boolean; browserRecognitionAllowed: boolean }
export interface ScenarioSummary { slug: string; kind: 'tutor' | 'roleplay' | 'interview'; category: string; title: string; hindiTitle: string; level: CefrLevel; audience: string; description: string; hindiDescription: string }
export interface Scenario extends ScenarioSummary { learnerRole: string; goal: string; usefulPhrases: { en: string; hi: string }[]; vocabulary: { word: string; hi: string }[]; evaluationFocus: string[] }
export interface GrammarIssue { offset: number; length: number; message: string; messageHindi: string | null; replacements: string[]; category: string; ruleId: string }
export interface GrammarCheck { source: 'languagetool' | 'basic'; issues: GrammarIssue[]; corrected: string }
export interface MessageFeedback { corrected: string | null; explanation: string | null; explanationHindi: string | null; alternatives: string[]; vocabulary: { word: string; meaning: string }[]; issues: GrammarIssue[]; grammarSource: string }
export interface SpeakingMessage { id: number; role: 'tutor' | 'learner'; text: string; inputMode: string | null; createdAt: string; feedback: MessageFeedback | null }
export interface SpeakingMetrics { learnerTurns: number; words: number; averageWordsPerTurn: number; vocabularyVarietyPercent: number; grammarIssues: number; issuesPer100Words: number; fillerWords: number; wordsPerMinute: number | null; commonIssues: string[] }
export interface AiEvaluation { grammar: number; sentenceStructure: number; vocabulary: number; relevance: number; strengths: string[]; improvements: string[]; summary: string; summaryHindi: string | null }
export interface SpeakingAssessment { source: 'measured' | 'ai'; metrics: SpeakingMetrics; ai: AiEvaluation | null; createdAt: string }
export interface SpeakingSession { id: string; scenario: Scenario; engine: string; startedAt: string; endedAt: string | null; messages: SpeakingMessage[]; assessment: SpeakingAssessment | null }
export interface SpeakingSessionSummary { id: string; scenarioSlug: string; title: string; kind: string; engine: string; startedAt: string; endedAt: string | null; learnerTurns: number }
export interface ReplyResponse { learner: SpeakingMessage; tutor: SpeakingMessage; engine: string; notice: string | null }
export interface RecognisedWord { word: string; conf: number; start: number; end: number }
export interface Transcription { text: string; words: RecognisedWord[]; seconds: number; engine: string }
export interface PronunciationSet { slug: string; title: string; hindiTitle: string; level: CefrLevel; focus: string; tip: string; tipHindi: string; items: { text: string; ipa: string | null; hint: string | null; hindiHint: string | null }[] }
export interface PronunciationResult { tokens: { word: string; status: 'correct' | 'missing' | 'extra' }[]; expectedWords: number; matchedWords: number; accuracyPercent: number; unsureWords: string[]; grammar: GrammarCheck | null; note: string }
export interface PronunciationHistoryItem { expected: string; recognised: string; accuracyPercent: number; engine: string; createdAt: string }
export interface ListeningSummary { slug: string; title: string; category: string; level: CefrLevel; questions: number }
export interface ListeningExercise { slug: string; title: string; category: string; level: CefrLevel; hindiSummary: string | null; lines: { speaker: string; text: string }[]; questions: Question[]; quizKey: string }

// ---------- Phase 5: games & kids ----------
export interface GameLevelProgress { level: number; bestScore: number; bestStars: number; plays: number }
export interface GameInfo { slug: string; number: number; title: string; hindiTitle: string; description: string; engine: string; audience: string; maxLevel: number; unlockedLevel: number; plays: number; levels: GameLevelProgress[] }
export interface Achievement { key: string; emoji: string; title: string; hindiTitle: string; description: string; earnedAt: string | null }
export interface GameHistoryItem { id: string; game: string; title: string; level: number; score: number; stars: number; correct: number; total: number; durationSeconds: number | null; playedAt: string }
export interface GamesOverview { games: GameInfo[]; achievements: Achievement[]; recent: GameHistoryItem[]; totalPlays: number }
export interface GameWord { word: string; hindi: string | null; definition: string | null; example: string | null; synonyms: string[]; antonyms: string[]; partOfSpeech: string | null }
export interface GamePicture { word: string; emoji: string; hindi: string; sentence: string; theme: string }
export interface KidStory { slug: string; title: string; hindiTitle: string; ages: string; emoji: string; pages: { emoji: string; text: string; hindi: string }[]; questions: { question: string; options: string[]; answer: number }[] }
export interface GameData { game: string; level: number; from: CefrLevel; to: CefrLevel; seed: number; words: GameWord[]; questions: Question[]; pictures: GamePicture[]; stories: KidStory[] }
export interface KidLine { en: string; hi: string }
export interface KidTheme { slug: string; title: string; hindiTitle: string; emoji: string; ages: string; items: { word: string; emoji: string; hindi: string; sentence: string; color?: string; shape?: string }[]; pictureGames?: boolean }
export interface KidsContent { mascot: { name: string; hindiName: string; kind: string; greetings: KidLine[]; praise: KidLine[]; encourage: KidLine[] }; themes: KidTheme[]; stories: KidStory[]; stickers: { slug: string; emoji: string; name: string; stars: number }[] }
export interface KidMission { key: string; title: string; hindiTitle: string; emoji: string; link: string; target: number; progress: number; done: boolean }
export interface KidsToday { date: string; totalStars: number; todayStars: number; missions: KidMission[]; unlockedStickers: string[]; learnedThemes: string[]; finishedStories: string[] }
export interface ChildReport { childId: string; displayName: string; totalStars: number; starsLast7Days: number[]; minutesLast7Days: number; missionDaysLast14: number; games: { game: string; title: string; plays: number; bestStars: number; lastPlayed: string }[]; achievements: Achievement[]; learnedThemes: string[]; finishedStories: string[]; quizzesLast7Days: number; lessonsCompleted: number; recent: Activity[] }

// ---------- Phase 6: news, translation, writing ----------
export interface NewsListItem { id: number; category: string; title: string; source: string; publishedAt: string; snippet: string | null; hasExplanation: boolean; ageDays: number }
export interface NewsArticle { id: number; category: string; title: string; link: string; source: string; publishedAt: string; snippet: string | null; simpleEnglish: string | null; hindiExplanation: string | null; aiModel: string | null; vocabulary: { word: string; hindi: string | null; example: string | null }[]; quiz: Question[]; quizKey: string; ageDays: number }
export interface NewsFeed { id: number; url: string; sourceName: string; category: string; isEnabled: boolean; note: string | null; lastFetchedAt: string | null; lastError: string | null; articles: number }
export interface Translation { direction: 'hi-en' | 'en-hi'; input: string; translation: string | null; natural: string | null; alternatives: string[]; tense: string | null; tenseHint: string | null; structure: string; grammar: string | null; words: { word: string; meaning: string; partOfSpeech: string | null }[]; phrasebook: { source: string; target: string; similarity: number }[]; source: 'ai' | 'phrasebook'; note: string }
export interface WritingSubmission { id: string; taskKey: string | null; category: string; text: string; words: number; grammarIssues: number; grammarSource: string; createdAt: string }
export interface PassageSummary { slug: string; title: string; level: CefrLevel; words: number }

// ---------- Phase 7: assessment, gamification, reports ----------
export interface FluencySection { skill: string; title: string; questions: Question[]; passage: Passage | null; listening: ListeningExercise | null }
export interface FluencyTest { level: CefrLevel; sections: FluencySection[] }
export interface SkillScore { skill: string; score: number | null; basis: string; correct: number; total: number }
export interface FluencyResult { id: string; takenAt: string; assessedAt: CefrLevel; overall: number; estimatedLevel: CefrLevel; skills: SkillScore[]; strong: string[]; weak: string[]; suggestions: Recommendation[]; previous: { takenAt: string; overall: number; skills: Record<string, number | null> } | null; disclaimer: string; recommendedLessons: Recommendation[] | null }
export interface ChallengeDay { day: number; theme: string; unlocksOn: string; unlocked: boolean; done: boolean; tasks: { kind: string; title: string; link: string; done: boolean }[] }
export interface ProgramSummary { slug: string; days: number; title: string; hindiTitle: string; description: string; enrolled: boolean; startedOn: string | null; daysDone: number; completedOn: string | null }
export interface Program { summary: ProgramSummary; days: ChallengeDay[] }
export interface PeriodChallenge { key: string; title: string; period: string; target: number; progress: number; done: boolean; ends: string }
export interface Milestone { key: string; title: string; emoji: string; target: number; value: number; reached: boolean }
export interface Gamification { programs: ProgramSummary[]; weekly: PeriodChallenge[]; monthly: PeriodChallenge[]; milestones: Milestone[] }
export interface Leaderboard { period: string; optedIn: boolean; canOptIn: boolean; myXp: number; rows: { rank: number; displayName: string; xp: number; isMe: boolean }[] }
export interface Certificate { key: string; title: string; description: string; earnedOn: string; code: string; name: string }
export interface Report { period: string; from: string; to: string; xp: number; previousXp: number; activeDays: number; minutes: number; lessonsCompleted: number; quizzesTaken: number; accuracyPercent: number; previousAccuracyPercent: number | null; skills: { skill: string; answered: number; percent: number }[]; wordsSaved: number; speakingSessions: number; writingPieces: number; readingDone: number; listeningDone: number; gamesPlayed: number; dailyPracticeDays: number; achievementsEarned: Achievement[]; daily: DailyXpPoint[] }
export interface AdminUserStats { id: string; displayName: string; role: string; lastActive: string | null; xpThisWeek: number; totalXp: number; streak: number; lessons: number; quizzes: number; accuracy: number | null; speakingSessions: number; games: number; words: number }

// ------------------------------------------------------------------ My Learning Journey (Level → Chapter → Session)
export type JourneyStatus = 'completed' | 'current' | 'available' | 'locked' | 'coming-soon'
export interface JourneyFill { id: string; sentence: string; answer: string; accept?: string[]; hint?: string; explanation: string }
export interface JourneyBuild { id: string; words: string[]; answer: string; accept?: string[]; explanation: string }
export interface JourneyTranslate { id: string; hi: string; answer: string; accept?: string[]; explanation: string }
export interface JourneyMistake { wrong: string; right: string; en: string; hi: string }
export interface JourneySession {
  id: string; number: number; kind: 'session' | 'assessment'; title: string; hindiTitle: string; minutes?: number
  objective?: EnHi; explanation?: EnHi; rules?: EnHi[]; formula?: EnHi[]; sections?: LessonSection[]; examples?: EnHi[]
  mistakes?: JourneyMistake[]; fill?: JourneyFill[]; mcq?: Mcq[]; build?: JourneyBuild[]; translate?: JourneyTranslate[]
  speak?: EnHi[]; test: Mcq[]; summary?: EnHi[]; related?: { lessons?: string[]; grammar?: string[] }
}
export interface JourneyCard {
  id: string; number: number; title: string; hindiTitle: string; kind: 'session' | 'assessment'; minutes: number | null
  ready: boolean; status: JourneyStatus; bestScore: number | null; attempts: number; bookmarked: boolean; markedRevision: boolean
  level: number; chapterId: string
}
export interface JourneyChapter { id: string; title: string; hindiTitle: string; sessions: JourneyCard[] }
export interface JourneyLevel { level: number; slug: string; title: string; hindiTitle: string; cefr: string; description: string; hindiDescription: string; chapters: JourneyChapter[]; completed: number; total: number; ready: number }
export interface JourneyOverview {
  passMark: number; requirePractice: boolean; unlockAll: boolean
  levels: JourneyLevel[]; current: JourneyCard | null; completed: number; totalReady: number; totalAll: number; percent: number
  pending: number; locked: number; recentScores: { id: string; number: number; title: string; percent: number; passed: boolean; at: string }[]
}
export interface JourneyAttempt { id: string; sessionId: string; score: number; max: number; percent: number; passed: boolean; at: string; wrong: { id: string; question: string; picked: string | null; answer: string }[] }
export interface JourneyProgress { learnedAt: string | null; practiceDoneAt: string | null; practiceCorrect: number | null; practiceTotal: number | null; bestScore: number | null; passedAt: string | null; attempts: JourneyAttempt[] }
export interface JourneySessionView {
  session: JourneySession; card: JourneyCard; progress: JourneyProgress; passMark: number; requirePractice: boolean
  level: { level: number; title: string; hindiTitle: string }; chapter: { id: string; title: string; hindiTitle: string }
  prev: JourneyCard | null; next: JourneyCard | null
  /** What the previous session taught (its summary), shown as a quick recap before the lesson. */
  recap?: { number: number; title: string; points: EnHi[] } | null
}
export interface JourneyAttemptResult { attempt: JourneyAttempt; passed: boolean; completed: boolean; passMark: number; results: { id: string; picked: number | null; correct: boolean }[]; next: JourneyCard | null }
export interface JourneySettings { passMark: number; requirePractice: boolean; unlockAll: boolean }
export interface JourneyUserProgress { userId: string; displayName: string; role: string; completed: number; current: { number: number; title: string } | null; lastAt: string | null; averageBest: number | null; attempts: number }
export interface JourneyDashboard { current: JourneyCard | null; levelTitle: string | null; chapterTitle: string | null; completed: number; totalReady: number; totalAll: number; percent: number; lastScore: number | null }
