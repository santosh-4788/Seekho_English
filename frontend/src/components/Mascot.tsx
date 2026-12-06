import type { ReactNode } from 'react'
import { motion } from 'framer-motion'
import { cx } from './ui'

/** Mitthu — the portal's own cartoon parrot (original SVG artwork). */
export function Mascot({ size = 96, mood = 'happy', className }: { size?: number; mood?: 'happy' | 'cheer' | 'think'; className?: string }) {
  return (
    <motion.svg viewBox="0 0 120 120" width={size} height={size} className={cx('shrink-0', className)} role="img" aria-label="Mitthu the parrot"
      animate={mood === 'cheer' ? { y: [0, -10, 0], rotate: [0, -6, 6, 0] } : { y: [0, -3, 0] }}
      transition={{ duration: mood === 'cheer' ? 0.6 : 2.4, repeat: mood === 'cheer' ? 2 : Infinity, ease: 'easeInOut' }}>
      {/* tail */}
      <path d="M52 92 L44 116 L58 104 L62 118 L68 96 Z" fill="#2563eb" />
      {/* body */}
      <ellipse cx="60" cy="72" rx="30" ry="34" fill="#22c55e" />
      <ellipse cx="62" cy="80" rx="18" ry="20" fill="#bbf7d0" />
      {/* wing */}
      <path d="M34 66 C26 84 34 100 50 104 C44 92 42 80 46 66 Z" fill="#16a34a" />
      <path d="M38 88 C42 96 46 100 50 104" stroke="#facc15" strokeWidth="3" fill="none" />
      {/* head */}
      <circle cx="64" cy="38" r="26" fill="#22c55e" />
      <path d="M44 30 C48 14 70 8 84 20 C74 18 60 20 52 30 Z" fill="#ef4444" />
      {/* eye */}
      <circle cx="72" cy="36" r="8" fill="#fff" />
      <circle cx={mood === 'think' ? 70 : 74} cy={mood === 'think' ? 33 : 36} r="4" fill="#0f172a" />
      <circle cx={mood === 'think' ? 71 : 75} cy={mood === 'think' ? 32 : 35} r="1.4" fill="#fff" />
      {/* beak */}
      <path d="M84 40 C98 40 100 54 90 58 C90 52 88 48 82 48 Z" fill="#f97316" />
      <path d="M82 48 C86 50 88 54 90 58 C84 56 80 54 80 50 Z" fill="#ea580c" />
      {/* cheek */}
      <circle cx="64" cy="48" r="4" fill="#fb7185" opacity="0.6" />
      {/* feet */}
      <path d="M52 104 l-4 6 M56 105 l0 7 M66 104 l4 6 M70 105 l0 7" stroke="#f59e0b" strokeWidth="3" strokeLinecap="round" />
    </motion.svg>
  )
}

export function SpeechBubble({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cx('relative rounded-3xl bg-white px-5 py-3 text-lg font-semibold shadow-md ring-1 ring-amber-200 dark:bg-slate-900 dark:ring-slate-700', className)}>
      {children}
      <span className="absolute -left-2 top-6 h-4 w-4 rotate-45 bg-white ring-1 ring-amber-200 [clip-path:polygon(0_0,0_100%,100%_100%)] dark:bg-slate-900 dark:ring-slate-700" />
    </div>
  )
}
