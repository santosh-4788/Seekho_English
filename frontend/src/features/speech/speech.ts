import { useEffect, useState } from 'react'
import { api } from '../../services/api'
import { canSpeak } from '../../services/speech'
import type { SpeechCapabilities, Transcription } from '../../services/types'

/*
 * Speech input and output, private by default:
 *  - "server": the recording is sent to THIS portal's own server (Vosk) and transcribed there; audio is not stored.
 *  - "browser": the browser's speech recogniser. On Chrome/Edge/Safari this may send audio to Google/Microsoft/Apple,
 *    so it is OFF unless the learner turns it on (and never offered to child accounts).
 *  - "typing": always available.
 * Voices: Piper on the server when installed, otherwise the browser's own speech synthesis.
 */

export type InputMode = 'server' | 'browser' | 'typing'
const PREF = 'seekho-speech-input'
const CONSENT = 'seekho-browser-stt-consent'

let capsPromise: Promise<SpeechCapabilities> | null = null
export function loadCapabilities(force = false) {
  if (!capsPromise || force) capsPromise = api<SpeechCapabilities>('/api/speech/capabilities').catch((e) => { capsPromise = null; throw e })
  return capsPromise
}

export function useSpeechCapabilities() {
  const [caps, setCaps] = useState<SpeechCapabilities | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { loadCapabilities().then(setCaps).catch((e) => setError((e as Error).message)) }, [])
  return { caps, error }
}

type SpeechRecognitionCtor = new () => {
  lang: string; interimResults: boolean; maxAlternatives: number; continuous: boolean
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null; start(): void; stop(): void
}
const BrowserRecognition: SpeechRecognitionCtor | undefined = typeof window === 'undefined' ? undefined
  : ((window as unknown as { SpeechRecognition?: SpeechRecognitionCtor; webkitSpeechRecognition?: SpeechRecognitionCtor }).SpeechRecognition
    ?? (window as unknown as { webkitSpeechRecognition?: SpeechRecognitionCtor }).webkitSpeechRecognition)

export const browserRecognitionSupported = !!BrowserRecognition
export const microphoneSupported = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia

export const browserConsentGiven = () => localStorage.getItem(CONSENT) === 'yes'
export const giveBrowserConsent = (yes: boolean) => localStorage.setItem(CONSENT, yes ? 'yes' : 'no')

/** The best available input mode, honouring the learner's saved choice. */
export function chooseInput(caps: SpeechCapabilities | null): InputMode {
  const saved = localStorage.getItem(PREF) as InputMode | null
  const allowed = availableInputs(caps)
  if (saved && allowed.includes(saved)) return saved
  return allowed[0]
}
export function availableInputs(caps: SpeechCapabilities | null): InputMode[] {
  const list: InputMode[] = []
  if (caps?.serverRecognition && microphoneSupported) list.push('server')
  if (caps?.browserRecognitionAllowed && browserRecognitionSupported && browserConsentGiven()) list.push('browser')
  list.push('typing')
  return list
}
export const saveInput = (m: InputMode) => localStorage.setItem(PREF, m)

// ------------------------------------------------------------------ 16 kHz mono WAV recorder (for Vosk)

export interface Recording { stop: () => Promise<{ wav: Blob; durationMs: number }>; cancel: () => void }

/** Records the microphone as 16 kHz, 16-bit mono PCM WAV entirely in the browser. */
export async function startWavRecording(maxSeconds = 55): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } })
  const ctx = new AudioContext()
  const source = ctx.createMediaStreamSource(stream)
  const processor = ctx.createScriptProcessor(4096, 1, 1)
  const chunks: Float32Array[] = []
  const started = performance.now()
  processor.onaudioprocess = (e) => {
    if ((performance.now() - started) / 1000 < maxSeconds) chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)))
  }
  source.connect(processor)
  processor.connect(ctx.destination)
  const cleanup = () => { processor.disconnect(); source.disconnect(); stream.getTracks().forEach((t) => t.stop()); void ctx.close() }
  return {
    cancel: cleanup,
    stop: async () => {
      const rate = ctx.sampleRate
      cleanup()
      const durationMs = Math.round(performance.now() - started)
      return { wav: encodeWav(downsample(concat(chunks), rate, 16000), 16000), durationMs }
    },
  }
}

function concat(chunks: Float32Array[]) {
  const out = new Float32Array(chunks.reduce((n, c) => n + c.length, 0))
  let o = 0
  for (const c of chunks) { out.set(c, o); o += c.length }
  return out
}

/** Averaging downsampler (enough for speech recognition). */
export function downsample(input: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return input
  const ratio = from / to
  const out = new Float32Array(Math.floor(input.length / ratio))
  for (let i = 0; i < out.length; i++) {
    const start = Math.floor(i * ratio), end = Math.min(input.length, Math.floor((i + 1) * ratio))
    let sum = 0
    for (let j = start; j < end; j++) sum += input[j]
    out[i] = sum / Math.max(1, end - start)
  }
  return out
}

export function encodeWav(samples: Float32Array, rate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2)
  const v = new DataView(buffer)
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)) }
  str(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); str(8, 'WAVE')
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true)
  str(36, 'data'); v.setUint32(40, samples.length * 2, true)
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]))
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true)
  }
  return new Blob([buffer], { type: 'audio/wav' })
}

export async function transcribe(wav: Blob): Promise<Transcription> {
  const form = new FormData()
  form.append('audio', wav, 'speech.wav')
  return api<Transcription>('/api/speech/transcribe', { form })
}

/** Browser recogniser (opt-in only). Resolves with the best transcript. */
export function recogniseInBrowser(): { promise: Promise<string>; stop: () => void } {
  if (!BrowserRecognition) return { promise: Promise.reject(new Error('Not supported in this browser')), stop: () => {} }
  const r = new BrowserRecognition()
  r.lang = 'en-IN'; r.interimResults = false; r.maxAlternatives = 1; r.continuous = false
  let text = ''
  const promise = new Promise<string>((resolve, reject) => {
    r.onresult = (e) => { text = Array.from(e.results).map((x) => x[0].transcript).join(' ') }
    r.onerror = (e) => reject(new Error(e.error === 'not-allowed' ? 'Microphone permission was refused.' : `Speech recognition error: ${e.error}`))
    r.onend = () => resolve(text)
  })
  r.start()
  return { promise, stop: () => r.stop() }
}

// ------------------------------------------------------------------ voices

let current: HTMLAudioElement | null = null
const audioCache = new Map<string, string>()

/** Speaks text with the server voice when available (cached), otherwise the browser voice. */
export async function say(text: string, opts: { slow?: boolean; voiceIndex?: number; serverVoice?: boolean } = {}) {
  stopSaying()
  if (opts.serverVoice) {
    try {
      let url = audioCache.get(text)
      if (!url) {
        const res = await api<Blob>('/api/speech/tts', { body: { text }, blob: true })
        url = URL.createObjectURL(res)
        audioCache.set(text, url)
      }
      current = new Audio(url)
      current.playbackRate = opts.slow ? 0.75 : 1
      await new Promise<void>((resolve) => { current!.onended = () => resolve(); current!.onerror = () => resolve(); void current!.play() })
      return
    } catch { /* fall back to the browser voice */ }
  }
  if (!canSpeak) return
  await new Promise<void>((resolve) => {
    const u = new SpeechSynthesisUtterance(text)
    u.lang = 'en-IN'
    u.rate = opts.slow ? 0.65 : 0.92
    const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.startsWith('en'))
    if (voices.length && opts.voiceIndex !== undefined) u.voice = voices[opts.voiceIndex % voices.length]
    u.onend = () => resolve(); u.onerror = () => resolve()
    window.speechSynthesis.speak(u)
  })
}

/** Speaks Hindi text with a Hindi browser voice when the device has one (most phones and Windows do). */
export async function sayHindi(text: string) {
  stopSaying()
  if (!canSpeak) return
  await new Promise<void>((resolve) => {
    const u = new SpeechSynthesisUtterance(text)
    u.lang = 'hi-IN'
    u.rate = 0.85
    const hi = window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith('hi'))
    if (hi) u.voice = hi
    u.onend = () => resolve(); u.onerror = () => resolve()
    window.speechSynthesis.speak(u)
  })
}

export function stopSaying() {
  if (current) { current.pause(); current = null }
  if (canSpeak) window.speechSynthesis.cancel()
}
