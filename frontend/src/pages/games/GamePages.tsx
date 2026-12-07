import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Award, History, Lock, Play, RotateCcw, Star, Trophy } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { fetchAndCache, useCachedApi } from '../../features/learn/offline'
import { starsFor, submitScore, type RoundResult } from '../../features/games/games'
import type { GameData, GameInfo, GamesOverview, Question } from '../../services/types'
import { Badge, Button, Card, ErrorState, PageHeader, Skeleton, cx, formatDateTime } from '../../components/ui'
import { Mascot } from '../../components/Mascot'
import { BackLink, HindiToggle, useHindi } from '../practice/parts'
import { OfflineNote } from '../learn/GrammarPages'
import { QuizRunner } from '../quiz/QuizRunner'
import { ADULT_EXTRA, AdultExtraGame } from './MoreAdultGames'
import { ChoiceEngine, GuessEngine, MatchEngine, MemoryEngine, MistakeEngine, ScrambleEngine, SpellingEngine, StoryEngine, TilesEngine, TypedRaceEngine, WordSearchEngine, type EngineProps } from './engines'

const LEVEL_NAMES = ['Starter', 'Explorer', 'Achiever', 'Expert', 'Master']
export const GAME_EMOJI: Record<string, string> = {
  idioms: '🗣️', 'phrasal-verbs': '🧷', 'preposition-pop': '📍', 'article-check': '🅰️', 'confusing-words': '🤔', 'word-rescue': '🛟', 'sentence-sprint': '⌨️',
  'word-guessing': '🔤', 'picture-matching': '🖼️', 'word-scramble': '🔀', 'sentence-formation': '🧱', 'spelling-challenge': '🐝',
  'grammar-battle': '⚔️', 'vocabulary-challenge': '📘', 'fill-blanks-race': '🏁', 'memory-cards': '🃏', 'synonym-antonym': '⚖️',
  'word-search': '🔍', 'daily-english-challenge': '📅', 'listening-guess': '👂', 'complete-the-sentence': '✍️', 'cartoon-story-quiz': '🦜',
  'correct-the-sentence': '🩹', 'missing-word': '🧩', 'sentence-rearrangement': '🔁', 'vocabulary-speed-test': '⚡', 'grammar-treasure-hunt': '🗺️',
  'kids-cards': '🖼️', 'kids-picture-quiz': '❓', 'kids-matching': '🧩', 'kids-drag-drop': '✋', 'kids-story': '📖', 'kids-draw': '🖌️', 'kids-colouring': '🖍️', 'kids-trace': '✏️', 'kids-bubble-pop': '🫧', 'kids-odd-one-out': '🔍', 'kids-first-letter': '🔤', 'kids-counting': '🔢', 'kids-tables': '✖️', 'kids-count-write': '📝', 'kids-colour-match': '🎨', 'kids-shape-hunt': '🔷', 'kids-animal-sounds': '🐮', 'kids-missing-letter': '🔡', 'kids-spell-it': '🧩', 'kids-memory': '🃏', 'kids-what-next': '➡️',
}

export function Stars({ n, size = 'h-4 w-4' }: { n: number; size?: string }) {
  return <span className="inline-flex" aria-label={`${n} of 3 stars`}>{[0, 1, 2].map((i) => <Star key={i} className={cx(size, i < n ? 'fill-amber-400 text-amber-400' : 'text-slate-300 dark:text-slate-600')} />)}</span>
}

export function GamesHubPage() {
  const state = useCachedApi<GamesOverview>('/api/games')
  const hindi = useHindi()
  const o = state.data
  const games = o?.games.filter((g) => g.audience !== 'kids') ?? []
  return (
    <div>
      <PageHeader title="Games" subtitle={<>{games.length || 27} games to practise words, grammar, idioms, spelling, typing and listening — with levels, stars and achievements.{hindi.show && <span className="block" lang="hi">खेल-खेल में अंग्रेज़ी सीखिए।</span>}</>} actions={<HindiToggle {...hindi} />} />
      {state.fromCache && !state.loading && <OfflineNote />}
      {state.error && <ErrorState message={state.error} onRetry={state.retry} />}
      {!o && !state.error && <Skeleton className="h-64" />}
      {o && (
        <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {games.map((g) => {
              const best = Math.max(0, ...g.levels.map((l) => l.bestStars))
              return (
                <Link key={g.slug} to={`/games/${g.slug}`} className="group">
                  <Card className="h-full transition group-hover:-translate-y-0.5 group-hover:shadow-md">
                    <div className="flex items-start gap-3">
                      <span className="text-3xl" aria-hidden>{GAME_EMOJI[g.slug]}</span>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">{g.number}. {g.title}</p>
                        {hindi.show && <p className="text-xs text-slate-500" lang="hi">{g.hindiTitle}</p>}
                        <p className="mt-1 text-sm text-slate-500">{g.description}</p>
                        <div className="mt-2 flex items-center gap-2 text-xs text-slate-500"><Stars n={best} /><span>Level {g.unlockedLevel}/{g.maxLevel}</span>{g.plays > 0 && <span>· {g.plays} played</span>}</div>
                      </div>
                    </div>
                  </Card>
                </Link>
              )
            })}
          </div>
          <aside className="space-y-4">
            <Card>
              <p className="flex items-center gap-2 font-semibold"><Award className="h-5 w-5 text-amber-500" />Achievements</p>
              <div className="mt-3 grid grid-cols-4 gap-2">
                {o.achievements.map((a) => (
                  <div key={a.key} title={`${a.title} — ${a.description}`} className={cx('flex aspect-square items-center justify-center rounded-xl text-2xl', a.earnedAt ? 'bg-amber-100 dark:bg-amber-900/30' : 'bg-slate-100 opacity-40 grayscale dark:bg-slate-800')}
                    aria-label={`${a.title}: ${a.earnedAt ? 'earned' : 'not yet'}`}>{a.emoji}</div>
                ))}
              </div>
              <p className="mt-2 text-xs text-slate-500">{o.achievements.filter((a) => a.earnedAt).length} of {o.achievements.length} earned · hover or long-press for details</p>
            </Card>
            <Card>
              <p className="flex items-center gap-2 font-semibold"><History className="h-5 w-5" />Recent games</p>
              {o.recent.length === 0 ? <p className="mt-2 text-sm text-slate-500">Your scores appear here.</p> : (
                <ul className="mt-2 space-y-1.5 text-sm">{o.recent.slice(0, 10).map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-2"><span className="min-w-0 truncate">{r.title} · L{r.level}</span><span className="flex shrink-0 items-center gap-1"><Stars n={r.stars} size="h-3 w-3" /><span className="text-xs text-slate-500">{formatDateTime(r.playedAt)}</span></span></li>
                ))}</ul>
              )}
            </Card>
          </aside>
        </div>
      )}
    </div>
  )
}

/** Picks the engine for a game. */
export function GameEngine(props: EngineProps & { onQuizFinish?: (r: RoundResult) => void }) {
  const { slug, data, hindi } = props
  if (slug === 'daily-english-challenge') {
    return <QuizRunner hindi={hindi} submit={false} exitLabel="See my stars"
      set={{ quizKey: `game/daily/${data.seed}`, mode: 'game', title: 'Daily English Challenge', timeLimitSeconds: 300, instantFeedback: true, questions: data.questions as Question[], passages: [] }}
      onSaved={(r) => props.onFinish({ score: r.score * 100, maxScore: r.max * 100, correct: r.score, total: r.max })} onExit={() => {}} />
  }
  switch (slug) {
    case 'word-guessing': return <GuessEngine {...props} />
    case 'word-scramble': return <ScrambleEngine {...props} />
    case 'spelling-challenge': return <SpellingEngine {...props} />
    case 'fill-blanks-race': return <TypedRaceEngine {...props} />
    case 'sentence-formation': case 'sentence-rearrangement': return <TilesEngine {...props} />
    case 'memory-cards': return <MemoryEngine {...props} />
    case 'picture-matching': return <MatchEngine {...props} />
    case 'word-search': return <WordSearchEngine {...props} />
    case 'correct-the-sentence': return <MistakeEngine {...props} />
    case 'cartoon-story-quiz': return <StoryEngine {...props} mascot={<div className="mt-4 flex justify-center"><Mascot size={64} /></div>} />
    default: return <ChoiceEngine {...props} />
  }
}

export function GamePlayPage() {
  const { slug = '' } = useParams()
  const { engine } = useAuth()
  const toast = useToast()
  const hindi = useHindi()
  const overview = useCachedApi<GamesOverview>('/api/games')
  const info: GameInfo | undefined = overview.data?.games.find((g) => g.slug === slug)
  const [level, setLevel] = useState<number | null>(null)
  const [data, setData] = useState<GameData | null>(null)
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<RoundResult | null>(null)
  const [round, setRound] = useState(0)
  const started = useRef(Date.now())

  useEffect(() => { if (info && level === null) setLevel(info.unlockedLevel) }, [info, level])

  const start = async (lv: number) => {
    setLevel(lv); setResult(null); setLoading(true)
    if (ADULT_EXTRA.has(slug)) {   // these games build their rounds on the device
      setData({ game: slug, level: lv, from: 'A1', to: 'C1', seed: Date.now(), words: [], questions: [], pictures: [], stories: [] })
      setRound((r) => r + 1); started.current = Date.now(); setLoading(false); return
    }
    try {
      const path = `/api/games/${slug}/data?level=${lv}`
      let d: GameData
      try { d = await fetchAndCache<GameData>(engine, path) }
      catch {
        const cached = engine ? await engine.store.getContent(path) : undefined
        if (!cached) throw new Error('You are offline and this level has not been played on this device before.')
        d = cached.data as GameData
      }
      setData(d); setRound((r) => r + 1); started.current = Date.now()
    } catch (e) { toast((e as Error).message, 'error') }
    finally { setLoading(false) }
  }

  const finish = async (r: RoundResult) => {
    setResult(r)
    if (engine && level) {
      try { await submitScore(engine, slug, level, r, (Date.now() - started.current) / 1000) }
      catch { toast('Could not save the score on this device', 'error') }
    }
  }

  if (overview.error) return <ErrorState message={overview.error} onRetry={overview.retry} />
  if (!info) return <Skeleton className="h-64" />
  const stars = result ? starsFor(result.correct, result.total) : 0
  const unlockedNext = result && level && level < info.maxLevel && level === info.unlockedLevel && stars >= 2

  return (
    <div>
      <BackLink to="/games">All games</BackLink>
      <PageHeader title={<span className="flex items-center gap-2"><span aria-hidden>{GAME_EMOJI[slug]}</span>{info.title}</span>}
        subtitle={<>{info.description}{hindi.show && <span className="block" lang="hi">{info.hindiTitle}</span>}</>} actions={<HindiToggle {...hindi} />} />

      {!data || result ? (
        <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
          <div>
            {result && (
              <Card className="mb-5 text-center">
                <Mascot size={80} mood={stars >= 2 ? 'cheer' : 'think'} className="mx-auto" />
                <div className="mt-2 flex justify-center"><Stars n={stars} size="h-8 w-8" /></div>
                <p className="mt-2 text-3xl font-bold">{Math.round(result.score)} points</p>
                <p className="text-sm text-slate-500">{result.correct} of {result.total} right</p>
                {unlockedNext && <p className="mt-2 font-semibold text-emerald-600">🔓 Level {level! + 1} unlocked!</p>}
                {stars < 2 && level === info.unlockedLevel && level < info.maxLevel && <p className="mt-2 text-sm text-slate-500">Get two stars to unlock the next level.</p>}
                <div className="mt-4 flex justify-center gap-2">
                  <Button variant="secondary" onClick={() => void start(level!)}><RotateCcw className="h-4 w-4" />Play again</Button>
                  {unlockedNext && <Button onClick={() => void start(level! + 1)}><Play className="h-4 w-4" />Next level</Button>}
                </div>
              </Card>
            )}
            <Card>
              <p className="font-semibold">Choose a level</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {info.levels.map((l) => {
                  const unlocked = l.level <= Math.max(info.unlockedLevel, unlockedNext ? level! + 1 : 0)
                  return (
                    <button key={l.level} disabled={!unlocked || loading} onClick={() => void start(l.level)}
                      className={cx('flex items-center justify-between rounded-xl px-4 py-3 text-left ring-1', unlocked ? 'ring-slate-200 hover:bg-slate-50 dark:ring-slate-700 dark:hover:bg-slate-800' : 'cursor-not-allowed opacity-50 ring-slate-200 dark:ring-slate-800')}>
                      <span><span className="block font-medium">Level {l.level} · {LEVEL_NAMES[l.level - 1]}</span><span className="text-xs text-slate-500">{l.plays ? `Best ${l.bestScore} points` : unlocked ? 'Not played yet' : 'Locked'}</span></span>
                      {unlocked ? <Stars n={l.bestStars} /> : <Lock className="h-4 w-4 text-slate-400" />}
                    </button>
                  )
                })}
              </div>
              {loading && <p className="mt-2 text-sm text-slate-500">Loading…</p>}
            </Card>
          </div>
          <aside>
            <Card className="text-sm">
              <p className="flex items-center gap-2 font-semibold"><Trophy className="h-4 w-4 text-amber-500" />How it works</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-600 dark:text-slate-300">
                <li>Stars: ★ 40% right, ★★ 70%, ★★★ 90%.</li>
                <li>Two stars unlock the next level.</li>
                <li>Each game gives XP (up to 40 XP a day from games).</li>
                <li>Played offline? Your score syncs when you're back online.</li>
              </ul>
              <Badge tone="brand">{info.plays} played</Badge>
            </Card>
          </aside>
        </div>
      ) : (
        <div className="mx-auto max-w-3xl">
          <div className="mb-3 flex items-center justify-between text-sm"><span className="font-medium">Level {level} · {LEVEL_NAMES[(level ?? 1) - 1]}</span><button onClick={() => setData(null)} className="text-slate-500 hover:text-brand-600">Quit</button></div>
          {ADULT_EXTRA.has(slug)
            ? <AdultExtraGame key={round} slug={slug} level={level ?? 1} hindi={hindi.show} onFinish={(r) => void finish(r)} />
            : <GameEngine key={round} slug={slug} data={data} level={level ?? 1} hindi={hindi.show} onFinish={(r) => void finish(r)} />}
        </div>
      )}
    </div>
  )
}
