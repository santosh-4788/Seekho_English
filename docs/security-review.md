# Security self-review — OWASP ASVS 4.0, Level 1

Review of the whole portal (API, web app, deployment), done in Phase 8 on 6 December 2026.
It is a self-review by the developer, not an independent penetration test. Each row says how the
requirement is met, with the file or test that shows it.

**Result:** 3 problems found and fixed (see *Findings*). No open high or medium issues. Two items are
accepted, with reasons, and three need checking on the real server after deployment.

## Findings fixed in this review
| # | Finding | Risk | Fix | Proof |
|---|---|---|---|---|
| F1 | News feed fetching checked only typed IP addresses. A feed host name that resolves to a private address, an HTTP redirect, or an IPv6 / carrier-NAT address could reach the home network or the server itself (SSRF). Only admins can add feeds, which limited the risk. | Medium | `NewsService.CreatePublicOnlyHandler`: resolves DNS and connects only to public addresses, so every redirect is checked too; at most 3 redirects; 5 MB response cap. `IsPublicAddress` covers IPv4 private/loopback/link-local/CGNAT/reserved ranges, IPv6 loopback/link-local/unique-local, and IPv4-mapped IPv6. | `Phase6Tests.News_fetching_only_connects_to_public_addresses` (14 cases) |
| F2 | The .xlsx question importer limited the worksheet's size but not the shared-strings part, so a small "zip bomb" upload could inflate in memory. Admin-only. | Low | Every XML part is read through a counter that stops at 50 MB inflated. | Code: `QuestionImporter.Load` |
| F3 | The built web app had no Content-Security-Policy. GitHub Pages cannot send headers. | Low (React already escapes output) | A build plugin adds a meta CSP: `default-src 'self'; script-src 'self'; connect-src 'self' <API origin>; object-src 'none'; base-uri 'self'; form-action 'self'`… The inline theme script moved to `theme-init.js`. The bundle contains no `eval` or `new Function`. | `frontend/vite.config.ts`; `dist/index.html` after `npm run build` |

## V1 Architecture
| Req | Status | How |
|---|---|---|
| Trust boundaries are documented | ✅ | `docs/architecture.md` §1–3: the browser on GitHub Pages, the API on the home server, optional local speech/AI services on loopback or the LAN |
| Secrets are not in the code or the frontend | ✅ | JWT key from the environment; startup fails if the key is missing, too short, or the development key in Production (`Program.cs`). `.gitignore` covers `appsettings.Production.json`, `.env*`, databases and backups. The frontend has only the public API address. |

## V2 Authentication
| Req | Status | How |
|---|---|---|
| 2.1 Passwords at least 8 characters, no character-class rules beyond one digit, up to 128 allowed | ✅ | Identity options; `ChangePasswordRequest` |
| 2.1 First sign-in with an admin-issued password forces a change | ✅ | `MustChangePassword` + `AllowWhilePasswordChangeRequired` filter; tested |
| 2.2 Brute-force protection | ✅ | Lockout after 5 failures for 10 minutes; 20 sign-ins a minute per address (tested) |
| 2.2 No user enumeration | ✅ | Same message for wrong user or wrong password; forgot-password always says "request sent" (tested) |
| 2.4 Password storage | ✅ | ASP.NET Core Identity PBKDF2-HMAC-SHA512, 100 000 iterations, salt per user |
| 2.5 Recovery | ✅ | No email links (would need SMTP). The user asks; an admin sets a temporary password; other devices are signed out (tested) |
| 2.7/2.8 Out-of-band / MFA | n/a | Not needed at L1 for a 10-person family portal |

## V3 Session management
| Req | Status | How |
|---|---|---|
| Tokens not in URLs | ✅ | Bearer header only |
| Short sessions, rotated refresh | ✅ | 15-minute access JWT kept in memory; refresh token rotated on every use, and reuse ends the whole session family (tested) |
| Cookie flags | ✅ | Refresh cookie `HttpOnly; Secure; SameSite=None/Lax; Path=/api/auth` (checked with curl) |
| Sign-out ends the session on the server | ✅ | Tested; disabling an account cuts access on its next request (tested) |
| No long-lived tokens in localStorage | ✅ | localStorage holds only the theme, the last user id (to wipe another user's offline data), the speech-input choice and consent, and the read-aloud setting |

## V4 Access control
| Req | Status | How |
|---|---|---|
| Deny by default | ✅ | Fallback policy = signed-in user; anonymous endpoints are explicit (auth, health) |
| Per-user data | ✅ | Every service filters by the user id from the token; sync refuses rows owned by someone else (tested: users can't read or overwrite each other's rows, reviews, writing, sessions) |
| Admin functions protected | ✅ | `Authorize(Roles = Admin, SuperAdmin)` on admin controllers; an Admin cannot create a SuperAdmin (tested); learners get 403 (tested) |
| Parent access | ✅ | Parents see only linked children (tested) |
| Children | ✅ | No email; never on the leaderboard (`SetOptInAsync` refuses, 403); no browser (cloud) speech; child-suitable scenarios only |

## V5 Validation, sanitisation and encoding
| Req | Status | How |
|---|---|---|
| Input validation on the server | ✅ | DataAnnotations on every request DTO (lengths, ranges, regexes); `[ApiController]` 400s; sync payloads clamped and checked per type |
| Output encoding / XSS | ✅ | React escapes all text; no `dangerouslySetInnerHTML` anywhere (grep); API JSON has `nosniff` and a CSP of `default-src 'none'`; the site has a CSP (F3) |
| Links from outside | ✅ | RSS links stored only if http(s); shown with `rel="noopener noreferrer"` |
| SQL injection | ✅ | EF Core parameterised queries; raw SQL only for `PRAGMA` and `VACUUM INTO {0}` (parameterised) |
| XML (XXE) | ✅ | RSS, FreeDict TEI and xlsx parsed with `DtdProcessing.Prohibit`, no resolver (tested: TEI with a DTD is refused) |
| Deserialisation | ✅ | System.Text.Json into fixed records only; no polymorphic type names |
| LIKE wildcards | ✅ | Dictionary search escapes `%` and `_` (tested) |

## V7 Errors and logging
| Req | Status | How |
|---|---|---|
| No stack traces to clients | ✅ | `UseExceptionHandler` + ProblemDetails; detailed errors only in Development |
| Security events logged | ✅ | `AuditLogs`: sign-ins (success/failure), sign-out, token reuse, password change/reset, admin user changes, settings, content uploads, news feed changes; admin Activity log tab |
| No secrets in logs | ✅ | Passwords and tokens are never logged; audio and writing text are not logged |

## V8 Data protection
| Req | Status | How |
|---|---|---|
| Sensitive data is not cached by the browser or the service worker | ✅ | The service worker precaches the app shell only, never API responses; offline data is in IndexedDB and is wiped when a different user signs in on the device |
| Privacy | ✅ | Audio processed in memory and never stored; tutor and writing history are private and deletable; admin statistics show totals only; no analytics or trackers; `Referrer-Policy: no-referrer` |
| Database not exposed | ✅ | SQLite under `App_Data/`, never under a web root; the API is the only way in |

## V9 Communications
| Req | Status | How |
|---|---|---|
| TLS for all client traffic | ⚠ deploy | HSTS + HTTPS redirect in Production; TLS from Caddy or a tunnel (`backend-deployment.md` §4). **Check after deployment** (see below). |
| CORS | ✅ | Explicit origin list; wildcard refused at startup; credentials only for listed origins (checked with curl) |

## V10 Malicious code / V14 Configuration
| Req | Status | How |
|---|---|---|
| Dependencies without known vulnerabilities | ✅ / accepted | `dotnet list package --vulnerable --include-transitive`: none. `npm audit --omit=dev`: **0**. `npm audit` (all): 4 moderate findings in `glob` / `minimatch` used by `workbox-build`, only at build time on our own file patterns — accepted (A1) |
| Security headers | ✅ | API: CSP, `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, HSTS in Production |
| No debug features in Production | ✅ | Development admin seed, dev JWT key and detailed errors are Development-only |

## V12 Files and resources
| Req | Status | How |
|---|---|---|
| Upload size limits | ✅ | Avatar 1 MB, audio ≈1.9 MB (60 s of 16 kHz mono WAV), content pack 2 MB, CSV 5 MB, xlsx 5 MB / 5 000 rows, FreeDict 25 MB (`RequestSizeLimit` on each endpoint) |
| File type by content | ✅ | Avatars by magic bytes (PNG/JPEG/WebP, tested); audio must be a valid 16-bit PCM WAV header (tested) |
| Not stored in a web root, names not user-controlled | ✅ | Avatars saved as `<userId>.<ext>` under `App_Data/avatars`, served by an authorised endpoint |
| SSRF | ✅ | F1 |
| Zip bombs | ✅ | F2 |

## V13 API
| Req | Status | How |
|---|---|---|
| CSRF | ✅ | Data APIs use Bearer tokens (not cookies); cookie endpoints (refresh, sign-out, sign-in, register, change password) require a custom header, which forces a CORS preflight, plus the origin allow-list |
| Rate limits | ✅ | 600/min per user overall, 30/min per user on speech/AI/grammar/translation/writing, 20/min per address on auth. Load test: under a 3 600 requests/s flood each user was held to its limit and served requests stayed at 2 ms median (`testing-plan.md` §5) |

## Accepted items
| # | Item | Why it is accepted |
|---|---|---|
| A1 | 4 moderate `npm audit` findings in build-time tooling (`vite-plugin-pwa` → `workbox-build` → `glob`/`minimatch`) | They run only during `npm run build`, on the project's own file patterns, and are not in the shipped app (`npm audit --omit=dev` = 0). The suggested "fix" downgrades `vite-plugin-pwa` to an older major version. Re-check on each release. |
| A2 | Meta CSP cannot set `frame-ancestors` | GitHub Pages does not allow response headers. The API refuses framing itself. For a custom domain behind your own proxy, add the header there. |

## Check after deployment (cannot be done from the development machine)
1. `https://<api>/health` works over HTTPS and `http://` redirects; SSL Labs grade A or better.
2. `curl -I https://<api>/health` shows `Strict-Transport-Security`.
3. Run `curl -X OPTIONS -H "Origin: https://evil.example" https://<api>/api/auth/login -i`: there must be no `Access-Control-Allow-Origin` header.

## Repeating this review
Before each release: `dotnet test`, `npm test`, `npm audit --omit=dev`, `dotnet list package --vulnerable --include-transitive`,
and `grep -rn "dangerouslySetInnerHTML\|eval(" frontend/src`, then the *Check after deployment* list.
