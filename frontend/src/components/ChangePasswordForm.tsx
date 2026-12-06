import { useState, type FormEvent } from 'react'
import { api, applyAuth, ApiError } from '../services/api'
import type { AuthResponse } from '../services/types'
import { Button, Field, Input } from './ui'

export function passwordProblem(pw: string): string | null {
  if (pw.length < 8) return 'Use at least 8 characters.'
  if (!/[a-z]/.test(pw)) return 'Include at least one lowercase letter.'
  if (!/[0-9]/.test(pw)) return 'Include at least one number.'
  return null
}

export function ChangePasswordForm({ onDone }: { onDone?: () => void }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const problem = next ? passwordProblem(next) : null
  const mismatch = confirm && confirm !== next ? 'Passwords do not match.' : null

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (problem || mismatch) return
    setBusy(true)
    setError(null)
    try {
      const auth = await api<AuthResponse>('/api/auth/change-password', { body: { currentPassword: current, newPassword: next } })
      applyAuth(auth)
      setCurrent(''); setNext(''); setConfirm('')
      onDone?.()
    } catch (err) {
      setError((err as ApiError).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Current password" htmlFor="cur">
        <Input id="cur" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
      </Field>
      <Field label="New password" htmlFor="new" hint="At least 8 characters, with a lowercase letter and a number." error={problem}>
        <Input id="new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required />
      </Field>
      <Field label="Confirm new password" htmlFor="conf" error={mismatch}>
        <Input id="conf" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
      </Field>
      {error && <p className="text-sm text-rose-600" role="alert">{error}</p>}
      <Button type="submit" loading={busy} disabled={!current || !next || !!problem || confirm !== next}>Change password</Button>
      <p className="text-xs text-slate-500">You'll stay signed in here; other devices will be signed out.</p>
    </form>
  )
}
