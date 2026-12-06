<#
.SYNOPSIS
  Installs the API as an auto-restarting Windows service. Run as Administrator.
.DESCRIPTION
  - Registers the service (automatic start, restart on failure).
  - Stores configuration and secrets as service-scoped environment variables in the registry
    (readable by Administrators only) — nothing is written into the app folder or the repository.
  - Grants the service account write access to App_Data only.
.EXAMPLE
  .\install-windows-service.ps1 -AppDir C:\apps\english-learning\api -AllowedOrigin https://myname.github.io
#>
param(
  [Parameter(Mandatory)] [string] $AppDir,
  [Parameter(Mandatory)] [string] $AllowedOrigin,
  [string] $ServiceName = 'EnglishLearningApi',
  [string] $Urls = 'http://127.0.0.1:5080',
  [string] $BootstrapAdminUser,
  [string] $BootstrapAdminPassword
)
$ErrorActionPreference = 'Stop'

$dll = Join-Path $AppDir 'EnglishLearning.API.dll'
if (-not (Test-Path $dll)) { throw "Publish the API to $AppDir first (dotnet publish -c Release -o $AppDir)." }
$dotnet = (Get-Command dotnet).Source

# 64-character random signing key, generated on this machine and never shown.
$bytes = New-Object byte[] 48; [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$signingKey = [Convert]::ToBase64String($bytes)

if (-not (Get-Service $ServiceName -ErrorAction SilentlyContinue)) {
  New-Service -Name $ServiceName -BinaryPathName "`"$dotnet`" `"$dll`"" -DisplayName 'English Learning Portal API' -StartupType Automatic | Out-Null
}
sc.exe failure $ServiceName reset= 86400 actions= restart/5000/restart/5000/restart/30000 | Out-Null

$envVars = @(
  'ASPNETCORE_ENVIRONMENT=Production',
  "ASPNETCORE_URLS=$Urls",
  "ASPNETCORE_CONTENTROOT=$AppDir",
  "Jwt__SigningKey=$signingKey",
  "Cors__AllowedOrigins__0=$AllowedOrigin"
)
if ($BootstrapAdminUser -and $BootstrapAdminPassword) {
  $envVars += "Bootstrap__SuperAdminUserName=$BootstrapAdminUser", "Bootstrap__SuperAdminPassword=$BootstrapAdminPassword"
}
Set-ItemProperty "HKLM:\SYSTEM\CurrentControlSet\Services\$ServiceName" -Name Environment -Type MultiString -Value $envVars

$data = Join-Path $AppDir 'App_Data'
New-Item -ItemType Directory -Force $data | Out-Null
icacls $data /grant 'NT AUTHORITY\LocalService:(OI)(CI)M' | Out-Null
sc.exe config $ServiceName obj= 'NT AUTHORITY\LocalService' | Out-Null

Start-Service $ServiceName
Start-Sleep -Seconds 4
Invoke-RestMethod ($Urls.TrimEnd('/') + '/health')
Write-Host "Service '$ServiceName' is running."
if ($BootstrapAdminUser) {
  Write-Warning "After the first sign-in, remove the Bootstrap__ variables: re-run this script without -BootstrapAdminUser (a new signing key will sign everyone out once)."
}
