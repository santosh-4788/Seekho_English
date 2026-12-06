# Downloads the free FreeDict English-Hindi dictionary (GPL-2.0-or-later), verifies its checksum and extracts
# eng-hin.tei. Then import it with the API's CLI (API stopped) or the admin "Content" tab (API running):
#   .\get-freedict.ps1 -OutDir C:\seekho\freedict
#   cd <api publish folder>; .\EnglishLearning.API.exe import-freedict C:\seekho\freedict\eng-hin\eng-hin.tei
param([string]$OutDir = (Join-Path $PSScriptRoot 'freedict'))
$ErrorActionPreference = 'Stop'

$url = 'https://download.freedict.org/dictionaries/eng-hin/1.6/freedict-eng-hin-1.6.src.tar.xz'
# SHA-512 published in https://freedict.org/freedict-database.json for this release.
$sha512 = '3e2d30fa5b7bdb67f076362113491f87c119ca6b1542f455aec69411dafe3003e80ab1775a9df188ecaae3373a8ec61a61e93c05eace31844493c467b6f22ec4'

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$archive = Join-Path $OutDir 'freedict-eng-hin-1.6.src.tar.xz'
Write-Host "Downloading $url"
Invoke-WebRequest -Uri $url -OutFile $archive -UseBasicParsing

$actual = (Get-FileHash -Algorithm SHA512 $archive).Hash.ToLowerInvariant()
if ($actual -ne $sha512) { Remove-Item $archive; throw "Checksum mismatch - the download is not the expected file." }

# tar.exe ships with Windows 10 1803+ and understands .xz
tar -xJf $archive -C $OutDir
$tei = Join-Path $OutDir 'eng-hin\eng-hin.tei'
if (-not (Test-Path $tei)) { throw "eng-hin.tei not found after extraction." }
Write-Host "Ready: $tei"
Write-Host "Licence: GPL-2.0-or-later (see $(Join-Path $OutDir 'eng-hin\COPYING')). Keep this attribution; the portal shows it on the dictionary's Sources page."
