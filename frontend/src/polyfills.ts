/**
 * Small fill-ins for older phones (iPhones on iOS 14–15.3, old Android WebViews). Imported first in main.tsx.
 * The build target makes the syntax safe; these cover the few newer built-in functions the app uses.
 */
if (!Array.prototype.at) {
  Object.defineProperty(Array.prototype, 'at', {
    configurable: true, writable: true,
    value: function at<T>(this: T[], i: number) { const n = Math.trunc(i) || 0; return this[n < 0 ? this.length + n : n] },
  })
}
if (!String.prototype.at) {
  Object.defineProperty(String.prototype, 'at', {
    configurable: true, writable: true,
    value: function at(this: string, i: number) { const n = Math.trunc(i) || 0; return this.charAt(n < 0 ? this.length + n : n) || undefined },
  })
}
if (typeof crypto !== 'undefined' && typeof crypto.randomUUID !== 'function' && typeof crypto.getRandomValues === 'function') {
  Object.defineProperty(crypto, 'randomUUID', {
    configurable: true, writable: true,
    value: () => {
      const b = crypto.getRandomValues(new Uint8Array(16))
      b[6] = (b[6] & 0x0f) | 0x40
      b[8] = (b[8] & 0x3f) | 0x80
      const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
      return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
    },
  })
}
export {}
