/** Shapes drawn as SVG for the Kids Zone "Shapes" theme (2D and simple 3D). */
const COLOURS: Record<string, string> = {
  circle: '#ef4444', square: '#22c55e', triangle: '#f97316', rectangle: '#3b82f6', oval: '#eab308', star: '#facc15', heart: '#ec4899',
  diamond: '#06b6d4', pentagon: '#8b5cf6', hexagon: '#f59e0b', octagon: '#dc2626', semicircle: '#14b8a6', crescent: '#fbbf24',
  trapezium: '#6366f1', cross: '#10b981', arrow: '#0ea5e9', cube: '#f97316', sphere: '#3b82f6', cylinder: '#22c55e', cone: '#a855f7',
}
const poly = (n: number, r = 44, rot = -Math.PI / 2) =>
  Array.from({ length: n }, (_, i) => { const a = rot + (i * 2 * Math.PI) / n; return `${50 + r * Math.cos(a)},${50 + r * Math.sin(a)}` }).join(' ')
const star = Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 19 : 46; const a = -Math.PI / 2 + (i * Math.PI) / 5; return `${50 + r * Math.cos(a)},${53 + r * Math.sin(a)}` }).join(' ')

export function ShapeIcon({ shape, className }: { shape: string; className?: string }) {
  const fill = COLOURS[shape] ?? '#64748b'
  const s = { fill, stroke: '#1f2937', strokeWidth: 3, strokeLinejoin: 'round' as const }
  const body = (() => {
    switch (shape) {
      case 'circle': return <circle cx="50" cy="50" r="42" {...s} />
      case 'square': return <rect x="12" y="12" width="76" height="76" {...s} />
      case 'triangle': return <polygon points="50,8 94,90 6,90" {...s} />
      case 'rectangle': return <rect x="5" y="26" width="90" height="48" {...s} />
      case 'oval': return <ellipse cx="50" cy="50" rx="44" ry="30" {...s} />
      case 'star': return <polygon points={star} {...s} />
      case 'heart': return <path d="M50 88 C 12 62, 4 32, 24 18 C 38 9, 48 20, 50 30 C 52 20, 62 9, 76 18 C 96 32, 88 62, 50 88 Z" {...s} />
      case 'diamond': return <polygon points="50,4 90,50 50,96 10,50" {...s} />
      case 'pentagon': return <polygon points={poly(5)} {...s} />
      case 'hexagon': return <polygon points={poly(6, 44, 0)} {...s} />
      case 'octagon': return <polygon points={poly(8, 44, Math.PI / 8)} {...s} />
      case 'semicircle': return <path d="M6 72 A44 44 0 0 1 94 72 Z" {...s} />
      case 'crescent': return <path d="M60 8 A42 42 0 1 0 60 92 A34 34 0 1 1 60 8 Z" {...s} />
      case 'trapezium': return <polygon points="28,22 72,22 94,80 6,80" {...s} />
      case 'cross': return <polygon points="38,8 62,8 62,38 92,38 92,62 62,62 62,92 38,92 38,62 8,62 8,38 38,38" {...s} />
      case 'arrow': return <polygon points="6,38 56,38 56,16 94,50 56,84 56,62 6,62" {...s} />
      case 'cube': return <g {...s}><polygon points="20,32 52,18 84,32 52,46" fill="#fdba74" /><polygon points="20,32 52,46 52,88 20,74" /><polygon points="84,32 52,46 52,88 84,74" fill="#ea580c" /></g>
      case 'sphere': return <><defs><radialGradient id="sph" cx="35%" cy="32%"><stop offset="0" stopColor="#bfdbfe" /><stop offset="1" stopColor={fill} /></radialGradient></defs><circle cx="50" cy="50" r="42" {...s} fill="url(#sph)" /></>
      case 'cylinder': return <g {...s}><path d="M18 22 L18 78 A32 12 0 0 0 82 78 L82 22" /><ellipse cx="50" cy="22" rx="32" ry="12" fill="#86efac" /></g>
      case 'cone': return <g {...s}><path d="M50 8 L84 78 A34 12 0 0 1 16 78 Z" /><ellipse cx="50" cy="78" rx="34" ry="12" fill="#d8b4fe" /></g>
      default: return <circle cx="50" cy="50" r="42" {...s} />
    }
  })()
  return <svg viewBox="0 0 100 100" className={className ?? 'inline-block h-[1em] w-[1em] align-middle'} aria-hidden>{body}</svg>
}
