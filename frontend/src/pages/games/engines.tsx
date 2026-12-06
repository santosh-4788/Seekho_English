import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Check, Heart, Lightbulb, MapPin, SkipForward, Timer, Undo2, Volume2, X } from 'lucide-react'
import { isCorrect } from '../../features/learn/answers'
import { buildWordSearch, choices, lineCells, scrambleWord, seeded, shuffled, type RoundResult } from '../../features/games/games'
import { say } from '../../features/speech/speech'
import type { GameData, Question } from '../../services/types'
import { Button, Card, Input, cx } from '../../components/ui'

export interface EngineProps { slug: string; data: GameData; level: number; hindi: boolean; onFinish: (r: RoundResult) => void }

// ------------------------------------------------------------------ shared bits

function useCountdown(seconds: number | null, onZero: () => void, running = true) {
  const [left, setLeft] = useState(seconds)
  const zero = useRef(onZero)
  zero.current = onZero
  useEffect(() => { setLeft(seconds) }, [seconds])
  useEffect(() => {
    if (left === null || !running) return
    if (left <= 0) { zero.current(); return }
    const t = setTimeout(() => setLeft((l) => (l === null ? null : l - 1)), 1000)
    return () => clearTimeout(t)
  }, [left, running])
  return left
}

function Hud({ score, progress, total, timeLeft, lives }: { score: number; progress: number; total?: number; timeLeft?: number | null; lives?: number }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-100 px-4 py-2 text-sm font-semibold dark:bg-slate-800">
      <span>⭐ {score} points</span>
      {total !== undefined && <span>{Math.min(progress + 1, total)} / {total}</span>}
      {lives !== undefined && <span className="flex gap-0.5" aria-label={`${lives} lives`}>{Array.from({ length: 3 }, (_, i) => <Heart key={i} className={cx('h-4 w-4', i < lives ? 'fill-rose-500 text-rose-500' : 'text-slate-300')} />)}</span>}
      {timeLeft !== undefined && timeLeft !== null && <span className={cx('inline-flex items-center gap-1 font-mono', timeLeft <= 5 && 'text-rose-600')}><Timer className="h-4 w-4" />{timeLeft}s</span>}
    </div>
  )
}

function Flash({ ok, text }: { ok: boolean; text: string }) {
  return <p className={cx('mt-3 rounded-xl px-3 py-2 text-sm font-medium', ok ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200' : 'bg-rose-50 text-rose-800 dark:bg-rose-900/30 dark:text-rose-200')} role="status">{ok ? '✓ ' : '✗ '}{text}</p>
}

const perQuestionSeconds = (level: number) => Math.max(8, 22 - level * 3)

// ------------------------------------------------------------------ CHOICE: many games share this

interface ChoiceRound { prompt: string; sub?: string; audio?: string; options: string[]; answer: string; explain?: string }

function choiceRounds(slug: string, data: GameData, level: number): { rounds: ChoiceRound[]; mode: 'fixed' | 'lives' | 'speed' | 'treasure' } {
  const r = seeded(data.seed)
  const mcq = (q: Question): ChoiceRound => q.type === 'TrueFalse'
    ? { prompt: q.prompt, options: ['True', 'False'], answer: q.answer === 'true' ? 'True' : 'False', explain: q.explanation ?? undefined }
    : { prompt: q.prompt, options: q.options, answer: q.options[Number(q.answer)], explain: q.explanation ?? undefined }
  const words = data.words
  const optionCount = level <= 1 ? 3 : 4
  switch (slug) {
    case 'synonym-antonym':
      return {
        mode: 'fixed', rounds: words.slice(0, 10).map((w) => {
          const useSyn = w.synonyms.length > 0 && (w.antonyms.length === 0 || r() < 0.5)
          const answer = useSyn ? w.synonyms[0] : w.antonyms[0]
          const pool = words.flatMap((x) => [x.word, ...x.synonyms, ...x.antonyms]).filter((x) => !w.synonyms.includes(x) && !w.antonyms.includes(x) && x !== w.word)
          return { prompt: useSyn ? `Which word means the SAME as “${w.word}”?` : `Which word is the OPPOSITE of “${w.word}”?`, options: choices(answer, pool, optionCount, r), answer, sub: w.hindi ?? undefined }
        }),
      }
    case 'missing-word':
      return {
        mode: 'fixed', rounds: words.filter((w) => w.example).slice(0, 10).map((w) => {
          const blanked = w.example!.replace(new RegExp(`\\b${w.word}\\w*\\b`, 'i'), '_____')
          const pool = words.filter((x) => x.partOfSpeech === w.partOfSpeech).map((x) => x.word)
          return { prompt: blanked, options: choices(w.word, pool.length >= 4 ? pool : words.map((x) => x.word), optionCount, r), answer: w.word, sub: w.hindi ?? undefined }
        }),
      }
    case 'listening-guess': {
      const qs = data.questions.slice(0, 10)
      return { mode: 'fixed', rounds: qs.map((q) => ({ prompt: 'Listen and choose what you heard.', audio: q.answer, options: choices(q.answer, data.questions.map((x) => x.answer), optionCount, r), answer: q.answer })) }
    }
    case 'complete-the-sentence': {
      const qs = data.questions.slice(0, 10)
      return { mode: 'fixed', rounds: qs.map((q) => ({ prompt: q.prompt, options: choices(q.answer, data.questions.map((x) => x.answer), optionCount, r), answer: q.answer, explain: q.explanation ?? undefined })) }
    }
    case 'grammar-battle': return { mode: 'lives', rounds: data.questions.slice(0, 20).map(mcq) }
    case 'vocabulary-speed-test': return { mode: 'speed', rounds: data.questions.map(mcq) }
    case 'grammar-treasure-hunt': return { mode: 'treasure', rounds: data.questions.map(mcq) }
    default: return { mode: 'fixed', rounds: data.questions.slice(0, 10).map(mcq) }   // vocabulary-challenge
  }
}

const TREASURE_STOPS = 6

export function ChoiceEngine({ slug, data, level, hindi, onFinish }: EngineProps) {
  const { rounds, mode } = useMemo(() => choiceRounds(slug, data, level), [slug, data, level])
  const [i, setI] = useState(0)
  const [score, setScore] = useState(0)
  const [correct, setCorrect] = useState(0)
  const [answered, setAnswered] = useState(0)
  const [lives, setLives] = useState(3)
  const [picked, setPicked] = useState<string | null>(null)
  const [stop, setStop] = useState(0)
  const done = useRef(false)
  const round = rounds[i]
  const finish = (s = score, c = correct, a = answered) => {
    if (done.current) return
    done.current = true
    const total = mode === 'treasure' ? TREASURE_STOPS : Math.max(1, a)
    const max = mode === 'speed' ? Math.max(1, a) * 10 : mode === 'treasure' ? TREASURE_STOPS * 100 : mode === 'lives' ? rounds.length * 150 : rounds.length * 150
    onFinish({ score: Math.min(s, max), maxScore: max, correct: mode === 'treasure' ? Math.min(c, TREASURE_STOPS) : c, total })
  }
  const speedLeft = useCountdown(mode === 'speed' ? 60 : null, () => finish())
  const qLeft = useCountdown(mode === 'speed' || picked ? null : perQuestionSeconds(level), () => choose('__timeout__'), !picked)
  useEffect(() => { if (round?.audio) void say(round.audio, { slow: level <= 2 }) }, [i]) // eslint-disable-line react-hooks/exhaustive-deps

  function choose(option: string) {
    if (!round || picked) return
    const ok = option === round.answer
    setPicked(option)
    const a = answered + 1
    const c = correct + (ok ? 1 : 0)
    const gain = ok ? (mode === 'speed' ? 10 : mode === 'treasure' ? 100 : 100 + Math.max(0, (qLeft ?? 0)) * 3) : mode === 'treasure' ? -20 : 0
    const s = Math.max(0, score + gain)
    setAnswered(a); setCorrect(c); setScore(s)
    const nextStop = ok && mode === 'treasure' ? stop + 1 : stop
    if (mode === 'treasure') setStop(nextStop)
    const l = mode === 'lives' && !ok ? lives - 1 : lives
    setLives(l)
    setTimeout(() => {
      const outOfRounds = i + 1 >= rounds.length
      if ((mode === 'lives' && l <= 0) || (mode === 'treasure' && nextStop >= TREASURE_STOPS) || outOfRounds) finish(s, mode === 'treasure' ? nextStop : c, a)
      else { setI(i + 1); setPicked(null) }
    }, mode === 'speed' ? 350 : ok ? 900 : 1800)
  }

  if (!round) return <p className="text-sm text-slate-500">No questions available for this level yet.</p>
  return (
    <div>
      <Hud score={score} progress={i} total={mode === 'fixed' ? rounds.length : undefined} lives={mode === 'lives' ? lives : undefined}
        timeLeft={mode === 'speed' ? speedLeft : qLeft} />
      {mode === 'treasure' && (
        <div className="mb-4 flex items-center justify-between rounded-2xl bg-amber-50 p-3 dark:bg-amber-900/20" aria-label={`Stop ${stop} of ${TREASURE_STOPS}`}>
          {Array.from({ length: TREASURE_STOPS + 1 }, (_, s) => (
            <span key={s} className={cx('flex h-9 w-9 items-center justify-center rounded-full text-lg', s < stop ? 'bg-emerald-400' : s === stop ? 'bg-amber-300 ring-2 ring-amber-500' : 'bg-white dark:bg-slate-800')}>
              {s === TREASURE_STOPS ? '💰' : s === stop ? <MapPin className="h-5 w-5" /> : s < stop ? '✓' : ''}
            </span>
          ))}
        </div>
      )}
      <Card>
        {round.audio
          ? <div className="flex items-center gap-2"><p className="text-lg font-medium">{round.prompt}</p><Button size="sm" variant="secondary" onClick={() => void say(round.audio!, { slow: true })}><Volume2 className="h-4 w-4" />Again</Button></div>
          : <p className="text-lg font-medium">{round.prompt}</p>}
        {hindi && round.sub && <p className="text-sm text-slate-500" lang="hi">{round.sub}</p>}
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {round.options.map((o) => (
            <button key={o} disabled={!!picked} onClick={() => choose(o)}
              className={cx('rounded-xl px-4 py-3 text-left ring-1 transition', picked && o === round.answer ? 'bg-emerald-100 ring-emerald-500 dark:bg-emerald-900/40'
                : picked === o ? 'bg-rose-100 ring-rose-500 dark:bg-rose-900/40' : 'ring-slate-200 hover:bg-slate-50 dark:ring-slate-700 dark:hover:bg-slate-800')}>{o}</button>
          ))}
        </div>
        {picked && mode !== 'speed' && <Flash ok={picked === round.answer} text={picked === round.answer ? 'Correct!' : `${picked === '__timeout__' ? "Time's up. " : ''}Answer: ${round.answer}${round.explain ? ` — ${round.explain}` : ''}`} />}
      </Card>
      {mode === 'speed' && <Button className="mt-3" variant="ghost" onClick={() => finish()}>Stop now</Button>}
    </div>
  )
}

// ------------------------------------------------------------------ LETTER games

export function GuessEngine({ data, level, hindi, onFinish }: EngineProps) {
  const words = useMemo(() => data.words.filter((w) => w.word.length >= 3 && w.word.length <= 4 + level * 2).slice(0, 5), [data, level])
  const [i, setI] = useState(0)
  const [guessed, setGuessed] = useState<string[]>([])
  const [score, setScore] = useState(0)
  const [solved, setSolved] = useState(0)
  const w = words[i]
  const target = w?.word.toLowerCase() ?? ''
  const wrong = guessed.filter((g) => !target.includes(g)).length
  const won = !!w && [...target].every((ch) => !/[a-z]/.test(ch) || guessed.includes(ch))
  const lost = wrong >= 6
  const next = () => {
    const s = score + (won ? 100 + (6 - wrong) * 10 : 0), n = solved + (won ? 1 : 0)
    setScore(s); setSolved(n)
    if (i + 1 >= words.length) onFinish({ score: s, maxScore: words.length * 160, correct: n, total: words.length })
    else { setI(i + 1); setGuessed([]) }
  }
  if (!w) return <p className="text-sm text-slate-500">No words for this level yet.</p>
  return (
    <div>
      <Hud score={score} progress={i} total={words.length} />
      <Card className="text-center">
        <p className="text-sm text-slate-500">Clue</p>
        <p className="text-xl font-semibold" lang="hi">{w.hindi}</p>
        {(level >= 3 || !hindi) && w.definition && <p className="text-sm text-slate-500">{w.definition}</p>}
        <p className="mt-4 font-mono text-3xl tracking-[0.3em]">{[...target].map((ch) => (!/[a-z]/.test(ch) || guessed.includes(ch) || lost ? ch : '_')).join('')}</p>
        <p className="mt-2 text-sm text-slate-500">Wrong guesses: {wrong} / 6</p>
        {!won && !lost && (
          <div className="mx-auto mt-4 flex max-w-md flex-wrap justify-center gap-1.5">
            {'abcdefghijklmnopqrstuvwxyz'.split('').map((ch) => (
              <button key={ch} disabled={guessed.includes(ch)} onClick={() => setGuessed([...guessed, ch])}
                className={cx('h-10 w-10 rounded-lg font-semibold uppercase ring-1', guessed.includes(ch) ? (target.includes(ch) ? 'bg-emerald-100 ring-emerald-300' : 'bg-slate-100 text-slate-400 ring-slate-200 dark:bg-slate-800') : 'ring-slate-300 hover:bg-slate-50 dark:ring-slate-600 dark:hover:bg-slate-800')}>{ch}</button>
            ))}
          </div>
        )}
        {(won || lost) && <><Flash ok={won} text={won ? 'You got it!' : `The word was “${w.word}”.`} /><Button className="mt-3" onClick={next}>Next</Button></>}
      </Card>
    </div>
  )
}

export function ScrambleEngine({ data, level, hindi, onFinish }: EngineProps) {
  const words = useMemo(() => data.words.filter((w) => w.word.length >= 3 && w.word.length <= 4 + level * 2).slice(0, 8), [data, level])
  const [i, setI] = useState(0)
  const [built, setBuilt] = useState<number[]>([])
  const [score, setScore] = useState(0)
  const [solved, setSolved] = useState(0)
  const [result, setResult] = useState<boolean | null>(null)
  const w = words[i]
  const letters = useMemo(() => (w ? scrambleWord(w.word) : []), [w])
  const guess = built.map((b) => letters[b]).join('')
  const check = () => setResult(guess === w.word.toLowerCase())
  const next = () => {
    const s = score + (result ? 100 : 0), n = solved + (result ? 1 : 0)
    setScore(s); setSolved(n); setResult(null); setBuilt([])
    if (i + 1 >= words.length) onFinish({ score: s, maxScore: words.length * 100, correct: n, total: words.length })
    else setI(i + 1)
  }
  if (!w) return <p className="text-sm text-slate-500">No words for this level yet.</p>
  return (
    <div>
      <Hud score={score} progress={i} total={words.length} />
      <Card className="text-center">
        {hindi && <p className="text-lg" lang="hi">{w.hindi}</p>}
        {w.definition && <p className="text-sm text-slate-500">{w.definition}</p>}
        <div className="mt-4 flex min-h-14 flex-wrap justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-200 p-2 dark:border-slate-700">
          {built.map((b, k) => <button key={k} disabled={result !== null} onClick={() => setBuilt(built.filter((_, x) => x !== k))} className="h-11 w-11 rounded-lg bg-brand-600 text-lg font-bold uppercase text-white">{letters[b]}</button>)}
        </div>
        <div className="mt-3 flex flex-wrap justify-center gap-1.5">
          {letters.map((l, k) => !built.includes(k) && <button key={k} disabled={result !== null} onClick={() => setBuilt([...built, k])} className="h-11 w-11 rounded-lg text-lg font-bold uppercase ring-1 ring-slate-300 hover:bg-slate-50 dark:ring-slate-600 dark:hover:bg-slate-800">{l}</button>)}
        </div>
        {result === null
          ? <div className="mt-4 flex justify-center gap-2"><Button variant="ghost" onClick={() => setBuilt([])}><Undo2 className="h-4 w-4" />Clear</Button><Button disabled={built.length !== letters.length} onClick={check}>Check</Button></div>
          : <><Flash ok={result} text={result ? 'Correct!' : `It was “${w.word}”.`} /><Button className="mt-3" onClick={next}>Next</Button></>}
      </Card>
    </div>
  )
}

export function SpellingEngine({ data, level, hindi, onFinish }: EngineProps) {
  const words = useMemo(() => data.words.filter((w) => w.word.length >= 3 && w.word.length <= 5 + level * 2).slice(0, 8), [data, level])
  const [i, setI] = useState(0)
  const [value, setValue] = useState('')
  const [result, setResult] = useState<boolean | null>(null)
  const [score, setScore] = useState(0)
  const [solved, setSolved] = useState(0)
  const w = words[i]
  useEffect(() => { if (w) void say(w.word) }, [w])
  const next = () => {
    const s = score + (result ? 100 : 0), n = solved + (result ? 1 : 0)
    setScore(s); setSolved(n); setResult(null); setValue('')
    if (i + 1 >= words.length) onFinish({ score: s, maxScore: words.length * 100, correct: n, total: words.length })
    else setI(i + 1)
  }
  if (!w) return <p className="text-sm text-slate-500">No words for this level yet.</p>
  return (
    <div>
      <Hud score={score} progress={i} total={words.length} />
      <Card className="text-center">
        <div className="flex justify-center gap-2">
          <Button variant="secondary" onClick={() => void say(w.word)}><Volume2 className="h-4 w-4" />Hear the word</Button>
          <Button variant="ghost" onClick={() => void say(w.word, { slow: true })}>Slowly</Button>
        </div>
        {w.example && level >= 2 && <p className="mt-3 text-sm text-slate-500">Used in a sentence: “{w.example.replace(new RegExp(w.word, 'ig'), '_____')}”</p>}
        {hindi && result === false && <p className="mt-1 text-sm" lang="hi">{w.hindi}</p>}
        <form className="mx-auto mt-4 flex max-w-sm gap-2" onSubmit={(e) => { e.preventDefault(); if (value.trim() && result === null) setResult(value.trim().toLowerCase() === w.word.toLowerCase()) }}>
          <Input value={value} onChange={(e) => setValue(e.target.value)} disabled={result !== null} autoComplete="off" autoCapitalize="off" spellCheck={false} aria-label="Spelling" className="text-center text-lg" />
          {result === null && <Button type="submit" disabled={!value.trim()}>Check</Button>}
        </form>
        {result !== null && <><Flash ok={result} text={result ? 'Perfect spelling!' : `Correct spelling: ${w.word}`} /><Button className="mt-3" onClick={next}>Next</Button></>}
      </Card>
    </div>
  )
}

// ------------------------------------------------------------------ TYPED race (fill in the blanks)

export function TypedRaceEngine({ data, level, onFinish }: EngineProps) {
  const qs = data.questions
  const [i, setI] = useState(0)
  const [value, setValue] = useState('')
  const [score, setScore] = useState(0)
  const [correct, setCorrect] = useState(0)
  const [last, setLast] = useState<{ ok: boolean; answer: string } | null>(null)
  const done = useRef(false)
  const end = (s: number, c: number, answered: number) => { if (done.current) return; done.current = true; onFinish({ score: s, maxScore: Math.max(1, answered) * 100, correct: c, total: Math.max(1, answered) }) }
  const left = useCountdown(150 - level * 15, () => end(score, correct, i))
  const q = qs[i]
  const submit = (skip = false) => {
    if (!q) return
    const ok = !skip && isCorrect(value, q.answer, q.accept)
    const s = score + (ok ? 100 : 0), c = correct + (ok ? 1 : 0)
    setScore(s); setCorrect(c); setLast({ ok, answer: q.answer }); setValue('')
    if (i + 1 >= qs.length) end(s, c, i + 1)
    else setI(i + 1)
  }
  if (!q) return <p className="text-sm text-slate-500">No questions for this level yet.</p>
  return (
    <div>
      <Hud score={score} progress={i} total={qs.length} timeLeft={left} />
      <Card>
        <p className="text-lg font-medium">{q.prompt.replace('___', '_____')}</p>
        {q.promptHindi && <p className="text-sm text-slate-500">{q.promptHindi}</p>}
        <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (value.trim()) submit() }}>
          <Input value={value} onChange={(e) => setValue(e.target.value)} autoFocus autoComplete="off" autoCapitalize="off" spellCheck={false} aria-label="Missing word" />
          <Button type="submit" disabled={!value.trim()}><Check className="h-4 w-4" /></Button>
          <Button type="button" variant="ghost" onClick={() => submit(true)} aria-label="Skip"><SkipForward className="h-4 w-4" /></Button>
        </form>
        {last && <Flash ok={last.ok} text={last.ok ? 'Correct!' : `Previous answer: ${last.answer}`} />}
      </Card>
    </div>
  )
}

// ------------------------------------------------------------------ TILES (sentence formation / rearrangement)

export function TilesEngine({ slug, data, hindi, onFinish }: EngineProps) {
  const items = useMemo(() => data.questions.slice(0, 5).map((q) => {
    const words = q.answer.trim().split(/\s+/)
    const extra = slug === 'sentence-formation'
      ? shuffled(data.questions.filter((x) => x.key !== q.key).flatMap((x) => x.answer.split(/\s+/)).filter((x) => !words.includes(x))).slice(0, 2) : []
    return { q, tiles: shuffled([...words, ...extra].map((w, i) => ({ w, i }))) }
  }), [slug, data])
  const [i, setI] = useState(0)
  const [chosen, setChosen] = useState<number[]>([])
  const [result, setResult] = useState<boolean | null>(null)
  const [score, setScore] = useState(0)
  const [correct, setCorrect] = useState(0)
  const item = items[i]
  const sentence = chosen.map((c) => item.tiles.find((t) => t.i === c)!.w).join(' ')
  const next = () => {
    const s = score + (result ? 100 : 0), c = correct + (result ? 1 : 0)
    setScore(s); setCorrect(c); setResult(null); setChosen([])
    if (i + 1 >= items.length) onFinish({ score: s, maxScore: items.length * 100, correct: c, total: items.length })
    else setI(i + 1)
  }
  if (!item) return <p className="text-sm text-slate-500">No sentences for this level yet.</p>
  return (
    <div>
      <Hud score={score} progress={i} total={items.length} />
      <Card>
        <p className="text-lg font-medium" lang={slug === 'sentence-formation' ? 'hi' : undefined}>{slug === 'sentence-formation' ? item.q.prompt : 'Put the words in the right order.'}</p>
        {slug === 'sentence-formation' && <p className="text-sm text-slate-500">Build the English sentence. Some tiles are extra!</p>}
        <div className="mt-4 min-h-14 rounded-xl border-2 border-dashed border-slate-200 p-2 dark:border-slate-700">
          <div className="flex flex-wrap gap-1.5">{chosen.map((c) => <button key={c} disabled={result !== null} onClick={() => setChosen(chosen.filter((x) => x !== c))} className="rounded-lg bg-brand-600 px-3 py-1.5 text-white">{item.tiles.find((t) => t.i === c)!.w}</button>)}</div>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">{item.tiles.filter((t) => !chosen.includes(t.i)).map((t) => <button key={t.i} disabled={result !== null} onClick={() => setChosen([...chosen, t.i])} className="rounded-lg px-3 py-1.5 ring-1 ring-slate-300 hover:bg-slate-50 dark:ring-slate-600 dark:hover:bg-slate-800">{t.w}</button>)}</div>
        {result === null
          ? <div className="mt-4 flex gap-2"><Button variant="ghost" onClick={() => setChosen([])}><Undo2 className="h-4 w-4" />Clear</Button><Button disabled={chosen.length === 0} onClick={() => setResult(isCorrect(sentence, item.q.answer, item.q.accept))}>Check</Button></div>
          : <><Flash ok={result} text={result ? 'Well built!' : `Answer: ${item.q.answer}`} />{hindi && item.q.explanation && <p className="mt-1 text-sm text-slate-500">{item.q.explanation}</p>}<Button className="mt-3" onClick={next}>Next</Button></>}
      </Card>
    </div>
  )
}

// ------------------------------------------------------------------ MEMORY cards

export function MemoryEngine({ data, level, hindi, onFinish }: EngineProps) {
  const pairs = [4, 6, 8, 8, 10][level - 1] ?? 6
  const cards = useMemo(() => shuffled(data.words.filter((w) => w.hindi).slice(0, pairs).flatMap((w, k) => [
    { id: `${k}e`, pair: k, text: w.word }, { id: `${k}h`, pair: k, text: hindi ? w.hindi! : (w.definition ?? w.hindi!) },
  ])), [data, pairs, hindi])
  const [open, setOpen] = useState<string[]>([])
  const [matched, setMatched] = useState<number[]>([])
  const [tries, setTries] = useState(0)
  const total = cards.length / 2
  const flip = (id: string) => {
    if (open.length === 2 || open.includes(id)) return
    const next = [...open, id]
    setOpen(next)
    if (next.length === 2) {
      const [a, b] = next.map((x) => cards.find((c) => c.id === x)!)
      const t = tries + 1
      setTries(t)
      setTimeout(() => {
        if (a.pair === b.pair) {
          const m = [...matched, a.pair]
          setMatched(m)
          if (m.length === total) onFinish({ score: Math.max(0, total * 100 - (t - total) * 10), maxScore: total * 100, correct: total, total: t })
        }
        setOpen([])
      }, a.pair === b.pair ? 400 : 900)
    }
  }
  return (
    <div>
      <Hud score={matched.length * 100} progress={matched.length} total={total} />
      <p className="mb-2 text-sm text-slate-500">Find each word and its {hindi ? 'Hindi meaning' : 'meaning'}. Tries: {tries}</p>
      <div className={cx('grid gap-2', cards.length > 12 ? 'grid-cols-4 sm:grid-cols-5' : 'grid-cols-3 sm:grid-cols-4')}>
        {cards.map((c) => {
          const shown = open.includes(c.id) || matched.includes(c.pair)
          return (
            <button key={c.id} onClick={() => flip(c.id)} disabled={matched.includes(c.pair)} aria-label={shown ? c.text : 'Hidden card'}
              className={cx('flex h-20 items-center justify-center rounded-xl p-2 text-center text-sm font-medium transition', matched.includes(c.pair) ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100' : shown ? 'bg-white ring-2 ring-brand-400 dark:bg-slate-800' : 'bg-gradient-to-br from-brand-500 to-violet-500 text-white')}
              lang={/[ऀ-ॿ]/.test(c.text) ? 'hi' : undefined}>
              {shown ? c.text : '?'}
            </button>
          )
        })}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ PICTURE matching

export function MatchEngine({ data, level, onFinish, big = false }: EngineProps & { big?: boolean }) {
  const count = big ? [3, 4, 5][level - 1] ?? 4 : [4, 5, 6, 7, 8][level - 1] ?? 6
  const items = useMemo(() => data.pictures.slice(0, count), [data, count])
  const words = useMemo(() => shuffled(items), [items])
  const [selected, setSelected] = useState<string | null>(null)
  const [done, setDone] = useState<string[]>([])
  const [mistakes, setMistakes] = useState(0)
  const [wrong, setWrong] = useState<string | null>(null)
  const pickWord = (word: string) => {
    if (!selected || done.includes(word)) return
    if (word === selected) {
      void say(word)
      const d = [...done, word]
      setDone(d); setSelected(null)
      if (d.length === items.length) setTimeout(() => onFinish({ score: Math.max(0, items.length * 100 - mistakes * 20), maxScore: items.length * 100, correct: items.length, total: items.length + mistakes }), 500)
    } else { setMistakes(mistakes + 1); setWrong(word); setTimeout(() => setWrong(null), 600) }
  }
  return (
    <div>
      {!big && <Hud score={done.length * 100} progress={done.length} total={items.length} />}
      <p className="mb-3 text-center text-sm text-slate-500">Tap a picture, then its word.</p>
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">{items.map((p) => (
          <button key={p.word} disabled={done.includes(p.word)} onClick={() => { setSelected(p.word); void say(p.word) }}
            className={cx('flex w-full items-center justify-center rounded-2xl py-3 ring-2 transition', big ? 'text-6xl' : 'text-4xl', done.includes(p.word) ? 'opacity-40 ring-emerald-300' : selected === p.word ? 'ring-brand-500 scale-105' : 'ring-slate-200 dark:ring-slate-700')} aria-label={`Picture ${p.word}`}>{p.emoji}</button>
        ))}</div>
        <div className="space-y-2">{words.map((p) => (
          <button key={p.word} disabled={done.includes(p.word) || !selected} onClick={() => pickWord(p.word)}
            className={cx('flex w-full items-center justify-center rounded-2xl font-bold ring-2 transition', big ? 'py-6 text-2xl' : 'py-5 text-lg', done.includes(p.word) ? 'bg-emerald-100 ring-emerald-300 dark:bg-emerald-900/40' : wrong === p.word ? 'bg-rose-100 ring-rose-400' : 'ring-slate-200 dark:ring-slate-700')}>{p.word}</button>
        ))}</div>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ WORD SEARCH

export function WordSearchEngine({ data, level, onFinish }: EngineProps) {
  const size = [7, 8, 9, 10, 11][level - 1] ?? 8
  const puzzle = useMemo(() => {
    const words = data.pictures.map((p) => p.word.toUpperCase()).filter((w) => /^[A-Z]+$/.test(w) && w.length >= 3 && w.length <= size)
    for (let tries = 0; tries < 5; tries++) {
      const p = buildWordSearch(shuffled(words).slice(0, 4 + level), size, level >= 3)
      if (p && p.placed.length >= 4) return p
    }
    return buildWordSearch(words.slice(0, 4), size, false)
  }, [data, level, size])
  const [found, setFound] = useState<string[]>([])
  const [start, setStart] = useState<[number, number] | null>(null)
  const [miss, setMiss] = useState(0)
  const done = useRef(false)
  const finish = (f = found) => { if (done.current || !puzzle) return; done.current = true; onFinish({ score: f.length * 100, maxScore: puzzle.placed.length * 100, correct: f.length, total: puzzle.placed.length }) }
  const left = useCountdown(240 - level * 20, () => finish())
  if (!puzzle) return <p className="text-sm text-slate-500">Could not build a puzzle — try another level.</p>
  const foundCells = new Set(puzzle.placed.filter((p) => found.includes(p.word)).flatMap((p) => p.cells.map(([r, c]) => `${r},${c}`)))
  const tap = (r: number, c: number) => {
    if (!start) { setStart([r, c]); return }
    const cells = lineCells(start, [r, c])
    const word = cells.map(([y, x]) => puzzle.grid[y][x]).join('')
    const hit = puzzle.placed.find((p) => !found.includes(p.word) && (p.word === word || p.word === [...word].reverse().join('')))
    setStart(null)
    if (hit) { const f = [...found, hit.word]; setFound(f); void say(hit.word.toLowerCase()); if (f.length === puzzle.placed.length) setTimeout(() => finish(f), 400) }
    else setMiss(miss + 1)
  }
  return (
    <div>
      <Hud score={found.length * 100} progress={found.length} total={puzzle.placed.length} timeLeft={left} />
      <p className="mb-2 text-sm text-slate-500">Tap the first letter of a word, then its last letter.</p>
      <div className="flex flex-wrap gap-2 text-sm">{puzzle.placed.map((p) => <span key={p.word} className={cx('rounded-lg px-2 py-1 font-semibold', found.includes(p.word) ? 'bg-emerald-100 text-emerald-800 line-through dark:bg-emerald-900/40 dark:text-emerald-200' : 'bg-slate-100 dark:bg-slate-800')}>{data.pictures.find((x) => x.word.toUpperCase() === p.word)?.emoji} {p.word}</span>)}</div>
      <div className="mx-auto mt-3 grid w-fit gap-1" style={{ gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))` }}>
        {puzzle.grid.map((row, r) => row.map((ch, c) => (
          <button key={`${r}-${c}`} onClick={() => tap(r, c)} aria-label={`${ch} row ${r + 1} column ${c + 1}`}
            className={cx('flex h-8 w-8 items-center justify-center rounded-md text-sm font-bold sm:h-10 sm:w-10', start && start[0] === r && start[1] === c ? 'bg-brand-600 text-white' : foundCells.has(`${r},${c}`) ? 'bg-emerald-200 dark:bg-emerald-800' : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800')}>{ch}</button>
        )))}
      </div>
      <div className="mt-3 text-center"><Button variant="ghost" onClick={() => finish()}>I'm done</Button></div>
    </div>
  )
}

// ------------------------------------------------------------------ FIND THE MISTAKE (correct the sentence)

export function MistakeEngine({ data, hindi, onFinish }: EngineProps) {
  const qs = data.questions.slice(0, 8)
  const [i, setI] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const [score, setScore] = useState(0)
  const [correct, setCorrect] = useState(0)
  const q = qs[i]
  const choose = (k: number) => {
    if (picked !== null) return
    setPicked(k)
    if (k === q.mistake) { setScore(score + 100); setCorrect(correct + 1) }
  }
  const next = () => {
    if (i + 1 >= qs.length) onFinish({ score, maxScore: qs.length * 100, correct, total: qs.length })
    else { setI(i + 1); setPicked(null) }
  }
  if (!q) return <p className="text-sm text-slate-500">No sentences for this level yet.</p>
  return (
    <div>
      <Hud score={score} progress={i} total={qs.length} />
      <Card>
        <p className="font-medium">Tap the wrong word.</p>
        <div className="mt-4 flex flex-wrap gap-2">{q.segments.map((s, k) => (
          <button key={k} onClick={() => choose(k)} className={cx('rounded-lg px-3 py-2 text-lg ring-1', picked !== null && k === q.mistake ? 'bg-rose-100 ring-rose-400 dark:bg-rose-900/40' : picked === k ? 'bg-slate-100 ring-slate-300 dark:bg-slate-800' : 'ring-slate-200 hover:bg-slate-50 dark:ring-slate-700 dark:hover:bg-slate-800')}>{s}</button>
        ))}</div>
        {picked !== null && <>
          <Flash ok={picked === q.mistake} text={`“${q.segments[q.mistake!]}” → “${q.answer}”${q.explanation ? ` — ${q.explanation}` : ''}`} />
          {hindi && q.explanationHindi && <p className="mt-1 text-sm text-slate-500" lang="hi">{q.explanationHindi}</p>}
          <Button className="mt-3" onClick={next}>Next</Button>
        </>}
      </Card>
    </div>
  )
}

// ------------------------------------------------------------------ STORY quiz (cartoon story)

export function StoryEngine({ data, hindi, onFinish, mascot }: EngineProps & { mascot?: ReactNode }) {
  const story = data.stories[0]
  const [page, setPage] = useState(0)
  const [qIndex, setQIndex] = useState(-1)
  const [picked, setPicked] = useState<number | null>(null)
  const [correct, setCorrect] = useState(0)
  useEffect(() => { if (story && qIndex < 0) void say(story.pages[page].text, { slow: true }) }, [page, story, qIndex])
  if (!story) return <p className="text-sm text-slate-500">No stories yet.</p>
  if (qIndex < 0) {
    const p = story.pages[page]
    return (
      <Card className="text-center">
        <p className="text-sm font-semibold text-brand-600">{story.title}</p>
        <div className="my-6 text-7xl" aria-hidden>{p.emoji}</div>
        <p className="text-2xl font-medium leading-relaxed">{p.text}</p>
        {hindi && <p className="mt-2 text-slate-500" lang="hi">{p.hindi}</p>}
        <div className="mt-6 flex items-center justify-center gap-2">
          <Button variant="secondary" onClick={() => void say(p.text, { slow: true })}><Volume2 className="h-4 w-4" />Listen</Button>
          {page + 1 < story.pages.length ? <Button onClick={() => setPage(page + 1)}>Next page</Button> : <Button onClick={() => setQIndex(0)}><Lightbulb className="h-4 w-4" />Questions</Button>}
        </div>
        <p className="mt-3 text-xs text-slate-500">Page {page + 1} of {story.pages.length}</p>
        {mascot}
      </Card>
    )
  }
  const q = story.questions[qIndex]
  return (
    <Card className="text-center">
      <p className="text-xl font-semibold">{q.question}</p>
      <button onClick={() => void say(q.question)} className="mt-1 text-sm font-medium text-brand-600"><Volume2 className="mr-1 inline h-4 w-4" />Listen</button>
      <div className="mx-auto mt-5 grid max-w-md gap-3">{q.options.map((o, k) => (
        <button key={k} disabled={picked !== null} onClick={() => { setPicked(k); if (k === q.answer) setCorrect(correct + 1) }}
          className={cx('rounded-2xl px-4 py-4 text-xl ring-2', picked !== null && k === q.answer ? 'bg-emerald-100 ring-emerald-500 dark:bg-emerald-900/40' : picked === k ? 'bg-rose-100 ring-rose-400' : 'ring-slate-200 dark:ring-slate-700')}>{o}</button>
      ))}</div>
      {picked !== null && (
        <Button className="mt-5" onClick={() => {
          if (qIndex + 1 >= story.questions.length) onFinish({ score: correct * 100, maxScore: story.questions.length * 100, correct, total: story.questions.length, context: story.slug })
          else { setQIndex(qIndex + 1); setPicked(null) }
        }}>{qIndex + 1 >= story.questions.length ? 'Finish' : 'Next'}</Button>
      )}
      {picked !== null && (picked === q.answer ? <p className="mt-2 text-emerald-600">Yes! 🎉</p> : <p className="mt-2 text-rose-600"><X className="mr-1 inline h-4 w-4" />The answer is: {q.options[q.answer]}</p>)}
    </Card>
  )
}
