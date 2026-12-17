# Roblox Tracker - installation (une seule fois).
param(
    [string]$Dir = (Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'RobloxTracker'),
    [switch]$NoTask
)
$ErrorActionPreference = 'Stop'

Write-Host ''
Write-Host 'Installation de Roblox Tracker' -ForegroundColor Cyan
Write-Host "Dossier : $Dir"
New-Item -ItemType Directory -Force -Path $Dir | Out-Null

if (-not $env:ROBLOXTRACKER_KEY) {
    Write-Host ''
    Write-Host "Colle la cle d'acces que ton ami t'a envoyee (rien ne s'affiche quand tu colles, c'est normal), puis Entree."
    $secure = Read-Host -AsSecureString 'Cle'
    if ($secure.Length -lt 20) { throw "Cle vide ou incomplete. Relance l'installation." }
    $secure | ConvertFrom-SecureString | Set-Content -Path (Join-Path $Dir 'cle.txt') -Encoding ASCII
}
Copy-Item (Join-Path $PSScriptRoot 'maj.ps1') (Join-Path $Dir 'maj.ps1') -Force

Write-Host 'Telechargement...'
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Dir 'maj.ps1')
if (-not (Test-Path (Join-Path $Dir 'extension\manifest.json'))) {
    Write-Host "Le telechargement a echoue (cle refusee ou pas d'internet). Detail :" -ForegroundColor Red
    Get-Content (Join-Path $Dir 'maj.log') -Tail 3 -ErrorAction SilentlyContinue
    exit 1
}

if (-not $NoTask) {
    # tache Windows : verifie toutes les 15 minutes, sans fenetre
    $action = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument ('--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File "{0}"' -f (Join-Path $Dir 'maj.ps1'))
    $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(2) -RepetitionInterval (New-TimeSpan -Minutes 15)
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
    Register-ScheduledTask -TaskName 'RobloxTracker mise a jour' -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
}

Write-Host ''
Write-Host 'Installe ! Derniere etape, une seule fois, dans Chrome :' -ForegroundColor Green
Write-Host '  1. Ouvre chrome://extensions'
Write-Host '  2. Active "Mode developpeur" (en haut a droite)'
Write-Host '  3. Clique "Charger l''extension non empaquetee"'
Write-Host "  4. Choisis le dossier : $(Join-Path $Dir 'extension')"
Write-Host 'Ensuite tout se met a jour tout seul.'
if (-not $NoTask) { Start-Process explorer.exe $Dir }
