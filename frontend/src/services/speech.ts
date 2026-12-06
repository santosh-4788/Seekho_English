/** Uses the browser's built-in speech engine (free, on-device on most systems). Voice quality varies by OS. */
export const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window

export function speak(text: string, rate = 0.9) {
  if (!canSpeak) return
  window.speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'en-IN'
  u.rate = rate
  window.speechSynthesis.speak(u)
}

export function stopSpeaking() {
  if (canSpeak) window.speechSynthesis.cancel()
}
