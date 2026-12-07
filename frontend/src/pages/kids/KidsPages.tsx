import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeft, Check, Gift, Home, Volume2 } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { api } from '../../services/api'
import { useCachedApi } from '../../features/learn/offline'
import { choices, shuffled, starsFor, submitScore, type RoundResult } from '../../features/games/games'
import { say, sayHindi, stopSaying } from '../../features/speech/speech'
import { ShapeIcon } from './ShapeIcon'
import type { GameData, KidLine, KidsContent, KidsToday, KidTheme } from '../../services/types'
import { ErrorState, Skeleton, cx } from '../../components/ui'
import { Mascot, SpeechBubble } from '../../components/Mascot'
import { MatchEngine, StoryEngine } from '../games/engines'
import { Stars } from '../games/GamePages'

/*
 * Kids Learning Zone: big buttons, pictures and sound, little reading needed for ages 4–7.
 * Everything a child does here is a short "activity" that earns stars (synced like game scores).
 */

const CONTENT = '/api/kids/content'
export const pick = (lines: KidLine[]) => lines[Math.floor(Math.random() * Math.max(1, lines.length))] ?? { en: 'Well done!', hi: 'शाबाश!' }

/** A picture: the emoji, or a real colour swatch for colour words. */
export function Pic({ item, className }: { item: { emoji: string; color?: string; shape?: string; word: string }; className?: string }) {
  if (item.shape) return <span className={className} aria-hidden><ShapeIcon shape={item.shape} /></span>
  if (item.color) return <span className={cx('inline-block aspect-square h-[1em] rounded-full border-4 border-white align-middle shadow-md', className)} style={{ background: item.color }} aria-hidden />
  return <span className={className} aria-hidden>{item.emoji}</span>
}
/** Picture games use one item per picture, so two answers never look the same (some items share a look-alike emoji). */
export const uniquePictures = <T extends { emoji: string; color?: string; shape?: string }>(items: T[]) => {
  const seen = new Set<string>()
  return items.filter((i) => { const k = i.color ?? i.shape ?? i.emoji; if (seen.has(k)) return false; seen.add(k); return true })
}
export const playableThemes = (c: KidsContent) => c.themes.filter((t) => t.slug !== 'alphabet' && t.pictureGames !== false).map((t) => ({ ...t, items: uniquePictures(t.items) }))

export function useKids() {
  const content = useCachedApi<KidsContent>(CONTENT)
  return content
}

export function useYoung() {
  const { user } = useAuth()
  return user?.profile.ageGroup === 'Age4To7'
}

export function KidsShell({ children, back = '/kids', title }: { children: ReactNode; back?: string | null; title?: string }) {
  useEffect(() => () => stopSaying(), [])
  return (
    <div className="-mx-4 -mt-6 min-h-[80vh] bg-gradient-to-b from-sky-100 via-amber-50 to-emerald-100 px-4 pb-10 pt-4 dark:from-slate-900 dark:via-slate-900 dark:to-slate-950 sm:-mx-6 sm:px-6">
      <div className="mx-auto max-w-4xl">
        <div className="mb-4 flex items-center justify-between gap-2">
          {back ? <Link to={back} className="inline-flex h-12 shrink-0 items-center gap-1.5 rounded-full bg-white px-3 text-lg font-bold shadow sm:gap-2 sm:px-4 dark:bg-slate-800"><ArrowLeft className="h-6 w-6" />Back</Link> : <span />}
          {title && <h1 className="line-clamp-2 min-w-0 flex-1 text-center text-lg font-extrabold leading-tight text-slate-800 [overflow-wrap:anywhere] dark:text-slate-100 sm:text-2xl">{title}</h1>}
          <Link to="/kids" className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white shadow dark:bg-slate-800" aria-label="Kids home"><Home className="h-6 w-6" /></Link>
        </div>
        {children}
      </div>
    </div>
  )
}

/** After an activity: stars, Mitthu cheers, results are saved (offline too). */
export function Finish({ game, result, onAgain, content }: { game: string; result: RoundResult; onAgain: () => void; content: KidsContent }) {
  const stars = starsFor(result.correct, result.total)
  const line = stars >= 2 ? pick(content.mascot.praise) : pick(content.mascot.encourage)
  useEffect(() => { void say(line.en) }, [line.en])
  return (
    <div className="flex flex-col items-center gap-4 py-6 text-center">
      <Mascot size={140} mood={stars >= 2 ? 'cheer' : 'think'} />
      <SpeechBubble>{line.en}<span className="block text-base font-normal" lang="hi">{line.hi}</span></SpeechBubble>
      <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring' }}><Stars n={stars} size="h-14 w-14" /></motion.div>
      <div className="flex gap-3">
        <button onClick={onAgain} className="h-14 rounded-full bg-white px-6 text-xl font-bold shadow dark:bg-slate-800">Play again</button>
        <Link to="/kids" className="flex h-14 items-center rounded-full bg-emerald-500 px-6 text-xl font-bold text-white shadow">Done</Link>
      </div>
      <span className="sr-only">{game}</span>
    </div>
  )
}

export function useRecorder(game: string, level = 1) {
  const { engine } = useAuth()
  const toast = useToast()
  const started = useRef(Date.now())
  return {
    restart: () => { started.current = Date.now() },
    save: async (r: RoundResult) => {
      if (!engine) return
      try { await submitScore(engine, game, level, r, (Date.now() - started.current) / 1000) } catch { toast('Could not save your stars', 'error') }
    },
  }
}

// =====================================================================================================
// Home
// =====================================================================================================

export function KidsHomePage() {
  const { user, dataVersion } = useAuth()
  const content = useKids()
  const [today, setToday] = useState<KidsToday | null>(null)
  const young = useYoung()
  useEffect(() => { api<KidsToday>('/api/kids/today').then(setToday).catch(() => setToday(null)) }, [dataVersion])
  const greeting = useMemo(() => (content.data ? pick(content.data.mascot.greetings) : null), [content.data])
  const c = content.data

  return (
    <KidsShell back={null}>
      {content.error && <ErrorState message={content.error} onRetry={content.retry} />}
      {!c && !content.error && <Skeleton className="h-64" />}
      {c && (
        <>
          <div className="flex items-center gap-4">
            <button onClick={() => greeting && void say(greeting.en)} aria-label="Hear Mitthu"><Mascot size={120} /></button>
            <SpeechBubble className="flex-1">
              Hi {user?.displayName}! {greeting?.en}
              <span className="block text-base font-normal" lang="hi">{greeting?.hi}</span>
            </SpeechBubble>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 rounded-full bg-white px-5 py-2 text-2xl font-extrabold shadow dark:bg-slate-800">⭐ {today?.totalStars ?? 0}</div>
            <Link to="/kids/rewards" className="flex items-center gap-2 rounded-full bg-white px-5 py-2 text-lg font-bold shadow dark:bg-slate-800"><Gift className="h-6 w-6 text-pink-500" />My stickers</Link>
          </div>

          {today && (
            <section className="mt-6">
              <h2 className="mb-2 text-xl font-extrabold">Today's missions <span className="text-base font-normal" lang="hi">· आज के मिशन</span></h2>
              <div className="grid gap-3 sm:grid-cols-3">
                {today.missions.map((m) => (
                  <Link key={m.key} to={m.link} className={cx('rounded-3xl p-4 shadow transition hover:scale-[1.02]', m.done ? 'bg-emerald-200 dark:bg-emerald-900/50' : 'bg-white dark:bg-slate-800')}>
                    <div className="text-4xl">{m.done ? '✅' : m.emoji}</div>
                    <p className="mt-1 text-lg font-bold">{m.title}</p>
                    <p className="text-sm" lang="hi">{m.hindiTitle}</p>
                    {m.target > 1 && <p className="mt-1 text-sm font-semibold">{m.progress} / {m.target}</p>}
                  </Link>
                ))}
              </div>
            </section>
          )}

          <section className="mt-6">
            <h2 className="mb-2 text-xl font-extrabold">Learn with pictures <span className="text-base font-normal" lang="hi">· चित्रों से सीखो</span></h2>
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
              {c.themes.map((t) => (
                <Link key={t.slug} to={`/kids/theme/${t.slug}`} className="relative flex flex-col items-center rounded-3xl bg-white p-3 shadow transition hover:scale-105 dark:bg-slate-800">
                  <span className="text-5xl">{t.emoji}</span>
                  <span className="mt-1 text-center text-sm font-bold">{t.title}</span>
                  {today?.learnedThemes.includes(t.slug) && <span className="absolute right-2 top-2 text-lg">⭐</span>}
                </Link>
              ))}
            </div>
          </section>

          <section className="mt-6">
            <h2 className="mb-2 text-xl font-extrabold">Draw, paint and write <span className="text-base font-normal" lang="hi">· बनाओ, रंग भरो और लिखो</span></h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { to: '/kids/draw', emoji: '🖌️', title: 'Draw and paint' },
                { to: '/kids/colour', emoji: '🖍️', title: 'Colouring' },
                { to: '/kids/trace', emoji: '✏️', title: 'Trace A B C' },
                { to: '/kids/drawings', emoji: '🖼️', title: 'My drawings' },
              ].map((g) => (
                <Link key={g.to} to={g.to} className="flex flex-col items-center rounded-3xl bg-gradient-to-br from-amber-300 to-orange-400 p-4 text-white shadow transition hover:scale-105">
                  <span className="text-5xl">{g.emoji}</span><span className="mt-1 text-center text-lg font-extrabold">{g.title}</span>
                </Link>
              ))}
            </div>
          </section>

          <section className="mt-6">
            <h2 className="mb-2 text-xl font-extrabold">Numbers and tables <span className="text-base font-normal" lang="hi">· गिनती और पहाड़े</span></h2>
            <div className="grid grid-cols-3 gap-3">
              {[
                { to: '/kids/numbers', emoji: '💯', title: '1 to 100' },
                { to: '/kids/tables', emoji: '✖️', title: 'Tables' },
                { to: '/kids/count-write', emoji: '📝', title: 'Count and write' },
              ].map((g) => (
                <Link key={g.to} to={g.to} className="flex flex-col items-center rounded-3xl bg-gradient-to-br from-sky-400 to-cyan-500 p-4 text-white shadow transition hover:scale-105">
                  <span className="text-5xl">{g.emoji}</span><span className="mt-1 text-center text-lg font-extrabold">{g.title}</span>
                </Link>
              ))}
            </div>
          </section>

          <section className="mt-6">
            <h2 className="mb-2 text-xl font-extrabold">Play <span className="text-base font-normal" lang="hi">· खेलो</span></h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { to: '/kids/play/kids-picture-quiz', emoji: '❓', title: 'Picture quiz' },
                { to: '/kids/play/kids-matching', emoji: '🧩', title: 'Matching' },
                { to: '/kids/play/kids-drag-drop', emoji: '✋', title: 'Drag and drop' },
                { to: '/kids/stories', emoji: '📖', title: 'Stories' },
                { to: '/kids/game/kids-bubble-pop', emoji: '🫧', title: 'Bubble pop' },
                { to: '/kids/game/kids-odd-one-out', emoji: '🔍', title: 'Odd one out' },
                { to: '/kids/game/kids-first-letter', emoji: '🔤', title: 'First letter' },
                { to: '/kids/game/kids-counting', emoji: '🔢', title: 'Count and tap' },
                { to: '/kids/game/kids-colour-match', emoji: '🎨', title: 'Colour match' },
                { to: '/kids/game/kids-shape-hunt', emoji: '🔷', title: 'Shape hunt' },
                { to: '/kids/game/kids-animal-sounds', emoji: '🐮', title: 'Animal sounds' },
                { to: '/kids/game/kids-missing-letter', emoji: '🔡', title: 'Missing letter' },
                { to: '/kids/game/kids-spell-it', emoji: '🧩', title: 'Spell it' },
                { to: '/kids/game/kids-memory', emoji: '🃏', title: 'Memory pairs' },
                { to: '/kids/game/kids-what-next', emoji: '➡️', title: 'What comes next?' },
                ...(!young ? [{ to: '/games', emoji: '🎮', title: 'More games' }] : []),
              ].map((g) => (
                <Link key={g.to} to={g.to} className="flex flex-col items-center rounded-3xl bg-gradient-to-br from-violet-400 to-pink-400 p-4 text-white shadow transition hover:scale-105">
                  <span className="text-5xl">{g.emoji}</span><span className="mt-1 text-lg font-extrabold">{g.title}</span>
                </Link>
              ))}
            </div>
          </section>
        </>
      )}
    </KidsShell>
  )
}

// =====================================================================================================
// Picture cards (animated lesson)
// =====================================================================================================

export function KidsThemePage() {
  const { slug = '' } = useParams()
  const content = useKids()
  const theme = content.data?.themes.find((t) => t.slug === slug)
  const [index, setIndex] = useState(0)
  const [seen, setSeen] = useState<Set<number>>(new Set([0]))
  const [done, setDone] = useState<RoundResult | null>(null)
  const [list, setList] = useState(false)
  const rec = useRecorder('kids-cards')
  const item = theme?.items[index]
  useEffect(() => { if (item) void say(`${item.word}. ${item.sentence}`, { slow: true }) }, [item])
  if (content.error) return <KidsShell><ErrorState message={content.error} /></KidsShell>
  if (!theme || !item) return <KidsShell><Skeleton className="h-64" /></KidsShell>
  if (done) return <KidsShell><Finish game="kids-cards" result={done} content={content.data!} onAgain={() => { setDone(null); setIndex(0); setSeen(new Set([0])) }} /></KidsShell>
  const go = (i: number) => { setIndex(i); setSeen(new Set([...seen, i])) }
  const toggle = (
    <div className="mb-4 flex justify-center gap-2">
      <button onClick={() => setList(false)} className={cx('h-11 rounded-full px-5 text-lg font-bold shadow', !list ? 'bg-brand-600 text-white' : 'bg-white dark:bg-slate-800')}>Cards</button>
      <button onClick={() => setList(true)} className={cx('h-11 rounded-full px-5 text-lg font-bold shadow', list ? 'bg-brand-600 text-white' : 'bg-white dark:bg-slate-800')}>See all · सब देखो</button>
    </div>
  )
  if (list) return (
    <KidsShell title={theme.title}>
      <p className="-mt-2 mb-2 text-center text-lg" lang="hi">{theme.hindiTitle}</p>
      {toggle}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {theme.items.map((it, i) => (
          <button key={it.word} onClick={() => { void say(it.word).then(() => sayHindi(it.hindi)) ; if (!seen.has(i)) setSeen(new Set([...seen, i])) }}
            className="flex flex-col items-center rounded-3xl bg-white p-3 text-center shadow transition hover:scale-105 dark:bg-slate-800">
            <Pic item={it} className="text-5xl" />
            <span className="mt-1 text-lg font-extrabold capitalize leading-tight">{it.word}</span>
            <span className="text-xl font-bold text-brand-700 dark:text-brand-300" lang="hi">{it.hindi}</span>
          </button>
        ))}
      </div>
      <p className="mt-3 text-center text-sm text-slate-500">Tap a picture to hear it in English and Hindi · अंग्रेज़ी और हिंदी में सुनो</p>
    </KidsShell>
  )
  return (
    <KidsShell title={theme.title}>
      {toggle}
      <AnimatePresence mode="wait">
        <motion.button key={index} onClick={() => void say(`${item.word}. ${item.sentence}`, { slow: true })}
          initial={{ scale: 0.6, opacity: 0, rotate: -8 }} animate={{ scale: 1, opacity: 1, rotate: 0 }} exit={{ scale: 0.6, opacity: 0 }}
          className="mx-auto flex w-full max-w-md flex-col items-center rounded-[2.5rem] bg-white p-8 shadow-xl dark:bg-slate-800" aria-label={`${item.word}. Tap to hear it again`}>
          <motion.span className="text-[9rem] leading-none" animate={{ y: [0, -8, 0] }} transition={{ repeat: Infinity, duration: 2 }}><Pic item={item} /></motion.span>
          <span className="mt-4 text-5xl font-extrabold">{item.word}</span>
          <span className="mt-1 text-3xl font-bold text-brand-700 dark:text-brand-300" lang="hi">{item.hindi}</span>
          <span className="mt-3 text-lg text-slate-500">{item.sentence}</span>
          <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-brand-600"><Volume2 className="h-4 w-4" />Tap to listen</span>
        </motion.button>
      </AnimatePresence>
      <div className="mt-3 flex justify-center">
        <button onClick={() => void sayHindi(item.hindi)} className="flex h-12 items-center gap-2 rounded-full bg-amber-400 px-5 text-lg font-bold text-white shadow"><Volume2 className="h-5 w-5" /><span lang="hi">सुनो</span> (Hindi)</button>
      </div>
      <div className="mt-6 flex items-center justify-center gap-4">
        <button disabled={index === 0} onClick={() => go(index - 1)} className="h-16 w-16 rounded-full bg-white text-3xl shadow disabled:opacity-40 dark:bg-slate-800" aria-label="Previous">◀</button>
        <span className="text-lg font-bold">{index + 1} / {theme.items.length}</span>
        {index + 1 < theme.items.length
          ? <button onClick={() => go(index + 1)} className="h-16 w-16 rounded-full bg-emerald-500 text-3xl text-white shadow" aria-label="Next">▶</button>
          : <button onClick={() => { const r = { score: seen.size * 10, maxScore: theme.items.length * 10, correct: seen.size, total: theme.items.length, context: theme.slug }; setDone(r); void rec.save(r) }}
              className="flex h-16 items-center gap-2 rounded-full bg-emerald-500 px-6 text-xl font-bold text-white shadow"><Check className="h-6 w-6" />I learned them!</button>}
      </div>
      <div className="mt-4 flex flex-wrap justify-center gap-2">{theme.items.map((it, i) => (
        <button key={it.word} onClick={() => go(i)} className={cx('h-12 w-12 rounded-2xl text-2xl', i === index ? 'bg-amber-300' : seen.has(i) ? 'bg-white dark:bg-slate-700' : 'bg-white/50 dark:bg-slate-800')} aria-label={it.word}><Pic item={it} /></button>
      ))}</div>
    </KidsShell>
  )
}

// =====================================================================================================
// Activities: picture quiz, matching, drag & drop
// =====================================================================================================

export function KidsPlayPage() {
  const { game = 'kids-picture-quiz' } = useParams()
  const [params] = useSearchParams()
  const content = useKids()
  const young = useYoung()
  const [themeSlug, setThemeSlug] = useState<string | null>(params.get('theme'))
  const [round, setRound] = useState(0)
  const [result, setResult] = useState<RoundResult | null>(null)
  const level = young ? 1 : 2
  const rec = useRecorder(game, level)
  const theme = useMemo(() => { const t = content.data?.themes.find((x) => x.slug === themeSlug); return t ? { ...t, items: uniquePictures(t.items) } : null }, [content.data, themeSlug])
  const titles: Record<string, string> = { 'kids-picture-quiz': 'Picture quiz', 'kids-matching': 'Matching', 'kids-drag-drop': 'Drag and drop' }

  if (content.error) return <KidsShell><ErrorState message={content.error} /></KidsShell>
  if (!content.data) return <KidsShell><Skeleton className="h-64" /></KidsShell>
  if (result) return <KidsShell title={titles[game]}><Finish game={game} result={result} content={content.data} onAgain={() => { setResult(null); setRound(round + 1); rec.restart() }} /></KidsShell>
  if (!theme) {
    return (
      <KidsShell title={titles[game]}>
        <p className="mb-3 text-center text-xl font-bold">Choose pictures to play with <span className="block text-base font-normal" lang="hi">किन चित्रों से खेलना है?</span></p>
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
          {playableThemes(content.data).map((t) => (
            <button key={t.slug} onClick={() => { setThemeSlug(t.slug); rec.restart() }} className="flex flex-col items-center rounded-3xl bg-white p-4 shadow hover:scale-105 dark:bg-slate-800"><span className="text-5xl">{t.emoji}</span><span className="mt-1 font-bold">{t.title}</span></button>
          ))}
        </div>
      </KidsShell>
    )
  }
  const finish = (r: RoundResult) => { setResult(r); void rec.save({ ...r, context: theme.slug }) }
  const data: GameData = { game, level, from: 'PreA1', to: 'A1', seed: round, words: [], questions: [], stories: [],
    pictures: shuffled(theme.items).map((i) => ({ ...i, theme: theme.slug })) }
  return (
    <KidsShell title={titles[game]}>
      {game === 'kids-picture-quiz' && <PictureQuiz key={round} theme={theme} young={young} content={content.data} onFinish={finish} />}
      {game === 'kids-matching' && <div className="rounded-3xl bg-white p-4 shadow dark:bg-slate-800"><MatchEngine key={round} big slug={game} data={data} level={young ? 1 : 2} hindi onFinish={finish} /></div>}
      {game === 'kids-drag-drop' && <DragDrop key={round} theme={theme} young={young} onFinish={finish} />}
    </KidsShell>
  )
}

function PictureQuiz({ theme, young, content, onFinish }: { theme: KidTheme; young: boolean; content: KidsContent; onFinish: (r: RoundResult) => void }) {
  const rounds = useMemo(() => shuffled(theme.items).slice(0, young ? 5 : 8).map((item) => ({
    item, options: choices(item.word, theme.items.map((i) => i.word), young ? 3 : 4).map((w) => theme.items.find((i) => i.word === w)!),
  })), [theme, young])
  const [i, setI] = useState(0)
  const [picked, setPicked] = useState<string | null>(null)
  const [correct, setCorrect] = useState(0)
  const r = rounds[i]
  useEffect(() => { if (r) void say(`Where is the ${r.item.word}?`, { slow: true }) }, [r])
  const choose = (word: string) => {
    if (picked) return
    setPicked(word)
    const ok = word === r.item.word
    const c = correct + (ok ? 1 : 0)
    setCorrect(c)
    void say(ok ? pick(content.mascot.praise).en : `This is the ${r.item.word}.`)
    setTimeout(() => {
      if (i + 1 >= rounds.length) onFinish({ score: c * 100, maxScore: rounds.length * 100, correct: c, total: rounds.length })
      else { setI(i + 1); setPicked(null) }
    }, 1500)
  }
  return (
    <div className="text-center">
      <div className="flex items-center justify-center gap-3">
        <Mascot size={80} mood={picked ? (picked === r.item.word ? 'cheer' : 'think') : 'happy'} />
        <SpeechBubble>Where is the {young ? '…?' : <strong>{r.item.word}</strong>}<span className="block text-base font-normal" lang="hi">{r.item.hindi} कहाँ है?</span></SpeechBubble>
      </div>
      <button onClick={() => void say(`Where is the ${r.item.word}?`, { slow: true })} className="mt-3 inline-flex h-12 items-center gap-2 rounded-full bg-white px-5 text-lg font-bold shadow dark:bg-slate-800"><Volume2 className="h-6 w-6" />Listen again</button>
      <div className={cx('mt-6 grid gap-4', r.options.length === 3 ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-4')}>
        {r.options.map((o) => (
          <motion.button key={o.word} whileTap={{ scale: 0.9 }} onClick={() => choose(o.word)}
            className={cx('flex aspect-square items-center justify-center rounded-[2rem] bg-white text-7xl shadow-lg ring-4 dark:bg-slate-800', picked && o.word === r.item.word ? 'ring-emerald-400' : picked === o.word ? 'ring-rose-400' : 'ring-transparent')}
            aria-label={o.word}><Pic item={o} /></motion.button>
        ))}
      </div>
      <p className="mt-4 text-lg font-bold">{i + 1} / {rounds.length}</p>
    </div>
  )
}

/** Drag a word onto its picture (pointer drag), or tap a word and then a picture. */
function DragDrop({ theme, young, onFinish }: { theme: KidTheme; young: boolean; onFinish: (r: RoundResult) => void }) {
  const items = useMemo(() => shuffled(theme.items).slice(0, young ? 3 : 4), [theme, young])
  const words = useMemo(() => shuffled(items.map((i) => i.word)), [items])
  const [placed, setPlaced] = useState<Record<string, string>>({})
  const [selected, setSelected] = useState<string | null>(null)
  const [mistakes, setMistakes] = useState(0)
  const [shake, setShake] = useState<string | null>(null)
  const drop = (target: string, word: string | null) => {
    if (!word || placed[target]) return
    if (word === target) {
      void say(word)
      const p = { ...placed, [target]: word }
      setPlaced(p); setSelected(null)
      if (Object.keys(p).length === items.length) setTimeout(() => onFinish({ score: Math.max(0, items.length * 100 - mistakes * 25), maxScore: items.length * 100, correct: items.length, total: items.length + mistakes }), 600)
    } else { setMistakes(mistakes + 1); setShake(target); setTimeout(() => setShake(null), 500) }
  }
  return (
    <div>
      <p className="mb-4 text-center text-xl font-bold">Drag each word to its picture <span className="block text-base font-normal" lang="hi">हर शब्द को उसके चित्र पर रखो</span></p>
      <div className="mb-6 flex flex-wrap justify-center gap-3">
        {words.filter((w) => !Object.values(placed).includes(w)).map((w) => (
          <button key={w} draggable onDragStart={(e) => { e.dataTransfer.setData('text/plain', w); setSelected(w) }} onClick={() => { setSelected(w); void say(w) }}
            className={cx('cursor-grab rounded-2xl px-6 py-4 text-2xl font-extrabold shadow-md active:cursor-grabbing', selected === w ? 'bg-amber-300' : 'bg-white dark:bg-slate-800')}>{w}</button>
        ))}
      </div>
      <div className={cx('grid gap-4', items.length === 3 ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-4')}>
        {items.map((it) => (
          <motion.div key={it.word} animate={shake === it.word ? { x: [0, -10, 10, -10, 0] } : {}}
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); drop(it.word, e.dataTransfer.getData('text/plain')) }}
            onClick={() => drop(it.word, selected)} role="button" aria-label={`Picture ${placed[it.word] ? it.word : ''}`}
            className={cx('flex flex-col items-center rounded-[2rem] border-4 border-dashed p-4 text-center', placed[it.word] ? 'border-emerald-400 bg-emerald-50 dark:bg-emerald-900/30' : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-800')}>
            <Pic item={it} className="text-7xl" />
            <span className="mt-2 h-8 text-xl font-extrabold text-emerald-700 dark:text-emerald-300">{placed[it.word] ?? ''}</span>
          </motion.div>
        ))}
      </div>
      <p className="mt-3 text-center text-sm text-slate-500">Tip: you can also tap a word, then tap its picture.</p>
    </div>
  )
}

// =====================================================================================================
// Stories and rewards
// =====================================================================================================

export function KidsStoriesPage() {
  const content = useKids()
  const young = useYoung()
  const [today, setToday] = useState<KidsToday | null>(null)
  useEffect(() => { api<KidsToday>('/api/kids/today').then(setToday).catch(() => setToday(null)) }, [])
  const stories = (content.data?.stories ?? []).slice().sort((a, b) => (a.ages === (young ? '4-7' : '8-12') ? -1 : 1) - (b.ages === (young ? '4-7' : '8-12') ? -1 : 1))
  return (
    <KidsShell title="Stories">
      {!content.data && <Skeleton className="h-48" />}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        {stories.map((s) => (
          <Link key={s.slug} to={`/kids/story/${s.slug}`} className="relative flex flex-col items-center rounded-3xl bg-white p-4 text-center shadow transition hover:scale-105 dark:bg-slate-800">
            <span className="text-6xl">{s.emoji}</span>
            <span className="mt-2 text-lg font-extrabold">{s.title}</span>
            <span className="text-sm" lang="hi">{s.hindiTitle}</span>
            <span className="mt-1 text-xs text-slate-500">Ages {s.ages}</span>
            {today?.finishedStories.includes(s.slug) && <span className="absolute right-3 top-3 text-xl">⭐</span>}
          </Link>
        ))}
      </div>
    </KidsShell>
  )
}

export function KidsStoryPage() {
  const { slug = '' } = useParams()
  const content = useKids()
  const navigate = useNavigate()
  const story = content.data?.stories.find((s) => s.slug === slug)
  const [result, setResult] = useState<RoundResult | null>(null)
  const [round, setRound] = useState(0)
  const rec = useRecorder('kids-story')
  if (!content.data) return <KidsShell back="/kids/stories"><Skeleton className="h-64" /></KidsShell>
  if (!story) { navigate('/kids/stories'); return null }
  if (result) return <KidsShell back="/kids/stories"><Finish game="kids-story" result={result} content={content.data} onAgain={() => { setResult(null); setRound(round + 1); rec.restart() }} /></KidsShell>
  const data: GameData = { game: 'kids-story', level: 1, from: 'PreA1', to: 'A1', seed: 0, words: [], questions: [], pictures: [], stories: [story] }
  return (
    <KidsShell back="/kids/stories">
      <StoryEngine key={round} slug="kids-story" data={data} level={1} hindi onFinish={(r) => { setResult(r); void rec.save(r) }} mascot={<div className="mt-4 flex justify-center"><Mascot size={72} /></div>} />
    </KidsShell>
  )
}

export function KidsRewardsPage() {
  const content = useKids()
  const [today, setToday] = useState<KidsToday | null>(null)
  const [achievements, setAchievements] = useState<{ key: string; emoji: string; title: string; earnedAt: string | null }[]>([])
  useEffect(() => {
    api<KidsToday>('/api/kids/today').then(setToday).catch(() => setToday(null))
    api<typeof achievements>('/api/achievements').then(setAchievements).catch(() => setAchievements([]))
  }, [])
  const stickers = content.data?.stickers ?? []
  const next = stickers.find((s) => !today?.unlockedStickers.includes(s.slug))
  return (
    <KidsShell title="My stickers">
      <div className="mb-4 flex flex-wrap items-center justify-center gap-3">
        <span className="rounded-full bg-white px-5 py-2 text-2xl font-extrabold shadow dark:bg-slate-800">⭐ {today?.totalStars ?? 0}</span>
        {next && today && <span className="rounded-full bg-white px-4 py-2 font-bold shadow dark:bg-slate-800">{next.stars - today.totalStars} more ⭐ for {next.emoji}</span>}
      </div>
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
        {stickers.map((s) => {
          const open = today?.unlockedStickers.includes(s.slug)
          return (
            <motion.div key={s.slug} whileHover={open ? { rotate: [0, -8, 8, 0] } : {}} className={cx('flex flex-col items-center rounded-3xl p-3 shadow', open ? 'bg-white dark:bg-slate-800' : 'bg-white/40 dark:bg-slate-800/40')}>
              <span className={cx('text-5xl', !open && 'opacity-30 grayscale')}>{s.emoji}</span>
              <span className="mt-1 text-center text-xs font-bold">{open ? s.name : `${s.stars} ⭐`}</span>
            </motion.div>
          )
        })}
      </div>
      <h2 className="mb-2 mt-8 text-xl font-extrabold">Badges</h2>
      <div className="grid grid-cols-4 gap-3 sm:grid-cols-6">
        {achievements.map((a) => (
          <div key={a.key} title={a.title} className={cx('flex flex-col items-center rounded-2xl p-2 text-center', a.earnedAt ? 'bg-amber-100 dark:bg-amber-900/30' : 'bg-white/40 opacity-50 grayscale dark:bg-slate-800/40')}>
            <span className="text-3xl">{a.emoji}</span><span className="mt-1 text-[11px] font-semibold leading-tight">{a.title}</span>
          </div>
        ))}
      </div>
    </KidsShell>
  )
}
