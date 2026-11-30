$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "tarot-asset-names.ps1")

$cases = @(
  @{ Source = "tarot_16_yatsuha_aa1.png"; Expected = "tarot_16_aa1.png" },
  @{ Source = "tarot_16_aa1.png"; Expected = "tarot_16_aa1.png" },
  @{ Source = "tarot_16_yatsuha_a1.png"; Expected = "tarot_16_a1.png" },
  @{ Source = "tarot_16_a1.png"; Expected = "tarot_16_a1.png" },
  @{ Source = "tarot_16_yatsuha.png"; Expected = "tarot_16.png" },
  @{ Source = "tarot_16.png"; Expected = "tarot_16.png" }
)
foreach ($case in $cases) {
  $actual = Convert-TarotLeafName $case.Source
  if ($actual -cne $case.Expected) {
    throw "Tarot filename mapping failed: $($case.Source) -> $actual (expected $($case.Expected))"
  }
}

$charactersPath = Join-Path $PSScriptRoot "..\characters_tarot.json"
$configPath = Join-Path $PSScriptRoot "..\season_config.json"
$characters = Get-Content -LiteralPath $charactersPath -Raw -Encoding UTF8 | ConvertFrom-Json
$config = Get-Content -LiteralPath $configPath -Raw -Encoding UTF8 | ConvertFrom-Json
$yatsuha = @($characters | Where-Object { $_.name -eq "yatsuha_aa1" })
if ($yatsuha.Count -ne 1 -or $yatsuha[0].img -ne "tarots/tarot_16_aa1.png") {
  throw "characters_tarot.json does not resolve Yatsuha AA1 to tarot_16_aa1.png."
}
if (@($config.replayTarotNames) -notcontains "yatsuha_aa1") {
  throw "season_config.json does not include Yatsuha AA1 in replayTarotNames."
}
Write-Host "tarot-asset-names-regression: PASS" -ForegroundColor Green
