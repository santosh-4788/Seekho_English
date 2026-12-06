# Backend deployment

The API must run on a machine that is **always on** and reachable over **HTTPS** from every network your
learners use (home Wi-Fi, mobile data, school, office). GitHub Pages only serves the frontend.

> A computer on your home network is **not** reachable from the internet by default. Choose one of the
> connectivity options in §4 and test from mobile data, not from the same Wi-Fi.

## 1. Build the API
On any machine with the .NET 9 SDK (or download the `api-publish` artifact from the *Backend CI* workflow):
```bash
cd backend
dotnet publish EnglishLearning.API -c Release -o ../publish/api
```
Copy `publish/api` to the server (e.g. `C:\apps\english-learning\api` or `/opt/english-learning/api`).
The server needs only the **ASP.NET Core 9 Runtime** (free).

## 2. Configuration (environment variables — never commit them)
| Variable | Example | Required |
|---|---|---|
| `ASPNETCORE_ENVIRONMENT` | `Production` | yes |
| `ASPNETCORE_URLS` | `http://127.0.0.1:5080` (behind a proxy/tunnel) | yes |
| `Jwt__SigningKey` | 48+ random characters (`openssl rand -base64 48`) | yes — start-up fails without it |
| `Cors__AllowedOrigins__0` | `https://<user>.github.io` (origin only, no path) | yes |
| `Cors__AllowedOrigins__1` | `https://learn.example.com` (if using a custom domain) | optional |
| `RefreshCookie__SameSite` | `None` (github.io + other API domain) or `Lax` (same registrable domain) | optional |
| `ConnectionStrings__Default` | `Data Source=App_Data/englishlearning.db` | optional |
| `Bootstrap__SuperAdminUserName` / `Bootstrap__SuperAdminPassword` | first Super Admin; **remove after first start** | first start only |
| `ForwardedHeaders__KnownProxies__0` | proxy IP if the proxy is on another machine | optional |
| `News__AutoRefresh` / `News__RefreshHours` | `true` / `3` — background RSS refresh (needs outgoing internet; feeds are fetched only from public addresses) | optional |
| `Speech__Ollama__BaseUrl` etc. | optional local AI / grammar / voice services — see `speech-services.md` | optional |

The database and avatars live in `App_Data/` next to the app. **Never** place it under a web root or share it.

## 3a. Windows (server or always-on PC)
1. Install the *ASP.NET Core 9 Hosting Bundle*.
2. Run PowerShell as Administrator:
   ```powershell
   .\deployment\backend\install-windows-service.ps1 -AppDir C:\apps\english-learning\api `
       -AllowedOrigin https://<user>.github.io -BootstrapAdminUser admin -BootstrapAdminPassword 'TempPass123'
   ```
   This registers service `EnglishLearningApi` (automatic start, restart on failure, runs as LocalService),
   generates a signing key, stores settings as service environment variables and checks `/health`.
3. Sign in once as `admin`, change the password, then re-run the script **without** the bootstrap parameters.
4. Power settings: disable sleep/hibernation on an always-on PC.

## 3b. Linux (Ubuntu/Debian)
```bash
sudo apt install -y aspnetcore-runtime-9.0
sudo useradd --system --home /opt/english-learning english-learning
sudo mkdir -p /opt/english-learning/api/App_Data /var/backups/english-learning /etc/english-learning
sudo cp -r publish/api/* /opt/english-learning/api/
sudo chown -R english-learning: /opt/english-learning /var/backups/english-learning
sudo tee /etc/english-learning/api.env >/dev/null <<'EOF'
ASPNETCORE_ENVIRONMENT=Production
ASPNETCORE_URLS=http://127.0.0.1:5080
Jwt__SigningKey=REPLACE_WITH_openssl_rand_base64_48
Cors__AllowedOrigins__0=https://<user>.github.io
Bootstrap__SuperAdminUserName=admin
Bootstrap__SuperAdminPassword=TempPass123
EOF
sudo chmod 600 /etc/english-learning/api.env
sudo cp deployment/backend/english-learning-api.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now english-learning-api
curl http://127.0.0.1:5080/health
```
Afterwards delete the two `Bootstrap__` lines and `sudo systemctl restart english-learning-api`.

## 4. HTTPS & public connectivity — choose one
| Option | When | Steps |
|---|---|---|
| **A. Server with public IP / port forwarding + Caddy** | VPS, office server, or home router where you can forward ports | Point `api.example.com` (A/AAAA record) at the public IP. Forward TCP 80 and 443 to the machine. Install Caddy, use `deployment/backend/Caddyfile.example`. Certificates are automatic and free. |
| **B. IIS reverse proxy (Windows Server)** | Existing IIS | Install URL Rewrite + ARR, reverse proxy to `http://127.0.0.1:5080`, certificate via win-acme (free). |
| **C. Cloudflare Tunnel** | Home/office PC behind NAT or CGNAT, no port forwarding possible | Domain on Cloudflare (free plan). `cloudflared tunnel login` → `cloudflared tunnel create english-api` → route `api.example.com` → `http://127.0.0.1:5080` → `cloudflared service install`. No inbound ports needed. |
| **D. Tailscale Funnel** | Quick setup without a domain | `tailscale funnel 5080` gives `https://<machine>.<tailnet>.ts.net`. Free personal plan. |

Firewall: with A/B open only 80/443 inbound; with C/D open **nothing** inbound. Port 5080 must stay bound to
`127.0.0.1` so the API is never exposed without TLS. Never expose `App_Data` or the `.db` file.

After choosing, set the frontend variable `VITE_API_BASE_URL_PRODUCTION` to the HTTPS URL and re-run the
Pages workflow.

### Quickest free way to go live from a home PC: `deployment/backend/start-live.ps1`
Install `cloudflared` once (`winget install --id Cloudflare.cloudflared -e`, or put `cloudflared.exe` in a `tools`
folder next to the project), then run:

```
powershell -ExecutionPolicy Bypass -File deployment\backend\start-live.ps1
```

It starts the API in Production mode (secret key created in `App_Data/jwt.key`, listening on this PC only, CORS for
your GitHub Pages origin), opens a free Cloudflare quick tunnel and writes its `https://….trycloudflare.com` address
to `frontend/public/api-url.json`, then commits and pushes that file. GitHub Pages re-publishes in about 2 minutes, and
the site reads the new address when it starts — no rebuild settings to change. The address changes each time the
tunnel starts; the script handles that. Keep the window open: closing it stops the API and the tunnel.

## 5. Health checks & restart
- `GET https://api.example.com/health` → `{"status":"ok"}` (checks the database). Use it from any free
  uptime monitor or Task Scheduler/cron.
- Windows: service recovery restarts after 5 s (configured by the install script).
- Linux: `Restart=always` in the unit file. Logs: `journalctl -u english-learning-api -f`.

## 6. Updates
Stop the service, copy the new publish output over the old files (keep `App_Data/`), start the service.
Migrations apply automatically at start-up (or run `dotnet EnglishLearning.API.dll migrate` first).
Take a backup before every update.

## 7. Backups
Online and consistent (SQLite `VACUUM INTO`), safe while the API runs:
```powershell
# Windows — daily at 02:00
schtasks /Create /SC DAILY /ST 02:00 /RU SYSTEM /TN "EnglishLearning Backup" /TR ^
  "powershell -NoProfile -ExecutionPolicy Bypass -File C:\apps\english-learning\scripts\backup.ps1 -AppDir C:\apps\english-learning\api -BackupDir D:\backups\english-learning -Keep 30"
```
```bash
# Linux — crontab -e (as english-learning)
0 2 * * * /opt/english-learning/scripts/backup.sh /opt/english-learning/api /var/backups/english-learning 30
```
Run the backup command with the same environment variables as the service (it needs `Jwt__SigningKey` to start).
Copy backups to a second disk or machine regularly — a backup on the same disk doesn't survive disk failure.

## 8. Restore
```powershell
.\database\scripts\restore.ps1 -BackupFile D:\backups\english-learning\englishlearning-20261205-020000.db `
   -DatabaseFile C:\apps\english-learning\api\App_Data\englishlearning.db -ServiceName EnglishLearningApi
```
```bash
sudo database/scripts/restore.sh /var/backups/english-learning/englishlearning-20261205-020000.db \
     /opt/english-learning/api/App_Data/englishlearning.db
```
The previous database is kept as `*.before-restore-<timestamp>`. Devices keep queued offline changes and push
them after the restore; data created after the backup on the server itself is lost.

## 9. Moving to PostgreSQL later
See `docs/architecture.md` §5.

## Learning content and the optional FreeDict dictionary (Phase 2)
The curriculum, Grammar Academy and curated dictionary are built into the API and loaded into the database
automatically on start-up whenever a new version changes them — nothing to do on deploy. To add broad
English–Hindi coverage (≈25 600 extra words, free, GPL), once:

```powershell
.\database\scripts\get-freedict.ps1 -OutDir C:\seekho\freedict      # Linux: ./database/scripts/get-freedict.sh /opt/seekho/freedict
# stop the service, then from the publish folder:
.\EnglishLearning.API.exe import-freedict C:\seekho\freedict\eng-hin\eng-hin.tei
```
or upload `eng-hin.tei` in the app under Admin → Content while the API runs. Details: `docs/content.md`.
