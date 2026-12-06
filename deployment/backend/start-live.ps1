<#
  Makes the Seekho English portal live from this PC, for free:
    1. runs the API in Production mode (listens on this PC only; secret key in App_Data\jwt.key),
    2. opens a free Cloudflare quick tunnel (https://<random>.trycloudflare.com, no account needed),
    3. writes that address to frontend\public\api-url.json and pushes it with git. GitHub Pages re-publishes the site
       in about 2 minutes and the site reads the new address when it starts.

  One-time:   install cloudflared (winget install --id Cloudflare.cloudflared -e, or put cloudflared.exe in E:\Portal\tools)
  Every time: powershell -ExecutionPolicy Bypass -File deployment\backend\start-live.ps1

  Uses only normal "git commit" and "git push" (your usual git sign-in). The portal is reachable only while this PC,
  the API and the tunnel are running. Closing this window or Ctrl+C stops both.
#>
param(
  [string]$SiteOrigin = 'https://santosh-4788.github.io',
  [int]$Port = 5080,
  [string]$Database = '',
  [switch]$NoPush
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$api = Join-Path $root 'backend\EnglishLearning.API'
$dll = Join-Path $api 'bin\Debug\net9.0\EnglishLearning.API.dll'
if (-not (Test-Path $dll)) { $dll = Join-Path $api 'bin\Release\net9.0\EnglishLearning.API.dll' }
if (-not (Test-Path $dll)) { throw "Build the API first: dotnet build backend\EnglishLearning.API" }
if (-not $Database) { $Database = Join-Path $api 'App_Data\demo.db' }

# cloudflared: from PATH, or a copy in a "tools" folder next to or inside the project.
$cf = (Get-Command cloudflared -ErrorAction SilentlyContinue).Source
if (-not $cf) {
  $cf = @((Join-Path (Split-Path $root -Parent) 'tools\cloudflared.exe'), (Join-Path $root 'tools\cloudflared.exe')) |
    Where-Object { Test-Path $_ } | Select-Object -First 1
}
if (-not $cf) { throw "cloudflared not found. Run:  winget install --id Cloudflare.cloudflared -e   (or put cloudflared.exe in E:\Portal\tools)" }

# An earlier copy of this portal (API and/or tunnel) is stopped automatically; anything else on the port is not touched.
$old = Get-CimInstance Win32_Process | Where-Object {
  $_.ProcessId -ne $PID -and ($_.CommandLine -match 'EnglishLearning\.API\.dll' -or $_.CommandLine -match "cloudflared.*tunnel.*localhost:$Port")
}
foreach ($p in $old) { Write-Host "Stopping an earlier copy: $($p.Name) ($($p.ProcessId))"; Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
if ($old) { Start-Sleep 2 }
$busy = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($busy) {
  $who = (Get-Process -Id $busy.OwningProcess -ErrorAction SilentlyContinue).ProcessName
  throw "Port $Port is used by another program ($who, process $($busy.OwningProcess)). Close it, or run with -Port 5085."
}

# Secret signing key, created once, kept out of git (App_Data is ignored).
$keyFile = Join-Path $api 'App_Data\jwt.key'
if (-not (Test-Path $keyFile)) {
  $bytes = New-Object byte[] 48; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  [Convert]::ToBase64String($bytes) | Set-Content -NoNewline -Encoding ascii $keyFile
}

$env:ASPNETCORE_ENVIRONMENT = 'Production'
$env:ASPNETCORE_URLS = "http://localhost:$Port"   # both 127.0.0.1 and [::1]
$env:Jwt__SigningKey = (Get-Content -Raw $keyFile).Trim()
$env:ConnectionStrings__Default = "Data Source=$Database"
$env:Cors__AllowedOrigins__0 = $SiteOrigin
$env:Cors__AllowedOrigins__1 = 'http://localhost:5173'
$env:Https__Redirect = 'false'          # TLS ends at Cloudflare

Write-Host "Starting the API (Production) on http://localhost:$Port ..."
$apiProc = Start-Process dotnet -ArgumentList "`"$dll`"" -WorkingDirectory $api -PassThru -WindowStyle Minimized
$up = $false
for ($i = 0; $i -lt 60 -and -not $up; $i++) {
  try { $up = (Invoke-WebRequest "http://127.0.0.1:$Port/health" -UseBasicParsing -TimeoutSec 2).StatusCode -eq 200 } catch { Start-Sleep 2 }
}
if (-not $up) { Stop-Process -Id $apiProc.Id -ErrorAction SilentlyContinue; throw "The API did not start." }

$tunnel = $null
try {
  Write-Host "Opening the free Cloudflare tunnel ..."
  $log = Join-Path $env:TEMP 'seekho-tunnel.log'
  Remove-Item $log -ErrorAction SilentlyContinue
  $tunnel = Start-Process $cf -ArgumentList "tunnel --no-autoupdate --url http://localhost:$Port" -RedirectStandardError $log -PassThru -WindowStyle Minimized
  $url = $null
  for ($i = 0; $i -lt 90 -and -not $url; $i++) {
    Start-Sleep 1
    if (Test-Path $log) { $m = Select-String -Path $log -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' | Select-Object -First 1; if ($m) { $url = $m.Matches[0].Value } }
  }
  if (-not $url) { throw "The tunnel did not report an address. See $log" }
  Write-Host "Public API address: $url" -ForegroundColor Green

  # Publish the address with the site (plain git; GitHub Pages re-deploys on push).
  $cfg = Join-Path $root 'frontend\public\api-url.json'
  [IO.File]::WriteAllText($cfg, "{`n  `"apiBaseUrl`": `"$url`"`n}`n")
  if (-not $NoPush) {
    Push-Location $root
    $prev = $ErrorActionPreference; $ErrorActionPreference = 'Continue'   # git writes notices to stderr
    try {
      git add -- frontend/public/api-url.json 2>&1 | Out-Null
      git commit -q -m "Update live API address" -- frontend/public/api-url.json 2>&1 | Out-Null
      git push -q 2>&1 | Out-Null
      if ($LASTEXITCODE -eq 0) { Write-Host "Pushed. The site updates in about 2 minutes: $SiteOrigin/Seekho_English/" -ForegroundColor Green }
      else { Write-Warning "git push failed. Push frontend/public/api-url.json yourself, or run with -NoPush and update it later." }
    } finally { $ErrorActionPreference = $prev; Pop-Location }
  }

  Write-Host "Keep this window open. Close it or press Ctrl+C to stop the portal."
  Wait-Process -Id $tunnel.Id
} finally {
  Stop-Process -Id $apiProc.Id -ErrorAction SilentlyContinue
  if ($tunnel) { Stop-Process -Id $tunnel.Id -ErrorAction SilentlyContinue }
}
