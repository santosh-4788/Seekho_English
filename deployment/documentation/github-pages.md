# Frontend on GitHub Pages

## One-time setup
1. Push this repository to GitHub (public — it contains no secrets; private-repo Pages requires a paid plan).
2. **Settings → Pages → Build and deployment → Source: GitHub Actions.**
3. **Settings → Secrets and variables → Actions → Variables** (these are public values, not secrets):
   | Variable | Value |
   |---|---|
   | `VITE_API_BASE_URL_PRODUCTION` | `https://api.example.com` |
   | `VITE_API_BASE_URL_STAGING` | optional second API |
   | `PAGES_BASE_PATH` | leave unset for `https://<user>.github.io/<repo>/`; set `/` when using a custom domain |
4. Push to `main` (or run *Frontend → GitHub Pages* manually). The workflow runs unit tests, type-checks,
   builds with the right base path and deploys `frontend/dist`.
5. Add the site origin (e.g. `https://<user>.github.io`) to the API's `Cors__AllowedOrigins__0` and restart the API.

## Environments
| Environment | How |
|---|---|
| Development | `cd frontend && cp .env.example .env.local && npm run dev` → http://localhost:5173 (API on http://localhost:5080) |
| Staging | *Actions → Frontend → GitHub Pages → Run workflow → environment: staging* (builds against `VITE_API_BASE_URL_STAGING`) |
| Production | push to `main` |

## Deep links
GitHub Pages has no rewrites, so the build copies `index.html` to `404.html`; any URL under the site loads the
app, which then routes on the client. The installed PWA's service worker also serves the shell for navigations.

## Custom domain (recommended for iPhone/Safari)
Safari blocks the refresh cookie when the site (`github.io`) and API are on different sites. Use one domain:
1. DNS: `learn.example.com` CNAME → `<user>.github.io`; `api.example.com` → your server/tunnel.
2. Repo **Settings → Pages → Custom domain** `learn.example.com`, tick *Enforce HTTPS*.
3. Set repo variable `PAGES_BASE_PATH=/` and re-run the workflow.
4. API: `Cors__AllowedOrigins__0=https://learn.example.com`, `RefreshCookie__SameSite=Lax`.

## Redeploying
Any push to `main` that touches `frontend/` redeploys. To change the API URL, edit the variable and re-run
the workflow — no code change needed. Users get the new version automatically (service worker auto-update on next load).
