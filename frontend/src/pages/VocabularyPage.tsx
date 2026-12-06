import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { BookMarked, Download, Heart, Pencil, Plus, Search, Trash2, Volume2 } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import type { LocalVocab } from '../services/localdb'
import { COLLECTIONS, deleteVocab, exportCsv, saveVocab, toggleFavourite, type VocabInput } from '../features/vocabulary/vocab'
import { canSpeak, speak } from '../services/speech'
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Select, Skeleton, Textarea, cx } from '../components/ui'

export function VocabularyPage() {
  const { engine, dataVersion, user } = useAuth()
  const toast = useToast()
  const [rows, setRows] = useState<LocalVocab[] | null>(null)
  const [query, setQuery] = useState('')
  const [collection, setCollection] = useState('All')
  const [favOnly, setFavOnly] = useState(false)
  const [editing, setEditing] = useState<LocalVocab | 'new' | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<LocalVocab | null>(null)
  const hindi = user!.profile.explanationLanguage === 'Hindi'

  const reload = useCallback(async () => {
    if (!engine) return
    const all = await engine.store.allVocab()
    setRows(all.sort((a, b) => b.createdAt.localeCompare(a.createdAt)))
  }, [engine])
  useEffect(() => { void reload() }, [reload, dataVersion])

  // Show the server's view of stale/rejected edits so nothing is lost silently.
  const seenNotices = useRef<unknown>(engine?.status.notices)
  useEffect(() => engine?.subscribe((s) => {
    if (s.notices === seenNotices.current) return
    seenNotices.current = s.notices
    if (s.notices.length) toast(`${s.notices.length} change(s) were not applied because a newer edit from another device was kept.`, 'info')
  }), [engine, toast])

  const collections = useMemo(() => {
    const set = new Set<string>(COLLECTIONS)
    rows?.forEach((r) => set.add(r.collection))
    return [...set]
  }, [rows])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (rows ?? []).filter((r) =>
      (collection === 'All' || r.collection === collection) && (!favOnly || r.isFavourite) &&
      (!q || r.term.toLowerCase().includes(q) || r.hindiMeaning?.toLowerCase().includes(q) || r.englishMeaning?.toLowerCase().includes(q)))
  }, [rows, query, collection, favOnly])

  const download = () => {
    const blob = new Blob([exportCsv(filtered)], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `vocabulary-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  if (!engine) return <Skeleton className="h-64" />

  return (
    <div>
      <PageHeader
        title="Vocabulary notebook"
        subtitle={<>Words, phrases and sentences you want to remember. Saved on this device and synced to all your devices.{hindi && <span className="block" lang="hi">आपकी निजी शब्दावली — हर डिवाइस पर उपलब्ध।</span>}</>}
        actions={<>
          <Button variant="secondary" onClick={download} disabled={!filtered.length}><Download className="h-4 w-4" /> Export CSV</Button>
          <Button onClick={() => setEditing('new')}><Plus className="h-4 w-4" /> Add word</Button>
        </>}
      />

      <div className="mb-5 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input placeholder="Search English or Hindi…" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-9" aria-label="Search vocabulary" />
        </div>
        <Select value={collection} onChange={(e) => setCollection(e.target.value)} className="sm:w-56" aria-label="Collection">
          <option value="All">All collections</option>
          {collections.map((c) => <option key={c}>{c}</option>)}
        </Select>
        <Button variant={favOnly ? 'primary' : 'secondary'} onClick={() => setFavOnly((f) => !f)} aria-pressed={favOnly}><Heart className={cx('h-4 w-4', favOnly && 'fill-current')} /> Favourites</Button>
      </div>

      {rows === null ? <Skeleton className="h-64" /> : rows.length === 0 ? (
        <EmptyState icon={<BookMarked className="h-6 w-6" />} title="Your notebook is empty" action={<Button onClick={() => setEditing('new')}><Plus className="h-4 w-4" /> Add your first word</Button>}>
          Save new words with their Hindi meaning and an example. Each new word earns 2 XP.
        </EmptyState>
      ) : filtered.length === 0 ? (
        <EmptyState title="No matches">Try a different search or collection.</EmptyState>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <AnimatePresence initial={false}>
            {filtered.map((v) => (
              <motion.div key={v.id} layout initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }}>
                <Card className="flex h-full flex-col p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="break-words text-lg font-semibold">{v.term}</h3>
                      {v.hindiMeaning && <p className="text-slate-700 dark:text-slate-200" lang="hi">{v.hindiMeaning}</p>}
                    </div>
                    <div className="flex shrink-0">
                      {canSpeak && <IconBtn label={`Listen to ${v.term}`} onClick={() => speak(v.term)}><Volume2 className="h-4 w-4" /></IconBtn>}
                      <IconBtn label={v.isFavourite ? 'Remove from favourites' : 'Add to favourites'} onClick={() => toggleFavourite(engine, v).then(reload)}>
                        <Heart className={cx('h-4 w-4', v.isFavourite && 'fill-rose-500 text-rose-500')} />
                      </IconBtn>
                    </div>
                  </div>
                  {v.englishMeaning && <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{v.englishMeaning}</p>}
                  {v.example && <p className="mt-2 border-l-2 border-brand-300 pl-3 text-sm italic text-slate-600 dark:text-slate-300">{v.example}</p>}
                  {v.notes && <p className="mt-2 text-xs text-slate-500">{v.notes}</p>}
                  <div className="mt-auto flex items-center justify-between pt-4">
                    <div className="flex flex-wrap gap-1.5">
                      <Badge tone="brand">{v.collection}</Badge>
                      {v.kind !== 'word' && <Badge>{v.kind}</Badge>}
                      {v.pending && <Badge tone="amber">Not synced yet</Badge>}
                    </div>
                    <div className="flex">
                      <IconBtn label={`Edit ${v.term}`} onClick={() => setEditing(v)}><Pencil className="h-4 w-4" /></IconBtn>
                      <IconBtn label={`Delete ${v.term}`} onClick={() => setConfirmDelete(v)}><Trash2 className="h-4 w-4" /></IconBtn>
                    </div>
                  </div>
                </Card>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}

      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add to notebook' : 'Edit entry'}>
        {editing !== null && (
          <VocabForm initial={editing === 'new' ? undefined : editing} collections={collections} defaultCollection={collection === 'All' ? 'Daily English' : collection}
            onSave={async (input) => {
              await saveVocab(engine, input, editing === 'new' ? undefined : editing)
              setEditing(null)
              await reload()
              toast(editing === 'new' ? 'Saved to your notebook' : 'Updated')
            }} />
        )}
      </Modal>

      <Modal open={!!confirmDelete} onClose={() => setConfirmDelete(null)} title="Delete this entry?">
        <p className="text-sm text-slate-600 dark:text-slate-300">“{confirmDelete?.term}” will be removed from all your devices.</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmDelete(null)}>Cancel</Button>
          <Button variant="danger" onClick={async () => { await deleteVocab(engine, confirmDelete!); setConfirmDelete(null); await reload(); toast('Deleted') }}>Delete</Button>
        </div>
      </Modal>
    </div>
  )
}

function IconBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return <button onClick={onClick} aria-label={label} title={label} className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-100">{children}</button>
}

function VocabForm({ initial, collections, defaultCollection, onSave }: { initial?: LocalVocab; collections: string[]; defaultCollection: string; onSave: (v: VocabInput) => Promise<void> }) {
  const [v, setV] = useState<VocabInput>({
    term: initial?.term ?? '', hindiMeaning: initial?.hindiMeaning ?? '', englishMeaning: initial?.englishMeaning ?? '',
    example: initial?.example ?? '', notes: initial?.notes ?? '', collection: initial?.collection ?? defaultCollection,
    kind: initial?.kind ?? 'word', isFavourite: initial?.isFavourite ?? false,
  })
  const [newCollection, setNewCollection] = useState('')
  const [busy, setBusy] = useState(false)
  const set = <K extends keyof VocabInput>(k: K, val: VocabInput[K]) => setV((x) => ({ ...x, [k]: val }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!v.term.trim()) return
    setBusy(true)
    try { await onSave({ ...v, collection: v.collection === '__new' ? newCollection.trim() || 'Daily English' : v.collection }) } finally { setBusy(false) }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Type">
        {(['word', 'phrase', 'sentence'] as const).map((k) => (
          <button type="button" key={k} role="radio" aria-checked={v.kind === k} onClick={() => set('kind', k)}
            className={cx('rounded-xl py-2 text-sm capitalize ring-1', v.kind === k ? 'bg-brand-50 font-medium ring-2 ring-brand-500 dark:bg-brand-900/30' : 'ring-slate-200 dark:ring-slate-700')}>{k}</button>
        ))}
      </div>
      <Field label={v.kind === 'word' ? 'English word' : v.kind === 'phrase' ? 'English phrase' : 'English sentence'} htmlFor="term">
        <Input id="term" value={v.term} onChange={(e) => set('term', e.target.value)} maxLength={200} required autoFocus />
      </Field>
      <Field label="Hindi meaning" htmlFor="hi"><Input id="hi" lang="hi" value={v.hindiMeaning} onChange={(e) => set('hindiMeaning', e.target.value)} maxLength={500} /></Field>
      <Field label="English meaning" htmlFor="en"><Input id="en" value={v.englishMeaning} onChange={(e) => set('englishMeaning', e.target.value)} maxLength={500} /></Field>
      <Field label="Example sentence" htmlFor="ex"><Input id="ex" value={v.example} onChange={(e) => set('example', e.target.value)} maxLength={500} /></Field>
      <Field label="Notes" htmlFor="notes"><Textarea id="notes" value={v.notes} onChange={(e) => set('notes', e.target.value)} maxLength={1000} /></Field>
      <Field label="Collection" htmlFor="col">
        <Select id="col" value={v.collection} onChange={(e) => set('collection', e.target.value)}>
          {collections.map((c) => <option key={c}>{c}</option>)}
          <option value="__new">+ New collection…</option>
        </Select>
      </Field>
      {v.collection === '__new' && <Input placeholder="Collection name" value={newCollection} onChange={(e) => setNewCollection(e.target.value)} maxLength={60} aria-label="New collection name" />}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.isFavourite} onChange={(e) => set('isFavourite', e.target.checked)} className="h-4 w-4 rounded accent-brand-600" /> Favourite</label>
      <div className="flex justify-end"><Button type="submit" loading={busy} disabled={!v.term.trim()}>Save</Button></div>
    </form>
  )
}
