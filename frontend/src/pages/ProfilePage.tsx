import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Camera, LaptopMinimal, LogOut, Smartphone, Trash2 } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import { useToast } from '../context/ToastContext'
import { api, ApiError } from '../services/api'
import { LEVEL_LABEL, LEVELS, type CurrentUser, type LoginHistory, type Profile, type Session } from '../services/types'
import { Avatar } from '../components/Avatar'
import { ChangePasswordForm } from '../components/ChangePasswordForm'
import { OfflineDataCard } from './phase7/Phase7Pages'
import { MoveDataCard } from './MoveDataCard'
import { LOCAL_MODE } from '../services/api'
import { Badge, Button, Card, ErrorState, Field, Input, PageHeader, Select, Skeleton, formatDateTime } from '../components/ui'

const LEARNER_TYPES: [Profile['learnerType'], string][] = [
  ['SchoolStudent', 'School student'], ['CollegeStudent', 'College student'], ['AdultBeginner', 'Adult beginner'],
  ['WorkingProfessional', 'Working professional'], ['AdvancedLearner', 'Advanced learner'],
]

function deviceName(ua: string | null) {
  if (!ua) return 'Unknown device'
  const os = /iPhone|iPad/.test(ua) ? 'iPhone / iPad' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Device'
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser'
  return `${browser} on ${os}`
}

export function ProfilePage() {
  const { user, setUser, offline } = useAuth()
  const { setTheme } = useTheme()
  const toast = useToast()
  const u = user!
  const isChild = u.roles.includes('Child')
  const [form, setForm] = useState({ displayName: u.displayName, email: u.email ?? '', ...u.profile })
  const [saving, setSaving] = useState(false)
  const [avatarVersion, setAvatarVersion] = useState(0)
  const fileRef = useRef<HTMLInputElement>(null)
  const timeZones = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? [u.profile.timeZone]

  const save = async (e: FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      const updated = await api<CurrentUser>('/api/profile', {
        method: 'PUT',
        body: {
          displayName: form.displayName, email: isChild ? undefined : form.email, learnerType: isChild ? undefined : form.learnerType,
          explanationLanguage: form.explanationLanguage, currentLevel: form.currentLevel, dailyGoalXp: Number(form.dailyGoalXp),
          timeZone: form.timeZone, theme: form.theme,
        },
      })
      setUser(updated)
      setTheme(updated.profile.theme)
      toast('Profile saved')
    } catch (err) {
      toast((err as ApiError).message, 'error')
    } finally {
      setSaving(false)
    }
  }

  const upload = async (file: File) => {
    if (file.size > 1_000_000) { toast('Please choose an image under 1 MB.', 'error'); return }
    const fd = new FormData()
    fd.append('file', file)
    try {
      await api('/api/profile/avatar', { form: fd })
      setUser({ ...u, hasAvatar: true })
      setAvatarVersion((v) => v + 1)
      toast('Profile picture updated')
    } catch (err) { toast((err as ApiError).message, 'error') }
  }

  const removeAvatar = async () => {
    try { await api('/api/profile/avatar', { method: 'DELETE' }); setUser({ ...u, hasAvatar: false }); toast('Picture removed') }
    catch (err) { toast((err as ApiError).message, 'error') }
  }

  if (offline) return <><PageHeader title="Profile" /><ErrorState message="Profile settings need a connection to the server. Your saved words are still available offline." /></>

  return (
    <div>
      <PageHeader title="Profile & settings" subtitle={`Signed in as @${u.userName} · ${u.roles.join(', ')}`} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <form onSubmit={save} className="space-y-5">
              <div className="flex items-center gap-4">
                <Avatar userId={u.id} name={u.displayName} hasAvatar={u.hasAvatar} size={72} version={avatarVersion} />
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="secondary" size="sm" onClick={() => fileRef.current?.click()}><Camera className="h-4 w-4" /> Change picture</Button>
                  {u.hasAvatar && <Button type="button" variant="ghost" size="sm" onClick={removeAvatar}><Trash2 className="h-4 w-4" /> Remove</Button>}
                  <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = '' }} />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Display name" htmlFor="dn"><Input id="dn" value={form.displayName} maxLength={64} onChange={(e) => setForm({ ...form, displayName: e.target.value })} required /></Field>
                {!isChild && <Field label="Email (optional)" htmlFor="em" hint="Only used to sign in. Never shown to other learners."><Input id="em" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>}
              </div>
              <h2 className="pt-2 font-semibold">Learning preferences</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                {!isChild && (
                  <Field label="I am a" htmlFor="lt">
                    <Select id="lt" value={form.learnerType} onChange={(e) => setForm({ ...form, learnerType: e.target.value as Profile['learnerType'] })}>
                      {form.learnerType === 'NotSet' && <option value="NotSet">Choose…</option>}
                      {LEARNER_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </Select>
                  </Field>
                )}
                <Field label="Explanations" htmlFor="el">
                  <Select id="el" value={form.explanationLanguage} onChange={(e) => setForm({ ...form, explanationLanguage: e.target.value as Profile['explanationLanguage'] })}>
                    <option value="Hindi">Hindi + English</option><option value="EnglishOnly">English only</option>
                  </Select>
                </Field>
                <Field label="Current level" htmlFor="lv" hint="You can move up or down at any time.">
                  <Select id="lv" value={form.currentLevel} onChange={(e) => setForm({ ...form, currentLevel: e.target.value as Profile['currentLevel'] })}>
                    {LEVELS.map((l) => <option key={l} value={l}>{LEVEL_LABEL[l]}</option>)}
                  </Select>
                </Field>
                <Field label="Daily goal (XP)" htmlFor="goal">
                  <Select id="goal" value={form.dailyGoalXp} onChange={(e) => setForm({ ...form, dailyGoalXp: Number(e.target.value) })}>
                    {[10, 20, 30, 50, 75, 100, 150].map((g) => <option key={g} value={g}>{g} XP</option>)}
                  </Select>
                </Field>
                <Field label="Time zone" htmlFor="tz" hint="Decides when your day (and streak) starts.">
                  <Select id="tz" value={form.timeZone} onChange={(e) => setForm({ ...form, timeZone: e.target.value })}>
                    {timeZones.map((t) => <option key={t}>{t}</option>)}
                  </Select>
                </Field>
                <Field label="Appearance" htmlFor="th">
                  <Select id="th" value={form.theme} onChange={(e) => setForm({ ...form, theme: e.target.value as Profile['theme'] })}>
                    <option value="System">Match device</option><option value="Light">Light</option><option value="Dark">Dark</option>
                  </Select>
                </Field>
              </div>
              <div className="flex justify-end"><Button type="submit" loading={saving}>Save changes</Button></div>
            </form>
          </Card>
          <SessionsCard />
        </div>
        <div className="space-y-6">
          <Card>
            <h2 className="mb-4 font-semibold">Change password</h2>
            <ChangePasswordForm onDone={() => toast('Password changed. Other devices have been signed out.')} />
          </Card>
          <LoginHistoryCard />
          <OfflineDataCard />
          {LOCAL_MODE && <MoveDataCard />}
        </div>
      </div>
    </div>
  )
}

function SessionsCard() {
  const toast = useToast()
  const [sessions, setSessions] = useState<Session[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(() => { api<Session[]>('/api/profile/sessions').then(setSessions).catch((e: ApiError) => setError(e.message)) }, [])
  useEffect(load, [load])
  const revoke = async (id: string) => {
    try { await api(`/api/profile/sessions/${id}`, { method: 'DELETE' }); toast('Device signed out'); load() }
    catch (e) { toast((e as ApiError).message, 'error') }
  }
  return (
    <Card>
      <h2 className="font-semibold">Signed-in devices</h2>
      <p className="text-xs text-slate-500">Sign out any device you don't recognise.</p>
      {error ? <p className="mt-3 text-sm text-rose-600">{error}</p> : !sessions ? <Skeleton className="mt-3 h-24" /> : (
        <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
          {sessions.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 py-3">
              <div className="flex min-w-0 items-center gap-3">
                {/iPhone|Android/.test(s.userAgent ?? '') ? <Smartphone className="h-5 w-5 shrink-0 text-slate-400" /> : <LaptopMinimal className="h-5 w-5 shrink-0 text-slate-400" />}
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{deviceName(s.userAgent)} {s.isCurrent && <Badge tone="green">This device</Badge>}</p>
                  <p className="text-xs text-slate-500">Signed in {formatDateTime(s.createdAt)} · last active {formatDateTime(s.lastUsedAt)}</p>
                </div>
              </div>
              {!s.isCurrent && <Button variant="ghost" size="sm" onClick={() => revoke(s.id)}><LogOut className="h-4 w-4" /> Sign out</Button>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function LoginHistoryCard() {
  const [rows, setRows] = useState<LoginHistory[] | null>(null)
  useEffect(() => { api<LoginHistory[]>('/api/profile/logins').then(setRows).catch(() => setRows([])) }, [])
  return (
    <Card>
      <h2 className="font-semibold">Recent sign-ins</h2>
      {!rows ? <Skeleton className="mt-3 h-24" /> : rows.length === 0 ? <p className="mt-3 text-sm text-slate-500">No history yet.</p> : (
        <ul className="mt-3 space-y-2.5 text-sm">
          {rows.map((r, i) => (
            <li key={i} className="flex items-start justify-between gap-2">
              <span>{r.action === 'logout' ? 'Signed out' : r.success ? 'Signed in' : 'Failed attempt'}<span className="block text-xs text-slate-500">{deviceName(r.userAgent)}</span></span>
              <span className="shrink-0 text-xs text-slate-500">{formatDateTime(r.at)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
