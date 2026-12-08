import { useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRightLeft, Baby, Briefcase, Newspaper, PenLine, BookA, BookMarked, Gamepad2, Gift, BookText, Brain, Headphones, Mic2, CalendarCheck, ClipboardCheck, Dumbbell, GraduationCap, LayoutDashboard, Menu, LogOut, Moon, Shield, Sun, UserRound, Users, Monitor, WifiOff, Trophy, Gauge, Palette, Route, Compass, BarChart3, CalendarDays, Users2, XCircle, NotebookPen, BookOpenText, Sparkles, AudioLines, PenSquare } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import { Avatar } from '../components/Avatar'
import { SyncIndicator } from '../components/SyncIndicator'
import { ReminderWatcher } from '../features/ReminderWatcher'
import { Button, Modal, cx } from '../components/ui'
import type { ThemePreference } from '../services/types'

interface NavItem { to: string; label: string; icon: typeof Baby; group?: string; short?: string }

export function AppLayout() {
  const { user, logout, isAdmin, offline, engine } = useAuth()
  const { theme, setTheme } = useTheme()
  const location = useLocation()
  const [confirmLogout, setConfirmLogout] = useState<number | null>(null)
  const [moreOpen, setMoreOpen] = useState(false)
  if (!user) return null

  const isParent = user.roles.includes('Parent')
  const isChild = user.roles.includes('Child')
  // Child accounts get a simpler, kid-first menu (spec §20: a separate experience for kids).
  const nav: NavItem[] = isChild ? [
    { to: '/', label: 'Kids Zone', icon: Baby },
    { to: '/games', label: 'Games', icon: Gamepad2 },
    { to: '/kids/draw', label: 'Draw & trace', icon: Palette },
    { to: '/kids/rewards', label: 'Stickers', icon: Gift },
    { to: '/speak', label: 'Speaking', icon: Mic2 },
    { to: '/journey', label: 'My Learning Journey', short: 'Journey', icon: Route },
    { to: '/stories', label: 'Stories', icon: BookOpenText },
    { to: '/calendar', label: 'Calendar', icon: CalendarDays },
    { to: '/dashboard', label: 'My progress', icon: LayoutDashboard },
    { to: '/challenges', label: 'Challenges', icon: Trophy },
    { to: '/profile', label: 'Profile', icon: UserRound },
  ] : [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, group: '' },
    { to: '/journey', label: 'My Learning Journey', short: 'Journey', icon: Route, group: 'Learn' },
    { to: '/learn', label: 'Learn', icon: GraduationCap, group: 'Learn' },
    { to: '/grammar', label: 'Grammar', icon: BookText, group: 'Learn' },
    { to: '/dictionary', label: 'Dictionary', icon: BookA, group: 'Learn' },
    { to: '/vocabulary', label: 'Vocabulary', icon: BookMarked, group: 'Learn' },
    { to: '/words-today', label: "Today's 5 words", icon: Sparkles, group: 'Learn' },
    { to: '/stories', label: 'Stories', icon: BookOpenText, group: 'Learn' },
    { to: '/daily', label: 'Daily practice', icon: CalendarCheck, group: 'Practise' },
    { to: '/quiz', label: 'Quiz centre', icon: ClipboardCheck, group: 'Practise' },
    { to: '/revision', label: 'Revision', icon: Brain, group: 'Practise' },
    { to: '/mistakes', label: 'My mistakes', icon: XCircle, group: 'Practise' },
    { to: '/practice', label: 'Practice', icon: Dumbbell, group: 'Practise' },
    { to: '/speak', label: 'Speaking', icon: Mic2, group: 'Skills' },
    { to: '/skills-lab', label: 'Speaking lab', icon: AudioLines, group: 'Skills' },
    { to: '/listening', label: 'Listening', icon: Headphones, group: 'Skills' },
    { to: '/reading-writing', label: 'Reading & writing', icon: PenLine, group: 'Skills' },
    { to: '/writing-challenge', label: 'Daily writing', icon: PenSquare, group: 'Skills' },
    { to: '/diary', label: 'My diary', icon: NotebookPen, group: 'Skills' },
    { to: '/academy', label: 'Interview & work', icon: Briefcase, group: 'Skills' },
    { to: '/news', label: 'News', icon: Newspaper, group: 'Skills' },
    { to: '/translate', label: 'Translate', icon: ArrowRightLeft, group: 'Skills' },
    { to: '/coach', label: 'My coach', icon: Compass, group: 'Goals & fun' },
    { to: '/scorecard', label: 'Scorecard', icon: BarChart3, group: 'Goals & fun' },
    { to: '/calendar', label: 'Calendar', icon: CalendarDays, group: 'Goals & fun' },
    { to: '/family', label: 'Family competition', icon: Users2, group: 'Goals & fun' },
    { to: '/challenges', label: 'Challenges', icon: Trophy, group: 'Goals & fun' },
    { to: '/assessment', label: 'Fluency check', icon: Gauge, group: 'Goals & fun' },
    { to: '/games', label: 'Games', icon: Gamepad2, group: 'Goals & fun' },
    { to: '/kids', label: 'Kids Zone', icon: Baby, group: 'Goals & fun' },
    { to: '/kids/draw', label: 'Draw & trace', icon: Palette, group: 'Goals & fun' },
    ...(isParent ? [{ to: '/children', label: 'My children', icon: Users, group: 'Account' }] : []),
    ...(isAdmin && !offline ? [{ to: '/admin', label: 'Admin', icon: Shield, group: 'Account' }] : []),
    { to: '/profile', label: 'Profile', icon: UserRound, group: 'Account' },
  ]
  const TONE: Record<string, string> = {
    '': 'text-brand-600 bg-brand-50 dark:bg-brand-900/40 dark:text-brand-300',
    Learn: 'text-sky-600 bg-sky-50 dark:bg-sky-900/30 dark:text-sky-300',
    Practise: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-900/30 dark:text-emerald-300',
    Skills: 'text-violet-600 bg-violet-50 dark:bg-violet-900/30 dark:text-violet-300',
    'Goals & fun': 'text-amber-600 bg-amber-50 dark:bg-amber-900/30 dark:text-amber-300',
    Account: 'text-slate-600 bg-slate-100 dark:bg-slate-800 dark:text-slate-300',
  }
  const current = [...nav].sort((a, b) => b.to.length - a.to.length).find((n) => n.to === '/' ? location.pathname === '/' : location.pathname.startsWith(n.to))
  // Consecutive items with the same group are shown under one heading.
  const grouped = (items: NavItem[], i: number) => (items[i].group ?? '') !== (items[i - 1]?.group ?? '') && items[i].group

  // Phone bottom bar: four main destinations plus "More" for the rest.
  const PRIMARY = isChild ? ['/', '/games', '/kids/rewards', '/speak'] : ['/', '/journey', '/daily', '/dictionary']
  const primary = nav.filter((n) => PRIMARY.includes(n.to))
  const secondary = nav.filter((n) => !PRIMARY.includes(n.to))

  const nextTheme: Record<ThemePreference, ThemePreference> = { System: 'Light', Light: 'Dark', Dark: 'System' }
  const ThemeIcon = theme === 'Dark' ? Moon : theme === 'Light' ? Sun : Monitor

  const startLogout = async () => {
    const pending = engine ? await engine.store.pendingCount() : 0
    if (pending > 0) setConfirmLogout(pending)
    else await logout()
  }

  return (
    <div className={cx('min-h-full', isChild && 'kid-mode')}>
      {/* Desktop sidebar */}
      <aside className="print:!hidden fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-slate-200/70 bg-white/85 px-4 py-6 backdrop-blur-xl dark:border-slate-800 dark:bg-slate-900/85 lg:flex">
        <div className="mb-5 flex shrink-0 items-center gap-2.5 px-2">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="h-10 w-10 rounded-xl shadow-md shadow-brand-600/30" />
          <div>
            <div className="bg-gradient-to-r from-brand-700 to-amber-600 bg-clip-text font-bold leading-tight text-transparent dark:from-brand-300 dark:to-amber-300">Seekho English</div>
            <div className="text-xs text-slate-500">Learn · Practise · Speak</div>
          </div>
        </div>
        <nav className="scroll-thin -mx-2 min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain px-2" aria-label="Main">
          {nav.map((n, i) => (
            <div key={n.to}>
              {grouped(nav, i) && <p className="px-3 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{n.group}</p>}
              <NavLink to={n.to} end={n.to === '/' || n.to === '/kids'}
                className={({ isActive }) => cx('group relative flex items-center gap-3 rounded-xl px-2 py-1.5 text-sm font-medium transition',
                  isActive ? 'bg-gradient-to-r from-brand-600 to-cyan-600 text-white shadow-md shadow-brand-600/25' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800')}>
                {({ isActive }) => (<>
                  <span className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition', isActive ? 'bg-white/20 text-white' : TONE[n.group ?? ''])}><n.icon className="h-[18px] w-[18px]" /></span>
                  {n.label}
                </>)}
              </NavLink>
            </div>
          ))}
        </nav>
        <div className="mt-3 flex shrink-0 items-center gap-3 rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/60">
          <Avatar userId={user.id} name={user.displayName} hasAvatar={user.hasAvatar} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">{user.displayName}</div>
            <div className="truncate text-xs text-slate-500">@{user.userName}</div>
          </div>
          <button onClick={startLogout} className="rounded-lg p-2 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700" aria-label="Sign out" title="Sign out"><LogOut className="h-4 w-4" /></button>
        </div>
      </aside>

      <div className="lg:pl-64 print:!pl-0">
        {/* Top bar */}
        <header className="print:hidden sticky top-0 z-20 flex h-[calc(3.5rem+env(safe-area-inset-top))] items-center justify-between gap-2 pt-[env(safe-area-inset-top)] sm:gap-3 border-b border-slate-200/60 bg-white/70 px-4 backdrop-blur-xl dark:border-slate-800 dark:bg-slate-950/70 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 lg:hidden">
            <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="h-8 w-8 shrink-0 rounded-lg shadow-sm" />
            <span className="truncate whitespace-nowrap bg-gradient-to-r from-brand-700 to-amber-600 bg-clip-text font-bold text-transparent dark:from-brand-300 dark:to-amber-300">Seekho English</span>
          </div>
          <div className="hidden items-center gap-2 text-sm lg:flex">
            {current && <><span className={cx('flex h-7 w-7 items-center justify-center rounded-lg', TONE[current.group ?? ''])}><current.icon className="h-4 w-4" /></span>
              <span className="font-semibold text-slate-700 dark:text-slate-200">{current.label}</span>
              {current.group && <span className="text-slate-400">· {current.group}</span>}</>}
          </div>
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <SyncIndicator />
            <ReminderWatcher />
            <button onClick={() => setTheme(nextTheme[theme])} className="rounded-full p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label={`Theme: ${theme}. Switch to ${nextTheme[theme]}`} title={`Theme: ${theme}`}>
              <ThemeIcon className="h-5 w-5" />
            </button>
            <button onClick={startLogout} className="rounded-full p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 lg:hidden" aria-label="Sign out"><LogOut className="h-5 w-5" /></button>
          </div>
        </header>

        {offline && (
          <div className="flex items-center gap-2 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:bg-amber-900/30 dark:text-amber-100 sm:px-6" role="status">
            <WifiOff className="h-4 w-4 shrink-0" /> The server can't be reached. You're using the copy saved on this device; changes will sync automatically when it's back.
          </div>
        )}

        <main className="mx-auto max-w-6xl px-4 pb-28 pt-6 sm:px-6 lg:pb-12">
          <AnimatePresence mode="wait">
            <motion.div key={location.pathname} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Mobile bottom navigation */}
      <nav className="print:hidden safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/90 backdrop-blur dark:border-slate-800 dark:bg-slate-950/90 lg:hidden" aria-label="Main">
        <div className="mx-auto flex max-w-lg justify-around">
          {primary.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.to === '/' || n.to === '/kids'}
              className={({ isActive }) => cx('flex min-w-16 flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium',
                isActive ? 'text-brand-600 dark:text-brand-300' : 'text-slate-500 dark:text-slate-400')}>
              {({ isActive }) => (<>
                <span className={cx('flex h-8 w-12 items-center justify-center rounded-full transition', isActive && 'bg-brand-100 dark:bg-brand-900/50')}><n.icon className="h-5 w-5" /></span>
                {n.short ?? n.label}
              </>)}
            </NavLink>
          ))}
          <button onClick={() => setMoreOpen(true)} aria-haspopup="dialog"
            className={cx('flex min-w-16 flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium',
              secondary.some((n) => location.pathname.startsWith(n.to)) ? 'text-brand-600 dark:text-brand-300' : 'text-slate-500 dark:text-slate-400')}>
            <span className={cx('flex h-8 w-12 items-center justify-center rounded-full', secondary.some((n) => location.pathname.startsWith(n.to)) && 'bg-brand-100 dark:bg-brand-900/50')}><Menu className="h-5 w-5" /></span>More
          </button>
        </div>
      </nav>

      <Modal open={moreOpen} onClose={() => setMoreOpen(false)} title="More">
        <nav className="grid grid-cols-2 gap-2" aria-label="More">
          {secondary.map((n, i) => (
            <div key={n.to} className={cx(grouped(secondary, i) && 'contents')}>
              {grouped(secondary, i) && <p className="col-span-2 pt-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{n.group}</p>}
              <NavLink to={n.to} onClick={() => setMoreOpen(false)}
                className={({ isActive }) => cx('flex min-w-0 items-center gap-2.5 rounded-xl px-3 py-3 text-sm font-medium ring-1',
                  isActive ? 'bg-brand-50 text-brand-700 ring-brand-200 dark:bg-brand-900/40 dark:text-brand-200 dark:ring-brand-800' : 'ring-slate-200 dark:ring-slate-700')}>
                <span className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', TONE[n.group ?? ''])}><n.icon className="h-4 w-4" /></span><span className="leading-tight">{n.label}</span>
              </NavLink>
            </div>
          ))}
        </nav>
      </Modal>

      <Modal open={confirmLogout !== null} onClose={() => setConfirmLogout(null)} title="Unsynced changes">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {confirmLogout} change{confirmLogout === 1 ? ' has' : 's have'} not reached the server yet. Signing out removes this device's copy, so they would be lost.
          Connect to the internet and wait for “Synced” first if you want to keep them.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => { setConfirmLogout(null); void engine?.syncNow() }}>Stay and sync</Button>
          <Button variant="danger" onClick={() => { setConfirmLogout(null); void logout() }}>Sign out anyway</Button>
        </div>
      </Modal>
    </div>
  )
}
