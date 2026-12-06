import { useEffect, useRef, useState } from 'react'
import { Keyboard, Loader2, Mic, Send, ShieldCheck, Square } from 'lucide-react'
import {
  availableInputs, browserConsentGiven, browserRecognitionSupported, chooseInput, giveBrowserConsent, microphoneSupported,
  recogniseInBrowser, saveInput, startWavRecording, transcribe, type InputMode, type Recording,
} from '../../features/speech/speech'
import type { RecognisedWord, SpeechCapabilities } from '../../services/types'
import { Button, Modal, Textarea, cx } from '../../components/ui'

export interface SpokenAnswer { text: string; mode: 'voice' | 'text'; engine: 'vosk' | 'browser' | 'typed'; durationMs?: number; words?: RecognisedWord[] }

const LABEL: Record<InputMode, string> = { server: 'Speak (private)', browser: 'Speak (browser)', typing: 'Type' }

/** Lets the learner speak (server or opt-in browser recognition) or type; shows the recognised text before sending. */
export function SpeechInput({ caps, onSubmit, disabled, placeholder = 'Type your answer…', submitLabel = 'Send', keepText = false }: {
  caps: SpeechCapabilities | null; onSubmit: (a: SpokenAnswer) => Promise<void> | void; disabled?: boolean; placeholder?: string; submitLabel?: string; keepText?: boolean
}) {
  const [mode, setMode] = useState<InputMode>('typing')
  const [text, setText] = useState('')
  const [state, setState] = useState<'idle' | 'recording' | 'working'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<Omit<SpokenAnswer, 'text'> | null>(null)
  const [consentOpen, setConsentOpen] = useState(false)
  const rec = useRef<Recording | null>(null)
  const browser = useRef<{ stop: () => void } | null>(null)
  const started = useRef(0)

  useEffect(() => { setMode(chooseInput(caps)) }, [caps])
  useEffect(() => () => { rec.current?.cancel(); browser.current?.stop() }, [])
  const modes = availableInputs(caps)
  const canOfferBrowser = !!caps?.browserRecognitionAllowed && browserRecognitionSupported && !browserConsentGiven()

  const start = async () => {
    setError(null)
    try {
      if (mode === 'server') {
        rec.current = await startWavRecording()
        setState('recording')
      } else if (mode === 'browser') {
        started.current = performance.now()
        const r = recogniseInBrowser()
        browser.current = r
        setState('recording')
        const said = await r.promise
        browser.current = null
        setState('idle')
        if (!said.trim()) { setError('Nothing was heard. Try again a little closer to the microphone.'); return }
        setText(said)
        setPending({ mode: 'voice', engine: 'browser', durationMs: Math.round(performance.now() - started.current) })
      }
    } catch (e) {
      setState('idle')
      setError((e as Error).name === 'NotAllowedError' ? 'Microphone permission was refused. Allow it in the browser, or type instead.' : (e as Error).message)
    }
  }

  const stop = async () => {
    if (mode === 'browser') { browser.current?.stop(); return }
    const r = rec.current
    rec.current = null
    if (!r) return
    setState('working')
    try {
      const { wav, durationMs } = await r.stop()
      if (durationMs < 500) { setError('That was too short — hold the button while you speak.'); return }
      const t = await transcribe(wav)
      if (!t.text.trim()) { setError('Nothing was recognised. Try again, speaking clearly.'); return }
      setText(t.text)
      setPending({ mode: 'voice', engine: 'vosk', durationMs, words: t.words })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setState('idle')
    }
  }

  const submit = async () => {
    const t = text.trim()
    if (!t) return
    setState('working')
    try {
      await onSubmit({ text: t, ...(pending ?? { mode: 'text', engine: 'typed' }) })
      if (!keepText) setText('')
      setPending(null)
    } finally { setState('idle') }
  }

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        {modes.map((m) => (
          <button key={m} onClick={() => { setMode(m); saveInput(m) }} aria-pressed={mode === m}
            className={cx('inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium ring-1', mode === m ? 'bg-brand-50 text-brand-700 ring-brand-300 dark:bg-brand-900/40 dark:text-brand-200' : 'text-slate-500 ring-slate-200 dark:ring-slate-700')}>
            {m === 'typing' ? <Keyboard className="h-3.5 w-3.5" /> : m === 'server' ? <ShieldCheck className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}{LABEL[m]}
          </button>
        ))}
        {canOfferBrowser && <button onClick={() => setConsentOpen(true)} className="text-xs font-medium text-brand-600 underline">Use the browser's recogniser…</button>}
        {!caps?.serverRecognition && !modes.includes('browser') && microphoneSupported && <span className="text-xs text-slate-500">Voice input isn't set up on this server — type instead.</span>}
      </div>

      {mode !== 'typing' && (
        <div className="mb-2 flex items-center gap-3">
          {state === 'recording'
            ? <Button variant="danger" onClick={() => void stop()}><Square className="h-4 w-4" />Stop</Button>
            : <Button onClick={() => void start()} disabled={disabled || state === 'working'}>{state === 'working' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mic className="h-4 w-4" />}{state === 'working' ? 'Listening…' : 'Tap and speak'}</Button>}
          {state === 'recording' && <span className="flex items-center gap-2 text-sm text-rose-600"><span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose-600" />Recording… tap Stop when you finish</span>}
          {mode === 'server' && state === 'idle' && <span className="text-xs text-slate-500">Recognised on this portal's own server; the recording is not saved.</span>}
        </div>
      )}

      <div className="flex gap-2">
        <Textarea value={text} onChange={(e) => { setText(e.target.value); if (pending) setPending({ ...pending, mode: 'text', engine: 'typed' }) }}
          placeholder={mode === 'typing' ? placeholder : 'What you said appears here — you can fix it before sending.'}
          className="min-h-12 flex-1" rows={2} maxLength={1000} disabled={disabled} aria-label="Your answer"
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void submit() } }} />
        <Button onClick={() => void submit()} disabled={disabled || !text.trim() || state !== 'idle'} className="self-end"><Send className="h-4 w-4" />{submitLabel}</Button>
      </div>
      {error && <p className="mt-1 text-sm text-rose-600" role="alert">{error}</p>}

      <Modal open={consentOpen} onClose={() => setConsentOpen(false)} title="Use your browser's speech recognition?">
        <p className="text-sm">Your browser's built-in recogniser is free, but in Chrome, Edge and Safari it usually <strong>sends your voice to Google, Microsoft or Apple</strong> to turn it into text. This portal never sends your voice anywhere else.</p>
        <p className="mt-2 text-sm text-slate-500">You can switch back to typing at any time. This choice is saved on this device only.</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => { giveBrowserConsent(false); setConsentOpen(false) }}>No, keep it private</Button>
          <Button onClick={() => { giveBrowserConsent(true); setConsentOpen(false); setMode('browser'); saveInput('browser') }}>Yes, use it</Button>
        </div>
      </Modal>
    </div>
  )
}
