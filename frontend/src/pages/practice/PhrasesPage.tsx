import { useState } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { CircleCheck, Eye, Layers, List, RotateCcw, Shuffle } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { iconFor, keys, loadPhrases, shuffle, type Phrase, type PhraseCategory, type PhraseKind } from '../../features/practice/content'
import { markComplete, usePracticeProgress, useSavedTerms } from '../../features/practice/progress'
import { Button, Card, PageHeader, cx } from '../../components/ui'
import { BackLink, ContentGate, HindiToggle, ListenButton, SaveButton, useContent, useHindi } from './parts'

const COLLECTION: Record<PhraseKind, string> = { daily: 'Daily English', family: 'Family & Home' }
const SECTION_TITLE: Record<PhraseKind, string> = { daily: 'Daily English', family: 'Family & home' }

export function PhrasesPage({ kind }: { kind: PhraseKind }) {
  const { catId } = useParams()
  const state = useContent(() => loadPhrases(kind))
  const hindi = useHindi()
  const { progress, refresh } = usePracticeProgress()
  const saved = useSavedTerms()
  const [mode, setMode] = useState<'list' | 'cards'>('list')

  return (
    <div>
      <BackLink to={`/practice/${kind}`}>{SECTION_TITLE[kind]}</BackLink>
      <ContentGate state={state}>
        {(set) => {
          const cat = set.categories.find((c) => c.id === catId)
          if (!cat) return <Navigate to={`/practice/${kind}`} replace />
          const Icon = iconFor(cat.icon)
          const record = progress?.get(keys.phrases(kind, cat.id))
          return (
            <>
              <PageHeader
                title={<span className="flex items-center gap-2"><Icon className="h-6 w-6 text-brand-600" />{cat.title}</span>}
                subtitle={<>
                  {hindi.show && <span className="block" lang="hi">{cat.hindiTitle}</span>}
                  {record && <span className="mt-1 inline-flex items-center gap-1 text-sm text-emerald-600"><CircleCheck className="h-4 w-4" />Practised{record.bestScorePercent !== null && ` · best ${record.bestScorePercent}%`}</span>}
                </>}
                actions={<>
                  <HindiToggle {...hindi} />
                  <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800" role="tablist">
                    {([['list', 'Read', List], ['cards', 'Flashcards', Layers]] as const).map(([m, label, I]) => (
                      <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)}
                        className={cx('inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium', mode === m ? 'bg-white shadow-sm dark:bg-slate-900' : 'text-slate-500')}>
                        <I className="h-4 w-4" />{label}
                      </button>
                    ))}
                  </div>
                </>} />
              {mode === 'list'
                ? <PhraseList kind={kind} cat={cat} hindi={hindi.show} saved={saved} onStartCards={() => setMode('cards')} />
                : <Flashcards kind={kind} cat={cat} onDone={refresh} />}
            </>
          )
        }}
      </ContentGate>
    </div>
  )
}

function PhraseList({ kind, cat, hindi, saved, onStartCards }: { kind: PhraseKind; cat: PhraseCategory; hindi: boolean; saved: ReturnType<typeof useSavedTerms>; onStartCards: () => void }) {
  return (
    <>
      <Card className="p-0">
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {cat.phrases.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-5 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{p.en}</p>
                {hindi && <p className="text-sm text-slate-500" lang="hi">{p.hi}</p>}
              </div>
              <ListenButton text={p.en} compact />
              <SaveButton compact saved={saved.has(p.en)} onSaved={saved.refresh}
                spec={{ term: p.en, hindiMeaning: p.hi, kind: 'sentence', collection: COLLECTION[kind], notes: cat.title }} />
            </li>
          ))}
        </ul>
      </Card>
      <div className="mt-4 flex justify-end">
        <Button onClick={onStartCards}><Layers className="h-4 w-4" />Test yourself with flashcards</Button>
      </div>
    </>
  )
}

/** Hindi → English recall. The learner marks each card honestly; the score is their own self-rating, and is labelled so. */
function Flashcards({ kind, cat, onDone }: { kind: PhraseKind; cat: PhraseCategory; onDone: () => void }) {
  const { engine } = useAuth()
  const toast = useToast()
  const [deck, setDeck] = useState<Phrase[]>(() => cat.phrases)
  const [index, setIndex] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const [known, setKnown] = useState(0)
  const [finished, setFinished] = useState(false)
  const [saving, setSaving] = useState(false)

  const restart = (shuffled: boolean) => {
    setDeck(shuffled ? shuffle(cat.phrases) : cat.phrases)
    setIndex(0); setRevealed(false); setKnown(0); setFinished(false)
  }

  const answer = async (knewIt: boolean) => {
    const k = known + (knewIt ? 1 : 0)
    setKnown(k)
    if (index + 1 < deck.length) { setIndex(index + 1); setRevealed(false); return }
    setFinished(true)
    if (!engine) return
    setSaving(true)
    try {
      await markComplete(engine, keys.phrases(kind, cat.id), (100 * k) / deck.length)
      onDone()
    } catch {
      toast('Could not save your result on this device', 'error')
    } finally {
      setSaving(false)
    }
  }

  if (finished) {
    const pct = Math.round((100 * known) / deck.length)
    return (
      <Card className="text-center">
        <p className="text-4xl font-bold text-brand-600">{known}/{deck.length}</p>
        <p className="mt-1 text-sm text-slate-500">You marked {pct}% as “I knew it” (your own rating).</p>
        <p className="mt-3 text-sm">{pct === 100 ? 'Excellent! Try using these sentences today.' : 'Read the list again, then try once more — repetition makes it stick.'}</p>
        <div className="mt-5 flex justify-center gap-2">
          <Button variant="secondary" onClick={() => restart(false)} disabled={saving}><RotateCcw className="h-4 w-4" />Again</Button>
          <Button onClick={() => restart(true)} disabled={saving}><Shuffle className="h-4 w-4" />Shuffle & retry</Button>
        </div>
      </Card>
    )
  }

  const card = deck[index]
  return (
    <div className="mx-auto max-w-xl">
      <p className="mb-2 text-center text-sm text-slate-500">Card {index + 1} of {deck.length} · Say it in English, then reveal</p>
      <AnimatePresence mode="wait">
        <motion.div key={card.id + index} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
          <Card className="flex min-h-56 flex-col items-center justify-center gap-4 text-center">
            <p className="text-xl font-semibold" lang="hi">{card.hi}</p>
            {revealed ? (
              <>
                <p className="text-lg text-brand-700 dark:text-brand-300">{card.en}</p>
                <ListenButton text={card.en} />
              </>
            ) : (
              <Button variant="secondary" onClick={() => setRevealed(true)}><Eye className="h-4 w-4" />Show English</Button>
            )}
          </Card>
        </motion.div>
      </AnimatePresence>
      {revealed && (
        <div className="mt-4 grid grid-cols-2 gap-3">
          <Button variant="secondary" onClick={() => void answer(false)}>Not yet</Button>
          <Button onClick={() => void answer(true)}>I knew it</Button>
        </div>
      )}
    </div>
  )
}
