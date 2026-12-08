import { useEffect } from 'react'
import { api } from '../services/api'
import { useToast } from '../context/ToastContext'

const KEY = 'seekho-reminder'
const LAST = 'seekho-reminder-last'
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

/**
 * Daily study reminder (Calendar page → Daily reminder). Free and on this device only: while the app is open (even in a
 * background tab) it checks once a minute; after the chosen time, if nothing was studied today, it shows one browser
 * notification (or an in-app message when notifications are not allowed). There is no push server, so a closed app
 * cannot remind.
 */
export function ReminderWatcher() {
  const toast = useToast()
  useEffect(() => {
    const check = async () => {
      let s: { on?: boolean; time?: string } = {}
      try { s = JSON.parse(localStorage.getItem(KEY) ?? '{}') } catch { return }
      if (!s.on || !s.time || localStorage.getItem(LAST) === today()) return
      const now = new Date()
      const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
      if (hm < s.time) return
      localStorage.setItem(LAST, today())
      try {
        const d = await api<{ todayXp: number }>('/api/dashboard')
        if (d.todayXp > 0) return
      } catch { return }
      const msg = 'Time for English! A short session keeps your streak going.'
      if ('Notification' in window && Notification.permission === 'granted') {
        try { new Notification('Seekho English', { body: msg, icon: `${import.meta.env.BASE_URL}icons/icon-192.png` }); return } catch { /* some phones only allow notifications from a service worker */ }
      }
      toast(msg, 'info')
    }
    void check()
    const id = window.setInterval(() => void check(), 60_000)
    return () => window.clearInterval(id)
  }, [toast])
  return null
}
