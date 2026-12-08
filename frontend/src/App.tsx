import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import { useTheme } from './context/ThemeContext'
import { AppLayout } from './layouts/AppLayout'
import { Spinner } from './components/ui'
import { LoginPage } from './pages/auth/LoginPage'
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage'
import { RegisterPage } from './pages/auth/RegisterPage'
import { ForceChangePasswordPage } from './pages/auth/ForceChangePasswordPage'

// Less-used screens are split into their own chunks to keep the first load small on mobile data.
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })))
const OnboardingPage = lazy(() => import('./pages/OnboardingPage').then((m) => ({ default: m.OnboardingPage })))
const VocabularyPage = lazy(() => import('./pages/VocabularyPage').then((m) => ({ default: m.VocabularyPage })))
const ProfilePage = lazy(() => import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })))
const AdminPage = lazy(() => import('./pages/AdminPage').then((m) => ({ default: m.AdminPage })))
const ChildrenPage = lazy(() => import('./pages/ChildrenPage').then((m) => ({ default: m.ChildrenPage })))
const PracticeHubPage = lazy(() => import('./pages/practice/PracticeHubPage').then((m) => ({ default: m.PracticeHubPage })))
const PracticeSectionPage = lazy(() => import('./pages/practice/PracticeHubPage').then((m) => ({ default: m.PracticeSectionPage })))
const InterviewPage = lazy(() => import('./pages/practice/InterviewPage').then((m) => ({ default: m.InterviewPage })))
const PhrasesPage = lazy(() => import('./pages/practice/PhrasesPage').then((m) => ({ default: m.PhrasesPage })))
const RepliesPage = lazy(() => import('./pages/practice/RepliesPage').then((m) => ({ default: m.RepliesPage })))
const LearnPage = lazy(() => import('./pages/learn/LearnPages').then((m) => ({ default: m.LearnPage })))
const LessonPage = lazy(() => import('./pages/learn/LearnPages').then((m) => ({ default: m.LessonPage })))
const MistakesPage = lazy(() => import('./pages/extras/PracticePlusPages').then((m) => ({ default: m.MistakesPage })))
const DiaryPage = lazy(() => import('./pages/extras/PracticePlusPages').then((m) => ({ default: m.DiaryPage })))
const WritingChallengePage = lazy(() => import('./pages/extras/PracticePlusPages').then((m) => ({ default: m.WritingChallengePage })))
const WordsTodayPage = lazy(() => import('./pages/extras/PracticePlusPages').then((m) => ({ default: m.WordsTodayPage })))
const CoachPage = lazy(() => import('./pages/extras/PracticePlusPages').then((m) => ({ default: m.CoachPage })))
const ScorecardPage = lazy(() => import('./pages/extras/PracticePlusPages').then((m) => ({ default: m.ScorecardPage })))
const FamilyPage = lazy(() => import('./pages/extras/PracticePlusPages').then((m) => ({ default: m.FamilyPage })))
const CalendarPage = lazy(() => import('./pages/extras/PracticePlusPages').then((m) => ({ default: m.CalendarPage })))
const StoriesPage = lazy(() => import('./pages/extras/PracticePlusPages').then((m) => ({ default: m.StoriesPage })))
const BranchStoryPage = lazy(() => import('./pages/extras/PracticePlusPages').then((m) => ({ default: m.StoryPage })))
const SkillsLabPage = lazy(() => import('./pages/extras/SkillsLab').then((m) => ({ default: m.SkillsLabPage })))
const JourneyPage = lazy(() => import('./pages/journey/JourneyPages').then((m) => ({ default: m.JourneyPage })))
const JourneySessionPage = lazy(() => import('./pages/journey/JourneyPages').then((m) => ({ default: m.JourneySessionPage })))
const GrammarListPage = lazy(() => import('./pages/learn/GrammarPages').then((m) => ({ default: m.GrammarListPage })))
const GrammarTopicPage = lazy(() => import('./pages/learn/GrammarPages').then((m) => ({ default: m.GrammarTopicPage })))
const DictionaryPage = lazy(() => import('./pages/learn/DictionaryPages').then((m) => ({ default: m.DictionaryPage })))
const DictionaryWordPage = lazy(() => import('./pages/learn/DictionaryPages').then((m) => ({ default: m.DictionaryWordPage })))
const DailyPracticePage = lazy(() => import('./pages/quiz/DailyPracticePage').then((m) => ({ default: m.DailyPracticePage })))
const QuizCenterPage = lazy(() => import('./pages/quiz/QuizCenterPage').then((m) => ({ default: m.QuizCenterPage })))
const RevisionPage = lazy(() => import('./pages/quiz/RevisionPage').then((m) => ({ default: m.RevisionPage })))
const SpeakingHubPage = lazy(() => import('./pages/speak/SpeakingPages').then((m) => ({ default: m.SpeakingHubPage })))
const SpeakingSessionPage = lazy(() => import('./pages/speak/SpeakingPages').then((m) => ({ default: m.SpeakingSessionPage })))
const PronunciationPage = lazy(() => import('./pages/speak/PronunciationAndListening').then((m) => ({ default: m.PronunciationPage })))
const ListeningListPage = lazy(() => import('./pages/speak/PronunciationAndListening').then((m) => ({ default: m.ListeningListPage })))
const ListeningExercisePage = lazy(() => import('./pages/speak/PronunciationAndListening').then((m) => ({ default: m.ListeningExercisePage })))
const GamesHubPage = lazy(() => import('./pages/games/GamePages').then((m) => ({ default: m.GamesHubPage })))
const GamePlayPage = lazy(() => import('./pages/games/GamePages').then((m) => ({ default: m.GamePlayPage })))
const KidsHomePage = lazy(() => import('./pages/kids/KidsPages').then((m) => ({ default: m.KidsHomePage })))
const KidsThemePage = lazy(() => import('./pages/kids/KidsPages').then((m) => ({ default: m.KidsThemePage })))
const KidsPlayPage = lazy(() => import('./pages/kids/KidsPages').then((m) => ({ default: m.KidsPlayPage })))
const KidsStoriesPage = lazy(() => import('./pages/kids/KidsPages').then((m) => ({ default: m.KidsStoriesPage })))
const KidsStoryPage = lazy(() => import('./pages/kids/KidsPages').then((m) => ({ default: m.KidsStoryPage })))
const KidsDrawPage = lazy(() => import('./pages/kids/CreativePages').then((m) => ({ default: m.KidsDrawPage })))
const KidsColourPage = lazy(() => import('./pages/kids/CreativePages').then((m) => ({ default: m.KidsColourPage })))
const KidsDrawingsPage = lazy(() => import('./pages/kids/CreativePages').then((m) => ({ default: m.KidsDrawingsPage })))
const KidsTracePage = lazy(() => import('./pages/kids/CreativePages').then((m) => ({ default: m.KidsTracePage })))
const MoreKidsGamePage = lazy(() => import('./pages/kids/MoreKidsGames').then((m) => ({ default: m.MoreKidsGamePage })))
const KidsNumbersPage = lazy(() => import('./pages/kids/NumberPages').then((m) => ({ default: m.KidsNumbersPage })))
const KidsTablesPage = lazy(() => import('./pages/kids/NumberPages').then((m) => ({ default: m.KidsTablesPage })))
const KidsCountWritePage = lazy(() => import('./pages/kids/NumberPages').then((m) => ({ default: m.KidsCountWritePage })))
const KidsRewardsPage = lazy(() => import('./pages/kids/KidsPages').then((m) => ({ default: m.KidsRewardsPage })))
const NewsPage = lazy(() => import('./pages/phase6/Phase6Pages').then((m) => ({ default: m.NewsPage })))
const NewsArticlePage = lazy(() => import('./pages/phase6/Phase6Pages').then((m) => ({ default: m.NewsArticlePage })))
const TranslatePage = lazy(() => import('./pages/phase6/Phase6Pages').then((m) => ({ default: m.TranslatePage })))
const ReadingWritingPage = lazy(() => import('./pages/phase6/Phase6Pages').then((m) => ({ default: m.ReadingWritingPage })))
const AcademyPage = lazy(() => import('./pages/phase6/Phase6Pages').then((m) => ({ default: m.AcademyPage })))
const AssessmentPage = lazy(() => import('./pages/phase7/Phase7Pages').then((m) => ({ default: m.AssessmentPage })))
const ChallengesPage = lazy(() => import('./pages/phase7/Phase7Pages').then((m) => ({ default: m.ChallengesPage })))
const ChallengeProgramPage = lazy(() => import('./pages/phase7/Phase7Pages').then((m) => ({ default: m.ChallengeProgramPage })))
const CertificatesPage = lazy(() => import('./pages/phase7/Phase7Pages').then((m) => ({ default: m.CertificatesPage })))
const CertificatePrintPage = lazy(() => import('./pages/phase7/Phase7Pages').then((m) => ({ default: m.CertificatePrintPage })))
const StoryPage = lazy(() => import('./pages/practice/StoryPage').then((m) => ({ default: m.StoryPage })))

function NotFound() {
  return (
    <div className="py-20 text-center">
      <p className="text-6xl font-bold text-brand-600">404</p>
      <p className="mt-2 text-slate-500">This page doesn't exist.</p>
      <Link to="/" className="mt-4 inline-block font-semibold text-brand-600">Go to dashboard</Link>
    </div>
  )
}

function Routed() {
  const { user, booting, isAdmin, offline } = useAuth()
  const { setTheme } = useTheme()
  // Adopt the theme saved in the profile when a user signs in.
  useEffect(() => { if (user) setTheme(user.profile.theme) }, [user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  if (booting) return <div className="flex h-full items-center justify-center"><Spinner label="Starting" /></div>

  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    )
  }
  if (user.mustChangePassword && !offline) return <ForceChangePasswordPage />
  if (!user.profile.onboardingCompleted && !offline) return <Suspense fallback={<Spinner />}><OnboardingPage /></Suspense>

  return (
    <Suspense fallback={<Spinner />}>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={user.roles.includes('Child') ? <KidsHomePage /> : <DashboardPage />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="news" element={<NewsPage />} />
          <Route path="news/:id" element={<NewsArticlePage />} />
          <Route path="translate" element={<TranslatePage />} />
          <Route path="reading-writing" element={<ReadingWritingPage />} />
          <Route path="academy" element={<AcademyPage />} />
          <Route path="assessment" element={<AssessmentPage />} />
          <Route path="challenges" element={<ChallengesPage />} />
          <Route path="challenges/:slug" element={<ChallengeProgramPage />} />
          <Route path="certificates" element={<CertificatesPage />} />
          <Route path="certificates/:key" element={<CertificatePrintPage />} />
          <Route path="games" element={<GamesHubPage />} />
          <Route path="games/:slug" element={<GamePlayPage />} />
          <Route path="kids" element={<KidsHomePage />} />
          <Route path="kids/theme/:slug" element={<KidsThemePage />} />
          <Route path="kids/play/:game" element={<KidsPlayPage />} />
          <Route path="kids/stories" element={<KidsStoriesPage />} />
          <Route path="kids/story/:slug" element={<KidsStoryPage />} />
          <Route path="kids/rewards" element={<KidsRewardsPage />} />
          <Route path="kids/draw" element={<KidsDrawPage />} />
          <Route path="kids/colour" element={<KidsColourPage />} />
          <Route path="kids/colour/:page" element={<KidsColourPage />} />
          <Route path="kids/drawings" element={<KidsDrawingsPage />} />
          <Route path="kids/trace" element={<KidsTracePage />} />
          <Route path="kids/game/:game" element={<MoreKidsGamePage />} />
          <Route path="kids/numbers" element={<KidsNumbersPage />} />
          <Route path="kids/tables" element={<KidsTablesPage />} />
          <Route path="kids/count-write" element={<KidsCountWritePage />} />
          <Route path="vocabulary" element={<VocabularyPage />} />
          <Route path="journey" element={<JourneyPage />} />
          <Route path="mistakes" element={<MistakesPage />} />
          <Route path="diary" element={<DiaryPage />} />
          <Route path="writing-challenge" element={<WritingChallengePage />} />
          <Route path="words-today" element={<WordsTodayPage />} />
          <Route path="coach" element={<CoachPage />} />
          <Route path="scorecard" element={<ScorecardPage />} />
          <Route path="family" element={<FamilyPage />} />
          <Route path="calendar" element={<CalendarPage />} />
          <Route path="stories" element={<StoriesPage />} />
          <Route path="stories/:slug" element={<BranchStoryPage />} />
          <Route path="skills-lab" element={<SkillsLabPage />} />
          <Route path="journey/session/:id" element={<JourneySessionPage />} />
          <Route path="learn" element={<LearnPage />} />
          <Route path="learn/:slug" element={<LessonPage />} />
          <Route path="speak" element={<SpeakingHubPage />} />
          <Route path="speak/session/:id" element={<SpeakingSessionPage />} />
          <Route path="speak/pronunciation" element={<PronunciationPage />} />
          <Route path="listening" element={<ListeningListPage />} />
          <Route path="listening/:slug" element={<ListeningExercisePage />} />
          <Route path="daily" element={<DailyPracticePage />} />
          <Route path="quiz" element={<QuizCenterPage />} />
          <Route path="revision" element={<RevisionPage />} />
          <Route path="grammar" element={<GrammarListPage />} />
          <Route path="grammar/:slug" element={<GrammarTopicPage />} />
          <Route path="dictionary" element={<DictionaryPage />} />
          <Route path="dictionary/:word" element={<DictionaryWordPage />} />
          <Route path="practice" element={<PracticeHubPage />} />
          <Route path="practice/interview/:roleId" element={<InterviewPage />} />
          <Route path="practice/daily/:catId" element={<PhrasesPage key="daily" kind="daily" />} />
          <Route path="practice/family/:catId" element={<PhrasesPage key="family" kind="family" />} />
          <Route path="practice/replies/:catId" element={<RepliesPage />} />
          <Route path="practice/stories/:storyId" element={<StoryPage />} />
          <Route path="practice/:section" element={<PracticeSectionPage />} />
          <Route path="profile" element={<ProfilePage />} />
          {user.roles.includes('Parent') && <Route path="children" element={<ChildrenPage />} />}
          {isAdmin && <Route path="admin" element={<AdminPage />} />}
          <Route path="login" element={<Navigate to="/" replace />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  )
}

export function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
      <Routed />
    </BrowserRouter>
  )
}
