import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { MailCheck } from 'lucide-react'
import { api, ApiError } from '../../services/api'
import { Button, Field, Input } from '../../components/ui'
import { AuthShell } from './AuthShell'

/**
 * No paid email service is used: the request goes to the portal administrator, who sets a temporary
 * password. The response is the same whether or not the account exists.
 */
export function ForgotPasswordPage() {
  const [value, setValue] = useState('')
  const [done, setDone] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const r = await api<{ message: string }>('/api/auth/forgot-password', { body: { userNameOrEmail: value.trim() }, auth: false })
      setDone(r.message)
    } catch (err) {
      setError((err as ApiError).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell title="Forgot your password?" subtitle="We'll ask your administrator to set a temporary password for you.">
      {done ? (
        <div className="rounded-2xl bg-emerald-50 p-5 text-sm text-emerald-900 ring-1 ring-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-100 dark:ring-emerald-800">
          <MailCheck className="mb-2 h-6 w-6" />
          <p>{done}</p>
          <p className="mt-2" lang="hi">आपके एडमिन को सूचना भेज दी गई है।</p>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="Username or email" htmlFor="u">
            <Input id="u" autoCapitalize="none" value={value} onChange={(e) => setValue(e.target.value)} required />
          </Field>
          {error && <p className="text-sm text-rose-600" role="alert">{error}</p>}
          <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!value.trim()}>Send request</Button>
        </form>
      )}
      <Link to="/login" className="mt-6 inline-block text-sm font-medium text-brand-600 hover:underline dark:text-brand-300">← Back to sign in</Link>
    </AuthShell>
  )
}
