<#
  Runs the Seekho English API on this PC in Production mode and publishes it through a free Cloudflare
  quick tunnel (https://<random>.trycloudflare.com). No Cloudflare account is needed.

  One-time:   winget install --id Cloudflare.cloudflared -e
  Every time: powershell -ExecutionPolicy Bypass -File deployment\backend\start-public.ps1

  Notes
  * The tunnel address changes every time cloudflared starts. Put the new address in the GitHub repository variable
    VITE_API_BASE_URL_PRODUCTION and re-run the "Frontend → GitHub Pages" workflow (or ask your assistant to).
    For a permanent address use a named tunnel on a free Cloudflare account (backend-deployment.md §4).
  * The JWT signing key is created once in App_Data\jwt.key (never committed). Keep it secret.
  * The portal is reachable only while this PC, the API and cloudflared are running.
#>
param(
  [string]$SiteOrigin = 'https://santosh-4788.github.io',
  [int]$Port = 5080,
  [string]$Database = ''
)
$ErrorActionPreference = 'Stop'
$api = Resolve-Path (Join-Path $PSScriptRoot '..\..\backend\EnglishLearning.API')
$dll = Join-Path $api 'bin\Debug\net9.0\EnglishLearning.API.dll'
if (-not (Test-Path $dll)) { $dll = Join-Path $api 'bin\Release\net9.0\EnglishLearning.API.dll' }
if (-not (Test-Path $dll)) { throw "Build the API first: dotnet build backend\EnglishLearning.API" }
if (-not $Database) { $Database = Join-Path $api 'App_Data\demo.db' }
# cloudflared: from PATH, or a copy saved next to the project (e.g. E:\Portal	ools\cloudflared.exe).
$cf = (Get-Command cloudflared -ErrorAction SilentlyContinue).Source
if (-not $cf) { $cf = @((Join-Path $PSScriptRoot '..\..\..	ools\cloudflared.exe'), (Join-Path $PSScriptRoot '..\..	ools\cloudflared.exe')) | Where-Object { Test-Path $_ } | Select-Object -First 1 }
if (-not $cf) { throw "cloudflared not found. Run:  winget install --id Cloudflare.cloudflared -e   then open a new PowerShell window." }

# Secret signing key, created once, kept out of git (App_Data is ignored).
$keyFile = Join-Path $api 'App_Data\jwt.key'
if (-not (Test-Path $keyFile)) {
  $bytes = New-Object byte[] 48; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  [Convert]::ToBase64String($bytes) | Set-Content -NoNewline -Encoding ascii $keyFile
}

$env:ASPNETCORE_ENVIRONMENT = 'Production'
$env:ASPNETCORE_URLS = "http://localhost:$Port"   # both 127.0.0.1 and [::1]: browsers may resolve localhost to either
$env:Jwt__SigningKey = (Get-Content -Raw $keyFile).Trim()
$env:ConnectionStrings__Default = "Data Source=$Database"
$env:Cors__AllowedOrigins__0 = $SiteOrigin
$env:Cors__AllowedOrigins__1 = 'http://localhost:5173'
$env:Https__Redirect = 'false'          # TLS ends at Cloudflare; the API listens on loopback only

Write-Host "Starting the API (Production) on http://127.0.0.1:$Port ..."
$apiProc = Start-Process dotnet -ArgumentList "`"$dll`"" -WorkingDirectory $api -PassThru -WindowStyle Minimized
for ($i = 0; $i -lt 40; $i++) {
  try { if ((Invoke-WebRequest "http://127.0.0.1:$Port/health" -UseBasicParsing -TimeoutSec 2).StatusCode -eq 200) { break } } catch { Start-Sleep 2 }
}

Write-Host "Opening the Cloudflare tunnel ..."
$log = Join-Path $env:TEMP 'seekho-tunnel.log'
Remove-Item $log -ErrorAction SilentlyContinue
$tunnel = Start-Process $cf -ArgumentList "tunnel --no-autoupdate --url http://127.0.0.1:$Port" -RedirectStandardError $log -PassThru -WindowStyle Minimized
$url = $null
for ($i = 0; $i -lt 60 -and -not $url; $i++) {
  Start-Sleep 1
  if (Test-Path $log) { $m = Select-String -Path $log -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' | Select-Object -First 1; if ($m) { $url = $m.Matches[0].Value } }
}
if (-not $url) { throw "The tunnel did not report an address. See $log" }

Write-Host ""
Write-Host "Public API address: $url" -ForegroundColor Green
Write-Host "Set GitHub variable VITE_API_BASE_URL_PRODUCTION = $url and re-run the Pages workflow."
Write-Host "Press Ctrl+C or close this window to stop (the API and tunnel stop too)."
try { Wait-Process -Id $tunnel.Id } finally { Stop-Process -Id $apiProc.Id -ErrorAction SilentlyContinue; Stop-Process -Id $tunnel.Id -ErrorAction SilentlyContinue }
