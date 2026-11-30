@echo off
setlocal
title Furuyoni Steam Replay Bridge
set "FURUYONI_BRIDGE_SELF=%~f0"
powershell.exe -NoLogo -NoProfile -Command "$ErrorActionPreference='Stop'; $raw=[IO.File]::ReadAllText($env:FURUYONI_BRIDGE_SELF); $mark=[regex]::Match($raw,'(?ms)^:POWERSHELL\r?\n(.*)$'); if(!$mark.Success){throw 'Script not found'}; & ([scriptblock]::Create($mark.Groups[1].Value))"
if errorlevel 1 echo Bridge stopped with an error.
pause
exit /b
:POWERSHELL
$ErrorActionPreference = 'Stop'
$mutex = New-Object System.Threading.Mutex($false, 'Local\FuruyoniSteamReplayBridge')
$owned = $false
try {
  try { $owned = $mutex.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $owned = $true }
  if (-not $owned) { throw 'The replay bridge is already running.' }
  $docs = [Environment]::GetFolderPath('MyDocuments')
  if (-not $docs) { throw 'Documents folder not found.' }
  $dest = Join-Path $docs 'FuruyoniReplayInbox'
  $roots = @()
  foreach ($key in @('HKCU:\Software\Valve\Steam','HKLM:\SOFTWARE\WOW6432Node\Valve\Steam','HKLM:\SOFTWARE\Valve\Steam')) {
    $v = Get-ItemProperty -LiteralPath $key -ErrorAction SilentlyContinue
    if ($v) { foreach ($p in @($v.SteamPath,$v.InstallPath)) { if ($p) { $roots += $p } } }
  }
  foreach ($p in @(${env:ProgramFiles(x86)},$env:ProgramFiles)) { if ($p) { $roots += (Join-Path $p 'Steam') } }
  $libs = @($roots)
  foreach ($r in ($roots | Select-Object -Unique)) {
    $vdf = Join-Path $r 'steamapps\libraryfolders.vdf'
    if (Test-Path -LiteralPath $vdf -PathType Leaf) {
      foreach ($m in [regex]::Matches([IO.File]::ReadAllText($vdf),'"path"\s+"([^"]+)"')) {
        $libs += $m.Groups[1].Value.Replace('\\','\')
      }
    }
  }
  $candidates = @()
  foreach ($lib in ($libs | Select-Object -Unique)) {
    $common = Join-Path $lib 'steamapps\common'
    if (Test-Path -LiteralPath $common -PathType Container) {
      foreach ($game in @(Get-ChildItem -LiteralPath $common -Directory -ErrorAction SilentlyContinue | Where-Object { $_.Name -match 'furuyoni' })) {
        $p = Join-Path $game.FullName 'replay'
        if (Test-Path -LiteralPath $p -PathType Container) { $candidates += $p }
      }
    }
  }
  $old = Join-Path $env:APPDATA 'FuruyoniReplayAutoPost\config.json'
  if (Test-Path -LiteralPath $old -PathType Leaf) {
    try { $p = (Get-Content -LiteralPath $old -Raw | ConvertFrom-Json).replay_dir; if ($p -and (Test-Path -LiteralPath $p -PathType Container)) { $candidates += $p } } catch {}
  }
  $candidates = @($candidates | ForEach-Object { (Get-Item -LiteralPath $_).FullName } | Select-Object -Unique)
  $source = $null
  if ($candidates.Count -eq 1) {
    $source = $candidates[0]
    Write-Host ('Detected: ' + $source)
    $answer = Read-Host 'Use this replay folder? [Y/n]'
    if ($answer -match '^[nN]') { $source = $null }
  } elseif ($candidates.Count -gt 1) {
    for ($i=0; $i -lt $candidates.Count; $i++) { Write-Host ('{0}: {1}' -f ($i+1),$candidates[$i]) }
    $choice = Read-Host 'Select the active game replay folder (number), or Enter to browse'
    $n = 0
    if ([int]::TryParse($choice,[ref]$n) -and $n -ge 1 -and $n -le $candidates.Count) { $source = $candidates[$n-1] }
  }
  if (-not $source) {
    Add-Type -AssemblyName System.Windows.Forms
    $dialog = New-Object System.Windows.Forms.FolderBrowserDialog
    try {
      $dialog.Description = 'Select the Steam game replay folder (not the Steam root).'
      $dialog.ShowNewFolderButton = $false
      if ($dialog.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) { return }
      $source = $dialog.SelectedPath
    } finally { $dialog.Dispose() }
  }
  $source = (Get-Item -LiteralPath $source).FullName
  if ((Split-Path -Leaf $source) -ine 'replay') { throw 'Select the replay folder itself.' }
  if ($source.TrimEnd('\') -ieq $dest.TrimEnd('\')) { throw 'Source and destination must differ.' }
  $null = New-Item -ItemType Directory -Path $dest -Force
  $destInfo = Get-Item -LiteralPath $dest
  if ($destInfo.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Destination is a junction or symlink; refusing to copy.' }
  $started = [DateTime]::UtcNow
  $seen = @{}
  $done = @{}
  Write-Host ('Source: ' + $source)
  Write-Host ('Select this folder in the website: ' + $dest)
  Write-Host 'Only new .reply files are copied. Leave this window and the website open. Ctrl+C stops the bridge.'
  Start-Process explorer.exe -ArgumentList ('"' + $dest + '"')
  while ($true) {
    if (-not (Test-Path -LiteralPath $source -PathType Container)) { throw 'Steam replay folder disappeared.' }
    foreach ($file in @(Get-ChildItem -LiteralPath $source -File -Filter '*.reply' -ErrorAction Stop)) {
      if ($file.Extension -ine '.reply' -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)) { continue }
      if ($file.LastWriteTimeUtc -lt $started -or $file.Length -le 0 -or $file.Length -gt 32MB) { continue }
      $sig = '{0}|{1}' -f $file.Length,$file.LastWriteTimeUtc.Ticks
      if ($done[$file.FullName] -eq $sig) { continue }
      if ($seen[$file.FullName] -ne $sig) { $seen[$file.FullName] = $sig; continue }
      if (([DateTime]::UtcNow - $file.LastWriteTimeUtc).TotalSeconds -lt 5) { continue }
      $tmp = Join-Path $dest ('.incoming-' + [guid]::NewGuid().ToString('N') + '.tmp')
      try {
        $stream = [IO.File]::Open($file.FullName,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
        try {
          $out = [IO.File]::Open($tmp,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
          try { $stream.CopyTo($out) } finally { $out.Dispose() }
        } finally { $stream.Dispose() }
        $check = Get-Item -LiteralPath $file.FullName
        if ($check.Length -ne $file.Length -or $check.LastWriteTimeUtc.Ticks -ne $file.LastWriteTimeUtc.Ticks -or (Get-Item -LiteralPath $tmp).Length -ne $file.Length) { continue }
        $hash = (Get-FileHash -LiteralPath $tmp -Algorithm SHA256).Hash.ToLowerInvariant()
        $target = Join-Path $dest ($hash + '.reply')
        if (-not (Test-Path -LiteralPath $target)) {
          [IO.File]::Move($tmp,$target)
          Write-Host ('Copied: ' + $file.Name)
        }
        $done[$file.FullName] = $sig
      } catch { Write-Warning ('Copy will be retried: ' + $file.Name + ': ' + $_.Exception.Message) }
      finally { if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue } }
    }
    Start-Sleep -Seconds 3
  }
} finally {
  if ($owned) { $mutex.ReleaseMutex() }
  $mutex.Dispose()
}
