@echo off
setlocal
set "FURUYONI_REPLAY_BRIDGE=%~f0"
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -STA -Command "$raw = Get-Content -LiteralPath $env:FURUYONI_REPLAY_BRIDGE -Raw; $marker = [Environment]::NewLine + ':__POWERSHELL__'; $index = $raw.IndexOf($marker); if ($index -lt 0) { throw 'PowerShell section not found.' }; Invoke-Expression ($raw.Substring($index + $marker.Length))"
set "BRIDGE_EXIT=%ERRORLEVEL%"
exit /b %BRIDGE_EXIT%
:__POWERSHELL__
$ErrorActionPreference = 'Stop'

function Add-ExistingPath {
    param(
        [System.Collections.Generic.List[string]]$List,
        [string]$Value
    )
    if ([string]::IsNullOrWhiteSpace($Value)) { return }
    $candidate = [Environment]::ExpandEnvironmentVariables($Value.Trim().Trim('"')).Replace('/', '\')
    try { $candidate = [IO.Path]::GetFullPath($candidate) } catch { return }
    if (-not (Test-Path -LiteralPath $candidate -PathType Container)) { return }
    foreach ($known in $List) {
        if ($known -ieq $candidate) { return }
    }
    [void]$List.Add($candidate)
}

Write-Host ''
Write-Host 'Furuyoni Steam Replay Bridge' -ForegroundColor Cyan
Write-Host 'Steamの保護フォルダーから、ブラウザが読める場所へ .reply をコピーします。'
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
    $candidate = Join-Path $library 'steamapps\common\Furuyoni Digital Demo\replay'
    Add-ExistingPath -List $sourceCandidates -Value $candidate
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
    $dialog.Description = 'ふるよにの .reply リプレイが保存されるフォルダーを選択してください。'
    $dialog.ShowNewFolderButton = $false
    $dialog.RootFolder = [Environment+SpecialFolder]::MyComputer
    $dialogResult = $dialog.ShowDialog()
    if ($dialogResult -ne [System.Windows.Forms.DialogResult]::OK) {
        Write-Host 'フォルダー選択をキャンセルしました。'
        exit 0
    }
    $source = $dialog.SelectedPath
}
if (-not (Test-Path -LiteralPath $source -PathType Container)) {
    throw "リプレイ保存フォルダーが見つかりません: $source"
}

$downloads = Join-Path $profile 'Downloads'
$shellFolders = Get-ItemProperty -LiteralPath 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders' -ErrorAction SilentlyContinue
if ($shellFolders) {
    $downloadsValue = $shellFolders.PSObject.Properties['{374DE290-123F-4565-9164-39C4925E467B}'].Value
    if ($downloadsValue) {
        $resolvedDownloads = [Environment]::ExpandEnvironmentVariables([string]$downloadsValue)
        if (Test-Path -LiteralPath $resolvedDownloads -PathType Container) { $downloads = $resolvedDownloads }
    }
}
$inbox = Join-Path $downloads 'FuruyoniDeckTool\replay-inbox'
New-Item -ItemType Directory -Path $inbox -Force | Out-Null
$sourceFull = [IO.Path]::GetFullPath($source).TrimEnd('\')
$inboxFull = [IO.Path]::GetFullPath($inbox).TrimEnd('\')
if ($sourceFull -ieq $inboxFull) {
    throw 'コピー元と受け渡し先が同じフォルダーです。'
}

$startedAt = [DateTime]::UtcNow
$seen = @{}
$copied = @{}
$existingCount = @(Get-ChildItem -LiteralPath $source -Filter '*.reply' -File -Force -ErrorAction SilentlyContinue).Count

Write-Host "監視元: $source" -ForegroundColor Gray
Write-Host "受け渡し先: $inbox" -ForegroundColor Green
Write-Host "開始時点の既存リプレイ: $existingCount 件（自動投稿しません）"
Write-Host 'この画面を開いたままにしてください。新しい対戦リプレイだけをコピーします。'
Write-Host 'デッキツールでは「自動保存」を押し、上記の受け渡し先フォルダーを選択してください。'
Write-Host '停止する場合は Ctrl+C を押してください。'
Write-Host ''

while ($true) {
    try {
        $files = Get-ChildItem -LiteralPath $source -Filter '*.reply' -File -Force -ErrorAction Stop
        foreach ($file in $files) {
            if ($file.Length -le 0 -or $file.LastWriteTimeUtc -le $startedAt) { continue }
            $signature = '{0}:{1}' -f $file.Length, $file.LastWriteTimeUtc.Ticks
            $key = $file.FullName
            if (-not $seen.ContainsKey($key) -or $seen[$key].Signature -ne $signature) {
                $seen[$key] = [pscustomobject]@{ Signature = $signature; FirstSeen = [DateTime]::UtcNow }
                continue
            }
            if ($copied.ContainsKey($key) -and $copied[$key] -eq $signature) { continue }
            if (([DateTime]::UtcNow - $seen[$key].FirstSeen).TotalSeconds -lt 6) { continue }

            try {
                $verify = Get-Item -LiteralPath $key -ErrorAction Stop
                $verifySignature = '{0}:{1}' -f $verify.Length, $verify.LastWriteTimeUtc.Ticks
                if ($verifySignature -ne $signature) {
                    $null = $seen.Remove($key)
                    continue
                }

                $target = Join-Path $inbox $file.Name
                $temporary = Join-Path $inbox ('.' + $file.Name + '.' + [Guid]::NewGuid().ToString('N') + '.copying')
                Copy-Item -LiteralPath $key -Destination $temporary -Force -ErrorAction Stop
                [IO.File]::SetLastWriteTimeUtc($temporary, [DateTime]::UtcNow)
                Move-Item -LiteralPath $temporary -Destination $target -Force -ErrorAction Stop
                $copied[$key] = $signature
                Write-Host ('[{0}] コピー: {1}' -f (Get-Date -Format 'HH:mm:ss'), $file.Name) -ForegroundColor Green
            } catch {
                Write-Warning ('コピー失敗: {0} - {1}' -f $file.Name, $_.Exception.Message)
            }
        }
    } catch {
        Write-Warning ('フォルダーの読み取りに失敗しました: ' + $_.Exception.Message)
    }
    Start-Sleep -Seconds 2
}
