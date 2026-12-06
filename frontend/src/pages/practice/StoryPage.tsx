import { useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { ArrowRight, CircleCheck, Clock, Lightbulb, RotateCcw, Sparkles } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { keys, loadStories, type Story, type StorySet } from '../../features/practice/content'
import { markComplete, recordQuiz, usePracticeProgress, useSavedTerms } from '../../features/practice/progress'
import { Badge, Button, Card, PageHeader, cx } from '../../components/ui'
import { BackLink, ContentGate, HindiToggle, ListenButton, SaveButton, useContent, useHindi } from './parts'

export function StoryPage() {
  const { storyId } = useParams()
  const state = useContent(loadStories)
  const hindi = useHindi()
  const saved = useSavedTerms()
  const { progress, refresh } = usePracticeProgress()

  return (
    <div>
      <BackLink to="/practice/stories">All stories</BackLink>
      <ContentGate state={state}>
        {(set) => {
          const story = set.stories.find((s) => s.id === storyId)
          if (!story) return <Navigate to="/practice/stories" replace />
          const record = progress?.get(keys.story(story.id))
          return (
            // key: reset quiz state when moving to the next story
            <StoryView key={story.id} set={set} story={story} hindi={hindi} saved={saved}
              best={record ? record.bestScorePercent : undefined} onDone={refresh} />
          )
        }}
      </ContentGate>
    </div>
  )
}

function StoryView({ set, story, hindi, saved, best, onDone }: {
  set: StorySet; story: Story; hindi: ReturnType<typeof useHindi>; saved: ReturnType<typeof useSavedTerms>
  best: number | null | undefined; onDone: () => void
}) {
  const theme = set.themes.find((t) => t.id === story.theme)
  const index = set.stories.findIndex((s) => s.id === story.id)
  const next = set.stories[(index + 1) % set.stories.length]

  return (
    <>
      <PageHeader title={story.title}
        subtitle={<>
          {hindi.show && <span className="block" lang="hi">{story.hindiTitle}</span>}
          <span className="mt-2 flex flex-wrap items-center gap-1.5">
            {theme && <Badge tone="brand">{theme.title}</Badge>}
            <Badge>{story.level}</Badge>
            <Badge><Clock className="mr-1 inline h-3 w-3" />{story.minutes} min</Badge>
            {best !== undefined && <Badge tone="green"><CircleCheck className="mr-1 inline h-3 w-3" />Read{best !== null && ` · quiz best ${best}%`}</Badge>}
          </span>
        </>}
        actions={<><HindiToggle {...hindi} /><ListenButton text={story.paragraphs.join(' ')} label="Listen to story" /></>} />

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Card>
            <div className="space-y-4 text-[17px] leading-relaxed">
              {story.paragraphs.map((p, i) => (
                <div key={i} className="group flex gap-2">
                  <p className="flex-1">{p}</p>
                  <span className="opacity-60 transition group-hover:opacity-100"><ListenButton text={p} compact label="Listen to paragraph" /></span>
                </div>
              ))}
            </div>
            {hindi.show && (
              <div className="mt-6 rounded-xl bg-slate-50 p-4 text-sm dark:bg-slate-800/60">
                <p className="mb-1 font-semibold">कहानी का सार</p>
                <p lang="hi" className="leading-relaxed">{story.hindiSummary}</p>
              </div>
            )}
          </Card>

          <Card className="bg-gradient-to-br from-amber-50 to-orange-50 dark:from-amber-900/20 dark:to-orange-900/10">
            <p className="flex items-center gap-2 text-sm font-semibold text-amber-800 dark:text-amber-200"><Sparkles className="h-4 w-4" />The lesson</p>
            <p className="mt-2 text-lg font-medium">{story.moral}</p>
            {hindi.show && <p className="mt-1 text-sm text-slate-600 dark:text-slate-300" lang="hi">{story.moralHindi}</p>}
          </Card>

          <Quiz story={story} onDone={onDone} />

          <Card>
            <p className="flex items-center gap-2 font-semibold"><Lightbulb className="h-5 w-5 text-amber-500" />Think about it</p>
            <p className="mt-2">{story.reflection}</p>
            {hindi.show && <p className="mt-1 text-sm text-slate-500" lang="hi">{story.reflectionHindi}</p>}
            <p className="mt-3 text-sm text-slate-500">Try answering aloud in 3–4 English sentences, or talk about it with your family.</p>
          </Card>

          {next && next.id !== story.id && (
            <Link to={`/practice/stories/${next.id}`} className="flex items-center justify-between rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70 transition hover:shadow-md dark:bg-slate-900 dark:ring-slate-800">
              <span><span className="block text-xs text-slate-500">Next story</span><span className="font-semibold">{next.title}</span></span>
              <ArrowRight className="h-5 w-5 text-brand-600" />
            </Link>
          )}
        </div>

        <aside className="space-y-6">
          <Card>
            <h2 className="font-semibold">Words from the story</h2>
            <ul className="mt-3 space-y-3">
              {story.vocabulary.map((v) => (
                <li key={v.word} className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{v.word}</p>
                    <p className="text-sm text-slate-600 dark:text-slate-300">{v.meaning}</p>
                    {hindi.show && <p className="text-sm text-slate-500" lang="hi">{v.hi}</p>}
                  </div>
                  <ListenButton text={v.word} compact />
                  <SaveButton compact saved={saved.has(v.word)} onSaved={saved.refresh}
                    spec={{ term: v.word, hindiMeaning: v.hi, englishMeaning: v.meaning, kind: v.word.includes(' ') ? 'phrase' : 'word', collection: 'Stories', notes: `From the story “${story.title}”` }} />
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <h2 className="font-semibold">Sentences to use</h2>
            <ul className="mt-3 space-y-3">
              {story.usefulPhrases.map((p) => (
                <li key={p.en} className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{p.en}</p>
                    {hindi.show && <p className="text-sm text-slate-500" lang="hi">{p.hi}</p>}
                  </div>
                  <ListenButton text={p.en} compact />
                  <SaveButton compact saved={saved.has(p.en)} onSaved={saved.refresh}
                    spec={{ term: p.en, hindiMeaning: p.hi, kind: 'sentence', collection: 'Stories', notes: `From the story “${story.title}”` }} />
                </li>
              ))}
            </ul>
          </Card>
        </aside>
      </div>
    </>
  )
}

function Quiz({ story, onDone }: { story: Story; onDone: () => void }) {
  const { engine } = useAuth()
  const toast = useToast()
  const [picked, setPicked] = useState<(number | null)[]>(() => story.questions.map(() => null))
  const [submitted, setSubmitted] = useState(false)
  const [saving, setSaving] = useState(false)
  const score = story.questions.filter((q, i) => picked[i] === q.answer).length
  const allAnswered = picked.every((p) => p !== null)

  const submit = async () => {
    setSubmitted(true)
    if (!engine) return
    setSaving(true)
    try {
      await recordQuiz(engine, keys.story(story.id), `stories/${story.theme}`, score, story.questions.length)
      await markComplete(engine, keys.story(story.id), (100 * score) / story.questions.length)
      onDone()
    } catch {
      toast('Could not save your result on this device', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <h2 className="font-semibold">Check your understanding</h2>
      <ol className="mt-4 space-y-5">
        {story.questions.map((q, qi) => (
          <li key={qi}>
            <p className="font-medium">{qi + 1}. {q.q}</p>
            <div className="mt-2 grid gap-2" role="radiogroup" aria-label={q.q}>
              {q.options.map((o, oi) => {
                const chosen = picked[qi] === oi
                const correct = submitted && oi === q.answer
                const wrong = submitted && chosen && oi !== q.answer
                return (
                  <button key={oi} role="radio" aria-checked={chosen} disabled={submitted}
                    onClick={() => setPicked((p) => p.map((v, i) => (i === qi ? oi : v)))}
                    className={cx('rounded-xl px-4 py-2.5 text-left text-sm ring-1 transition',
                      correct ? 'bg-emerald-50 ring-emerald-400 dark:bg-emerald-900/30'
                        : wrong ? 'bg-rose-50 ring-rose-400 dark:bg-rose-900/30'
                          : chosen ? 'bg-brand-50 ring-brand-400 dark:bg-brand-900/30'
                            : 'ring-slate-200 hover:bg-slate-50 dark:ring-slate-700 dark:hover:bg-slate-800')}>
                    {o}
                  </button>
                )
              })}
            </div>
            {submitted && <p className={cx('mt-2 text-sm', picked[qi] === q.answer ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300')}>
              {picked[qi] === q.answer ? 'Correct. ' : 'Not quite. '}{q.explanation}</p>}
          </li>
        ))}
      </ol>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
        {submitted
          ? <>
            <p className="font-semibold">Score: {score} / {story.questions.length}</p>
            <Button variant="secondary" disabled={saving} onClick={() => { setPicked(story.questions.map(() => null)); setSubmitted(false) }}><RotateCcw className="h-4 w-4" />Try again</Button>
          </>
          : <>
            <p className="text-sm text-slate-500">{allAnswered ? 'Ready to check.' : 'Answer every question to check.'}</p>
            <Button disabled={!allAnswered} onClick={() => void submit()}>Check answers</Button>
          </>}
      </div>
    </Card>
  )
}
