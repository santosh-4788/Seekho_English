# Free dependency register

Policy: every core feature works without any paid API, subscription or mandatory third-party service.
Nothing below costs money. Items marked *(later phase)* are planned, not installed yet.

## In use now

### Frontend (runs in the browser; served from GitHub Pages)
| Package | License | Purpose | Internet needed | Notes / limits |
|---|---|---|---|---|
| React 19, react-dom | MIT | UI | — | |
| react-router-dom 7 | MIT | Client routing (BrowserRouter + 404.html fallback) | — | |
| Vite 8 | MIT | Build/dev server | build only | |
| TypeScript 7 | Apache-2.0 | Types | build only | |
| Tailwind CSS 4 (+ @tailwindcss/vite) | MIT | Styling, light/dark | build only | |
| framer-motion | MIT | Animations (respects reduced-motion) | — | |
| lucide-react | ISC | Icons | — | |
| recharts | MIT | Dashboard chart | — | Largest bundle item; loaded only with the dashboard chunk (~120 KB gzip), not on the sign-in page |
| idb | ISC | IndexedDB wrapper for offline data & outbox | — | |
| vite-plugin-pwa (Workbox) | MIT | Service worker, installable PWA, app-shell precache | — | API calls are never cached by the SW |
| vitest, fake-indexeddb, @types/* | MIT / Apache-2.0 | Tests | — | dev only |
| Browser `speechSynthesis` | built-in | "Listen" button for saved words | depends on OS voice | Voice quality and Hindi/Indian-English voices vary by OS/browser; button hidden when unsupported |

### Backend (your server)
| Package | License | Purpose | Hardware | Notes |
|---|---|---|---|---|
| .NET 9 / ASP.NET Core | MIT | Web API runtime | any 64-bit PC/server, ~150 MB RAM | |
| ASP.NET Core Identity | MIT | Password hashing, lockout, roles | | |
| Entity Framework Core 9 + Microsoft.Data.Sqlite | MIT | ORM, migrations | | |
| SQLite (via SQLitePCLRaw) | Public domain / Apache-2.0 | Database (single file, WAL) | | ~10 concurrent users comfortably |
| System.IdentityModel.Tokens.Jwt, JwtBearer | MIT | Access tokens | | |
| Microsoft.Extensions.Hosting.WindowsServices / Systemd | MIT | Run as a service, auto-restart | | |
| xUnit, Microsoft.AspNetCore.Mvc.Testing, coverlet | Apache-2.0 / MIT | Tests | | dev only |

### Content data
| Data | License | Purpose | Notes |
|---|---|---|---|
| Seekho English curriculum, grammar, curated dictionary (`learning-content/`) | Original to this portal | Lessons, Grammar Academy, 280 dictionary entries | No copied text |
| FreeDict English–Hindi 1.6 (optional, not in the repo) | GPL-2.0-or-later | ≈25 600 extra headwords with Hindi meanings | Downloaded by `database/scripts/get-freedict.*` (checksum-verified); quality rated "low" by FreeDict, shown as "basic" entries after curated ones; attribution on the Sources page |

### Hosting & HTTPS (pick one per deployment; all free)
| Tool | License / cost | Purpose | Notes |
|---|---|---|---|
| GitHub Pages + GitHub Actions | Free for public repos (Actions minutes free on public repos) | Frontend hosting/CI | **Private repo Pages needs a paid GitHub plan** — keep the repo public (it contains no secrets) |
| Caddy | Apache-2.0 | HTTPS reverse proxy with automatic Let's Encrypt certificates | needs a domain + ports 80/443 open |
| Let's Encrypt | Free | TLS certificates | |
| IIS + win-acme | Windows feature / Apache-2.0 | Alternative on Windows Server | |
| cloudflared (Cloudflare Tunnel) | Apache-2.0 client; free Cloudflare plan | HTTPS without opening router ports | Optional third-party free tier; requires a domain on Cloudflare |
| Tailscale Funnel | Free personal plan | Alternative tunnel | Optional third-party free tier |
| A domain name | ~₹800–1000/year | Needed for a stable HTTPS URL + Safari-friendly cookies | The only possible cost; a free `*.ts.net` / `trycloudflare.com` hostname works for testing but is not stable |

### Speech & AI (Phase 4 — all optional, self-hosted; see deployment/documentation/speech-services.md)
| Tool | Licence | Purpose | Hardware / internet | Limitations |
|---|---|---|---|---|
| Ollama + a local model (e.g. qwen2.5:7b-instruct, Apache-2.0) | MIT; model licences vary | AI tutor, role-play, evaluation | 8 GB+ RAM (16 GB comfortable), GPU optional; offline after download | Slow on CPU; small models' Hindi can be imperfect; fallback = basic tutor |
| LanguageTool server | LGPL-2.1 | Grammar & style checking | Java 17+, 1–2 GB RAM; offline | Rule-based; fallback = built-in rules |
| Vosk + vosk-server, `vosk-model-small-en-in-0.4` | Apache-2.0 | Speech recognition on the server | ~300 MB RAM; offline | Accuracy below cloud services; fallback = typing / opt-in browser recogniser |
| Piper (piper1-gpl) + a voice | GPL-3.0; voice licences vary | Natural voices | CPU; offline | Fallback = device voice |
| Browser Web Speech API (recognition) | built-in | Optional speech input for adults who opt in | Internet; on Chrome/Edge/Safari audio may go to Google/Microsoft/Apple | Off by default; never for children |
| Browser `speechSynthesis` | built-in | Default voices | Usually on-device | Quality varies by OS |

## Planned (later phases) — verify before adding
| Tool | License | Purpose | Hardware / internet | Limitations |
|---|---|---|---|---|
| Wiktionary data (e.g. Kaikki.org extracts) | CC BY-SA 4.0 + GFDL | Definitions, forms, pronunciations | — | Attribution + share-alike apply to the data we redistribute |
| ASP.NET Core SignalR | MIT | Optional multiplayer games | — | |
| Public RSS feeds | per publisher terms | News module | internet | Headlines, summaries and links only — no full-article copies |
