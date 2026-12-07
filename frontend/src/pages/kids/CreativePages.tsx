import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Brush, Check, Download, Eraser, ImagePlus, PaintBucket, RotateCcw, Save, Trash2, Undo2 } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { say } from '../../features/speech/speech'
import { ErrorState, Skeleton, cx } from '../../components/ui'
import { Mascot, SpeechBubble } from '../../components/Mascot'
import { Stars } from '../games/GamePages'
import { starsFor } from '../../features/games/games'
import { KidsShell, useKids, useRecorder, useYoung } from './KidsPages'
import { COLOURING_PAGES } from './colouringPages'

/*
 * Kids Zone creative corner: free drawing & painting, colouring pages and letter tracing.
 * Everything runs on the device; finished pictures can be kept in "My drawings" (this device) or downloaded.
 */

const W = 1000
const H = 700
const COLOURS = ['#111827', '#ef4444', '#f97316', '#facc15', '#22c55e', '#14b8a6', '#3b82f6', '#8b5cf6', '#ec4899', '#a16207', '#9ca3af', '#ffffff', '#fecaca', '#bbf7d0', '#bfdbfe', '#fde68a']
const SIZES = [6, 14, 28]
const STAMPS = ['⭐', '❤️', '🌸', '🦋', '🐶', '🐱', '🌈', '☀️', '🍎', '🚗', '🏠', '🎈']
type Tool = 'brush' | 'eraser' | 'fill' | 'stamp'

// ----------------------------------------------------------------------------------------- drawings kept on this device
const DRAWINGS_DB = 'seekho-drawings'
function drawingsStore() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open(DRAWINGS_DB, 1)
    r.onupgradeneeded = () => r.result.createObjectStore('drawings', { keyPath: 'id' })
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}
interface SavedDrawing { id: string; userId: string; createdAt: string; kind: string; dataUrl: string }
async function saveDrawing(d: SavedDrawing) {
  const db = await drawingsStore()
  await new Promise<void>((res, rej) => { const tx = db.transaction('drawings', 'readwrite'); tx.objectStore('drawings').put(d); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error) })
}
async function listDrawings(userId: string): Promise<SavedDrawing[]> {
  const db = await drawingsStore()
  return new Promise((res, rej) => {
    const r = db.transaction('drawings').objectStore('drawings').getAll()
    r.onsuccess = () => res((r.result as SavedDrawing[]).filter((d) => d.userId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)))
    r.onerror = () => rej(r.error)
  })
}
async function deleteDrawing(id: string) {
  const db = await drawingsStore()
  await new Promise<void>((res) => { const tx = db.transaction('drawings', 'readwrite'); tx.objectStore('drawings').delete(id); tx.oncomplete = () => res() })
}
const download = (dataUrl: string, name: string) => { const a = document.createElement('a'); a.href = dataUrl; a.download = name; a.click() }

// ----------------------------------------------------------------------------------------- flood fill (paint bucket)
function floodFill(ctx: CanvasRenderingContext2D, x0: number, y0: number, hex: string) {
  const img = ctx.getImageData(0, 0, W, H)
  const d = img.data
  const fill = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]
  const i0 = (y0 * W + x0) * 4
  const start = [d[i0], d[i0 + 1], d[i0 + 2]]
  if (Math.abs(start[0] - fill[0]) + Math.abs(start[1] - fill[1]) + Math.abs(start[2] - fill[2]) < 10) return
  const isWall = (i: number) => d[i] + d[i + 1] + d[i + 2] < 200                       // dark outline pixels stop the fill
  const same = (i: number) => !isWall(i) && Math.abs(d[i] - start[0]) + Math.abs(d[i + 1] - start[1]) + Math.abs(d[i + 2] - start[2]) < 90
  const stack = [[x0, y0]]
  const seen = new Uint8Array(W * H)
  while (stack.length) {
    const [x, y] = stack.pop()!
    let lx = x
    while (lx >= 0 && !seen[y * W + lx] && same((y * W + lx) * 4)) lx--
    lx++
    let up = false, down = false
    for (let cx = lx; cx < W && !seen[y * W + cx] && same((y * W + cx) * 4); cx++) {
      const i = (y * W + cx) * 4
      seen[y * W + cx] = 1
      d[i] = fill[0]; d[i + 1] = fill[1]; d[i + 2] = fill[2]; d[i + 3] = 255
      if (y > 0) { const u = ((y - 1) * W + cx); if (!seen[u] && same(u * 4)) { if (!up) { stack.push([cx, y - 1]); up = true } } else up = false }
      if (y < H - 1) { const v = ((y + 1) * W + cx); if (!seen[v] && same(v * 4)) { if (!down) { stack.push([cx, y + 1]); down = true } } else down = false }
    }
  }
  ctx.putImageData(img, 0, 0)
}

// ----------------------------------------------------------------------------------------- shared canvas board
function Board({ kind, background, onDone, title }: { kind: 'draw' | 'colour'; background?: (ctx: CanvasRenderingContext2D) => void; onDone: (dataUrl: string) => void; title: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [tool, setTool] = useState<Tool>(kind === 'colour' ? 'fill' : 'brush')
  const [colour, setColour] = useState(kind === 'colour' ? '#ef4444' : '#3b82f6')
  const [size, setSize] = useState(SIZES[1])
  const [stamp, setStamp] = useState(STAMPS[0])
  const history = useRef<ImageData[]>([])
  const last = useRef<{ x: number; y: number } | null>(null)
  const ctx = () => canvas.current!.getContext('2d', { willReadFrequently: true })!

  const reset = useCallback(() => {
    const c = ctx()
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, W, H)
    background?.(c)
    history.current = []
  }, [background])
  useEffect(() => { reset() }, [reset])

  const remember = () => { history.current.push(ctx().getImageData(0, 0, W, H)); if (history.current.length > 25) history.current.shift() }
  const undo = () => { const s = history.current.pop(); if (s) ctx().putImageData(s, 0, 0) }
  const point = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect()
    return { x: Math.round(((e.clientX - r.left) / r.width) * W), y: Math.round(((e.clientY - r.top) / r.height) * H) }
  }
  const down = (e: React.PointerEvent) => {
    e.preventDefault()
    const p = point(e)
    remember()
    const c = ctx()
    if (tool === 'fill') { floodFill(c, Math.min(W - 1, Math.max(0, p.x)), Math.min(H - 1, Math.max(0, p.y)), colour); return }
    if (tool === 'stamp') { c.font = `${size * 4}px serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(stamp, p.x, p.y); return }
    canvas.current!.setPointerCapture(e.pointerId)
    last.current = p
    c.beginPath(); c.fillStyle = tool === 'eraser' ? '#ffffff' : colour; c.arc(p.x, p.y, size / 2, 0, Math.PI * 2); c.fill()
  }
  const move = (e: React.PointerEvent) => {
    if (!last.current) return
    const p = point(e)
    const c = ctx()
    c.strokeStyle = tool === 'eraser' ? '#ffffff' : colour
    c.lineWidth = tool === 'eraser' ? size * 1.6 : size
    c.lineCap = 'round'; c.lineJoin = 'round'
    c.beginPath(); c.moveTo(last.current.x, last.current.y); c.lineTo(p.x, p.y); c.stroke()
    last.current = p
  }
  const up = () => { last.current = null }

  const tools: [Tool, typeof Brush, string][] = [['brush', Brush, 'Brush'], ['fill', PaintBucket, 'Fill'], ['eraser', Eraser, 'Eraser'], ['stamp', ImagePlus, 'Stickers']]
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5 rounded-3xl bg-white p-2 shadow dark:bg-slate-800 sm:gap-2 sm:p-3">
        {tools.map(([k, Icon, label]) => (
          <button key={k} onClick={() => setTool(k)} aria-pressed={tool === k}
            className={cx('flex h-10 items-center gap-1 rounded-2xl px-2.5 text-sm font-bold sm:h-12 sm:gap-1.5 sm:px-3 sm:text-base', tool === k ? 'bg-brand-600 text-white' : 'bg-slate-100 dark:bg-slate-700')}><Icon className="h-5 w-5" />{label}</button>
        ))}
        <span className="mx-1 h-8 w-px bg-slate-200 dark:bg-slate-600" />
        {SIZES.map((s) => (
          <button key={s} onClick={() => setSize(s)} aria-label={`Size ${s}`} aria-pressed={size === s}
            className={cx('flex h-10 w-10 items-center justify-center rounded-2xl sm:h-12 sm:w-12', size === s ? 'bg-brand-100 ring-2 ring-brand-500 dark:bg-brand-900/50' : 'bg-slate-100 dark:bg-slate-700')}>
            <span className="rounded-full bg-slate-800 dark:bg-slate-100" style={{ width: s / 1.4 + 4, height: s / 1.4 + 4 }} />
          </button>
        ))}
        <span className="flex-1" />
        <button onClick={undo} className="flex h-10 items-center gap-1 rounded-2xl bg-slate-100 px-2.5 text-sm font-bold dark:bg-slate-700 sm:h-12 sm:px-3 sm:text-base"><Undo2 className="h-5 w-5" />Undo</button>
        <button onClick={() => { remember(); reset() }} className="flex h-10 items-center gap-1 rounded-2xl bg-slate-100 px-2.5 text-sm font-bold dark:bg-slate-700 sm:h-12 sm:px-3 sm:text-base"><RotateCcw className="h-5 w-5" />Clear</button>
      </div>
      {tool === 'stamp' ? (
        <div className="grid grid-cols-6 justify-items-center gap-1.5 rounded-3xl bg-white p-2 shadow dark:bg-slate-800 sm:flex sm:flex-wrap sm:gap-2 sm:p-3">
          {STAMPS.map((s) => <button key={s} onClick={() => setStamp(s)} aria-pressed={stamp === s} className={cx('h-12 w-12 rounded-2xl text-3xl', stamp === s ? 'bg-brand-100 ring-2 ring-brand-500' : 'bg-slate-100 dark:bg-slate-700')}>{s}</button>)}
        </div>
      ) : (
        <div className="grid grid-cols-8 justify-items-center gap-1.5 rounded-3xl bg-white p-2 shadow dark:bg-slate-800 sm:flex sm:flex-wrap sm:gap-2 sm:p-3" role="radiogroup" aria-label="Colours">
          {COLOURS.map((c) => (
            <button key={c} role="radio" aria-checked={colour === c} aria-label={c} onClick={() => { setColour(c); if (tool === 'eraser') setTool('brush') }}
              className={cx('h-9 w-9 rounded-full border-2 border-white shadow ring-2 sm:h-11 sm:w-11', colour === c ? 'scale-110 ring-slate-900 dark:ring-white' : 'ring-slate-200 dark:ring-slate-600')} style={{ background: c }} />
          ))}
        </div>
      )}
      <canvas ref={canvas} width={W} height={H} aria-label={title}
        className="w-full touch-none rounded-3xl bg-white shadow-lg ring-4 ring-white dark:ring-slate-700" style={{ cursor: 'crosshair' }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={up} />
      <div className="flex justify-end">
        <button onClick={() => onDone(canvas.current!.toDataURL('image/png'))} className="flex h-14 items-center gap-2 rounded-full bg-emerald-500 px-6 text-xl font-bold text-white shadow"><Check className="h-6 w-6" />I'm done!</button>
      </div>
    </div>
  )
}

function Done({ dataUrl, kind, onAgain }: { dataUrl: string; kind: string; onAgain: () => void }) {
  const { user } = useAuth()
  const toast = useToast()
  const [kept, setKept] = useState(false)
  useEffect(() => { void say('Wow! What a beautiful picture!') }, [])
  const keep = async () => {
    try { await saveDrawing({ id: crypto.randomUUID(), userId: user!.id, createdAt: new Date().toISOString(), kind, dataUrl }); setKept(true); toast('Saved in My drawings') }
    catch { toast('Could not save the picture on this device', 'error') }
  }
  return (
    <div className="flex flex-col items-center gap-4 py-4 text-center">
      <Mascot size={120} mood="cheer" />
      <SpeechBubble>Wow! What a beautiful picture! <span className="block text-base font-normal" lang="hi">वाह! कितना सुंदर चित्र!</span></SpeechBubble>
      <Stars n={3} size="h-12 w-12" />
      <img src={dataUrl} alt="Your picture" className="w-full max-w-xl rounded-3xl bg-white shadow-lg" />
      <div className="flex flex-wrap justify-center gap-3">
        <button disabled={kept} onClick={() => void keep()} className="flex h-14 items-center gap-2 rounded-full bg-white px-6 text-lg font-bold shadow disabled:opacity-60 dark:bg-slate-800"><Save className="h-5 w-5" />{kept ? 'Saved' : 'Keep in My drawings'}</button>
        <button onClick={() => download(dataUrl, `my-picture-${Date.now()}.png`)} className="flex h-14 items-center gap-2 rounded-full bg-white px-6 text-lg font-bold shadow dark:bg-slate-800"><Download className="h-5 w-5" />Download</button>
        <button onClick={onAgain} className="flex h-14 items-center rounded-full bg-emerald-500 px-6 text-lg font-bold text-white shadow">Draw again</button>
      </div>
    </div>
  )
}

/** Free drawing and painting. */
export function KidsDrawPage() {
  const rec = useRecorder('kids-draw', 1)
  const [result, setResult] = useState<string | null>(null)
  const [round, setRound] = useState(0)
  if (result) return <KidsShell title="Draw and paint"><Done dataUrl={result} kind="draw" onAgain={() => { setResult(null); setRound(round + 1); rec.restart() }} /></KidsShell>
  return (
    <KidsShell title="Draw and paint">
      <div className="mb-3 flex flex-wrap gap-2 text-sm sm:text-base">
        <Link to="/kids/colour" className="rounded-full bg-white px-3 py-1.5 font-bold shadow dark:bg-slate-800 sm:px-4 sm:py-2">🖍️ Colouring pages</Link>
        <Link to="/kids/drawings" className="rounded-full bg-white px-3 py-1.5 font-bold shadow dark:bg-slate-800 sm:px-4 sm:py-2">🖼️ My drawings</Link>
      </div>
      <Board key={round} kind="draw" title="Drawing board" onDone={(url) => { setResult(url); void rec.save({ score: 100, maxScore: 100, correct: 1, total: 1, context: 'free' }) }} />
    </KidsShell>
  )
}

/** Colouring pages: tap an area with the paint bucket to fill it. */
export function KidsColourPage() {
  const { page } = useParams()
  const rec = useRecorder('kids-colouring', 1)
  const [result, setResult] = useState<string | null>(null)
  const [round, setRound] = useState(0)
  const chosen = COLOURING_PAGES.find((p) => p.slug === page)
  if (!chosen) {
    return (
      <KidsShell title="Colouring">
        <p className="mb-3 text-center text-xl font-bold">Choose a picture to colour <span className="block text-base font-normal" lang="hi">रंग भरने के लिए चित्र चुनो</span></p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {COLOURING_PAGES.map((p) => (
            <Link key={p.slug} to={`/kids/colour/${p.slug}`} className="flex flex-col items-center rounded-3xl bg-white p-4 shadow transition hover:scale-105 dark:bg-slate-800">
              <span className="text-5xl">{p.emoji}</span><span className="mt-1 text-lg font-bold">{p.title}</span><span className="text-sm" lang="hi">{p.hindi}</span>
            </Link>
          ))}
        </div>
      </KidsShell>
    )
  }
  if (result) return <KidsShell title={chosen.title} back="/kids/colour"><Done dataUrl={result} kind={`colour:${chosen.slug}`} onAgain={() => { setResult(null); setRound(round + 1); rec.restart() }} /></KidsShell>
  return (
    <KidsShell title={`Colour the ${chosen.title.toLowerCase()}`} back="/kids/colour">
      <p className="mb-2 text-center text-lg">Pick a colour, then tap inside the picture. <span lang="hi">रंग चुनो और चित्र के अंदर छुओ।</span></p>
      <Board key={`${chosen.slug}-${round}`} kind="colour" title={`Colouring: ${chosen.title}`} background={chosen.draw}
        onDone={(url) => { setResult(url); void rec.save({ score: 100, maxScore: 100, correct: 1, total: 1, context: chosen.slug }) }} />
    </KidsShell>
  )
}

/** Pictures this child kept on this device. */
export function KidsDrawingsPage() {
  const { user } = useAuth()
  const [items, setItems] = useState<SavedDrawing[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(() => { listDrawings(user!.id).then(setItems).catch(() => setError('Pictures could not be opened on this device.')) }, [user])
  useEffect(load, [load])
  return (
    <KidsShell title="My drawings" back="/kids/draw">
      {error && <ErrorState message={error} />}
      {!items && !error && <Skeleton className="h-48" />}
      {items?.length === 0 && <p className="rounded-3xl bg-white p-8 text-center text-xl font-bold shadow dark:bg-slate-800">No pictures yet — draw one! 🎨</p>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items?.map((d) => (
          <div key={d.id} className="overflow-hidden rounded-3xl bg-white shadow dark:bg-slate-800">
            <img src={d.dataUrl} alt="Saved drawing" className="w-full bg-white" />
            <div className="flex items-center justify-between p-2 text-sm">
              <span>{new Date(d.createdAt).toLocaleDateString()}</span>
              <span className="flex gap-1">
                <button onClick={() => download(d.dataUrl, `my-picture-${d.createdAt.slice(0, 10)}.png`)} className="rounded-full p-2 hover:bg-slate-100 dark:hover:bg-slate-700" aria-label="Download"><Download className="h-5 w-5" /></button>
                <button onClick={() => void deleteDrawing(d.id).then(load)} className="rounded-full p-2 text-rose-600 hover:bg-rose-50" aria-label="Delete"><Trash2 className="h-5 w-5" /></button>
              </span>
            </div>
          </div>
        ))}
      </div>
      <p className="mt-4 text-center text-sm text-slate-500">Pictures stay on this device. Download one to keep it forever.</p>
    </KidsShell>
  )
}

// ----------------------------------------------------------------------------------------- tracing A B C
const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')
const LOWER = 'abcdefghijklmnopqrstuvwxyz'.split('')
const DIGITS = '0123456789'.split('')
const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']
const TRACED_KEY = (uid: string) => `seekho-traced-${uid}`
const tracedOf = (uid: string): Record<string, number> => { try { return JSON.parse(localStorage.getItem(TRACED_KEY(uid)) ?? '{}') } catch { return {} } }

/** Pick a letter (or number), then trace it with a finger; stars from how much of the letter was covered. */
export function KidsTracePage() {
  const { user } = useAuth()
  const content = useKids()
  const young = useYoung()
  const [set, setSet] = useState<'upper' | 'lower' | 'digits'>('upper')
  const [ch, setCh] = useState<string | null>(null)
  const [traced, setTraced] = useState(() => tracedOf(user!.id))
  const alphabet = content.data?.themes.find((t) => t.slug === 'alphabet')
  const list = set === 'upper' ? UPPER : set === 'lower' ? LOWER : DIGITS
  const hint = (c: string) => {
    if (/[0-9]/.test(c)) return { text: `${c} — ${NUMBER_WORDS[Number(c)]}`, emoji: '🔢' }
    const it = alphabet?.items.find((i) => i.word.toUpperCase() === c.toUpperCase())
    return { text: it?.sentence ?? `${c.toUpperCase()}`, emoji: it?.emoji ?? '✏️' }
  }
  const finished = (c: string, stars: number) => {
    const next = { ...traced, [c]: Math.max(traced[c] ?? 0, stars) }
    setTraced(next)
    localStorage.setItem(TRACED_KEY(user!.id), JSON.stringify(next))
  }

  if (content.error) return <KidsShell><ErrorState message={content.error} /></KidsShell>
  if (ch) {
    const i = list.indexOf(ch)
    return (
      <KidsShell title="Trace A B C" back="/kids/trace">
        <Tracer key={ch} ch={ch} hint={hint(ch)} young={young} onFinished={(s) => finished(ch, s)}
          onNext={i >= 0 && i < list.length - 1 ? () => setCh(list[i + 1]) : undefined} onPick={() => setCh(null)} />
      </KidsShell>
    )
  }
  return (
    <KidsShell title="Trace A B C">
      <div className="mb-4 flex justify-center gap-2">
        {([['upper', 'A B C'], ['lower', 'a b c'], ['digits', '1 2 3']] as const).map(([k, l]) => (
          <button key={k} onClick={() => setSet(k)} className={cx('h-12 rounded-full px-5 text-xl font-extrabold shadow', set === k ? 'bg-brand-600 text-white' : 'bg-white dark:bg-slate-800')}>{l}</button>
        ))}
      </div>
      <div className="grid grid-cols-4 gap-3 sm:grid-cols-7">
        {list.map((c) => (
          <button key={c} onClick={() => setCh(c)} className="relative flex aspect-square flex-col items-center justify-center rounded-3xl bg-white text-5xl font-extrabold shadow transition hover:scale-105 dark:bg-slate-800">
            {c}
            {traced[c] ? <span className="absolute bottom-1 text-sm">{'⭐'.repeat(traced[c])}</span> : null}
          </button>
        ))}
      </div>
      <p className="mt-4 text-center text-sm text-slate-500">{Object.keys(traced).length} traced · tap a letter to start</p>
    </KidsShell>
  )
}

const TW = 700
const TH = 700
function Tracer({ ch, hint, young, onFinished, onNext, onPick }: { ch: string; hint: { text: string; emoji: string }; young: boolean; onFinished: (stars: number) => void; onNext?: () => void; onPick: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const ink = useRef<HTMLCanvasElement | null>(null)       // only the child's strokes, for checking
  const last = useRef<{ x: number; y: number } | null>(null)
  const rec = useRecorder('kids-trace', young ? 1 : 2)
  const [stars, setStars] = useState<number | null>(null)
  const colour = useMemo(() => ['#ef4444', '#3b82f6', '#22c55e', '#8b5cf6', '#f97316', '#ec4899'][ch.charCodeAt(0) % 6], [ch])
  const font = `bold ${TH * 0.78}px "Arial Rounded MT Bold", Arial, sans-serif`
  const lineWidth = young ? 46 : 36

  const paintGuide = useCallback(() => {
    const c = canvas.current!.getContext('2d')!
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, TW, TH)
    c.strokeStyle = '#e2e8f0'; c.lineWidth = 3; c.setLineDash([])
    for (const y of [TH * 0.2, TH * 0.86]) { c.beginPath(); c.moveTo(20, y); c.lineTo(TW - 20, y); c.stroke() }
    c.font = font; c.textAlign = 'center'; c.textBaseline = 'alphabetic'
    c.fillStyle = '#eef2f7'; c.fillText(ch, TW / 2, TH * 0.86)
    c.setLineDash([14, 14]); c.lineWidth = 5; c.strokeStyle = '#94a3b8'; c.strokeText(ch, TW / 2, TH * 0.86); c.setLineDash([])
    ink.current = document.createElement('canvas'); ink.current.width = TW; ink.current.height = TH
  }, [ch, font])
  useEffect(() => { paintGuide(); void say(hint.text) }, [paintGuide, hint.text])

  const point = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * TW, y: ((e.clientY - r.top) / r.height) * TH }
  }
  const stroke = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    for (const cv of [canvas.current!, ink.current!]) {
      const c = cv.getContext('2d')!
      c.strokeStyle = colour; c.lineWidth = lineWidth * 0.55; c.lineCap = 'round'; c.lineJoin = 'round'
      c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke()
    }
  }

  /** Coverage of the letter by the strokes (generous width), and how much ink went far outside it. */
  const check = () => {
    const mk = () => { const c = document.createElement('canvas'); c.width = TW; c.height = TH; return c }
    const glyph = mk(); const g = glyph.getContext('2d')!
    g.font = font; g.textAlign = 'center'; g.fillStyle = '#000'; g.fillText(ch, TW / 2, TH * 0.86)
    const near = mk(); const n = near.getContext('2d')!
    n.font = font; n.textAlign = 'center'; n.fillStyle = '#000'; n.strokeStyle = '#000'; n.lineWidth = lineWidth * 1.6; n.lineJoin = 'round'
    n.fillText(ch, TW / 2, TH * 0.86); n.strokeText(ch, TW / 2, TH * 0.86)
    const fat = mk(); const f = fat.getContext('2d')!
    f.filter = `blur(${Math.round(lineWidth / 2)}px)`; f.drawImage(ink.current!, 0, 0)
    const G = g.getImageData(0, 0, TW, TH).data, N = n.getImageData(0, 0, TW, TH).data, F = f.getImageData(0, 0, TW, TH).data, I = ink.current!.getContext('2d')!.getImageData(0, 0, TW, TH).data
    let letter = 0, covered = 0, inkPx = 0, outside = 0
    for (let y = 0; y < TH; y += 5) for (let x = 0; x < TW; x += 5) {
      const i = (y * TW + x) * 4 + 3
      if (G[i] > 128) { letter++; if (F[i] > 20) covered++ }
      if (I[i] > 128) { inkPx++; if (N[i] < 128) outside++ }
    }
    const coverage = letter ? covered / letter : 0
    const off = inkPx ? outside / inkPx : 1
    let s = coverage >= 0.7 ? 3 : coverage >= 0.52 ? 2 : coverage >= 0.38 ? 1 : 0   // generous: little fingers, thick letters
    if (off > 0.45) s = Math.min(s, 1)
    setStars(s)
    onFinished(s)
    const correct = [2, 5, 8, 10][s]
    void rec.save({ score: correct * 10, maxScore: 100, correct, total: 10, context: ch })
    void say(s >= 2 ? `Great! ${ch}!` : s === 1 ? 'Good try! Try again to get more stars.' : 'Follow the dotted line. Try again!')
  }

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex w-full items-center justify-center gap-3 rounded-3xl bg-white p-3 text-xl font-bold shadow dark:bg-slate-800">
        <span className="text-4xl">{hint.emoji}</span><span>{hint.text}</span>
        <button onClick={() => void say(hint.text)} className="rounded-full bg-slate-100 px-3 py-1 text-base dark:bg-slate-700" aria-label="Hear it">🔊</button>
      </div>
      <canvas ref={canvas} width={TW} height={TH} aria-label={`Trace ${ch}`}
        className="aspect-square w-full max-w-[min(90vw,560px)] touch-none rounded-3xl bg-white shadow-lg ring-4 ring-white dark:ring-slate-700"
        onPointerDown={(e) => { e.preventDefault(); if (stars !== null) return; canvas.current!.setPointerCapture(e.pointerId); last.current = point(e); stroke(last.current, last.current) }}
        onPointerMove={(e) => { if (!last.current) return; const p = point(e); stroke(last.current, p); last.current = p }}
        onPointerUp={() => { last.current = null }} onPointerCancel={() => { last.current = null }} />
      {stars === null ? (
        <div className="flex gap-3">
          <button onClick={paintGuide} className="flex h-14 items-center gap-2 rounded-full bg-white px-5 text-lg font-bold shadow dark:bg-slate-800"><RotateCcw className="h-5 w-5" />Clear</button>
          <button onClick={check} className="flex h-14 items-center gap-2 rounded-full bg-emerald-500 px-6 text-xl font-bold text-white shadow"><Check className="h-6 w-6" />Done</button>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3">
          <Stars n={stars} size="h-12 w-12" />
          <span className="sr-only">{starsFor([2, 5, 8, 10][stars], 10)} stars</span>
          <div className="flex flex-wrap justify-center gap-3">
            <button onClick={() => { setStars(null); paintGuide() }} className="h-14 rounded-full bg-white px-5 text-lg font-bold shadow dark:bg-slate-800">Try again</button>
            <button onClick={onPick} className="h-14 rounded-full bg-white px-5 text-lg font-bold shadow dark:bg-slate-800">All letters</button>
            {onNext && <button onClick={onNext} className="h-14 rounded-full bg-emerald-500 px-6 text-lg font-bold text-white shadow">Next →</button>}
          </div>
        </div>
      )}
    </div>
  )
}
