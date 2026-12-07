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
 * More Kids Zone games: Bubble Pop, Odd One Out, First Letter, Count and Tap, Colour Match, Shape Hunt, Animal Sounds,
 * Missing Letter, Spell It, Memory Pairs and What Comes Next?
 * Each round is a few quick questions with pictures and sound; stars come from correct answers.
 */

const TITLES: Record<string, [string, string]> = {
  'kids-bubble-pop': ['Bubble Pop', 'बुलबुले फोड़ो'],
  'kids-odd-one-out': ['Odd One Out', 'अलग कौन है?'],
  'kids-first-letter': ['First Letter', 'पहला अक्षर'],
  'kids-counting': ['Count and Tap', 'गिनो और चुनो'],
  'kids-colour-match': ['Colour Match', 'रंग पहचानो'],
  'kids-shape-hunt': ['Shape Hunt', 'आकार खोजो'],
  'kids-animal-sounds': ['Animal Sounds', 'जानवरों की आवाज़'],
  'kids-missing-letter': ['Missing Letter', 'छूटा अक्षर'],
  'kids-spell-it': ['Spell It', 'शब्द बनाओ'],
  'kids-memory': ['Memory Pairs', 'जोड़ी याद करो'],
  'kids-what-next': ['What Comes Next?', 'आगे क्या आएगा?'],
}

/** What each animal says (only animals in the Kids Zone themes). */
const SOUNDS: Record<string, string> = {
  cow: 'Moo', dog: 'Woof woof', cat: 'Meow', duck: 'Quack quack', lion: 'Roar', sheep: 'Baa baa', hen: 'Cluck cluck', horse: 'Neigh',
  pig: 'Oink oink', goat: 'Maa maa', crow: 'Caw caw', owl: 'Hoo hoo', snake: 'Hiss', frog: 'Ribbit', bee: 'Buzz', donkey: 'Hee-haw',
  mouse: 'Squeak squeak', wolf: 'Awoooo', monkey: 'Ooh ooh aah aah', rooster: 'Cock-a-doodle-doo', elephant: 'Pa-woo', tiger: 'Grrr',
  bear: 'Grrr', parrot: 'Hello hello', pigeon: 'Coo coo', cuckoo: 'Koo koo', chick: 'Cheep cheep', bat: 'Squeak', camel: 'Grunt',
}
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const pick1 = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)]
/** Short, simple single words for spelling games. */
const spellable = (c: KidsContent, young: boolean) =>
  c.themes.filter((t) => ['animals', 'birds', 'fruits', 'vegetables', 'basic-words', 'body-parts', 'family', 'vehicles', 'colours', 'shapes'].includes(t.slug))
    .flatMap((t) => t.items).filter((i) => /^[a-z]+$/.test(i.word) && i.word.length >= 3 && i.word.length <= (young ? 4 : 6))
    .filter((i, k, all) => all.findIndex((x) => x.word === i.word) === k)
    .filter((i, _, all) => i.color || i.shape || all.filter((x) => x.emoji === i.emoji).length === 1)   // only words whose picture is unique
export const MORE_KIDS_GAMES = Object.keys(TITLES)

interface Q { prompt: string; speak: string; show?: React.ReactNode; options: { key: string; label: React.ReactNode }[]; answer: string }
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')
const pictureThemes = (c: KidsContent) => c.themes.filter((t) => !['alphabet', 'numbers', 'colours'].includes(t.slug) && t.pictureGames !== false).map((t) => ({ ...t, items: uniquePictures(t.items) }))

export function buildQuestions(game: string, c: KidsContent, young: boolean): Q[] {
  const n = young ? 5 : 8
  const optCount = young ? 3 : 4
  const big = (node: React.ReactNode) => <span className="text-6xl">{node}</span>
  if (game === 'kids-colour-match') {
    const colours = c.themes.find((t) => t.slug === 'colours')!.items.filter((i) => young ? ['red', 'green', 'blue', 'yellow', 'orange', 'purple', 'pink', 'brown', 'black', 'white'].includes(i.word) : true)
    return shuffled(colours).slice(0, n).map((it) => {
      const opts = shuffled([it, ...shuffled(colours.filter((x) => x.word !== it.word)).slice(0, optCount - 1)])
      return { prompt: `Tap ${it.word}`, speak: `Tap ${it.word}`, answer: it.word, options: opts.map((o) => ({ key: o.word, label: big(<Pic item={o} />) })) }
    })
  }
  if (game === 'kids-shape-hunt') {
    const shapes = c.themes.find((t) => t.slug === 'shapes')!.items.filter((i) => !young || ['circle', 'square', 'triangle', 'rectangle', 'star', 'heart', 'oval', 'diamond'].includes(i.word))
    return shuffled(shapes).slice(0, n).map((it) => {
      const opts = shuffled([it, ...shuffled(shapes.filter((x) => x.word !== it.word)).slice(0, optCount - 1)])
      return { prompt: `Find the ${it.word}`, speak: `Find the ${it.word}`, answer: it.word, options: opts.map((o) => ({ key: o.word, label: big(<Pic item={o} />) })) }
    })
  }
  if (game === 'kids-animal-sounds') {
    const seen = new Set<string>()
    const animals = c.themes.filter((t) => t.slug === 'animals' || t.slug === 'birds').flatMap((t) => t.items)
      .filter((i) => SOUNDS[i.word] && !seen.has(i.word) && !!seen.add(i.word))
    const pool = uniquePictures(animals)
    return shuffled(pool).slice(0, n).map((it) => {
      const opts = shuffled([it, ...shuffled(pool.filter((x) => x.word !== it.word && SOUNDS[x.word] !== SOUNDS[it.word])).slice(0, optCount - 1)])
      return {
        prompt: `“${SOUNDS[it.word]}!” Who says this?`, speak: `${SOUNDS[it.word]}! Who says ${SOUNDS[it.word]}?`, answer: it.word,
        options: opts.map((o) => ({ key: o.word, label: <><Pic item={o} className="block text-6xl" /><span className="text-lg font-bold">{o.word}</span></> })),
      }
    })
  }
  if (game === 'kids-missing-letter') {
    return shuffled(spellable(c, young)).slice(0, n).map((it) => {
      const pos = young ? 0 : Math.floor(Math.random() * it.word.length)
      const L = it.word[pos]
      const shown = it.word.slice(0, pos) + '_' + it.word.slice(pos + 1)
      return {
        prompt: 'Which letter is missing?', speak: `${it.word}. Which letter is missing?`, answer: L.toUpperCase(),
        show: <div className="flex flex-col items-center"><Pic item={it} className="text-8xl" /><span className="mt-2 font-mono text-5xl font-extrabold tracking-[0.3em]">{shown}</span></div>,
        options: choices(L.toUpperCase(), LETTERS, optCount).map((o) => ({ key: o, label: <span className="text-5xl font-extrabold">{o.toLowerCase()}</span> })),
      }
    })
  }
  if (game === 'kids-what-next') {
    return Array.from({ length: n }, () => {
      const kind = pick1(young ? ['numbers', 'letters'] : ['days', 'months', 'numbers', 'skip', 'letters'])
      let seq: string[] = []
      let pool: string[] = []
      if (kind === 'days') { const s = Math.floor(Math.random() * 7); seq = [0, 1, 2, 3].map((k) => DAYS[(s + k) % 7]); pool = DAYS }
      else if (kind === 'months') { const s = Math.floor(Math.random() * 12); seq = [0, 1, 2, 3].map((k) => MONTHS[(s + k) % 12]); pool = MONTHS }
      else if (kind === 'letters') { const s = Math.floor(Math.random() * 22); seq = [0, 1, 2, 3].map((k) => LETTERS[s + k]); pool = LETTERS }
      else {
        const step = kind === 'skip' ? pick1([2, 5, 10]) : 1
        const start = step === 1 ? 1 + Math.floor(Math.random() * (young ? 6 : 40)) : step * (1 + Math.floor(Math.random() * 6))
        seq = [0, 1, 2, 3].map((k) => String(start + k * step))
        pool = Array.from({ length: 12 }, (_, k) => String(Number(seq[3]) + (k - 6) * step)).filter((x) => Number(x) > 0)
      }
      const answer = seq[3]
      return {
        prompt: `${seq.slice(0, 3).join(', ')}, … what comes next?`, speak: `${seq.slice(0, 3).join(', ')}. What comes next?`, answer,
        show: <div className="flex flex-wrap items-center justify-center gap-2 text-2xl font-extrabold sm:text-3xl">{seq.slice(0, 3).map((x) => <span key={x} className="rounded-2xl bg-sky-100 px-3 py-2 dark:bg-sky-900/40">{x}</span>)}<span className="rounded-2xl border-4 border-dashed border-slate-300 px-4 py-1.5">?</span></div>,
        options: choices(answer, pool, optCount).map((o) => ({ key: o, label: <span className="text-xl font-extrabold sm:text-2xl">{o}</span> })),
      }
    })
  }
  if (game === 'kids-bubble-pop') {
    return shuffled(LETTERS).slice(0, n).map((L) => {
      const opts = shuffled([L, ...shuffled(LETTERS.filter((x) => x !== L)).slice(0, young ? 4 : 6)])
      return { prompt: `Pop the letter ${L}`, speak: `Pop the letter ${L}`, answer: L, options: opts.map((o) => ({ key: o, label: o })) }
    })
  }
  if (game === 'kids-odd-one-out') {
    const themes = pictureThemes(c).filter((t) => t.items.length >= 4)
    // Themes that overlap in meaning are never paired (birds are animals; the basic words include a car, a sun…).
    const related = (x: string, y: string) => [x, y].sort().join('|') === 'animals|birds'
    return Array.from({ length: n }, () => {
      let a = themes[0], b = themes[1]
      do { [a, b] = shuffled(themes) } while (related(a.slug, b.slug))
      const same = shuffled(a.items).slice(0, optCount - 1)
      // The odd one must not also be a word or picture of the first theme.
      const inA = new Set(a.items.flatMap((i) => [i.word.toLowerCase(), i.emoji]))
      const odd = shuffled(b.items).find((i) => !inA.has(i.word.toLowerCase()) && !inA.has(i.emoji)) ?? shuffled(b.items)[0]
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
  const done = (r: RoundResult) => { setResult(r); void rec.save(r) }
  return (
    <KidsShell title={title}>
      <p className="-mt-2 mb-3 text-center text-base" lang="hi">{hindi}</p>
      {game === 'kids-spell-it' ? <SpellIt key={round} content={content.data} young={young} onFinish={done} />
        : game === 'kids-memory' ? <MemoryPairs key={round} content={content.data} young={young} onFinish={done} />
        : <Quiz key={round} game={game} content={content.data} young={young} onFinish={done} />}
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

/** Spell It: tap letter tiles in order to spell the picture's word. */
function SpellIt({ content, young, onFinish }: { content: KidsContent; young: boolean; onFinish: (r: RoundResult) => void }) {
  const words = useMemo(() => shuffled(spellable(content, young)).slice(0, young ? 4 : 6), [content, young])
  const [i, setI] = useState(0)
  const [typed, setTyped] = useState<number[]>([])
  const [correct, setCorrect] = useState(0)
  const [state, setState] = useState<'play' | 'right' | 'wrong'>('play')
  const item = words[i]
  const tiles = useMemo(() => (item ? shuffled([...item.word].map((ch, k) => ({ ch, k })).concat(young ? [] : shuffled(LETTERS.map((x) => x.toLowerCase()).filter((x) => !item.word.includes(x))).slice(0, 2).map((ch, k) => ({ ch, k: 100 + k })))) : []), [item, young])
  useEffect(() => { if (item) void say(`Spell ${item.word}`) }, [item])
  if (!item) return null
  const word = typed.map((k) => tiles.find((t) => t.k === k)!.ch).join('')
  const next = (ok: boolean) => setTimeout(() => {
    const c = correct + (ok ? 1 : 0)
    if (i + 1 >= words.length) onFinish({ score: c * 100, maxScore: words.length * 100, correct: c, total: words.length, context: 'spell' })
    else { setCorrect(c); setI(i + 1); setTyped([]); setState('play') }
  }, ok ? 1100 : 2000)
  const tap = (k: number) => {
    if (state !== 'play' || typed.includes(k)) return
    const t = [...typed, k]
    setTyped(t)
    const w = t.map((x) => tiles.find((y) => y.k === x)!.ch).join('')
    if (w.length === item.word.length) {
      const ok = w === item.word
      setState(ok ? 'right' : 'wrong')
      void say(ok ? `Yes! ${item.word}!` : `It is ${[...item.word].join(' ')}. ${item.word}`)
      next(ok)
    }
  }
  return (
    <div className="flex flex-col items-center gap-4">
      <p className="font-bold text-slate-500">{i + 1} / {words.length}</p>
      <button onClick={() => void say(item.word)} className="flex flex-col items-center rounded-3xl bg-white p-5 shadow dark:bg-slate-800"><Pic item={item} className="text-8xl" /><span className="mt-1 text-base" lang="hi">{item.hindi}</span></button>
      <div className="flex gap-2">
        {[...item.word].map((_, k) => (
          <span key={k} className={cx('flex h-14 w-12 items-center justify-center rounded-2xl border-4 bg-white text-4xl font-extrabold dark:bg-slate-800',
            state === 'right' ? 'border-emerald-400' : state === 'wrong' ? 'border-rose-400' : 'border-dashed border-slate-300')}>{word[k] ?? ''}</span>
        ))}
      </div>
      {state === 'wrong' && <p className="text-2xl font-extrabold text-emerald-600">{item.word}</p>}
      <div className="flex max-w-sm flex-wrap justify-center gap-2">
        {tiles.map((t) => (
          <button key={t.k} disabled={typed.includes(t.k) || state !== 'play'} onClick={() => tap(t.k)}
            className="h-16 w-16 rounded-2xl bg-amber-300 text-4xl font-extrabold text-slate-900 shadow transition disabled:opacity-30">{t.ch}</button>
        ))}
      </div>
      <button onClick={() => setTyped(typed.slice(0, -1))} disabled={!typed.length || state !== 'play'} className="h-12 rounded-full bg-white px-5 font-bold shadow disabled:opacity-40 dark:bg-slate-800">⌫ Undo</button>
    </div>
  )
}

/** Memory Pairs: turn two cards at a time and find the matching pictures. */
function MemoryPairs({ content, young, onFinish }: { content: KidsContent; young: boolean; onFinish: (r: RoundResult) => void }) {
  const pairs = young ? 4 : 6
  const cards = useMemo(() => {
    const theme = pick1(pictureThemes(content).filter((t) => t.items.length >= pairs))
    const items = shuffled(theme.items).slice(0, pairs)
    return shuffled(items.flatMap((it, k) => [{ id: k * 2, pair: k, it }, { id: k * 2 + 1, pair: k, it }]))
  }, [content, pairs])
  const [open, setOpen] = useState<number[]>([])
  const [found, setFound] = useState<Set<number>>(new Set())
  const [moves, setMoves] = useState(0)
  const flip = (id: number) => {
    if (open.length === 2 || open.includes(id) || found.has(cards.find((c) => c.id === id)!.pair)) return
    const o = [...open, id]
    setOpen(o)
    const card = cards.find((c) => c.id === id)!
    void say(card.it.word)
    if (o.length === 2) {
      setMoves((m) => m + 1)
      const [a, b] = o.map((x) => cards.find((c) => c.id === x)!)
      setTimeout(() => {
        if (a.pair === b.pair) {
          const f = new Set(found).add(a.pair)
          setFound(f)
          if (f.size === pairs) {
            const extra = Math.max(0, moves + 1 - pairs)
            const correct = Math.max(1, pairs - Math.floor(extra / 2))
            onFinish({ score: correct * 100, maxScore: pairs * 100, correct, total: pairs, context: 'memory' })
          }
        }
        setOpen([])
      }, a.pair === b.pair ? 500 : 1000)
    }
  }
  return (
    <div className="flex flex-col items-center gap-3">
      <p className="font-bold text-slate-500">Pairs found: {found.size} / {pairs} · Turns: {moves}</p>
      <div className={cx('grid w-full max-w-md gap-3', young ? 'grid-cols-4' : 'grid-cols-4')}>
        {cards.map((c) => {
          const up = open.includes(c.id) || found.has(c.pair)
          return (
            <motion.button key={c.id} onClick={() => flip(c.id)} animate={{ scale: up ? [0.9, 1.05, 1] : 1 }} transition={{ duration: 0.25 }}
              className={cx('flex aspect-[3/4] items-center justify-center rounded-2xl text-5xl shadow', up ? 'bg-white dark:bg-slate-800' : 'bg-gradient-to-br from-violet-400 to-pink-400', found.has(c.pair) && 'ring-4 ring-emerald-400')}
              aria-label={up ? c.it.word : 'Hidden card'}>
              {up ? <Pic item={c.it} /> : <span className="text-3xl text-white">?</span>}
            </motion.button>
          )
        })}
      </div>
    </div>
  )
}

export type { KidTheme }
