import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Check, Delete, Volume2, X } from 'lucide-react'
import { choices, shuffled, type RoundResult } from '../../features/games/games'
import { say } from '../../features/speech/speech'
import { Button, Card, Input, Skeleton, cx } from '../../components/ui'
import { ARENA, ArenaGame } from './ArenaGames'

/*
 * Seven word games for adults that build their rounds on the device (no server data needed):
 * Idioms, Phrasal Verbs, Preposition Pop, Article Check, Confusing Words, Word Rescue and Sentence Sprint.
 * Levels: 1 = shorter and easier, 3 = longer and harder. Scores are saved like every other game.
 */

export const ADULT_EXTRA = new Set(['idioms', 'phrasal-verbs', 'preposition-pop', 'article-check', 'confusing-words', 'word-rescue', 'sentence-sprint', ...Object.keys(ARENA)])

interface Idiom { phrase: string; meaning: string; hindi: string; example: string }
interface Phrasal { verb: string; meaning: string; hindi: string; example: string; answerInExample: string }
interface Blank { sentence: string; answer: string; options?: string[]; why: string; hindi: string }
interface Content { idioms: Idiom[]; phrasalVerbs: Phrasal[]; prepositions: Blank[]; articles: Blank[]; confusing: Blank[] }
interface DictEntry { word: string; hindi: string; definition: string; level: string }
interface Phrase { en: string; hi: string }

let contentP: Promise<Content> | null = null
const loadContent = () => (contentP ??= import('../../../../learning-content/games/adult-games.json').then((m) => m.default as unknown as Content))
let wordsP: Promise<DictEntry[]> | null = null
const loadWords = () => (wordsP ??= Promise.all([
  import('../../../../learning-content/dictionary/core-1.json'), import('../../../../learning-content/dictionary/core-2.json'),
]).then((ms) => ms.flatMap((m) => (m.default as unknown as { entries: DictEntry[] }).entries)))
let phrasesP: Promise<Phrase[]> | null = null
const loadPhrases = () => (phrasesP ??= Promise.all([
  import('../../../../learning-content/practice/daily.json'), import('../../../../learning-content/practice/family.json'),
]).then((ms) => ms.flatMap((m) => (m.default as unknown as { categories: { phrases: Phrase[] }[] }).categories.flatMap((c) => c.phrases))))

const counts = (level: number) => ({ n: [8, 10, 12][level - 1] ?? 10, opts: level === 1 ? 3 : 4 })
const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').trim().split(/\s+/).filter(Boolean)

// ----------------------------------------------------------------------------------------- multiple-choice games
interface Q { prompt: React.ReactNode; speak?: string; options: string[]; answer: string; explain: React.ReactNode }

export function buildAdultQuestions(slug: string, c: Content, level: number): Q[] {
  const { n, opts } = counts(level)
  const fill = (s: string, a: string) => s.replace('___', `“${a}”`)
  if (slug === 'idioms') {
    return shuffled(c.idioms).slice(0, n).map((it) => ({
      prompt: <>What does <b>“{it.phrase}”</b> mean?</>, speak: it.phrase,
      options: choices(it.meaning, c.idioms.map((x) => x.meaning), opts), answer: it.meaning,
      explain: <><b>{it.phrase}</b> — {it.meaning}. <span lang="hi">({it.hindi})</span><br /><i>{it.example}</i></>,
    }))
  }
  if (slug === 'phrasal-verbs') {
    return shuffled(c.phrasalVerbs).slice(0, n).map((it, k) => level === 3 || (level === 2 && k % 2 === 1)
      ? {   // fill the gap with the right phrasal verb
        prompt: <>Complete: <b>{it.example}</b></>, options: choices(it.answerInExample.toLowerCase(), c.phrasalVerbs.map((x) => x.answerInExample.toLowerCase()), opts),
        answer: it.answerInExample.toLowerCase(), speak: undefined,
        explain: <><b>{fill(it.example, it.answerInExample)}</b><br />{it.verb} = {it.meaning} <span lang="hi">({it.hindi})</span></>,
      }
      : {
        prompt: <>What does <b>“{it.verb}”</b> mean?</>, speak: it.verb,
        options: choices(it.meaning, c.phrasalVerbs.map((x) => x.meaning), opts), answer: it.meaning,
        explain: <><b>{it.verb}</b> = {it.meaning} <span lang="hi">({it.hindi})</span><br /><i>{fill(it.example, it.answerInExample)}</i></>,
      })
  }
  const blanks = slug === 'preposition-pop' ? c.prepositions : slug === 'article-check' ? c.articles : c.confusing
  return shuffled(blanks).slice(0, n).map((it) => {
    const cap = /^[A-Z]/.test(it.answer)   // the answer starts a sentence, so all choices are capitalised
    const base = it.options ?? ['a', 'an', 'the']
    const options = shuffled(base.map((o) => (cap ? o[0].toUpperCase() + o.slice(1) : o)))
    return {
      prompt: <>Choose the right word: <b>{it.sentence.replace('___', '_____')}</b></>, options, answer: it.answer,
      explain: <><b>{fill(it.sentence, it.answer)}</b><br />{it.why} <span lang="hi">({it.hindi})</span></>,
    }
  })
}

function ChoiceGame({ slug, level, hindi, onFinish }: { slug: string; level: number; hindi: boolean; onFinish: (r: RoundResult) => void }) {
  const [qs, setQs] = useState<Q[] | null>(null)
  const [i, setI] = useState(0)
  const [picked, setPicked] = useState<string | null>(null)
  const [correct, setCorrect] = useState(0)
  useEffect(() => { void loadContent().then((c) => setQs(buildAdultQuestions(slug, c, level))) }, [slug, level])
  if (!qs) return <Skeleton className="h-64" />
  const q = qs[i]
  const ok = picked === q.answer
  const next = () => {
    const c = correct + (ok ? 1 : 0)
    if (i + 1 >= qs.length) onFinish({ score: c * 100, maxScore: qs.length * 100, correct: c, total: qs.length, context: slug })
    else { setCorrect(c); setI(i + 1); setPicked(null) }
  }
  return (
    <Card>
      <div className="mb-3 flex items-center justify-between text-sm text-slate-500"><span>Question {i + 1} of {qs.length}</span><span>✅ {correct + (picked && ok ? 1 : 0)}</span></div>
      <p className="text-lg">{q.prompt}{q.speak && <button onClick={() => void say(q.speak!)} className="ml-2 inline-flex rounded-full p-1.5 align-middle text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Listen"><Volume2 className="h-4 w-4" /></button>}</p>
      <div className="mt-4 grid gap-2">
        {q.options.map((o) => (
          <button key={o} disabled={!!picked} onClick={() => setPicked(o)}
            className={cx('rounded-xl px-4 py-3 text-left ring-1 transition', !picked ? 'ring-slate-200 hover:bg-slate-50 dark:ring-slate-700 dark:hover:bg-slate-800'
              : o === q.answer ? 'bg-emerald-50 ring-2 ring-emerald-500 dark:bg-emerald-900/30' : o === picked ? 'bg-rose-50 ring-2 ring-rose-400 dark:bg-rose-900/30' : 'opacity-60 ring-slate-200 dark:ring-slate-700')}>
            {o}
          </button>
        ))}
      </div>
      {picked && (
        <div className={cx('mt-4 rounded-xl p-3 text-sm', ok ? 'bg-emerald-50 dark:bg-emerald-900/30' : 'bg-amber-50 dark:bg-amber-900/30')}>
          <p className="mb-1 flex items-center gap-1 font-semibold">{ok ? <><Check className="h-4 w-4 text-emerald-600" />Correct!</> : <><X className="h-4 w-4 text-rose-600" />Not quite.</>}</p>
          <div className={cx(!hindi && '[&_[lang=hi]]:hidden')}>{q.explain}</div>
          <div className="mt-3 flex justify-end"><Button onClick={next}>{i + 1 >= qs.length ? 'See result' : 'Next'}<ArrowRight className="h-4 w-4" /></Button></div>
        </div>
      )}
    </Card>
  )
}

// ----------------------------------------------------------------------------------------- Word Rescue (guess the letters)
function WordRescue({ level, hindi, onFinish }: { level: number; hindi: boolean; onFinish: (r: RoundResult) => void }) {
  const [pool, setPool] = useState<DictEntry[] | null>(null)
  useEffect(() => {
    void loadWords().then((all) => {
      const fit = all.filter((e) => /^[a-z]+$/.test(e.word) && (level === 1 ? e.word.length <= 5 : level === 2 ? e.word.length >= 5 && e.word.length <= 7 : e.word.length >= 7))
      setPool(shuffled(fit).slice(0, 5))
    })
  }, [level])
  const [i, setI] = useState(0)
  const [guessed, setGuessed] = useState<Set<string>>(new Set())
  const [correct, setCorrect] = useState(0)
  if (!pool) return <Skeleton className="h-64" />
  const e = pool[i]
  const lives = 6
  const misses = [...guessed].filter((g) => !e.word.includes(g)).length
  const solved = [...e.word].every((ch) => guessed.has(ch))
  const lost = misses >= lives
  const guess = (ch: string) => { if (solved || lost || guessed.has(ch)) return; setGuessed(new Set(guessed).add(ch)) }
  const next = () => {
    const c = correct + (solved ? 1 : 0)
    if (i + 1 >= pool.length) onFinish({ score: c * 100, maxScore: pool.length * 100, correct: c, total: pool.length, context: 'word-rescue' })
    else { setCorrect(c); setI(i + 1); setGuessed(new Set()) }
  }
  return (
    <Card>
      <div className="mb-3 flex items-center justify-between text-sm text-slate-500"><span>Word {i + 1} of {pool.length}</span><span aria-label={`${lives - misses} lives left`}>{'❤️'.repeat(lives - misses)}{'🤍'.repeat(misses)}</span></div>
      <p className="text-sm text-slate-500">Clue</p>
      <p className="text-lg">{e.definition}</p>
      {hindi && <p className="text-base text-brand-700 dark:text-brand-300" lang="hi">हिंदी: {e.hindi}</p>}
      <div className="my-5 flex flex-wrap justify-center gap-1.5">
        {[...e.word].map((ch, k) => (
          <span key={k} className={cx('flex h-11 w-9 items-end justify-center border-b-4 pb-1 font-mono text-2xl font-bold uppercase sm:w-10', lost && !guessed.has(ch) ? 'border-rose-400 text-rose-600' : 'border-slate-400')}>
            {guessed.has(ch) || lost ? ch : ''}
          </span>
        ))}
      </div>
      {solved || lost ? (
        <div className={cx('rounded-xl p-3 text-sm', solved ? 'bg-emerald-50 dark:bg-emerald-900/30' : 'bg-amber-50 dark:bg-amber-900/30')}>
          <p className="font-semibold">{solved ? 'Rescued!' : 'The word was'} <b className="uppercase">{e.word}</b> <span lang="hi">({e.hindi})</span></p>
          <div className="mt-2 flex justify-end gap-2"><Button variant="secondary" onClick={() => void say(e.word)}><Volume2 className="h-4 w-4" />Listen</Button><Button onClick={next}>{i + 1 >= pool.length ? 'See result' : 'Next word'}<ArrowRight className="h-4 w-4" /></Button></div>
        </div>
      ) : (
        <div className="mx-auto max-w-md space-y-1">
          {['qwertyuiop', 'asdfghjkl', 'zxcvbnm'].map((row) => (
            <div key={row} className="flex justify-center gap-1">
              {[...row].map((k) => (
                <button key={k} onClick={() => guess(k)} disabled={guessed.has(k)}
                  className={cx('h-11 w-[9%] min-w-0 rounded-lg text-lg font-bold uppercase', !guessed.has(k) ? 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800' : e.word.includes(k) ? 'bg-emerald-200 text-emerald-900' : 'bg-slate-50 text-slate-300 dark:bg-slate-900 dark:text-slate-600')}>{k}</button>
              ))}
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}

// ----------------------------------------------------------------------------------------- Sentence Sprint (typing)
function SentenceSprint({ level, hindi, onFinish }: { level: number; hindi: boolean; onFinish: (r: RoundResult) => void }) {
  const [items, setItems] = useState<Phrase[] | null>(null)
  useEffect(() => {
    void loadPhrases().then((all) => {
      const fit = all.filter((p) => { const w = words(p.en).length; return level === 1 ? w <= 6 : level === 2 ? w >= 6 && w <= 9 : w >= 9 })
      setItems(shuffled(fit).slice(0, 5))
    })
  }, [level])
  const [i, setI] = useState(0)
  const [typed, setTyped] = useState('')
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [result, setResult] = useState<{ accuracy: number; wpm: number } | null>(null)
  const [correct, setCorrect] = useState(0)
  const [wpms, setWpms] = useState<number[]>([])
  const item = items?.[i]
  const target = useMemo(() => (item ? words(item.en) : []), [item])
  if (!items || !item) return <Skeleton className="h-64" />
  const check = () => {
    if (!typed.trim() || result) return
    const got = words(typed)
    let same = 0
    target.forEach((w, k) => { if (got[k] === w) same++ })
    const accuracy = Math.round((100 * same) / Math.max(target.length, got.length))
    const minutes = Math.max(1 / 60, (Date.now() - (startedAt ?? Date.now())) / 60000)
    setResult({ accuracy, wpm: Math.round(got.length / minutes) })
  }
  const next = () => {
    const ok = (result?.accuracy ?? 0) >= 90
    const c = correct + (ok ? 1 : 0)
    const w = [...wpms, result?.wpm ?? 0]
    if (i + 1 >= items.length) {
      const avg = Math.round(w.reduce((a, b) => a + b, 0) / w.length)
      onFinish({ score: c * 100 + Math.min(avg, 200), maxScore: items.length * 100 + 200, correct: c, total: items.length, context: `wpm-${avg}` })
    } else { setCorrect(c); setWpms(w); setI(i + 1); setTyped(''); setResult(null); setStartedAt(null) }
  }
  return (
    <Card>
      <div className="mb-3 flex items-center justify-between text-sm text-slate-500"><span>Sentence {i + 1} of {items.length}</span><span>Type it exactly — the clock starts with your first key</span></div>
      <p className="select-none rounded-xl bg-slate-50 p-4 text-xl font-medium dark:bg-slate-800/60">{item.en}</p>
      {hindi && <p className="mt-1 text-sm text-slate-500" lang="hi">{item.hi}</p>}
      <Input className="mt-4 h-12 text-base" value={typed} disabled={!!result} autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder="Type the sentence here"
        onChange={(e) => { if (!startedAt) setStartedAt(Date.now()); setTyped(e.target.value) }} onKeyDown={(e) => { if (e.key === 'Enter') check() }} aria-label="Type the sentence" />
      {!result ? (
        <div className="mt-3 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setTyped('')} disabled={!typed}><Delete className="h-4 w-4" />Clear</Button>
          <Button onClick={check} disabled={!typed.trim()}><Check className="h-4 w-4" />Check</Button>
        </div>
      ) : (
        <div className={cx('mt-3 rounded-xl p-3 text-sm', result.accuracy >= 90 ? 'bg-emerald-50 dark:bg-emerald-900/30' : 'bg-amber-50 dark:bg-amber-900/30')}>
          <p className="font-semibold">{result.accuracy >= 90 ? 'Well typed!' : 'Some words were different.'} Accuracy {result.accuracy}% · {result.wpm} words per minute</p>
          <div className="mt-2 flex justify-end"><Button onClick={next}>{i + 1 >= items.length ? 'See result' : 'Next sentence'}<ArrowRight className="h-4 w-4" /></Button></div>
        </div>
      )}
    </Card>
  )
}

export function AdultExtraGame({ slug, level, hindi, onFinish }: { slug: string; level: number; hindi: boolean; onFinish: (r: RoundResult) => void }) {
  if (slug in ARENA) return <ArenaGame slug={slug} level={level} hindi={hindi} onFinish={onFinish} />
  if (slug === 'word-rescue') return <WordRescue level={level} hindi={hindi} onFinish={onFinish} />
  if (slug === 'sentence-sprint') return <SentenceSprint level={level} hindi={hindi} onFinish={onFinish} />
  return <ChoiceGame slug={slug} level={level} hindi={hindi} onFinish={onFinish} />
}
