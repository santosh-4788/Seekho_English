import { useEffect, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { BookOpenCheck, Gamepad2, Mic2, Sparkles } from 'lucide-react'

// Everyday words with their Hindi meaning — shown as a gentle rotating "word of the moment".
const WORDS: [string, string, string][] = [
  ['Confident', 'आत्मविश्वासी', 'She speaks English with confidence.'],
  ['Improve', 'सुधारना', 'A little practice every day will improve your English.'],
  ['Opportunity', 'अवसर', 'This interview is a great opportunity.'],
  ['Curious', 'जिज्ञासु', 'Children are curious about everything.'],
  ['Achieve', 'हासिल करना', 'You can achieve your goal step by step.'],
]
const PHRASES = ['Hello! · नमस्ते', 'Thank you · धन्यवाद', 'How are you? · आप कैसे हैं?', 'Well done! · शाबाश!']
const FEATURES = [
  { icon: BookOpenCheck, title: 'Lessons & grammar', hi: 'पाठ और व्याकरण' },
  { icon: Mic2, title: 'Speaking practice', hi: 'बोलने का अभ्यास' },
  { icon: Gamepad2, title: 'Games & challenges', hi: 'खेल और चुनौतियाँ' },
]

/** Split layout for signed-out pages: brand panel on large screens, a colourful header + card on phones. */
export function AuthShell({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children: ReactNode }) {
  const reduce = useReducedMotion()
  const [w, setW] = useState(0)
  useEffect(() => {
    if (reduce) return
    const t = setInterval(() => setW((i) => (i + 1) % WORDS.length), 5000)
    return () => clearInterval(t)
  }, [reduce])
  const [word, hindi, example] = WORDS[w]

  return (
    <div className="grid h-dvh overflow-hidden lg:grid-cols-[1.1fr_1fr]">
      {/* Brand panel (large screens) */}
      <div className="relative hidden overflow-hidden bg-gradient-to-br from-[#06302e] via-brand-700 to-cyan-800 p-10 text-white lg:flex lg:flex-col lg:justify-between xl:px-14 tall:py-14">
        <div className="pointer-events-none absolute inset-0 opacity-[0.06]" style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, white 1px, transparent 0)', backgroundSize: '22px 22px' }} />
        <div className="pointer-events-none absolute -right-20 -top-28 h-96 w-96 rounded-full bg-amber-400/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 -left-10 h-[28rem] w-[28rem] rounded-full bg-teal-300/20 blur-3xl" />
        <div className="pointer-events-none absolute bottom-1/3 right-0 h-64 w-64 rounded-full bg-orange-500/15 blur-3xl" />

        <div className="relative flex items-center gap-3">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="h-11 w-11 rounded-xl shadow-lg shadow-black/20 ring-2 ring-white/25" />
          <div>
            <span className="block text-lg font-bold leading-tight">Seekho English</span>
            <span className="text-xs text-teal-100/80">Learn · Practise · Speak</span>
          </div>
        </div>

        <div className="relative my-6 max-w-xl">
          <h2 className="text-3xl font-extrabold leading-[1.1] tracking-tight xl:text-4xl xl:tall:text-5xl">
            English for everyone at home —{' '}
            <span className="bg-gradient-to-r from-amber-300 via-amber-200 to-orange-300 bg-clip-text text-transparent">from ABC to the boardroom.</span>
          </h2>
          <p className="mt-3 text-base text-teal-50/90 xl:text-lg" lang="hi">अंग्रेज़ी सीखिए, हिंदी में समझिए। रोज़ थोड़ा अभ्यास, हर दिन बेहतर।</p>

          {/* Phrase pills — part of the flow, so they never overlap the text */}
          <div className="mt-5 flex flex-wrap gap-2 short:hidden" aria-hidden>
            {PHRASES.map((p, i) => (
              <motion.span key={p} className="rounded-full bg-white/10 px-3.5 py-1.5 text-sm font-medium text-white/90 ring-1 ring-white/20"
                initial={{ opacity: 0, y: 6 }} animate={reduce ? { opacity: 1, y: 0 } : { opacity: 1, y: [0, -4, 0] }}
                transition={reduce ? { duration: 0.3 } : { opacity: { duration: 0.5, delay: i * 0.15 }, y: { duration: 4, repeat: Infinity, ease: 'easeInOut', delay: i * 0.6 } }}>
                {p}
              </motion.span>
            ))}
          </div>

          {/* Word of the moment */}
          <div className="mt-6 max-w-md rounded-2xl bg-white/[0.08] p-5 shortest:hidden shadow-2xl shadow-black/20 ring-1 ring-white/15 backdrop-blur-md">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-200"><Sparkles className="h-3.5 w-3.5" />Word of the moment</p>
            <AnimatePresence mode="wait">
              <motion.div key={word} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.35 }}>
                <p className="mt-2 text-2xl font-bold">{word} <span className="text-lg font-medium text-amber-200" lang="hi">· {hindi}</span></p>
                <p className="mt-1 text-sm italic text-teal-50/80">“{example}”</p>
              </motion.div>
            </AnimatePresence>
            <div className="mt-3 flex gap-1" aria-hidden>{WORDS.map((_, i) => <span key={i} className={`h-1 rounded-full transition-all ${i === w ? 'w-5 bg-amber-300' : 'w-1.5 bg-white/35'}`} />)}</div>
          </div>
        </div>

        <div className="relative">
          <div className="grid max-w-xl grid-cols-3 gap-3">
            {FEATURES.map((f) => (
              <div key={f.title} className="rounded-xl bg-white/[0.07] p-3.5 ring-1 ring-white/15">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-amber-300 to-orange-400 text-[#06302e]"><f.icon className="h-4 w-4" /></span>
                <p className="mt-2.5 text-sm font-semibold leading-tight">{f.title}</p>
                <p className="text-xs text-teal-100/75" lang="hi">{f.hi}</p>
              </div>
            ))}
          </div>
          <p className="mt-4 text-sm text-teal-100/60 shorter:hidden">Private family portal · your progress follows you on every device</p>
        </div>
      </div>

      {/* Form side */}
      <div className="relative flex min-h-0 flex-col overflow-y-auto overflow-x-hidden bg-gradient-to-br from-teal-50/70 via-white to-amber-50/60 dark:from-slate-950 dark:via-slate-950 dark:to-slate-900">
        {/* Decorative glows live in their own clipped layer so they never create scrollable overflow. */}
        <div className="pointer-events-none fixed inset-0 overflow-hidden lg:left-[52.4%]" aria-hidden>
          <div className="absolute -right-32 -top-32 h-80 w-80 rounded-full bg-brand-200/40 blur-3xl dark:bg-brand-900/30" />
          <div className="absolute -bottom-40 -left-20 h-80 w-80 rounded-full bg-amber-200/40 blur-3xl dark:bg-amber-900/10" />
        </div>

        {/* Phone header: centred brand on a curved band; the card sits centred in the space below it. */}
        <div className="relative shrink-0 overflow-hidden rounded-b-[2rem] bg-gradient-to-br from-[#06302e] via-brand-700 to-cyan-800 px-6 pb-8 pt-[calc(env(safe-area-inset-top)+1.75rem)] text-center text-white lg:hidden shortest:pb-5 shortest:pt-[calc(env(safe-area-inset-top)+1rem)] tiny:pb-3 tiny:pt-[calc(env(safe-area-inset-top)+0.6rem)]">
          <div className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-amber-400/30 blur-2xl" aria-hidden />
          <div className="pointer-events-none absolute -bottom-16 -left-10 h-40 w-40 rounded-full bg-teal-300/20 blur-2xl" aria-hidden />
          <div className="pointer-events-none absolute inset-0 opacity-[0.06]" style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, white 1px, transparent 0)', backgroundSize: '18px 18px' }} aria-hidden />
          <div className="relative flex flex-col items-center shortest:flex-row shortest:justify-center shortest:gap-2.5">
            <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="h-14 w-14 rounded-2xl shadow-lg shadow-black/25 ring-2 ring-white/30 shortest:h-9 shortest:w-9 shortest:rounded-xl" />
            <p className="mt-3 text-2xl font-extrabold tracking-tight shortest:mt-0 shortest:text-xl">Seekho English</p>
          </div>
          <p className="relative mt-0.5 text-sm text-amber-100" lang="hi">अंग्रेज़ी सीखिए, हिंदी में समझिए</p>
          <div className="relative mt-4 flex flex-wrap justify-center gap-1.5 shorter:hidden" aria-hidden>
            {PHRASES.slice(0, 3).map((p) => <span key={p} className="rounded-full bg-white/10 px-2.5 py-1 text-xs font-medium text-white/90 ring-1 ring-white/20">{p}</span>)}
          </div>
        </div>

        <div className="relative flex flex-1 flex-col items-center justify-center px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] pt-4 lg:py-8">
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}
            className="relative w-full max-w-sm overflow-hidden rounded-3xl bg-white p-5 shadow-2xl shadow-brand-900/15 ring-1 ring-slate-200/70 dark:bg-slate-900 dark:ring-slate-800 min-[380px]:p-6 lg:mt-0 sm:p-8 tiny:p-4">
            <span className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-brand-500 via-cyan-500 to-amber-400" aria-hidden />
            <h1 className="text-2xl font-bold tracking-tight tiny:text-xl">{title}</h1>
            {subtitle && <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 tiny:hidden">{subtitle}</p>}
            <div className="mt-5 sm:mt-6 tiny:mt-3">{children}</div>
          </motion.div>

          {/* Phones: what the app offers, filling the space under the card (hidden when the screen is short). */}
          <div className="mt-6 hidden w-full max-w-sm grid-cols-3 gap-2 tall:grid lg:hidden" aria-hidden>
            {FEATURES.map((f) => (
              <div key={f.title} className="rounded-2xl bg-white/70 p-3 text-center ring-1 ring-slate-200/70 dark:bg-slate-900/70 dark:ring-slate-800">
                <span className="mx-auto flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-amber-300 to-orange-400 text-[#06302e]"><f.icon className="h-4 w-4" /></span>
                <p className="mt-1.5 text-xs font-semibold leading-tight text-slate-700 dark:text-slate-200">{f.title}</p>
                <p className="text-[11px] text-slate-500" lang="hi">{f.hi}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
