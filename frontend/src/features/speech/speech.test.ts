import { beforeEach, describe, expect, it } from 'vitest'

// Minimal localStorage for the node test environment.
const store = new Map<string, string>()
;(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) }, removeItem: (k: string) => { store.delete(k) },
  clear: () => store.clear(), key: () => null, length: 0,
} as Storage

const { availableInputs, chooseInput, downsample, encodeWav, giveBrowserConsent, saveInput } = await import('./speech')
const caps = (o: Partial<{ serverRecognition: boolean; browserRecognitionAllowed: boolean }>) =>
  ({ aiTutor: false, aiModel: null, grammarChecker: 'basic', serverRecognition: false, serverVoice: false, browserRecognitionAllowed: false, ...o }) as const

describe('WAV recording format (what the server accepts)', () => {
  it('writes a 16 kHz, 16-bit mono PCM header', async () => {
    const wav = encodeWav(new Float32Array([0, 0.5, -0.5, 1]), 16000)
    const v = new DataView(await wav.arrayBuffer())
    const text = (o: number) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3))
    expect(text(0)).toBe('RIFF'); expect(text(8)).toBe('WAVE'); expect(text(36)).toBe('data')
    expect(v.getUint16(20, true)).toBe(1)        // PCM
    expect(v.getUint16(22, true)).toBe(1)        // mono
    expect(v.getUint32(24, true)).toBe(16000)    // sample rate
    expect(v.getUint16(34, true)).toBe(16)       // bits
    expect(v.getUint32(40, true)).toBe(8)        // 4 samples × 2 bytes
    expect(v.getInt16(44 + 6, true)).toBe(32767) // clipped full scale
  })
  it('downsamples 48 kHz to 16 kHz', () => {
    expect(downsample(new Float32Array(48000), 48000, 16000).length).toBe(16000)
    const same = new Float32Array(10)
    expect(downsample(same, 16000, 16000)).toBe(same)
  })
})

describe('speech input choice (privacy)', () => {
  beforeEach(() => store.clear())
  it('offers typing when nothing is installed', () => {
    expect(availableInputs(caps({}))).toEqual(['typing'])
  })
  it('never offers the browser recogniser without consent, or when the server forbids it (child accounts)', () => {
    expect(availableInputs(caps({ browserRecognitionAllowed: true }))).not.toContain('browser')
    giveBrowserConsent(true)
    expect(availableInputs(caps({ browserRecognitionAllowed: false }))).not.toContain('browser')
  })
  it('keeps the saved choice only while it is still available', () => {
    saveInput('server')
    expect(chooseInput(caps({}))).toBe('typing')
  })
})
