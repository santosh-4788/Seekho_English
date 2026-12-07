// Builds frontend/public/news.json from the enabled feeds in news/feeds.json (run by the Pages workflow every 3 hours).
// Only headline, a short excerpt (<= 400 chars), date and link are kept — never the article. Items older than 30 days are
// dropped. No dependencies: Node 22's fetch and a small RSS/Atom reader. A failing feed never fails the build.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const cfg = JSON.parse(readFileSync(process.env.NEWS_FEEDS ?? join(root, 'news/feeds.json'), 'utf8'))
const out = join(root, 'frontend/public/news.json')
const CATEGORIES = new Set(['india', 'world', 'business', 'stock-market', 'technology', 'science', 'sports', 'education', 'environment', 'general-knowledge'])
const MAX_AGE = 30 * 86400000

const decode = (s) => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ').trim()
const tag = (xml, names) => {
  for (const n of names) {
    const m = new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, 'i').exec(xml)
    if (m) return m[1]
  }
  return null
}
const linkOf = (xml) => {
  const href = /<link[^>]*\bhref="([^"]+)"/i.exec(xml)
  return (href ? href[1] : decode(tag(xml, ['link']) ?? '')).trim()
}
const cut = (s, n) => {
  if (s.length <= n) return s
  const c = s.slice(0, n)
  return c.slice(0, Math.max(c.lastIndexOf(' '), n - 40)).trim() + '…'
}
// Stable positive 31-bit id from the link, so article URLs survive refreshes.
const idOf = (s) => { let h = 2166136261; for (const ch of s) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) } return (h >>> 1) || 1 }

async function readFeed(f) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 20000)
  try {
    const res = await fetch(f.url, { signal: ctrl.signal, headers: { 'User-Agent': 'SeekhoEnglish-NewsReader/1.0 (+GitHub Pages; headlines only)' } })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const xml = (await res.text()).slice(0, 5_000_000)
    if (/<!DOCTYPE/i.test(xml)) throw new Error('feeds with a DOCTYPE are refused')
    const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) ?? []
    const items = []
    for (const b of blocks) {
      const title = decode(tag(b, ['title']) ?? '')
      const link = linkOf(b)
      if (!title || !/^https?:\/\//i.test(link)) continue
      const when = Date.parse(decode(tag(b, ['pubDate', 'published', 'updated', 'dc:date']) ?? ''))
      const publishedAt = Number.isFinite(when) ? new Date(Math.min(when, Date.now())).toISOString() : new Date().toISOString()
      if (Date.now() - Date.parse(publishedAt) > MAX_AGE) continue
      const snippet = decode(tag(b, ['description', 'summary', 'content']) ?? '')
      items.push({ id: idOf(link), category: f.category, source: f.source, title: cut(title, 300), link: link.slice(0, 1000), snippet: snippet ? cut(snippet, 400) : null, publishedAt })
    }
    return { items, error: null }
  } catch (e) {
    return { items: [], error: String(e.message ?? e) }
  } finally { clearTimeout(timer) }
}

const enabled = (cfg.feeds ?? []).filter((f) => f.enabled && /^https:\/\//i.test(f.url) && CATEGORIES.has(f.category))
const seen = new Set()
const items = []
const feeds = []
for (const f of enabled) {
  const r = await readFeed(f)
  feeds.push({ source: f.source, category: f.category, url: f.url, items: r.items.length, error: r.error })
  for (const it of r.items) if (!seen.has(it.link)) { seen.add(it.link); items.push(it) }
  console.log(`${f.source}: ${r.error ? 'ERROR ' + r.error : r.items.length + ' items'}`)
}
items.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, JSON.stringify({ generatedAt: new Date().toISOString(), feeds, items: items.slice(0, 300) }))
console.log(`news.json: ${items.length} items from ${enabled.length} enabled feed(s)`)
