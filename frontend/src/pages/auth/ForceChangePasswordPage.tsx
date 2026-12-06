import { useAuth } from '../../context/AuthContext'
import { ChangePasswordForm } from '../../components/ChangePasswordForm'
import { AuthShell } from './AuthShell'

export function ForceChangePasswordPage() {
  const { user, logout } = useAuth()
  return (
    <AuthShell title="Choose your own password" subtitle={`Hi ${user?.displayName ?? ''}! Your account has a temporary password. Please set a new one to continue.`}>
      <ChangePasswordForm />
      <button onClick={() => void logout()} className="mt-6 text-sm text-slate-500 hover:underline">Sign out</button>
    </AuthShell>
  )
}
