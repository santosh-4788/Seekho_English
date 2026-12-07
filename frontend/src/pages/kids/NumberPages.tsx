import { useEffect, useMemo, useState } from 'react'
import { Delete, Volume2 } from 'lucide-react'
import { choices, shuffled, type RoundResult } from '../../features/games/games'
import { say } from '../../features/speech/speech'
import { ErrorState, Skeleton, cx } from '../../components/ui'
import { Mascot, SpeechBubble } from '../../components/Mascot'
import { Finish, KidsShell, Pic, playableThemes, useKids, useRecorder, useYoung } from './KidsPages'

/*
 * Kids Zone numbers corner: 1 to 100 (digits, English words, Hindi), multiplication tables 1–20 with practice,
 * and "Count and write": count the pictures and write the number.
 */

const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
export const numberWord = (n: number): string =>
  n === 100 ? 'one hundred' : n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '')
const HINDI = ('एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस ' +
  'इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस ' +
  'इकतालीस बयालीस तैंतालीस चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ ' +
  'इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी अस्सी ' +
  'इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे सौ').split(' ')
export const hindiNumber = (n: number) => HINDI[n - 1]

// ----------------------------------------------------------------------------------------- 1 to 100
export function KidsNumbersPage() {
  const [block, setBlock] = useState(0)          // 0 → 1–10 … 9 → 91–100
  const [picked, setPicked] = useState<number | null>(null)
  const nums = Array.from({ length: 10 }, (_, i) => block * 10 + i + 1)
  const hear = (n: number) => { setPicked(n); void say(`${n}. ${numberWord(n)}`) }
  return (
    <KidsShell title="Numbers 1 to 100">
      <p className="-mt-2 mb-3 text-center" lang="hi">1 से 100 तक गिनती</p>
      <div className="mb-4 flex flex-wrap justify-center gap-2">
        {Array.from({ length: 10 }, (_, i) => (
          <button key={i} onClick={() => setBlock(i)} className={cx('h-11 rounded-full px-4 text-lg font-bold shadow', block === i ? 'bg-brand-600 text-white' : 'bg-white dark:bg-slate-800')}>{i * 10 + 1}–{i * 10 + 10}</button>
        ))}
        <button onClick={() => void (async () => { for (const n of nums) await say(`${n}`) })()} className="flex h-11 items-center gap-1 rounded-full bg-amber-400 px-4 text-lg font-bold text-white shadow"><Volume2 className="h-5 w-5" />Count all</button>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {nums.map((n) => (
          <button key={n} onClick={() => hear(n)}
            className={cx('flex flex-col items-center rounded-3xl bg-white p-3 shadow transition hover:scale-105 dark:bg-slate-800', picked === n && 'ring-4 ring-amber-400')}>
            <span className="text-5xl font-extrabold text-brand-600 dark:text-brand-300">{n}</span>
            <span className="mt-1 text-lg font-bold capitalize">{numberWord(n)}</span>
            <span className="text-base" lang="hi">{hindiNumber(n)}</span>
          </button>
        ))}
      </div>
    </KidsShell>
  )
}

// ----------------------------------------------------------------------------------------- tables
export function KidsTablesPage() {
  const [n, setN] = useState<number | null>(null)
  const [practice, setPractice] = useState(false)
  const content = useKids()
  const rec = useRecorder('kids-tables', 2)
  const [result, setResult] = useState<RoundResult | null>(null)
  const [round, setRound] = useState(0)
  if (n === null) {
    return (
      <KidsShell title="Tables">
        <p className="-mt-2 mb-3 text-center" lang="hi">पहाड़े — कौन सा पहाड़ा पढ़ना है?</p>
        <div className="grid grid-cols-4 gap-3 sm:grid-cols-5">
          {Array.from({ length: 20 }, (_, i) => i + 1).map((k) => (
            <button key={k} onClick={() => { setN(k); setPractice(false); setResult(null) }} className="flex aspect-square flex-col items-center justify-center rounded-3xl bg-white shadow transition hover:scale-105 dark:bg-slate-800">
              <span className="text-4xl font-extrabold text-brand-600 dark:text-brand-300">{k}</span><span className="text-sm font-bold">table</span>
            </button>
          ))}
        </div>
      </KidsShell>
    )
  }
  if (result && content.data) return <KidsShell title={`Table of ${n}`}><Finish game="kids-tables" result={result} content={content.data} onAgain={() => { setResult(null); setRound(round + 1); rec.restart() }} /></KidsShell>
  const rows = Array.from({ length: 10 }, (_, i) => i + 1)
  return (
    <KidsShell title={`Table of ${n}`}>
      <div className="mb-4 flex flex-wrap justify-center gap-2">
        <button onClick={() => setN(null)} className="h-11 rounded-full bg-white px-4 font-bold shadow dark:bg-slate-800">All tables</button>
        <button onClick={() => setPractice(false)} className={cx('h-11 rounded-full px-4 font-bold shadow', !practice ? 'bg-brand-600 text-white' : 'bg-white dark:bg-slate-800')}>Learn</button>
        <button onClick={() => { setPractice(true); rec.restart() }} className={cx('h-11 rounded-full px-4 font-bold shadow', practice ? 'bg-brand-600 text-white' : 'bg-white dark:bg-slate-800')}>Practice ⭐</button>
      </div>
      {!practice ? (
        <div className="mx-auto max-w-md space-y-2">
          <button onClick={() => void (async () => { for (const r of rows) await say(`${n} times ${r} is ${n * r}`) })()} className="mx-auto mb-2 flex h-12 items-center gap-2 rounded-full bg-amber-400 px-5 text-lg font-bold text-white shadow"><Volume2 className="h-5 w-5" />Read the table</button>
          {rows.map((r) => (
            <button key={r} onClick={() => void say(`${n} times ${r} is ${n * r}`)} className="flex w-full items-center justify-between rounded-2xl bg-white px-5 py-3 text-3xl font-extrabold shadow dark:bg-slate-800">
              <span>{n} × {r}</span><span className="text-slate-400">=</span><span className="text-brand-600 dark:text-brand-300">{n * r}</span>
            </button>
          ))}
        </div>
      ) : (
        <TablePractice key={`${n}-${round}`} n={n} onFinish={(r) => { setResult(r); void rec.save(r) }} />
      )}
    </KidsShell>
  )
}

function TablePractice({ n, onFinish }: { n: number; onFinish: (r: RoundResult) => void }) {
  const qs = useMemo(() => shuffled(Array.from({ length: 10 }, (_, i) => i + 1)).slice(0, 8), [])
  const [i, setI] = useState(0)
  const [correct, setCorrect] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const r = qs[i]
  const answer = n * r
  const options = useMemo(() => choices(String(answer), [answer - n, answer + n, answer + 1, answer - 1, answer + 2, n * (r + 2)].filter((x) => x > 0).map(String), 4).map(Number), [answer, n, r])
  useEffect(() => { void say(`${n} times ${r}?`) }, [n, r])
  const choose = (v: number) => {
    if (picked !== null) return
    setPicked(v)
    const ok = v === answer
    void say(ok ? 'Yes!' : `${n} times ${r} is ${answer}`)
    setTimeout(() => {
      const c = correct + (ok ? 1 : 0)
      if (i + 1 >= qs.length) onFinish({ score: c * 100, maxScore: qs.length * 100, correct: c, total: qs.length, context: `table-${n}` })
      else { setCorrect(c); setI(i + 1); setPicked(null) }
    }, ok ? 800 : 1600)
  }
  return (
    <div className="flex flex-col items-center gap-4">
      <p className="font-bold text-slate-500">{i + 1} / {qs.length}</p>
      <div className="rounded-3xl bg-white px-10 py-6 text-6xl font-extrabold shadow dark:bg-slate-800">{n} × {r} = ?</div>
      <div className="grid w-full max-w-md grid-cols-2 gap-3">
        {options.map((o) => (
          <button key={o} onClick={() => choose(o)} className={cx('h-24 rounded-3xl bg-white text-5xl font-extrabold shadow dark:bg-slate-800',
            picked !== null && o === answer && 'ring-4 ring-emerald-400', picked === o && o !== answer && 'ring-4 ring-rose-400')}>{o}</button>
        ))}
      </div>
    </div>
  )
}

// ----------------------------------------------------------------------------------------- count and write
export function KidsCountWritePage() {
  const content = useKids()
  const young = useYoung()
  const rec = useRecorder('kids-count-write', young ? 1 : 2)
  const [result, setResult] = useState<RoundResult | null>(null)
  const [round, setRound] = useState(0)
  if (content.error) return <KidsShell><ErrorState message={content.error} /></KidsShell>
  if (!content.data) return <KidsShell><Skeleton className="h-64" /></KidsShell>
  if (result) return <KidsShell title="Count and write"><Finish game="kids-count-write" result={result} content={content.data} onAgain={() => { setResult(null); setRound(round + 1); rec.restart() }} /></KidsShell>
  const items = shuffled(playableThemes(content.data).filter((t) => t.slug !== 'colours').flatMap((t) => t.items)).slice(0, young ? 5 : 8)
  return (
    <KidsShell title="Count and write">
      <p className="-mt-2 mb-3 text-center" lang="hi">चित्र गिनो और संख्या लिखो</p>
      <CountWrite key={round} items={items} max={young ? 10 : 20} onFinish={(r) => { setResult(r); void rec.save(r) }} />
    </KidsShell>
  )
}

function CountWrite({ items, max, onFinish }: { items: { word: string; emoji: string; color?: string; shape?: string }[]; max: number; onFinish: (r: RoundResult) => void }) {
  const counts = useMemo(() => items.map(() => 1 + Math.floor(Math.random() * max)), [items, max])
  const [i, setI] = useState(0)
  const [typed, setTyped] = useState('')
  const [correct, setCorrect] = useState(0)
  const [checked, setChecked] = useState<boolean | null>(null)
  const item = items[i]
  const count = counts[i]
  useEffect(() => { if (item) void say(`Count the ${item.word}s and write the number.`) }, [item])
  if (!item) return null
  const press = (k: string) => { if (checked !== null) return; setTyped((t) => (k === 'del' ? t.slice(0, -1) : (t + k).slice(0, 3))) }
  const check = () => {
    if (!typed || checked !== null) return
    const ok = Number(typed) === count
    setChecked(ok)
    void say(ok ? `Yes! ${count}!` : `There are ${count}.`)
    setTimeout(() => {
      const c = correct + (ok ? 1 : 0)
      if (i + 1 >= items.length) onFinish({ score: c * 100, maxScore: items.length * 100, correct: c, total: items.length, context: 'count-write' })
      else { setCorrect(c); setI(i + 1); setTyped(''); setChecked(null) }
    }, ok ? 1000 : 1900)
  }
  return (
    <div className="flex flex-col items-center gap-4">
      <div className="flex w-full items-center gap-3">
        <Mascot size={72} mood={checked === null ? 'happy' : checked ? 'cheer' : 'think'} />
        <SpeechBubble className="flex-1">How many {item.word}s? Write the number.</SpeechBubble>
      </div>
      <p className="font-bold text-slate-500">{i + 1} / {items.length}</p>
      <div className="flex max-w-xl flex-wrap justify-center gap-2 rounded-3xl bg-white p-5 text-5xl shadow dark:bg-slate-800">
        {Array.from({ length: count }, (_, k) => <Pic key={k} item={item} />)}
      </div>
      <div className={cx('flex h-20 min-w-40 items-center justify-center rounded-3xl border-4 bg-white px-6 text-6xl font-extrabold dark:bg-slate-800',
        checked === null ? 'border-dashed border-slate-300' : checked ? 'border-emerald-400' : 'border-rose-400')}>
        {typed || <span className="text-slate-300">?</span>}
        {checked === false && <span className="ml-4 text-4xl text-emerald-600">→ {count}</span>}
      </div>
      <div className="grid w-full max-w-xs grid-cols-3 gap-2">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((k) => <button key={k} onClick={() => press(k)} className="h-16 rounded-2xl bg-white text-3xl font-extrabold shadow dark:bg-slate-800">{k}</button>)}
        <button onClick={() => press('del')} aria-label="Delete" className="flex h-16 items-center justify-center rounded-2xl bg-white shadow dark:bg-slate-800"><Delete className="h-7 w-7" /></button>
        <button onClick={() => press('0')} className="h-16 rounded-2xl bg-white text-3xl font-extrabold shadow dark:bg-slate-800">0</button>
        <button onClick={check} disabled={!typed} className="h-16 rounded-2xl bg-emerald-500 text-2xl font-extrabold text-white shadow disabled:opacity-50">OK</button>
      </div>
    </div>
  )
}
