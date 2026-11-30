[CmdletBinding()]
param(
  [string]$RepoRoot = "",
  [string]$TimelineRoot = "C:\Users\fragi\Desktop\doc\furuyoni-timeline",
  [string]$CommonsRoot = "C:\Users\fragi\Desktop\furuyoni_commons_re\furuyoni_re"
)

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "tarot-asset-names.ps1")

if ([string]::IsNullOrWhiteSpace($RepoRoot)) {
  $RepoRoot = Split-Path -Parent $PSScriptRoot
}
$RepoRoot = [System.IO.Path]::GetFullPath($RepoRoot)
$TimelineRoot = [System.IO.Path]::GetFullPath($TimelineRoot)
$CommonsRoot = [System.IO.Path]::GetFullPath($CommonsRoot)

$configPath = Join-Path $RepoRoot "season_config.json"
$charactersPath = Join-Path $RepoRoot "characters_tarot.json"
$legacyMapPath = Join-Path $RepoRoot "legacy_id_map.json"
$imagesDir = Join-Path $RepoRoot "images"
$tarotsDir = Join-Path $RepoRoot "tarots"
$commonsCardsDir = Join-Path $CommonsRoot "cards"
$commonsTarotsDir = Join-Path $CommonsRoot "tarots"
$timelinePublicDir = Join-Path $TimelineRoot "public"
$firebaseConfigPath = Join-Path $TimelineRoot "firebase.json"

foreach ($required in @($configPath, $charactersPath, $legacyMapPath, $imagesDir, $tarotsDir, $commonsCardsDir, $commonsTarotsDir, $firebaseConfigPath, $timelinePublicDir)) {
  if (-not (Test-Path -LiteralPath $required)) {
    throw "必要なファイルまたはフォルダが見つかりません: $required"
  }
}

$config = Get-Content -LiteralPath $configPath -Raw -Encoding UTF8 | ConvertFrom-Json
$characters = Get-Content -LiteralPath $charactersPath -Raw -Encoding UTF8 | ConvertFrom-Json
$assetFolder = [string]$config.currentAssetFolder
if ([string]::IsNullOrWhiteSpace($assetFolder) -or $assetFolder -notmatch '^[A-Za-z0-9_-]+$') {
  throw "season_config.json の currentAssetFolder が不正です: $assetFolder"
}

$targetAssetDir = Join-Path (Join-Path $timelinePublicDir "assets") $assetFolder
$targetImagesDir = Join-Path $targetAssetDir "images"
$targetTarotsDir = Join-Path $targetAssetDir "tarots"
New-Item -ItemType Directory -Path $targetImagesDir -Force | Out-Null
New-Item -ItemType Directory -Path $targetTarotsDir -Force | Out-Null

function Get-OfficialCardSource([string]$TargetLeaf) {
  $sourceLeaf = $TargetLeaf -replace '^na_', ''
  $direct = Join-Path $commonsCardsDir $sourceLeaf
  if (Test-Path -LiteralPath $direct -PathType Leaf) {
    return $direct
  }

  $stem = [System.IO.Path]::GetFileNameWithoutExtension($sourceLeaf)
  $extension = [System.IO.Path]::GetExtension($sourceLeaf)
  $withoutRework = $stem -replace '_rework$', ''
  $withoutSeason = $stem -replace '_s\d+(?:_\d+)?$', ''
  $withoutBoth = ($stem -replace '_rework$', '') -replace '_s\d+(?:_\d+)?$', ''
  $withoutBothReverse = ($stem -replace '_s\d+(?:_\d+)?$', '') -replace '_rework$', ''
  $aliases = @($withoutRework, $withoutSeason, $withoutBoth, $withoutBothReverse) | Select-Object -Unique

  foreach ($alias in $aliases) {
    if ([string]::IsNullOrWhiteSpace($alias) -or $alias -eq $stem) {
      continue
    }
    $candidate = Join-Path $commonsCardsDir ($alias + $extension)
    if (Test-Path -LiteralPath $candidate -PathType Leaf) {
      return $candidate
    }
  }
  return $null
}

function Get-OfficialTarotSource([string]$TargetLeaf) {
  $direct = Join-Path $commonsTarotsDir $TargetLeaf
  if (Test-Path -LiteralPath $direct -PathType Leaf) {
    return $direct
  }

  $candidateFiles = @(
    Get-ChildItem -LiteralPath $commonsTarotsDir -File -Filter "*.png" |
      Where-Object { (Convert-TarotLeafName $_.Name) -ieq $TargetLeaf }
  )
  if ($candidateFiles.Count -gt 1) {
    throw "公式タロットの変換先が重複しています: $TargetLeaf"
  }
  if ($candidateFiles.Count -eq 1) {
    return $candidateFiles[0].FullName
  }
  return $null
}

$seenCards = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
$seenTarots = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
$missing = [System.Collections.Generic.List[string]]::new()
$cardCount = 0
$tarotCount = 0
$copiedOfficialCards = 0
$copiedOfficialTarots = 0

foreach ($tarot in $characters) {
  foreach ($cardPathValue in @($tarot.cards)) {
    $cardPath = [string]$cardPathValue
    if ($cardPath -notmatch '^images/') {
      continue
    }
    $leaf = [System.IO.Path]::GetFileName($cardPath.Replace('/', [System.IO.Path]::DirectorySeparatorChar))
    if ([string]::IsNullOrWhiteSpace($leaf) -or -not $seenCards.Add($leaf)) {
      continue
    }

    $localPath = Join-Path $imagesDir $leaf
    if (-not (Test-Path -LiteralPath $localPath -PathType Leaf)) {
      $officialSource = Get-OfficialCardSource -TargetLeaf $leaf
      if ($officialSource) {
        Copy-Item -LiteralPath $officialSource -Destination $localPath -Force
        $copiedOfficialCards++
      }
    }
    if (-not (Test-Path -LiteralPath $localPath -PathType Leaf)) {
      $missing.Add("カード: $cardPath")
      continue
    }

    $targetPath = Join-Path $targetImagesDir $leaf
    Copy-Item -LiteralPath $localPath -Destination $targetPath -Force
    if (-not (Test-Path -LiteralPath $targetPath -PathType Leaf)) {
      $missing.Add("公開先カード: $cardPath")
      continue
    }
    $cardCount++
  }

  $tarotPath = [string]$tarot.img
  if ($tarotPath -notmatch '^tarots/') {
    continue
  }
  $tarotLeaf = [System.IO.Path]::GetFileName($tarotPath.Replace('/', [System.IO.Path]::DirectorySeparatorChar))
  if ([string]::IsNullOrWhiteSpace($tarotLeaf) -or -not $seenTarots.Add($tarotLeaf)) {
    continue
  }

  $localTarotPath = Join-Path $tarotsDir $tarotLeaf
  if (-not (Test-Path -LiteralPath $localTarotPath -PathType Leaf)) {
    $officialTarot = Get-OfficialTarotSource -TargetLeaf $tarotLeaf
    if ($officialTarot) {
      Copy-Item -LiteralPath $officialTarot -Destination $localTarotPath -Force
      $copiedOfficialTarots++
    }
  }
  if (-not (Test-Path -LiteralPath $localTarotPath -PathType Leaf)) {
    $missing.Add("タロット: $tarotPath")
    continue
  }

  $targetTarotPath = Join-Path $targetTarotsDir $tarotLeaf
  Copy-Item -LiteralPath $localTarotPath -Destination $targetTarotPath -Force
  if (-not (Test-Path -LiteralPath $targetTarotPath -PathType Leaf)) {
    $missing.Add("公開先タロット: $tarotPath")
    continue
  }
  $tarotCount++
}

if ($missing.Count -gt 0) {
  Write-Host "同期できない素材が見つかりました:" -ForegroundColor Red
  foreach ($item in $missing) {
    Write-Host " - $item" -ForegroundColor Red
  }
  throw "素材不足のためFirebaseへの公開を中止しました。"
}

Copy-Item -LiteralPath $configPath -Destination (Join-Path $timelinePublicDir "season_config.json") -Force
Copy-Item -LiteralPath $legacyMapPath -Destination (Join-Path $timelinePublicDir "legacy_id_map.json") -Force

Write-Host "カード画像: $cardCount 件"
Write-Host "タロット画像: $tarotCount 件"
Write-Host "公式コモンズから補完: カード $copiedOfficialCards 件 / タロット $copiedOfficialTarots 件"
Write-Host "同期先: $targetAssetDir"
Write-Host "既存ファイルは削除していません。"
