@echo off
setlocal
set "FURUYONI_REPLAY_BRIDGE=%~f0"
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -STA -Command "$raw = Get-Content -LiteralPath $env:FURUYONI_REPLAY_BRIDGE -Raw; $marker = [Environment]::NewLine + ':__POWERSHELL__'; $index = $raw.IndexOf($marker); if ($index -lt 0) { throw 'PowerShell section not found.' }; Invoke-Expression ($raw.Substring($index + $marker.Length))"
set "BRIDGE_EXIT=%ERRORLEVEL%"
if not "%BRIDGE_EXIT%"=="0" (
  echo.
  echo Steam bridge stopped with an error.
  pause
)
exit /b %BRIDGE_EXIT%
:__POWERSHELL__
$ErrorActionPreference = 'Stop'
$allowedOrigin = 'https://rrurur.github.io'
$port = 17391
$nl = [Environment]::NewLine

function Add-ExistingPath {
    param([System.Collections.Generic.List[string]]$List,[string]$Value)
    if ([string]::IsNullOrWhiteSpace($Value)) { return }
    $candidate = [Environment]::ExpandEnvironmentVariables($Value.Trim().Trim('"')).Replace('/', '\')
    try { $candidate = [IO.Path]::GetFullPath($candidate) } catch { return }
    if (-not (Test-Path -LiteralPath $candidate -PathType Container)) { return }
    foreach ($known in $List) { if ($known -ieq $candidate) { return } }
    [void]$List.Add($candidate)
}

Write-Host ''
Write-Host 'Furuyoni Steam Replay Bridge' -ForegroundColor Cyan
Write-Host 'Steamのリプレイフォルダーを検索しています。'
Write-Host ''

$steamRoots = [System.Collections.Generic.List[string]]::new()
$steamReg = Get-ItemProperty -LiteralPath 'HKCU:\Software\Valve\Steam' -ErrorAction SilentlyContinue
if ($steamReg) {
    Add-ExistingPath -List $steamRoots -Value $steamReg.SteamPath
    Add-ExistingPath -List $steamRoots -Value $steamReg.InstallPath
}
Add-ExistingPath -List $steamRoots -Value (([Environment]::GetFolderPath('ProgramFilesX86')) + '\Steam')
Add-ExistingPath -List $steamRoots -Value (([Environment]::GetFolderPath('ProgramFiles')) + '\Steam')

foreach ($steamRoot in @($steamRoots.ToArray())) {
    $vdf = Join-Path $steamRoot 'steamapps\libraryfolders.vdf'
    if (-not (Test-Path -LiteralPath $vdf -PathType Leaf)) { continue }
    foreach ($line in Get-Content -LiteralPath $vdf -ErrorAction SilentlyContinue) {
        $libraryPath = $null
        if ($line -match '"path"\s+"([^"]+)"') {
            $libraryPath = $Matches[1]
        } elseif ($line -match '^\s*"\d+"\s+"([^"]+)"') {
            $libraryPath = $Matches[1]
        }
        if ($libraryPath) {
            $libraryPath = $libraryPath -replace '\\\\', '\'
            Add-ExistingPath -List $steamRoots -Value $libraryPath
        }
    }
}

$sourceCandidates = [System.Collections.Generic.List[string]]::new()
foreach ($library in $steamRoots) {
    Add-ExistingPath -List $sourceCandidates -Value (Join-Path $library 'steamapps\common\Furuyoni Digital Demo\replay')
    $common = Join-Path $library 'steamapps\common'
    if (Test-Path -LiteralPath $common -PathType Container) {
        $gameFolders = Get-ChildItem -LiteralPath $common -Directory -ErrorAction SilentlyContinue |
            Where-Object { $_.Name -like 'Furuyoni*' }
        foreach ($gameFolder in $gameFolders) {
            Add-ExistingPath -List $sourceCandidates -Value (Join-Path $gameFolder.FullName 'replay')
        }
    }
}
$profile = [Environment]::GetFolderPath('UserProfile')
Add-ExistingPath -List $sourceCandidates -Value (Join-Path $profile 'AppData\LocalLow\Furuyoni\replay')
Add-ExistingPath -List $sourceCandidates -Value (Join-Path $profile 'Documents\Furuyoni Digital Demo\replay')

$rankedCandidates = foreach ($candidatePath in $sourceCandidates) {
    $candidateFiles = @(Get-ChildItem -LiteralPath $candidatePath -Filter '*.reply' -File -Force -ErrorAction SilentlyContinue)
    $latestWrite = [DateTime]::MinValue
    if ($candidateFiles.Count -gt 0) {
        $latestWrite = ($candidateFiles | Measure-Object -Property LastWriteTimeUtc -Maximum).Maximum
    }
    [pscustomobject]@{ Path = $candidatePath; Count = $candidateFiles.Count; Latest = $latestWrite }
}
$source = ($rankedCandidates | Sort-Object -Property @{ Expression = 'Count'; Descending = $true }, @{ Expression = 'Latest'; Descending = $true } | Select-Object -First 1).Path

if (-not $source) {
    Add-Type -AssemblyName System.Windows.Forms
    $dialog = New-Object System.Windows.Forms.FolderBrowserDialog
    $dialog.Description = 'ふるよにの replay フォルダーを選択してください。'
    $dialog.ShowNewFolderButton = $false
    $dialog.RootFolder = [Environment+SpecialFolder]::MyComputer
    if ($dialog.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) {
        Write-Host 'フォルダー選択をキャンセルしました。'
        exit 0
    }
    $source = $dialog.SelectedPath
}
if (-not (Test-Path -LiteralPath $source -PathType Container)) {
    throw "Replay folder not found: $source"
}

$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $port)
$listener.Start()
$startedAt = [DateTime]::UtcNow
$seen = @{}
$queued = @{}
$acked = @{}
$pending = [System.Collections.Generic.List[object]]::new()
$lastScan = [DateTime]::MinValue

Write-Host ('Replay folder: ' + $source) -ForegroundColor Green
Write-Host ('Local connection: http://127.0.0.1:' + $port) -ForegroundColor Gray
Write-Host 'デッキ編集ツールの「Steam連携」を押すと自動投稿が始まります。'
Write-Host 'この画面を開いたままにしてください。停止は Ctrl+C です。'
Write-Host '起動前から存在したリプレイは投稿しません。'
Write-Host ''

function Send-BridgeResponse {
    param($Client,[int]$Status,[string]$Body,[string]$Origin)
    $stream = $Client.GetStream()
    $bytes = [Text.Encoding]::UTF8.GetBytes($Body)
    $statusText = switch ($Status) { 200 { 'OK' } 204 { 'No Content' } 403 { 'Forbidden' } default { 'Not Found' } }
    $originHeader = if ($Origin -eq $allowedOrigin) { "Access-Control-Allow-Origin: $allowedOrigin$nl" } else { '' }
    $header = "HTTP/1.1 $Status $statusText$nl" +
        "Content-Type: application/json; charset=utf-8$nl" +
        "Content-Length: $($bytes.Length)$nl" +
        "Connection: close$nl" +
        "Cache-Control: no-store$nl" +
        $originHeader +
        "Access-Control-Allow-Methods: GET, OPTIONS$nl" +
        "Access-Control-Allow-Headers: Content-Type$nl" +
        "Access-Control-Allow-Private-Network: true$nl" +
        "Vary: Origin$nl$nl"
    $headBytes = [Text.Encoding]::ASCII.GetBytes($header)
    $stream.Write($headBytes, 0, $headBytes.Length)
    if ($bytes.Length -gt 0) { $stream.Write($bytes, 0, $bytes.Length) }
    $stream.Flush()
    $Client.Close()
}

function Scan-ReplayFolder {
    param([string]$Folder,[DateTime]$StartTime,[hashtable]$Seen,[hashtable]$Queued,[hashtable]$Acked,[System.Collections.Generic.List[object]]$Pending)
    $files = Get-ChildItem -LiteralPath $Folder -Filter '*.reply' -File -Force -ErrorAction Stop
    foreach ($file in $files) {
        if ($file.Length -le 0 -or $file.LastWriteTimeUtc -le $StartTime) { continue }
        $signature = '{0}:{1}' -f $file.Length, $file.LastWriteTimeUtc.Ticks
        $key = $file.FullName
        if (-not $Seen.ContainsKey($key) -or $Seen[$key].Signature -ne $signature) {
            $Seen[$key] = [pscustomobject]@{ Signature = $signature; FirstSeen = [DateTime]::UtcNow }
            continue
        }
        if (([DateTime]::UtcNow - $Seen[$key].FirstSeen).TotalSeconds -lt 6) { continue }
        $verify = Get-Item -LiteralPath $key -ErrorAction Stop
        $verifySignature = '{0}:{1}' -f $verify.Length, $verify.LastWriteTimeUtc.Ticks
        if ($verifySignature -ne $signature) {
            $null = $Seen.Remove($key)
            continue
        }
        $idText = $key + '|' + $signature
        $id = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($idText)).TrimEnd('=').Replace('+','-').Replace('/','_')
        if ($Queued.ContainsKey($id) -or $Acked.ContainsKey($id)) { continue }
        $Pending.Add([pscustomobject]@{ Id = $id; Path = $key; Name = $file.Name; Signature = $signature; LastWriteUtc = $file.LastWriteTimeUtc })
        $Queued[$id] = $true
        Write-Host ('[{0}] Replay detected: {1}' -f (Get-Date -Format 'HH:mm:ss'), $file.Name) -ForegroundColor Green
    }
}

try {
    while ($true) {
        if ($listener.Pending()) {
            $client = $listener.AcceptTcpClient()
            try {
                $stream = $client.GetStream()
                $reader = New-Object System.IO.StreamReader($stream,[Text.Encoding]::ASCII,$false,1024,$true)
                $requestLine = $reader.ReadLine()
                $headers = @{}
                while ($true) {
                    $line = $reader.ReadLine()
                    if ($null -eq $line -or $line -eq '') { break }
                    if ($line -match '^([^:]+):\s*(.*)$') { $headers[$Matches[1].ToLowerInvariant()] = $Matches[2] }
                }
                $origin = [string]$headers['origin']
                if ($origin -and $origin -ne $allowedOrigin) {
                    Send-BridgeResponse -Client $client -Status 403 -Body '{}' -Origin ''
                } elseif ($requestLine -match '^(GET|OPTIONS)\s+(\S+)') {
                    $method = $Matches[1]
                    $uri = [Uri]('http://127.0.0.1:' + $port + $Matches[2])
                    if ($method -eq 'OPTIONS') {
                        Send-BridgeResponse -Client $client -Status 204 -Body '' -Origin $origin
                    } elseif ($uri.AbsolutePath -eq '/status') {
                        Send-BridgeResponse -Client $client -Status 200 -Body (@{ ready = $true } | ConvertTo-Json -Compress) -Origin $origin
                    } elseif ($uri.AbsolutePath -eq '/next') {
                        $item = $null
                        if ($pending.Count -gt 0) {
                            $candidate = $pending[0]
                            try {
                                $file = Get-Item -LiteralPath $candidate.Path -ErrorAction Stop
                                $signature = '{0}:{1}' -f $file.Length, $file.LastWriteTimeUtc.Ticks
                                if ($signature -eq $candidate.Signature) {
                                    $data = [Convert]::ToBase64String([IO.File]::ReadAllBytes($candidate.Path))
                                    $lastWriteMs = ([DateTimeOffset]::new($candidate.LastWriteUtc)).ToUnixTimeMilliseconds()
                                    $item = @{ id = $candidate.Id; name = $candidate.Name; lastModifiedMs = $lastWriteMs; data = $data }
                                } else {
                                    $pending.RemoveAt(0)
                                    $null = $queued.Remove($candidate.Id)
                                }
                            } catch {
                                $pending.RemoveAt(0)
                                $null = $queued.Remove($candidate.Id)
                            }
                        }
                        Send-BridgeResponse -Client $client -Status 200 -Body (@{ ready = $true; item = $item } | ConvertTo-Json -Depth 5 -Compress) -Origin $origin
                    } elseif ($uri.AbsolutePath -eq '/ack') {
                        $id = [Uri]::UnescapeDataString(($uri.Query.TrimStart('?') -replace '^id=', ''))
                        for ($i = $pending.Count - 1; $i -ge 0; $i--) {
                            if ($pending[$i].Id -eq $id) { $pending.RemoveAt($i) }
                        }
                        $null = $queued.Remove($id)
                        $acked[$id] = $true
                        Send-BridgeResponse -Client $client -Status 200 -Body '{"ok":true}' -Origin $origin
                    } else {
                        Send-BridgeResponse -Client $client -Status 404 -Body '{}' -Origin $origin
                    }
                } else {
                    Send-BridgeResponse -Client $client -Status 404 -Body '{}' -Origin $origin
                }
                $reader.Dispose()
            } catch {
                try { $client.Close() } catch {}
                Write-Warning ('Local bridge request failed: ' + $_.Exception.Message)
            }
        }
        if (([DateTime]::UtcNow - $lastScan).TotalSeconds -ge 2) {
            try {
                Scan-ReplayFolder -Folder $source -StartTime $startedAt -Seen $seen -Queued $queued -Acked $acked -Pending $pending
            } catch {
                Write-Warning ('Replay folder scan failed: ' + $_.Exception.Message)
            }
            $lastScan = [DateTime]::UtcNow
        }
        Start-Sleep -Milliseconds 100
    }
} finally {
    $listener.Stop()
}
