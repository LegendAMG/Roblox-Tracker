# Roblox Tracker - mise a jour automatique.
# Telecharge la derniere version depuis le depot GitHub prive quand le numero de version a change.
# La cle d'acces (lecture seule) est chiffree par Windows (DPAPI) pour ce compte uniquement, et n'est envoyee qu'a api.github.com.
param([string]$Dir = $PSScriptRoot)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$repo = 'LegendAMG/Roblox-Tracker'
$ext = Join-Path $Dir 'extension'
$log = Join-Path $Dir 'maj.log'

function Write-Log($text) {
    if ((Test-Path $log) -and (Get-Item $log).Length -gt 100KB) { Remove-Item $log -Force }
    Add-Content -Path $log -Value ("{0:yyyy-MM-dd HH:mm}  {1}" -f (Get-Date), $text) -Encoding UTF8
}
function Get-Key {
    if ($env:ROBLOXTRACKER_KEY) { return $env:ROBLOXTRACKER_KEY }
    $secure = Get-Content (Join-Path $Dir 'cle.txt') | ConvertTo-SecureString
    return (New-Object Net.NetworkCredential('', $secure)).Password
}

try {
    $headers = @{ Authorization = "Bearer $(Get-Key)"; 'User-Agent' = 'RobloxTracker-maj'; Accept = 'application/vnd.github.raw+json' }
    $remote = Invoke-RestMethod -Uri "https://api.github.com/repos/$repo/contents/extension/manifest.json" -Headers $headers
    if ($remote -is [string]) { $remote = $remote | ConvertFrom-Json }
    if (-not $remote.version) { throw 'version introuvable sur GitHub' }

    $localFile = Join-Path $ext 'manifest.json'
    $local = if (Test-Path $localFile) { (Get-Content $localFile -Raw -Encoding UTF8 | ConvertFrom-Json).version } else { '' }
    if ($remote.version -eq $local) { exit 0 }

    $tmp = Join-Path ([IO.Path]::GetTempPath()) ('rt-' + [Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $tmp | Out-Null
    try {
        $zip = Join-Path $tmp 'a.zip'
        $headers.Accept = 'application/vnd.github+json'
        Invoke-WebRequest -Uri "https://api.github.com/repos/$repo/zipball/main" -Headers $headers -OutFile $zip -UseBasicParsing
        Expand-Archive -Path $zip -DestinationPath (Join-Path $tmp 'x')
        $source = Join-Path (Get-ChildItem (Join-Path $tmp 'x') -Directory | Select-Object -First 1).FullName 'extension'
        if (-not (Test-Path (Join-Path $source 'manifest.json'))) { throw 'archive incomplete' }

        New-Item -ItemType Directory -Force -Path $ext | Out-Null
        $new = @(Get-ChildItem $source -File)
        foreach ($f in $new) { if ($f.Name -ne 'manifest.json') { Copy-Item $f.FullName (Join-Path $ext $f.Name) -Force } }
        foreach ($f in @(Get-ChildItem $ext -File)) { if ($new.Name -notcontains $f.Name) { Remove-Item $f.FullName -Force } }
        # le manifest en dernier : l'extension ne se recharge qu'une fois tous les fichiers en place
        Copy-Item (Join-Path $source 'manifest.json') $localFile -Force
        Write-Log "mis a jour : $local -> $($remote.version)"
    }
    finally { Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue }
}
catch {
    Write-Log "echec : $($_.Exception.Message)"
    exit 1
}
