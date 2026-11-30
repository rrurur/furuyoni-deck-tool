$ErrorActionPreference = "Stop"
$syncScript = Join-Path $PSScriptRoot "sync_current_card_assets.ps1"
$testRoot = Join-Path $env:TEMP ("FuruyoniAssetSyncTest_" + [Guid]::NewGuid().ToString("N"))
$repo = Join-Path $testRoot "repo"
$timeline = Join-Path $testRoot "timeline"
$commons = Join-Path $testRoot "commons"

try {
  foreach ($path in @(
    (Join-Path $repo "images"),
    (Join-Path $repo "tarots"),
    (Join-Path $timeline "public"),
    (Join-Path $timeline "public\assets\replay\images"),
    (Join-Path $timeline "public\assets\replay\tarots"),
    (Join-Path $commons "cards"),
    (Join-Path $commons "tarots")
  )) {
    New-Item -ItemType Directory -Path $path -Force | Out-Null
  }

  Set-Content -LiteralPath (Join-Path $timeline "firebase.json") -Value "{}" -Encoding UTF8
  Set-Content -LiteralPath (Join-Path $repo "season_config.json") -Value '{"currentAssetFolder":"replay","assetVersion":"test"}' -Encoding UTF8
  Set-Content -LiteralPath (Join-Path $repo "legacy_id_map.json") -Value '{"cardPaths":[],"tarotNames":[]}' -Encoding UTF8
  $characters = @(
    @{
      name = "saine"
      img = "tarots/tarot_02.png"
      cards = @("images/na_02_saine_o_n_1.png", "images/na_02_saine_o_n_2.png")
    },
    @{
      name = "yatsuha_aa1"
      img = "tarots/tarot_16_aa1.png"
      cards = @()
    }
  )
  $charactersJson = ConvertTo-Json -InputObject $characters -Depth 5
  Set-Content -LiteralPath (Join-Path $repo "characters_tarot.json") -Value $charactersJson -Encoding UTF8

  Set-Content -LiteralPath (Join-Path $repo "images\na_02_saine_o_n_1.png") -Value "local-card" -Encoding UTF8
  Set-Content -LiteralPath (Join-Path $repo "tarots\tarot_02.png") -Value "local-tarot" -Encoding UTF8
  Set-Content -LiteralPath (Join-Path $commons "tarots\tarot_16_yatsuha_aa1.png") -Value "official-yatsuha-aa1" -Encoding UTF8
  Set-Content -LiteralPath (Join-Path $commons "cards\02_saine_o_n_2.png") -Value "official-card" -Encoding UTF8
  Set-Content -LiteralPath (Join-Path $timeline "public\assets\replay\images\keep-old.png") -Value "preserve" -Encoding UTF8

  & $syncScript -RepoRoot $repo -TimelineRoot $timeline -CommonsRoot $commons

  if (-not (Test-Path -LiteralPath (Join-Path $repo "images\na_02_saine_o_n_2.png") -PathType Leaf)) {
    throw "公式カード素材がローカル images に補完されていません。"
  }
  if (-not (Test-Path -LiteralPath (Join-Path $timeline "public\assets\replay\images\na_02_saine_o_n_2.png") -PathType Leaf)) {
    throw "補完カード素材がFirebase公開フォルダへ同期されていません。"
  }
  if (-not (Test-Path -LiteralPath (Join-Path $timeline "public\assets\replay\images\keep-old.png") -PathType Leaf)) {
    throw "既存の公開素材が削除されています。"
  }
  if (-not (Test-Path -LiteralPath (Join-Path $timeline "public\assets\replay\tarots\tarot_02.png") -PathType Leaf)) {
    throw "タロット画像がFirebase公開フォルダへ同期されていません。"
  }
  $yatsuhaLocal = Join-Path $repo "tarots\tarot_16_aa1.png"
  $yatsuhaPublished = Join-Path $timeline "public\assets\replay\tarots\tarot_16_aa1.png"
  if (-not (Test-Path -LiteralPath $yatsuhaLocal -PathType Leaf) -or -not (Test-Path -LiteralPath $yatsuhaPublished -PathType Leaf)) {
    throw "ヤツハAA1の公式タロットが tarot_16_aa1.png として同期されていません。"
  }
  if ((Get-Content -LiteralPath $yatsuhaPublished -Raw -Encoding UTF8).Trim() -ne "official-yatsuha-aa1") {
    throw "ヤツハAA1のタロットが別画像へ誤対応しています。"
  }
  if (-not (Test-Path -LiteralPath (Join-Path $timeline "public\season_config.json") -PathType Leaf)) {
    throw "season_config.json がTL側へ同期されていません。"
  }
  if (-not (Test-Path -LiteralPath (Join-Path $timeline "public\legacy_id_map.json") -PathType Leaf)) {
    throw "legacy_id_map.json がTL側へ同期されていません。"
  }
  if ((Get-Content -LiteralPath (Join-Path $repo "season_config.json") -Raw -Encoding UTF8).Trim() -ne '{"currentAssetFolder":"replay","assetVersion":"test"}') {
    throw "ローカルの season_config.json が意図せず変更されています。"
  }

  Write-Host "sync-current-card-assets-regression: PASS" -ForegroundColor Green
}
finally {
  if (Test-Path -LiteralPath $testRoot) {
    Remove-Item -LiteralPath $testRoot -Recurse -Force
  }
}
