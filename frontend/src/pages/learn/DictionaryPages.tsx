import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Bookmark, History, Info, Search, Sparkles, Trash2, Trophy, X } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { api } from '../../services/api'
import { fetchAndCache, useCachedApi } from '../../features/learn/offline'
import { useFavourites } from '../../features/learn/favourites'
import { recordQuiz, useSavedTerms } from '../../features/practice/progress'
import type { DailyChallenge, DictionaryEntry, DictionaryHistoryItem, DictionaryHit, DictionarySearch, DictionarySource, DictionaryWord, WordOfTheDay } from '../../services/types'
import { Badge, Button, Card, ErrorState, Input, Modal, PageHeader, Skeleton, formatDateTime } from '../../components/ui'
import { BackLink, HindiToggle, ListenButton, SaveButton, useHindi } from '../practice/parts'
import { BookmarkButton, McqQuiz } from './components'
import { OfflineNote } from './GrammarPages'

const CURATED_PATH = '/api/dictionary/curated'
const isHindi = (s: string) => /[ऀ-ॿ]/.test(s)
const hindiKey = (s: string) => s.normalize('NFD').replace(/़/g, '').replace(/ँ/g, 'ं').normalize('NFC').replace(/।/g, ' ').trim().toLowerCase()

/** Offline fallback: search the curated entries saved on this device. */
export function searchLocal(entries: DictionaryEntry[], q: string): DictionaryHit[] {
  const query = q.trim()
  if (!query) return []
  const hits = isHindi(query)
    ? entries.filter((e) => [e.hindiMeaning ?? '', ...e.hindiAlt].some((h) => hindiKey(h).startsWith(hindiKey(query))))
    : entries.filter((e) => e.headword.toLowerCase().startsWith(query.toLowerCase()))
  const seen = new Set<string>()
  return hits
    .sort((a, b) => a.headword.length - b.headword.length || a.headword.localeCompare(b.headword))
    .filter((e) => (seen.has(e.headword) ? false : (seen.add(e.headword), true)))
    .slice(0, 20)
    .map((e) => ({ headword: e.headword, partOfSpeech: e.partOfSpeech, hindiMeaning: e.hindiMeaning, level: e.level, curated: true }))
}

export function DictionaryPage() {
  const { engine, offline } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const hindi = useHindi()
  const favourites = useFavourites()
  const [q, setQ] = useState('')
  const [results, setResults] = useState<{ query: string; hits: DictionaryHit[]; local: boolean } | null>(null)
  const [searching, setSearching] = useState(false)
  const [history, setHistory] = useState<DictionaryHistoryItem[] | null>(null)
  const [challengeOpen, setChallengeOpen] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)
  const wotd = useCachedApi<WordOfTheDay>('/api/dictionary/word-of-the-day')
  const curated = useRef<DictionaryEntry[] | null>(null)

  // Keep the curated dictionary on the device for offline search.
  useEffect(() => {
    if (!engine) return
    void (async () => {
      const c = await engine.store.getContent(CURATED_PATH)
      if (c) curated.current = c.data as DictionaryEntry[]
      if (!offline) curated.current = await fetchAndCache<DictionaryEntry[]>(engine, CURATED_PATH).catch(() => curated.current)
    })()
  }, [engine, offline])

  useEffect(() => {
    if (offline) { setHistory([]); return }
    api<DictionaryHistoryItem[]>('/api/dictionary/history').then(setHistory).catch(() => setHistory([]))
  }, [offline])

  // Debounced search: server when online, the saved curated entries when not.
  useEffect(() => {
    const query = q.trim()
    if (!query) { setResults(null); return }
    const ctrl = new AbortController()
    const t = setTimeout(async () => {
      setSearching(true)
      try {
        const r = await api<DictionarySearch>(`/api/dictionary/search?q=${encodeURIComponent(query)}&limit=20`, { signal: ctrl.signal })
        setResults({ query, hits: r.results, local: false })
      } catch (e) {
        if ((e as Error).name === 'AbortError') return
        setResults({ query, hits: searchLocal(curated.current ?? [], query), local: true })
      } finally {
        setSearching(false)
      }
    }, 220)
    return () => { clearTimeout(t); ctrl.abort() }
  }, [q])

  const clearHistory = async () => {
    try { await api('/api/dictionary/history', { method: 'DELETE' }); setHistory([]); toast('Search history cleared', 'success') }
    catch (e) { toast((e as Error).message, 'error') }
  }
  const bookmarked = favourites.items.filter((f) => f.itemType === 'word')

  return (
    <div>
      <PageHeader title="Dictionary" subtitle={<>English ↔ Hindi. Type an English word or a Hindi word.{hindi.show && <span className="block" lang="hi">अंग्रेज़ी या हिंदी, कोई भी शब्द लिखिए।</span>}</>}
        actions={<><HindiToggle {...hindi} /><Button variant="ghost" onClick={() => setAboutOpen(true)}><Info className="h-4 w-4" />Sources</Button></>} />

      <form className="relative mb-6" role="search" onSubmit={(e) => { e.preventDefault(); if (results?.hits[0]) navigate(`/dictionary/${encodeURIComponent(results.hits[0].headword)}`) }}>
        <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search: happy, खुश, decide, निर्णय…" aria-label="Search the dictionary"
          className="h-14 rounded-2xl pl-12 text-lg" autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={60} autoFocus />
        {q && <button type="button" onClick={() => setQ('')} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Clear search"><X className="h-4 w-4" /></button>}
      </form>

      {results && (
        <Card className="mb-6 p-0">
          {results.local && <p className="border-b border-slate-100 px-5 py-2 text-xs text-amber-700 dark:border-slate-800 dark:text-amber-300">Offline: searching the curated words saved on this device only.</p>}
          {results.hits.length === 0 ? (
            <p className="px-5 py-6 text-center text-sm text-slate-500">{searching ? 'Searching…' : `No words found for “${results.query}”.`}</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {results.hits.map((h) => (
                <li key={h.headword}>
                  <Link to={`/dictionary/${encodeURIComponent(h.headword)}`} className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <span className="min-w-0 flex-1">
                      <span className="font-semibold">{h.headword}</span>
                      {h.partOfSpeech && <span className="ml-2 text-xs italic text-slate-500">{h.partOfSpeech}</span>}
                      {h.hindiMeaning && <span className="block truncate text-sm text-slate-600 dark:text-slate-300" lang="hi">{h.hindiMeaning}</span>}
                    </span>
                    {h.level && <Badge tone="brand">{h.level}</Badge>}
                    {!h.curated && <Badge>basic</Badge>}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          <Card>
            <p className="flex items-center gap-2 text-sm font-semibold text-brand-600"><Sparkles className="h-4 w-4" />Word of the day</p>
            {wotd.data ? (
              <Link to={`/dictionary/${encodeURIComponent(wotd.data.entry.headword)}`} className="mt-2 block">
                <p className="text-3xl font-bold">{wotd.data.entry.headword}</p>
                <p className="text-sm text-slate-500">{wotd.data.entry.ipa} · {wotd.data.entry.partOfSpeech}</p>
                <p className="mt-2 text-lg" lang="hi">{wotd.data.entry.hindiMeaning}</p>
                <p className="text-slate-600 dark:text-slate-300">{wotd.data.entry.definition}</p>
                {wotd.data.entry.examples[0] && <p className="mt-2 text-sm italic text-slate-500">“{wotd.data.entry.examples[0].en}”</p>}
              </Link>
            ) : wotd.error ? <p className="mt-2 text-sm text-slate-500">Not available right now.</p> : <Skeleton className="mt-2 h-24" />}
          </Card>
          <Card className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="flex items-center gap-2 font-semibold"><Trophy className="h-5 w-5 text-amber-500" />Daily vocabulary challenge</p>
              <p className="text-sm text-slate-500">Five words, choose the Hindi meaning. A new set every day.</p>
            </div>
            {!offline && <Button onClick={() => setChallengeOpen(true)}>Start</Button>}
            {offline && <span className="text-sm text-slate-500">Available when online</span>}
          </Card>
        </div>

        <aside className="space-y-5">
          <Card>
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-semibold"><Bookmark className="h-4 w-4" />Bookmarked words</h2>
              <span className="text-xs text-slate-500">{bookmarked.length}</span>
            </div>
            {bookmarked.length === 0 ? <p className="mt-2 text-sm text-slate-500">Tap “Bookmark” on any word to keep it here, on all your devices.</p> : (
              <div className="mt-3 flex flex-wrap gap-2">
                {bookmarked.slice(0, 40).map((f) => <Link key={f.itemKey} to={`/dictionary/${encodeURIComponent(f.itemKey)}`} className="rounded-full bg-amber-50 px-3 py-1 text-sm text-amber-800 hover:bg-amber-100 dark:bg-amber-900/30 dark:text-amber-200">{f.itemKey}</Link>)}
              </div>
            )}
          </Card>
          <Card>
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-semibold"><History className="h-4 w-4" />Recently viewed</h2>
              {history && history.length > 0 && <button onClick={clearHistory} className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-rose-600"><Trash2 className="h-3.5 w-3.5" />Clear</button>}
            </div>
            {history === null ? <Skeleton className="mt-3 h-16" /> : history.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">{offline ? 'History is available when online.' : 'Words you open appear here. Only you can see this list.'}</p>
            ) : (
              <ul className="mt-2 space-y-1">
                {history.slice(0, 12).map((h) => (
                  <li key={h.headword} className="flex items-center justify-between text-sm">
                    <Link to={`/dictionary/${encodeURIComponent(h.headword)}`} className="font-medium hover:text-brand-600">{h.headword}</Link>
                    <span className="text-xs text-slate-400">{formatDateTime(h.viewedAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </aside>
      </div>

      {challengeOpen && <ChallengeModal onClose={() => setChallengeOpen(false)} hindi={hindi.show} />}
      <SourcesModal open={aboutOpen} onClose={() => setAboutOpen(false)} />
    </div>
  )
}

function ChallengeModal({ onClose, hindi }: { onClose: () => void; hindi: boolean }) {
  const { engine } = useAuth()
  const toast = useToast()
  const [c, setC] = useState<DailyChallenge | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { api<DailyChallenge>('/api/dictionary/daily-challenge').then(setC).catch((e) => setError((e as Error).message)) }, [])
  const questions = useMemo(() => c?.questions.map((q, i) => ({ id: `w${i + 1}`, question: q.prompt, options: q.options, answer: q.answer, explanation: q.explanation })) ?? [], [c])
  return (
    <Modal open onClose={onClose} title={c ? `Daily challenge · ${c.date}` : 'Daily challenge'} wide>
      {error && <ErrorState message={error} />}
      {!c && !error && <Skeleton className="h-48" />}
      {c && (
        <McqQuiz title="Choose the Hindi meaning" questions={questions} hindi={hindi} onFinish={async (score, max) => {
          if (!engine) return
          try { await recordQuiz(engine, c.quizKey, 'vocabulary/daily', score, max); toast(`Saved: ${score}/${max}`, 'success') }
          catch { toast('Could not save your result', 'error') }
        }} />
      )}
    </Modal>
  )
}

function SourcesModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [sources, setSources] = useState<DictionarySource[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { if (open && !sources) api<DictionarySource[]>('/api/dictionary/sources').then(setSources).catch((e) => setError((e as Error).message)) }, [open, sources])
  return (
    <Modal open={open} onClose={onClose} title="Dictionary sources">
      {error && <p className="text-sm text-rose-600">{error}</p>}
      {!sources && !error && <Skeleton className="h-24" />}
      {sources && (
        <ul className="space-y-3">
          {sources.map((s) => (
            <li key={s.name} className="rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
              <p className="font-semibold">{s.name} <span className="font-normal text-slate-500">· {s.entries.toLocaleString()} entries</span></p>
              <p className="text-slate-600 dark:text-slate-300">{s.licence}</p>
              {s.note && <p className="mt-1 text-xs text-slate-500">{s.note}</p>}
            </li>
          ))}
          {sources.length === 0 && <p className="text-sm text-slate-500">The dictionary is empty.</p>}
        </ul>
      )}
      <p className="mt-4 text-xs text-slate-500">All dictionary data is stored on this portal's own server; no paid or external dictionary service is used.</p>
    </Modal>
  )
}

export function DictionaryWordPage() {
  const { word = '' } = useParams()
  const state = useCachedApi<DictionaryWord>(`/api/dictionary/words/${encodeURIComponent(word)}`)
  const hindi = useHindi()
  const favourites = useFavourites()
  const saved = useSavedTerms()
  const curated = state.data?.entries.filter((e) => e.curated) ?? []
  const basic = state.data?.entries.filter((e) => !e.curated) ?? []

  return (
    <div>
      <BackLink to="/dictionary">Dictionary</BackLink>
      {state.error && <ErrorState message={state.error.startsWith('This item') ? `“${word}” is not in the dictionary yet.` : state.error} onRetry={state.retry} />}
      {!state.data && !state.error && <div className="space-y-3"><Skeleton className="h-12 w-1/3" /><Skeleton className="h-48" /></div>}
      {state.data && (
        <>
          <PageHeader title={state.data.headword}
            subtitle={<span className="flex flex-wrap items-center gap-2">
              {state.data.entries[0]?.ipa && <span className="font-mono">{state.data.entries[0].ipa}</span>}
              {state.data.entries[0]?.respelling && <span>({state.data.entries[0].respelling})</span>}
              <ListenButton text={state.data.headword} label="Pronounce" />
            </span>}
            actions={<><HindiToggle {...hindi} /><BookmarkButton type="word" itemKey={state.data.headword} favourites={favourites} /></>} />
          {state.fromCache && !state.loading && <OfflineNote />}
          <div className="space-y-5">
            {curated.map((e) => <EntryCard key={e.id} e={e} hindi={hindi.show} saved={saved} />)}
            {basic.length > 0 && (
              <Card>
                <h2 className="font-semibold">{curated.length ? 'More meanings' : 'Meanings'} <span className="text-xs font-normal text-slate-500">· from FreeDict / imported lists — basic entries</span></h2>
                <ul className="mt-3 space-y-3">
                  {basic.map((e) => (
                    <li key={e.id} className="text-sm">
                      {e.partOfSpeech && <span className="mr-2 italic text-slate-500">{e.partOfSpeech}</span>}
                      <span lang="hi">{[e.hindiMeaning, ...e.hindiAlt].filter(Boolean).join(', ')}</span>
                      {e.definition && <p className="text-slate-600 dark:text-slate-300">{e.definition}</p>}
                      {e.examples.map((x, i) => <p key={i} className="text-slate-500">“{x.en}”{x.hi && <span lang="hi"> — {x.hi}</span>}</p>)}
                      {e.synonyms.length > 0 && <p className="text-xs text-slate-500">Similar: {e.synonyms.join(', ')}</p>}
                    </li>
                  ))}
                </ul>
                {!curated.length && (
                  <div className="mt-3"><SaveButton saved={saved.has(state.data.headword)} onSaved={saved.refresh}
                    spec={{ term: state.data.headword, hindiMeaning: basic[0].hindiMeaning ?? undefined, kind: 'word', collection: 'Daily English' }} /></div>
                )}
              </Card>
            )}
          </div>
        </>
      )}
    </div>
  )
}

function WordLinks({ label, words }: { label: string; words: string[] }) {
  if (!words.length) return null
  return (
    <div className="mt-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {words.map((w) => <Link key={w} to={`/dictionary/${encodeURIComponent(w)}`} className="rounded-full bg-slate-100 px-3 py-1 text-sm hover:bg-brand-50 hover:text-brand-700 dark:bg-slate-800">{w}</Link>)}
      </div>
    </div>
  )
}

function EntryCard({ e, hindi, saved }: { e: DictionaryEntry; hindi: boolean; saved: ReturnType<typeof useSavedTerms> }) {
  const x = e.extra ?? {}
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2">
        {e.partOfSpeech && <Badge tone="brand">{e.partOfSpeech}</Badge>}
        {e.level && <Badge>{e.level}</Badge>}
        <span className="flex-1" />
        <SaveButton saved={saved.has(e.headword)} onSaved={saved.refresh}
          spec={{ term: e.headword, hindiMeaning: [e.hindiMeaning, ...e.hindiAlt].filter(Boolean).join(', '), englishMeaning: e.definition ?? undefined, example: e.examples[0]?.en, kind: 'word', collection: 'Daily English' }} />
      </div>
      <p className="mt-3 text-2xl font-semibold" lang="hi">{e.hindiMeaning}</p>
      {e.hindiAlt.length > 0 && <p className="text-slate-500" lang="hi">{e.hindiAlt.join(', ')}</p>}
      {e.definition && <p className="mt-3 text-lg">{e.definition}</p>}
      {hindi && e.hindiExplanation && <p className="mt-2 rounded-xl bg-brand-50/60 p-3 text-sm leading-relaxed dark:bg-brand-900/20" lang="hi">{e.hindiExplanation}</p>}

      {e.examples.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Examples</p>
          <ul className="mt-1 space-y-2">
            {e.examples.map((ex, i) => (
              <li key={i} className="flex items-start gap-2">
                <div className="flex-1"><p>{ex.en}</p>{hindi && ex.hi && <p className="text-sm text-slate-500" lang="hi">{ex.hi}</p>}</div>
                <ListenButton text={ex.en} compact />
              </li>
            ))}
          </ul>
        </div>
      )}

      <WordLinks label="Synonyms" words={e.synonyms} />
      <WordLinks label="Antonyms" words={e.antonyms} />
      <WordLinks label="Related words" words={x.related ?? []} />

      {x.forms && x.forms.length > 0 && (
        <div className="mt-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Word forms</p>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">{x.forms.map((f) => <span key={f.label + f.form}><span className="text-slate-500">{f.label}:</span> <strong>{f.form}</strong></span>)}</div>
        </div>
      )}
      {x.phrases && x.phrases.length > 0 && (
        <div className="mt-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Common phrases</p>
          <ul className="mt-1 space-y-1 text-sm">{x.phrases.map((p) => <li key={p.en}><strong>{p.en}</strong>{hindi && p.hi && <span className="text-slate-500" lang="hi"> — {p.hi}</span>}</li>)}</ul>
        </div>
      )}
      {x.idioms && x.idioms.length > 0 && (
        <div className="mt-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Idioms</p>
          <ul className="mt-1 space-y-1 text-sm">{x.idioms.map((p) => <li key={p.en}><strong>{p.en}</strong> — {p.meaning}{hindi && p.hi && <span className="text-slate-500" lang="hi"> ({p.hi})</span>}</li>)}</ul>
        </div>
      )}
      {(e.formal || e.informal) && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2 text-sm">
          {e.formal && <p className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60"><span className="block text-xs font-semibold uppercase text-slate-500">Formal</span>{e.formal}</p>}
          {e.informal && <p className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60"><span className="block text-xs font-semibold uppercase text-slate-500">Informal</span>{e.informal}</p>}
        </div>
      )}
    </Card>
  )
}
