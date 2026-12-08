import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { BarChart3, Ban, CheckCircle2, Download, KeyRound, Link2, Pencil, Plus, RefreshCw, ShieldCheck, UserPlus } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { api, ApiError } from '../services/api'
import { LEVEL_LABEL, levelShort, ROLES, type AdminUser, type AgeGroup, type AuditEntry, type Dashboard, type Paged, type ResetRequest, type Role, type SystemSettings } from '../services/types'
import { passwordProblem } from '../components/ChangePasswordForm'
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, Modal, PageHeader, Select, Skeleton, Spinner, cx, formatDateTime } from '../components/ui'
import { DashboardView } from './DashboardPage'
import { ContentTab } from './AdminContentTab'
import { QuestionsTab } from './AdminQuestionsTab'
import { NewsTab } from './AdminNewsTab'
import { JourneyTab } from './AdminJourneyTab'
import { LOCAL_MODE } from '../services/api'
import { AdminStatsTab } from './phase7/Phase7Pages'

type Tab = 'journey' | 'stats' | 'users' | 'requests' | 'content' | 'questions' | 'news' | 'audit' | 'settings'

/** Readable temporary password, e.g. "Mango-Tiger-47". The user must change it at first sign-in. */
function tempPassword() {
  const words = ['Mango', 'Tiger', 'River', 'Lotus', 'Cloud', 'Pepper', 'Rocket', 'Maple', 'Falcon', 'Ocean', 'Comet', 'Garden']
  const r = (n: number) => crypto.getRandomValues(new Uint32Array(1))[0] % n
  return `${words[r(words.length)]}-${words[r(words.length)].toLowerCase()}-${10 + r(90)}`
}

const ROLE_LABEL: Record<Role, string> = { SuperAdmin: 'Super Admin', Admin: 'Admin', Adult: 'Adult', Student: 'Student', Child: 'Child', Parent: 'Parent' }

export function AdminPage() {
  const [tab, setTab] = useState<Tab>('users')
  const [requests, setRequests] = useState<ResetRequest[]>([])
  const loadRequests = useCallback(() => { api<ResetRequest[]>('/api/admin/reset-requests').then(setRequests).catch(() => {}) }, [])
  useEffect(loadRequests, [loadRequests])

  // GitHub version: accounts live on this device; content, questions and news are built into the site.
  const allTabs: [Tab, string][] = [['users', 'Users'], ['stats', 'Statistics'], ['requests', `Password requests${requests.length ? ` (${requests.length})` : ''}`], ['journey', 'Learning journey'], ['content', 'Content'], ['questions', 'Questions'], ['news', 'News'], ['audit', 'Activity log'], ['settings', 'Settings']]
  const tabs = LOCAL_MODE ? allTabs.filter(([k]) => ['users', 'stats', 'journey', 'audit', 'settings'].includes(k)) : allTabs
  return (
    <div>
      <PageHeader title="Administration" subtitle="Manage accounts, roles, password resets and portal settings." />
      <div className="mb-6 flex gap-1 overflow-x-auto rounded-2xl bg-slate-100 p-1 dark:bg-slate-900" role="tablist">
        {tabs.map(([t, l]) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={cx('whitespace-nowrap rounded-xl px-4 py-2 text-sm font-medium transition', tab === t ? 'bg-white shadow-sm dark:bg-slate-800' : 'text-slate-600 hover:text-slate-900 dark:text-slate-400')}>{l}</button>
        ))}
      </div>
      {tab === 'users' && <UsersTab onChanged={loadRequests} />}
      {tab === 'stats' && <AdminStatsTab />}
      {tab === 'requests' && <RequestsTab requests={requests} onChanged={loadRequests} />}
      {tab === 'journey' && <JourneyTab />}
      {tab === 'content' && <ContentTab />}
      {tab === 'questions' && <QuestionsTab />}
      {tab === 'news' && <NewsTab />}
      {tab === 'audit' && <AuditTab />}
      {tab === 'settings' && <SettingsTab />}
    </div>
  )
}

function UsersTab({ onChanged }: { onChanged: () => void }) {
  const { user: me } = useAuth()
  const toast = useToast()
  const isSuper = me!.roles.includes('SuperAdmin')
  const [users, setUsers] = useState<AdminUser[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<AdminUser | null>(null)
  const [resetting, setResetting] = useState<AdminUser | null>(null)
  const [viewing, setViewing] = useState<AdminUser | null>(null)
  const [linking, setLinking] = useState<AdminUser | null>(null)

  const load = useCallback(() => { setError(null); api<AdminUser[]>('/api/admin/users').then(setUsers).catch((e: ApiError) => setError(e.message)) }, [])
  useEffect(load, [load])

  const canManage = (u: AdminUser) => isSuper || !u.roles.some((r) => r === 'Admin' || r === 'SuperAdmin')
  const toggleDisabled = async (u: AdminUser) => {
    try { await api(`/api/admin/users/${u.id}/disabled`, { body: { disabled: !u.isDisabled } }); toast(u.isDisabled ? 'Account enabled' : 'Account disabled and signed out everywhere'); load() }
    catch (e) { toast((e as ApiError).message, 'error') }
  }

  if (error) return <ErrorState message={error} onRetry={load} />
  if (!users) return <Skeleton className="h-64" />
  const active = users.filter((u) => !u.isDisabled).length

  return (
    <>
      <div className="mb-4 flex items-center justify-between">
        <p className="text-sm text-slate-500">{active} active account{active === 1 ? '' : 's'}</p>
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={load} aria-label="Refresh"><RefreshCw className="h-4 w-4" /></Button>
          <Button onClick={() => setCreating(true)}><UserPlus className="h-4 w-4" /> New user</Button>
        </div>
      </div>
      <PublishPasswords />
      <div className="grid gap-3">
        {users.map((u) => (
          <Card key={u.id} className={cx('p-4', u.isDisabled && 'opacity-60')}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{u.displayName}</span>
                  <span className="text-sm text-slate-500">@{u.userName}</span>
                  {u.roles.map((r) => <Badge key={r} tone={r === 'SuperAdmin' || r === 'Admin' ? 'brand' : 'slate'}>{ROLE_LABEL[r]}</Badge>)}
                  {u.isDisabled && <Badge tone="rose">Disabled</Badge>}
                  {u.isLockedOut && <Badge tone="amber">Locked (too many attempts)</Badge>}
                  {u.mustChangePassword && <Badge tone="amber">Temporary password</Badge>}
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {levelShort(u.level)} · {u.totalXp} XP · {u.currentStreak}-day streak · last sign-in {formatDateTime(u.lastLoginAt)}
                  {u.childIds.length > 0 && ` · parent of ${u.childIds.map((id) => users.find((x) => x.id === id)?.displayName).filter(Boolean).join(', ')}`}
                </p>
              </div>
              <div className="flex flex-wrap gap-1">
                <Button variant="ghost" size="sm" onClick={() => setViewing(u)}><BarChart3 className="h-4 w-4" /> Progress</Button>
                {canManage(u) && <Button variant="ghost" size="sm" onClick={() => setEditing(u)}><Pencil className="h-4 w-4" /> Edit</Button>}
                {canManage(u) && <Button variant="ghost" size="sm" onClick={() => setResetting(u)}><KeyRound className="h-4 w-4" /> Reset password</Button>}
                {u.roles.includes('Parent') && <Button variant="ghost" size="sm" onClick={() => setLinking(u)}><Link2 className="h-4 w-4" /> Children</Button>}
                {canManage(u) && u.id !== me!.id && (
                  <Button variant="ghost" size="sm" onClick={() => toggleDisabled(u)}>{u.isDisabled ? <><CheckCircle2 className="h-4 w-4" /> Enable</> : <><Ban className="h-4 w-4" /> Disable</>}</Button>
                )}
              </div>
            </div>
          </Card>
        ))}
      </div>

      <Modal open={creating} onClose={() => setCreating(false)} title="Create account">
        {creating && <CreateUserForm isSuper={isSuper} onDone={() => { setCreating(false); load() }} />}
      </Modal>
      <Modal open={!!editing} onClose={() => setEditing(null)} title={`Edit ${editing?.displayName ?? ''}`}>
        {editing && <EditUserForm user={editing} isSuper={isSuper} isSelf={editing.id === me!.id} onDone={() => { setEditing(null); load() }} />}
      </Modal>
      <Modal open={!!resetting} onClose={() => setResetting(null)} title={`Reset password for ${resetting?.displayName ?? ''}`}>
        {resetting && <ResetPasswordForm user={resetting} onDone={() => { setResetting(null); load(); onChanged() }} />}
      </Modal>
      <Modal open={!!viewing} onClose={() => setViewing(null)} title={`${viewing?.displayName ?? ''} — progress`} wide>
        {viewing && <UserProgress id={viewing.id} />}
      </Modal>
      <Modal open={!!linking} onClose={() => setLinking(null)} title={`Children linked to ${linking?.displayName ?? ''}`}>
        {linking && <LinkChildren parent={linking} users={users} onChanged={load} />}
      </Modal>
    </>
  )
}

function CreateUserForm({ isSuper, onDone }: { isSuper: boolean; onDone: () => void }) {
  const toast = useToast()
  const [f, setF] = useState({ userName: '', displayName: '', email: '', role: 'Adult' as Role, temporaryPassword: tempPassword(), ageGroup: 'Age8To12' as AgeGroup })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const roles = ROLES.filter((r) => isSuper || (r !== 'Admin' && r !== 'SuperAdmin'))
  const pwProblem = passwordProblem(f.temporaryPassword)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setError(null)
    try {
      await api('/api/admin/users', { body: { ...f, email: f.role === 'Child' || !f.email ? null : f.email, ageGroup: f.role === 'Child' ? f.ageGroup : null } })
      toast(`Account created. Share the temporary password with ${f.displayName}.`)
      onDone()
    } catch (err) { setError((err as ApiError).message) } finally { setBusy(false) }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Username" htmlFor="cu" hint="Letters, numbers, . _ -"><Input id="cu" value={f.userName} onChange={(e) => setF({ ...f, userName: e.target.value })} pattern="[A-Za-z0-9._-]{3,32}" autoCapitalize="none" required /></Field>
        <Field label="Display name" htmlFor="cd"><Input id="cd" value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} required maxLength={64} /></Field>
      </div>
      <Field label="Role" htmlFor="cr">
        <Select id="cr" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>
          {roles.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
        </Select>
      </Field>
      {f.role === 'Child' ? (
        <Field label="Age group" htmlFor="ca" hint="Child accounts never store an email address.">
          <Select id="ca" value={f.ageGroup} onChange={(e) => setF({ ...f, ageGroup: e.target.value as AgeGroup })}>
            <option value="Age4To7">4–7 years</option><option value="Age8To12">8–12 years</option>
          </Select>
        </Field>
      ) : (
        <Field label="Email (optional)" htmlFor="ce"><Input id="ce" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
      )}
      <Field label="Temporary password" htmlFor="cp" hint="They will be asked to choose their own password at first sign-in." error={pwProblem}>
        <div className="flex gap-2">
          <Input id="cp" value={f.temporaryPassword} onChange={(e) => setF({ ...f, temporaryPassword: e.target.value })} required className="font-mono" />
          <Button type="button" variant="secondary" onClick={() => setF({ ...f, temporaryPassword: tempPassword() })} aria-label="Generate another"><RefreshCw className="h-4 w-4" /></Button>
        </div>
      </Field>
      {error && <p className="text-sm text-rose-600" role="alert">{error}</p>}
      <div className="flex justify-end"><Button type="submit" loading={busy} disabled={!!pwProblem}><Plus className="h-4 w-4" /> Create account</Button></div>
    </form>
  )
}

function EditUserForm({ user, isSuper, isSelf, onDone }: { user: AdminUser; isSuper: boolean; isSelf: boolean; onDone: () => void }) {
  const toast = useToast()
  const [f, setF] = useState({ displayName: user.displayName, email: user.email ?? '', role: user.roles[0] ?? 'Adult' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const roles = ROLES.filter((r) => isSuper || (r !== 'Admin' && r !== 'SuperAdmin'))
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setError(null)
    try {
      await api(`/api/admin/users/${user.id}`, { method: 'PUT', body: { displayName: f.displayName, email: f.role === 'Child' ? '' : f.email, role: isSelf ? undefined : f.role } })
      toast('Account updated')
      onDone()
    } catch (err) { setError((err as ApiError).message) } finally { setBusy(false) }
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Display name" htmlFor="ed"><Input id="ed" value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} required maxLength={64} /></Field>
      {f.role !== 'Child' && <Field label="Email" htmlFor="ee"><Input id="ee" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>}
      <Field label="Role" htmlFor="er" hint={isSelf ? "You can't change your own role." : 'Changing a role signs the user out of their current sessions within seconds.'}>
        <Select id="er" value={f.role} disabled={isSelf} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>
          {roles.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
        </Select>
      </Field>
      {error && <p className="text-sm text-rose-600" role="alert">{error}</p>}
      <div className="flex justify-end"><Button type="submit" loading={busy}>Save</Button></div>
    </form>
  )
}

function ResetPasswordForm({ user, onDone }: { user: AdminUser; onDone: () => void }) {
  const toast = useToast()
  const [pw, setPw] = useState(tempPassword())
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const problem = passwordProblem(pw)
  const submit = async () => {
    setBusy(true)
    try { await api(`/api/admin/users/${user.id}/reset-password`, { body: { temporaryPassword: pw } }); setDone(true) }
    catch (e) { toast((e as ApiError).message, 'error') } finally { setBusy(false) }
  }
  if (done) return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-emerald-50 p-4 text-sm dark:bg-emerald-900/30">
        <p>Password reset. Give {user.displayName} this temporary password:</p>
        <p className="mt-2 select-all font-mono text-lg font-semibold">{pw}</p>
        <p className="mt-2 text-xs text-slate-500">They've been signed out of all devices and must choose a new password at next sign-in.</p>
      </div>
      <div className="flex justify-end"><Button onClick={onDone}>Done</Button></div>
    </div>
  )
  return (
    <div className="space-y-4">
      <Field label="Temporary password" htmlFor="rp" error={problem}>
        <div className="flex gap-2">
          <Input id="rp" value={pw} onChange={(e) => setPw(e.target.value)} className="font-mono" />
          <Button type="button" variant="secondary" onClick={() => setPw(tempPassword())} aria-label="Generate another"><RefreshCw className="h-4 w-4" /></Button>
        </div>
      </Field>
      <div className="flex justify-end"><Button variant="danger" loading={busy} disabled={!!problem} onClick={submit}><KeyRound className="h-4 w-4" /> Reset password</Button></div>
    </div>
  )
}

function UserProgress({ id }: { id: string }) {
  const [d, setD] = useState<Dashboard | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { api<Dashboard>(`/api/admin/users/${id}/dashboard`).then(setD).catch((e: ApiError) => setError(e.message)) }, [id])
  if (error) return <ErrorState message={error} />
  if (!d) return <Spinner />
  return <><p className="mb-4 text-sm text-slate-500">{LEVEL_LABEL[d.level]}</p><DashboardView data={d} hindi={false} readOnly /></>
}

function LinkChildren({ parent, users, onChanged }: { parent: AdminUser; users: AdminUser[]; onChanged: () => void }) {
  const toast = useToast()
  const [linked, setLinked] = useState(new Set(parent.childIds))
  const candidates = users.filter((u) => u.roles.includes('Child') || u.roles.includes('Student'))
  const toggle = async (child: AdminUser) => {
    const on = !linked.has(child.id)
    try {
      if (on) await api('/api/admin/parent-links', { body: { parentUserId: parent.id, childUserId: child.id } })
      else await api(`/api/admin/parent-links?parentUserId=${parent.id}&childUserId=${child.id}`, { method: 'DELETE' })
      setLinked((s) => { const n = new Set(s); if (on) n.add(child.id); else n.delete(child.id); return n })
      onChanged()
    } catch (e) { toast((e as ApiError).message, 'error') }
  }
  if (!candidates.length) return <EmptyState title="No child or student accounts">Create a Child or Student account first.</EmptyState>
  return (
    <ul className="space-y-2">
      {candidates.map((c) => (
        <li key={c.id}>
          <label className="flex items-center justify-between rounded-xl px-3 py-2.5 ring-1 ring-slate-200 dark:ring-slate-700">
            <span><span className="font-medium">{c.displayName}</span> <span className="text-sm text-slate-500">@{c.userName} · {ROLE_LABEL[c.roles[0]]}</span></span>
            <input type="checkbox" className="h-5 w-5 accent-brand-600" checked={linked.has(c.id)} onChange={() => toggle(c)} />
          </label>
        </li>
      ))}
    </ul>
  )
}

function RequestsTab({ requests, onChanged }: { requests: ResetRequest[]; onChanged: () => void }) {
  const [target, setTarget] = useState<ResetRequest | null>(null)
  if (!requests.length) return <EmptyState icon={<ShieldCheck className="h-6 w-6" />} title="No pending requests">When someone uses “Forgot password”, their request appears here.</EmptyState>
  return (
    <>
      <div className="grid gap-3">
        {requests.map((r) => (
          <Card key={r.id} className="flex items-center justify-between p-4">
            <div><p className="font-semibold">{r.displayName} <span className="text-sm font-normal text-slate-500">@{r.userName}</span></p><p className="text-xs text-slate-500">Requested {formatDateTime(r.requestedAt)}</p></div>
            <Button size="sm" onClick={() => setTarget(r)}><KeyRound className="h-4 w-4" /> Set temporary password</Button>
          </Card>
        ))}
      </div>
      <Modal open={!!target} onClose={() => setTarget(null)} title={`Reset password for ${target?.displayName ?? ''}`}>
        {target && <ResetPasswordForm user={{ id: target.userId, displayName: target.displayName } as AdminUser} onDone={() => { setTarget(null); onChanged() }} />}
      </Modal>
    </>
  )
}

function AuditTab() {
  const [page, setPage] = useState(1)
  const [data, setData] = useState<Paged<AuditEntry> | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { setData(null); api<Paged<AuditEntry>>(`/api/admin/audit?page=${page}&pageSize=50`).then(setData).catch((e: ApiError) => setError(e.message)) }, [page])
  if (error) return <ErrorState message={error} />
  if (!data) return <Skeleton className="h-64" />
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize))
  return (
    <Card className="overflow-x-auto p-0">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-800">
          <tr><th className="px-4 py-3">When</th><th className="px-4 py-3">Event</th><th className="px-4 py-3">Account</th><th className="px-4 py-3">By</th><th className="px-4 py-3">Details</th></tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {data.items.map((a) => (
            <tr key={a.id}>
              <td className="whitespace-nowrap px-4 py-2.5 text-slate-500">{formatDateTime(a.createdAt)}</td>
              <td className="px-4 py-2.5"><Badge tone={a.success ? 'slate' : 'rose'}>{a.action}</Badge></td>
              <td className="px-4 py-2.5">{a.userName ?? '—'}</td>
              <td className="px-4 py-2.5">{a.actorUserName && a.actorUserId !== a.userId ? a.actorUserName : '—'}</td>
              <td className="px-4 py-2.5 text-slate-500">{a.detail ?? ''}{a.ipAddress && <span className="block text-xs">{a.ipAddress}</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm dark:border-slate-800">
        <span className="text-slate-500">{data.total} events</span>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
          <span className="px-2 py-1.5">{page} / {pages}</span>
          <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
        </div>
      </div>
    </Card>
  )
}

function SettingsTab() {
  const { user } = useAuth()
  const toast = useToast()
  const isSuper = user!.roles.includes('SuperAdmin')
  const [s, setS] = useState<SystemSettings | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { api<SystemSettings>('/api/admin/settings').then(setS).catch((e: ApiError) => toast(e.message, 'error')) }, [toast])
  if (!s) return <Skeleton className="h-40" />
  const save = async () => {
    setBusy(true)
    try { await api('/api/admin/settings', { method: 'PUT', body: s }); toast('Settings saved') }
    catch (e) { toast((e as ApiError).message, 'error') } finally { setBusy(false) }
  }
  return (
    <Card className="max-w-xl space-y-5">
      {!isSuper && <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600 dark:bg-slate-800 dark:text-slate-300">Only a Super Admin can change these settings.</p>}
      {!LOCAL_MODE && (<label className="flex items-start justify-between gap-4">
        <span><span className="block font-medium">Public registration</span><span className="text-sm text-slate-500">When off (recommended), only admins can create accounts.</span></span>
        <input type="checkbox" className="mt-1 h-5 w-5 accent-brand-600" disabled={!isSuper} checked={s.publicRegistrationEnabled} onChange={(e) => setS({ ...s, publicRegistrationEnabled: e.target.checked })} />
      </label>)}
      <Field label="Maximum active users" htmlFor="mu" hint="Disabled accounts don't count. Designed for about 10 people on SQLite.">
        <Input id="mu" type="number" min={1} max={1000} disabled={!isSuper} value={s.maxUsers} onChange={(e) => setS({ ...s, maxUsers: Number(e.target.value) })} className="w-32" />
      </Field>
      {isSuper && <div className="flex justify-end"><Button loading={busy} onClick={save}>Save settings</Button></div>}
    </Card>
  )
}

/**
 * GitHub version: accounts live on each device. Publishing makes every device use the same accounts and passwords:
 * the file holds each password only as a salted hash. Upload it as frontend/public/accounts.json in the repository.
 */
function PublishPasswords() {
  const toast = useToast()
  const { user } = useAuth()
  if (import.meta.env.VITE_LOCAL_MODE !== 'true' || !user?.roles.includes('SuperAdmin')) return null
  const download = async () => {
    try {
      const doc = await api<unknown>('/api/admin/accounts-file')
      const url = URL.createObjectURL(new Blob([JSON.stringify(doc, null, 2) + '\n'], { type: 'application/json' }))
      const a = document.createElement('a'); a.href = url; a.download = 'accounts.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
      toast('accounts.json downloaded — add it to the repository to apply it on every device', 'success')
    } catch (e) { toast((e as Error).message, 'error') }
  }
  return (
    <Card className="mb-4 flex flex-wrap items-center gap-3 bg-amber-50/60 dark:bg-amber-900/10">
      <KeyRound className="h-5 w-5 shrink-0 text-amber-600" />
      <p className="min-w-0 flex-1 basis-64 text-sm"><b>Same passwords on every device.</b> After adding people or changing passwords here, publish them: the file keeps each password only as a scrambled code. Put it in the repository as <code>frontend/public/accounts.json</code>.</p>
      <Button variant="secondary" onClick={() => void download()}><Download className="h-4 w-4" />Publish sign-in passwords</Button>
    </Card>
  )
}
