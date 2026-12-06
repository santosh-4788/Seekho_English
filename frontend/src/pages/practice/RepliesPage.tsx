import { useState } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { CircleCheck, Eye, GraduationCap, List, MessageCircle, RotateCcw, Shuffle, TriangleAlert } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { iconFor, keys, loadReplies, shuffle, type ReplyCategory, type ReplyItem, type Tone } from '../../features/practice/content'
import { markComplete, usePracticeProgress, useSavedTerms } from '../../features/practice/progress'
import { Badge, Button, Card, PageHeader, cx } from '../../components/ui'
import { BackLink, ContentGate, HindiToggle, ListenButton, SaveButton, useContent, useHindi } from './parts'

const TONE: Record<Tone, { label: string; badge: 'green' | 'slate' | 'brand'; hi: string }> = {
  casual: { label: 'Casual', badge: 'green', hi: 'दोस्त/परिवार' },
  neutral: { label: 'Everyday', badge: 'slate', hi: 'सामान्य' },
  formal: { label: 'Formal', badge: 'brand', hi: 'ऑफ़िस/ग्राहक' },
}

export function RepliesPage() {
  const { catId } = useParams()
  const state = useContent(loadReplies)
  const hindi = useHindi()
  const { progress, refresh } = usePracticeProgress()
  const saved = useSavedTerms()
  const [mode, setMode] = useState<'learn' | 'practise'>('learn')

  return (
    <div>
      <BackLink to="/practice/replies">How to reply</BackLink>
      <ContentGate state={state}>
        {(set) => {
          const cat = set.categories.find((c) => c.id === catId)
          if (!cat) return <Navigate to="/practice/replies" replace />
          const Icon = iconFor(cat.icon)
          const record = progress?.get(keys.replies(cat.id))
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
                    {([['learn', 'Learn', List], ['practise', 'Practise', GraduationCap]] as const).map(([m, label, I]) => (
                      <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)}
                        className={cx('inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium', mode === m ? 'bg-white shadow-sm dark:bg-slate-900' : 'text-slate-500')}>
                        <I className="h-4 w-4" />{label}
                      </button>
                    ))}
                  </div>
                </>} />
              {mode === 'learn'
                ? (
                  <div className="space-y-4">
                    {cat.items.map((item) => <SituationCard key={item.id} item={item} hindi={hindi.show} saved={saved} />)}
                    <div className="flex justify-end"><Button onClick={() => setMode('practise')}><GraduationCap className="h-4 w-4" />Practise replying</Button></div>
                  </div>
                )
                : <Practice cat={cat} hindi={hindi.show} onDone={refresh} />}
            </>
          )
        }}
      </ContentGate>
    </div>
  )
}

function TheySay({ item, hindi }: { item: ReplyItem; hindi: boolean }) {
  const spoken = !item.theySay.startsWith('(')
  return (
    <div>
      <p className="text-sm text-slate-500">{item.situation}{hindi && <span className="block" lang="hi">{item.situationHi}</span>}</p>
      <div className="mt-3 flex items-start gap-2">
        <MessageCircle className="mt-1 h-5 w-5 shrink-0 text-slate-400" />
        <div className={cx('rounded-2xl rounded-tl-sm px-4 py-2.5', spoken ? 'bg-slate-100 dark:bg-slate-800' : 'italic text-slate-500')}>
          {spoken && <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">They say</span>}
          <span className="font-medium">{item.theySay}</span>
        </div>
        {spoken && <ListenButton text={item.theySay} compact />}
      </div>
    </div>
  )
}

function SituationCard({ item, hindi, saved }: { item: ReplyItem; hindi: boolean; saved: ReturnType<typeof useSavedTerms> }) {
  return (
    <Card>
      <TheySay item={item} hindi={hindi} />
      <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-emerald-600">You can say</p>
      <ul className="mt-2 space-y-2">
        {item.replies.map((r) => (
          <li key={r.en} className="flex items-start gap-2 rounded-xl bg-emerald-50/60 px-3 py-2 dark:bg-emerald-900/15">
            <div className="min-w-0 flex-1">
              <p className="font-medium">{r.en} <span className="ml-1 align-middle"><Badge tone={TONE[r.tone].badge}>{TONE[r.tone].label}</Badge></span></p>
              {hindi && <p className="text-sm text-slate-500" lang="hi">{r.hi}</p>}
            </div>
            <ListenButton text={r.en} compact />
            <SaveButton compact saved={saved.has(r.en)} onSaved={saved.refresh}
              spec={{ term: r.en, hindiMeaning: r.hi, kind: 'sentence', collection: 'How to Reply', example: item.theySay.startsWith('(') ? undefined : `${item.theySay} → ${r.en}`, notes: item.situation }} />
          </li>
        ))}
      </ul>
      {item.avoid && (
        <div className="mt-3 flex gap-2 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-900 dark:bg-rose-900/20 dark:text-rose-100">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <p><span className="font-semibold">Avoid: “{item.avoid.en}”</span> — {item.avoid.why}</p>
        </div>
      )}
    </Card>
  )
}

/** Recall practice: read the situation, say a reply aloud, then compare. The learner rates themselves, and is told so. */
function Practice({ cat, hindi, onDone }: { cat: ReplyCategory; hindi: boolean; onDone: () => void }) {
  const { engine } = useAuth()
  const toast = useToast()
  const [deck, setDeck] = useState<ReplyItem[]>(() => shuffle(cat.items))
  const [index, setIndex] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const [good, setGood] = useState(0)
  const [finished, setFinished] = useState(false)

  const restart = () => { setDeck(shuffle(cat.items)); setIndex(0); setRevealed(false); setGood(0); setFinished(false) }

  const rate = async (ok: boolean) => {
    const g = good + (ok ? 1 : 0)
    setGood(g)
    if (index + 1 < deck.length) { setIndex(index + 1); setRevealed(false); return }
    setFinished(true)
    if (!engine) return
    try {
      await markComplete(engine, keys.replies(cat.id), (100 * g) / deck.length)
      onDone()
    } catch {
      toast('Could not save your result on this device', 'error')
    }
  }

  if (finished) {
    return (
      <Card className="mx-auto max-w-xl text-center">
        <p className="text-4xl font-bold text-brand-600">{good}/{deck.length}</p>
        <p className="mt-1 text-sm text-slate-500">Situations where you rated your reply as right (your own rating).</p>
        <div className="mt-5 flex justify-center gap-2">
          <Button onClick={restart}><Shuffle className="h-4 w-4" />Practise again</Button>
        </div>
      </Card>
    )
  }

  const item = deck[index]
  return (
    <div className="mx-auto max-w-xl">
      <p className="mb-2 text-center text-sm text-slate-500">Situation {index + 1} of {deck.length} · Say your reply aloud, then check</p>
      <AnimatePresence mode="wait">
        <motion.div key={item.id + index} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
          <Card>
            <TheySay item={item} hindi={hindi} />
            {revealed ? (
              <div className="mt-4 space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-600">Good replies</p>
                {item.replies.map((r) => (
                  <div key={r.en} className="flex items-center gap-2">
                    <p className="flex-1">{r.en}{hindi && <span className="block text-sm text-slate-500" lang="hi">{r.hi}</span>}</p>
                    <ListenButton text={r.en} compact />
                  </div>
                ))}
                {item.avoid && <p className="text-sm text-rose-700 dark:text-rose-300">Avoid: “{item.avoid.en}” — {item.avoid.why}</p>}
              </div>
            ) : (
              <div className="mt-5 flex justify-center"><Button variant="secondary" onClick={() => setRevealed(true)}><Eye className="h-4 w-4" />Show good replies</Button></div>
            )}
          </Card>
        </motion.div>
      </AnimatePresence>
      {revealed && (
        <div className="mt-4 grid grid-cols-2 gap-3">
          <Button variant="secondary" onClick={() => void rate(false)}><RotateCcw className="h-4 w-4" />I need practice</Button>
          <Button onClick={() => void rate(true)}><CircleCheck className="h-4 w-4" />My reply was right</Button>
        </div>
      )}
    </div>
  )
}
