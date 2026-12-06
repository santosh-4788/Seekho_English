import { Link, Navigate, useParams } from 'react-router-dom'
import { BookHeart, Briefcase, CircleCheck, House, MessagesSquare, Sun } from 'lucide-react'
import {
  iconFor, keys, loadInterview, loadPhrases, loadReplies, loadStories,
  type InterviewSet, type PhraseKind, type PhraseSet, type ReplySet, type StorySet,
} from '../../features/practice/content'
import { usePracticeProgress } from '../../features/practice/progress'
import { Badge, Card, PageHeader, cx } from '../../components/ui'
import { ContentGate, HindiToggle, ProgressBar, BackLink, useContent, useHindi } from './parts'

interface AllContent { interview: InterviewSet; daily: PhraseSet; family: PhraseSet; replies: ReplySet; stories: StorySet }
const loadAll = async (): Promise<AllContent> => {
  const [interview, daily, family, replies, stories] = await Promise.all([loadInterview(), loadPhrases('daily'), loadPhrases('family'), loadReplies(), loadStories()])
  return { interview, daily, family, replies, stories }
}

const SECTIONS = [
  { id: 'interview', title: 'Interview practice', hi: 'इंटरव्यू की तैयारी', desc: 'Questions and model answers for your job role, with tips.', icon: Briefcase, tone: 'from-indigo-500 to-violet-500' },
  { id: 'daily', title: 'Daily English', hi: 'रोज़ की अंग्रेज़ी', desc: 'Sentences for office, shopping, travel, phone calls and more.', icon: Sun, tone: 'from-amber-500 to-orange-500' },
  { id: 'family', title: 'Family & home', hi: 'घर और परिवार', desc: 'What we say at home — kitchen, meals, guests, bedtime.', icon: House, tone: 'from-emerald-500 to-teal-500' },
  { id: 'replies', title: 'How to reply', hi: 'क्या जवाब दें', desc: 'Someone says “thank you” or “sorry” — what do you say back?', icon: MessagesSquare, tone: 'from-sky-500 to-cyan-500' },
  { id: 'stories', title: 'Stories', hi: 'कहानियाँ', desc: 'Good behaviour, mindset, staying calm and handling situations.', icon: BookHeart, tone: 'from-rose-500 to-pink-500' },
] as const
type SectionId = (typeof SECTIONS)[number]['id']

function counts(c: AllContent, done: (key: string) => boolean): Record<SectionId, [number, number]> {
  const qs = c.interview.roles.flatMap((r) => r.questions.map((q) => keys.interview(r.id, q.id)))
  const cats = (kind: PhraseKind, set: PhraseSet) => set.categories.map((x) => keys.phrases(kind, x.id))
  const tally = (ks: string[]): [number, number] => [ks.filter(done).length, ks.length]
  return {
    interview: tally(qs),
    daily: tally(cats('daily', c.daily)),
    family: tally(cats('family', c.family)),
    replies: tally(c.replies.categories.map((x) => keys.replies(x.id))),
    stories: tally(c.stories.stories.map((s) => keys.story(s.id))),
  }
}

export function PracticeHubPage() {
  const state = useContent(loadAll)
  const { progress } = usePracticeProgress()
  const done = (k: string) => progress?.has(k) ?? false
  return (
    <div>
      <PageHeader title="Practice" subtitle="Real-life English: interviews, everyday sentences, home, replies and stories. Everything works offline once opened." />
      <ContentGate state={state}>
        {(c) => {
          const n = counts(c, done)
          return (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {SECTIONS.map((s) => (
                <Link key={s.id} to={`/practice/${s.id}`} className="group">
                  <Card className="h-full transition group-hover:-translate-y-0.5 group-hover:shadow-md">
                    <div className={cx('mb-4 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br text-white', s.tone)}>
                      <s.icon className="h-6 w-6" />
                    </div>
                    <h2 className="font-semibold">{s.title}</h2>
                    <p className="text-xs text-slate-500" lang="hi">{s.hi}</p>
                    <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{s.desc}</p>
                    <div className="mt-4"><ProgressBar done={n[s.id][0]} total={n[s.id][1]} /></div>
                  </Card>
                </Link>
              ))}
            </div>
          )
        }}
      </ContentGate>
    </div>
  )
}

/** Lists the roles / categories / stories inside one practice section. */
export function PracticeSectionPage() {
  const { section } = useParams()
  const meta = SECTIONS.find((s) => s.id === section)
  const state = useContent(loadAll)
  const { progress } = usePracticeProgress()
  const hindi = useHindi()
  if (!meta) return <Navigate to="/practice" replace />
  const done = (k: string) => progress?.has(k) ?? false

  return (
    <div>
      <BackLink to="/practice">Practice</BackLink>
      <PageHeader title={meta.title} subtitle={<>{meta.desc}{hindi.show && <span className="block text-sm" lang="hi">{meta.hi}</span>}</>}
        actions={<HindiToggle {...hindi} />} />
      <ContentGate state={state}>
        {(c) => {
          if (meta.id === 'stories') return <StoryList set={c.stories} done={done} hindi={hindi.show} />
          const tiles = meta.id === 'interview'
            ? c.interview.roles.map((r) => ({ id: r.id, title: r.title, hi: r.hindiTitle, icon: r.icon, sub: r.description, done: r.questions.filter((q) => done(keys.interview(r.id, q.id))).length, total: r.questions.length }))
            : meta.id === 'replies'
              ? c.replies.categories.map((x) => ({ id: x.id, title: x.title, hi: x.hindiTitle, icon: x.icon, sub: `${x.items.length} situations`, done: done(keys.replies(x.id)) ? 1 : 0, total: 1 }))
              : (meta.id === 'daily' ? c.daily : c.family).categories.map((x) => ({ id: x.id, title: x.title, hi: x.hindiTitle, icon: x.icon, sub: `${x.phrases.length} sentences`, done: done(keys.phrases(meta.id as PhraseKind, x.id)) ? 1 : 0, total: 1 }))
          const note = meta.id === 'interview' ? c.interview.note : meta.id === 'replies' ? c.replies.note : (meta.id === 'daily' ? c.daily : c.family).note
          return (
            <>
              <p className="mb-4 text-sm text-slate-500">{note}</p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {tiles.map((t) => {
                  const Icon = iconFor(t.icon)
                  const complete = t.done === t.total
                  return (
                    <Link key={t.id} to={`/practice/${meta.id}/${t.id}`} className="group">
                      <Card className="flex h-full items-start gap-3 transition group-hover:-translate-y-0.5 group-hover:shadow-md">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-900/40 dark:text-brand-200"><Icon className="h-5 w-5" /></div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <h3 className="font-semibold">{t.title}</h3>
                            {complete && <CircleCheck className="h-4 w-4 shrink-0 text-emerald-500" aria-label="Done" />}
                          </div>
                          {hindi.show && <p className="text-xs text-slate-500" lang="hi">{t.hi}</p>}
                          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{t.sub}</p>
                          {meta.id === 'interview' && <div className="mt-2"><ProgressBar done={t.done} total={t.total} /></div>}
                        </div>
                      </Card>
                    </Link>
                  )
                })}
              </div>
            </>
          )
        }}
      </ContentGate>
    </div>
  )
}

function StoryList({ set, done, hindi }: { set: StorySet; done: (k: string) => boolean; hindi: boolean }) {
  return (
    <div className="space-y-8">
      <p className="text-sm text-slate-500">{set.note}</p>
      {set.themes.map((theme) => {
        const Icon = iconFor(theme.icon)
        const stories = set.stories.filter((s) => s.theme === theme.id)
        return (
          <section key={theme.id}>
            <h2 className="mb-3 flex items-center gap-2 font-semibold"><Icon className="h-5 w-5 text-brand-600" />{theme.title}
              {hindi && <span className="text-sm font-normal text-slate-500" lang="hi">· {theme.hindiTitle}</span>}</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {stories.map((s) => (
                <Link key={s.id} to={`/practice/stories/${s.id}`} className="group">
                  <Card className="h-full transition group-hover:-translate-y-0.5 group-hover:shadow-md">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-semibold">{s.title}</h3>
                      {done(keys.story(s.id)) && <CircleCheck className="h-4 w-4 shrink-0 text-emerald-500" aria-label="Read" />}
                    </div>
                    {hindi && <p className="text-xs text-slate-500" lang="hi">{s.hindiTitle}</p>}
                    <p className="mt-2 line-clamp-2 text-sm text-slate-600 dark:text-slate-300">{s.moral}</p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <Badge tone="brand">{s.level}</Badge>
                      <Badge>{s.audience === 'kids' ? 'For kids' : s.audience === 'adults' ? 'For adults' : 'For everyone'}</Badge>
                      <Badge>{s.minutes} min</Badge>
                    </div>
                  </Card>
                </Link>
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}
