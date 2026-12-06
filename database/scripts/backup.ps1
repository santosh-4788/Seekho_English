<#
.SYNOPSIS
  Online backup of the English Learning Portal SQLite database (Windows).
.DESCRIPTION
  Uses the API's built-in "backup" command, which runs SQLite's VACUUM INTO: a consistent copy taken
  while the API keeps running. Old backups beyond -Keep are deleted.
  Schedule daily with Task Scheduler (see deployment/documentation/backend-deployment.md).
.EXAMPLE
  .\backup.ps1 -AppDir "C:\apps\english-learning\api" -BackupDir "D:\backups\english-learning" -Keep 30
#>
param(
  [Parameter(Mandatory)] [string] $AppDir,
  [Parameter(Mandatory)] [string] $BackupDir,
  [int] $Keep = 30
)
$ErrorActionPreference = 'Stop'
Push-Location $AppDir
try {
  & dotnet .\EnglishLearning.API.dll backup $BackupDir
  if ($LASTEXITCODE -ne 0) { throw "Backup command failed with exit code $LASTEXITCODE" }
} finally { Pop-Location }

Get-ChildItem $BackupDir -Filter 'englishlearning-*.db' | Sort-Object LastWriteTime -Descending |
  Select-Object -Skip $Keep | ForEach-Object { Remove-Item $_.FullName -Confirm:$false }
