import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { api, applyAuth, ApiError, LOCAL_MODE } from '../../services/api'
import type { AuthResponse } from '../../services/types'
import { passwordProblem } from '../../components/ChangePasswordForm'
import { Button, Field, Input, Spinner } from '../../components/ui'
import { AuthShell } from './AuthShell'

/** Only usable when a Super Admin has switched public registration on. */
export function RegisterPage() {
  const [enabled, setEnabled] = useState<boolean | null>(null)
  const [f, setF] = useState({ userName: '', displayName: '', email: '', password: '' })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { api<{ enabled: boolean }>('/api/auth/registration', { auth: false }).then((r) => setEnabled(r.enabled)).catch(() => setEnabled(false)) }, [])
  const problem = f.password ? passwordProblem(f.password) : null

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setError(null)
    try { applyAuth(await api<AuthResponse>('/api/auth/register', { body: { ...f, email: f.email || null }, auth: false })) }
    catch (err) { setError((err as ApiError).message) } finally { setBusy(false) }
  }

  return (
    <AuthShell title={LOCAL_MODE ? 'Set up this device' : 'Create your account'} subtitle={LOCAL_MODE ? 'Create the first account on this device. It becomes the administrator and can add your family from Admin → Users. Everything is saved on this device.' : 'Join this private learning portal.'}>
      {enabled === null ? <Spinner /> : !enabled ? (
        <p className="rounded-2xl bg-slate-100 p-4 text-sm dark:bg-slate-800">Registration is invite-only. Please ask your administrator to create an account for you.</p>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="Username" htmlFor="ru" hint="3–32 letters, numbers, . _ -"><Input id="ru" autoCapitalize="none" value={f.userName} onChange={(e) => setF({ ...f, userName: e.target.value })} pattern="[A-Za-z0-9._-]{3,32}" required /></Field>
          <Field label="Your name" htmlFor="rn"><Input id="rn" value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} required maxLength={64} /></Field>
          <Field label="Email (optional)" htmlFor="re"><Input id="re" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field label="Password" htmlFor="rp" error={problem}><Input id="rp" type="password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required /></Field>
          {error && <p className="text-sm text-rose-600" role="alert">{error}</p>}
          <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!!problem || !f.password}>Create account</Button>
        </form>
      )}
      <Link to="/login" className="mt-6 inline-block text-sm font-medium text-brand-600 hover:underline dark:text-brand-300">← Back to sign in</Link>
    </AuthShell>
  )
}
