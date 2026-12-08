import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Eye, EyeOff, LockKeyhole, ServerCrash, UserRound } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { api, ApiError, LOCAL_MODE } from '../../services/api'
import { Button, Field, Input } from '../../components/ui'
import { AuthShell } from './AuthShell'

export function LoginPage() {
  const { login, bootError, retryBoot } = useAuth()
  const [userName, setUserName] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [registration, setRegistration] = useState(false)
  useEffect(() => { api<{ enabled: boolean }>('/api/auth/registration', { auth: false }).then((r) => setRegistration(r.enabled)).catch(() => {}) }, [])

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const u = String(form.get('username') ?? userName).trim()
    const p = String(form.get('password') ?? password)
    if (!u || !p) { setError('Enter your username and password.'); return }
    setError(null)
    setBusy(true)
    try {
      await login(u, p)
    } catch (err) {
      setError((err as ApiError).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell title="Welcome back" subtitle={<span>Sign in to continue learning. <span lang="hi">स्वागत है!</span></span>}>
      {bootError && (
        <div className="mb-6 flex gap-3 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200 dark:bg-amber-900/30 dark:text-amber-100 dark:ring-amber-800" role="alert">
          <ServerCrash className="h-5 w-5 shrink-0" />
          <div>
            <p className="font-medium">The learning server isn't reachable right now.</p>
            <p className="mt-1 opacity-80">{bootError} If you have signed in on this device before, your saved words open automatically once it can reach the server again.</p>
            <button onClick={retryBoot} className="mt-2 font-semibold underline">Try again</button>
          </div>
        </div>
      )}
      <form onSubmit={submit} className="space-y-4 tiny:space-y-2.5" noValidate>
        <Field label="Username or email" htmlFor="u">
          <div className="relative">
            <UserRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input id="u" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} value={userName} onChange={(e) => setUserName(e.target.value)} required className="h-11 pl-9 autofill:shadow-[inset_0_0_0_1000px_#f0fdfa]" placeholder="e.g. priya" />
          </div>
        </Field>
        <Field label="Password" htmlFor="p">
          <div className="relative">
            <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input id="p" name="password" type={show ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required className="h-11 pl-9 pr-10 autofill:shadow-[inset_0_0_0_1000px_#f0fdfa]" placeholder="Your password" />
            <button type="button" onClick={() => setShow((s) => !s)} className="absolute inset-y-0 right-0 px-3 text-slate-400 hover:text-slate-600" aria-label={show ? 'Hide password' : 'Show password'}>
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </Field>
        {LOCAL_MODE && <p className="rounded-xl bg-teal-50 px-3 py-2 text-xs text-teal-900 tiny:py-1.5 tiny:text-[11px] dark:bg-teal-900/30 dark:text-teal-100">First sign-in on this device? Type your username and choose a password (8+ characters with a number) — it becomes your password here.</p>}
        {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300" role="alert">{error}</p>}
        <Button type="submit" size="lg" className="w-full" loading={busy}>Sign in <ArrowRight className="h-4 w-4" /></Button>
      </form>
      <div className="mt-5 flex flex-col items-center gap-1.5 border-t tiny:mt-3 tiny:pt-2 border-slate-100 pt-4 text-center text-sm dark:border-slate-800 sm:flex-row sm:flex-wrap sm:justify-between sm:text-left">
        <Link to="/forgot-password" className="font-medium text-brand-600 hover:underline dark:text-brand-300">Forgot password?</Link>
        {registration
          ? <Link to="/register" className="font-medium text-brand-600 hover:underline dark:text-brand-300">{LOCAL_MODE ? 'First time on this device? Create an account' : 'Create an account'}</Link>
          : <span className="text-xs text-slate-500">{LOCAL_MODE ? 'Accounts are saved on this device — ask its admin' : 'Accounts are created by your admin'}</span>}
      </div>
    </AuthShell>
  )
}
