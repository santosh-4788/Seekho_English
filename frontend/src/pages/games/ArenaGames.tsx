import { useEffect, useState, type ReactNode } from 'react'
import { ArrowRight, Check, Lightbulb, Volume2, X } from 'lucide-react'
import { shuffled, type RoundResult } from '../../features/games/games'
import { say } from '../../features/speech/speech'
import { api } from '../../services/api'
import { Button, Card, Skeleton, cx } from '../../components/ui'

/*
 * English Practice Arena — nine more games built on the device from learning-content/extras/games-2.json:
 * Describe the Picture, Word Association, Antonym Challenge, Grammar Detective, Story Completion,
 * Sentence Transformation, English Riddles, Translation Challenge and Conversation Completion.
 * Level 1 = beginner items, 2 = intermediate, 3 = advanced. A hint removes one wrong choice (that answer then
 * scores half). Wrong answers are saved to the learner's Mistake History.
 */

type Lvl = 'beginner' | 'intermediate' | 'advanced'
interface Item { options: string[]; answer: number; explanation: string; hi?: string; level: Lvl; [k: string]: unknown }
type Content = Record<string, Item[]>

export const ARENA: Record<string, { list: string; ask: string }> = {
  'describe-the-picture': { list: 'describePicture', ask: 'Which sentence describes the picture?' },
  'word-association': { list: 'wordAssociation', ask: 'Which word goes best with' },
  'antonym-challenge': { list: 'antonyms', ask: 'What is the opposite of' },
  'grammar-detective': { list: 'grammarDetective', ask: 'Find the wrong word or phrase' },
  'story-completion': { list: 'storyCompletion', ask: 'Choose the best ending' },
  'sentence-transformation': { list: 'transformation', ask: '' },
  'english-riddles': { list: 'riddles', ask: 'Solve the riddle' },
  'translation-challenge': { list: 'translation', ask: 'Choose the correct English' },
  'conversation-completion': { list: 'conversation', ask: 'What should B say?' },
}

let contentP: Promise<Content> | null = null
const loadContent = () => (contentP ??= import('../../../../learning-content/extras/games-2.json').then((m) => m.default as unknown as Content))
const LEVELS: Lvl[] = ['beginner', 'intermediate', 'advanced']

/** Picks the round: items of the chosen level first, topped up from the neighbouring levels. */
export function arenaRound(items: Item[], level: number, n = [8, 10, 12][level - 1] ?? 10): Item[] {
  const want = LEVELS[Math.min(2, Math.max(0, level - 1))]
  const same = shuffled(items.filter((x) => x.level === want))
  const rest = shuffled(items.filter((x) => x.level !== want))
  return [...same, ...rest].slice(0, n).map((x) => {
    const order = shuffled(x.options.map((_, i) => i))
    return { ...x, options: order.map((i) => x.options[i]), answer: order.indexOf(x.answer) }
  })
}

function promptOf(slug: string, x: Item): { body: ReactNode; speak?: string } {
  const scene = (rows: unknown) => <div className="my-2 space-y-1 text-center text-3xl leading-snug sm:text-4xl" role="img" aria-label="picture">{(rows as string[]).map((r, i) => <div key={i} className="whitespace-nowrap">{r}</div>)}</div>
  switch (slug) {
    case 'describe-the-picture': return { body: <>{ARENA[slug].ask}{scene(x.scene)}</> }
    case 'word-association': case 'antonym-challenge': return { body: <>{ARENA[slug].ask} <b>“{String(x.word)}”</b>?</>, speak: String(x.word) }
    case 'grammar-detective': return { body: <>{ARENA[slug].ask}: <b className="block pt-1">{String(x.sentence)}</b></> }
    case 'story-completion': return { body: <>{ARENA[slug].ask}: <b className="block pt-1">{String(x.story)}</b></> }
    case 'sentence-transformation': return { body: <><span className="font-semibold text-brand-700 dark:text-brand-300">{String(x.instruction)}:</span> <b className="block pt-1">{String(x.sentence)}</b></>, speak: String(x.sentence) }
    case 'english-riddles': return { body: <>{ARENA[slug].ask}: <b className="block pt-1">{String(x.riddle)}</b></>, speak: String(x.riddle) }
    case 'translation-challenge': return { body: <>{ARENA[slug].ask}: <b className="block pt-1" lang="hi">{String(x.hi)}</b></> }
    case 'conversation-completion': return { body: <>{ARENA[slug].ask}<span className="mt-1 block space-y-0.5">{(x.lines as string[]).map((l, i) => <span key={i} className="block font-medium">{l}</span>)}</span></> }
    default: return { body: null }
  }
}

export function ArenaGame({ slug, level, hindi, onFinish }: { slug: string; level: number; hindi: boolean; onFinish: (r: RoundResult) => void }) {
  const [qs, setQs] = useState<Item[] | null>(null)
  const [i, setI] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const [hidden, setHidden] = useState<number | null>(null)
  const [points, setPoints] = useState(0)
  const [right, setRight] = useState(0)
  useEffect(() => { void loadContent().then((c) => setQs(arenaRound(c[ARENA[slug].list] ?? [], level))) }, [slug, level])
  if (!qs) return <Skeleton className="h-64" />
  if (qs.length === 0) return <Card>This game has no questions yet.</Card>
  const q = qs[i]
  const ok = picked === q.answer
  const { body, speak } = promptOf(slug, q)
  const choose = (k: number) => {
    setPicked(k)
    const good = k === q.answer
    if (good) { setPoints((p) => p + (hidden === null ? 100 : 50)); setRight((r) => r + 1) }
    else {
      const prompt = slug === 'grammar-detective' ? String(q.sentence) : slug === 'translation-challenge' ? String(q.hi)
        : slug === 'conversation-completion' ? (q.lines as string[]).join(' / ') : typeof q.word === 'string' ? q.word : String(q.riddle ?? q.story ?? q.sentence ?? 'Picture description')
      void api('/api/mistakes', { method: 'POST', body: {
        source: 'game', key: `${slug}:${prompt}`.slice(0, 200), prompt, given: q.options[k],
        correct: slug === 'grammar-detective' ? String(q.correct) : q.options[q.answer], explanation: q.explanation, options: q.options, answer: q.answer,
      } }).catch(() => {})
    }
  }
  const next = () => {
    if (i + 1 >= qs.length) onFinish({ score: points, maxScore: qs.length * 100, correct: right, total: qs.length, context: slug })
    else { setI(i + 1); setPicked(null); setHidden(null) }
  }
  const hint = () => {
    const wrong = q.options.map((_, k) => k).filter((k) => k !== q.answer)
    setHidden(wrong[Math.floor(Math.random() * wrong.length)])
  }
  return (
    <Card>
      <div className="mb-3 flex items-center justify-between text-sm text-slate-500"><span>Question {i + 1} of {qs.length}</span><span>⭐ {points}</span></div>
      <div className="text-lg">{body}{speak && <button onClick={() => void say(speak)} className="ml-2 inline-flex rounded-full p-1.5 align-middle text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Listen"><Volume2 className="h-4 w-4" /></button>}</div>
      {slug === 'english-riddles' && typeof q.hint === 'string' && picked === null && hidden !== null && <p className="mt-1 text-sm text-amber-700 dark:text-amber-300">Hint: {q.hint}</p>}
      <div className="mt-4 grid gap-2">
        {q.options.map((o, k) => k === hidden && picked === null ? null : (
          <button key={k} disabled={picked !== null} onClick={() => choose(k)}
            className={cx('rounded-xl px-4 py-3 text-left ring-1 transition', picked === null ? 'ring-slate-200 hover:bg-slate-50 dark:ring-slate-700 dark:hover:bg-slate-800'
              : k === q.answer ? 'bg-emerald-50 ring-2 ring-emerald-500 dark:bg-emerald-900/30' : k === picked ? 'bg-rose-50 ring-2 ring-rose-400 dark:bg-rose-900/30' : 'opacity-60 ring-slate-200 dark:ring-slate-700')}>
            {o}
          </button>
        ))}
      </div>
      {picked === null && hidden === null && q.options.length > 2 && (
        <button onClick={hint} className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-amber-700 hover:underline dark:text-amber-300"><Lightbulb className="h-4 w-4" />Hint (removes one wrong answer, half points)</button>
      )}
      {picked !== null && (
        <div className={cx('mt-4 rounded-xl p-3 text-sm', ok ? 'bg-emerald-50 dark:bg-emerald-900/30' : 'bg-amber-50 dark:bg-amber-900/30')}>
          <p className="mb-1 flex items-center gap-1 font-semibold">{ok ? <><Check className="h-4 w-4 text-emerald-600" />Correct!</> : <><X className="h-4 w-4 text-rose-600" />Not quite — the answer is “{q.options[q.answer]}”.</>}</p>
          {slug === 'grammar-detective' && <p className="font-medium">Correct sentence: {String(q.correct)}</p>}
          <p>{q.explanation}</p>
          {hindi && q.hi && <p className="text-slate-600 dark:text-slate-300" lang="hi">{q.hi}</p>}
          <div className="mt-3 flex justify-end"><Button onClick={next}>{i + 1 >= qs.length ? 'See result' : 'Next'}<ArrowRight className="h-4 w-4" /></Button></div>
        </div>
      )}
    </Card>
  )
}
