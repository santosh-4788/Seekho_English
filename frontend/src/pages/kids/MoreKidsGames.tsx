import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Volume2 } from 'lucide-react'
import { choices, shuffled, type RoundResult } from '../../features/games/games'
import { say } from '../../features/speech/speech'
import type { KidsContent, KidTheme } from '../../services/types'
import { ErrorState, Skeleton, cx } from '../../components/ui'
import { Mascot, SpeechBubble } from '../../components/Mascot'
import { Finish, KidsShell, Pic, uniquePictures, useKids, useRecorder, useYoung } from './KidsPages'

/*
 * More Kids Zone games: Bubble Pop (letters), Odd One Out, First Letter and Count and Tap.
 * Each round is a few quick questions with pictures and sound; stars come from correct answers.
 */

const TITLES: Record<string, [string, string]> = {
  'kids-bubble-pop': ['Bubble Pop', 'बुलबुले फोड़ो'],
  'kids-odd-one-out': ['Odd One Out', 'अलग कौन है?'],
  'kids-first-letter': ['First Letter', 'पहला अक्षर'],
  'kids-counting': ['Count and Tap', 'गिनो और चुनो'],
}
export const MORE_KIDS_GAMES = Object.keys(TITLES)

interface Q { prompt: string; speak: string; show?: React.ReactNode; options: { key: string; label: React.ReactNode }[]; answer: string }
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')
const pictureThemes = (c: KidsContent) => c.themes.filter((t) => !['alphabet', 'numbers', 'colours'].includes(t.slug) && t.pictureGames !== false).map((t) => ({ ...t, items: uniquePictures(t.items) }))

function buildQuestions(game: string, c: KidsContent, young: boolean): Q[] {
  const n = young ? 5 : 8
  const optCount = young ? 3 : 4
  if (game === 'kids-bubble-pop') {
    return shuffled(LETTERS).slice(0, n).map((L) => {
      const opts = shuffled([L, ...shuffled(LETTERS.filter((x) => x !== L)).slice(0, young ? 4 : 6)])
      return { prompt: `Pop the letter ${L}`, speak: `Pop the letter ${L}`, answer: L, options: opts.map((o) => ({ key: o, label: o })) }
    })
  }
  if (game === 'kids-odd-one-out') {
    const themes = pictureThemes(c).filter((t) => t.items.length >= 4)
    return Array.from({ length: n }, () => {
      const [a, b] = shuffled(themes)
      const same = shuffled(a.items).slice(0, optCount - 1)
      const odd = shuffled(b.items)[0]
      const opts = shuffled([...same, odd])
      return {
        prompt: `Which one is not in “${a.title}”?`, speak: `Which one is not ${a.title.toLowerCase()}?`, answer: odd.word,
        options: opts.map((i) => ({ key: i.word, label: <><Pic item={i} className="block text-6xl" /><span className="text-lg font-bold">{i.word}</span></> })),
      }
    })
  }
  if (game === 'kids-first-letter') {
    const items = shuffled(pictureThemes(c).flatMap((t) => t.items).filter((i) => /^[a-z]/i.test(i.word))).slice(0, n)
    return items.map((i) => {
      const L = i.word[0].toUpperCase()
      return {
        prompt: 'Which letter does it start with?', speak: `${i.word}. Which letter does ${i.word} start with?`, answer: L,
        show: <div className="flex flex-col items-center"><Pic item={i} className="text-8xl" /><span className="mt-1 text-2xl font-extrabold">{young ? i.word : '_' + i.word.slice(1)}</span><span className="text-base" lang="hi">{i.hindi}</span></div>,
        options: choices(L, LETTERS, optCount).map((o) => ({ key: o, label: <span className="text-5xl font-extrabold">{o}</span> })),
      }
    })
  }
  // counting
  const things = shuffled(pictureThemes(c).flatMap((t) => t.items)).slice(0, n)
  const max = young ? 5 : 10
  return things.map((i) => {
    const count = 1 + Math.floor(Math.random() * max)
    const opts = choices(String(count), Array.from({ length: max }, (_, k) => String(k + 1)), optCount)
    return {
      prompt: `How many ${i.word}${count === 1 ? '' : 's'}?`, speak: `How many ${i.word}s can you count?`, answer: String(count),
      show: <div className="flex max-w-md flex-wrap justify-center gap-2 text-5xl">{Array.from({ length: count }, (_, k) => <motion.span key={k} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: k * 0.08 }}><Pic item={i} /></motion.span>)}</div>,
      options: opts.map((o) => ({ key: o, label: <span className="text-5xl font-extrabold">{o}</span> })),
    }
  })
}

export function MoreKidsGamePage() {
  const { game = 'kids-bubble-pop' } = useParams()
  const content = useKids()
  const young = useYoung()
  const [round, setRound] = useState(0)
  const [result, setResult] = useState<RoundResult | null>(null)
  const rec = useRecorder(game, young ? 1 : 2)
  const [title, hindi] = TITLES[game] ?? TITLES['kids-bubble-pop']
  if (content.error) return <KidsShell><ErrorState message={content.error} /></KidsShell>
  if (!content.data) return <KidsShell><Skeleton className="h-64" /></KidsShell>
  if (result) return <KidsShell title={title}><Finish game={game} result={result} content={content.data} onAgain={() => { setResult(null); setRound(round + 1); rec.restart() }} /></KidsShell>
  return (
    <KidsShell title={title}>
      <p className="-mt-2 mb-3 text-center text-base" lang="hi">{hindi}</p>
      <Quiz key={round} game={game} content={content.data} young={young} onFinish={(r) => { setResult(r); void rec.save(r) }} />
    </KidsShell>
  )
}

function Quiz({ game, content, young, onFinish }: { game: string; content: KidsContent; young: boolean; onFinish: (r: RoundResult) => void }) {
  const questions = useMemo(() => buildQuestions(game, content, young), [game, content, young])
  const [i, setI] = useState(0)
  const [correct, setCorrect] = useState(0)
  const [picked, setPicked] = useState<string | null>(null)
  const q = questions[i]
  useEffect(() => { if (q) void say(q.speak) }, [q])
  if (!q) return null
  const choose = (key: string) => {
    if (picked) return
    setPicked(key)
    const ok = key === q.answer
    if (ok) setCorrect((c) => c + 1)
    void say(ok ? 'Yes!' : `It is ${q.answer}`)
    setTimeout(() => {
      if (i + 1 >= questions.length) onFinish({ score: (correct + (ok ? 1 : 0)) * 100, maxScore: questions.length * 100, correct: correct + (ok ? 1 : 0), total: questions.length, context: game })
      else { setI(i + 1); setPicked(null) }
    }, ok ? 900 : 1600)
  }
  const bubbles = game === 'kids-bubble-pop'
  return (
    <div className="flex flex-col items-center gap-4">
      <div className="flex w-full items-center gap-3">
        <Mascot size={80} mood={picked ? (picked === q.answer ? 'cheer' : 'think') : 'happy'} />
        <SpeechBubble className="flex-1">{q.prompt}
          <button onClick={() => void say(q.speak)} className="ml-2 inline-flex rounded-full bg-slate-100 p-1.5 align-middle dark:bg-slate-700" aria-label="Hear again"><Volume2 className="h-5 w-5" /></button>
        </SpeechBubble>
      </div>
      <p className="text-sm font-bold text-slate-500">{i + 1} / {questions.length}</p>
      {q.show && <div className="rounded-3xl bg-white p-5 shadow dark:bg-slate-800">{q.show}</div>}
      <AnimatePresence mode="popLayout">
        <div className={cx('grid w-full gap-3', bubbles ? 'grid-cols-3 sm:grid-cols-4' : q.options.length > 3 ? 'grid-cols-2' : 'grid-cols-3')}>
          {q.options.map((o, k) => {
            const state = !picked ? '' : o.key === q.answer ? 'right' : o.key === picked ? 'wrong' : 'dim'
            return (
              <motion.button key={`${i}-${o.key}`} onClick={() => choose(o.key)}
                initial={bubbles ? { y: 40, opacity: 0 } : { scale: 0.9, opacity: 0 }}
                animate={bubbles ? { y: [0, -10, 0], opacity: state === 'right' && picked ? 0.2 : 1, scale: state === 'right' && picked ? 1.3 : 1 } : { scale: 1, opacity: 1 }}
                transition={bubbles ? { y: { repeat: Infinity, duration: 2 + (k % 3) * 0.4, ease: 'easeInOut' }, opacity: { duration: 0.3 } } : { duration: 0.2 }}
                className={cx('flex min-h-24 flex-col items-center justify-center p-3 shadow transition',
                  bubbles ? 'aspect-square rounded-full bg-gradient-to-br from-sky-200 via-white to-pink-200 text-5xl font-extrabold text-slate-800 ring-4 ring-white/70' : 'rounded-3xl bg-white dark:bg-slate-800',
                  state === 'right' && 'ring-4 ring-emerald-400', state === 'wrong' && 'ring-4 ring-rose-400', state === 'dim' && 'opacity-50')}>
                {o.label}
              </motion.button>
            )
          })}
        </div>
      </AnimatePresence>
    </div>
  )
}

export type { KidTheme }
