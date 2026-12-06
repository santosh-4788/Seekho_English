<#
.SYNOPSIS
  Restores the database from a backup file (Windows). The API service is stopped during the restore.
.DESCRIPTION
  1. Stops the Windows service.
  2. Moves the current database (and its -wal/-shm files) aside as *.before-restore-<timestamp>.
  3. Copies the backup into place.
  4. Starts the service and checks /health.
  The previous database is kept, so a restore can itself be undone.
.EXAMPLE
  .\restore.ps1 -BackupFile "D:\backups\english-learning\englishlearning-20261205-020000.db" `
                -DatabaseFile "C:\apps\english-learning\api\App_Data\englishlearning.db" -ServiceName EnglishLearningApi
#>
param(
  [Parameter(Mandatory)] [string] $BackupFile,
  [Parameter(Mandatory)] [string] $DatabaseFile,
  [string] $ServiceName = 'EnglishLearningApi',
  [string] $HealthUrl = 'http://localhost:5080/health'
)
$ErrorActionPreference = 'Stop'
if (-not (Test-Path $BackupFile)) { throw "Backup not found: $BackupFile" }

Stop-Service $ServiceName
try {
  $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
  foreach ($suffix in '', '-wal', '-shm') {
    $f = "$DatabaseFile$suffix"
    if (Test-Path $f) { Move-Item $f "$f.before-restore-$stamp" }
  }
  Copy-Item $BackupFile $DatabaseFile
} finally {
  Start-Service $ServiceName
}

Start-Sleep -Seconds 3
$health = Invoke-RestMethod $HealthUrl
Write-Host "Restored. Health: $($health.status)"
