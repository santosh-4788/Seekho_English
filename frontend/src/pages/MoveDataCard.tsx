import { useRef, useState } from 'react'
import { Download, Upload } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { LocalStore } from '../services/localdb'
import { Button, Card, Modal } from '../components/ui'

/**
 * GitHub version only: there is no server to sync through, so a learner moves to another device with a file.
 * The file holds this account (password stored only as a hash) and all its progress.
 */
export function MoveDataCard() {
  const { user, engine } = useAuth()
  const toast = useToast()
  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<File | null>(null)

  const download = async () => {
    setBusy(true)
    try {
      await engine?.syncNow()   // make sure the latest changes are in the device database first
      const { exportUser } = await import('../local/transfer')
      const data = await exportUser(user!.id)
      const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `seekho-english-${user!.userName}-${new Date().toISOString().slice(0, 10)}.json`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 5000)
      toast('Backup file saved')
    } catch (e) { toast((e as Error).message, 'error') }
    finally { setBusy(false) }
  }

  const restore = async (f: File) => {
    setBusy(true)
    try {
      if (f.size > 50_000_000) throw new Error('This file is too large to be a Seekho English backup.')
      const { importUser } = await import('../local/transfer')
      const name = await importUser(JSON.parse(await f.text()))
      // The page keeps a cached copy of the signed-in learner's data; rebuild it from the imported data.
      if (user) await LocalStore.destroy(user.id).catch(() => {})
      toast(`Imported ${name}. Reloading…`)
      setTimeout(() => window.location.reload(), 800)
    } catch (e) { toast((e as Error).message || 'Could not read that file.', 'error') }
    finally { setBusy(false); setPending(null) }
  }

  return (
    <Card>
      <h2 className="font-semibold">Move to another device</h2>
      <p className="mt-1 text-sm text-slate-500">
        This version keeps your progress on this device. To continue on another phone or computer, save a backup file here and open it there
        (Profile → Move to another device → Import). Your username and password come with it.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" loading={busy} onClick={() => void download()}><Download className="h-4 w-4" /> Save backup file</Button>
        <Button variant="secondary" size="sm" disabled={busy} onClick={() => fileRef.current?.click()}><Upload className="h-4 w-4" /> Import a backup</Button>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) setPending(f); e.target.value = '' }} />
      </div>
      <p className="mt-2 text-xs text-slate-500">Keep the file private — it contains your learning history.</p>
      <Modal open={!!pending} onClose={() => setPending(null)} title="Import this backup?">
        <p className="text-sm">The account in the file is added to this device, or updated if it is already here. Other accounts on this device are not changed.</p>
        <div className="mt-4 flex justify-end gap-2"><Button variant="secondary" onClick={() => setPending(null)}>Cancel</Button><Button loading={busy} onClick={() => pending && void restore(pending)}>Import</Button></div>
      </Modal>
    </Card>
  )
}
